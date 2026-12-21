import { distance, point, slug } from "./web/rules.mjs";

const fresh = 120_000,
  windowMs = 300_000;
const identity = (d) => d.type + "_" + slug(d.name);

const recentKey = d => d.speedEntity ? identity(d) + ":" + d.speedEntity : d.position;
const factors = new Map([
  ["km/h", 1], ["kph", 1], ["kmh", 1], ["", 1], ["m/s", 3.6],
  ["mph", 1.609344], ["mi/h", 1.609344], ["kn", 1.852], ["kt", 1.852],
]);

export function speedFix(state, now = Date.now()) {
  const raw = String(state?.state ?? "").trim().replace(",", ".");
  if (!/^\d+(?:\.\d+)?$/.test(raw)) return;
  const unit = String(state.attributes?.unit_of_measurement ?? "").trim().toLowerCase();
  const speed = Number(raw) * factors.get(unit);
  const time = state.last_updated ? Date.parse(state.last_updated) : now;
  if (!Number.isFinite(speed) || !Number.isFinite(time) || time > now + 5000 ||
      now - time >= fresh) return;
  return { speed: Math.round(speed * 100) / 100, time };
}

export class Motion {
  tracks = new Map();
  recent = new Map();
  driveUntil = new Map();
  measured = new Map();

  selected(d, now) {
    const direct = this.measured.get(d.speedEntity);
    if (direct && direct.time + fresh > now) return direct;
    return this.tracks.get(d.position);
  }

  updateSpeed(d, state, now = Date.now()) {
    const fix = speedFix(state, now);
    if (fix) this.measured.set(d.speedEntity, fix);
    else this.measured.delete(d.speedEntity);
  }

  remember(d, now = Date.now()) {
    const fix = this.selected(d, now);
    const key = recentKey(d);
    if (!d.speedEntity || !fix || fix.time + fresh <= now || !(fix.speed > 6) ||
        this.recent.get(key) >= fix.time) return false;
    this.recent.set(key, fix.time);
    return true;
  }

  updateDrive(d, states, positionChanged, now = Date.now()) {
    if (d.type !== "car" || !d.gear) return;
    const id = identity(d);
    const gear = states.get(d.gear)?.state?.toLowerCase();
    const fix = this.selected(d, now);
    if (!["d", "drive"].includes(gear) || !fix || fix.time + fresh <= now) {
      this.driveUntil.delete(id);
      return;
    }
    if (!positionChanged) return;
    // Only a measured drive arms the grace period. Repeated stops cannot renew it.
    if (fix.speed > 6) this.driveUntil.set(id, Infinity);
    else if (fix.speed !== 0) this.driveUntil.delete(id);
    else if (this.driveUntil.get(id) === Infinity)
      this.driveUntil.set(id, fix.time + 60000);
  }

  deviceReading(d, now = Date.now()) {
    const result = this.reading(recentKey(d), now, this.selected(d, now));
    const until = this.driveUntil.get(identity(d));
    if (result.speed === 0 && Number.isFinite(until) && until > now) {
      result.driving = true;
      result.motion = "driving";
    }
    return result;
  }

  sync(devices, states) {
    this.driveUntil.clear();
    this.measured.clear();
    const keys = new Set(devices.map((d) => d.position));
    const recentKeys = new Set([...keys, ...devices.map(recentKey)]);
    for (const key of this.recent.keys()) if (!recentKeys.has(key)) this.recent.delete(key);
    for (const key of this.tracks.keys()) if (!keys.has(key)) this.tracks.delete(key);
    for (const key of keys) this.observe(key, states.get(key));
    for (const d of devices) {
      if (d.speedEntity) this.updateSpeed(d, states.get(d.speedEntity));
      this.remember(d);
      this.updateDrive(d, states, true);
    }
  }

