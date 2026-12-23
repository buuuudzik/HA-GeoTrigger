import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { createRuntime } from "./runtime.mjs";
import {
  point,
  carIconFor,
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
  for (const [from,to] of [[far,near],[inside,near]]) {
    assert.equal(decide({...d,presence:""},p,from,to,d.position).action, undefined);
    assert.equal(go(from,state(52.001,"d","unavailable")), undefined);
  }
  assert.equal(go(far, inside), undefined);
  assert.equal(go(near, inside), undefined);
  assert.equal(go(inside, near), "close");
  assert.equal(go(near, far), undefined);
  assert.equal(go(state(null), near), undefined);
  assert.equal(go(far, state(52.001, "d", "off")), undefined);
  assert.equal(go(far, state(52.001, "d", "on", 52.001)), undefined);
  assert.equal(go(far, state(52.001, "d", "on", 52.0007)), "open");
  assert.equal(go(far, state(52.001, "d", "on", null)), undefined);
});
test("only transitions between Park and D/R trigger gear actions inside", () => {
  const shift = (a, b, lat = 52) =>
    decide(d, p, state(lat, a), state(lat, b, "on", null), d.gear).action;
  assert.equal(shift("p", "D"), "open");
  assert.equal(shift("d", "P"), "close");
  for (const gear of ["d", "drive", "R", "reverse"]) {
    assert.equal(shift("park",gear), "open");
    assert.equal(shift(gear,"park"), "close");
    for (const other of ["r", "d", "reverse", "drive", "n", "unknown", "unavailable"]) {
      assert.equal(shift(gear,other), undefined);
      assert.equal(shift(other,gear), undefined);
    }
  }
  assert.equal(shift("neutral","p"),undefined);
  assert.equal(shift("park","p"),undefined);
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
  const restored = createRuntime(options);
  const saved = restored.history().rows;
  await restored.stop();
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
  const logs = runtime.history().rows;
  await runtime.stop();
  assert.equal(
    logs.filter((r) => r.zone === "outside" && r.reason === "sample").length,
    509,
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
  assert.deepEqual(r.history().rows[0].holders, ["B"]);
  assert.equal(r.history().rows[0].status, "blocked");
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
  assert.equal(views.at(-1).entities.length, 11);
  assert(!JSON.stringify(views).includes("latitude"));
  assert(!JSON.stringify(views).includes(d.position));
  sink.connection(false, "test");
  assert.equal(views.at(-1).connected, false);
  await restored.stop();
  assert.deepEqual(calls, []);
});
test("position update cadence compares sources and excludes duplicate timestamps and disconnected gaps", async (t) => {
  const dir = await mkdtemp(tmpdir() + "/geo-cadence-");
  let sink, runtime;
  const start = () => createRuntime({ file: dir + "/state", ha: { connect(x) { sink = x; } },
    request: async () => ({ ok: true }) });
  runtime = start();
  t.after(async () => { await runtime.stop(); await rm(dir, { recursive: true, force: true }); });
  const tracker = { type: "tracker", name: "Phone", position: "device_tracker.phone", places: [] };
  await runtime.configure({ ...c, devices: [{ ...d, places: [] }, tracker] });
  const time = Date.now() - 600000;
  const update = (entity_id, seconds, state = gps(52)) => sink.event({ data: {
    entity_id, new_state: { ...state, last_updated: new Date(time + seconds * 1000).toISOString() },
  } });
  const snapshot = () => sink.snapshot([], null, {});
  const stats = () => runtime.panel().positionCadence;
  snapshot();
  update(d.position, 0);
  update(tracker.position, 5);
  update(d.position, 10);
  update(d.position, 10);
  update(d.position, 30, { state: "unavailable" });
  update(d.position, 40);
  update(tracker.position, 50);
  sink.connection(false, "offline");
  snapshot();
  update(d.position, 300);
  update(d.position, 320);
  assert.deepEqual(stats(), {
    [d.position]: { count: 3, min: 10000, max: 30000, avg: 20000 },
    [tracker.position]: { count: 1, min: 45000, max: 45000, avg: 45000 },
  });
  assert.ok(!Object.hasOwn(runtime.widgetView(), "positionCadence"));
  await runtime.stop();
  runtime = start();
  snapshot();
  update(d.position, 500);
  assert.equal(stats()[d.position].count, 3);
});

test("resuming from Park in near needs two approaching GPS steps and emits one typed arrival", async (t) => {
  const dir = await mkdtemp(tmpdir() + "/geo-resume-");
  let sink, live;
  const r = createRuntime({ file: dir + "/state", ha: { connect(x) { sink = x; } } });
  t.after(async () => {
    await r.stop();
    await rm(dir, { recursive: true, force: true });
  });
  await r.configure(c);
  await new Promise(resolve => r.subscribeEntities(view => { live = view; resolve(); }));
  sink.snapshot([
    { entity_id: d.position, ...gps(52.0018) },
    { entity_id: d.destination, ...gps(52) },
    { entity_id: d.presence, state: "off" },
    { entity_id: d.gear, state: "p" },
  ], null, {});
  const send = (entity_id, new_state) => sink.event({ data: { entity_id, new_state } });
  const move = lat => send(d.position, gps(lat));
  const gear = state => send(d.gear, { state });
  const command = () => r.panel().groups[0].command;
  gear("d");
  move(52.0017); move(52.0016); move(52.0015);
  assert.equal(command(), "idle");
  gear("p");
  send(d.presence, { state: "on" });
  send(d.destination, gps(52.02));
  gear("d");
  move(52.0014); move(52.0013); move(52.0012);
  assert.equal(command(), "idle");
  send(d.destination, gps(52));
  move(52.00155); move(52.0016);
  assert.equal(command(), "idle");
  move(52.0015); move(52.00149);
  assert.equal(command(), "idle");
  move(52.00136);
  assert.equal(command(), "open");
  for (const id of ["sensor.place_dom_open_request", "sensor.car_lodz_1_place_dom_open_request"]) {
    const output = live.entities.find(e => e.id === id);
    assert.equal(output.auto_entry?.kind, "resumedArrival");
  }
  move(52.0012);
  assert.equal(r.history().rows.filter(row => row.reason === "arrival").length, 1);
  sink.snapshot([
    { entity_id: d.position, ...gps(52.0012) },
    { entity_id: d.destination, ...gps(52) },
    { entity_id: d.presence, state: "on" },
    { entity_id: d.gear, state: "d" },
  ], null, {});
  assert.equal(command(), "idle");
  move(52.0003);
  assert.equal(command(), "idle");
});

test("arrival survives horizon, parking before the gate closes and occupancy loss clears", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const r = createRuntime({
    file,
    ha: {
      connect(x) {
        sink = x;
      },
    },
  });
  await r.configure(c);
  let live;
  await new Promise((resolve) =>
    r.subscribeEntities((view) => {
      live = view;
      resolve();
    }),
  );
  sink.snapshot(
    [
      { entity_id: d.position, ...gps(52.02) },
      { entity_id: d.destination, ...gps(52) },
      { entity_id: d.presence, state: "on" },
      { entity_id: d.gear, state: "d" },
    ],
    null,
    {},
  );
  const send = (entity_id, new_state) =>
    sink.event({ data: { entity_id, new_state } });
  const move = (lat) => send(d.position, gps(lat));
  const check = (action) => {
    assert.equal(r.panel().groups[0].command, action);
    for (const base of ["sensor.place_dom", "sensor.car_lodz_1_place_dom"])
      for (const kind of ["open", "close"])
        assert.equal(
          live.entities.find((e) => e.id === base + "_" + kind + "_request")
            .value,
          String(action === kind),
        );
  };
  move(52.001);
  check("open");
  move(52.005);
  check("open");
  move(52.001);
  check("open");
  assert.equal(
    r.history().rows.filter((row) => row.reason === "arrival").length,
    1,
  );
  send(d.gear, { state: "p" });
  check("close");
  assert.equal(r.history().rows[0].reason, "parkOutside");
  send(d.presence, { state: "unavailable" });
  check("idle");
  assert.equal(r.history().rows[0].cleared, "close");
  send(d.presence, { state: "off" });
  check("idle");
  send(d.gear, { state: "d" });
  check("idle");
  move(52.005);
  check("idle");
  move(52.02);
  check("idle");
  send(d.presence, { state: "on" });
  check("idle");
  move(52.005);
  move(52.001);
  check("open");
  move(52.005);
  move(null);
  check("idle");
  move(52.02);
  check("idle");
  move(52.021);
  check("idle");
  move(52.005);
  check("idle");
  move(52.001);
  move(52);
  check("idle");
  send(d.gear, { state: "p" });
  check("close");
  assert.equal(r.history().rows[0].carEvent, "parkHome");
  send(d.gear, { state: "d" });
  check("open");
  move(null);
  check("idle");
  move(52);
  send(d.gear, { state: "p" });
  check("close");
  send(d.presence, { state: "unavailable" });
  check("idle");
  await r.stop();
});
test("gear requests require explicit occupancy and an inside fix", () => {
  for (const [a, b] of [
    ["p", "d"],
    ["d", "p"],
    ["p", "r"],
    ["reverse", "park"],
  ]) {
    for (const presence of ["off", "unknown", "unavailable"])
      assert.equal(
        decide(d, p, state(52, a), state(52, b, presence), d.gear).action,
        undefined,
      );
    assert.equal(
      decide({ ...d, presence: "" }, p, state(52, a), state(52, b), d.gear)
        .action,
      undefined,
    );
    for (const lat of [52.001, 52.005, 52.02, null])
      assert.equal(
        decide(d, p, state(52, a), state(lat, b), d.gear).action,
        undefined,
      );
  }
});

