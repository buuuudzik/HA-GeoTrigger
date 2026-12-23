export const slug = (s) =>
  s
    .toLowerCase()
    .replaceAll("ł", "l")
    .replaceAll("ß", "ss")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");
export const prefix = (d, p) =>
  d.type + "_" + slug(d.name) + "_place_" + slug(p.name);
export const sources = (d) =>
  [d.position, d.destination, d.presence, d.gear].filter(Boolean);
const valid = (a) =>
  Array.isArray(a) &&
  a.length === 2 &&
  a.every((v, i) => Number.isFinite(v) && Math.abs(v) <= (i ? 180 : 90));
export function point(s) {
  if (!s || ["unknown", "unavailable"].includes(s.state)) return null;
  const xy = [s.attributes?.latitude, s.attributes?.longitude];
  if (valid(xy)) return xy;
  // Companion App geocoded sensors store the address in state and GPS in location.
  const location = s.attributes?.location ?? s.attributes?.Location;
  const pair = typeof location === "string" ? location.split(",") : location;
  if (!Array.isArray(pair) || pair.length !== 2) return null;
  const coords = pair.map((v) =>
    typeof v === "string" && /^[+-]?\d+(?:\.\d+)?$/.test(v.trim()) ? Number(v) : v,
  );
  return valid(coords) ? coords : null;
}
export function linked(c, d) {
  return d.places.map(({ place, drive, navigate, tolerance }) => {
    const p = c.places.find((x) => slug(x.name) === place);
    if (!p) throw Error("Place: " + place);
    return { ...p, drive, navigate, tolerance };
  });
}
export function normalize(input) {
  if (input.places !== undefined) return input;
  const c = structuredClone(input);
  c.places = [];
  const migrated = new Map();
  for (const d of c.devices) {
    d.places = d.places.map(
      ({
        name,
        center,
        inside,
        near,
        horizon = Math.max(1000, near * 3),
        drive,
        navigate,
        tolerance,
      }) => {
        const shape = { center, inside, near, horizon };
        const signature = JSON.stringify([slug(name), shape]);
        let p = migrated.get(signature);
        if (!p) {
          let unique = name,
            n = 2;
          while (c.places.some((x) => slug(x.name) === slug(unique)))
            unique = name + " " + n++;
          p = { name: unique, ...shape };
          c.places.push(p);
          migrated.set(signature, p);
        }
        return { place: slug(p.name), drive, navigate, tolerance };
      },
    );
  }
  return c;
}
export function carIconFor(device, movement, occupied) {
  const state = movement.driving ? "rolling" : movement.drivingLast5Min ? "warm" : "parked";
  return device.carIcons?.[state + (occupied === true ? "Occupied" : "")] ?? device.carIcon;
}

