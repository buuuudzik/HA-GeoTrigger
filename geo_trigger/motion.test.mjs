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

test("one compressed GPS interval does not double or triple the speed", () => {
  const fix = route();
  fix(0,0);
  assert.equal(fix(9,100).speed,40);
  assert.equal(fix(27,750).speed,40);
  assert.equal(fix(36,850).speed,40);
  assert.equal(fix(54,1500).speed,40);
  assert.equal(fix(72,2150).speed,130);
});

test("measured speed takes precedence including zero without sharing driving state", () => {
  const motion = new Motion();
  const car = { type:"car", name:"A", position:"gps", speedEntity:"sensor.speed" };
  const tracker = { type:"tracker", name:"B", position:"gps", speedEntity:"sensor.walk" };
  const now = 1000000;
  const speed = (d, state, unit) => {
    motion.updateSpeed(d, {state, attributes:{unit_of_measurement:unit}}, now);
    motion.remember(d, now);
    return motion.deviceReading(d,now).speed;
  };
  assert.equal(speed(car,"10","m/s"),36);
  assert.equal(speed(tracker,"0","km/h"),0);
  assert.equal(motion.deviceReading(tracker,now).drivingLast5Min,false);
  assert.equal(motion.deviceReading(car,now).drivingLast5Min,true);
  assert.equal(speed(car,"25","mph"),40.23);
  assert.equal(speed(car,"10,5",undefined),10.5);
  assert.equal(speed(car,"-1","km/h"),null);
  assert.equal(speed(car,"5","°C"),null);
  assert.equal(speed(car,"unavailable","km/h"),null);
  assert.equal(speed(car,"35","km/h"),35);
  motion.observe("gps",{attributes:{latitude:52,longitude:21}},now+80000);
  motion.observe("gps",{attributes:{latitude:52,longitude:21}},now+90000);
  assert.equal(motion.deviceReading(car,now+119999).speed,35);
  assert.equal(motion.deviceReading(car,now+120000).speed,0);
});
