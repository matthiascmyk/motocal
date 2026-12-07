// The home page: this weekend's flyer, the month grid (dots on phones), the map, filters and the event sheet.
import { $, $$, getMeta, getEvents, savedSet, bindEventActions, initChrome } from "./ui.js";
import {
  esc, todayPacific, addDays, dow, daysBetween, monthLabel, longDate, shortDate, dayName, fmtTime, shortWhen,
  familyOf, typeLabel, typeShort, regionLabel, isPast, readFilters, filtersToParams, matches, sortEvents,
  eventDetailHTML, toISO, index,
} from "./render.js";

const MAX_LANES = 3;
const S = { meta: null, all: [], byId: new Map(), f: null, month: "", view: "month", day: null, today: todayPacific(), saved: savedSet() };
let map = null, tiles = null, pins = null, leafletReady = null;

init().catch((err) => {
  console.error(err);
  const w = $("#weeks");
  if (w) w.innerHTML = `<p class="loading">The calendar didn't load. Refresh to try again.</p>`;
});

async function init() {
  initChrome();
  const p = new URLSearchParams(location.search);
  S.f = readFilters(p);
  S.view = p.get("view") === "map" ? "map" : "month";
  S.month = /^\d{4}-\d{2}$/.test(p.get("m") || "") ? p.get("m") : S.today.slice(0, 7);
  S.day = /^\d{4}-\d{2}-\d{2}$/.test(p.get("d") || "") ? p.get("d") : null;
  const [meta, data] = await Promise.all([getMeta(), getEvents()]);
  S.meta = meta;
  S.all = data.events.slice().sort(sortEvents);
  S.byId = new Map(S.all.map((e) => [e.id, e]));
  buildFilters();
  buildLegend();
  renderWeekend();
  render();
  bindControls();
  const open = p.get("e");
  if (open && S.byId.has(open)) openEvent(open);
  document.addEventListener("savedchange", () => { S.saved = savedSet(); if (S.f.saved) render(); });
  document.addEventListener("themechange", () => { if (map) setTiles(); });
}

// ---------------------------------------------------------------- helpers
const el = (tag, cls, html) => { const n = document.createElement(tag); if (cls) n.className = cls; if (html != null) n.innerHTML = html; return n; };
const monthStart = () => `${S.month}-01`;
function monthEnd() { const [y, m] = S.month.split("-").map(Number); return toISO(y, m + 1, 0); }
const visible = () => S.all.filter((e) => matches(e, S.f, S.meta, S.saved));
const covers = (e, d) => e.start <= d && (e.end || e.start) >= d;
const short12 = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); const hh = h % 12 || 12; return `${hh}${m ? ":" + String(m).padStart(2, "0") : ""}${h < 12 ? "a" : "p"}`; };
function evClasses(e) {
  return [`fam-${familyOf(e, S.meta)}`, e.grassroots ? "gr" : "", e.status === "expected" ? "expected" : "", e.status === "cancelled" ? "cancelled" : "", isPast(e, S.today) ? "past" : ""].filter(Boolean).join(" ");
}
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
  if (S.view === "map") p.set("view", "map");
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
  $("#month-title").textContent = monthLabel(S.month);
  $("#v-month").setAttribute("aria-pressed", String(S.view === "month"));
  $("#v-map").setAttribute("aria-pressed", String(S.view === "map"));
  for (const a of $$(".nav a")) {
    const on = (a.dataset.nav === "map" && S.view === "map") || (a.dataset.nav === "calendar" && S.view === "month");
    if (on) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  $("#month-view").hidden = S.view !== "month";
  $("#map-view").hidden = S.view !== "map";
  renderFilterState();
  if (S.view === "month") renderMonth(); else renderMap();
  renderList();
  syncURL();
}

