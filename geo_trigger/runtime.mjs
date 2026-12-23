import { Motion } from "./motion.mjs";
import { openHistory } from "./history.mjs";
import { readFileSync } from "node:fs";
import { writeFile, rename } from "node:fs/promises";
import {
  slug,
  linked,
  trend,
  sample,
  point,
  distance,
  decide,
  travelGear,
  parkGear,
  entersPark,
  destinationMatches,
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
  const motion = new Motion();
  const lastPositionUpdate = new Map();
  let positionCadence = new Map();
  let motionTimer;
  const holds = new Map(),
    versions = new Map();
  let config = validate({
      places: [],
      devices: [],
      language: "auto",
      widgetsAdminOnly: false,
    }),
    legacy = [],
    states = new Map(),
    connected = false,
    home,
    queue = Promise.resolve(),
    native = false,
    saveTimer;
  try {
    const data = JSON.parse(readFileSync(file, "utf8"));
    config = validate(data.config);
    native = data.native === true;
    motion.recent = new Map(data.recent || []);
    positionCadence = new Map(data.positionCadence || []);
    legacy = data.logs ?? [];
    for (const [id, held] of data.holds || []) {
      if (held.resumed) continue;
      // Older versions only recorded the activation time in the journey log.
      held.startedAt ??= legacy.find((r) =>
        r.id === id && r.action === held.action && r.status === "active"
      )?.time ?? Date.now();
      holds.set(id, held);
    }
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
  }
  const history = openHistory(file + ".sqlite", legacy, config);
  const migrated = legacy.length > 0;
  legacy = [];
  const cleanup = setInterval(() => {
    try { history.prune(config); }
    catch (error) { console.error("History cleanup:", error.message); }
  }, 3600000);
  cleanup.unref();
  const trends = new Map(),
    proximity = new Map(),
    trails = new Map();
  function enqueue(task) {
    const done = queue.then(task);
    queue = done.catch((e) => console.error(e.message));
    return done;
  }
  async function persist(c = config) {
    const positions = new Set(c.devices.map(d => d.position));
    await writeFile(
      file + ".tmp",
      JSON.stringify({ config: c, native, recent: [...motion.recent], holds: [...holds],
        positionCadence: [...positionCadence].filter(([id]) => positions.has(id)),
      }),
      {
        mode: 0o600,
      },
    );
    await rename(file + ".tmp", file);
  }
  if (migrated) enqueue(() => persist());
  const lastCommands = new Map(), waiting = new Map();
  function observeWait(key, state) {
    const attrs = state?.attributes;
    const pending = attrs?.auto_entry === true && Array.isArray(attrs.geo_wait) &&
      !["unavailable","unknown"].includes(state.state) ? attrs.geo_wait : [];
    const current = new Map();
    for (const wait of pending) {
      if (!wait || !["open","close"].includes(wait.action)) continue;
      for (const {id,d,p} of places()) {
        if (![id,"place_"+slug(p.name)].some(base=>wait.source==="sensor."+base+"_open_request")) continue;
        const row = lastCommands.get(id);
        if (!row || row.status !== "active") continue;
        if (wait.time != null ? row.time !== wait.time || (wait.vehicle != null && wait.vehicle !== config.devices.indexOf(d))
            : row.action !== wait.action || holds.get(id)?.action !== wait.action) continue;
        const prior = waiting.get(key)?.get(row);
        if (prior) { current.set(row,prior); continue; }
        const item = {entry: String(attrs.entrance || key),action: wait.action,
          due:wait.due, expires:wait.expires ?? deadline(holds.get(id) ?? {startedAt:row.time})};
        (row.waits ??= []).push(item);
        current.set(row,item);
        history.saveWaits(row);
      }
    }
    for (const [row,item] of waiting.get(key) ?? []) {
      if (current.has(row)) continue;
      item.end=Date.now();
      history.saveWaits(row);
    }
    if (current.size) waiting.set(key,current);
    else waiting.delete(key);
  }
  function log(row) {
    row.time ??= Date.now();
    try {
      history.append(row);
      if (row.action && row.sensor) lastCommands.set(row.id,row);
    } catch (error) {
      // A failed history write must not interrupt active request processing.
      console.error("History write:", error.message);
    }
    if (!row.sensor) return row;
    scheduleSave();
    return row;
  }
  function scheduleSave() {
    if (!saveTimer) {
      saveTimer = setTimeout(() => {
        saveTimer = undefined;
        enqueue(() => persist());
      }, 500);
      saveTimer.unref();
    }
  }
  function observePositionUpdate(id, state) {
    if (!connected || !point(state)) return;
    const received = Date.now();
    const time = state.last_updated ? Date.parse(state.last_updated) : received;
    if (!Number.isFinite(time) || time > received + 5000) return;
    const last = lastPositionUpdate.get(id);
    if (last != null && time <= last) return;
    lastPositionUpdate.set(id, time);
    if (last == null) return;
    const gap = time - last;
    const stats = positionCadence.get(id);
    positionCadence.set(id, stats ? {
      count: stats.count + 1,
      min: Math.min(stats.min, gap),
      max: Math.max(stats.max, gap),
      total: stats.total + gap,
    } : { count: 1, min: gap, max: gap, total: gap });
    scheduleSave();
  }
  const places = () =>
    config.devices.flatMap((d) =>
      linked(config, d).map((p) => ({ d, p, id: prefix(d, p) })),
    );
  function widgetStatuses() {
    return config.devices.flatMap((d) => {
      const movement = connected ? motion.deviceReading(d) : {};
      const links = linked(config, d);
      const state = connected && d.destination ? states.get(d.destination) : null;
      const inactive = ["off", "idle", "none", "inactive"].includes(state?.state?.toLowerCase());
      const target = inactive ? null : point(state);
      const match = target && links
        .map(p => ({ p, meters: distance(target, p.center) }))
        .filter(({ p, meters }) => meters <= p.tolerance)
        .sort((a, b) => a.meters - b.meters)[0]?.p;
      const navigation = !d.destination ? "unconfigured" : match ? "matched" :
        target ? "elsewhere" : inactive
          ? "inactive" : "unknown";
      return links.map(p => {
        const id = prefix(d, p);
        const reading = connected ? sample(d, p, states) : {};
        const { meters, zone } = reading;
        const progress = !reading.pos ? null :
          zone === "inside" ? 1 - meters / p.inside :
          zone === "near" ? (p.near - meters) / (p.near - p.inside) :
          zone === "horizon" ? (p.horizon - meters) / (p.horizon - p.near) :
          p.horizon / meters;
        const gear = reading.gear;
        return {
          id, name: d.name + " · " + p.name, device: d.name,
          deviceId: d.type + "_" + slug(d.name), kind: d.type, zone: p.name,
          value: zone ?? "unknown", meters: reading.pos ? Math.round(meters) : null,
          progress: progress == null ? null : Math.round(progress * 100) / 100, trend: reading.pos ? trends.get(id) ?? "unknown" : "unknown",
          ...(d.type === "car" ? {
            navigation, destinationName: match?.name,
            occupied: !d.presence ? undefined : reading.present ? true : reading.empty ? false : null,
            gear: !d.gear ? undefined : !gear || ["unknown","unavailable"].includes(gear)
              ? null : ({park:"P",drive:"D",reverse:"R",neutral:"N"})[gear] ?? (/^[pdrnbs][0-9]?$/.test(gear) ? gear.toUpperCase() : null),
          } : {}),
          ...movement,
          entities: [...sources(d), ...(d.speedEntity ? [d.speedEntity] : [])],
        };
      });
    });
  }
  const outputs = () =>
    places().flatMap(({ id }) =>
      ["open", "close"].map((a) => "sensor." + id + "_" + a + "_request"),
    );
  async function publish(id, state, extra = {}) {
    if (native) return;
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
            attributes: {
              ...extra,
              geo_trigger: true,
              icon: "mdi:map-marker-radius",
            },
          })
        : undefined,
    });
    if (!result.ok) throw Error(id + " HTTP " + result.status);
  }
  function updateProximity(id, now, direction) {
    trends.set(id, direction);
    if (native) return;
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
  const commandId = (p) => "sensor.place_" + slug(p.name) + "_command";
  const pair = (base) =>
    ["open", "close"].map((a) => base + "_" + a + "_request");
  const members = (p) =>
    places().filter((x) => commandId(x.p) === commandId(p));
  function group(p) {
    const active = members(p).filter((x) => holds.has(x.id));
    const holders = active
      .filter((x) => holds.get(x.id).action === "open")
      .map((x) => x.d.name);
    return {
      groupSensor: commandId(p),
      holders,
      closers: active.filter(x=>holds.get(x.id).action === "close").map(x=>x.d.name),
      command: holders.length ? "open" : active.length ? "close" : "idle",
    };
  }
  // Only live transitions may authorize an unlock. Never restore these from disk.
  const journeys = new Map(), entryEvents = new Map(), resumedApproaches = new Map();
  function entryEvent(sensor) {
    const event = entryEvents.get(sensor);
    if (!event || !sensor.startsWith("sensor.place_")) return event;
    // A close from one car must never override another holder of the shared gate.
    const others = places().filter(({p, id}) =>
      sensor === "sensor.place_" + slug(p.name) + "_open_request" &&
      holds.get(id)?.action === "open" && id !== event.source);
    const { source, ...signal } = event;
    return { ...signal,
      otherOpen: others.some(({id}) => !holds.get(id).resumed),
      ...(others.some(({id}) => holds.get(id).resumed) && { otherResumed: true }),
    };
  }
  // Position events alone refresh this clock. Gear, speed and presence do not.
  const fixes = new Map();
  const freshness = d => d.type === "tracker" ? 45000 : 90000;
  function observeFix({id,d,p}, state, reading, snapshot = false) {
    const now = Date.now(), old = fixes.get(id), maxGap = freshness(d);
    const time = state?.last_updated ? Date.parse(state.last_updated) : snapshot && old ? old.time : now;
    const accuracy = Number(state?.attributes?.gps_accuracy ?? state?.attributes?.horizontal_accuracy ?? 0);
    const limit = Math.min(50,p.inside);
    const valid = reading.pos && Number.isFinite(time) && time <= now + 5000 &&
      Number.isFinite(accuracy) && accuracy >= 0 && accuracy <= limit;
    const leavingPark = old?.home && d.type === "car" && holds.get(id)?.action === "open" &&
      ["D","R"].includes(holds.get(id).reason);
    const gap = old && !leavingPark ? time - old.time : 0;
    let recovery = leavingPark ? 0 : old?.recovery ?? 0;
    if (!valid || now-time >= maxGap || gap >= maxGap) recovery = d.type === "tracker" ? 2 : 1;
    else if (!snapshot && recovery && (gap > 0 || !state.last_updated)) recovery--;
    const reason = !reading.pos ? "unknown" :
      !(accuracy >= 0 && accuracy <= limit) ? "gpsInaccurate" :
      !valid || now-time >= maxGap || gap >= maxGap ? "gpsStale" :
      recovery ? "gpsRecovery" : null;
    const detail = reason === "gpsInaccurate" ? accuracy + " m / " + limit + " m" :
      reason === "gpsStale" ? Math.round(Math.max(gap, now-time)/1000) + " s" :
      reason === "gpsRecovery" ? String(recovery) : undefined;
    // A long park at a known home does not invalidate an explicit gear change.
    const home = !!(valid && reading.zone === "inside" && (!reason || old?.home || (snapshot && !old)));
    fixes.set(id,{time:Number.isFinite(time) ? time : now, recovery, reason, detail, home, accuracy,
      until: reason ? 0 : Math.min(now,time)+maxGap});
  }
  function invalidate(item, reason, detail) {
    const {id,d,p} = item;
    journeys.delete(id);
    const approach = resumedApproaches.get(id);
    if (approach) {
      approach.fix = null;
      approach.steps = 0;
    }
    const sensor = "sensor." + id + "_open_request";
    const previous = entryEvents.get(sensor);
    const cancel = previous && !["vacant","unreliable","inside"].includes(previous.kind);
    if (cancel) {
      const event = {kind:"unreliable",time:Date.now(),vehicle:previous.vehicle};
      entryEvents.set(sensor,event);
      entryEvents.set("sensor.place_"+slug(p.name)+"_open_request",{...event,source:id});
    }
    if (holds.has(id)) clearRequest(item,reason,detail);
    else if (cancel) publishGroup(p);
  }
    function resumeApproach(d, p, id, key, prev, now, fix, result, time) {
      if (d.type !== "car") return;
      if (!now.present || !travelGear(now.gear) || (now.pos && now.zone !== "near")) {
        resumedApproaches.delete(id);
        return;
      }
      if (key === d.gear && parkGear(prev.gear) && now.zone === "near")
        resumedApproaches.set(id, { started: time, expires: time + 3 * freshness(d), fix: null, steps: 0 });
      const candidate = resumedApproaches.get(id);
      if (!candidate) return;
      if (time >= candidate.expires || holds.get(id)?.reason === "arrival") {
        resumedApproaches.delete(id);
        return;
      }
      if (!destinationMatches(p, now) || fix.reason || time >= fix.until) {
        candidate.fix = null;
        candidate.steps = 0;
        return;
      }
      if (key !== d.position || fix.time < candidate.started) return;
      const last = candidate.fix;
      if (!last) {
        candidate.fix = { meters: now.meters, accuracy: fix.accuracy };
        return;
      }
      const delta = last.meters - now.meters;
      if (Math.abs(delta) < Math.max(5, last.accuracy + fix.accuracy)) return;
      candidate.fix = { meters: now.meters, accuracy: fix.accuracy };
      candidate.steps = delta > 0 ? candidate.steps + 1 : 0;
      if (candidate.steps < 2) return;
      resumedApproaches.delete(id);
      Object.assign(result, { reason: "arrival", action: "open", resumed: true });
    }
  function qualityDeadline(id) {
    const event = entryEvents.get("sensor."+id+"_open_request");
    if (!holds.has(id) && (!event || ["vacant","unreliable","inside"].includes(event.kind))) return Infinity;
    return fixes.get(id)?.until ?? Infinity;
  }
  function carTransition(d, p, id, key, prev, now, result, time) {
    if (d.type !== "car") return;
    const vehicle = config.devices.indexOf(d);
    if (!now.present || !d.presence) {
      journeys.delete(id);
      delete result.action;
      if (prev.present) {
        const cancel = { kind: "vacant", vehicle, time };
        entryEvents.set("sensor." + id + "_open_request", cancel);
        entryEvents.set("sensor.place_" + slug(p.name) + "_open_request", { ...cancel, source: id });
      }
      return;
    }
    const trip = journeys.get(id);
    const held = holds.get(id);
    const parked = parkGear(now.gear);
    const shift = p.drive && d.presence && now.present && key === d.gear &&
      entersPark(prev.gear, now.gear);
    const entering = key === d.position && now.zone === "inside" && prev.zone !== "inside";
    // A GPS return cancels a pending departure without inventing a gear shift.
    // Keep arrival evidence separate from the gate's OPEN request.
    const quickReturn = entering && prev.zone === "near" && trip?.left != null &&
      time - trip.left <= 15000;
    const inbound = trip?.startedAt != null && time < deadline(trip) &&
      (held?.reason === "arrival" || trip.inside || quickReturn);
    if (held?.reason === "arrival" && now.zone === "outside" && !now.empty) {
      result.reason = "passed";
      result.action = "close";
    }
    if (shift && now.zone === "near" &&
        (held?.reason === "arrival" || (trip?.left != null && time - trip.left < 15000))) {
      result.reason = "parkOutside";
      result.action = "close";
    }
    const parkedHome = shift && now.zone === "inside" && trip?.inside &&
      inbound && result.reason === "P";
    if (result.reason === "departure") {
      journeys.set(id, { left: time, startedAt: inbound ? trip.startedAt : undefined });
    } else if (result.reason === "arrival" && result.action === "open") {
      journeys.set(id, { startedAt: time });
    } else if (!now.present || !now.pos || now.zone === "outside" ||
               parked || ["D", "R"].includes(result.reason)) {
      journeys.delete(id);
    } else if (entering) {
      if (inbound && p.drive && d.presence && travelGear(now.gear))
        journeys.set(id, { startedAt: trip.startedAt, inside: true });
      else journeys.delete(id);
    }
    if (!result.action && !entering) return;
    // D is the existing AutoEntry rule for leaving Park. "inside" is only
    // a cancellation signal and must never be treated as an actuator command.
    const kind = entering ? "inside" : result.reason === "R" ? "D" : result.reason;
    const event = { kind: parkedHome ? "parkHome" : result.resumed ? "resumedArrival" : kind, time, vehicle };
    if (key === d.gear) {
      const travel = shift ? prev.gear : now.gear;
      if (travelGear(travel)) event.gear = ["r", "reverse"].includes(travel) ? "R" : "D";
    }
    entryEvents.set("sensor." + id + "_open_request", event);
    entryEvents.set("sensor.place_" + slug(p.name) + "_open_request", { ...event, source: id });
  }
  const published = new Map();
  function publishGroup(p, row, attempt = 0) {
    if (native) return;
    const { groupSensor, command } = group(p);
    const token = {};
    versions.set(groupSensor, token);
    const values = new Map();
    const add = (base, action) =>
      pair(base).forEach((sensor, i) =>
        values.set(sensor, String(action === (i ? "close" : "open"))),
      );
    add("sensor.place_" + slug(p.name), command);
    for (const { id } of members(p)) add("sensor." + id, holds.get(id)?.action);
    const stale = () => !connected || token !== versions.get(groupSensor);
    enqueue(async () => {
      // Lower all conflicting outputs before raising the next one.
      for (const value of ["false", "true"]) {
        for (const [sensor, state] of values) {
          if (stale()) return;
          const event = entryEvent(sensor);
          const signature = JSON.stringify([state, event]);
          if (state !== value || published.get(sensor) === signature) continue;
          await publish(sensor, state, event ? { auto_entry: event } : {});
          published.set(sensor, signature);
        }
      }
      if (!stale() && published.get(groupSensor) !== command) {
        await publish(groupSensor, command);
        published.set(groupSensor, command);
      }
    }).catch((e) => {
      if (!stale() && attempt < 2 && !e.message.startsWith("ID collision")) {
        setTimeout(() => {
          if (!stale()) publishGroup(p, row, attempt + 1);
        }, 1000).unref();
      } else if (row) {
        row.status = "error";
        row.detail = e.message;
        try { history.update(row); }
        catch (error) { console.error("History update:", error.message); }
      }
      log({ id: row?.id, name: row?.name, reason: "error", detail: e.message });
    });
  }
  function clearRequest({ id, d, p }, reason, source) {
    const cleared = holds.get(id).action;
    holds.delete(id);

    const row = log({
      id,
      name: d.name + " · " + p.name,
      reason,
      source,
      cleared,
      sensor: "sensor." + id + "_" + cleared + "_request",
      place: p,
      ...sample(d, p, states),
      ...group(p),
    });
    if (connected) publishGroup(p, row);
  }
  let timer, nextDeadline = Infinity;
  const deadline = (held) => held.startedAt + config.requestTimeoutMinutes * 60000;
  function expireRequests() {
    const now = Date.now();
    let changed = false;
    for (const item of places()) {
      const held = holds.get(item.id);
      if (qualityDeadline(item.id) <= now && (!held || deadline(held) > now)) {
        invalidate(item,"gpsStale",freshness(item.d)/1000 + " s");
        changed = true;
        continue;
      }
      if (!held || deadline(held) > now) continue;
      clearRequest(item, "timeout", config.requestTimeoutMinutes + " min");
      changed = true;
    }
    return changed;
  }
  function scheduleTimeout() {
    clearTimeout(timer);
    nextDeadline = Infinity;
    for (const held of holds.values())
      nextDeadline = Math.min(nextDeadline, deadline(held));
    for (const id of fixes.keys()) nextDeadline = Math.min(nextDeadline,qualityDeadline(id));
    if (!Number.isFinite(nextDeadline)) return;
    timer = setTimeout(() => {
      if (expireRequests()) notifyCore();
      scheduleTimeout();
    }, Math.min(2147483647, Math.max(0, nextDeadline - Date.now())));
    timer.unref();
  }
  function expired(held, now, d, p) {
    if (d.type === "car" && !now.present) return true;
    if (held.reason === "arrival")
      return now.zone === "inside" || now.zone === "outside" || now.empty;
    if (held.reason === "parkOutside")
      return now.zone !== "near" || !parkGear(now.gear);
    if (held.reason === "passed") return now.zone !== "outside";
    if (!now.present) return true;
    if (["D", "R", "P"].includes(held.reason)) {
      if (!p.drive || !d.presence || now.zone !== "inside") return true;
      const parked = parkGear(now.gear);
      return held.reason === "P" ? !parked : parked;
    }
    return now.zone !== "near";
  }
  function arbitrate(p, d, row) {
    const held = holds.get(row.id);
    // Only an outstanding arrival can turn a missed entry into a close.
    if (held?.reason === "arrival" && row.zone === "outside" && row.present) {
      row.action = "close";
      row.reason = "passed";
    }
    const { id, action, reason } = row;
    if (!action && (!held || !expired(held, row, d, p))) {
      // REST must also deliver an attribute-only cancellation (both levels false).
      const signal = entryEvent("sensor." + id + "_open_request");
      if (["inside", "vacant"].includes(signal?.kind) && signal.time === row.time) publishGroup(p, row);
      return;
    }
    holds.delete(id);
    if (action) {
      row.sensor = "sensor." + id + "_" + action + "_request";
      row.status = "active";
      if (action === "open") {
        for (const other of members(p)) {
          if (holds.get(other.id)?.action !== "close") continue;
          holds.delete(other.id);
          log({
            id: other.id,
            name: other.d.name + " · " + p.name,
            reason: "releaseLog",
            cleared: "close",
            sensor: "sensor." + other.id + "_close_request",
            source: row.name,
            command: "open",
            holders: [d.name],
            place: other.p,
            ...sample(other.d, other.p, states),
          });
        }
      }
      if (action === "close" && group(p).holders.length) row.status = "blocked";
      else if (expired({ reason }, row, d, p)) row.status = "releaseLog";
      else holds.set(id, {
        action,
        reason,
        ...(row.resumed && { resumed: true }),
        startedAt: held?.action === action ? held.startedAt : row.time,
      });
    } else {
      row.reason = "releaseLog";
      row.cleared = held.action;
      row.sensor = "sensor." + id + "_" + held.action + "_request";
    }
    scheduleTimeout();
    Object.assign(row, group(p));
    publishGroup(p, row);
  }
  // Only derived outputs cross the private Core socket. No coordinates or source IDs.
  const consumers = new Set();
  function refreshMotion(wanted) {
    clearTimeout(motionTimer);
    const { rows, next } = motion.snapshot(config.devices);
    if (Number.isFinite(next)) {
      motionTimer = setTimeout(() => {
        for (const d of config.devices) {
          if (motion.remember(d)) scheduleSave();
          motion.updateDrive(d, states, true);
        }
        refreshMotion();
        notifyCore();
      }, Math.max(1, next - Date.now()));
      motionTimer.unref();
    }
    for (const { id, kind, value } of rows) {
      wanted?.add(id);
      if (native || !connected || published.get(id) === value) continue;
      published.set(id, value);
      const attrs = kind === "speed"
        ? { unit_of_measurement: "km/h", device_class: "speed" } : {};
      enqueue(() => publish(id, String(value), attrs)).catch((error) => {
        published.delete(id);
        log({ reason: "error", detail: error.message });
      });
    }
  }
  function registryView() {
    const { rows: entities } = motion.snapshot(config.devices);
    const add = (base, device, name, place, action, zone, direction) => {
      const values = {
        open_request: String(action === "open"),
        close_request: String(action === "close"),
      };
      if (place) {
        values.proximity_zone = zone === "unknown" ? "unavailable" : zone;
        values.proximity_trend = direction ?? "unknown";
      } else values.command = action;
      for (const [kind, value] of Object.entries(values)) {
        entities.push({
          id: "sensor." + base + "_" + kind,
          ...(kind === "open_request" ? { auto_entry: entryEvent("sensor." + base + "_open_request") } : {}),
          device,
          name,
          place,
          kind,
          value,
        });
      }
    };
    for (const { d, p, id } of places()) {
      add(
        id,
        d.type + "_" + slug(d.name),
        d.name,
        p.name,
        holds.get(id)?.action,
        sample(d, p, states).zone,
        trends.get(id),
      );
    }
    for (const p of config.places) {
      const base = "place_" + slug(p.name);
      add(base, base, p.name, null, group(p).command);
    }
    return { connected, entities };
  }
  function notifyCore() {
    if (!consumers.size) return;
    const view = registryView();
    for (const send of consumers) send(view);
  }
  function sync() {
    versions.clear();
    lastCommands.clear();
    waiting.clear();
    journeys.clear();
    resumedApproaches.clear();
    entryEvents.clear();
    published.clear();
    trends.clear();
    proximity.clear();
    trails.clear();
    for (const id of fixes.keys())
      if (!places().some(x => x.id === id)) fixes.delete(id);
    for (const [id, held] of holds)
      if (held.resumed || !places().some((x) => x.id === id)) holds.delete(id);
    expireRequests();
    scheduleTimeout();
    if (!connected) return notifyCore();
    const wanted = new Set(outputs());
    motion.sync(config.devices, states);
    refreshMotion(wanted);
    for (const { d, p, id } of places()) {
      const now = sample(d, p, states);
      observeFix({id,d,p},states.get(d.position),now,true);
      if (holds.has(id) && (fixes.get(id).reason || expired(holds.get(id), now, d, p)))
        holds.delete(id);
      for (const suffix of ["zone", "trend"])
        wanted.add("sensor." + id + "_proximity_" + suffix);
      updateProximity(id, now, "unknown");
      if (now.pos) trails.set(id, [[...now.pos, Date.now()]]);
    }
    scheduleTimeout();
    for (const p of config.places) {
      wanted.add(commandId(p));
      for (const name of pair("sensor.place_" + slug(p.name))) wanted.add(name);
      publishGroup(p);
    }
    for (const s of states.values()) {
      const id = s.entity_id;
      if (
        s.attributes?.geo_trigger === true &&
        !wanted.has(id) &&
        (/^(sensor\.(car|tracker)_.+_(speed|motion)|binary_sensor\.(car|tracker)_.+_driving(_last_5_min)?)$/.test(id) ||
        /^sensor\.((car|tracker)_.+_place_|place_).+_(command|(open|close)_request|proximity_(zone|trend))$/.test(
          id,
        ))
      )
        enqueue(() => publish(id, null)).catch((e) =>
          log({ reason: "error", detail: e.message }),
        );
    }
    notifyCore();
  }
  function event({ data: { entity_id: key, new_state: s } }) {
    if (s?.last_updated && states.get(key)?.last_updated >= s.last_updated)
      return;
    if (s?.attributes?.geo_wait || waiting.has(key)) observeWait(key,s);
    let changed = Date.now() >= nextDeadline && expireRequests();
    if (changed) scheduleTimeout();
    for (const { d, p, id } of places()) {
      if (!sources(d).includes(key)) continue;
      changed = true;
      const prev = sample(d, p, states);
      const now = sample(d, p, { get: (k) => (k === key ? s : states.get(k)) });
      if (key === d.position)
        updateProximity(id, now, trend(prev.meters, now.meters));
      const result = decide(d, p, prev, now, key);
      // A return from horizon to near is still the same active arrival.
      if (result.reason === "arrival" && holds.get(id)?.reason === "arrival") {
        result.reason = "sample";
        delete result.action;
      }
      const time = Date.now();
      const item = {id,d,p};
      if (key === d.position) observeFix(item,s,now);
      const fix = fixes.get(id);
      resumeApproach(d, p, id, key, prev, now, fix, result, time);
      const homeShift = d.type === "car" && key === d.gear && fix.home &&
        now.present && result.action === "open" && ["D","R"].includes(result.reason);
      const rejected = !homeShift && (fix.reason || time >= fix.until);
      if (rejected) {
        trails.delete(id);
        const reason = fix.reason || "gpsStale";
        const detail = fix.detail || Math.round((time-fix.time)/1000)+" s";
        if (key === d.position || result.action || holds.has(id)) {
          const held = holds.has(id);
          invalidate(item,reason,detail);
          if (!held) log({time,id,name:d.name+" · "+p.name,source:key,reason,detail,place:p,...now,...group(p)});
        }
        continue;
      }
      if (homeShift) {
        fix.until = time + freshness(d);
        fix.reason = null;
      }
      carTransition(d, p, id, key, prev, now, result, time);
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
        prev.empty === now.empty &&
        prev.target === now.target
      )
        continue;
      const row = {
        ...(result.action && d.type === "car" ? {
          carEvent: entryEvent("sensor." + id + "_open_request")?.kind,
        } : {}),
        trend: trends.get(id),
        place: p,
        time,
        id,
        name: d.name + " · " + p.name,
        source: key,
        ...now,
        ...result,
        ...(result.reason !== "sample" ? { trail } : {}),
      };
      arbitrate(p, d, row);
      if (!row.command) Object.assign(row,group(p));
      log(row);
    }
    if (s) states.set(key, s);
    else states.delete(key);
    const affected = config.devices.filter(d => d.position === key || d.gear === key || d.speedEntity === key);
    if (affected.length) {
      if (affected.some(d => d.position === key)) {
        observePositionUpdate(key, s);
        if (motion.observe(key, s)) scheduleSave();
      }
      for (const d of affected) {
        if (d.speedEntity === key) motion.updateSpeed(d, s);
        if (motion.remember(d)) scheduleSave();
        motion.updateDrive(d, states, d.position === key || d.speedEntity === key);
      }
      refreshMotion();
      changed = true;
    }
    if (changed) { scheduleTimeout(); notifyCore(); }
  }
  const disconnect = ha.connect({
    snapshot(list, tz, c) {
      lastPositionUpdate.clear();
      states = new Map(list.map((s) => [s.entity_id, s]));
      home = [c.latitude, c.longitude];
      connected = true;
      log({ reason: "online" });
      sync();
    },
    event,
    connection(ok, detail) {
      connected = ok;
      if (!ok) lastPositionUpdate.clear();
      notifyCore();
      log({ reason: "disconnected", detail });
    },
  });
  return {
    subscribeEntities(send) {
      // Finish any REST writes before Core claims the original IDs.
      native = true;
      let closed = false;
      enqueue(async () => {
        await persist();
        if (closed) return;
        consumers.add(send);
        send(registryView());
      }).catch(() => send(null));
      return () => {
        closed = true;
        consumers.delete(send);
      };
    },
    async loaded() {
      try {
        return (
          (await ha.call("geo_trigger/status")).version === "0.8.7" &&
          consumers.size > 0
        );
      } catch {
        return false;
      }
    },
    configure(c) {
      c = validate(c);
      return enqueue(async () => {
        await persist(c);
        config = c;
        const positions = new Set(c.devices.map(d => d.position));
        for (const map of [positionCadence, lastPositionUpdate])
          for (const id of map.keys())
            if (!positions.has(id)) map.delete(id);
        history.prune(config);
        log({ reason: "saved" });
        sync();
      });
    },
    async release({ id }) {
      const item = places().find((x) => x.id === id);
      if (!item || !holds.has(id)) throw Error("No active request");
      clearRequest(item, "releaseLog", "UI");
      scheduleTimeout();
      notifyCore();
      await enqueue(() => persist());
    },
    history: history.query,
    historyPlaces: history.places,
    panel: () => ({
      groups: config.places.map(group),
      config,
      historyBytes: history.bytes(),
      positionCadence: Object.fromEntries([...positionCadence].map(([id, { count, min, max, total }]) =>
        [id, { count, min, max, avg: total / count }])),
      statuses: widgetStatuses().map(({entities, ...status}) => status),
      home,
      connected,
      entities: [...states.keys()].sort(),
      live: places().map(({ d, p, id }) => ({
        id,
        holding: holds.get(id)?.action,
        trend: trends.get(id),
        ...sample(d, p, states),
      })),
    }),
    widgetView: () => ({
      connected,
      widgetsAdminOnly: config.widgetsAdminOnly,
      statuses: widgetStatuses(),
    }),
    async stop() {
      disconnect?.();
      clearTimeout(timer);
      clearInterval(cleanup);
      clearTimeout(motionTimer);
      clearTimeout(saveTimer);
      await enqueue(() => persist());
      versions.clear();
      history.close();
    },
  };
}
