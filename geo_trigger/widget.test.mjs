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
  assert.match(render({ ...car, occupied: true }), /class="marker"[\s\S]*class="vehicle-symbol"[\s\S]*aria-label="Ktoś w aucie"[^>]*>[\s\S]*class="occupant"/);
  for (const type of ["geo-trigger", "geo-trigger-device"]) {
    const html = render({ ...car, occupied: true, value: "unknown", meters: null, speed: null, drivingLast5Min: true }, type);
    assert.match(html, /class="vehicle warm"/);
    assert.match(html, /class="occupant"/);
    assert.doesNotMatch(html, /km\/h|5 min/);
  }
});

test("car states keep the driver inside the car and animate only the relevant details", () => {
  for (const state of ["parked", "warm", "rolling"]) {
    for (const occupied of [false, true, null]) {
      const html = render({ ...car, occupied, driving: state === "rolling", drivingLast5Min: state !== "parked" });
      const svg = html.match(/<svg class="vehicle (\w+)"[\s\S]*?<\/svg>/);
      assert.equal(svg[1], state);
      assert.equal(svg[0].includes('class="occupant"'), occupied === true);
      assert.equal(svg[0].includes('class="heat"'), state === "warm");
      assert.equal(svg[0].includes('class="rim"'), state === "rolling");
    }
  }
});

test("only stable distances omit the approximation sign", () => {
  for (const trend of ["stable", "unknown", "approaching", "departing"]) {
    const html = render({ ...car, meters: 13, trend });
    assert.equal(html.match(/class="distance">([^<]+)/)[1], trend === "stable" ? "13m" : "~13m");
    assert.doesNotMatch(html, /Bez zmian/);
    if (trend === "approaching" || trend === "departing") assert.ok(html.includes(`class="chip ${trend}"`));
  }
  assert.match(render({ ...car, meters: 1300 }), /class="distance">~1,3km</);
  assert.doesNotMatch(render({ ...car, meters: null }), /class="distance"/);
});

test("Model Y uses separate views and preserves the six dashboard states", () => {
  for (const occupied of [false, true]) {
    for (const state of ["parked", "warm", "rolling"]) {
      const html = render({ ...car, carIcon: "modelY2022", occupied,
        driving: state === "rolling", drivingLast5Min: state === "warm" });
      assert.match(html, /model-y-2022\.png/);
      assert.ok(html.includes('class="vehicle ' + state + '"'));
      assert.equal(html.includes('class="occupant"'), occupied);
      assert.equal(html.includes('class="heat"'), state === "warm");
      assert.equal(html.includes('class="rim"'), state !== "parked");
    }
  }
});

test("uploaded icons replace the complete state without injecting arbitrary markup", () => {
  const carIcon = "data:image/png;base64,iVBORw0KGgoAAA==";
  const html = render({ ...car, occupied: true, carIcon, driving: true });
  assert.ok(html.includes(carIcon));
  assert.doesNotMatch(html, /class="occupant"|class="rim"/);
  assert.doesNotMatch(render({ ...car, carIcon: carIcon + '" onload="bad' }), /onload/);
});

test("dashboard preview recovers after simulated errors and missing data", () => {
  const card = new (cards.get("geo-trigger-device"))();
  card.localName = "geo-trigger-device";
  card.setConfig({device:"Tesla"});
  for (const [mode, text] of [["widgetError","Niedostępne"],["loading","Ładowanie…"],["accessDenied","Brak dostępu"],["online","14m"]]) {
    card.showDemo({connected:true, accessDenied:mode === "accessDenied", statuses:[car]}, "pl-PL", mode);
    assert.ok(card.shadowRoot.innerHTML.includes(text), mode + card.shadowRoot.innerHTML.split("</style>")[1]);
  }
});
