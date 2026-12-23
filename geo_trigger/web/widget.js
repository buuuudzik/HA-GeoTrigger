import { resolveLanguage, t, format } from "./locale.js";
const escape = (value) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ],
  );

export async function readCardStatus(hass) {
  if (typeof hass?.callWS !== "function")
    throw new Error("Home Assistant connection unavailable.");
  let timer;
  try {
    const view = await Promise.race([
      Promise.resolve().then(() => hass.callWS({ type: "geo_trigger/status" })),
      new Promise((_, reject) => {
        timer = setTimeout(
          () => reject(new Error("Home Assistant response timed out.")),
          9000,
        );
      }),
    ]);
    if (!Array.isArray(view?.statuses))
      throw new Error("Invalid card response.");
    return view;
  } finally {
    clearTimeout(timer);
  }
}

const connections = new WeakMap();
function subscribe(hass, render) {
  const key = hass.connection ?? hass;
  let channel = connections.get(key);
  if (!channel) {
    channel = {
      hass,
      listeners: new Set(),
      view: null,
      error: null,
      timer: null,
      pending: false,
    };
    connections.set(key, channel);
  }
  channel.hass = hass;
  async function poll() {
    if (channel.pending || !channel.listeners.size) return;
    channel.pending = true;
    try {
      channel.view = await readCardStatus(channel.hass);
      channel.error = null;
    } catch (error) {
      channel.view = null;
      channel.error = error;
    } finally {
      channel.pending = false;
      for (const listener of channel.listeners)
        listener(channel.view, channel.error);
      if (channel.listeners.size) channel.timer = setTimeout(poll, 5000);
    }
  }
  channel.listeners.add(render);
  render(channel.view, channel.error);
  if (channel.listeners.size === 1) void poll();
  return () => {
    channel.listeners.delete(render);
    if (!channel.listeners.size) {
      clearTimeout(channel.timer);
      channel.view = null;
      channel.error = null;
    }
  };
}

const paths = {
  car: '<path d="M3 16v-5l2-1 2-5h10l2 5 2 1v5H3Zm2-6h14M5 16v3h2v-3m10 0v3h2v-3M6 13h2m8 0h2"/>',
  tracker:
    '<path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  nav: '<path d="m3 10 18-7-7 18-2-9-9-2Z"/>',
  speed: '<path d="M3 18a10 10 0 1 1 18 0H3Zm9-4 5-6"/><circle cx="12" cy="14" r="1"/>',
  approaching: '<path d="M3 12h16m-6-6 6 6-6 6M22 5v14"/>',
  departing: '<path d="M3 12h16M9 6l-6 6 6 6M22 5v14"/>',
};
const icon = (key) =>
  `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[key] || ""}</svg>`;
const zones = ["outside", "horizon", "near", "inside"];
const modelYImage = new URL("./model-y-2022.png", import.meta.url).href;

// Ten swept pairs of spokes, with the brake caliper fixed behind the rim.
const turbineSpokes = Array.from({length: 10}, (_, i) =>
  `<g transform="rotate(${i * 36})">
    <path d="M-.38 -.6Q-.65 -1.9 .52 -3.32L1.12 -3.15Q.06 -2 .02 -.56Z" fill="#525660"/>
    <path d="M.03 -.57Q.12 -2 1.28 -3.12L1.47 -3Q.58 -1.85 .36 -.55Z" fill="#848993"/>
  </g>`).join("");

function modelY(parked, driver) {
  // Both views share one transparent image. Crop each at the gap between rows.
  const crop = parked ? "108 23 284 228" : "0 281 500 199";
  const bounds = parked ? 'x="4" y="-1" width="40" height="32"' : 'x="0" y="10" width="48" height="19.1"';
  const position = parked ? "translate(14.5 0) scale(.59)" : "translate(14.55 10.1) scale(.41)";
  return `<svg ${bounds} viewBox="${crop}" overflow="hidden">
    <image href="${modelYImage}" width="500" height="500"/>
  </svg>
  <g transform="${position}">${driver}</g>
  ${parked ? "" : [9.85, 39.9].map(x => `<g transform="translate(${x} 24.5)">
    <circle r="3.55" fill="#181b21" stroke="#636875" stroke-width=".22"/>
    <rect x="-2.7" y="-1.45" width="1.18" height="2.9" rx=".45" fill="#ec303b"/>
    <g class="rim">${turbineSpokes}</g>
    <circle r=".69" fill="#2d3037"/><circle r=".3" fill="#adb3b9"/>
  </g>`).join("")}`;
}

