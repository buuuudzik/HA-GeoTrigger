import { distance, point, slug } from "./web/rules.mjs";

const fresh = 120_000,
  windowMs = 300_000;
const identity = (d) => d.type + "_" + slug(d.name);

export class Motion {
  tracks = new Map();
  recent = new Map();

  sync(devices, states) {
    const keys = new Set(devices.map((d) => d.position));
    for (const map of [this.tracks, this.recent])
      for (const key of map.keys()) if (!keys.has(key)) map.delete(key);
    for (const key of keys) this.observe(key, states.get(key));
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
    if (!prev || time - prev.time > fresh) return false;
    // Accumulate small steps beyond GPS uncertainty without extending a stop indefinitely.
    const anchor =
      prev.anchor && time - prev.anchor.time <= fresh ? prev.anchor : prev;
    const meters = distance(anchor.pos, pos);
    if (meters <= Math.max(anchor.accuracy, fix.accuracy)) {
      if (distance(prev.pos, pos) > 0)
        fix.anchor = {
          pos: anchor.pos,
          time: anchor.time,
          accuracy: anchor.accuracy,
        };
      fix.speed = 0;
      return false;
    }
    const speed = (meters * 3600) / (time - anchor.time);
    if (speed > 300) return false;
    fix.speed = Math.round(speed * 100) / 100;
    if (fix.speed <= 6) return false;
    this.recent.set(key, time);
    return true;
  }

  reading(key, now = Date.now()) {
    const fix = this.tracks.get(key);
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
        fix = this.tracks.get(d.position);
      const until = this.recent.get(d.position) + windowMs;
      const { speed, motion, driving, drivingLast5Min } = this.reading(
        d.position,
        now,
      );
      if (speed !== null) next = Math.min(next, fix.time + fresh);
      if (until > now) next = Math.min(next, until);
      else this.recent.delete(d.position);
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
