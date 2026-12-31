// The home page (list first since Dec 31, 2026): what's on this weekend / next 7 / next 30 days, the month grid (dots on
// phones), the map, the Where / Near me / Filters / search controls and the event sheet.
import { $, $$, getMeta, getEvents, savedSet, bindEventActions, initChrome, goingCounts } from "./ui.js";
import {
  esc, todayPacific, monthLabel, shortWhen, isPast, readFilters, filtersToParams, matches, sortEvents,
  eventDetailHTML, eventPins, mapsUrl, toISO, evClasses as classesFor, rowHTML as row, monthBounds, monthGridHTML, dayListHTML,
  listHTML, countsLine, rangeLabel, inRange,
} from "./render.js";

const LOC_KEY = "motocal.loc", WHERE_KEY = "motocal.where";
const S = { meta: null, all: [], byId: new Map(), f: null, month: "", view: "list", range: "7", day: null, today: todayPacific(), saved: savedSet(), loc: null, going: {} };
let map = null, tiles = null, pins = null, leafletReady = null;

init().catch((err) => {
  console.error(err);
  const w = $("#list-view");
  if (w) w.innerHTML = `<p class="loading">The calendar didn't load. Refresh to try again.</p>`;
});

async function init() {
  initChrome();
  const p = new URLSearchParams(location.search);
  S.f = readFilters(p);
  S.view = p.get("view") === "map" ? "map" : p.get("view") === "month" ? "month" : "list";
  S.range = ["weekend", "7", "30"].includes(p.get("when")) ? p.get("when") : "7";
  // Where you picked last time, unless the link says otherwise.
  if (!p.has("area") && !p.has("region")) {
    try { const w = localStorage.getItem(WHERE_KEY) || ""; if (w.startsWith("a:")) S.f.areas = [w.slice(2)]; else if (w.startsWith("r:")) S.f.regions = [w.slice(2)]; } catch {}
  }
  try { const l = JSON.parse(localStorage.getItem(LOC_KEY) || "null"); if (l && typeof l.lat === "number") S.loc = l; } catch {}
  S.month = /^\d{4}-\d{2}$/.test(p.get("m") || "") ? p.get("m") : S.today.slice(0, 7);
  S.day = /^\d{4}-\d{2}-\d{2}$/.test(p.get("d") || "") ? p.get("d") : null;
  const [meta, data] = await Promise.all([getMeta(), getEvents()]);
  S.meta = meta;
  S.all = data.events.slice().sort(sortEvents);
  S.byId = new Map(S.all.map((e) => [e.id, e]));
  buildFilters();
  buildLegend();
  render();
  bindControls();
  goingCounts().then((g) => { S.going = g; if (S.view === "list") renderList(); }).catch(() => {});
  const open = p.get("e");
  if (open && S.byId.has(open)) openEvent(open);
  document.addEventListener("savedchange", () => { S.saved = savedSet(); if (S.f.saved) render(); });
  document.addEventListener("themechange", () => { if (map) setTiles(); });
}

// ---------------------------------------------------------------- helpers
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const monthStart = () => monthBounds(S.month).first;
const monthEnd = () => monthBounds(S.month).last;
const visible = () => S.all.filter((e) => matches(e, S.f, S.meta, S.saved));
const evClasses = (e) => classesFor(e, S.meta, S.today);
function shiftMonth(n) {
  const [y, m] = S.month.split("-").map(Number);
  S.month = toISO(y, m + n, 1).slice(0, 7);
}
function defaultDay() {
  if (S.today.slice(0, 7) === S.month) return S.today;
  const first = visible().find((e) => (e.end || e.start) >= monthStart() && e.start <= monthEnd());
  return first ? (first.start < monthStart() ? monthStart() : first.start) : monthStart();
}
function siteUrl() { return /motocal\.co$/.test(location.hostname) ? "https://motocal.co" : location.origin; }