test("a missed entry cannot override another arrival or replay after release", async () => {
  let sink;
  const r = createRuntime({
    file: (await mkdtemp(tmpdir() + "/geo-")) + "/state",
    ha: { connect(x) { sink = x; } },
    request: async () => ({ ok: true }),
  });
  const devices = ["a", "b"].map((name) => ({
    name,
    type: "tracker",
    position: "device_tracker." + name,
    places: [{ ...p, drive: false, navigate: false }],
  }));
  await r.configure({ ...c, devices });
  sink.snapshot(devices.map(({ position }) => ({
    entity_id: position,
    ...gps(52.02),
  })), null, {});
  const move = (i, lat) => sink.event({
    data: { entity_id: devices[i].position, new_state: gps(lat) },
  });
  move(0, 52.001);
  move(1, 52.001);
  move(0, 52.02);
  assert.equal(r.panel().groups[0].command, "open");
  assert.equal(r.history().rows[0].status, "blocked");
  move(1, 52);
  assert.equal(r.panel().groups[0].command, "idle");
  move(0, 52.001);
  await r.release({ id: r.panel().live[0].id });
  move(0, 52.02);
  assert.equal(r.panel().groups[0].command, "idle");
  await r.stop();
});

test("open and close time out despite regular GPS, including across restart", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000000 });
  const tickMs = (ms) => t.mock.timers.tick(ms);
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink, live;
  const start = () => createRuntime({
    file,
    ha: { connect(x) { sink = x; } },
  });
  let r = start();
  await r.configure(c);
  assert.equal(r.panel().config.requestTimeoutMinutes, 15);
  for (const n of [0, -1, 0.5, null, "15"])
    assert.throws(() => validate({ ...c, requestTimeoutMinutes: n }));
  const connect = async (lat) => {
    await new Promise((resolve) => r.subscribeEntities((view) => {
      live = view;
      resolve();
    }));
    sink.snapshot([
      { entity_id: d.position, ...gps(lat) },
      { entity_id: d.destination, ...gps(52) },
      { entity_id: d.presence, state: "on" },
    ], null, {});
  };
  const move = (lat) => sink.event({
    data: { entity_id: d.position, new_state: gps(lat) },
  });
  const check = (command) => {
    assert.equal(r.panel().groups[0].command, command);
    for (const e of live.entities.filter((e) => e.kind.endsWith("_request")))
      assert.equal(e.value, String(e.kind === command + "_request"));
  };
  await connect(52.02);
  move(52.001);
  for (let i=0;i<20;i++) { tickMs(30000); move(52.001); }
  move(52.005);
  move(52.001);
  await r.stop();
  r = start();
  await connect(52.001);
  for (let i=0;i<9;i++) { tickMs(30000); move(52.001); }
  tickMs(29999);
  check("open");
  tickMs(1);
  check("idle");
  assert.equal(r.history().rows[0].reason, "timeout");
  move(52.02);
  check("idle");
  move(52.001);
  move(52.02);
  check("close");
  tickMs(30000);
  move(52.02);
  await r.configure({ ...c, requestTimeoutMinutes: 1 });
  tickMs(29999);
  check("close");
  tickMs(1);
  check("idle");
  assert.equal(r.history().rows[0].cleared, "close");
  await r.stop();
});

