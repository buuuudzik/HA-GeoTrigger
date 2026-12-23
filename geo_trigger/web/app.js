import { customSelect } from "./select.js";
import { guide, hint } from "./help.js";
import { languages, t, resolveLanguage } from "./locale.js";
import { distanceZone, distanceProgress, carIconFor, distinctReadings, dayRange, editRange, localMinute, slug, linked, prefix, validate } from "./rules.mjs";
import { vehicle } from "./widget.js";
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
    if ((c.gpsDays < data.config.gpsDays || c.requestDays < data.config.requestDays)
        && !confirm(tr("shorterRetention"))) return;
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
function positionCadence() {
  const rows = data.config.devices.map(d => ({ d, stats: data.positionCadence?.[d.position] }))
    .sort((a, b) => (a.stats?.avg ?? Infinity) - (b.stats?.avg ?? Infinity) || a.d.name.localeCompare(b.d.name, lang));
  const duration = (ms) => {
    if (ms == null) return "—";
    const [unit, scale] = ms >= 3600000 ? ["hour", 3600000] : ms >= 60000 ? ["minute", 60000] : ["second", 1000];
    return new Intl.NumberFormat(lang, { style: "unit", unit, maximumFractionDigits: 2 }).format(ms / scale);
  };
  return `<article class="position-cadence"><h3>⏱ ${tr("positionCadence")}</h3>
    <p>${tr("positionCadenceHint")}</p><div class="cadence-scroll"><table>
      <thead><tr>${["cadenceDevice", "cadenceMin", "cadenceAvg", "cadenceMax", "cadenceCount"].map(key => `<th scope="col">${tr(key)}</th>`).join("")}</tr></thead>
      <tbody>${rows.map(({ d, stats }) => `<tr><th scope="row">${d.type === "car" ? "🚙" : "📍"} ${esc(d.name)}<small>${esc(d.position)}</small></th>
      ${["min", "avg", "max"].map(key => `<td>${esc(duration(stats?.[key]))}</td>`).join("")}
      <td>${esc((stats?.count ?? 0).toLocaleString(lang))}</td></tr>`).join("")}</tbody>
    </table></div></article>`;
}
function render() {
  activeMap?.remove();
  activeMap = null;
  lang = resolveLanguage(
    data.config.language === "auto" ? haLang : data.config.language,
  );
  document.documentElement.lang = lang;
  $("header").innerHTML =
    `<b><img src="icon.svg" width="36" height="36" alt=""> GeoTrigger</b><nav>${["devices", "places", "logs", "settings", "help"].map((k, i) => button(k, ["⌖ ", "◎ ", "≋ ", "⚙ ", "ⓘ "][i] + (k === "help" ? hint(lang, k) : tr(k)), page === k ? "primary" : "")).join("")}</nav><small style="color:inherit">${data.connected ? "🟢 " + tr("online") : "🟠 " + tr("disconnected")}</small>`;
  $("nav").onclick = (e) => {
    if (e.target.id) {
      if (e.target.id === "logs" && page !== "logs") filters.range = "hour";
      page = e.target.id;
      render();
    }
  };
  if (page === "help") return guide(main, data.config, lang, tr, esc);
  if (page === "places") return placesView();
  if (page === "settings") return settings();
  if (page === "logs") {
    const current = data;
    main.textContent = tr("loading");
    return api("history/places").then((places) => {
      if (page !== "logs" || data !== current) return;
      data.historyPlaces = places;
      historyView();
    }).catch((error) => {
      if (page === "logs" && data === current) main.textContent = error.message;
    });
  }
  main.innerHTML =
    title(
      tr("devices"),
      button("car", "＋ " + tr("car"), "primary") +
        button("tracker", "＋ " + tr("tracker")),
    ) +
    (data.config.devices.length ? positionCadence() : "") +
    data.config.devices
      .map(
        (d, i) =>
          `<article>${title((d.type === "car" ? "🚙 " : "📍 ") + esc(d.name), button("edit" + i, "✎ " + tr("edit")))}
          ${d.places.length ? `<geo-trigger-device embedded id="deviceCard${i}"></geo-trigger-device>` : `<p>${tr("selectPlace")}</p>`}
          <details class="entity-list"><summary>${esc(d.position)}</summary>${linked(data.config,d).map(p => {
            const id = prefix(d,p);
            return ["open_request","close_request","proximity_zone","proximity_trend"]
              .map(key => "<code>sensor." + id + "_" + key + "</code>").join("");
          }).join("")}</details></article>`,
      )
      .join("");
  for (const type of ["car", "tracker"])
    $("#" + type).onclick = () => editor({ type, name: "", places: [] });
  data.config.devices.forEach((d, i) => {
    $("#edit" + i).onclick = () => editor(structuredClone(d), i);
    const card = $("#deviceCard" + i);
    if (card) {
      card.setConfig({device_id: d.type + "_" + slug(d.name)});
      card.showDemo(data, lang);
    }
  });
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
const demo = { center: [52.231, 21.006], inside: 70, near: 250, horizon: 1000 };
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
function tiles(map) {
  L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution:
      '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
}
function mapView(el, p, trail = [], change) {
  const map = L.map(el, {
    zoomAnimation: false,
    scrollWheelZoom: false,
  }).setView(p.center, 16);
  tiles(map);
  const keys = p.horizon ? ["horizon", "near", "inside"] : ["near", "inside"];
  const rings = keys.map((k, i) =>
    L.circle(p.center, {
      radius: p[k],
      weight: 2,
      color: { inside: "#087667", near: "#305cce", horizon: "#9458ba" }[k],
      fillOpacity: 0.07,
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
    rings.forEach((r, i) => r.setLatLng(p.center).setRadius(p[keys[i]] || 1));
  }
  if (change)
    map.on("click", (e) => {
      p.center = [e.latlng.lat, e.latlng.lng].map((n) => +n.toFixed(6));
      update();
      change();
    });
  return { map, update };
}
function placesView() {
  main.innerHTML =
    title(tr("places"), button("newPlace", "＋ " + tr("place"), "primary")) +
    '<p class="note">' +
    hint(lang, "shared") +
    "</p>" +
    data.config.places
      .map((p, i) => {
        const g = data.groups[i];
        const list = data.config.devices.filter((d) =>
          d.places.some((l) => l.place === slug(p.name)),
        );
        return `<article>${title("⌖ " + esc(p.name), button("place" + i, "✎ " + tr("edit")))}
 <div class="row"><span class="badge">${tr(g.command)}</span>${esc(g.holders.join(", "))}</div>
 ${list.length ? `<geo-trigger-zone embedded id="zoneCard${i}"></geo-trigger-zone>` : ""}
 <p>${["inside", "near", "horizon"].map((k) => tr(k) + " " + meters(p[k])).join(" · ")}</p>
 ${["open_request", "close_request", "command"].map((k) => "<code>sensor.place_" + slug(p.name) + "_" + k + "</code>").join("")}
 <h3>${tr("devices")}</h3>${
   list
     .map((d) => {
       const id = prefix(d, p),
         live = data.live.find((s) => s.id === id);
       return `<div class="row line"><strong class="grow">${esc(d.name)}</strong>${live.holding ? '<span class="badge">' + tr(live.holding) + "</span>" + button("release_" + id, tr("released")) : ""}${button("history_" + id, "⌖ " + tr("logs"))}</div>`;
     })
     .join("") || tr("empty")
 }</article>`;
      })
      .join("");
  data.config.places.forEach((p, i) => {
    const card = $("#zoneCard" + i);
    if (card) {
      card.setConfig({zone: p.name});
      card.showDemo(data, lang);
    }
  });
  $("#newPlace").onclick = () =>
    editor({ type: "place", places: [newPlace()] });
  data.config.places.forEach(
    (p, i) =>
      ($("#place" + i).onclick = () =>
        editor({ type: "place", places: [structuredClone(p)] }, i)),
  );
  for (const { id } of data.live) {
    $("#history_" + id).onclick = () => {
      Object.assign(filters, {
        place: id,
        compare: [],
        list: false,
        range: "hour",
        local: false,
      });
      only = false;
      page = "logs";
      render();
    };
    const b = $("#release_" + id);
    if (b)
      b.onclick = async () => {
        if (confirm(tr("released") + "?")) {
          try {
            data = await api("release", "POST", { id });
            render();
          } catch (e) {
            alert(e.message);
          }
        }
      };
  }
}
function requestText(r) {
  return esc(
    [
      r.sensor,
      r.cleared || r.status === "blocked" || r.status === "releaseLog"
        ? "= false"
        : r.status === "active"
          ? "= true"
          : "",
      r.detail,
    ]
      .filter(Boolean)
      .join(" "),
  );
}
function outcome(r) {
  if (!r.command) return "";
  return (
    " · " +
    tr(r.command) +
    (r.holders?.length
      ? " · " + tr("holders") + " " + esc(r.holders.join(", "))
      : "")
  );
}
function iconEditor(device, form, preview) {
  const panel = document.createElement("section");
  panel.className = "car-icons";
  const states = ["parked", "warm", "rolling"];
  panel.innerHTML = `<label>${tr("iconSet")}<select>
    <option value="">${tr("classicCar")}</option>
    <option value="modelY2022">Tesla Model Y Performance 2022 · ${tr("whiteCar")}</option>
    </select></label>
    <small>${tr("iconHint")} PNG, JPG, WebP · 96 × 68 px</small>
    <table><thead><tr><th></th>${states.map(key => `<th scope="col">${tr("icon_" + key)}</th>`).join("")}</tr></thead><tbody></tbody></table>
    <input type="file" accept="image/png,image/jpeg,image/webp" hidden>`;
  if (preview) {
    panel.querySelector("label").remove();
    form.replaceChildren(panel);
  } else form.querySelector("#fields").after(panel);
  const preset = panel.querySelector("select");
  const file = panel.querySelector("input");
  if (preset) preset.value = device.carIcon || "";
  if (preset) preset.onchange = () => {
    if (preset.value) device.carIcon = preset.value;
    else delete device.carIcon;
    draw();
  };
  function draw() {
    const body = panel.querySelector("tbody");
    body.replaceChildren();
    for (const occupied of [false, true]) {
      const row = body.insertRow();
      const who = tr(occupied ? "occupied" : "iconEmpty");
      row.innerHTML = `<th scope="row">${who}</th>`;
      for (const state of states) {
        const key = state + (occupied ? "Occupied" : "");
        const movement = { driving: state === "rolling", drivingLast5Min: state === "warm" };
        const carIcon = carIconFor(device, movement, occupied);
        const cell = row.insertCell();
        const description = who + " · " + tr("icon_" + state);
        cell.innerHTML = `<button type="button" class="upload-icon" aria-label="${tr("iconUpload")} · ${description}">
          ${vehicle({kind: "car", occupied, carIcon, ...movement}, tr)}<span>↑ ${tr("iconUpload")}</span></button>`;
        cell.firstElementChild.onclick = () => {
          file.dataset.key = key;
          file.value = "";
          file.click();
        };
        if (device.carIcons?.[key]) {
          const reset = document.createElement("button");
          reset.type = "button";
          reset.textContent = "↶ " + t(lang, "iconRevert");
          reset.setAttribute("aria-label", reset.textContent + " · " + description);
          reset.onclick = () => {
            delete device.carIcons[key];
            if (!Object.keys(device.carIcons).length) delete device.carIcons;
            draw();
            preview?.();
          };
          cell.append(reset);
        }
      }
    }
  }
  file.onchange = async () => {
    const image = file.files[0];
    if (!image) return;
    const key = file.dataset.key;
    const saveButton = form.querySelector("footer .primary");
    if (saveButton) saveButton.disabled = true;
    try {
      if (!["image/png", "image/jpeg", "image/webp"].includes(image.type)) throw Error();
      const bitmap = await createImageBitmap(image);
      const canvas = document.createElement("canvas");
      canvas.width = 96;
      canvas.height = 68;
      const scale = Math.min(96 / bitmap.width, 68 / bitmap.height);
      const w = bitmap.width * scale, h = bitmap.height * scale;
      canvas.getContext("2d").drawImage(bitmap, (96-w)/2, (68-h)/2, w, h);
      bitmap.close();
      if (!panel.isConnected) return;
      (device.carIcons ??= {})[key] = canvas.toDataURL("image/png");
      draw();
      preview?.();
    } catch {
      alert(t(lang, "iconError"));
    } finally {
      if (saveButton) saveButton.disabled = false;
    }
  };
  draw();
}

function editor(d, index) {
  const isPlace = d.type === "place";
  const c = structuredClone(data.config);

  const car = d.type === "car";
  dialog.innerHTML =
    title(tr(d.type), button("cancel", "×")) +
    `<form><div class="grid" id="fields"></div><datalist id="entities">${data.entities.map((s) => '<option value="' + esc(s) + '"></option>').join("")}</datalist><div id="links"></div><footer class="row">${button("add", "＋ " + tr("place"))}<span class="grow"></span>${index != null ? button("delete", tr("remove"), "danger") : ""}<button class="primary">✓ ${tr("save")}</button></footer></form>`;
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
    const helpKey =
      k === "tolerance" ? "destination" : k === "horizon" ? "zones" : k;
    if (
      [
        "presence",
        "speedEntity",
        "position",
        "gear",
        "destination",
        "tolerance",
        "horizon",
      ].includes(k)
    ) {
      const note = document.createElement("small");
      note.textContent = hint(lang, helpKey);
      el.append(note);
    }
    parent.append(el);
    return input;
  }
  if (!isPlace)
    for (const k of [
      "name",
      "position",
      "speedEntity",
      ...(car ? ["destination", "presence", "gear"] : []),
    ])
      field(
        $("#fields"),
        d,
        k,
        tr(k) + (["position", "name"].includes(k) ? " *" : ""),
      );
  if (car) iconEditor(d, dialog.querySelector("form"));
  function places() {
    $("#links").replaceChildren();
    if (!isPlace) {
      $("#links").innerHTML = "<h3>" + tr("places") + "</h3>";
      for (const location of c.places) {
        const place = slug(location.name);
        const link = d.places.find((x) => x.place === place) || {
          place,
          drive: false,
          navigate: false,
          tolerance: 100,
        };
        const box = document.createElement("article");
        box.innerHTML =
          '<label><input type="checkbox"> <strong>' +
          esc(location.name) +
          '</strong></label><div class="options"></div>';
        $("#links").append(box);
        const input = box.querySelector("input"),
          options = box.querySelector(".options");
        input.checked = d.places.includes(link);
        if (car) {
          for (const k of ["drive", "navigate"])
            field(options, link, k, tr(k), "checkbox");
          field(options, link, "tolerance", tr("tolerance") + " (m)", "number");
        }
        const toggle = () => {
          options.hidden = !input.checked;
          for (const el of options.querySelectorAll("input"))
            el.disabled = !input.checked;
        };
        toggle();
        input.onchange = () => {
          d.places = d.places.filter((x) => x.place !== place);
          if (input.checked) d.places.push(link);
          toggle();
        };
      }
      if (!c.places.length) $("#links").append(tr("createFirst"));
      return;
    }
    const p = d.places[0];
    const box = document.createElement("article");
    box.innerHTML = `<div class="split"><div><div class="map"></div><small>⌖ ${tr("hint")}</small></div><div class="params"></div></div>`;
    $("#links").append(box);
    const area = box.querySelector(".params");
    field(area, p, "name");
    const view = mapView(box.querySelector(".map"), p, [], () =>
      coords.forEach((input, j) => (input.value = p.center[j])),
    );
    for (const device of c.devices) {
      const live = data.live.find((s) => s.id === prefix(device, p));
      if (data.connected && live?.pos)
        L.circleMarker(live.pos, {
          radius: 8,
          color: "white",
          fillColor: "#cf5020",
          fillOpacity: 1,
        })
          .addTo(view.map)
          .bindTooltip(esc(device.name));
    }
    const coords = [0, 1].map((j) =>
      field(area, p.center, j, j ? "Lng" : "Lat", "number", () => {
        p.center = coords.map((input) => input.valueAsNumber);
        if (p.center.every(Number.isFinite)) {
          view.update();
          view.map.panTo(p.center);
        }
      }),
    );
    for (const k of ["inside", "near", "horizon"])
      field(area, p, k, tr(k) + " (m)", "number", () => {
        if (p[k] > 0) view.update();
      });
  }
  places();
  $("#add").remove();
  $("#cancel").onclick = () => dialog.close();
  if (index != null)
    $("#delete").onclick = () => {
      if (confirm(tr("remove") + "?")) {
        if (isPlace) {
          const key = slug(c.places[index].name);
          if (c.devices.some((x) => x.places.some((y) => y.place === key)))
            return alert(tr("unlink"));
          c.places.splice(index, 1);
        } else c.devices.splice(index, 1);
        save(c);
      }
    };
  $("form").onsubmit = (e) => {
    e.preventDefault();
    if (isPlace) {
      const { name, center, inside, near, horizon } = d.places[0];
      if (c.places.some((p, i) => i !== index && slug(p.name) === slug(name)))
        return alert(name);
      if (index != null) {
        const old = slug(data.config.places[index].name);
        for (const device of c.devices)
          for (const link of device.places)
            if (link.place === old) link.place = slug(name);
      }
      c.places[index ?? c.places.length] = {
        name,
        center,
        inside,
        near,
        horizon,
      };
    } else c.devices[index ?? data.config.devices.length] = d;
    save(c);
  };
}
const filters = {
  compare: [],
  place: "",
  from: "",
  to: "",
  unique: false,
  local: true,
  list: false,
  range: "hour",
};
const presets = ["hour", "today", "yesterday", "visit"];
let activeMap;
function historyView() {
  const now = Date.now();
  const hourAgo = now - 3600000;
  if (filters.range === "hour") {
    filters.from = localMinute(hourAgo);
    filters.to = localMinute(now);
  }
  activeMap?.remove();
  activeMap = null;
  const names = new Map(data.historyPlaces.map((r) => [r.place, r.name]));
  for (const d of data.config.devices)
    for (const p of linked(data.config, d))
      names.set(prefix(d, p), d.name + " · " + p.name);
  if (!names.has(filters.place)) filters.place = "";
  if ((!filters.list || filters.range === "visit") && !filters.place)
    filters.place = names.keys().next().value || "";
  filters.compare = filters.compare.filter(id=>names.has(id) && id!==filters.place);
  const routes = [filters.place,...filters.compare];
  const multi = !filters.list && routes.length>1;
  const colors = ["#174c79","#b63879","#087861","#9a5810","#6446b1","#a03924"];
  const routeColor = id => colors[routes.indexOf(id)] || "hsl("+((routes.indexOf(id)*137)%360)+" 65% 35%)";
  const nameOf = r => names.get(r.id) || r.name || r.id;
  const placeOf = r => r.place?.name || nameOf(r).split(" · ").at(-1);
  if (filters.range === "today" || filters.range === "yesterday") {
    Object.assign(filters, dayRange(now, filters.range === "yesterday" ? -1 : 0));
  } else if (filters.range === "visit") {
    filters.from = filters.to = "";
  }
  main.innerHTML =
    title(
      tr("logs"),
      button("reload", "↻") +
        button("timeline", "⌖ " + tr("map"), filters.list ? "" : "primary") +
        button("list", "☷ " + tr("list"), filters.list ? "primary" : ""),
    ) +
    `<article class="journey"><details><summary>ⓘ ${hint(lang, "help")}</summary>${hint(lang, "history")}</details><div class="row">${presets.map((k) => button(k, tr(k), filters.range === k ? "primary" : "")).join("")}
 <small id="visitInfo"></small></div><div class="grid"><div class="place-field"><label for="place">${tr("place")}</label><select id="place">${filters.list ? '<option value="">—</option>' : ""}${[...names].map(([id, name]) => '<option value="' + esc(id) + '">' + esc(name) + "</option>").join("")}</select></div>
 ${["from", "to"].map((k) => `<div class="date-field">
   <label for="${k}">${tr(k)}</label>
   <div class="date-controls">
     <button type="button" id="${k}-minus" aria-label="${tr(k)} · ${tr("previousDay")}" title="${tr("previousDay")}">−</button>
     <input type="datetime-local" id="${k}">
     <button type="button" id="${k}-plus" aria-label="${tr(k)} · ${tr("nextDay")}" title="${tr("nextDay")}">+</button>
   </div></div>`).join("")}</div>
 ${!filters.list && names.size>1 ? `<div class="routeChoices"><b>${tr("compareRoutes")}</b>
  ${[filters.place,...[...names.keys()].filter(id=>id!==filters.place)].map(id=>
    `<label style="--route:${routes.includes(id)?routeColor(id):"#657a85"}"><input type="checkbox" value="${esc(id)}" ${routes.includes(id)?"checked":""} ${id===filters.place?"disabled":""}>${esc(names.get(id))}</label>`).join("")}</div>` : ""}
 <div class="row filter-actions"><label><input id="local" type="checkbox"> ≤ ${tr("horizon")}</label><label><input id="only" type="checkbox"> ${tr("requests")}</label><label><input id="unique" type="checkbox"> ${tr("unique")}</label><small class="grow" id="count"></small>${button("reset", "× " + tr("reset"))}</div><div class="row" id="pages"></div><div id="results"></div></article>`;
  for (const k of presets)
    $("#" + k).onclick = () => {
      filters.range = k;
      if (k === "visit") filters.local = only = false;
      historyView();
    };
  for (const box of main.querySelectorAll(".routeChoices input")) box.onchange = () => {
    filters.compare = [...main.querySelectorAll(".routeChoices input:checked:not(:disabled)")].map(el=>el.value);
    historyView();
  };
  $("#place").value = filters.place;
  customSelect($("#place"));
  $("#place").onchange = (event) => {
    if (multi && filters.compare.includes(event.target.value)) filters.compare.push(filters.place);
    filters.place = event.target.value;
    historyView();
  };
  for (const k of ["from", "to"]) {
    const el = $("#" + k);
    el.value = filters[k];
    function change(days) {
      Object.assign(filters, editRange(filters, k, el.value, days), { range: "manual" });
      $("#from").value = filters.from;
      $("#to").value = filters.to;
      for (const name of presets) $("#" + name).classList.remove("primary");
      $(".journey .row small").textContent = "";
      draw();
    }
    el.onchange = () => {
      if (el.value) change(0);
      else el.value = filters[k];
    };
    $("#" + k + "-minus").onclick = () => change(-1);
    $("#" + k + "-plus").onclick = () => change(1);
  }
  $("#unique").checked = filters.unique;
  $("#unique").onchange = (event) => {
    filters.unique = event.target.checked;
    draw();
  };
  $("#local").checked = filters.local;
  $("#local").onchange = (e) => {
    filters.local = e.target.checked;
    draw();
  };
  $("#only").checked = only;
  $("#only").onchange = (e) => {
    only = e.target.checked;
    draw();
  };
  $("#list").onclick = () => {
    filters.list = true;
    historyView();
  };
  $("#timeline").onclick = () => {
    filters.list = false;
    historyView();
  };
  $("#reset").onclick = () => {
    filters.range = "manual";
    filters.compare = [];
    filters.unique = false;
    filters.from = filters.to = "";
    filters.local = only = false;
    historyView();
  };
  $("#reload").onclick = () => refresh().catch((e) => alert(e.message));
  let generation = 0;
  async function draw(offset = 0) {
    const n = ++generation;
    const out = $("#results");
    activeMap?.remove();
    activeMap = null;
    out.textContent = tr("loading");
    $("#pages").replaceChildren();
    $("#count").textContent = "";
    const start =
      filters.range === "hour"
        ? hourAgo
        : filters.from
          ? new Date(filters.from).getTime()
          : null;
    const end =
      filters.range === "hour"
        ? now
        : filters.to
          ? new Date(filters.to).getTime() + 59999
          : null;
    let result;
    try {
      result = await api("history", "POST", {
        start, end, offset, only, place: filters.place, local: filters.local,
        compare: multi ? filters.compare : [],
        trip: filters.range === "visit", map: !filters.list,
      });
    } catch (error) {
      if (n === generation) out.textContent = error.message;
      return;
    }
    if (!out.isConnected || n !== generation) return;
    const { rows: records, total, visit } = result;
    if (visit) {
      $("#from").value = filters.from = localMinute(visit.start);
      $("#to").value = filters.to = localMinute(visit.end);
      $("#visitInfo").textContent = [visit.ongoing ? tr("ongoing") : "",
        visit.partial ? tr("partial") : ""].filter(Boolean).join(" · ");
    }
    const rows = filters.unique ? distinctReadings(records) : records;
    const last = offset + records.length;
    $("#count").textContent = rows.length + " / " + total;
    if (offset || last < total) {
      $("#pages").innerHTML = (offset ? button("newer", "← " + tr("newer")) : "") +
        "<small>" + (offset + 1) + "–" + last + " / " + total + "</small>" +
        (last < total ? button("older", tr("older") + " →") : "");
      if (offset) $("#newer").onclick = () => draw(Math.max(0, offset - result.pageSize));
      if (last < total) $("#older").onclick = () => draw(last);
    }
    out.textContent = tr("empty");
    if (!rows.length) return;
    if (filters.list) {
      out.innerHTML = rows
        .map(
          (r, i) =>
            `<div class="row line"><div class="grow"><small>${stamp(r.time)} · ${esc(r.name)}</small><div>${["presence", "destination", "gpsStale", "gpsInaccurate", "gpsRecovery"].includes(r.reason) ? "⛔ " : ""}${tr(r.carEvent === "parkHome" ? "parkHome" : r.reason)}${outcome(r)} · ${esc(r.source)} ${r.zone ? tr(r.zone) + " " + meters(r.meters) : ""}</div><code>${requestText(r)}</code></div>${r.status ? '<span class="badge">' + tr(r.status) + "</span>" : ""}${r.trail?.length ? button("map" + i, "⌖ GPS") : ""}</div>`,
        )
        .join("");
      rows.forEach((r, i) => {
        const b = $("#map" + i);
        if (b) b.onclick = () => showDetail(r);
      });
      return;
    }
    const events = rows.slice().reverse();
    if (!events.length) return;
    out.innerHTML = `<div id="route" class="map"></div><div class="row legend"><span>● ${tr("inside")}</span><span>● ${tr("near")}</span><span>● ${tr("horizon")}</span></div><div class="row playback">
      ${button("play", "▶ " + tr("play"), "primary")}
      ${button("overview", tr("overview"))}
      <div class="row rates" role="group" aria-label="${tr("playbackRate")}">
        ${[0.5, 1, 2, 4].map(rate => `<button type="button" data-rate="${rate}" aria-pressed="${rate === 1}">${rate}×</button>`).join("")}
      </div>
      <output id="progress"></output>
    </div><div id="track"></div><input id="cursor" aria-label="${tr("routeTime")}" type="range" min="0"><div class="row"><small class="grow">${stamp(events[0].time)}</small><small>${stamp(events.at(-1).time)}</small></div><div id="reading"></div><div id="priority"></div><div class="row" id="commands"></div>`;
    if (result.markersOnly) $("#pages").append(tr("markersOnly"));
    const p = events.findLast(r=>r.id===filters.place)?.place || data.config.devices.flatMap((d) =>
      linked(data.config, d).filter((place) => prefix(d, place) === filters.place),
    )[0];
    const map = (activeMap = p
      ? mapView($("#route"), p).map
      : L.map("route", { zoomAnimation: false }));
    if (!p) tiles(map);
    const bounds = L.latLngBounds([]);
    for (const event of events) bounds.extend(event.pos);
    for (const path of result.paths ?? [{id:filters.place,segments:result.segments}]) for (const line of path.segments) {
      line.forEach((pt) => bounds.extend(pt));
      L.polyline(line, { color: routeColor(path.id), weight: 4, opacity: 0.8 }).addTo(
        map,
      );
    }
    if (p) bounds.extend(p.center);
    map.fitBounds(bounds, { padding: [40, 45], maxZoom: 17, animate: false });
    const cursor = $("#cursor"),
      first = events[0].time,
      span = events.at(-1).time - first;
    cursor.max = span || events.length - 1;
    const dots = new Map(), commandGroups = new Map();
    function showDevices(index) {
      const latest = new Map(), decisions = new Map(), waits = new Map();
      for (let i=index;i>=0;i--) {
        const r=events[i], key=placeOf(r);
        for (const w of r.waits ?? []) {
          if (events[index].time >= (w.end ?? w.expires)) continue;
          if (!waits.has(key)) waits.set(key,[]);
          waits.get(key).push(esc(w.entry)+" · "+esc(w.action.toUpperCase())+
            (w.due>r.time ? " · "+new Date(w.due).toLocaleTimeString(lang) : ""));
        }
        if (!latest.has(r.id)) latest.set(r.id,r);
        if (r.command && !decisions.has(key)) decisions.set(key,r);
      }
      for (const [id,dot] of dots) if (!latest.has(id)) dot.remove();
      for (const [id,row] of latest) {
        let dot = dots.get(id);
        if (!dot) {
          dot=L.circleMarker(row.pos,{color:"white",fillColor:routeColor(id),fillOpacity:1,radius:9});
          dots.set(id,dot);
        }
        dot.setLatLng(row.pos).addTo(map).bringToFront();
        dot.bindTooltip(esc(nameOf(row))+" · "+stamp(row.time));
      }
      dots.get(events[index].id)?.bringToFront();
      $("#priority").innerHTML=[...decisions].map(([place,r])=>{
        const owners=r.command==="open"?r.holders:r.closers;
        const source=owners?.length?owners.join(", "):r.action===r.command?nameOf(r):"";
        const status=r.command==="idle"?tr("idle"):tr("precedence")+" · "+esc(r.command.toUpperCase());
        return `<div class="decision"><b>${esc(place)} · ${status}</b> ${esc(source)}
          ${r.status==="blocked" ? `<small>${esc(nameOf(r))} · ${esc(r.action.toUpperCase())} · ${tr("notQueued")}</small>`:""}
          ${(waits.get(place)??[]).map(label=>`<small class="waiting">${tr("pending")} · ${label}</small>`).join("")}
          <small>${stamp(r.time)}</small></div>`;
      }).join("");
    }
    const overview = L.layerGroup().addTo(map);
    const pins = new Map();
    const play = $("#play"), normal = $("#overview");
    const position = i => span ? events[i].time - first : i;
    let index = 0, replay = false, running = false, rate = 1;
    let frame, previous, elapsed = 0, visiblePin;
    function hidePin() {
      visiblePin?.remove();
      visiblePin = null;
    }
    function pause() {
      running = false;
      cancelAnimationFrame(frame);
      play.textContent = "▶ " + tr("play");
    }
    map.on("unload", pause);
    function mode(active) {
      replay = active;
      normal.setAttribute("aria-pressed", String(!active));
      $("#results").classList.toggle("replaying", active);
      if (active) overview.remove();
      else {
        hidePin();
        overview.addTo(map);
      }
    }
    function select(i) {
      index = i;
      elapsed = 0;
      $("#progress").textContent = (i + 1) + " / " + events.length;
      hidePin();
      if (replay && pins.has(i)) visiblePin = pins.get(i).addTo(map);
      const r = events[i];
      cursor.value = span ? r.time - first : i;
      showDevices(i);
      if (!map.getBounds().contains(r.pos))
        map.panTo(r.pos, { animate: false });
      $("#reading").innerHTML =
        `<strong style="color:${routeColor(r.id)}">${esc(nameOf(r))} · ${stamp(r.time)}</strong> · ${meters(r.meters)} · ${tr(r.zone)} · ${tr(!r.trend || r.trend === "unknown" ? "noTrend" : r.trend)} · ${tr(r.carEvent === "parkHome" ? "parkHome" : r.reason)}${outcome(r)} ${tr(r.status || "")}<code>${requestText(r)}</code>`;
    }
    function tick(now) {
      if (!running) return;
      elapsed += Math.min(100, now - previous) * rate;
      previous = now;
      // Preserve event order, even for equal timestamps. Compress idle gaps.
      const hold = pins.has(index) ? 2200 : 160;
      const next = index + 1;
      const travel = next < events.length
        ? Math.min(900, Math.max(180, (events[next].time - events[index].time) / 60))
        : 0;
      if (elapsed >= hold) hidePin();
      if (elapsed >= hold + travel) {
        if (next === events.length) return pause();
        select(next);
      } else if (elapsed > hold && travel) {
        cursor.value = position(index) +
          (position(next) - position(index)) * (elapsed - hold) / travel;
      }
      frame = requestAnimationFrame(tick);
    }
    play.onclick = () => {
      if (running) return pause();
      if (!replay || (index === events.length - 1 && !visiblePin)) {
        mode(true);
        select(index === events.length - 1 ? 0 : index);
      }
      running = true;
      play.textContent = "Ⅱ " + tr("pause");
      previous = performance.now();
      frame = requestAnimationFrame(tick);
    };
    normal.onclick = () => {
      pause();
      mode(false);
      select(index);
    };
    for (const option of document.querySelectorAll(".rates button")) {
      option.onclick = () => {
        rate = Number(option.dataset.rate);
        for (const b of option.parentElement.children)
          b.setAttribute("aria-pressed", String(b === option));
      };
    }
    function seek(i) {
      pause();
      select(i);
    }
    cursor.oninput = () => {
      pause();
      const t = +cursor.value;
      let i = events.findIndex((r) => r.time - first >= t);
      if (
        i > 0 &&
        t - (events[i - 1].time - first) < events[i].time - first - t
      )
        i--;
      select(span ? i : t);
      cursor.value = t;
    };
    events.forEach((r, i) => {
      if (!r.sensor) {
        L.circleMarker(r.pos, {
          radius: 3,
          color: routeColor(r.id),
          weight: 1,
          fillOpacity: 1,
        })
          .addTo(overview)
          .on("click", () => seek(i));
        return;
      }
      const label = r.cleared
        ? r.cleared.toUpperCase() + " · false"
        : (r.action === "open" ? "↑ OPEN" : "↓ CLOSE") +
          (["sent", "active"].includes(r.status) ? "" : " · " + tr(r.status));
      const color = !["sent", "active"].includes(r.status)
        ? "#736575"
        : r.action === "open"
          ? "#087667"
          : "#be471a";
      const device = multi ? nameOf(r).split(" · ")[0] + " · " : "";
      const pin = L.marker(r.pos, {
        icon: L.divIcon({
          className: "command",
          iconSize: [80, 24],
          iconAnchor: [40, r.action === "open" ? 38 : -10],
          html: '<span style="background:' + color + ';border-left:4px solid '+routeColor(r.id)+'">' + esc(device) + label + "</span>",
        }),
      }).addTo(overview);
      pins.set(i, pin);
      pin.bindTooltip(esc(nameOf(r))+" · "+stamp(r.time)).on("click", () => seek(i));
      for (const parent of ["commands", "track"]) {
        const b = document.createElement("button");
        b.title = device + label + " · " + stamp(r.time);
        b.style.background = color;
        if (parent === "track")
          b.style.left =
            100 *
              (span
                ? (r.time - first) / span
                : i / Math.max(1, events.length - 1)) +
            "%";
        else
          b.textContent =
            device + label + " · " + new Date(r.time).toLocaleTimeString(lang);
        if (parent==="commands") {
          const key=placeOf(r);
          if (!commandGroups.has(key)) {
            const group=document.createElement("section"), heading=document.createElement("strong");
            heading.textContent=key;
            group.append(heading);
            $("#commands").append(group);
            commandGroups.set(key,group);
          }
          if (r.waits?.length) b.textContent+=" · ⏱ "+r.waits.map(w=>w.entry).join(", ");
          b.style.borderLeft="5px solid "+routeColor(r.id);
          commandGroups.get(key).append(b);
        }
        b.onclick = () => seek(i);
        if (parent==="track") $("#track").append(b);
      }
    });
    mode(false);
    select(events.length - 1);
  }
  draw();
}
function showDetail(r) {
  dialog.innerHTML =
    title(esc(r.name), button("close", "×")) +
    `<code>${esc(r.sensor)} ${esc(r.detail)}</code><p>${stamp(r.time)} · ${tr(r.carEvent === "parkHome" ? "parkHome" : r.reason)}${outcome(r)} · ${tr(r.zone)} ${meters(r.meters)} · ${tr("destination")} ${meters(r.target)} · ${tr("gear")} ${esc(r.gear || "—")}</p><div class="map"></div><input id="seek" type="range" min="0" max="${r.trail.length - 1}" value="${r.trail.length - 1}"><output></output>`;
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
      $("output").textContent = stamp(a[2]) + " · " + a.slice(0, 2).join(", ");
    }
  };
  $("#seek").oninput = seek;
  seek();
}
function dashboardDemo(config) {
  const panel = $("#dashboard-demo");
  const cars = config.devices.filter(d => d.type === "car");
  const home = config.places[0] ?? { ...demo, name: "Dom" };
  const select = (name, label, options) => `<label>${tr(label)}
    <select name="${name}">${options.map(([value, text]) =>
      `<option value="${esc(value)}">${text}</option>`).join("")}</select></label>`;
  const choices = keys => keys.map(k => [k, tr(k)]);
  const number = (name, label, unit, value) => `<label>${tr(label)} (${unit})
    <input name="${name}" type="number" min="0" step="any" value="${value}" placeholder="${tr("empty")}"></label>`;
  const controls = car => `<div class="demo-grid">
    ${select("state", "demoMotion", (car ? ["rolling", "warm", "parked"] : ["parked","walking","rolling","warm"])
      .map(k => [k, tr(k === "walking" ? k : "icon_" + k)]))}
    ${select("trend", "demoTrend", choices(car ? ["approaching","departing","stable","noTrend"] :
      ["stable","approaching","departing","noTrend"]))}
    ${number("speed", "demoSpeed", "km/h", car ? 32.5 : 0)}
    ${car ? select("gear", "gear", ["D","P","R","N","B","S",...Array.from({length:10}, (_,i) => "D" + i),""].map(k => [k,k || "—"])) : ""}
    ${car ? select("occupied", "presence", choices(["occupied","iconEmpty","empty"])) : ""}
    ${select("zone", "demoZone", [["outside",tr("far")],["horizon",tr("horizon")],
      ["near",tr("closeBy")],["inside",tr("inside")],["unknown",tr("noGPS")]])}
    ${number("meters", "demoDistance", "m", car ? 130 : 12)}
    ${car ? select("navigation", "destination", [["matched",esc(home.name)], ...choices(["elsewhere","noDestination"])]) : ""}
  </div>`;
  panel.innerHTML = `<div class="row"><span id="demo-symbol"></span><strong class="grow">Demo · ${tr("car")}</strong>
    ${button("demo-reset", tr("demoReset"))}</div>
    <small>${tr("demoHint")}</small>
    <div class="demo-grid">
      ${select("icons", "iconSet", [["",tr("classicCar")],["modelY2022","Tesla Model Y Performance 2022 · " + tr("whiteCar")],
        ...cars.map((d,i) => [String(i),esc(d.name)])])}
      ${select("connection", "demoStatus", choices(["online","disconnected","empty","accessDenied","loading","widgetError","widgetRestart"]))}
      <label>${tr("place")}<input name="place" value="${esc(home.name)}"></label>
      <label>${tr("car")}<input name="device" value="${esc(cars[0]?.name || "Tesla")}"></label>
    </div>
    <div id="demo-car">${controls(true)}</div>
    <details><summary>${tr("tracker")}</summary><label><input type="checkbox" name="gps" checked> GPS</label>
      <div id="demo-gps">${controls(false)}</div></details>
    <details><summary>${tr("iconUpload")} · ${tr("iconSet")}</summary><div id="demo-files"></div></details>`;
  const field = (name, root = panel) => root.querySelector(`[name="${name}"]`);
  const car = $("#demo-car"), gps = $("#demo-gps");
  const drafts = new Map();
  let icons;
  const cards = [$("#demo-device"), $("#demo-zone"), $("#demo-summary")];
  const distance = root => field("meters", root);
  const zone = root => field("zone", root);
  function sync(root, target) {
    if (target === zone(root)) {
      const byZone = { outside: home.horizon * 2, horizon: (home.horizon + home.near) / 2,
        near: (home.near + home.inside) / 2, inside: home.inside / 2, unknown: "" };
      distance(root).value = byZone[target.value];
    } else {
      zone(root).value = distanceZone(home, distance(root).valueAsNumber);
    }
    if (target === field("state", root)) {
      const state = target.value;
      field("speed", root).value = state === "rolling" ? 32.5 : state === "walking" ? 5 : 0;
      if (root === car) field("gear").value = state === "rolling" ? "D" : "P";
    }
  }
  function reading(root) {
    const value = zone(root).value;
    const meters = value === "unknown" ? null : Math.max(0, distance(root).valueAsNumber);
    const speed = field("speed", root).valueAsNumber;
    const state = field("state", root).value;
    return { value, meters, progress: distanceProgress(home, value, meters),
      trend: field("trend", root).value, speed: Number.isFinite(speed) ? Math.max(0, speed) : null,
      driving: state === "rolling", drivingLast5Min: state === "warm" || state === "rolling",
      motion: state === "walking" ? "walking" : state === "rolling" ? "driving" : "stationary" };
  }
  function renderDemo() {
    const device = field("device").value.trim() || "Tesla";
    const place = field("place").value.trim() || home.name;
    field("navigation").options[0].textContent = place;
    const occupied = {occupied:true, iconEmpty:false, empty:null}[field("occupied").value];
    const movement = reading(car);
    $("#demo-symbol").innerHTML = vehicle({kind:"car", ...movement, occupied,
      carIcon:carIconFor(icons, movement, occupied)}, tr);
    const statuses = [{ ...movement, kind:"car", device, deviceId:"car_demo", zone:place,
      name:device + " · " + place, occupied, carIcon:carIconFor(icons, movement, occupied),
      gear:field("gear").value, navigation:field("navigation").value, destinationName:place }];
    if (field("gps").checked) statuses.push({ ...reading(gps), kind:"tracker", device:"GPS",
      deviceId:"tracker_demo", zone:place, name:"GPS · " + place });
    const mode = field("connection").value;
    const view = { connected:mode !== "disconnected", accessDenied:mode === "accessDenied",
      statuses:mode === "empty" ? [] : statuses };
    cards[0].setConfig({device_id:"car_demo", title:"Demo · " + device});
    cards[1].setConfig({zone:place, title:"Demo · " + place});
    cards[2].setConfig({title:"Demo · GeoTrigger"});
    for (const card of cards) card.showDemo(view, lang, mode);
  }
  function changeSet() {
    const key = field("icons").value;
    const saved = cars[key];
    if (!drafts.has(key)) drafts.set(key, {
      carIcon: saved ? saved.carIcon : key,
      carIcons: structuredClone(saved?.carIcons ?? {}),
    });
    icons = drafts.get(key);
    if (saved) field("device").value = saved.name;
    iconEditor(icons, $("#demo-files"), renderDemo);
    renderDemo();
  }
  panel.oninput = ({target}) => {
    if (target.closest("#demo-files")) return;
    if (target === field("icons")) return changeSet();
    if (car.contains(target)) sync(car, target);
    if (gps.contains(target)) sync(gps, target);
    renderDemo();
  };
  $("#demo-reset").onclick = () => dashboardDemo(config);
  field("state", gps).value = "warm";
  sync(car);
  sync(gps);
  if (cars.length) field("icons").value = "0";
  changeSet();
}