export function vehicle(item, label) {
  const parked = !item.driving && !item.drivingLast5Min;
  const state = parked ? "parked" : item.driving ? "rolling" : "warm";
  const occupied = item.kind === "car" && item.occupied === true;
  const accessibility = occupied ? `role="img" aria-label="${label("occupied")}"` : 'aria-hidden="true"';
  if (typeof item.carIcon === "string" && /^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/.test(item.carIcon))
    return `<svg class="vehicle ${state}" ${accessibility} viewBox="0 0 96 68"><image width="96" height="68" href="${item.carIcon}"/></svg>`;
  const driver = occupied ? `<g class="occupant">
    <path fill="#009b80" d="M22 16Q27 9 33 16Z"/>
    <circle cx="27" cy="10" r="5.8" fill="#ffcd73"/>
    <path d="M21 10Q20 3 27 3Q33 3 33 9L29 6Q27 8 23 8L22 11Z"/>
    <circle cx="25.6" cy="10" r=".85"/><circle cx="29.5" cy="10" r=".85"/>
    <path d="M25.6 12.2Q27.5 14.6 29.5 12.2" stroke="#16364b" stroke-width="1.15" stroke-linecap="round" fill="none"/>
  </g>` : "";
  const tesla = item.carIcon === "modelY2022";
  const body = tesla ? modelY(parked, driver) : parked ? `
    <path d="M4 23V15L8 12 11 4Q12 1 16 1H32Q36 1 37 4L40 12 44 15V26H4Z"/>
    <rect x="6" y="23" width="7" height="7" rx="2"/><rect x="35" y="23" width="7" height="7" rx="2"/>
    <path fill="#d8f6ff" d="M11 14L14 5Q14 4 16 4H32Q34 4 34 5L37 14Z"/>
    <g transform="translate(1 -1)">${driver}</g>
    <path d="M5 15H43V18H5Z"/>
    <path stroke="#16364b" stroke-width="3" stroke-linecap="round" d="M4 12H8M40 12H44"/>
    <path stroke="#fff5bb" stroke-width="3" stroke-linecap="round" d="M9 19H14M34 19H39"/>
    <rect x="18" y="21" width="12" height="2.5" rx="1" fill="#cee0ea"/>` : `
    <path d="M1 25V16Q1 13 5 13L10 5Q12 2 17 2H28Q34 2 36 7L40 14Q47 15 47 20V25Z"/>
    <path fill="#d8f6ff" d="M7 14L12 6Q13 5 17 5H18V14ZM21 16V5H29Q32 5 34 9L37 16Z"/>
    ${driver}
    <rect x="1" y="16" width="5" height="3" rx="1" fill="#ff6558"/><rect x="42" y="17" width="5" height="3" rx="1" fill="#fff5bb"/>
    <g fill="#132434" stroke="#70889a"><circle cx="11" cy="24" r="5.5"/><circle cx="37" cy="24" r="5.5"/></g>
    <g fill="#cee0ea"><circle cx="11" cy="24" r="2.5"/><circle cx="37" cy="24" r="2.5"/></g>`;
  const wheels = [11, 37].map(x => `<g transform="translate(${x} 24)">
    <path class="rim" fill="none" stroke="#16364b" stroke-width="1" d="M0 0V-3M0 0l2.6 1.5M0 0l-2.6 1.5"/>
  </g>`).join("");
  const heat = `<g class="heat" fill="none" stroke="#c54a0c" stroke-width="1.6" stroke-linecap="round">
    <path d="M39 10q-2-2 0-4t0-4"/><path d="M43 10q-2-2 0-4t0-4"/><path d="M47 10q-2-2 0-4t0-4"/>
  </g>`;
  return `<svg class="vehicle ${state}" ${accessibility} viewBox="0 -2 48 34" fill="#16364b">
    ${body}${parked ? "" : item.driving ? (tesla ? "" : wheels) : heat}
  </svg>`;
}

