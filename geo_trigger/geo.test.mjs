import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRuntime } from "./runtime.mjs";
import { trend, sample, validate, decide, prefix } from "./web/rules.mjs";
const p = {
  name: "Dom",
  center: [52, 21],
  inside: 60,
  near: 250,
  tolerance: 90,
  drive: true,
  navigate: true,
};
const d = {
  name: "Łódź 1",
  type: "car",
  position: "device_tracker.car",
  destination: "device_tracker.route",
  gear: "sensor.gear",
  presence: "binary_sensor.person",
  places: [p],
};
const c = { language: "auto", devices: [d], widgetsAdminOnly: false };
const gps = (lat, state = "not_home") => ({
  state,
  attributes: { latitude: lat, longitude: 21 },
});
const state = (lat, gear = "p", presence = "on", target = 52) =>
  sample(
    d,
    p,
    new Map([
      [d.position, gps(lat)],
      [d.gear, { state: gear }],
      [d.presence, { state: presence }],
      [d.destination, gps(target)],
    ]),
  );
test("IDs, required sources and radii", () => {
  assert.equal(prefix(d, p), "car_lodz_1_place_dom");
  assert.throws(() => validate({ ...c, devices: [d, d] }));
  for (const change of [{ inside: 300 }, { near: 60 }, { center: [96, 0] }])
    assert.throws(() =>
      validate({ ...c, devices: [{ ...d, places: [{ ...p, ...change }] }] }),
    );
  assert.throws(() => validate({ ...c, devices: [{ ...d, gear: "" }] }));
});
test("direction, missing GPS, presence and destination", () => {
  const go = (a, b) => decide(d, p, a, b, d.position).action;
  const far = state(52.01),
    near = state(52.001),
    inside = state(52);
  assert.equal(go(far, near), "open");
  assert.equal(go(far, inside), "open");
  assert.equal(go(near, inside), undefined);
  assert.equal(go(inside, near), "close");
  assert.equal(go(near, far), undefined);
  assert.equal(go(state(null), near), undefined);
  assert.equal(go(far, state(52.001, "d", "off")), undefined);
  assert.equal(go(far, state(52.001, "d", "on", 52.001)), undefined);
  assert.equal(go(far, state(52.001, "d", "on", 52.0007)), "open");
  assert.equal(go(far, state(52.001, "d", "on", null)), undefined);
});
test("D and P only inside, navigation independent", () => {
  const shift = (a, b, lat = 52) =>
    decide(d, p, state(lat, a), state(lat, b, "on", null), d.gear).action;
  assert.equal(shift("p", "D"), "open");
  assert.equal(shift("d", "P"), "close");
  assert.equal(shift("p", "r"), undefined);
  assert.equal(shift("p", "d", 52.001), undefined);
  assert.equal(shift("unknown", "d"), undefined);
  assert.equal(shift("p", "p"), undefined);
});
test("tracker publishes four sensors, skips duplicate, stores trip and restarts without requests", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const calls = [],
    all = [];
  const options = {
    file,
    ha: {
      connect(x) {
        sink = x;
      },
    },
    request: async (url, o) => {
      all.push([url, JSON.parse(o.body).state]);
      if (url.endsWith("_request")) calls.push([url, JSON.parse(o.body).state]);
      return { ok: true };
    },
  };
  const runtime = createRuntime(options);
  await runtime.configure({
    ...c,
    devices: [
      {
        type: "tracker",
        name: "GPS",
        position: d.position,
        places: [{ ...p, drive: false, navigate: false }],
      },
    ],
  });
  sink.snapshot([{ entity_id: d.position, ...gps(52.01) }], null, {});
  for (const lat of [52.001, 52, 52.001, 52.01, 52.001])
    sink.event({ data: { entity_id: d.position, new_state: gps(lat) } });
  await runtime.stop();
  assert.deepEqual(
    calls.slice(0, 2).map((a) => a[1]),
    ["idle", "idle"],
  );
  assert.equal(calls.length, 4);
  assert.deepEqual(
    all.filter(([u]) => u.endsWith("_proximity_zone")).map((a) => a[1]),
    ["outside", "near", "inside", "near", "outside", "near"],
  );
  assert.deepEqual(
    all.filter(([u]) => u.endsWith("_proximity_trend")).map((a) => a[1]),
    ["unknown", "approaching", "departing", "approaching"],
  );
  assert.match(calls[2][0], /sensor.tracker_gps_place_dom_open_request$/);
  assert.match(calls[3][0], /close_request$/);
  const saved = createRuntime(options).panel().logs;
  assert.equal(saved[0].status, "duplicate");
  assert.equal(saved.find((x) => x.action === "close").trail.length, 4);
  assert.equal(saved.filter((x) => x.status === "sent").length, 2);
});
test("legacy config, horizon, direction and GPS gaps", () => {
  const cfg = structuredClone(c);
  const place = cfg.devices[0].places[0];
  delete place.horizon;
  validate(cfg);
  assert.equal(place.horizon, 1000);
  const fix = (lat) =>
    sample(
      d,
      place,
      new Map([
        [d.position, gps(lat)],
        [d.destination, gps(52)],
        [d.presence, { state: "on" }],
      ]),
    );
  const far = fix(52.02),
    outer = fix(52.005),
    near = fix(52.001);
  assert.equal(outer.zone, "horizon");
  assert.equal(decide(d, place, far, outer, d.position).action, undefined);
  assert.equal(decide(d, place, outer, near, d.position).action, "open");
  assert.equal(decide(d, place, near, outer, d.position).action, undefined);
  assert.equal(trend(null, 10), "unknown");
  assert.equal(trend(10, null), "unknown");
  assert.equal(trend(10, 14), "stable");
  assert.equal(trend(10, 15), "departing");
  assert.equal(trend(10, 5), "approaching");
  place.horizon = place.near;
  assert.throws(() => validate(cfg));
});
test("distant samples do not evict local commands, GPS loss resets sensors", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const changes = new Map();
  const runtime = createRuntime({
    file,
    ha: {
      connect(x) {
        sink = x;
      },
    },
    request: async (url, o) => {
      changes.set(url.split("/").pop(), JSON.parse(o.body).state);
      return { ok: true };
    },
  });
  await runtime.configure(c);
  sink.snapshot(
    [
      { entity_id: d.position, ...gps(52.02) },
      { entity_id: d.destination, ...gps(52) },
      { entity_id: d.presence, state: "on" },
    ],
    null,
    {},
  );
  const send = (lat) =>
    sink.event({ data: { entity_id: d.position, new_state: gps(lat) } });
  send(52.005);
  send(52.001);
  for (let i = 0; i < 510; i++) send(52.02 + i / 10000);
  send(null);
  await runtime.stop();
  const { logs } = runtime.panel();
  assert.equal(logs.filter((r) => r.zone === "outside").length, 500);
  assert.equal(logs.find((r) => r.action === "open").status, "sent");
  assert.equal(
    changes.get("sensor.car_lodz_1_place_dom_proximity_zone"),
    "unavailable",
  );
  assert.equal(
    changes.get("sensor.car_lodz_1_place_dom_proximity_trend"),
    "unknown",
  );
});
