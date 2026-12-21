import test from "node:test";
import assert from "node:assert/strict";
import { dayRange, editRange, distinctReadings } from "./web/rules.mjs";

process.env.TZ = "Europe/Warsaw";

test("yesterday uses calendar boundaries across year and DST changes", () => {
  for (const [now, day] of [
    ["2026-01-01", "2025-12-31"],
    ["2026-03-30", "2026-03-29"],
    ["2026-10-26", "2026-10-25"],
  ]) {
    assert.deepEqual(dayRange(now + "T12:00", -1), {
      from: day + "T00:00", to: day + "T23:59",
    });
  }
});

test("date edits preserve the edited side and correct only short or reversed ranges", () => {
  const range = { from: "2026-12-21T10:00", to: "2026-12-21T11:00" };
  assert.deepEqual(editRange(range, "from", range.from, 1), {
    from: "2026-12-22T10:00", to: "2026-12-22T11:00",
  });
  assert.deepEqual(editRange(range, "to", "2026-12-21T00:15"), {
    from: "2026-12-20T23:15", to: "2026-12-21T00:15",
  });
  assert.equal(editRange(range, "from", range.from, -1).to, range.to);
  assert.equal(editRange(range, "to", "2026-12-21T10:59").from, "2026-12-21T09:59");
  assert.equal(editRange({}, "to", range.to).from, range.from);
});

test("time shifts leave at least one elapsed hour", () => {
  for (const date of ["2026-03-29", "2026-10-25"]) {
    for (const key of ["from", "to"]) {
      const { from, to } = editRange({}, key, date + "T03:15");
      assert.ok(Date.parse(to) - Date.parse(from) >= 3600000);
    }
  }
});

test("hide stationary repeats while retaining requests, movement, returns and separate places", () => {
  const sample = { id:"a", reason:"sample", pos:[52,21], meters:13, source:"gps" };
  const rows = [{}, {id:"b"}, {}, {sensor:"request"}, {}, {pos:[52,20]}, {}, {}, {gear:"p"}]
    .map((fields, i) => ({...sample, ...fields, time:1000000-i*60000}));
  assert.deepEqual(distinctReadings(rows), [0,1,3,4,5,6,8].map(i => rows[i]));
  assert.equal(rows.length, 9);
});