const motionStyle = `
.movement{display:inline-flex;align-items:center;gap:6px;color:var(--secondary-text-color,#536b7a);white-space:nowrap;font:550 12px/1.4 system-ui,sans-serif;font-variant-numeric:tabular-nums}
.movement>svg{width:16px;height:16px;flex:none}
.vehicle-symbol{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none}
.vehicle-symbol>svg{width:30px;height:30px}
.vehicle-symbol>svg.vehicle{width:48px;height:34px}
.movement .vehicle-symbol>svg{height:25px;width:25px}
.movement .vehicle-symbol>svg.vehicle{width:42px}
.movement.moving{font-weight:700}
@keyframes spin{to{transform:rotate(360deg)}}
@keyframes heat{from{transform:translateY(1px);opacity:.65}to{transform:translateY(-3px);opacity:1}}
@media(prefers-reduced-motion:no-preference){
  .rolling .rim{transform-origin:0 0;animation:spin 1.05s linear infinite}
  .warm .heat path{animation:heat .85s ease-in-out infinite alternate}
  .warm .heat path:nth-child(2){animation-delay:-.55s}
  .warm .heat path:nth-child(3){animation-delay:-1.1s}
}
`;
function vehicleSymbol(graphic) {
  return `<span class="vehicle-symbol">${graphic}</span>`;
}
function movement(item, label, language, hasMarker = false) {
  const graphic = !hasMarker && (item.driving || item.drivingLast5Min || (item.kind === "car" && item.occupied === true))
    && vehicle(item, label);
  const speed = Number.isFinite(item.speed)
    ? escape(item.speed.toLocaleString(language, {maximumFractionDigits: 2})) + " km/h"
    : "";
  if (!speed && !graphic) return "";
  const moving = item.driving || item.motion === "walking";
  return `<span class="movement${moving ? " moving" : ""}">${graphic ? vehicleSymbol(graphic) : icon("speed")}${speed}</span>`;
}
const proximityStyle = `
:host{display:block;color:var(--primary-text-color,#153343);font:14px/1.4 system-ui,sans-serif}
*{box-sizing:border-box}
ha-card{display:block;padding:16px;overflow-wrap:anywhere}
:host([embedded]) ha-card{padding:0}
h2,h3,p{margin:0}h2,h3,.status,.data,.chip{display:flex;align-items:center;gap:7px}
h2{font-size:17px;margin-bottom:12px}h3{font-size:15px;flex:1;min-width:100px}
h2>svg,h3>svg{width:18px;height:18px;flex:none}
section{container-type:inline-size}
section+section{padding-top:16px;margin-top:16px;border-top:1px solid var(--divider-color,#dce5e8)}
.status,.data{flex-wrap:wrap;gap:7px 10px}
.distance{font-size:16px;font-weight:650;font-variant-numeric:tabular-nums}
.chip{background:var(--secondary-background-color,#edf3f6);padding:4px 9px;border-radius:9px;font-size:12px;font-weight:550;min-width:0}
.chip.muted>span{color:var(--secondary-text-color,#626d75)}
.chip svg{width:15px;height:15px}
.approaching{background:#d9f5eb;color:#08634c}
.departing{background:#ffead9;color:#984619}
.route{background:#e2eeff;color:#18549a}
.track,.labels{display:grid;grid-template-columns:repeat(4,minmax(0,1fr))}
.track{margin-top:12px;height:62px;border-radius:12px;overflow:hidden;border:1px solid #16324220;color:#17384b}
.band{position:relative;background:#edf2f6}
.band+.band{border-left:1px dashed #344a5b45}
.horizon{background:#dcecff}.near{background:#ffefc4}.inside{background:#cff3e1}
.band.active{box-shadow:inset 0 -3px currentColor}
.marker{position:absolute;display:flex;align-items:center;justify-content:center;flex-direction:column;top:0;bottom:0;transform:translateX(-50%)}
.marker svg{stroke-width:2.1}
.marker b{font:700 12px/17px system-ui;color:white;background:#096f87;border-radius:8px;min-width:23px;text-align:center;padding:0 6px}
.labels{margin-top:5px;font-size:12px;text-align:center;color:var(--secondary-text-color,#536b7a)}
.labels span{padding:0 2px}.labels strong{color:var(--primary-text-color,#143547)}
.data{margin-top:12px}
.missing{padding:12px;margin-top:10px;border:1px dashed #97a8b1;border-radius:10px;text-align:center}
@container(max-width:300px){.status .chip{flex-basis:100%}.labels{font-size:11px}.chip{padding:4px 6px}.data{gap:6px}}
`;
function proximity(item, byPlace, label, language) {
  const car = item.kind === "car";
  const type = car ? "car" : "tracker";
  const known = zones.includes(item.value) && Number.isFinite(item.meters);
  const pos = Math.min(1, Math.max(0, item.progress ?? 0.5));
  const formatted = new Intl.NumberFormat(language, {
    maximumFractionDigits: 1,
  }).format(item.meters >= 1000 ? item.meters / 1000 : item.meters);
  const trend = ["approaching", "departing", "stable"].includes(item.trend)
    ? item.trend
    : "noTrend";
  const chip = (symbol, text, tone = "", caption = "") =>
    `<span class="chip ${tone}" title="${caption}">${icon(symbol)}<span>${text}</span></span>`;
  const gear = item.gear || "—";
  const auto = car || item.driving || item.drivingLast5Min ? vehicle(item, label) : "";
  const inset = auto ? "min(25px,50%)" : "min(17px,50%)";
  const marker = `<span class="marker" style="left:clamp(${inset},${pos * 100}%,calc(100% - ${inset}))">
    ${car && gear.length <= 2 && item.gear ? `<b>${escape(gear)}</b>` : ""}${vehicleSymbol(auto || icon(type))}</span>`;
  const bands = zones
    .map(
      (key) =>
        `<div class="band ${key} ${key === item.value ? "active" : ""}">${key === item.value ? marker : ""}</div>`,
    )
    .join("");
  const names = [
    label("far"),
    label("horizon"),
    label("closeBy"),
    escape(item.zone),
  ];
  const labels = names
    .map((name, i) =>
      zones[i] === item.value
        ? `<strong>${name}</strong>`
        : `<span>${name}</span>`,
    )
    .join("");
  const dest =
    item.navigation === "matched" && item.destinationName
      ? escape(item.destinationName)
      : label(item.navigation === "elsewhere" ? "elsewhere" : "noDestination");
  const direction = trend === "approaching" || trend === "departing" ? chip(trend, label(trend), trend) : "";
  const distance = `${trend === "stable" ? "" : "~"}${formatted}${item.meters >= 1000 ? "km" : "m"}`;
  const speed = movement(item, label, language, known);
  const details = (car ? chip("nav", dest, ["matched", "elsewhere"].includes(item.navigation) ? "route" : "muted") : "") + speed;
  return `<section>
    <div class="status"><h3>${icon(byPlace ? type : "tracker")}${escape(byPlace ? item.device : item.zone)}</h3>
      ${known ? `${direction}<span class="distance">${distance}</span>` : ""}
    </div>
    ${known ? `<div class="track" role="img" aria-label="${label(item.value)} · ${escape(item.zone)}${car && item.occupied === true ? " · " + label("occupied") : ""}">${bands}</div><div class="labels">${labels}</div>` : `<p class="missing">${label("noGPS")}</p>`}
    ${details ? `<div class="data">${details}</div>` : ""}
  </section>`;
}