async function settings() {
  const c = structuredClone(data.config);
  main.innerHTML =
    title(tr("settings")) +
    `<article><label for="lang">${tr("language")}</label><select id="lang">${["auto", ...languages].map((x) => "<option " + (x === c.language ? "selected" : "") + ">" + x + "</option>").join("")}</select><label>${tr("requestTimeout")}<input type="number" min="1" step="1" required id="requestTimeout" value="${c.requestTimeoutMinutes}"></label><h3>${tr("logs")}</h3>
 <div class="grid">${["gpsDays", "requestDays"].map(key => `<label>${tr(key)}<input type="number" min="1" max="36500" step="1" required id="${key}" value="${c[key]}"></label>`).join("")}</div>
 <p>${tr("historySize")} · ${(data.historyBytes / 1048576).toLocaleString(lang, {maximumFractionDigits: 2})} MiB</p>
 <small>${tr("retentionHint")}</small>
 <label><input type="checkbox" id="admin" ${c.widgetsAdminOnly ? "checked" : ""}> ${tr("admin")}</label>${button("apply", tr("save"), "primary")}</article>
 <article><h3>${tr("backup")}</h3><p>${hint(lang, "backup")}</p><a download="GeoTrigger.json" href="data:application/json;charset=utf-8,${encodeURIComponent(JSON.stringify(c, null, 2))}">↓ JSON</a><label class="drop">↑ ${tr("restore")}<input type="file" accept=".json"></label></article>
 <article><h3>Home Assistant · GeoTrigger</h3><p id="versions"></p>${button("install", tr("install"))}<p>${tr("registryHelp")}</p></article><article><h3>Dashboard</h3><code>/local/geo_trigger/geo-trigger.js</code><code>type: custom:geo-trigger</code>
 <section id="dashboard-demo"></section>
 <div class="grid widget-examples">
 <div><h3>${tr("deviceCard")}</h3><geo-trigger-device id="demo-device"></geo-trigger-device>
 ${(c.devices.length ? c.devices : [{ name:"Tesla", type:"car" }]).map(d =>
   `<pre>type: custom:geo-trigger-device
device_id: ${d.type}_${slug(d.name)}</pre>`).join("")}</div>
 <div><h3>${tr("placeCard")}</h3><geo-trigger-zone id="demo-zone"></geo-trigger-zone>
 ${(c.places.length ? c.places : [{ name:"Dom" }]).map(p =>
   `<pre>type: custom:geo-trigger-zone
zone: ${esc(JSON.stringify(p.name))}</pre>`).join("")}</div>
 </div><details><summary>GeoTrigger · ${tr("overview")}</summary><geo-trigger id="demo-summary"></geo-trigger></details></article><a target="_blank" rel="noopener" href="https://buymeacoffee.com/buuuudzik">☕ Buy me a coffee</a>`;
  customSelect($("#lang"));
  $("#apply").onclick = () =>
    save({
      ...c,
      language: $("#lang").value,
      requestTimeoutMinutes: $("#requestTimeout").valueAsNumber,
      gpsDays: $("#gpsDays").valueAsNumber,
      requestDays: $("#requestDays").valueAsNumber,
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
  dashboardDemo(c);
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
  if (!dialog.open && ["devices", "places"].includes(page) && !document.hidden)
    refresh().catch(() => {
      $("header").textContent = tr("disconnected");
    });
}, 5000);
