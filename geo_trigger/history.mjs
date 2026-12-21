import { DatabaseSync } from "node:sqlite";
import { chmodSync, statSync } from "node:fs";
import { distinctReadings } from "./web/rules.mjs";

const day = 86400000;
const pageSize = 1000;
const isRequest = (r) =>
  Boolean(
    r.sensor ||
    r.action ||
    r.cleared ||
    ["presence", "destination", "gpsStale", "gpsInaccurate", "gpsRecovery"].includes(r.reason),
  );

export function openHistory(path, legacy, config) {
  const db = new DatabaseSync(path);
  chmodSync(path, 0o600);
  db.exec(`
    PRAGMA auto_vacuum=FULL;
    PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS history(
      seq INTEGER PRIMARY KEY AUTOINCREMENT, time INTEGER NOT NULL,
      place TEXT, request INTEGER NOT NULL, gps INTEGER NOT NULL,
      outside INTEGER NOT NULL, payload TEXT NOT NULL
    );
    CREATE INDEX IF NOT EXISTS by_time ON history(time,seq);
    CREATE INDEX IF NOT EXISTS by_place ON history(place,time,seq);
    CREATE INDEX IF NOT EXISTS by_kind ON history(request,time);
    CREATE INDEX IF NOT EXISTS by_sequence ON history(place,seq);
    CREATE INDEX IF NOT EXISTS by_fix ON history(place,gps,outside,seq);
  `);
  const insert = db.prepare(
    "INSERT INTO history(time,place,request,gps,outside,payload) VALUES(?,?,?,?,?,?)",
  );
  const latest = db.prepare(
    "SELECT payload FROM history WHERE place=? ORDER BY time DESC,seq DESC LIMIT 1",
  );
  const ids = new WeakMap();
  function append(row, migrate = false) {
    if (!migrate && row.reason === "sample" && row.pos && !isRequest(row)) {
      const prev = latest.get(row.id);
      if (
        prev &&
        distinctReadings([row, JSON.parse(prev.payload)]).length === 1
      )
        return;
    }
    const result = insert.run(
      row.time,
      row.id ?? null,
      +isRequest(row),
      +Boolean(row.pos),
      +(row.zone === "outside"),
      JSON.stringify(row),
    );
    ids.set(row, result.lastInsertRowid);
  }
  function transaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      fn();
      db.exec("COMMIT");
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  }
  function prune({ gpsDays, requestDays }) {
    const now = Date.now();
    const cutoff = now - gpsDays * day;
    transaction(() => {
      db.prepare("DELETE FROM history WHERE request=0 AND time<?").run(cutoff);
      db.prepare("DELETE FROM history WHERE request=1 AND time<?").run(
        now - requestDays * day,
      );
      db.prepare(
        `UPDATE history SET gps=0, payload=json_remove(payload,
        '$.pos','$.place','$.trail','$.meters','$.target')
        WHERE request=1 AND time<? AND (gps=1 OR json_type(payload,'$.place') IS NOT NULL
        OR json_type(payload,'$.trail') IS NOT NULL OR json_type(payload,'$.target') IS NOT NULL)`,
      ).run(cutoff);
    });
  }
  try {
    if (!db.prepare("PRAGMA user_version").get().user_version) {
      transaction(() => {
        for (const row of legacy.slice().reverse()) append(row, true);
        db.exec("PRAGMA user_version=1");
      });
    }
    prune(config);
  } catch (error) {
    db.close();
    throw error;
  }

  // Find the latest contiguous visit without reading all historical coordinates.
  function visit(place) {
    const fix = (outside, op, seq, order) =>
      db
        .prepare(
          `SELECT seq,time FROM history WHERE place=? AND gps=1 AND outside=?
       AND seq${op}? ORDER BY seq ${order} LIMIT 1`,
        )
        .get(place, outside, seq);
    const inside = fix(0, ">", 0, "DESC");
    if (!inside) return null;
    const before = fix(1, "<", inside.seq, "DESC");
    const start = fix(0, ">", before?.seq ?? 0, "ASC");
    const exit = fix(1, ">", inside.seq, "ASC");
    const end =
      exit ??
      db
        .prepare(
          "SELECT seq,time FROM history WHERE place=? ORDER BY seq DESC LIMIT 1",
        )
        .get(place);
    return {
      start: start.time,
      end: end.time,
      first: start.seq,
      last: end.seq,
      ongoing: !exit,
      partial: !before,
    };
  }

  // Keep the path between command markers, but never join points across
  // a missing fix or an excluded part of the track.
  function route(place, first, last, local) {
    const points = db
      .prepare(
        `SELECT time, gps, outside,
        json_extract(payload,'$.pos') AS pos, json_extract(payload,'$.reason') AS reason
      FROM history WHERE place=? AND seq BETWEEN ? AND ? ORDER BY seq LIMIT 10001`,
      )
      .all(place, first, last);
    if (points.length > 10000) return null;
    const lines = [];
    let line, previous;
    for (const point of points) {
      if (!point.gps || (local && point.outside)) {
        line = null;
        continue;
      }
      if (
        !line ||
        point.time - previous > 900000 ||
        point.reason === "unknown"
      ) {
        line = [];
        lines.push(line);
      }
      line.push(JSON.parse(point.pos));
      previous = point.time;
    }
    return lines.filter((line) => line.length > 1);
  }

  function query({
    place,
    compare = [],
    start,
    end,
    local,
    only,
    map,
    trip,
    offset = 0,
  } = {}) {
    if (
      !Array.isArray(compare) || compare.length > 99 ||
      compare.some(id => !place || typeof id !== "string" || !id) ||
      !Number.isSafeInteger(offset) ||
      offset < 0 ||
      (place && typeof place !== "string") ||
      [start, end].some((v) => v != null && !Number.isSafeInteger(v))
    )
      throw Error("Invalid history filter");
    const conditions = [],
      args = [];
    const selected = [...new Set([place,...compare])];
    if (place) {
      conditions.push("place IN ("+selected.map(()=>"?").join(",")+")");
      args.push(...selected);
    }
    const range = trip && place ? visit(place) : null;
    if (trip) {
      if (!range)
        return { rows: [], total: 0, pageSize, visit: null, segments: [] };
      if (compare.length) {
        conditions.push("time BETWEEN ? AND ?");
        args.push(range.start,range.end);
      } else {
        conditions.push("seq BETWEEN ? AND ?");
        args.push(range.first, range.last);
      }
    } else {
      if (start != null) {
        conditions.push("time>=?");
        args.push(start);
      }
      if (end != null) {
        conditions.push("time<=?");
        args.push(end);
      }
    }
    if (only)
      conditions.push(
        "request=1 AND json_extract(payload,'$.sensor') IS NOT NULL",
      );
    if (map) conditions.push("gps=1");
    if (local) conditions.push("outside=0 AND (gps=1 OR request=1)");
    const where = conditions.length ? " WHERE " + conditions.join(" AND ") : "";
    const total = db
      .prepare("SELECT count(*) AS n FROM history" + where)
      .get(...args).n;
    const page = db
      .prepare(
        "SELECT seq,payload FROM history" +
          where +
          " ORDER BY time DESC,seq DESC LIMIT ? OFFSET ?",
      )
      .all(...args, pageSize, offset);
    const rows = page.map((r) => JSON.parse(r.payload));
    const paths = [];
    let markersOnly = false;
    if (map && place) {
      for (const id of selected) {
        const ids = page.filter((r,i)=>rows[i].id === id).map(r=>r.seq);
        if (!ids.length) continue;
        const segments = route(id,Math.min(...ids),Math.max(...ids),local);
        if (!segments) markersOnly = true;
        else paths.push({id,segments});
      }
    }
    return {
      rows,
      total,
      pageSize,
      visit: range,
      segments: compare.length ? [] : paths[0]?.segments ?? [],
      ...(compare.length ? {paths} : {}),
      markersOnly,
    };
  }

  return {
    append,
    prune,
    query,
    saveWaits(row) {
      const id = ids.get(row);
      if (id) db.prepare("UPDATE history SET payload=json_set(payload,'$.waits',json(?)) WHERE seq=?")
        .run(JSON.stringify(row.waits),id);
    },
    update(row) {
      const id = ids.get(row);
      if (id)
        db.prepare(
          "UPDATE history SET payload=json_set(payload,'$.status',?,'$.detail',?) WHERE seq=?",
        ).run(row.status, row.detail, id);
    },
    places() {
      return db
        .prepare(
          `SELECT place, json_extract(payload,'$.name') AS name
        FROM history JOIN (
          SELECT max(seq) AS last, max(CASE WHEN gps AND NOT outside THEN seq END) AS localFix,
            max(CASE WHEN gps THEN seq END) AS fix
          FROM history WHERE place IS NOT NULL GROUP BY place
        ) ON seq=last ORDER BY localFix DESC, fix DESC, last DESC`,
        )
        .all();
    },
    bytes: () => statSync(path).size,
    close: () => db.close(),
  };
}
