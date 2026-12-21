import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdtempSync,
  rmSync,
  readFileSync,
  writeFileSync,
  statSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { openHistory } from "./history.mjs";
import { createRuntime } from "./runtime.mjs";
import { createApp } from "./server.mjs";
import { validate } from "./web/rules.mjs";

const config = validate({
  devices: [],
  places: [],
  language: "auto",
  widgetsAdminOnly: false,
});
const day = 86400000;
function temporary(t, close) {
  const dir = mkdtempSync(join(tmpdir(), "geo-history-"));
  t.after(async () => {
    await close?.();
    rmSync(dir, { recursive: true, force: true });
  });
  return join(dir, "geo.json");
}
const fix = (time, extra = {}) => ({
  id: "car",
  name: "Car",
  time,
  zone: "inside",
  pos: [52, 21],
  meters: 10,
  source: "gps",
  reason: "sample",
  place: { center: [52, 21] },
  ...extra,
});
const request = (time) =>
  fix(time, {
    action: "open",
    status: "active",
    reason: "arrival",
    sensor: "request",
    trail: [[52, 21, time]],
  });

test("separate retention windows, GPS removal, size and persisted policy", async (t) => {
  const file = temporary(t);
  const now = Date.now();
  assert.equal(config.gpsDays, 30);
  assert.equal(config.requestDays, 90);
  for (const n of [0, -2, 1.2, null, "30"]) {
    assert.throws(() => validate({ ...config, gpsDays: n }));
    assert.throws(() => validate({ ...config, requestDays: n }));
  }
  writeFileSync(
    file,
    JSON.stringify({
      config,
      logs: [
        fix(now),
        fix(now - 31 * day),
        request(now - 40 * day),
        request(now - 91 * day),
      ],
    }),
  );
  const options = { file, ha: { connect() {} } };
  const runtime = createRuntime(options);
  const { rows } = runtime.history();
  assert.equal(rows.length, 2);
  assert.equal(rows[1].sensor, "request");
  for (const key of ["pos", "place", "trail", "meters"])
    assert.ok(!(key in rows[1]));
  assert.equal(runtime.history({ map: true }).total, 1);
  assert.equal(runtime.history({ only: true }).total, 1);
  assert.equal(runtime.panel().historyBytes, statSync(file + ".sqlite").size);
  assert.ok(!("logs" in runtime.panel()));
  await runtime.configure({ ...config, requestDays: 35 });
  assert.equal(runtime.history({ place: "car" }).total, 1);
  await runtime.stop();
  assert.ok(!("logs" in JSON.parse(readFileSync(file))));
  const restored = createRuntime(options);
  assert.equal(restored.panel().config.requestDays, 35);
  assert.equal(restored.history({ place: "car" }).total, 1);
  await restored.stop();
});

test("transactional retry and repeated migration keep equal-time entries in order", (t) => {
  const path = temporary(t);
  const time = Date.now();
  const legacy = [request(time), fix(time)];
  assert.throws(() => openHistory(path, [{ time: null }, ...legacy], config));
  for (let i = 0; i < 2; i++) {
    const store = openHistory(path, legacy, config);
    assert.deepEqual(store.query().rows, legacy);
    store.close();
  }
});

test("skip stationary repeats across restarts without suppressing movement or requests", (t) => {
  const path = temporary(t);
  const time = Date.now() - 600000;
  let store = openHistory(path, [], config);
  store.append(fix(time));
  store.close();
  store = openHistory(path, [], config);
  store.append(fix(time + 70000));
  assert.equal(store.query().total, 1);
  store.append(fix(time + 80000, { pos: [52.001, 21] }));
  store.append(fix(time + 90000));
  store.append(request(time + 100000));
  const pending = request(time + 110000);
  store.append(pending);
  pending.status = "error";
  pending.detail = "offline";
  store.update(pending);
  assert.equal(store.query().total, 5);
  assert.deepEqual(store.query({ only: true }).rows[0], pending);
  store.close();
});

test("history API pages beyond 1000 records and finds the complete last visit", async (t) => {
  const file = temporary(t, async () => {
    server.close();
    await runtime.stop();
  });
  const now = Date.now();
  const logs = Array.from({ length: 1100 }, (_, i) =>
    fix(now - i * 1000, {
      zone: i < 2 || i >= 1098 ? "outside" : "inside",
    }),
  );
  writeFileSync(file, JSON.stringify({ config, logs }));
  const runtime = createRuntime({ file, ha: { connect() {} } });
  const server = createApp(runtime, { local: true });
  await new Promise((resolve, reject) =>
    server.once("error", reject).listen(0, "127.0.0.1", resolve),
  );
  const url = "http://127.0.0.1:" + server.address().port + "/api/";
  const query = async (body) =>
    (
      await fetch(url + "history", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      })
    ).json();
  assert.equal(
    (await (await fetch(url + "history/places")).json())[0].place,
    "car",
  );
  assert.equal((await query({})).rows.length, 1000);
  assert.equal((await query({ offset: 1000 })).rows.length, 100);
  assert.equal((await query({ place: "car", local: true })).total, 1096);
  assert.equal((await query({ start: now - 5000, end: now - 1000 })).total, 5);
  const trip = await query({ trip: true, place: "car" });
  assert.equal(trip.total, 1097);
  assert.equal(trip.visit.start, logs[1097].time);
  assert.equal(trip.visit.end, logs[1].time);
  assert.equal(trip.visit.ongoing, false);
  assert.equal(trip.visit.partial, false);
});

test("map preserves command paths without drawing across GPS loss or outside excursions", (t) => {
  const store = openHistory(temporary(t), [], config);
  const base = Date.now() - 60000;
  for (const [i, lat] of [1, 2, null, 3, 4, 5, 6, 7].entries()) {
    const row = i === 0 || i === 7 ? request(base + i) : fix(base + i);
    row.pos = lat ? [lat, 21] : null;
    if (lat === 5) row.zone = "outside";
    if (!lat) row.reason = "unknown";
    store.append(row);
  }
  const query = { place: "car", map: true, only: true, local: true };
  const page = store.query(query);
  assert.equal(page.total, 2);
  assert.deepEqual(page.segments, [
    [
      [1, 21],
      [2, 21],
    ],
    [
      [3, 21],
      [4, 21],
    ],
    [
      [6, 21],
      [7, 21],
    ],
  ]);
  assert.equal(store.query({ ...query, local: false }).segments.length, 2);
  store.close();
});

test("comparison merges time order with isolated tracks and persisted entrance waits",t=>{
  const store=openHistory(temporary(t),[],config);
  t.after(()=>store.close());
  const now=Date.now()-4000;
  const first=request(now);
  store.append(first);
  store.append(fix(now+1000,{id:"phone",pos:[53,21]}));
  store.append(fix(now+2000,{pos:[52.01,21]}));
  store.append(fix(now+3000,{id:"phone",pos:[53.01,21]}));
  first.waits=[{entry:"Gate",action:"close",end:now+2000}];
  store.saveWaits(first);
  const page=store.query({place:"car",compare:["phone"],map:true});
  assert.deepEqual(page.rows.map(r=>r.id),["phone","car","phone","car"]);
  assert.deepEqual(page.rows.at(-1).waits,first.waits);
  assert.deepEqual(page.paths.map(p=>p.segments),[[[[52,21],[52.01,21]]],[[[53,21],[53.01,21]]]]);
  assert.throws(()=>store.query({place:"car",compare:"phone"}));
});