test("each car has its own deadline while the shared gate remains open", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000000 });
  let sink;
  const r = createRuntime({
    file: (await mkdtemp(tmpdir() + "/geo-")) + "/state",
    ha: { connect(x) { sink = x; } },
    request: async () => ({ ok: true }),
  });
  const cars = ["A", "B"].map((name) => ({
    ...d, name, gear: "sensor." + name.toLowerCase(),
  }));
  await r.configure({ ...c, devices: cars, requestTimeoutMinutes: 2 });
  sink.snapshot([
    { entity_id: d.position, ...gps(52) },
    { entity_id: d.presence, state: "on" },
    ...cars.map(({ gear }) => ({ entity_id: gear, state: "p" })),
  ], null, {});
  for (const car of cars) {
    sink.event({ data: { entity_id: car.gear, new_state: { state: "d" } } });
    for (let i=0;i<2;i++) {
      t.mock.timers.tick(30000);
      sink.event({data:{entity_id:d.position,new_state:gps(52)}});
    }
  }
  assert.deepEqual(r.panel().groups[0].holders, ["B"]);
  assert.equal(r.panel().groups[0].command, "open");
  t.mock.timers.tick(60000);
  assert.equal(r.panel().groups[0].command, "idle");
  assert.equal(r.history().rows.some((row) => row.action === "close"), false);
  await r.stop();
});