function renderMonth() {
  const first = monthStart(), last = monthEnd();
  const gridStart = addDays(first, -dow(first));
  const gridEnd = addDays(last, 6 - dow(last));
  const evs = visible().filter((e) => e.start <= gridEnd && (e.end || e.start) >= gridStart);
  const weeks = $("#weeks");
  weeks.textContent = "";
  for (let ws = gridStart; ws <= gridEnd; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const wk = el("div", "week");
    const days = [];
    for (let i = 0; i < 7; i++) {
      const d = addDays(ws, i);
      const n = evs.filter((e) => covers(e, d)).length;
      const b = el("button", ["day", d.slice(0, 7) !== S.month ? "other" : "", d < S.today ? "past" : "", d === S.today ? "today" : "", d === S.day ? "sel" : ""].filter(Boolean).join(" "));
      b.type = "button";
      b.dataset.date = d;
      b.style.gridColumn = String(i + 1);
      b.setAttribute("aria-label", `${longDate(d)}${n ? `, ${n} event${n > 1 ? "s" : ""}` : ", nothing listed"}`);
      if (d === S.today) b.setAttribute("aria-current", "date");
      b.innerHTML = `<span class="n">${Number(d.slice(8))}</span>`;
      wk.append(b);
      days.push(d);
    }
    // lay events into lanes so multi-day bars line up across the week
    const list = evs.filter((e) => e.start <= we && (e.end || e.start) >= ws).sort((a, b) =>
      daysBetween(b.start, b.end || b.start) - daysBetween(a.start, a.end || a.start) || sortEvents(a, b));
    const lanes = days.map(() => []);
    const hidden = days.map(() => 0);
    for (const e of list) {
      const s = Math.max(0, daysBetween(ws, e.start)), t = Math.min(6, daysBetween(ws, e.end || e.start));
      let lane = 0;
      for (;;) { let free = true; for (let d = s; d <= t; d++) if (lanes[d][lane]) { free = false; break; } if (free) break; lane++; }
      for (let d = s; d <= t; d++) lanes[d][lane] = e;
      if (lane >= MAX_LANES) { for (let d = s; d <= t; d++) hidden[d]++; continue; }
      const contL = e.start < ws, contR = (e.end || e.start) > we;
      const a = el("a", `bar ${evClasses(e)}${contL ? " cont-l" : ""}${contR ? " cont-r" : ""}`);
      a.href = `/e/${e.id}`;
      a.dataset.id = e.id;
      a.style.gridColumn = `${s + 1} / ${t + 2}`;
      a.style.gridRow = String(lane + 2);
      a.title = `${e.title}, ${shortWhen(e)}, ${e.city}${e.status === "expected" ? " (expected)" : ""}`;
      const tm = e.startTime && !contL && s === t ? `<span class="tm">${short12(e.startTime)}</span>` : "";
      a.innerHTML = `${tm}<span class="bt">${esc(e.title)}</span>`;
      wk.append(a);
    }
    days.forEach((d, i) => {
      if (hidden[i]) {
        const m = el("button", "more", `+${hidden[i]} more`);
        m.type = "button"; m.dataset.date = d; m.style.gridColumn = String(i + 1);
        wk.append(m);
      }
      const here = evs.filter((e) => covers(e, d));
      if (here.length) {
        const dots = el("span", "dots");
        dots.style.gridColumn = String(i + 1);
        dots.setAttribute("aria-hidden", "true");
        dots.innerHTML = here.slice(0, 6).map((e) => `<i class="dot ${evClasses(e)}"></i>`).join("") + (here.length > 6 ? `<b class="dot-more">+</b>` : "");
        wk.append(dots);
      }
    });
    weeks.append(wk);
  }
}

