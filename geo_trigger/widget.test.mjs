import test from "node:test";
import assert from "node:assert/strict";

const cards = new Map();
globalThis.customElements = cards;
cards.define = cards.set.bind(cards);
globalThis.window = {};
globalThis.HTMLElement = class {
  attachShadow() { this.shadowRoot = {}; }
  hasAttribute() { return false; }
};
await import("./web/widget.js");

const car = {
  id: "tesla_home", deviceId: "car_tesla", device: "Tesla", kind: "car",
  zone: "Dom", value: "inside", meters: 14, gear: "P",
  occupied: false, driving: false, drivingLast5Min: false, speed: 0,
};
function render(item, type = "geo-trigger-device") {
  const card = new (cards.get(type))();
  card.localName = type;
  card.setConfig(type === "geo-trigger-zone" ? { zone: "Dom" } : { device: "Tesla" });
  card.showDemo({ connected: true, statuses: [item] }, "pl-PL");
  return card.shadowRoot.innerHTML.split("</style>")[1];
}

test("detailed cards show gear once on the marker and speed without status text", () => {
  for (const type of ["geo-trigger-device", "geo-trigger-zone"]) {
    const html = render(car, type);
    assert.match(html, /class="marker"[^>]*>\s*<b>P<\/b>/);
    assert.match(html, />0 km\/h<\/span>/);
    assert.doesNotMatch(html, /Bieg|Postój|Puste auto|5 min|class="occupant"/);
    assert.doesNotMatch(render({ ...car, occupied: null }, type), /class="occupant"/);
  }
});

test("detected occupant appears on the vehicle and heat waves survive missing GPS and speed", () => {
  assert.match(render({ ...car, occupied: true }), /class="marker"[\s\S]*class="vehicle-symbol"[\s\S]*class="occupant"[^>]*aria-label="Ktoś w aucie"/);
  for (const type of ["geo-trigger", "geo-trigger-device"]) {
    const html = render({ ...car, occupied: true, value: "unknown", meters: null, speed: null, drivingLast5Min: true }, type);
    assert.match(html, /class="vehicle warm"/);
    assert.match(html, /class="occupant"/);
    assert.doesNotMatch(html, /km\/h|5 min/);
  }
});