class GeoCard extends HTMLElement {
  #hass;
  #config = {};
  #view;
  #error;
  #key;
  #unsubscribe;

  constructor() {
    super();
    this.attachShadow({ mode: "open" });
  }
  setConfig(config) {
    if (
      this.localName === "geo-trigger-zone" &&
      typeof config?.zone !== "string" &&
      typeof config?.status_id !== "string"
    ) {
      throw new Error("Set zone or status_id in the card YAML.");
    }
    if (
      this.localName === "geo-trigger-device" &&
      !config?.device &&
      !config?.device_id &&
      !config?.status_id
    )
      throw new Error("Set device or device_id in the card YAML.");
    this.#config = config;
    this.#render();
  }
  static getStubConfig() {
    return {};
  }
  getCardSize() {
    return Math.max(
      3,
      (this.shadowRoot.querySelectorAll("section").length || 1) *
        (this.localName === "geo-trigger" ? 1 : 4) +
        1,
    );
  }
  set hass(value) {
    this.#hass = value;
    this.#connect();
  }
  connectedCallback() {
    if (Object.hasOwn(this, "hass")) {
      const hass = this.hass;
      delete this.hass;
      this.hass = hass;
    }
    this.#connect();
    this.#render();
  }
  disconnectedCallback() {
    this.#unsubscribe?.();
    this.#unsubscribe = undefined;
    this.#key = undefined;
  }
  showDemo(view, language, mode) {
    this.#error = mode === "widgetRestart" ? {code: "unknown_command"} : mode === "widgetError" ? {} : null;
    this.#view = mode === "loading" ? null :
      { connected: view.connected, statuses: view.statuses, accessDenied: view.accessDenied };
    this.#config = { ...this.#config, language };
    this.#render();
  }
  #connect() {
    if (!this.isConnected || !this.#hass) return;
    const key = this.#hass.connection ?? this.#hass;
    if (key === this.#key) return;
    this.#unsubscribe?.();
    this.#key = key;
    this.#unsubscribe = subscribe(this.#hass, (view, error) => {
      this.#view = view;
      this.#error = error;
      this.#render();
    });
  }
  #render() {
    const language = resolveLanguage(
      this.#config.language ??
        this.#hass?.locale?.language ??
        this.#hass?.language,
    );
    const label = (key) => escape(t(language, key));
    const view = this.#view;
    const byPlace = this.localName === "geo-trigger-zone";
    const detailed = byPlace || this.localName === "geo-trigger-device";
    const rows =
      view?.statuses.filter(
        (item) =>
          (!this.#config.device || item.device === this.#config.device) &&
          (!this.#config.device_id ||
            item.deviceId === this.#config.device_id) &&
          (!this.#config.zone || item.zone === this.#config.zone) &&
          (!this.#config.status_id || item.id === this.#config.status_id),
      ) ?? [];
    const title =
      this.#config.title ??
      (detailed
        ? byPlace
          ? this.#config.zone
          : (this.#config.device ?? rows[0]?.device)
        : null) ??
      (this.#config.status_id ? rows[0]?.name : null) ??
      "GeoTrigger";
    if (detailed) {
      const problem = this.#error
        ? this.#error.code === "unknown_command"
          ? "widgetRestart"
          : "widgetError"
        : !view
          ? "loading"
          : view.accessDenied
            ? "accessDenied"
            : !view.connected
              ? "disconnected"
              : view.statuses.some((item) => !item.deviceId)
                ? "widgetRestart"
                : !rows.length
                  ? "empty"
                  : null;
      const heading = this.hasAttribute("embedded")
        ? ""
        : `<h2>${icon(byPlace || rows[0]?.kind !== "car" ? "tracker" : "car")}${escape(title)}</h2>`;
      this.shadowRoot.innerHTML = `<style>${proximityStyle}${motionStyle}</style><ha-card>${heading}<div role="status">
        ${problem ? label(problem) : rows.map((item) => proximity(item, byPlace, label, language)).join("")}
      </div></ha-card>`;
      return;
    }
    const contents = this.#error
      ? `<p>${label(this.#error.code === "unknown_command" ? "widgetRestart" : "widgetError")}</p>`
      : !view
        ? `<p>${label("loading")}</p>`
        : view.accessDenied
          ? `<p>${label("accessDenied")}</p>`
          : `${!view.connected ? `<p>${label("disconnected")}</p>` : ""}
       ${
         rows
           .map(
             (item) =>
               `<section><div class="summary"><span>${escape(item.name)}</span><strong>${escape(format(language, item.value))}</strong></div>${movement(item, label, language)}</section>`,
           )
           .join("") || `<p>${label("empty")}</p>`
       }`;
    this.shadowRoot.innerHTML = `<style>:host{display:block;color:var(--primary-text-color,#202931)}
      ha-card{display:block;padding:14px}h2{font-size:1.04rem;margin:0 0 8px}p{margin:4px 0}
      ${motionStyle}
      .summary + .movement{margin-top:5px}
      .summary{display:flex;justify-content:space-between;gap:8px}section{overflow-wrap:anywhere;border-top:1px solid var(--divider-color,#dce1e4);padding:7px 0}
      strong{font-variant-numeric:tabular-nums;text-align:end}</style>
      <ha-card><h2>${escape(title)}</h2><div role="status">${contents}</div></ha-card>`;
  }
}
class GeoDeviceCard extends GeoCard {
  static getStubConfig() {
    return { device: "Tesla" };
  }
}
class GeoZoneCard extends GeoCard {
  static getStubConfig() {
    return { zone: "Dom" };
  }
}
for (const [type, tag, name] of [
  ["geo-trigger", GeoCard, "GeoTrigger"],
  ["geo-trigger-device", GeoDeviceCard, "GeoTrigger Device"],
  ["geo-trigger-zone", GeoZoneCard, "GeoTrigger Zone"],
]) {
  if (!customElements.get(type)) customElements.define(type, tag);
  window.customCards ??= [];
  if (!window.customCards.some((card) => card.type === type))
    window.customCards.push({ type, name, description: "GeoTrigger · GPS" });
}