function rowHTML(e, showDate) {
  const when = showDate ? shortWhen(e) : e.startTime ? fmtTime(e.startTime) : (e.end && e.end !== e.start ? `${shortDate(e.start)}–${shortDate(e.end)}` : "All day");
  const status = e.status === "expected" ? " Expected." : e.status === "cancelled" ? " Cancelled." : e.status === "postponed" ? " Postponed." : "";
  return `<li><a class="row ${evClasses(e)}" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">
    <span class="rs" aria-hidden="true"></span>
    <span class="rw">${esc(when)}</span>
    <span><span class="rt">${esc(e.title)}</span><br><span class="rm">${esc(typeLabel(e, S.meta))} in ${esc(e.city)}${e.grassroots ? ` <span class="grt">Grassroots</span>` : ""}${esc(status)}</span></span>
  </a></li>`;
}

function renderList() {
  const box = $("#daylist");
  if (S.f.q) {
    const all = visible();
    const up = all.filter((e) => !isPast(e, S.today));
    const past = all.length - up.length;
    box.innerHTML = `<h2>Matches for “${esc(S.f.q)}”</h2>
      ${up.length ? `<ul class="rows">${up.slice(0, 60).map((e) => rowHTML(e, true)).join("")}</ul>` : `<p class="empty">Nothing coming up matches that.</p>`}
      ${past ? `<p class="empty">${past} past event${past > 1 ? "s" : ""} also match. <a href="/archive?q=${encodeURIComponent(S.f.q)}">See them in the archive</a>.</p>` : ""}`;
    return;
  }
  if (S.view === "map") {
    const list = visible().filter((e) => e.start <= monthEnd() && (e.end || e.start) >= monthStart());
    box.innerHTML = `<h2>${esc(monthLabel(S.month))}</h2>${list.length ? `<ul class="rows">${list.map((e) => rowHTML(e, true)).join("")}</ul>` : `<p class="empty">Nothing this month matches your filters.</p>`}`;
    return;
  }
  const d = S.day;
  const list = visible().filter((e) => covers(e, d));
  box.innerHTML = `<h2>${esc(longDate(d).replace(/, \d{4}$/, ""))}</h2>
    ${list.length ? `<ul class="rows">${list.map((e) => rowHTML(e, false)).join("")}</ul>`
      : `<p class="empty">Nothing on the calendar for this day yet. Know of something? <a href="/submit">Put it up</a>.</p>`}`;
}

// ---------------------------------------------------------------- this weekend (the flyer up top)
function renderWeekend() {
  const t = S.today, wd = dow(t);
  const fri = wd === 0 ? addDays(t, -2) : wd >= 5 ? addDays(t, 5 - wd) : addDays(t, 5 - wd);
  const sun = addDays(fri, 2);
  const live = (e) => e.grassroots && e.status !== "cancelled" && (e.end || e.start) >= t;
  let list = S.all.filter((e) => live(e) && e.start <= sun && (e.end || e.start) >= fri);
  const tabs = $("#weekend-tabs");
  if (list.length) {
    $("#weekend-h").textContent = "This weekend";
    $("#weekend-sub").textContent = `Grassroots, ${dayName(fri, true)} ${shortDate(fri)} to ${dayName(sun, true)} ${shortDate(sun)}`;
  } else {
    list = S.all.filter((e) => live(e) && e.start > sun).slice(0, 5);
    $("#weekend-h").textContent = "Coming up";
    $("#weekend-sub").textContent = "No grassroots events on the books this weekend yet. Next ones out:";
  }
  if (!list.length) {
    tabs.outerHTML = `<p class="flyer-empty">Nothing grassroots on the books yet. Know of a run, a swap or a parking-lot show? <a href="/submit">Put it up</a>.</p>`;
    return;
  }
  tabs.innerHTML = list.map((e) => {
    const when = `${dayName(e.start, true)}${e.start > sun || e.start < fri ? " " + shortDate(e.start) : ""}${e.startTime ? ", " + fmtTime(e.startTime) : ""}`;
    return `<a class="tab${e.status === "expected" ? " expected" : ""}" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">
      <span class="t-when">${esc(when)}</span>
      <span class="t-title">${esc(e.title)}</span>
      <span class="t-where">${esc(typeShort(e, S.meta))}, ${esc(e.city)}</span>
      ${e.status === "expected" ? `<span class="t-flag">Expected. Date not announced yet</span>` : ""}
    </a>`;
  }).join("");
}