export function validate(c) {
  if (
    !Array.isArray(c?.devices) ||
    typeof c.language !== "string" ||
    typeof c.widgetsAdminOnly !== "boolean"
  )
    throw Error("GeoTrigger JSON");
  c = { requestTimeoutMinutes: 15, gpsDays: 30, requestDays: 90, ...normalize(c) };
  for (const key of ["gpsDays", "requestDays"])
    if (!Number.isSafeInteger(c[key]) || c[key] < 1 || c[key] > 36500)
      throw Error(key + " 1–36500");
  if (!Number.isSafeInteger(c.requestTimeoutMinutes) || c.requestTimeoutMinutes < 1)
    throw Error("requestTimeoutMinutes ≥ 1");
  const ids = new Set(),
    devices = new Set();
  const check = (ok, key) => {
    if (!ok) throw Error(String(key));
  };
  const placeIds = new Set();
  check(Array.isArray(c.places), "Places");
  for (const p of c.places) {
    const key = slug(p.name);
    check(key && key.length < 220 && !placeIds.has(key), p.name);
    placeIds.add(key);
    check(valid(p.center), "GPS");
    check(
      [p.inside, p.near, p.horizon].every(Number.isFinite) &&
        0 < p.inside &&
        p.inside < p.near &&
        p.near < p.horizon,
      "0 < inside < near < horizon",
    );
  }
  for (const d of c.devices) {
    const id = d.type + "_" + slug(d.name);
    check(
      ["car", "tracker"].includes(d.type) &&
        slug(d.name) &&
        !devices.has(id) &&
        Array.isArray(d.places),
      d.name,
    );
    devices.add(id);
    if (d.carIcon !== undefined) check(d.type === "car" && d.carIcon === "modelY2022", "carIcon");
    if (d.carIcons !== undefined) {
      check(d.type === "car" && d.carIcons && typeof d.carIcons === "object" && !Array.isArray(d.carIcons), "carIcons");
      for (const [key, image] of Object.entries(d.carIcons))
        check(/^(parked|warm|rolling)(Occupied)?$/.test(key) && typeof image === "string" &&
          image.length <= 40000 && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(image), "carIcons");
    }
    check(d.position && (d.type === "car" || sources(d).length === 1), "GPS");
    if (d.speedEntity != null && d.speedEntity !== "") {
      check(typeof d.speedEntity === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(d.speedEntity)
        && !c.devices.some(x => d.speedEntity === "sensor." + x.type + "_" + slug(x.name) + "_speed"),
        "Speed entity");
    }
    for (const s of sources(d))
      check(typeof s === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(s), s);
    for (const p of linked(c, d)) {
      const k = prefix(d, p);
      check(slug(p.name) && k.length < 230 && !ids.has(k), k);
      ids.add(k);
      check(Number.isFinite(p.tolerance) && p.tolerance > 0, "tolerance > 0");
      check(typeof p.drive === "boolean" && (!p.drive || d.gear), "P ↔ D/R");
      check(
        typeof p.navigate === "boolean" && (!p.navigate || d.destination),
        "GPS destination",
      );
    }
  }
  return c;
}
export function distance([a, b], [x, y]) {
  const r = Math.PI / 180;
  return (
    12742000 *
    Math.asin(
      Math.min(
        1,
        Math.sqrt(
          Math.sin(((x - a) * r) / 2) ** 2 +
            Math.cos(a * r) *
              Math.cos(x * r) *
              Math.sin(((y - b) * r) / 2) ** 2,
        ),
      ),
    )
  );
}
export function distanceZone(p, meters) {
  if (!Number.isFinite(meters)) return "unknown";
  return meters <= p.inside ? "inside" : meters <= p.near ? "near" :
    meters <= p.horizon ? "horizon" : "outside";
}

export function distanceProgress(p, zone, meters) {
  if (zone === "inside") return 1 - meters / p.inside;
  if (zone === "near") return (p.near - meters) / (p.near - p.inside);
  if (zone === "horizon") return (p.horizon - meters) / (p.horizon - p.near);
  return zone === "outside" ? p.horizon / meters : null;
}

export function sample(d, p, states) {
  const pos = point(states.get(d.position)),
    target = point(states.get(d.destination));
  const meters = pos && distance(pos, p.center);
  return {
    pos,
    meters,
    zone: distanceZone(p, meters),
    gear: states.get(d.gear)?.state?.toLowerCase(),
    empty: Boolean(d.presence) && states.get(d.presence)?.state === "off",
    present: (!d.presence && d.type !== "car") || states.get(d.presence)?.state === "on",
    target: target && distance(target, p.center),
  };
}
export const travelGear = gear => ["d", "drive", "r", "reverse"].includes(gear);
export const parkGear = gear => ["p", "park"].includes(gear);
export const entersPark = (before, after) => travelGear(before) && parkGear(after);
export const destinationMatches = (p, now) => !p.navigate || (now.target != null && now.target <= p.tolerance);