test("cards report proximity, navigation, gear and occupancy without raw coordinates", async () => {
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  let sink;
  const r = createRuntime({ file, ha:{connect(api) {sink = api;}}, request:async()=>({ok:true}) });
  const tracker = { type:"tracker", name:"GPS", position:"sensor.phone_geocoded_location", places:[{...p,drive:false,navigate:false}] };
  await r.configure({...c, devices:[{...d,carIcon:"modelY2022"},tracker]});
  sink.snapshot([
    {entity_id:d.position,...gps(52.02)},
    {entity_id:d.destination,...gps(52)},
    {entity_id:d.presence,state:"on"},
    {entity_id:d.gear,state:"drive"},
    {entity_id:tracker.position,state:"Example Street",attributes:{location:[52,21]}},
  ],null,{});
  const send = (entity_id,new_state) => sink.event({data:{entity_id,new_state}});
  send(d.position,gps(52.001));
  const [car,tag] = r.widgetView().statuses;
  assert.equal(car.carIcon, "modelY2022");
  assert.equal(tag.carIcon, undefined);
  assert.equal(car.trend,"approaching");
  assert.equal(car.value,"near");
  assert.equal(car.meters,111);
  assert.ok(car.progress > 0 && car.progress < 1);
  assert.equal(car.navigation,"matched");
  assert.equal(car.destinationName,"Dom");
  assert.equal(car.gear,"D");
  assert.equal(car.occupied,true);
  assert.equal(tag.value,"inside");
  send(tracker.position, {state:"Example Street", attributes:{location:"52.001, 21"}});
  assert.equal(r.panel().statuses[1].meters, 111);
  assert.equal(r.widgetView().statuses[1].value, "near");
  send(tracker.position, {state:"Example Street", attributes:{Location:"52.0001, 21"}});
  assert.equal(r.widgetView().statuses[1].value, "inside");
  assert.equal(r.panel().statuses[1].meters, 11);
  assert.ok(!("gear" in tag) && !("navigation" in tag));
  assert.equal(r.panel().statuses[0].deviceId,"car_lodz_1");
  for (const key of ["pos","target","latitude","longitude","center","trail"])
    assert.ok(!(key in car));
  const current = () => r.widgetView().statuses[0];
  send(d.position,gps(52.03));
  send(d.destination,gps(53));
  send(d.presence,{state:"off"});
  assert.equal(current().trend,"departing");
  assert.equal(current().navigation,"elsewhere");
  assert.equal(current().occupied,false);
  send(d.destination,{state:"idle"});
  assert.equal(current().navigation,"inactive");
  for (const entity of [d.position,d.destination,d.gear,d.presence])
    send(entity,{state:"unavailable"});
  assert.equal(current().meters,null);
  assert.equal(current().navigation,"unknown");
  assert.equal(current().occupied,null);
  assert.equal(current().gear,null);
  sink.connection(false,"disconnected");
  assert.equal(r.widgetView().statuses[1].value,"unknown");
  await r.stop();
});

