import { languages, t, resolveLanguage } from "./locale.js";
import { prefix, validate } from "./rules.mjs";
import "./widget.js";
const $ = (s) => document.querySelector(s),
  main = $("main"),
  dialog = $("dialog");
const esc = (v) =>
  String(v ?? "").replace(/[<>&"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const tr = (k) => esc(t(lang, k)),
  stamp = (n) => new Date(n).toLocaleString(lang);
let data,
  lang,
  page = "devices",
  only = false,
  revision = 0;
let haLang;
try {
  haLang =
    parent.document.querySelector("home-assistant")?.hass?.locale?.language ||
    parent.document.querySelector("home-assistant")?.hass?.language ||
    JSON.parse(localStorage.selectedLanguage || "null");
} catch {}
async function api(path, method = "GET", body) {
  const res = await fetch("api/" + path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const value = await res.json();
  if (!res.ok) throw Error(value.error);
  return value;
}
async function refresh() {
  const n = ++revision;
  const latest = await api("status");
  if (n !== revision) return;
  data = latest;
  if (
    !dialog.open &&
    page !== "settings" &&
    !(
      page === "devices" &&
      !data.config.devices.length &&
      $("#demo") &&
      $("header").textContent.includes(
        tr(data.connected ? "online" : "disconnected"),
      )
    )
  )
    render();
}
async function save(c) {
  try {
    validate(c);
    ++revision;
    data = await api("config", "PUT", c);
    dialog.close();
    render();
  } catch (e) {
    alert(tr("error") + " · " + e.message);
  }
}
const button = (id, label, cls = "") =>
  `<button type="button" id="${id}" class="${cls}">${label}</button>`;
const title = (label, extra = "") =>
  `<div class="row"><h2>${label}</h2>${extra}</div>`;
const meters = (x) => (x == null ? "—" : Math.round(x) + " m");
function render() {
  lang = resolveLanguage(
    data.config.language === "auto" ? haLang : data.config.language,
  );
  document.documentElement.lang = lang;
  $("header").innerHTML =
    `<b>◉ GeoTrigger</b><nav>${["devices", "logs", "settings"].map((k, i) => button(k, ["⌖ ", "≋ ", "⚙ "][i] + tr(k), page === k ? "primary" : "")).join("")}</nav><small style="color:inherit">${data.connected ? "🟢 " + tr("online") : "🟠 " + tr("disconnected")}</small>`;
  $("nav").onclick = (e) => {
    if (e.target.id) {
      page = e.target.id;
      render();
    }
  };
  if (page === "settings") return settings();
  if (page === "logs") return historyView();
  main.innerHTML =
    title(
      tr("devices"),
      button("car", "＋ " + tr("car"), "primary") +
        button("tracker", "＋ " + tr("tracker")),
    ) +
    data.config.devices
      .map(
        (d, i) =>
          `<article>${title((d.type === "car" ? "🚙 " : "📍 ") + esc(d.name), button("edit" + i, "✎ " + tr("edit")))}<p>${esc(d.position)}</p>${d.places
            .map((p) => {
              const id = prefix(d, p),
                s = data.live.find((x) => x.id === id);
              return `<div class="line"><div class="row"><strong class="grow">${esc(p.name)}</strong>${meters(s.meters)} <span class="badge">${tr(data.connected ? s.zone : "unknown")}</span></div>${["open", "close"].map((a) => "<code>sensor." + id + "_" + a + "_request</code>").join("")}</div>`;
            })
            .join("")}</article>`,
      )
      .join("");
  for (const type of ["car", "tracker"])
    $("#" + type).onclick = () =>
      editor({ type, name: "", places: [newPlace()] });
  data.config.devices.forEach(
    (d, i) => ($("#edit" + i).onclick = () => editor(structuredClone(d), i)),
  );
  if (!data.config.devices.length) {
    main.insertAdjacentHTML(
      "beforeend",
      "<article><h3>Demo · " +
        tr("arrival") +
        '</h3><div id="demo" class="map"></div><p>outside → near · open_request &nbsp; / &nbsp; inside → near · close_request</p></article>',
    );
    mapView($("#demo"), demo, route);
  }
}
const demo = { center: [52.231, 21.006], inside: 70, near: 250 };
const route = [
  [52.228, 21.002],
  [52.229, 21.0025],
  [52.23, 21.0035],
];
const newPlace = () => ({
  ...demo,
  center: data.home?.every(Number.isFinite) ? [...data.home] : [...demo.center],
  name: "",
  drive: false,
  navigate: false,
  tolerance: 100,
});
function mapView(el, p, trail = [], change) {
  const map = L.map(el, { scrollWheelZoom: false }).setView(p.center, 16);
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
  const rings = ["near", "inside"].map((k, i) =>
    L.circle(p.center, {
      radius: p[k],
      weight: 2,
      color: i ? "#087667" : "#305cce",
    }).addTo(map),
  );
  const tolerance = L.circle(p.center, {
    radius: p.tolerance ?? 100,
    weight: 2,
    fill: false,
    dashArray: "5 6",
    color: "#a03bb3",
  });
  if (p.navigate) tolerance.addTo(map);
  const center = L.circleMarker(p.center, {
    radius: 5,
    color: "#173347",
    fillOpacity: 1,
  }).addTo(map);
  const points = trail.map((a) => a.slice(0, 2));
  const bounds = rings[0].getBounds();
  if (points.length) {
    L.polyline(points, { color: "#cf5020", weight: 5 }).addTo(map);
    points.forEach((a, i) => {
      bounds.extend(a);
      const m = L.circleMarker(a, {
        color: "#fff",
        weight: 2,
        radius: i === points.length - 1 ? 9 : 5,
        fillColor: "#cf5020",
        fillOpacity: 1,
      }).addTo(map);
      if (trail[i][2]) m.bindTooltip(stamp(trail[i][2]));
    });
  }
  map.fitBounds(bounds, { padding: [14, 14], maxZoom: 18 });
  function update() {
    if (!p.center.every(Number.isFinite)) return;
    if (p.navigate && p.tolerance > 0)
      tolerance.setLatLng(p.center).setRadius(p.tolerance).addTo(map);
    else tolerance.remove();
    center.setLatLng(p.center);
    rings.forEach((r, i) =>
      r.setLatLng(p.center).setRadius((i ? p.inside : p.near) || 1),
    );
  }
  if (change)
    map.on("click", (e) => {
      p.center = [e.latlng.lat, e.latlng.lng].map((n) => +n.toFixed(6));
      update();
      change();
    });
  return { map, update };
}
function editor(d, index) {
  const car = d.type === "car";
  dialog.innerHTML =
    title(tr(d.type), button("cancel", "×")) +
    `<form><div class="grid" id="fields"></div><datalist id="entities">${data.entities.map((s) => '<option value="' + esc(s) + '"></option>').join("")}</datalist><div id="places"></div><footer class="row">${button("add", "＋ " + tr("place"))}<span class="grow"></span>${index != null ? button("delete", tr("remove"), "danger") : ""}<button class="primary">✓ ${tr("save")}</button></footer></form>`;
  dialog.showModal();
  function field(parent, obj, k, label = tr(k), type = "text", cb = () => {}) {
    const el = document.createElement("label");
    el.innerHTML =
      type === "checkbox"
        ? `<input type="checkbox"> ${label}`
        : `${label}<input type="${type}" ${type === "number" ? 'step="any"' : ""}>`;
    const input = el.querySelector("input");
    if (type === "checkbox") input.checked = obj[k];
    else {
      input.value = obj[k] ?? "";
      input.required = k === "name" || k === "position" || type === "number";
    }
    if (obj === d && k !== "name") input.setAttribute("list", "entities");
    input.oninput = () => {
      obj[k] =
        type === "checkbox"
          ? input.checked
          : type === "number"
            ? input.valueAsNumber
            : input.value.trim();
      cb();
    };
    parent.append(el);
    return input;
  }
  for (const k of [
    "name",
    "position",
    ...(car ? ["destination", "presence", "gear"] : []),
  ])
    field(
      $("#fields"),
      d,
      k,
      tr(k) + (["position", "name"].includes(k) ? " *" : ""),
    );
  function places() {
    $("#places").replaceChildren();
    d.places.forEach((p, i) => {
      const box = document.createElement("article");
      box.innerHTML =
        title(
          tr("place") + " " + (i + 1),
          d.places.length > 1 ? button("del" + i, "− " + tr("remove")) : "",
        ) +
        `<div class="split"><div><div class="map"></div><small>⌖ ${tr("hint")}</small></div><div class="params"></div></div>`;
      $("#places").append(box);
      if (d.places.length > 1)
        $("#del" + i).onclick = () => {
          d.places.splice(i, 1);
          places();
        };
      const area = box.querySelector(".params");
      field(area, p, "name");
      const view = mapView(box.querySelector(".map"), p, [], () =>
        coords.forEach((input, j) => (input.value = p.center[j])),
      );
      const live = data.live.find((s) => s.id === prefix(d, p));
      if (data.connected && live?.pos)
        L.circleMarker(live.pos, {
          radius: 8,
          color: "#fff",
          fillColor: "#cf5020",
          fillOpacity: 1,
        })
          .addTo(view.map)
          .bindTooltip(tr("position"));
      const coords = [0, 1].map((j) =>
        field(area, p.center, j, j ? "Lng" : "Lat", "number", () => {
          p.center = coords.map((input) => input.valueAsNumber);
          if (p.center.every(Number.isFinite)) {
            view.update();
            view.map.panTo(p.center);
          }
        }),
      );
      for (const k of ["inside", "near"])
        field(area, p, k, tr(k) + " (m)", "number", () => {
          if (p[k] > 0) view.update();
        });
      if (car) {
        for (const k of ["drive", "navigate"])
          field(area, p, k, tr(k), "checkbox", view.update);
        field(
          area,
          p,
          "tolerance",
          tr("tolerance") + " (m)",
          "number",
          view.update,
        );
      }
    });
  }
  places();
  $("#add").onclick = () => {
    d.places.push(newPlace());
    places();
    $("#places").lastChild.scrollIntoView();
  };
  $("#cancel").onclick = () => dialog.close();
  const c = structuredClone(data.config);
  if (index != null)
    $("#delete").onclick = () => {
      if (confirm(tr("remove") + "?")) {
        c.devices.splice(index, 1);
        save(c);
      }
    };
  $("form").onsubmit = (e) => {
    e.preventDefault();
    c.devices[index ?? data.config.devices.length] = d;
    save(c);
  };
}
function historyView() {
  const rows = data.logs.filter((r) => !only || r.sensor);
  main.innerHTML =
    title(
      tr("logs"),
      `<label><input id="only" type="checkbox" ${only ? "checked" : ""}> ${tr("requests")}</label>`,
    ) +
    "<article>" +
    (rows
      .map(
        (r, i) =>
          `<div class="row line"><div class="grow"><small>${stamp(r.time)} · ${esc(r.name)}</small><div>${["presence", "destination"].includes(r.reason) ? "⛔ " : ""}${tr(r.reason)} · ${esc(r.source)} ${r.zone ? tr(r.zone) + " " + meters(r.meters) : ""}</div><code>${esc(r.sensor || r.detail)}</code></div>${r.status ? '<span class="badge">' + tr(r.status) + "</span>" : ""}${r.place && r.pos ? button("map" + i, "⌖ GPS") : ""}</div>`,
      )
      .join("") || tr("empty")) +
    "</article>";
  $("#only").onchange = (e) => {
    only = e.target.checked;
    historyView();
  };
  rows.forEach((r, i) => {
    const b = $("#map" + i);
    if (!b) return;
    b.onclick = () => {
      dialog.innerHTML =
        title(esc(r.name), button("close", "×")) +
        `<code>${esc(r.sensor)} ${esc(r.detail)}</code><p>${stamp(r.time)} · ${tr(r.reason)} · ${tr(r.zone)} ${meters(r.meters)} · ${tr("destination")} ${meters(r.target)} · ${tr("gear")} ${esc(r.gear || "—")}</p><div class="map"></div><input id="seek" type="range" min="0" max="${r.trail.length - 1}" value="${r.trail.length - 1}"><output></output>`;
      dialog.showModal();
      $("#close").onclick = () => dialog.close();
      const { map } = mapView(dialog.querySelector(".map"), r.place, r.trail);
      const dot = L.circleMarker(r.pos, {
        radius: 12,
        color: "#832b10",
        weight: 3,
      }).addTo(map);
      const seek = () => {
        const a = r.trail[$("#seek").value];
        if (a) {
          dot.setLatLng(a.slice(0, 2));
          $("output").textContent =
            stamp(a[2]) + " · " + a.slice(0, 2).join(", ");
        }
      };
      $("#seek").oninput = seek;
      seek();
    };
  });
}
async function settings() {
  const c = structuredClone(data.config);
  main.innerHTML =
    title(tr("settings")) +
    `<article><label>${tr("language")}<select id="lang">${["auto", ...languages].map((x) => "<option " + (x === c.language ? "selected" : "") + ">" + x + "</option>").join("")}</select></label><label><input type="checkbox" id="admin" ${c.widgetsAdminOnly ? "checked" : ""}> ${tr("admin")}</label>${button("apply", tr("save"), "primary")}</article>
 <article><h3>${tr("backup")}</h3><a download="GeoTrigger.json" href="data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(c, null, 2))}">↓ JSON</a><label class="drop">↑ ${tr("restore")}<input type="file" accept=".json"></label></article>
 <article><h3>Dashboard</h3><geo-trigger></geo-trigger><p id="versions"></p>${button("install", tr("install"))}<code>configuration.yaml → geo_trigger:</code>${tr("widgetRestart")}<code>/local/geo_trigger/geo-trigger.js</code><code>type: custom:geo-trigger</code><code>type: custom:geo-trigger-zone<br>zone: Dom</code></article><a target="_blank" rel="noopener" href="https://buymeacoffee.com/buuuudzik">☕ Buy me a coffee</a>`;
  $("#apply").onclick = () =>
    save({
      ...c,
      language: $("#lang").value,
      widgetsAdminOnly: $("#admin").checked,
    });
  async function restore(file) {
    try {
      const cfg = validate(JSON.parse(await file.text()));
      if (confirm(tr("restore") + "?")) save(cfg);
    } catch (e) {
      alert(tr("error") + " · " + e.message);
    }
  }
  $(".drop").ondragover = (e) => e.preventDefault();
  $(".drop").ondrop = (e) => {
    e.preventDefault();
    restore(e.dataTransfer.files[0]);
  };
  $(".drop input").onchange = (e) => restore(e.target.files[0]);
  $("geo-trigger").showDemo(
    {
      connected: true,
      statuses: [{ name: "Demo · " + tr("car"), value: "near" }],
    },
    lang,
  );
  async function check(method) {
    try {
      const a = await api("widgets", method);
      if (page !== "settings") return;
      $("#versions").textContent =
        "JS " +
        (a.cardsCurrent ? "✓" : "—") +
        " · geo_trigger " +
        (a.integrationCurrent ? "✓" : "—") +
        " · Core " +
        (a.loaded ? "✓" : "—");
      $("#install").disabled = !a.editable;
    } catch (e) {
      alert(e.message);
    }
  }
  $("#install").onclick = () => check("POST");
  await check("GET");
}
refresh().catch((e) => (main.textContent = e.message));
setInterval(() => {
  if (!dialog.open && page !== "settings" && !document.hidden)
    refresh().catch(() => {
      $("header").textContent = tr("disconnected");
    });
}, 5000);