export function decide(d, p, prev, now, source) {
  if (!prev?.pos || !now.pos) return { reason: "unknown" };
  let action, reason;
  if (source === d.position) {
    if (prev.meters > p.near && now.zone === "near") {
      if (!destinationMatches(p, now))
        return { reason: "destination" };
      action = "open";
      reason = "arrival";
    } else if (prev.zone === "inside" && now.zone !== "inside") {
      action = "close";
      reason = "departure";
    }
  }
  if (p.drive && source === d.gear && now.zone === "inside") {
    if (parkGear(prev.gear) && travelGear(now.gear)) {
      action = "open";
      reason = ["r", "reverse"].includes(now.gear) ? "R" : "D";
    } else if (entersPark(prev.gear, now.gear)) {
      action = "close";
      reason = "P";
    }
  }
  if (action && (!now.present || ((d.type === "car" || source === d.gear) && !d.presence)))
    return { reason: "presence" };
  return { action, reason: reason || "sample" };
}

export function trend(prev, now) {
  if (prev == null || now == null) return "unknown";
  return Math.abs(now - prev) < 5
    ? "stable"
    : now < prev
      ? "approaching"
      : "departing";
}

// Logs are newest first. Include the first outside fix, never later outside travel.
export function latestVisit(logs, id, horizon) {
  const records = logs.filter((r) => r.id === id);
  let exit = -1,
    entry = -1,
    partial = true;
  for (let i = 0; i < records.length; i++) {
    const r = records[i];
    if (!r.pos || r.zone === "unknown") continue;
    const outside =
      !r.place?.horizon && horizon && Number.isFinite(r.meters)
        ? r.meters > horizon
        : r.zone === "outside";
    if (outside) {
      if (entry >= 0) {
        partial = false;
        break;
      }
      exit = i;
    } else {
      entry = i;
    }
  }
  if (entry < 0) return null;
  const last = exit < 0 ? 0 : exit;
  return {
    rows: new Set(records.slice(last, entry + 1)),
    start: records[entry].time,
    end: records[last].time,
    ongoing: exit < 0,
    partial,
  };
}

export function localMinute(time) {
  const offset = new Date(time).getTimezoneOffset();
  return new Date(time - offset * 60000).toISOString().slice(0, 16);
}

export function dayRange(now, offset = 0) {
  const start = new Date(now);
  start.setDate(start.getDate() + offset);
  start.setHours(0, 0, 0, 0);
  const end = new Date(start);
  end.setDate(end.getDate() + 1);
  return { from: localMinute(+start), to: localMinute(+end - 1) };
}

export function editRange(range, key, value, days = 0) {
  const other = key === "from" ? "to" : "from";
  const direction = key === "from" ? 1 : -1;
  const date = new Date(value || range[key] || range[other] || Date.now());
  if (days) date.setDate(date.getDate() + days);
  const result = { [key]: localMinute(+date), [other]: range[other] };
  const time = Date.parse(result[key]);
  const gap = direction * (Date.parse(result[other]) - time);
  if (!Number.isFinite(gap) || gap < 3600000) {
    let target = time + direction * 3600000;
    // datetime-local picks the first occurrence of a repeated autumn hour.
    while (direction * (Date.parse(localMinute(target)) - time) < 3600000)
      target += direction * 60000;
    result[other] = localMinute(target);
  }
  return result;
}

// Logs are newest first. Keep the latest sample of each stationary run.
export function distinctReadings(records) {
  const previous = new Map();
  return records.filter((r) => {
    const last = previous.get(r.id);
    previous.set(r.id, r);
    return !r.pos || r.reason !== "sample" || r.sensor || r.status ||
      last?.reason !== "sample" || !last.pos || last.sensor || last.status ||
      last.gear !== r.gear || last.present !== r.present || last.empty !== r.empty ||
      last.target !== r.target || last.source !== r.source || last.zone !== r.zone ||
      last.pos[0] !== r.pos[0] || last.pos[1] !== r.pos[1] ||
      Math.round(last.meters) !== Math.round(r.meters) ||
      last.time - r.time > 900000;
  });
}