test("GPS motion threshold, accuracy, stop, signal loss and five minute expiry", async (t) => {
  t.mock.timers.enable({apis:["Date","setTimeout"],now:1000000});
  let sink, rows;
  const file = (await mkdtemp(tmpdir() + "/geo-")) + "/state";
  const options = { file, ha:{connect(x){sink=x;}} };
  const runtime = createRuntime(options);
  await runtime.configure(c);
  const subscribe = r => new Promise(resolve => r.subscribeEntities(view => {
    rows = Object.fromEntries(view.entities.filter(x => x.motion).map(x => [x.kind,x.value]));
    resolve();
  }));
  await subscribe(runtime);
  const fix = m => ({entity_id:d.position, ...gps(52 + m * 180 / (Math.PI*6371000)), last_updated:new Date().toISOString()});
  const move = m => {
    t.mock.timers.tick(30000);
    sink.event({data:{entity_id:d.position,new_state:fix(m)}});
  };
  sink.snapshot([fix(0)],null,{});
  assert.equal(rows.driving,"unavailable");
  move(50);
  assert.equal(rows.speed,6);
  assert.equal(rows.motion,"walking");
  assert.equal(rows.driving,"off");
  move(150);
  assert.equal(rows.speed,12);
  const card = () => runtime.widgetView().statuses[0];
  assert.equal(card().speed, 12);
  assert.equal(card().motion, "driving");
  assert.equal(card().driving, true);
  assert.equal(rows.driving,"on");
  move(151);
  assert.equal(rows.motion,"stationary");
  assert.equal(card().driving, false);
  assert.equal(card().drivingLast5Min, true);
  assert.equal(rows.driving_last_5_min,"on");
  t.mock.timers.tick(120000);
  assert.equal(rows.driving,"unavailable");
  await runtime.stop();
  const restored = createRuntime(options);
  sink.snapshot([],null,{});
  await subscribe(restored);
  t.mock.timers.tick(149999);
  assert.equal(rows.driving_last_5_min,"on");
  t.mock.timers.tick(1);
  assert.equal(rows.driving_last_5_min,"off");
  assert.equal(restored.widgetView().statuses[0].drivingLast5Min, false);
  await restored.stop();
});

test("geocoded location accepts coordinate pairs and rejects invalid GPS", () => {
  const geo = (location) => ({ state: "Example Street", attributes: { location } });
  for (const pair of [[52.1, -21.2], "52.1, -21.2", ["52.1", "-21.2"]])
    assert.deepEqual(point(geo(pair)), [52.1, -21.2]);
  for (const bad of [null, [null, 21], " ,21", "52,21,5", "91,0", [52, 181], "Street, 21"])
    assert.equal(point(geo(bad)), null);
  assert.equal(point({ ...geo([52, 21]), state: "unavailable" }), null);
  assert.deepEqual(point({ attributes: { latitude: 0, longitude: 0, location: [52, 21] } }), [0, 0]);
});