  observe(key, state, now = Date.now()) {
    const pos = point(state);
    const time = state?.last_updated ? Date.parse(state.last_updated) : now;
    const prev = this.tracks.get(key);
    if (
      !pos ||
      !Number.isFinite(time) ||
      time > now + 5000 ||
      now - time >= fresh
    ) {
      this.tracks.delete(key);
      return false;
    }
    if (prev && time <= prev.time) return false;
    const fix = {
      pos,
      time,
      accuracy: Math.max(3, Number(state.attributes.gps_accuracy) || 0),
    };
    this.tracks.set(key, fix);
    if (!prev || time - prev.time >= fresh) return false;
    // HA can refresh attributes without a new position. Keep the start of
    // the interval even if the same coordinates arrive just before a move.
    const anchor =
      prev.anchor && time - prev.anchor.time <= fresh ? prev.anchor : prev;
    const meters = distance(anchor.pos, pos);
    const elapsed = time - anchor.time;
    if (meters <= Math.max(anchor.accuracy, fix.accuracy)) {
      fix.anchor = {
        pos: anchor.pos,
        time: anchor.time,
        accuracy: anchor.accuracy,
      };
      if (elapsed < 5000 && prev.speed != null) {
        fix.speed = prev.speed;
        fix.segments = prev.segments;
      } else {
        fix.speed = 0;
        // Bound the delay when leaving a long stop.
        if (elapsed >= 15000) delete fix.anchor;
      }
      return false;
    }
    // Weight by elapsed time, not by update count. Include the segment
    // crossing the window boundary so a late fix and its catch-up stay paired.
    const segments = [{ meters, elapsed }];
    let duration = elapsed, length = meters;
    for (const segment of prev.segments ?? []) {
      if (duration >= 10000 || duration + segment.elapsed > 60000) break;
      segments.push(segment);
      duration += segment.elapsed;
      length += segment.meters;
    }
    fix.segments = segments.slice(0, 64);
    if (duration < 2000) return false;
    let speed = (length * 3600) / duration;
    // A single late GPS update can compress a long trip into one interval.
    // Wait for a second high interval before accepting a large upward jump.
    const reference = prev.speed;
    const jump = reference == null
      ? segments.length === 1 && speed > 90
      : speed > Math.max(55, reference * 1.65 + 10);
    if (jump && !prev.pendingSpeed) {
      fix.pendingSpeed = speed;
      fix.speed = reference;
      fix.segments = prev.segments;
      fix.anchor = { pos: anchor.pos, time: anchor.time, accuracy: anchor.accuracy };
      return false;
    }
    if (prev.pendingSpeed) {
      const current = distance(prev.pos, pos) * 3600 / (time - prev.time);
      if (current <= Math.max(55, (reference ?? 0) * 1.4 + 8)) {
        speed = Math.min(speed, Math.max(current, reference ?? 0));
        fix.segments = undefined;
      }
    }
    if (speed > 300) {
      delete fix.segments;
      return false;
    }
    fix.speed = Math.round(speed * 100) / 100;
    if (fix.speed <= 6) return false;
    this.recent.set(key, time);
    return true;
  }

  reading(key, now = Date.now(), fix = this.tracks.get(key)) {
    const speed = fix && fix.time + fresh > now ? (fix.speed ?? null) : null;
    const driving = speed === null ? null : speed > 6;
    return {
      speed,
      driving,
      motion:
        speed === null
          ? null
          : driving
            ? "driving"
            : speed > 0
              ? "walking"
              : "stationary",
      drivingLast5Min: this.recent.get(key) + windowMs > now,
    };
  }

  snapshot(devices, now = Date.now()) {
    let next = Infinity;
    const rows = [];
    for (const d of devices) {
      const device = identity(d),
        fix = this.selected(d, now);
      const until = this.recent.get(recentKey(d)) + windowMs;
      const { speed, motion, driving, drivingLast5Min } = this.deviceReading(d, now);
      const end = this.driveUntil.get(device);
      if (end > now) next = Math.min(next, end);
      if (speed !== null) next = Math.min(next, fix.time + fresh);
      if (until > now) next = Math.min(next, until);
      else this.recent.delete(recentKey(d));
      const add = (domain, kind, value) =>
        rows.push({
          device,
          name: d.name,
          place: null,
          id: domain + "." + device + "_" + kind,
          kind,
          value,
          motion: true,
        });
      add("sensor", "speed", speed ?? "unavailable");
      add("sensor", "motion", motion ?? "unavailable");
      add(
        "binary_sensor",
        "driving",
        driving === null ? "unavailable" : driving ? "on" : "off",
      );
      add(
        "binary_sensor",
        "driving_last_5_min",
        drivingLast5Min ? "on" : "off",
      );
    }
    return { rows, next };
  }
}
