import { readFileSync } from "node:fs";
import { writeFile, rename } from "node:fs/promises";
import {
  trend,
  sample,
  decide,
  validate,
  sources,
  prefix,
} from "./web/rules.mjs";

export function createRuntime({
  ha,
  file,
  token = process.env.SUPERVISOR_TOKEN,
  core = process.env.GEO_TRIGGER_HA_URL || "http://supervisor/core",
  request = fetch,
}) {
  let config = { devices: [], language: "auto", widgetsAdminOnly: false },
    logs = [],
    states = new Map(),
    connected = false,
    home,
    queue = Promise.resolve(),
    saving = false;
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    config = validate(data.config);
    logs = data.logs;
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const trends = new Map(),
    proximity = new Map(),
    trails = new Map(),
    last = new Map();
  function enqueue(task) {
    const done = queue.then(task);
    queue = done.catch((e) => console.error(e.message));
    return done;
  }
  async function persist(c = config) {
    await writeFile(file + ".tmp", JSON.stringify({ config: c, logs }), {
      mode: 0o600,
    });
    await rename(file + ".tmp", file);
  }
  function log(row) {
    logs.unshift({ time: Date.now(), ...row });
    // Keep distant GPS traffic from evicting arrivals and local routes.
    const distant = (r) => r.zone === "outside" && r.reason === "sample";
    const group = distant(row);
    if (logs.length > 500) {
      let count = 0;
      const excess = logs.findIndex(
        (r) => distant(r) === group && ++count > 500,
      );
      if (excess >= 0) logs.splice(excess, 1);
    }
    if (!saving) {
      saving = true;
      setTimeout(() => {
        saving = false;
        enqueue(() => persist());
      }, 500).unref();
    }
    return logs[0];
  }
  const places = () =>
    config.devices.flatMap((d) =>
      d.places.map((p) => ({ d, p, id: prefix(d, p) })),
    );
  const outputs = () =>
    places().flatMap(({ id }) =>
      ["open", "close"].map((a) => "sensor." + id + "_" + a + "_request"),
    );
  async function publish(id, state) {
    const existing = states.get(id);
    if (existing && existing.attributes?.geo_trigger !== true)
      throw Error("ID collision: " + id);
    const result = await request(core + "/api/states/" + id, {
      method: state ? "POST" : "DELETE",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      signal: AbortSignal.timeout(6000),
      body: state
        ? JSON.stringify({
            state,
            attributes: { geo_trigger: true, icon: "mdi:map-marker-radius" },
          })
        : undefined,
    });
    if (!result.ok) throw Error(id + " HTTP " + result.status);
  }
  function updateProximity(id, now, direction) {
    trends.set(id, direction);
    for (const [suffix, value] of Object.entries({
      zone: now.pos ? now.zone : "unavailable",
      trend: direction,
    })) {
      const sensor = "sensor." + id + "_proximity_" + suffix;
      if (proximity.get(sensor) === value) continue;
      proximity.set(sensor, value);
      enqueue(() => publish(sensor, value)).catch((e) => {
        proximity.delete(sensor);
        log({ reason: "error", detail: e.message });
      });
    }
  }
  function sync() {
    trends.clear();
    proximity.clear();
    trails.clear();
    if (!connected) return;
    const wanted = new Set(outputs());
    for (const { id } of places())
      for (const suffix of ["zone", "trend"])
        wanted.add("sensor." + id + "_proximity_" + suffix);
    for (const id of new Set([
      ...wanted,
      ...[...states.values()]
        .filter(
          (s) =>
            s.attributes?.geo_trigger === true &&
            /^sensor\.(car|tracker)_.+_place_.+_((open|close)_request|proximity_(zone|trend))$/.test(
              s.entity_id,
            ),
        )
        .map((s) => s.entity_id),
    ])) {
      if (
        wanted.has(id) &&
        (/_proximity_(zone|trend)$/.test(id) ||
          states.get(id)?.attributes?.geo_trigger === true)
      )
        continue;
      enqueue(() => publish(id, wanted.has(id) ? "idle" : null)).catch((e) =>
        log({ reason: "error", detail: e.message }),
      );
    }
    for (const { d, p, id } of places()) {
      const now = sample(d, p, states);
      const { pos } = now;
      updateProximity(id, now, "unknown");
      if (pos) trails.set(id, [[...pos, Date.now()]]);
    }
  }
  function event({ data: { entity_id: key, new_state: s } }) {
    if (s?.last_updated && states.get(key)?.last_updated >= s.last_updated)
      return;
    for (const { d, p, id } of places()) {
      if (!sources(d).includes(key)) continue;
      const prev = sample(d, p, states);
      const now = sample(d, p, { get: (k) => (k === key ? s : states.get(k)) });
      if (key === d.position)
        updateProximity(id, now, trend(prev.meters, now.meters));
      const result = decide(d, p, prev, now, key);
      const time = Date.now();
      let trail = (trails.get(id) || []).filter((a) => time - a[2] < 900000);
      if (!now.pos) trail = [];
      else if (key === d.position || !trail.length)
        trail = [...trail.slice(-59), [...now.pos, time]];
      trails.set(id, trail);
      if (
        result.reason === "sample" &&
        key !== d.position &&
        prev.gear === now.gear &&
        prev.present === now.present &&
        prev.target === now.target
      )
        continue;
      if (
        result.reason === "sample" &&
        key === d.position &&
        now.zone === prev.zone &&
        now.pos?.every((v, i) => v === prev.pos[i]) &&
        logs.some((r) => r.id === id && time - r.time < 60000)
      )
        continue;
      const row = log({
        trend: trends.get(id),
        place: p,
        time,
        id,
        name: d.name + " · " + p.name,
        source: key,
        ...now,
        ...result,
        ...(result.reason !== "sample" ? { trail } : {}),
      });
      if (!result.action) continue;
      const sensor = "sensor." + id + "_" + result.action + "_request";
      row.sensor = sensor;
      if (time - (last.get(sensor) || 0) < 30000) {
        row.status = "duplicate";
        continue;
      }
      last.set(sensor, time);
      row.status = "pending";
      enqueue(async () => {
        if (
          !connected ||
          !outputs().includes(sensor) ||
          Date.now() - time > 10000
        )
          throw Error("Expired");
        await publish(sensor, new Date(time).toISOString());
        row.status = "sent";
      })
        .catch((e) => {
          last.delete(sensor);
          row.status = "error";
          row.detail = e.message;
        })
        .finally(() => enqueue(() => persist()));
    }
    if (s) states.set(key, s);
    else states.delete(key);
  }
  const disconnect = ha.connect({
    snapshot(list, tz, c) {
      states = new Map(list.map((s) => [s.entity_id, s]));
      home = [c.latitude, c.longitude];
      connected = true;
      log({ reason: "online" });
      sync();
    },
    event,
    connection(ok, detail) {
      connected = ok;
      log({ reason: "disconnected", detail });
    },
  });
  return {
    async loaded() {
      try {
        return (await ha.call("geo_trigger/status")).version === "0.1.0";
      } catch {
        return false;
      }
    },
    configure(c) {
      validate(c);
      return enqueue(async () => {
        await persist(c);
        config = c;
        log({ reason: "saved" });
        sync();
      });
    },
    panel: () => ({
      config,
      logs,
      home,
      connected,
      entities: [...states.keys()].sort(),
      live: places().map(({ d, p, id }) => ({
        id,
        trend: trends.get(id),
        ...sample(d, p, states),
      })),
    }),
    widgetView: () => ({
      connected,
      widgetsAdminOnly: config.widgetsAdminOnly,
      statuses: places().map(({ d, p, id }) => ({
        id,
        name: d.name + " · " + p.name,
        zone: p.name,
        value: connected ? sample(d, p, states).zone : "unknown",
        entities: sources(d),
      })),
    }),
    async stop() {
      disconnect?.();
      await enqueue(() => persist());
    },
  };
}