test("iPhone geocoded Location accepts arrays and text with line breaks", () => {
  const fix = (Location) => ({
    entity_id: "sensor.iphone_geocoded_location",
    state: "Example Street",
    attributes: { Location },
  });
  const coords = [52.12345678901234, 21.12345678901234];
  assert.deepEqual(point(fix(coords)), coords);
  assert.deepEqual(point(fix(coords.join(",\n "))), coords);
  assert.equal(point(fix("N/A")), null);
  assert.equal(point(fix([91, 21])), null);
});

test("D holds measured driving at zero for 60 s without rearming on repeated stops or P", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 1000000 });
  let sink, rows;
  const runtime = createRuntime({
    file: (await mkdtemp(tmpdir() + "/geo-")) + "/state",
    ha: { connect(x) { sink = x; } },
  });
  await runtime.configure(c);
  await new Promise(resolve => runtime.subscribeEntities(view => {
    rows = Object.fromEntries(view.entities.filter(x => x.motion).map(x => [x.kind, x.value]));
    resolve();
  }));
  const event = (entity_id, value) => sink.event({ data: {
    entity_id, new_state: { ...value, last_updated: new Date().toISOString() },
  } });
  const move = lat => {
    t.mock.timers.tick(10000);
    event(d.position, gps(lat));
  };
  sink.snapshot([{entity_id:d.position,...gps(52)}, {entity_id:d.gear,state:"D"}],null,{});
  move(52);
  assert.equal(rows.driving, "off");
  move(52.001);
  move(52.001);
  assert.equal(rows.speed, 0);
  assert.equal(rows.motion, "driving");
  event(d.gear, {state:"reverse"});
  assert.equal(runtime.widgetView().statuses[0].driving, true);
  move(52.001);
  t.mock.timers.tick(49999);
  assert.equal(rows.driving, "on");
  t.mock.timers.tick(1);
  assert.equal(rows.motion, "stationary");
  assert.equal(runtime.widgetView().statuses[0].driving, false);
  move(52.002);
  move(52.002);
  assert.equal(rows.driving, "on");
  event(d.gear, {state:"P"});
  assert.equal(rows.driving, "off");
  t.mock.timers.tick(1000);
  event(d.gear, {state:"drive"});
  assert.equal(rows.driving, "off");
  await runtime.stop();
});

test("typed car events reach individual and group pairs; crossing back restores arrival", async(t) => {
  t.mock.timers.enable({apis:["Date","setTimeout"],now:1000000});
  let sink, view;
  const r = createRuntime({
    file:(await mkdtemp(tmpdir()+"/geo-"))+"/state",
    ha:{connect(x){sink=x;}},
  });
  t.after(() => r.stop());
  await r.configure(c);
  await new Promise(resolve => r.subscribeEntities(v => {view=v; resolve();}));
  sink.snapshot([
    {entity_id:d.position,...gps(52)},
    {entity_id:d.destination,...gps(52)},
    {entity_id:d.gear,state:"p"},
    {entity_id:d.presence,state:"on"},
  ],null,{});
  function send(entity_id,new_state) {
    t.mock.timers.tick(1000);
    sink.event({data:{entity_id,new_state}});
  }
  const move = lat => send(d.position,gps(lat));
  const shift = state => send(d.gear,{state});
  function expect(kind, open) {
    for (const id of ["sensor.place_dom","sensor.car_lodz_1_place_dom"]) {
      const row = view.entities.find(r=>r.id===id+"_open_request");
      assert.equal(row.auto_entry?.kind,kind);
      assert.equal(row.value,String(open));
    }
  }
  shift("d"); expect("D",true);
  shift("p"); expect("P",false);
  shift("d"); move(52.001); expect("departure",false);
  move(52.02); move(52.001); expect("arrival",true);
  move(52); expect("inside",false);
  move(52.001); expect("departure",false);
  t.mock.timers.tick(11000);
  move(52); expect("inside",false);
  shift("p"); expect("parkHome",false);
  shift("d"); move(52.001); move(52.02); move(52.001);
  shift("p"); expect("parkOutside",false);
  move(52); shift("d"); shift("p"); expect("P",false);
  shift("reverse"); expect("D",true);
  assert.equal(r.history().rows[0].reason,"R");
  const signals = () => view.entities.filter(row => row.kind === "open_request")
    .map(row => row.auto_entry);
  const started = signals();
  assert.ok(started.every(event=>event.gear === "R"));
  shift("D"); shift("r"); expect("D",true);
  assert.deepEqual(signals(),started);
  shift("park"); expect("P",false);
  shift("R"); move(52.001); expect("departure",false);
  move(52.02); move(52.001); move(52); expect("inside",false);
  shift("drive"); shift("reverse"); expect("inside",false);
  shift("P"); expect("parkHome",false);
  assert.ok(signals().every(event=>event.gear==="R"));
  shift("r"); move(52.001); move(52.02); move(52.001);
  shift("park"); expect("parkOutside",false);
  move(52); expect("inside",false);
  shift("D"); expect("D",true);
  move(52.001); expect("departure",false);
  move(52); expect("inside",false);
  move(52.0001); expect("inside",false);
  shift("R"); expect("inside",false);
  shift("P"); expect("P",false);
  shift("R"); expect("D",true);
  const opens = r.history().rows.filter(row => row.zone === "inside" && row.action === "open");
  assert.ok(opens.length);
  assert.ok(opens.every(row => row.source === d.gear));
});

