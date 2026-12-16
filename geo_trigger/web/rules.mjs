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
  return valid(xy) ? xy : null;
}
export function validate(c) {
  if (
    !Array.isArray(c?.devices) ||
    typeof c.language !== "string" ||
    typeof c.widgetsAdminOnly !== "boolean"
  )
    throw Error("GeoTrigger JSON");
  const ids = new Set(),
    devices = new Set();
  const check = (ok, key) => {
    if (!ok) throw Error(String(key));
  };
  for (const d of c.devices) {
    const id = d.type + "_" + slug(d.name);
    check(
      ["car", "tracker"].includes(d.type) &&
        slug(d.name) &&
        !devices.has(id) &&
        d.places?.length &&
        Array.isArray(d.places),
      d.name,
    );
    devices.add(id);
    check(d.position && (d.type === "car" || sources(d).length === 1), "GPS");
    for (const s of sources(d))
      check(typeof s === "string" && /^[a-z_]+\.[a-z0-9_]+$/.test(s), s);
    for (const p of d.places) {
      const k = prefix(d, p);
      check(slug(p.name) && k.length < 230 && !ids.has(k), k);
      ids.add(k);
      if (p.horizon === undefined) p.horizon = Math.max(1000, p.near * 3);
      check(valid(p.center), "GPS");
      check(
        [p.inside, p.near, p.horizon, p.tolerance].every(
          (x) => Number.isFinite(x) && x > 0,
        ) &&
          p.near > p.inside &&
          p.horizon > p.near,
        "0 < inside < near < horizon · tolerance > 0",
      );
      check(typeof p.drive === "boolean" && (!p.drive || d.gear), "D/P");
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
export function sample(d, p, states) {
  const pos = point(states.get(d.position)),
    target = point(states.get(d.destination));
  const meters = pos && distance(pos, p.center);
  return {
    pos,
    meters,
    zone: !pos
      ? "unknown"
      : meters <= p.inside
        ? "inside"
        : meters <= p.near
          ? "near"
          : meters <= p.horizon
            ? "horizon"
            : "outside",
    gear: states.get(d.gear)?.state?.toLowerCase(),
    present: !d.presence || states.get(d.presence)?.state === "on",
    target: target && distance(target, p.center),
  };
}
export function decide(d, p, prev, now, source) {
  if (!prev?.pos || !now.pos) return { reason: "unknown" };
  let action, reason;
  if (source === d.position) {
    if (prev.meters > p.near && now.meters <= p.near) {
      if (p.navigate && (now.target === null || now.target > p.tolerance))
        return { reason: "destination" };
      action = "open";
      reason = "arrival";
    } else if (prev.zone === "inside" && now.zone !== "inside") {
      action = "close";
      reason = "departure";
    }
  }
  if (
    p.drive &&
    source === d.gear &&
    now.zone === "inside" &&
    prev.gear !== now.gear &&
    ["p", "d", "r", "n", "park", "drive", "reverse", "neutral"].includes(
      prev.gear,
    )
  ) {
    if (["d", "drive"].includes(now.gear)) {
      action = "open";
      reason = "D";
    }
    if (["p", "park"].includes(now.gear)) {
      action = "close";
      reason = "P";
    }
  }
  if (action && !now.present) return { reason: "presence" };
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
