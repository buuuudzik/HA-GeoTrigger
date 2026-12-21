import test from "node:test";
import assert from "node:assert/strict";
import { Motion } from "./motion.mjs";

function route() {
  const motion = new Motion();
  return (seconds, meters) => {
    const time = 1000000 + seconds * 1000;
    motion.observe("car", {
      last_updated: new Date(time).toISOString(),
      attributes: { latitude: 52 + meters * 180 / (Math.PI * 6371000), longitude: 19 },
    }, time);
    return motion.reading("car", time);
  };
}

test("duplicate coordinates do not compress 13 seconds of travel into 4", () => {
  const fix = route();
  fix(0, 0);
  fix(9, 0);
  assert.equal(fix(13, 130 / 9 * 10).speed, 40);
});

test("late GPS delivery followed by a short interval averages the path by time", () => {
  const fix = route();
  fix(0, 0);
  fix(5.5, 325 / 9);
  assert.equal(fix(6.5, 650 / 9).speed, 40);
  assert.equal(fix(9, 100).speed, 40);
});

test("short initial intervals do not flag driving, sustained 130 is retained", () => {
  const fix = route();
  fix(0, 0);
  assert.equal(fix(1, 325 / 9).drivingLast5Min, false);
  assert.equal(fix(2, 650 / 9).speed, 130);
  assert.equal(fix(3, 650 / 9).speed, 130);
  assert.equal(fix(8, 650 / 9).speed, 0);
  assert.equal(fix(25, 650 / 9).speed, 0);
  assert.equal(fix(34, 650 / 9 + 100).speed, 40);
});