test("car and tracker speed inputs update independently without triggering location rules", async (t) => {
  let sink, live;
  const r=createRuntime({
    file:(await mkdtemp(tmpdir()+"/geo-"))+"/state",
    ha:{connect(x){sink=x;}},
  });
  t.after(()=>r.stop());
  const car={...d,speedEntity:"sensor.actual"};
  const tracker={type:"tracker",name:"GPS",position:d.position,speedEntity:"sensor.mobile",
    places:[{...p,navigate:false,drive:false}]};
  assert.throws(()=>validate({...c,devices:[{...car,speedEntity:"sensor.car_lodz_1_speed"}]}));
  await r.configure({...c,devices:[car,tracker]});
  await new Promise(resolve=>r.subscribeEntities(v=>{live=v;resolve();}));
  sink.snapshot([{entity_id:d.position,...gps(52)}, {entity_id:d.gear,state:"D"}],null,{});
  const update=(entity_id,state)=>sink.event({data:{entity_id,new_state:{state,attributes:{unit_of_measurement:"km/h"}}}});
  update(car.speedEntity,"45");
  update(tracker.speedEntity,"4");
  const speed=id=>live.entities.find(x=>x.id===id).value;
  assert.equal(speed("sensor.car_lodz_1_speed"),45);
  assert.equal(speed("sensor.tracker_gps_speed"),4);
  update(car.speedEntity,"0");
  assert.equal(speed("sensor.car_lodz_1_speed"),0);
  assert.equal(speed("binary_sensor.car_lodz_1_driving"),"on");
  assert.equal(r.panel().groups[0].command,"idle");
  assert.ok(r.widgetView().statuses[0].entities.includes(car.speedEntity));
});