function syncURL() {
  const p = new URLSearchParams();
  if (S.month !== S.today.slice(0, 7)) p.set("m", S.month);
  if (S.view !== "list") p.set("view", S.view);
  if (S.view !== "month" && S.range !== "7") p.set("when", S.range);
  filtersToParams(S.f, p);
  if (S.day && S.day.slice(0, 7) === S.month && S.day !== defaultDay()) p.set("d", S.day);
  const open = new URLSearchParams(location.search).get("e");
  if (open) p.set("e", open);
  const qs = p.toString();
  history.replaceState(null, "", qs ? `?${qs}` : location.pathname);
}

// ---------------------------------------------------------------- render
function render() {
  if (!S.day || S.day.slice(0, 7) !== S.month) S.day = defaultDay();
  $("#wo-title").textContent = S.view === "month" ? "Calendar" : rangeLabel(S.range);
  $("#wo-counts").textContent = countsLine(visible(), S.today);
  for (const a of $$(".wo-tabs a")) {
    const on = S.view === "month" ? a.dataset.when === "month" : a.dataset.when === S.range;
    if (on) a.setAttribute("aria-current", "true"); else a.removeAttribute("aria-current");
  }
  for (const a of $$(".nav a")) {
    const on = (a.dataset.nav === "map" && S.view === "map") || (a.dataset.nav === "calendar" && S.view !== "map");
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  $("#month-title").textContent = monthLabel(S.month);
  $("#list-view").hidden = S.view !== "list";
  $("#month-view").hidden = S.view !== "month";
  $("#map-view").hidden = S.view !== "map";
  renderFilterState();
  if (S.view === "month") { renderMonth(); renderDay(); }
  else if (S.view === "map") renderMap();
  else renderList();
  syncURL();
}

function renderMonth() {
  $("#weeks").innerHTML = monthGridHTML(visible(), S.month, S.meta, { today: S.today, day: S.day });
}

const rowHTML = (e) => row(e, S.meta, { today: S.today });

// The main list (or search results); the month view's day list is renderDay.
function renderList() {
  const box = $("#list-view");
  if (S.f.q) {
    const all = visible();
    const up = all.filter((e) => !isPast(e, S.today));
    const past = all.length - up.length;
    box.innerHTML = `<h2 class="list-h">Matches for “${esc(S.f.q)}”</h2>
      ${up.length ? `<ul class="rows">${up.slice(0, 60).map((e) => rowHTML(e)).join("")}</ul>` : `<p class="empty">Nothing coming up matches that.</p>`}
      ${past ? `<p class="empty">${past} past event${past > 1 ? "s" : ""} also match. <a href="/archive?q=${encodeURIComponent(S.f.q)}">See them in the archive</a>.</p>` : ""}`;
    return;
  }
  box.innerHTML = listHTML(visible(), S.meta, { range: S.range, today: S.today, loc: S.loc, going: S.going });
}
function renderDay() { $("#daylist").innerHTML = dayListHTML(visible(), S.day, S.meta, S.today); }

// ---------------------------------------------------------------- filters
function whereOptions() {
  const { meta } = S;
  const areas = (meta.areas || []).map((a) => `<option value="a:${a.id}">${esc(a.label)}</option>`).join("");
  const regions = meta.regions.map((r) => `<option value="r:${r.id}">${esc(r.label)}</option>`).join("");
  return `<option value="">Everywhere</option><optgroup label="Areas">${areas}</optgroup><optgroup label="Regions">${regions}</optgroup>`;
}
function whereValue() {
  const f = S.f;
  if (f.areas.length === 1 && !f.regions.length) return `a:${f.areas[0]}`;
  if (f.regions.length === 1 && !f.areas.length) return `r:${f.regions[0]}`;
  return "";
}
function buildFilters() {
  const { meta } = S;
  const typeGroups = meta.families.map((f) => `<h4>${esc(f.label)}</h4>` + meta.types.filter((t) => t.family === f.id)
    .map((t) => `<label><input type="checkbox" name="type" value="${t.id}"> ${esc(t.label)}</label>`).join("")).join("");
  const tags = meta.tags.filter((t) => t.id !== "free").map((t) => `<label><input type="checkbox" name="tags" value="${t.id}"> ${esc(t.label)}</label>`).join("");
  $("#filters").innerHTML = `
    <label class="where"><span class="visually-hidden">Where</span><select id="f-where">${whereOptions()}</select></label>
    <button type="button" class="chip" id="f-near" aria-pressed="false">Near me</button>
    <details class="pick" id="pick-more"><summary>Filters</summary><div class="pick-panel wide">
      <div class="pick-toggles">
        <label><input type="checkbox" id="f-free"> Free</label>
        <label><input type="checkbox" id="f-gr"> Grassroots</label>
        <label><input type="checkbox" id="f-saved"> Saved</label>
      </div>
      <div class="pick-cols"><div><h3 class="pick-h">Type</h3>${typeGroups}</div><div><h3 class="pick-h">Tags</h3>${tags}</div></div>
      <div class="panel-foot"><button type="button" class="linkish" data-clear="more">Clear</button><button type="button" class="linkish" data-close>Done</button></div>
    </div></details>
    <label class="search"><span class="visually-hidden">Search events</span><input type="search" id="f-q" placeholder="Search rides, towns, shops" autocomplete="off" enterkeyhint="search"></label>
    <p class="filter-note" id="filter-note"></p>`;
}

function renderFilterState() {
  const f = S.f;
  for (const c of $$('#pick-more input[name="type"]')) c.checked = f.types.includes(c.value);
  for (const c of $$('#pick-more input[name="tags"]')) c.checked = f.tags.includes(c.value);
  $("#f-free").checked = f.free; $("#f-gr").checked = f.gr; $("#f-saved").checked = f.saved;
  const n = f.types.length + f.tags.length + (f.free ? 1 : 0) + (f.gr ? 1 : 0) + (f.saved ? 1 : 0);
  const d = $("#pick-more");
  d.classList.toggle("on", n > 0);
  $("summary", d).textContent = n ? `Filters (${n})` : "Filters";
  const w = $("#f-where"); const wv = whereValue();
  w.value = [...w.options].some((o) => o.value === wv) ? wv : "";
  w.classList.toggle("on", !!wv);
  $("#f-near").setAttribute("aria-pressed", String(!!S.loc));
  const q = $("#f-q");
  if (document.activeElement !== q) q.value = f.q;
  const active = n || wv || f.q || f.regions.length > 1 || f.areas.length > 1;
  const feed = new URLSearchParams();
  filtersToParams({ ...f, saved: false }, feed);
  const feedUrl = `webcal://${location.host}/feed.ics${feed.toString() ? `?${feed}` : ""}`;
  $("#filter-note").innerHTML = active
    ? `<button type="button" class="linkish" id="clear-all">Clear filters</button> · <a href="${esc(feedUrl)}">Add this view to your calendar</a>`
    : `<a href="${esc(feedUrl)}">Add the whole calendar</a> to Google, Apple or Outlook.`;
  if (f.saved && !S.saved.size) $("#filter-note").insertAdjacentHTML("beforeend", " You haven't saved anything yet. Open an event and tap Save.");
}

function bindControls() {
  $("#prev").addEventListener("click", () => { shiftMonth(-1); S.day = null; render(); });
  $("#next").addEventListener("click", () => { shiftMonth(1); S.day = null; render(); });
  $("#today").addEventListener("click", () => { S.month = S.today.slice(0, 7); S.day = S.today; render(); });
  for (const a of $$(".wo-tabs a")) a.addEventListener("click", (e) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    e.preventDefault();
    if (a.dataset.when === "month") S.view = "month";
    else { S.range = a.dataset.when; if (S.view === "month") S.view = "list"; }
    render();
  });
  const nav = $('.nav a[data-nav="map"]');
  if (nav) nav.addEventListener("click", (e) => { e.preventDefault(); S.view = "map"; render(); $("#map-view").scrollIntoView({ block: "start", behavior: "smooth" }); });
  const navCal = $('.nav a[data-nav="calendar"]');
  if (navCal) navCal.addEventListener("click", (e) => { e.preventDefault(); S.view = "list"; render(); });

  $("#weeks").addEventListener("click", (e) => {
    const b = e.target.closest("button.day, button.more");
    if (!b) return;
    S.day = b.dataset.date;
    if (S.day.slice(0, 7) !== S.month) S.month = S.day.slice(0, 7);
    render();
    if (b.classList.contains("more") || matchMedia("(max-width: 700px)").matches) $("#daylist").scrollIntoView({ block: "nearest", behavior: "smooth" });
  });

  const filters = $("#filters");
  filters.addEventListener("change", (e) => {
    const c = e.target;
    if (c.id === "f-where") {
      S.f.areas = []; S.f.regions = [];
      if (c.value.startsWith("a:")) S.f.areas = [c.value.slice(2)];
      if (c.value.startsWith("r:")) S.f.regions = [c.value.slice(2)];
      try { localStorage.setItem(WHERE_KEY, c.value); } catch {}
      render(); return;
    }
    if (c.id === "f-free") { S.f.free = c.checked; render(); return; }
    if (c.id === "f-gr") { S.f.gr = c.checked; render(); return; }
    if (c.id === "f-saved") { S.f.saved = c.checked; render(); return; }
    if (c.type !== "checkbox") return;
    const key = c.name === "type" ? "types" : "tags";
    const set = new Set(S.f[key]);
    if (c.checked) set.add(c.value); else set.delete(c.value);
    S.f[key] = [...set];
    render();
  });
  filters.addEventListener("click", (e) => {
    const t = e.target;
    if (t.id === "f-near") { nearMe(); return; }
    if (t.id === "clear-all") { S.f = readFilters(new URLSearchParams()); try { localStorage.removeItem(WHERE_KEY); } catch {} render(); }
    if (t.dataset.clear === "more") { S.f.types = []; S.f.tags = []; S.f.free = S.f.gr = S.f.saved = false; render(); }
    if (t.hasAttribute("data-close")) t.closest("details").open = false;
  });
  let qTimer;
  $("#f-q").addEventListener("input", (e) => { clearTimeout(qTimer); qTimer = setTimeout(() => { S.f.q = e.target.value.trim().slice(0, 80); render(); }, 180); });
  document.addEventListener("click", (e) => { for (const d of $$("#filters details[open]")) if (!d.contains(e.target)) d.open = false; });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") for (const d of $$("#filters details[open]")) { d.open = false; $("summary", d).focus(); } });

  // any event link opens the sheet (new-tab clicks still go to the event page)
  document.addEventListener("click", (e) => {
    const a = e.target.closest("a[data-id]");
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    if (!S.byId.has(a.dataset.id)) return;
    e.preventDefault();
    openEvent(a.dataset.id);
  });
  const dlg = $("#event-dialog");
  $("#dlg-close").addEventListener("click", () => dlg.close());
  dlg.addEventListener("click", (e) => { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener("close", () => {
    const p = new URLSearchParams(location.search); p.delete("e");
    history.replaceState(null, "", p.toString() ? `?${p}` : location.pathname);
  });
}

function openEvent(id) {
  const ev = S.byId.get(id);
  if (!ev) return;
  const dlg = $("#event-dialog");
  const box = el("div", "sheet-in", eventDetailHTML(ev, S.meta, { siteUrl: siteUrl(), today: S.today }));
  $(".sheet-in", dlg).replaceWith(box);
  bindEventActions(box);
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
  const p = new URLSearchParams(location.search); p.set("e", id);
  history.replaceState(null, "", `?${p}`);
}

function buildLegend() {
  $("#legend").innerHTML = S.meta.families.map((f) => `<li class="fam-${f.id}"><span class="sw"></span>${esc(f.label)}</li>`).join("")
    + `<li><span class="sw gr"></span>Orange edge: grassroots</li><li><span class="sw ex"></span>Dashed: expected, date not announced</li>`;
}

// ---------------------------------------------------------------- near me
// Your location stays in this browser (rounded to about a kilometer) and only sets the miles on each listing.
function nearMe() {
  if (S.loc) { S.loc = null; try { localStorage.removeItem(LOC_KEY); } catch {} render(); return; }
  if (!navigator.geolocation) { alert("This browser can't share your location."); return; }
  const b = $("#f-near"); b.textContent = "Finding you…";
  navigator.geolocation.getCurrentPosition((pos) => {
    S.loc = { lat: Math.round(pos.coords.latitude * 100) / 100, lng: Math.round(pos.coords.longitude * 100) / 100 };
    try { localStorage.setItem(LOC_KEY, JSON.stringify(S.loc)); } catch {}
    b.textContent = "Near me"; render();
  }, () => { b.textContent = "Near me"; alert("Couldn't get your location. Pick your area from the list instead."); }, { maximumAge: 6e5, timeout: 10000 });
}

// ---------------------------------------------------------------- map
function loadLeaflet() {
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((resolve, reject) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/vendor/leaflet/leaflet.css"; document.head.append(css);
    const s = document.createElement("script"); s.src = "/vendor/leaflet/leaflet.js"; s.onload = resolve; s.onerror = reject; document.head.append(s);
  });
  return leafletReady;
}
function setTiles() {
  // OpenStreetMap's own tiles (no key needed). The dark theme inverts them in CSS.
  if (tiles) return;
  tiles = window.L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(map);
}
async function renderMap() {
  await loadLeaflet();
  const L = window.L;
  if (!map) {
    map = L.map("map", { scrollWheelZoom: false }).setView([36.9, -119.6], 6);
    setTiles();
    pins = L.layerGroup().addTo(map);
  }
  setTimeout(() => map.invalidateSize(), 0);
  pins.clearLayers();
  const list = visible().filter((e) => inRange(e, S.range, S.today));
  const groups = new Map();
  let noPin = 0, rough = 0;
  for (const e of list) {
    const at = eventPins(e);
    if (!at.length) noPin++;
    else if (!at[0].exact) rough++;
    for (const p of at) {
      const k = p.exact ? `${p.lat.toFixed(4)},${p.lng.toFixed(4)}` : `~${p.lat.toFixed(2)},${p.lng.toFixed(2)}`; // the same place shares a pin
      if (!groups.has(k)) groups.set(k, { ...p, evs: [] });
      groups.get(k).evs.push(e);
    }
  }
  const bounds = [];
  for (const { lat, lng, exact, place, address, evs } of groups.values()) {
    const lead = evs.find((e) => e.grassroots) || evs[0];
    const icon = L.divIcon({ className: "", html: `<div class="pin${exact ? "" : " rough"} ${evClasses(lead).replace(/\bpast\b/, "")}">${evs.length > 1 ? evs.length : ""}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -10] });
    const m = L.marker([lat, lng], { icon, title: evs.map((e) => e.title).join(", "), keyboard: true, zIndexOffset: exact ? 500 : 0 });
    const name = (place || "").replace(/\s*\([^)]*\)/g, "");
    const line = [address && address.startsWith(name) ? "" : name, address].filter(Boolean).join(", ");
    const spot = exact
      ? `<p class="spot">${esc(line)}${line ? " · " : ""}<a href="${esc(mapsUrl({ venue: place, address, geo: "exact", lat, lng }))}" rel="noopener" target="_blank">Directions</a></p>`
      : `<p class="spot">Exact spot not posted. This pin is on the town.</p>`;
    m.bindPopup(`<ul>${evs.map((e) => `<li><a class="pop" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">${esc(e.title)}</a><span class="pm">${esc(shortWhen(e))}, ${esc(e.city)}${e.status === "expected" ? ", expected" : ""}</span></li>`).join("")}</ul>${spot}`);
    pins.addLayer(m);
    bounds.push([lat, lng]);
  }
  if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 9 });
  $("#map-note").textContent = `${list.length} event${list.length === 1 ? "" : "s"}, ${rangeLabel(S.range).toLowerCase()}.${noPin ? ` ${noPin} without a mapped location.` : ""} Solid pins are the exact spot.${rough ? ` See-through ones are on the town, because the spot isn't posted (${rough}).` : ""}`;
}
