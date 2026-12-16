import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRuntime } from "./runtime.mjs";
import {
  latestVisit,
  trend,
  sample,
  validate,
  decide,
  prefix,
} from "./web/rules.mjs";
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
test("tracker updates sustained requests and stores trip", async () => {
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
      if (url.includes("sensor.tracker_") && url.endsWith("_request"))
        calls.push([url, JSON.parse(o.body).state]);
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
  await tick();
  for (const lat of [52.001, 52, 52.001, 52.01, 52.001]) {
    sink.event({ data: { entity_id: d.position, new_state: gps(lat) } });
    await tick();
  }
  await runtime.stop();
  assert.deepEqual(
    calls.slice(0, 2).map((a) => a[1]),
    ["false", "false"],
  );
  assert.deepEqual(
    calls.map((x) => x[1]),
    ["false", "false", "true", "false", "true", "false", "true"],
  );
  assert.deepEqual(
    all.filter(([u]) => u.endsWith("_proximity_zone")).map((a) => a[1]),
    ["outside", "near", "inside", "near", "outside", "near"],
  );
  assert.deepEqual(
    all.filter(([u]) => u.endsWith("_proximity_trend")).map((a) => a[1]),
    ["unknown", "approaching", "departing", "approaching"],
  );
  assert.match(calls[2][0], /sensor.tracker_gps_place_dom_open_request$/);
  assert.match(calls[4][0], /close_request$/);
  const saved = createRuntime(options).panel().logs;
  assert.equal(saved[0].status, "active");
  assert.equal(saved.find((x) => x.action === "close").trail.length, 4);
  assert.equal(saved.filter((x) => x.status === "active").length, 3);
});
test("legacy config, horizon, direction and GPS gaps", () => {
  const cfg = validate(structuredClone(c));
  const place = cfg.places[0];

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
  assert.equal(
    logs.filter((r) => r.zone === "outside" && r.reason === "sample").length,
    500,
  );
  assert.equal(logs.find((r) => r.action === "open").status, "active");
  assert.equal(
    changes.get("sensor.car_lodz_1_place_dom_proximity_zone"),
    "unavailable",
  );
  assert.equal(
    changes.get("sensor.car_lodz_1_place_dom_proximity_trend"),
    "unknown",
  );
});
const tick = () => new Promise((resolve) => setImmediate(resolve));
test("shared place holds open until the last departing car clears inside", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const changes = new Map(),
    history = [];
  const options = {
    file,
    ha: {
      connect(x) {
        sink = x;
      },
    },
    request: async (url, o) => {
      const name = url.split("/").pop(),
        v = JSON.parse(o.body).state;
      changes.set(name, v);
      history.push([name, v]);
      return { ok: true };
    },
  };
  const cars = ["A", "B"].map((name) => ({
    ...d,
    name,
    position: "device_tracker." + name.toLowerCase(),
    gear: "sensor." + name.toLowerCase(),
    presence: "binary_sensor." + name.toLowerCase(),
  }));
  const r = createRuntime(options);
  await r.configure({ ...c, devices: cars });
  assert.equal(r.panel().config.places.length, 1);
  const states = cars.flatMap((x) => [
    { entity_id: x.position, ...gps(52) },
    { entity_id: x.gear, state: "p" },
    { entity_id: x.presence, state: "on" },
  ]);
  sink.snapshot(states, null, {});
  const send = async (entity_id, new_state) => {
    sink.event({ data: { entity_id, new_state } });
    await tick();
  };
  await tick();
  await send(cars[0].gear, { state: "d" });
  await send(cars[1].gear, { state: "d" });
  await send(cars[0].position, gps(52.001));
  assert.equal(changes.get("sensor.place_dom_command"), "open");
  assert.equal(changes.get("sensor.car_a_place_dom_open_request"), "false");
  assert.equal(changes.get("sensor.car_b_place_dom_open_request"), "true");
  assert.equal(changes.get("sensor.place_dom_open_request"), "true");
  assert(
    !history.some(([k, v]) => k.endsWith("_close_request") && v === "true"),
  );
  assert.deepEqual(r.panel().logs[0].holders, ["B"]);
  assert.equal(r.panel().logs[0].status, "blocked");
  await send(cars[1].position, gps(52.001));
  assert.equal(changes.get("sensor.place_dom_close_request"), "true");
  assert.equal(changes.get("sensor.place_dom_open_request"), "false");
  await send(cars[1].position, gps(52.005));
  assert.equal(changes.get("sensor.place_dom_close_request"), "false");
  await send(cars[1].position, gps(52));
  await send(cars[1].gear, { state: "p" });
  assert.equal(changes.get("sensor.place_dom_close_request"), "true");
  await send(cars[1].presence, { state: "off" });
  assert.equal(changes.get("sensor.place_dom_command"), "idle");
  await r.stop();
});
test("migration shares geometry but preserves per-device navigation and distinct places", () => {
  const config = validate({
    ...c,
    devices: [
      d,
      { ...d, name: "B", places: [{ ...p, navigate: false }] },
      { ...d, name: "C", places: [{ ...p, inside: 20 }] },
    ],
  });
  assert.equal(config.places.length, 2);
  assert.equal(
    config.devices[0].places[0].place,
    config.devices[1].places[0].place,
  );
  assert.equal(config.devices[1].places[0].navigate, false);
  assert.notEqual(
    config.devices[2].places[0].place,
    config.devices[1].places[0].place,
  );
  assert.throws(() => validate({ ...config, places: [] }));
});
test("opening cancels a held close, manual release never replays it", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const history = [];
  const runtime = createRuntime({
    file,
    ha: {
      connect(x) {
        sink = x;
      },
    },
    request: async (url, o) => {
      history.push([url.split("/").pop(), JSON.parse(o.body).state]);
      return { ok: true };
    },
  });
  const second = { ...d, name: "Second", gear: "sensor.second" };
  await runtime.configure({ ...c, devices: [d, second] });
  sink.snapshot(
    [
      { entity_id: d.gear, state: "d" },
      { entity_id: second.gear, state: "p" },
      { entity_id: d.position, ...gps(52) },
      { entity_id: d.presence, state: "on" },
    ],
    null,
    {},
  );
  await tick();
  const shift = (entity_id, state) =>
    sink.event({ data: { entity_id, new_state: { state } } });
  shift(d.gear, "p");
  await tick();
  assert.equal(runtime.panel().groups[0].command, "close");
  shift(second.gear, "d");
  await tick();
  const current = Object.fromEntries(history);
  assert.equal(current["sensor.place_dom_close_request"], "false");
  assert.equal(current["sensor.place_dom_open_request"], "true");
  assert.equal(current["sensor.car_lodz_1_place_dom_close_request"], "false");
  await runtime.release({ id: "car_second_place_dom" });
  assert.equal(runtime.panel().groups[0].command, "idle");
  assert.equal(
    Object.fromEntries(history)["sensor.place_dom_open_request"],
    "false",
  );
  const offset = history.length;
  shift(d.gear, "d");
  shift(d.gear, "p");
  shift(second.gear, "p");
  shift(second.gear, "d");
  await runtime.stop();
  assert(
    !history
      .slice(offset)
      .some(([k, v]) => k.endsWith("_close_request") && v === "true"),
  );
});
test("last trip includes the exit and all intervening rows for one pair", () => {
  const logs = [
    "outside",
    "near",
    "outside",
    "horizon",
    "inside",
    "unknown",
    "near",
    "horizon",
    "outside",
    "outside",
  ]
    .map((zone, time) => ({
      zone,
      time,
      id: "A",
      pos: zone === "unknown" ? null : [52, 21],
    }))
    .reverse();
  logs.splice(5, 0, { id: "B", time: 4, zone: "outside", pos: [51, 20] });
  const trip = latestVisit(logs, "A");
  assert.deepEqual(
    [...trip.rows].map((r) => r.time),
    [8, 7, 6, 5, 4, 3],
  );
  assert.equal(trip.ongoing, false);
  assert.equal(trip.partial, false);
  assert.equal(latestVisit(logs, "B"), null);
  const current = latestVisit(
    logs.filter((r) => r.time >= 3 && r.time < 8),
    "A",
  );
  assert.equal(current.ongoing, true);
  assert.equal(current.partial, true);
  assert.equal(current.start, 3);
  assert.equal(current.end, 7);
});
test("Core handoff stops REST writes across restarts and only sends derived states", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const calls = [],
    views = [];
  const options = {
    file,
    ha: {
      connect(x) {
        sink = x;
      },
    },
    request: async (url) => {
      calls.push(url);
      return { ok: true };
    },
  };
  const first = createRuntime(options);
  await first.configure(c);
  const disconnect = first.subscribeEntities((view) => views.push(view));
  await first.stop();
  disconnect();
  const restored = createRuntime(options);
  const states = [
    { entity_id: d.position, ...gps(52) },
    { entity_id: d.gear, state: "p" },
    { entity_id: d.presence, state: "on" },
  ];
  sink.snapshot(states, null, {});
  const ready = new Promise((resolve) =>
    restored.subscribeEntities((view) => {
      views.push(view);
      resolve();
    }),
  );
  await ready;
  sink.event({ data: { entity_id: d.gear, new_state: { state: "d" } } });
  assert.equal(
    views.at(-1).entities.find((e) => e.id === "sensor.place_dom_command")
      .value,
    "open",
  );
  assert.equal(views.at(-1).entities.length, 7);
  assert(!JSON.stringify(views).includes("latitude"));
  assert(!JSON.stringify(views).includes(d.position));
  sink.connection(false, "test");
  assert.equal(views.at(-1).connected, false);
  await restored.stop();
  assert.deepEqual(calls, []);
});