test("sparse phone cannot hold or override another device; stale and inaccurate GPS release independently",async t=>{
  t.mock.timers.enable({apis:["Date","setTimeout"],now:1000000});
  let sink;
  const r=createRuntime({file:(await mkdtemp(tmpdir()+"/geo-"))+"/state",
    ha:{connect(x){sink=x;}},request:async()=>({ok:true})});
  t.after(()=>r.stop());
  const devices=["slow","live"].map(name=>({name,type:"tracker",position:"device_tracker."+name,
    places:[{...p,drive:false,navigate:false}]}));
  await r.configure({...c,devices});
  const fix=(i,lat,accuracy=8,age=0)=>{
    const state=gps(lat);
    state.attributes.gps_accuracy=accuracy;
    return {...state,entity_id:devices[i].position,last_updated:new Date(Date.now()-age).toISOString()};
  };
  const send=(...args)=>{
    const new_state=fix(...args);
    sink.event({data:{entity_id:new_state.entity_id,new_state}});
  };
  const holders=()=>r.panel().groups[0].holders;
  const tick=ms=>t.mock.timers.tick(ms);
  sink.snapshot([fix(0,52.02),fix(1,52.02)],null,{});
  for(let i=0;i<10;i++){ tick(30000); send(1,52.01); }
  send(0,52.001);
  assert.deepEqual(holders(),[]);
  assert.equal(r.history().rows[0].reason,"gpsStale");
  tick(1000); send(1,52.001);
  assert.deepEqual(holders(),["live"]);
  send(0,52.01);
  assert.equal(r.history().rows[0].reason,"gpsRecovery");
  tick(10000); send(0,52.001);
  assert.equal(holders().length,2);
  tick(10000); send(0,52.001,110);
  assert.deepEqual(holders(),["live"]);
  assert.equal(r.history().rows[0].reason,"gpsInaccurate");
  tick(24999);
  assert.deepEqual(holders(),["live"]);
  tick(1);
  assert.equal(r.panel().groups[0].command,"idle");
  assert.equal(r.history().rows[0].reason,"gpsStale");
});
test("occupied car can shift out of park at a confirmed home after a long sleep",async t=>{
  t.mock.timers.enable({apis:["Date","setTimeout"],now:1000000});
  let sink;
  const r=createRuntime({file:(await mkdtemp(tmpdir()+"/geo-"))+"/state",
    ha:{connect(x){sink=x;}},request:async()=>({ok:true})});
  t.after(()=>r.stop());
  await r.configure(c);
  sink.snapshot([{entity_id:d.position,...gps(52),last_updated:new Date(10000).toISOString()},
    {entity_id:d.presence,state:"on"},{entity_id:d.gear,state:"p"}],null,{});
  const send=(entity_id,new_state)=>sink.event({data:{entity_id,new_state}});
  send(d.gear,{state:"r"});
  assert.equal(r.panel().groups[0].command,"open");
  send(d.position,gps(52.001));
  assert.equal(r.panel().groups[0].command,"close");
  t.mock.timers.tick(90000);
  assert.equal(r.panel().groups[0].command,"idle");
});

test("reports actual AutoEntry wait and release against the original request",async t=>{
  t.mock.timers.enable({apis:["Date","setTimeout"],now:1000000});
  let sink;
  const r=createRuntime({file:(await mkdtemp(tmpdir()+"/geo-"))+"/state",
    ha:{connect(x){sink=x;}},request:async()=>({ok:true})});
  t.after(()=>r.stop());
  await r.configure(c);
  sink.snapshot([{entity_id:d.position,...gps(52)},
    {entity_id:d.presence,state:"on"},{entity_id:d.gear,state:"d"}],null,{});
  const send=(entity_id,new_state)=>sink.event({data:{entity_id,new_state}});
  send(d.position,gps(52.001));
  const key="sensor.auto_entry_drive_info";
  send(key,{state:"waiting",attributes:{auto_entry:true,entrance:"Gate",geo_wait:[{
    source:"sensor.place_dom_open_request",time:1000000,vehicle:0,action:"close",due:1015000,expires:1075000}]}});
  assert.equal(r.history().rows[0].waits[0].due,1015000);
  t.mock.timers.tick(13000);
  send(key,{state:"idle",attributes:{auto_entry:true}});
  assert.equal(r.history().rows[0].waits[0].end,1013000);
});

test("car icon overrides are independent and fall back to the selected set", () => {
  const device = { ...d, carIcon: "modelY2022", carIcons: {} };
  for (const state of ["parked", "warm", "rolling"]) {
    for (const occupied of [true, false]) {
      const movement = { driving: state === "rolling", drivingLast5Min: state !== "parked" };
      const key = state + (occupied ? "Occupied" : "");
      const image = "data:image/png;base64,iVBORw0KGgoAAA==";
      device.carIcons = { [key]: image };
      validate({ ...c, devices: [device] });
      assert.equal(carIconFor(device, movement, occupied), image);
      assert.equal(carIconFor(device, movement, !occupied), "modelY2022");
      assert.equal(carIconFor(device, movement, null), occupied ? "modelY2022" : image);
    }
  }
  device.carIcons = { parked: "https://example.com/image.jpg" };
  assert.throws(() => validate({ ...c, devices: [device] }), /carIcons/);
});