// ---------------------------------------------------------------- filters
function buildFilters() {
  const { meta } = S;
  const typeGroups = meta.families.map((f) => `<h3>${esc(f.label)}</h3>` + meta.types.filter((t) => t.family === f.id)
    .map((t) => `<label><input type="checkbox" name="type" value="${t.id}"> ${esc(t.label)}</label>`).join("")).join("");
  const regions = meta.regions.map((r) => `<label><input type="checkbox" name="region" value="${r.id}"> ${esc(r.label)}</label>`).join("");
  const tags = meta.tags.filter((t) => t.id !== "free").map((t) => `<label><input type="checkbox" name="tags" value="${t.id}"> ${esc(t.label)}</label>`).join("");
  const pick = (id, label, body) => `<details class="pick" id="pick-${id}"><summary>${label}</summary><div class="pick-panel" data-key="${id}">${body}
    <div class="panel-foot"><button type="button" class="linkish" data-clear="${id}">Clear</button><button type="button" class="linkish" data-close>Done</button></div></div></details>`;
  const areas = (meta.areas || []).map((a) => `<label title="${esc(a.about || "")}"><input type="checkbox" name="area" value="${a.id}"><span>${esc(a.label)}</span></label>`).join("");
  $("#filters").innerHTML = `
    ${areas ? `<div class="areas" role="group" aria-label="Quick areas">${areas}</div>` : ""}
    ${pick("type", "Type", typeGroups)}
    ${pick("region", "Region", regions)}
    ${pick("tags", "Tags", tags)}
    <button type="button" class="chip" id="f-free" aria-pressed="false">Free</button>
    <button type="button" class="chip gr-chip" id="f-gr" aria-pressed="false">Grassroots</button>
    <button type="button" class="chip" id="f-saved" aria-pressed="false">Saved</button>
    <label class="search"><span class="visually-hidden">Search events</span><input type="search" id="f-q" placeholder="Search runs, towns, shops" autocomplete="off" enterkeyhint="search"></label>
    <p class="filter-note" id="filter-note"></p>`;
}

function renderFilterState() {
  const f = S.f;
  for (const key of ["type", "region", "tags"]) {
    const vals = key === "type" ? f.types : key === "region" ? f.regions : f.tags;
    for (const c of $$(`#pick-${key} input`)) c.checked = vals.includes(c.value);
    const d = $(`#pick-${key}`);
    d.classList.toggle("on", vals.length > 0);
    $("summary", d).textContent = vals.length ? `${key === "type" ? "Type" : key === "region" ? "Region" : "Tags"} (${vals.length})` : key === "type" ? "Type" : key === "region" ? "Region" : "Tags";
  }
  for (const c of $$('#filters .areas input')) c.checked = f.areas.includes(c.value);
  $("#f-free").setAttribute("aria-pressed", String(f.free));
  $("#f-gr").setAttribute("aria-pressed", String(f.gr));
  $("#f-saved").setAttribute("aria-pressed", String(f.saved));
  const q = $("#f-q");
  if (document.activeElement !== q) q.value = f.q;
  const active = f.types.length || f.regions.length || f.areas.length || f.tags.length || f.free || f.gr || f.saved || f.q;
  const n = visible().filter((e) => e.start <= monthEnd() && (e.end || e.start) >= monthStart()).length;
  const feed = new URLSearchParams();
  filtersToParams({ ...f, saved: false }, feed);
  const feedUrl = `webcal://${location.host}/feed.ics${feed.toString() ? `?${feed}` : ""}`;
  $("#filter-note").innerHTML = active
    ? `${n} event${n === 1 ? "" : "s"} in ${esc(monthLabel(S.month))} match. <button type="button" class="linkish" id="clear-all">Clear filters</button>. <a href="${esc(feedUrl)}">Subscribe to this view</a> in your calendar app.`
    : `<a href="${esc(feedUrl)}">Subscribe</a> to the whole calendar in Google, Apple or Outlook. Filter it first to subscribe to just your region or the swaps.`;
  if (f.saved && !S.saved.size) $("#filter-note").insertAdjacentHTML("beforeend", " You haven't saved anything yet. Open an event and tap Save.");
}

function bindControls() {
  $("#prev").addEventListener("click", () => { shiftMonth(-1); S.day = null; render(); });
  $("#next").addEventListener("click", () => { shiftMonth(1); S.day = null; render(); });
  $("#today").addEventListener("click", () => { S.month = S.today.slice(0, 7); S.day = S.today; render(); });
  $("#v-month").addEventListener("click", () => { S.view = "month"; render(); });
  $("#v-map").addEventListener("click", () => { S.view = "map"; render(); });
  const nav = $('.nav a[data-nav="map"]');
  if (nav) nav.addEventListener("click", (e) => { e.preventDefault(); S.view = "map"; render(); $("#map-view").scrollIntoView({ block: "start", behavior: "smooth" }); });
  const navCal = $('.nav a[data-nav="calendar"]');
  if (navCal) navCal.addEventListener("click", (e) => { e.preventDefault(); S.view = "month"; render(); });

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
    if (c.type !== "checkbox") return;
    const key = c.name === "type" ? "types" : c.name === "region" ? "regions" : c.name === "area" ? "areas" : "tags";
    const set = new Set(S.f[key]);
    if (c.checked) set.add(c.value); else set.delete(c.value);
    S.f[key] = [...set];
    render();
  });
  filters.addEventListener("click", (e) => {
    const t = e.target;
    if (t.id === "f-free") { S.f.free = !S.f.free; render(); }
    if (t.id === "f-gr") { S.f.gr = !S.f.gr; render(); }
    if (t.id === "f-saved") { S.f.saved = !S.f.saved; render(); }
    if (t.id === "clear-all") { S.f = readFilters(new URLSearchParams()); render(); }
    if (t.dataset.clear) { const k = t.dataset.clear === "type" ? "types" : t.dataset.clear === "region" ? "regions" : "tags"; S.f[k] = []; render(); }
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
  const list = visible().filter((e) => e.start <= monthEnd() && (e.end || e.start) >= monthStart());
  const groups = new Map();
  let noPin = 0;
  for (const e of list) {
    if (typeof e.lat !== "number" || typeof e.lng !== "number") { noPin++; continue; }
    const k = `${e.lat.toFixed(3)},${e.lng.toFixed(3)}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k).push(e);
  }
  const bounds = [];
  for (const [k, evs] of groups) {
    const [lat, lng] = k.split(",").map(Number);
    const lead = evs.find((e) => e.grassroots) || evs[0];
    const icon = L.divIcon({ className: "", html: `<div class="pin ${evClasses(lead).replace(/\bpast\b/, "")}">${evs.length > 1 ? evs.length : ""}</div>`, iconSize: [22, 22], iconAnchor: [11, 11], popupAnchor: [0, -10] });
    const m = L.marker([lat, lng], { icon, title: evs.map((e) => e.title).join(", "), keyboard: true });
    m.bindPopup(`<ul>${evs.map((e) => `<li><a class="pop" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">${esc(e.title)}</a><span class="pm">${esc(shortWhen(e))}, ${esc(e.city)}${e.status === "expected" ? ", expected" : ""}</span></li>`).join("")}</ul>`);
    pins.addLayer(m);
    bounds.push([lat, lng]);
  }
  if (bounds.length) map.fitBounds(bounds, { padding: [40, 40], maxZoom: 9 });
  $("#map-note").textContent = `${list.length} event${list.length === 1 ? "" : "s"} in ${monthLabel(S.month)}.${noPin ? ` ${noPin} without a mapped location.` : ""} Pins sit on the town, not the exact spot.`;
}
