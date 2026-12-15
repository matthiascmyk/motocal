// The Board, in the browser. One page; the URL picks the view:
//   /board                    the Feed (?sort=active|hot|new &tag= &page=)
//   /board?view=classifieds   Classifieds (filters live in the URL too)
//   /board?t=<id>             a thread or listing, with its replies
//   /board?view=new | sell    write a post | post a listing
//   /board?view=join | signin sign up | sign in (password, emailed link or texted code)
//   /board?view=me            your profile, password and sign-in phone number
//   /board?view=inbox         your private messages about listings (&l=<listing>&b=<buyer> opens one)
//   /board?link=<token>       a one-time sign-in link from another device (or an email; &next=password to reset)
// Talks to /api/board/* (src/board.js). Matthias, signed in to admin in this tab, gets mod buttons.
import { $, $$, initChrome, toast, getEvents, theme } from "./ui.js";
import { esc, shortWhen, todayPacific } from "./render.js";

initChrome();
const params = new URLSearchParams(location.search);
const main = $("#bd-main"), side = $("#bd-side"), headBtns = $("#bd-head-btns");
let ME = null, PHOTOS = false, EMAIL = false, SMS = false, TAGS = [], UNREAD = 0;
const adminPass = () => { try { return sessionStorage.getItem("motocal.admin") || ""; } catch { return ""; } };
const KIND = { sell: "For sale", want: "Wanted", trade: "Trade", free: "Free" };
const CATS = { parts: "Parts", bikes: "Bikes", gear: "Gear", tools: "Tools", other: "Other" };
const LETTERS = "ABCDEFGHIJ";
const SORT_HELP = {
  active: "Threads with the newest replies on top. Any reply bumps a thread back up.",
  hot: "Upvotes, fading with age, so new threads get a shot.",
  new: "Newest threads first.",
};
const UP = `<svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

async function api(path, body) {
  const r = await fetch(`/api/board/${path}`, body === undefined ? {} : { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: `Something broke (${r.status}). Try again.` }));
  if (!j.ok) { const e = new Error(j.error || "That didn't work."); e.status = r.status; throw e; }
  return j;
}
async function adminApi(body) {
  const r = await fetch("/api/admin/board", { method: "POST", headers: { authorization: `Bearer ${adminPass()}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!j.ok) throw new Error(j.error || "That didn't work.");
  return j;
}

// ---------------------------------------------------------------- little formatters
function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 172800) return "yesterday";
  if (s < 7 * 86400) return `${Math.floor(s / 86400)} days ago`;
  const d = new Date(iso);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", ...(d.getFullYear() !== new Date().getFullYear() ? { year: "numeric" } : {}) });
}
const kfmt = (n) => (n >= 1000 ? `${(n / 1000).toFixed(n >= 10000 ? 0 : 1)}k` : String(n));
const money = (n) => `$${Number(n).toLocaleString("en-US")}`;
const plural = (n, w) => `${n} ${n === 1 ? w : w.endsWith("y") ? `${w.slice(0, -1)}ies` : `${w}s`}`;
const month = (ym) => { const [y, m] = ym.split("-").map(Number); return new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" }); };
const initials = (h) => (h.replace(/[^A-Za-z0-9]/g, "").slice(0, 2) || "?").toUpperCase();
const bike = (b) => (b ? `<span class="bd-bike">${esc(b)}</span>` : "");
const tagChip = (t) => `<a class="bd-tag" href="/board?tag=${esc(t)}">#${esc(t)}</a>`;
function priceText(l) {
  if (l.listingType === "sell") return money(l.price ?? 0);
  if (l.listingType === "free") return "Free";
  if (l.listingType === "want") return l.price != null ? `Wanted, up to ${money(l.price)}` : "Wanted";
  return l.price != null ? `Trade or ${money(l.price)}` : "Trade";
}

function linkify(raw) {
  let out = "", last = 0;
  for (const m of raw.matchAll(/(?:https?:\/\/|www\.)[^\s<>"]+/gi)) {
    const u = m[0].replace(/[).,!?:;'"]+$/, "");
    out += esc(raw.slice(last, m.index));
    out += `<a href="${esc(u.startsWith("http") ? u : `https://${u}`)}" rel="nofollow ugc noopener" target="_blank">${esc(u)}</a>`;
    last = m.index + u.length;
  }
  return out + esc(raw.slice(last));
}
const bodyHTML = (t) => (t ? t.split(/\n{2,}/).map((p) => `<p>${linkify(p).replace(/\n/g, "<br>")}</p>`).join("") : "");

// ---------------------------------------------------------------- routes
function gmapsUrl(stops) {
  const p = new URLSearchParams({ api: "1", origin: stops[0], destination: stops[stops.length - 1], travelmode: "driving" });
  if (stops.length > 2) p.set("waypoints", stops.slice(1, -1).join("|"));
  return `https://www.google.com/maps/dir/?${p}`;
}
const wazeUrl = (stop) => `https://waze.com/ul?${new URLSearchParams({ q: stop, navigate: "yes" })}`;
// The route as a GPS-style sketch: the road line, lettered stops and gas stations. No map tiles, no labels.
const PUMP = `<path d="M-4.5 -5.5h6v11h-6z" /><path d="M-3 -4h3v3h-3z" fill="var(--bg)" /><path d="M1.5 -3.5l2.5 2v5.5a1 1 0 0 0 2 0v-6l-2 -2" fill="none" stroke="currentColor" stroke-width="1.2" />`;
function routeMap(stops, g, postId) {
  if (postId) GEO.set(postId, { stops, g });
  // drawn at about the size it shows, so pins and pumps stay readable on a phone
  const W = Math.round(Math.min(640, Math.max(300, (main.clientWidth || 640) - 80))), H = Math.max(220, Math.round(W * 0.5)), pad = 30;
  const gasList = g.gas || [];
  const all = g.line.concat(g.stops.filter(Boolean), gasList.map((x) => [x[0], x[1]]));
  const lat0 = all.reduce((n, p) => n + p[0], 0) / all.length;
  const kx = Math.cos((lat0 * Math.PI) / 180);
  const xy = (p) => [p[1] * kx, -p[0]];
  const P = all.map(xy);
  const minX = Math.min(...P.map((p) => p[0])), maxX = Math.max(...P.map((p) => p[0]));
  const minY = Math.min(...P.map((p) => p[1])), maxY = Math.max(...P.map((p) => p[1]));
  const sc = Math.min((W - 2 * pad) / Math.max(maxX - minX, 1e-6), (H - 2 * pad) / Math.max(maxY - minY, 1e-6));
  const ox = (W - (maxX - minX) * sc) / 2, oy = (H - (maxY - minY) * sc) / 2;
  const at = (p) => { const [x, y] = xy(p); return [Math.round((ox + (x - minX) * sc) * 10) / 10, Math.round((oy + (y - minY) * sc) * 10) / 10]; };
  const path = g.line.map((p, i) => `${i ? "L" : "M"}${at(p).join(" ")}`).join("");
  const gas = gasList.map((x) => { const [a, b] = at(x); return `<g class="bd-gas" transform="translate(${a} ${b})"><title>${esc(x[2])}</title><circle r="8.5" />${PUMP}</g>`; }).join("");
  const pins = g.stops.map((p, i) => { if (!p) return ""; const [a, b] = at(p); return `<g class="bd-pin" transform="translate(${a} ${b})"><title>${esc(stops[i] || "")}</title><circle r="11" /><text y="4.2">${LETTERS[i]}</text></g>`; }).join("");
  const facts = [g.mi != null ? `${g.mi} mi` : "", g.min ? `about ${g.min >= 60 ? `${Math.floor(g.min / 60)} h ${g.min % 60 ? `${g.min % 60} min` : ""}` : `${g.min} min`} riding` : "", g.gas == null ? "finding gas stations..." : gasList.length ? plural(gasList.length, "gas stop") : "no gas stations found near the route"].filter(Boolean).join(" · ");
  return `<figure class="bd-routemap">
    <div class="bd-rmap"${postId ? ` data-map="${esc(postId)}"` : ""} role="img" aria-label="Route map: ${esc(stops.join(", then "))}${gasList.length ? `, with ${plural(gasList.length, "gas station")} along the way` : ""}">
    <svg viewBox="0 0 ${W} ${H}" aria-hidden="true">
      <path class="bd-rm-glow" d="${path}" /><path class="bd-rm-line${g.road ? "" : " straight"}" d="${path}" />${gas}${pins}
    </svg></div>
    <figcaption class="bd-small">${facts}${g.road ? "" : " · straight lines between stops; Google Maps has the roads"}</figcaption>
  </figure>`;
}
// The real map under the route: Esri's label-free gray canvas (streets, land and water, nothing else),
// dark or light to match the site; no key needed. (CARTO's no-labels tiles started asking for an API
// key on Dec 8.) If Esri's tiles fail, it falls back to OpenStreetMap's own tiles, like the calendar.
// Leaflet is the same copy the calendar's map uses. If it can't load, the SVG sketch above stays.
const GEO = new Map(); // post id -> { stops, g }
const MAPS = [];       // { map, tiles } for theme switches
let leafletReady = null;
function loadLeaflet() {
  leafletReady ||= new Promise((resolve, reject) => {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/vendor/leaflet/leaflet.css"; document.head.append(css);
    const sc = document.createElement("script"); sc.src = "/vendor/leaflet/leaflet.js"; sc.onload = resolve; sc.onerror = reject; document.head.append(sc);
  });
  return leafletReady;
}
const tileUrl = () => `https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_${theme() === "light" ? "Light" : "Dark"}_Gray_Base/MapServer/tile/{z}/{y}/{x}`;
const TILE_OPTS = { maxZoom: 18, maxNativeZoom: 16, attribution: 'Tiles &copy; <a href="https://www.esri.com/">Esri</a>, data &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> and others' };
const OSM_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const OSM_OPTS = { maxZoom: 18, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' };
function addTiles(m) {
  let fails = 0;
  m.tiles = window.L.tileLayer(tileUrl(), TILE_OPTS).addTo(m.map);
  m.tiles.on("tileerror", () => {
    if (++fails !== 4 || m.osm) return; // a few failures: switch to OpenStreetMap
    m.map.removeLayer(m.tiles);
    m.osm = true;
    m.map.getContainer().classList.add("osm-tiles");
    m.tiles = window.L.tileLayer(OSM_URL, OSM_OPTS).addTo(m.map);
  });
}
async function mountMaps() {
  const els = $$(".bd-rmap[data-map]:not([data-mounted])");
  if (!els.length) return;
  try { await loadLeaflet(); } catch { return; }
  const L = window.L;
  const gold = getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#d9a21f";
  for (const el of els) {
    const x = GEO.get(el.dataset.map);
    if (!x || !el.isConnected) continue;
    el.dataset.mounted = "1";
    const sketch = el.innerHTML;
    try {
      el.innerHTML = "";
      const map = L.map(el, { scrollWheelZoom: false, dragging: !L.Browser.mobile, tap: false, zoomSnap: 0.25 });
      map.attributionControl.setPrefix(false); // keep the credit to one short line (OpenStreetMap, CARTO)
      const entry = { map };
      addTiles(entry);
      MAPS.push(entry);
      const { g, stops } = x;
      L.polyline(g.line, { color: "#000", opacity: 0.35, weight: 10, interactive: false }).addTo(map);
      L.polyline(g.line, { color: gold, weight: 4.5, opacity: 1, dashArray: g.road ? null : "8 7", interactive: false }).addTo(map);
      for (const [lat, lng, name] of g.gas || []) {
        L.marker([lat, lng], { title: name, keyboard: false, icon: L.divIcon({ className: "bd-gas-pin", iconSize: [22, 22], iconAnchor: [11, 11],
          html: `<svg viewBox="-11 -11 22 22" width="22" height="22" aria-hidden="true"><circle r="9.5" />${PUMP}</svg>` }) }).addTo(map);
      }
      g.stops.forEach((p, i) => {
        if (!p) return;
        L.marker(p, { title: stops[i] || "", keyboard: false, zIndexOffset: 1000, icon: L.divIcon({ className: "bd-stop-pin", iconSize: [26, 26], iconAnchor: [13, 13], html: `<span>${LETTERS[i]}</span>` }) }).addTo(map);
      });
      map.fitBounds(L.latLngBounds(g.line.concat(g.stops.filter(Boolean))), { paddingTopLeft: [26, 26], paddingBottomRight: [26, 40], maxZoom: 15 });
    } catch (err) {
      console.error("route map", err);
      el.innerHTML = sketch; // keep the sketch
    }
  }
}
document.addEventListener("themechange", () => {
  for (const m of MAPS) if (!m.osm) { m.map.removeLayer(m.tiles); addTiles(m); }
});

function routeCard(stops, g, createdAt, postId, pending = false) {
  const lost = g && g.missing && g.missing.length ? g.missing.map((i) => `"${esc(stops[i] || "")}"`).join(" and ") : "";
  const map = g && g.line && g.line.length > 1
    ? routeMap(stops, g, postId).replace("<figure", g.gas == null && postId ? `<figure data-wait="${esc(postId)}"` : "<figure") + (lost ? `<p class="bd-small">Couldn't find ${lost} on the map, so the map skips it.</p>` : "")
    : g && g.fail ? `<p class="bd-small bd-rm-wait">No map yet: couldn't find ${lost || "enough of these stops"} on the map. An address, a town, or an event's name from the calendar works.</p>`
    : !g && (pending || (createdAt && Date.now() - Date.parse(createdAt) < 600e3)) ? `<p class="bd-small bd-rm-wait" data-wait="${esc(postId || "")}">Drawing the map...</p>` : "";
  return `<div class="bd-route"${postId ? ` data-route="${esc(postId)}"` : ""}>
    <div class="bd-route-h"><span class="bd-eyebrow">Route</span><span class="bd-small">${stops.length} stops</span></div>
    ${map}
    <ol class="bd-route-stops">${stops.map((s, i) => `<li><span class="bd-stop" aria-hidden="true">${LETTERS[i]}</span>${esc(s)}</li>`).join("")}</ol>
    <p class="bd-row"><a class="btn primary" href="${esc(gmapsUrl(stops))}" target="_blank" rel="noopener">Open in Google Maps</a>
      <a class="btn" href="${esc(wazeUrl(stops[0]))}" target="_blank" rel="noopener">Waze to the start</a>
      <button class="btn" type="button" data-copy="${esc(stops.map((s, i) => `${LETTERS[i]}. ${s}`).join("\n"))}">Copy stops</button></p>
    <p class="bd-small">Google Maps gets the whole route${stops.length > 5 ? " (from a phone's browser it may only take the first 5 stops; the app or a computer takes them all)" : ""}. Waze only takes one destination, so it gets you to the start.</p>
  </div>`;
}

// ---------------------------------------------------------------- shared pieces
function setTab(which) {
  for (const a of $$(".bd-tabs a")) {
    if (a.dataset.tab === which) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
  // the site nav has Board and Classifieds side by side: light up the one you're in
  const nav = which === "classifieds" ? "classifieds" : "board";
  for (const a of $$('.nav a[data-nav="board"], .nav a[data-nav="classifieds"]')) {
    if (a.dataset.nav === nav) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  }
}
function headButton(view, label) {
  headBtns.innerHTML = `<a class="btn primary bd-big" href="${ME ? `/board?view=${view}` : "/board?view=join"}"><span aria-hidden="true">+</span> ${esc(label)}</a>`;
}
function pager(page, pages, href) {
  if (pages <= 1) return "";
  const nums = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return `<nav class="bd-pager" aria-label="Pages"><span class="bd-small">Page ${page} of ${pages}</span><span class="bd-row">
    ${nums.map((n) => `<a class="btn${n === page ? " primary" : ""}" href="${href(n)}"${n === page ? ' aria-current="page"' : ""}>${n}</a>`).join("")}
    ${page < pages ? `<a class="btn" href="${href(page + 1)}">Next</a>` : ""}</span></nav>`;
}
function renderSide() {
  side.innerHTML = `${ME ? `<section class="bd-card">
      <div class="bd-me"><span class="bd-av" aria-hidden="true">${esc(initials(ME.handle))}</span>
        <div><strong>${esc(ME.handle)}</strong><br>${bike(ME.bike)}</div></div>
      <dl class="bd-stats"><div><dt>Posts</dt><dd>${kfmt(ME.posts || 0)}</dd></div><div><dt>Upvotes</dt><dd>${kfmt(ME.upvotes || 0)}</dd></div><div><dt>Joined</dt><dd>${month(ME.joined)}</dd></div></dl>
      ${ME.banned ? `<p class="form-msg err">You're off the board for now.</p>` : ""}
      ${ME.hasPassword ? "" : `<p class="bd-nudge">You don't have a password yet. <a href="/board?view=me#password">Set one</a> so you can sign in on any device.</p>`}
      <p class="bd-row"><a class="btn" href="/board?view=inbox">Messages${badge(UNREAD)}</a> <a class="btn" href="/board?view=me">Your profile</a> <button class="btn" type="button" id="bd-signout">Sign out</button></p>
    </section>` : ["join", "signin"].includes(params.get("view")) ? "" : `<section class="bd-card"><h2 class="bd-h2">Join the board</h2>
      <p>A handle, an email, a password and what you ride.</p>
      <p class="bd-row"><a class="btn primary" href="/board?view=join">Sign up</a> <a class="btn" href="/board?view=signin">Sign in</a></p></section>`}
    <section class="bd-card"><h2 class="bd-h2">House rules</h2>
      <ol class="bd-rules"><li>Don't be a cunt.</li><li>No scams.</li><li>Spam and ragebaiters get banned.</li></ol></section>`;
  const so = $("#bd-signout");
  if (so) so.addEventListener("click", async () => { await api("signout", {}).catch(() => {}); location.href = "/board"; });
  // a Messages tab next to Feed and Classifieds once you're signed in
  const tabs = $(".bd-tabs");
  let tab = $('[data-tab="inbox"]', tabs);
  if (ME && !tab) { tabs.insertAdjacentHTML("beforeend", `<a href="/board?view=inbox" data-tab="inbox"></a>`); tab = $('[data-tab="inbox"]', tabs); }
  if (tab) tab.innerHTML = `Messages${badge(UNREAD)}`;
}
const badge = (n) => (n ? ` <span class="bd-badge">${n > 99 ? "99+" : n}<span class="visually-hidden"> unread</span></span>` : "");
function fail(err) {
  main.innerHTML = `<div class="bd-empty"><p>${esc(err.message || "Something broke. Try again.")}</p><p><a class="btn" href="/board">Back to the board</a></p></div>`;
}

// ---------------------------------------------------------------- the Feed
function feedUrl(o) {
  const p = new URLSearchParams();
  if (o.sort && o.sort !== "active") p.set("sort", o.sort);
  if (o.tag) p.set("tag", o.tag);
  if (o.page && o.page > 1) p.set("page", o.page);
  return `/board${p.toString() ? `?${p}` : ""}`;
}
async function feed() {
  setTab("feed");
  headButton("new", "New post");
  const d = await api(`threads?${new URLSearchParams({ sort: params.get("sort") || "active", tag: params.get("tag") || "", page: params.get("page") || "1" })}`);
  const rows = d.threads.map((t) => `<tr class="${t.pinned ? "pinned" : ""}">
      <td class="bd-vote"><button class="bd-up" type="button" data-vote="${esc(t.opPostId)}" aria-pressed="${t.voted}" aria-label="Upvote: ${esc(t.title)}">${UP}</button><span class="bd-score" data-count="${esc(t.opPostId)}">${t.score}</span></td>
      <td class="bd-topic">
        ${t.pinned ? `<span class="bd-eyebrow">Pinned</span>` : ""}
        <a class="bd-ttl" href="/board?t=${esc(t.id)}">${esc(t.title)}</a>
        <span class="bd-meta">${t.tags.map(tagChip).join("")}${t.eventId ? `<span class="bd-cal">On the calendar</span>` : ""}${t.hasRoute ? `<span class="bd-cal">Route</span>` : ""}${t.photos ? `<span class="bd-small">${plural(t.photos, "photo")}</span>` : ""}${t.locked ? `<span class="bd-small">Locked</span>` : ""}</span>
        <span class="bd-by">by <strong>${esc(t.author.handle)}</strong> ${bike(t.author.bike)} · ${ago(t.createdAt)}</span>
      </td>
      <td class="bd-num"><span class="bd-mobile-label">Replies </span>${t.replies}</td>
      <td class="bd-num"><span class="bd-mobile-label">Views </span>${kfmt(t.views)}</td>
      <td class="bd-last"><span class="bd-mobile-label">Last post </span>${ago(t.lastAt)} <span class="bd-lastby">by ${esc(t.lastBy)}</span></td>
    </tr>`).join("");
  main.innerHTML = `
    <div class="bd-bar">
      <div class="bd-chips" role="group" aria-label="Sort">${["active", "hot", "new"].map((s) => `<a class="bd-chip" href="${feedUrl({ sort: s, tag: d.tag })}"${s === d.sort ? ' aria-current="true"' : ""}>${s[0].toUpperCase() + s.slice(1)}</a>`).join("")}</div>
      <p class="bd-small">${SORT_HELP[d.sort]}</p>
    </div>
    <div class="bd-chips bd-tagbar" role="group" aria-label="Filter by tag">${["", ...TAGS].map((t) => `<a class="bd-chip" href="${feedUrl({ sort: d.sort, tag: t })}"${t === (d.tag || "") ? ' aria-current="true"' : ""}>${t ? `#${esc(t)}` : "All"}</a>`).join("")}</div>
    ${d.threads.length ? `<table class="bd-table">
      <thead><tr><th scope="col" class="bd-vote">Votes</th><th scope="col">Topic</th><th scope="col" class="bd-num">Replies</th><th scope="col" class="bd-num">Views</th><th scope="col">Last post</th></tr></thead>
      <tbody>${rows}</tbody></table>`
    : `<div class="bd-empty"><p>${d.tag ? `Nothing tagged #${esc(d.tag)} yet.` : "Nobody's posted yet. Be the first."}</p><p><a class="btn primary" href="${ME ? "/board?view=new" : "/board?view=join"}">Start a thread</a></p></div>`}
    ${pager(d.page, d.pages, (n) => feedUrl({ sort: d.sort, tag: d.tag, page: n }))}`;
}

// ---------------------------------------------------------------- Classifieds
async function classifieds() {
  setTab("classifieds");
  headButton("sell", "Post a listing");
  const q = new URLSearchParams(location.search);
  q.delete("view");
  const near = q.get("near") || "", hasGeo = q.has("lat");
  const sel = (name, opts, cur) => `<select name="${name}" id="cf-${name}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(cur ?? "") ? " selected" : ""}>${esc(l)}</option>`).join("")}</select>`;
  main.innerHTML = `<form class="bd-filters" id="cf">
      <label class="bd-f"><span>Type</span>${sel("type", [["", "All types"], ...Object.entries(KIND)], q.get("type"))}</label>
      <label class="bd-f"><span>Category</span>${sel("cat", [["", "All categories"], ...Object.entries(CATS)], q.get("cat"))}</label>
      <div class="bd-f"><span id="cf-from">Distance from</span>
        <div class="bd-row" role="group" aria-labelledby="cf-from">
          <button class="btn${hasGeo ? " primary" : ""}" type="button" id="cf-me" aria-pressed="${hasGeo}">Near me</button>
          <input name="near" aria-label="Or a city or ZIP" placeholder="or city / ZIP" value="${esc(near)}" size="12" maxlength="80">
        </div></div>
      <label class="bd-f"><span>Within</span>${sel("within", [["", "Any distance"], ["10", "10 mi"], ["25", "25 mi"], ["50", "50 mi"], ["100", "100 mi"], ["250", "250 mi"]], q.get("within"))}</label>
      <label class="bd-f"><span>Max price</span><input name="max" inputmode="numeric" placeholder="$ any" value="${esc(q.get("max") || "")}" size="7" maxlength="8"></label>
      <label class="bd-check"><input type="checkbox" name="photos" value="1"${q.get("photos") === "1" ? " checked" : ""}> Has photos</label>
      <label class="bd-f"><span>Sort</span>${sel("sort", [["closest", "Closest first"], ["new", "Newest"], ["price", "Price, low to high"]], q.get("sort") || (hasGeo || near ? "closest" : "new"))}</label>
      <button class="btn primary" type="submit">Show</button>
    </form>
    <div id="cf-list"><p class="loading">Loading listings...</p></div>`;
  const f = $("#cf");
  const go = (extra = {}) => {
    const p = new URLSearchParams({ view: "classifieds" });
    for (const [k, v] of new FormData(f)) if (v) p.set(k, v);
    if (hasGeo && !extra.dropGeo && !p.get("near")) { p.set("lat", q.get("lat")); p.set("lng", q.get("lng")); }
    for (const [k, v] of Object.entries(extra)) if (k !== "dropGeo") p.set(k, v);
    if (p.get("near")) { p.delete("lat"); p.delete("lng"); }
    location.search = p.toString();
  };
  f.addEventListener("submit", (e) => { e.preventDefault(); go(); });
  $("#cf-me").addEventListener("click", () => {
    if (hasGeo) { f.elements.near.value = ""; return go({ dropGeo: true }); }
    if (!navigator.geolocation) return toast("This browser can't share your location. Type a city or ZIP.");
    toast("Finding you...");
    navigator.geolocation.getCurrentPosition(
      (pos) => { f.elements.near.value = ""; go({ lat: pos.coords.latitude.toFixed(2), lng: pos.coords.longitude.toFixed(2), sort: "closest" }); },
      () => toast("Couldn't get your location. Type a city or ZIP instead."),
      { maximumAge: 600000, timeout: 10000 },
    );
  });
  let d;
  try { d = await api(`listings?${q}`); } catch (err) { $("#cf-list").innerHTML = `<div class="bd-empty"><p>${esc(err.message)}</p></div>`; return; }
  const pageHref = (n) => { const p = new URLSearchParams(location.search); p.set("page", n); return `/board?${p}`; };
  $("#cf-list").innerHTML = d.listings.length ? `
    <p class="bd-small">${plural(d.total, "listing")}${d.from ? `, ${d.sort === "closest" ? "closest first, " : ""}measured from ${d.from === "you" ? "you" : esc(d.from)}` : ""}.</p>
    <div class="bd-grid">${d.listings.map((l) => `<article class="bd-listing${l.sold ? " sold" : ""}">
      <a class="bd-lphoto" href="/board?t=${esc(l.id)}" tabindex="-1" aria-hidden="true">${l.cover ? `<img src="/bp/${esc(l.cover)}" alt="" loading="lazy">` : `<span>No photo</span>`}</a>
      <div class="bd-lbody">
        <div class="bd-lprice"><strong>${l.sold ? `<s>${esc(priceText(l))}</s>` : esc(priceText(l))}</strong>${l.sold || l.listingType === "sell" ? `<span class="bd-kind">${l.sold ? "Sold" : "For sale"}</span>` : ""}</div>
        <a class="bd-ltitle" href="/board?t=${esc(l.id)}">${esc(l.title)}</a>
        <span class="bd-dist">${l.miles != null ? `${kfmt(l.miles)} mi · ` : ""}${esc(l.city || "")}</span>
        <span class="bd-small">${ago(l.createdAt)}${l.photos ? ` · ${plural(l.photos, "photo")}` : ""} · ${CATS[l.category] || ""}</span>
        <span class="bd-small">${esc(l.author.handle)} ${bike(l.author.bike)}</span>
      </div></article>`).join("")}</div>
    ${pager(d.page, d.pages, pageHref)}`
    : `<div class="bd-empty"><p>No listings match that yet.</p><p><a class="btn primary" href="${ME ? "/board?view=sell" : "/board?view=join"}">Post a listing</a></p></div>`;
}

// ---------------------------------------------------------------- a thread
async function thread(id) {
  const page = Number(params.get("page")) || 1;
  const d = await api(`thread?${new URLSearchParams({ id, page })}`);
  const t = d.thread, listing = t.kind === "listing";
  setTab(listing ? "classifieds" : "feed");
  headButton(listing ? "sell" : "new", listing ? "Post a listing" : "New post");
  document.title = `${t.title} | The Board | Moto Cal`;
  const isAdmin = !!adminPass();
  const reactions = (p) => [["up", null], ["in", "I'm in"], ["respect", "Respect"], ["ha", "Ha"]].map(([k, label]) => {
    const n = p.counts[k] || 0, on = p.reacted.includes(k);
    if (k === "up") return `<button class="bd-react${on ? " on" : ""}" type="button" data-react="up" data-post="${esc(p.id)}" aria-pressed="${on}" aria-label="Upvote">${UP}<span data-n>${n}</span></button>`;
    return `<button class="bd-react${on ? " on" : ""}" type="button" data-react="${k}" data-post="${esc(p.id)}" aria-pressed="${on}">${label}<span data-n>${n ? ` · ${n}` : ""}</span></button>`;
  }).join("");
  const posts = d.posts.map((p, i) => `<article class="bd-post${p.user.handle === "Moto Cal" ? " staff" : ""}" id="p-${esc(p.id)}">
      <div class="bd-who">
        <span class="bd-av big" aria-hidden="true">${esc(initials(p.user.handle || "?"))}</span>
        <strong>${esc(p.user.handle)}</strong>${bike(p.user.bike)}
        ${p.op ? `<span class="bd-op">${listing ? "Seller" : "Started thread"}</span>` : ""}
        <span class="bd-whostats"><span>Posts ${kfmt(p.user.posts || 0)}</span> <span>Upvotes ${kfmt(p.user.upvotes || 0)}</span> <span>Joined ${p.user.joined ? month(p.user.joined) : ""}</span></span>
      </div>
      <div class="bd-postbody">
        <div class="bd-posthead"><span>${new Date(p.createdAt).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}${p.editedAt ? ` · edited ${ago(p.editedAt)}` : ""}</span><a href="#p-${esc(p.id)}">#${(page - 1) * 50 + i + 1}</a></div>
        ${p.quote ? `<blockquote class="bd-quote"><span class="bd-eyebrow">${esc(p.quote.handle || "")} wrote</span>${bodyHTML(p.quote.body)}</blockquote>` : ""}
        <div class="bd-text">${bodyHTML(p.body)}</div>
        ${p.route ? routeCard(p.route, p.routeGeo, p.editedAt || p.createdAt, p.id, p.routePending) : ""}
        ${p.photos.length ? `<div class="bd-photos">${p.photos.map((ph) => `<a href="/bp/${esc(ph)}" target="_blank" rel="noopener"><img src="/bp/${esc(ph)}" alt="Photo from ${esc(p.user.handle)}" loading="lazy"></a>`).join("")}</div>` : ""}
        <div class="bd-reacts">${reactions(p)}
          <span class="bd-tools">${p.mine && ME && !ME.banned && !t.locked ? `<button class="bd-ghost" type="button" data-edit="${esc(p.id)}">Edit</button>` : ""}${ME && !t.locked ? `<button class="bd-ghost" type="button" data-quote="${esc(p.id)}" data-who="${esc(p.user.handle)}">Quote</button>` : ""}${ME && !p.mine ? `<button class="bd-ghost" type="button" data-flag="${esc(p.id)}">Report</button>` : ""}
          ${isAdmin ? `<button class="bd-ghost" type="button" data-adm="hide" data-post="${esc(p.id)}">Hide</button><button class="bd-ghost" type="button" data-adm="delete" data-post="${esc(p.id)}">Delete for good</button>${p.user.id ? `<button class="bd-ghost" type="button" data-adm="ban" data-user="${esc(p.user.id)}">Ban 30 days</button>` : ""}` : ""}</span>
        </div>
        ${p.user.signature ? `<div class="bd-sig">${linkify(p.user.signature)}</div>` : ""}
      </div>
    </article>`).join("");
  const crumbs = listing ? `<a href="/board?view=classifieds">Classifieds</a>` : `<a href="/board">Feed</a>${t.tags[0] ? ` / ${tagChip(t.tags[0])}` : ""}`;
  main.innerHTML = `<nav class="bd-crumb" aria-label="Breadcrumb">${crumbs}</nav>
    <header class="bd-thead">
      <h2 class="bd-ttl-big">${esc(t.title)}</h2>
      <p class="bd-meta">${t.tags.map(tagChip).join("")}${d.event ? `<a class="bd-cal" href="/e/${esc(d.event.id)}">On the calendar: ${esc(d.event.title)}, ${esc(shortWhen(d.event))}</a>` : ""}
        <span class="bd-small">${plural(t.replies, "reply")} · ${plural(t.views, "view")} · started ${ago(t.createdAt)}${t.locked ? " · locked" : ""}</span></p>
      ${listing ? `<div class="bd-lbox"><strong class="bd-lbig">${esc(priceText(t))}</strong>
        <span>${t.sold ? "Sold" : KIND[t.listingType]} · ${CATS[t.category] || ""} · ${esc(t.city || "")}</span>
        ${d.mine ? `<button class="btn" type="button" data-sold="${t.sold ? 0 : 1}">${t.sold ? "Mark it available" : "Mark it sold"}</button>` : ""}</div>
        ${reachBox(d)}` : ""}
      ${isAdmin ? `<p class="bd-row bd-admbar"><span class="bd-eyebrow">Mod</span>
        <button class="btn" type="button" data-adm="${t.pinned ? "unpin" : "pin"}">${t.pinned ? "Unpin" : "Pin"}</button>
        <button class="btn" type="button" data-adm="${t.locked ? "unlock" : "lock"}">${t.locked ? "Unlock" : "Lock"}</button></p>` : ""}
    </header>
    <div class="bd-posts">${posts}</div>
    ${pager(d.page, d.pages, (n) => `/board?t=${esc(id)}&page=${n}`)}
    <section class="bd-card bd-replybox" id="reply" aria-label="Reply">
      ${t.locked ? `<p>This thread is locked.</p>` : ME ? (ME.banned ? `<p>You're off the board for now.</p>` : `<h2 class="bd-h2">${listing ? "Ask about it" : "Reply"}</h2>
        <form id="bd-reply" class="bd-form">${composerFields({ bodyLabel: "Your reply", required: false })}
          <p class="bd-row bd-send"><span class="bd-small">Posting as <strong>${esc(ME.handle)}</strong> ${bike(ME.bike)}</span><button class="btn primary bd-big" type="submit">Post reply</button></p>
          <p class="form-msg" role="status"></p></form>`)
        : `<p><a class="btn primary" href="/board?view=join">Sign up to reply</a> <a class="btn" href="/board?view=signin">Sign in</a></p>`}
    </section>`;
  const dm = $("#bd-dm");
  if (dm) dm.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(dm, async () => {
      const r = await api("message", { listingId: id, body: dm.elements.body.value });
      location.href = convoHref(id, r.buyerId);
    });
  });
  const f = $("#bd-reply");
  if (f) {
    const c = bindComposer(f);
    f.addEventListener("submit", async (e) => {
      e.preventDefault();
      await send(f, async () => {
        await api("reply", { threadId: id, body: f.elements.body.value, quoteId: f.dataset.quote || null, route: c.route(), photos: c.photos() });
        history.replaceState(null, "", `/board?t=${encodeURIComponent(id)}${d.pages > 1 ? `&page=${d.pages}` : ""}#reply`);
        location.reload();
      });
    });
  }
  main.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-adm], [data-sold], [data-quote], [data-edit]");
    if (!b) return;
    if (b.dataset.edit) { await editPost(d, b.dataset.edit); return; }
    if (b.dataset.quote && f) {
      f.dataset.quote = b.dataset.quote;
      let chip = $(".bd-quoting", f);
      if (!chip) { chip = document.createElement("p"); chip.className = "bd-quoting bd-small"; f.prepend(chip); }
      chip.innerHTML = `Quoting <strong>${esc(b.dataset.who)}</strong>. <button class="bd-ghost" type="button">Don't quote</button>`;
      $("button", chip).addEventListener("click", () => { delete f.dataset.quote; chip.remove(); });
      f.elements.body.focus();
      return;
    }
    if (b.dataset.sold) {
      try { await api("sold", { threadId: id, sold: b.dataset.sold === "1" }); location.reload(); } catch (err) { toast(err.message); }
      return;
    }
    const a = b.dataset.adm;
    if (a === "delete" && !confirm("Delete this post for good, photos too?")) return;
    if (a === "ban" && !confirm("Ban this person for 30 days?")) return;
    try {
      await adminApi({ action: a, postId: b.dataset.post, threadId: id, userId: b.dataset.user, days: 30 });
      toast("Done."); setTimeout(() => location.reload(), 500);
    } catch (err) { toast(err.message); }
  });
  if (location.hash) { const el = document.getElementById(location.hash.slice(1)); if (el) el.scrollIntoView(); }
  mountMaps();
  waitForMaps(id, page);
}
// A fresh route's map is worked out just after posting: check back a few times and drop it in.
async function waitForMaps(id, page) {
  for (let tries = 0; tries < 10 && $("[data-wait]"); tries++) {
    await new Promise((r) => setTimeout(r, tries < 3 ? 4000 : 8000));
    let d;
    try { d = await api(`thread?${new URLSearchParams({ id, page })}`); } catch { continue; }
    for (const el of $$("[data-wait]")) {
      const p = d.posts.find((x) => x.id === el.dataset.wait);
      if (!p || !p.route || !p.routeGeo) continue;
      if (el.tagName.toLowerCase() === "figure" && p.routeGeo.gas == null) continue; // map's up, gas still coming
      const card = el.closest(".bd-route");
      if (card) card.outerHTML = routeCard(p.route, p.routeGeo, null, p.id);
    }
    mountMaps();
  }
  for (const el of $$("p[data-wait]")) el.textContent = "The map's taking a while. Refresh in a minute.";
}

// Edit your own post in place. The first post also edits the thread's title and tags, or the listing's details.
async function editPost(d, postId) {
  const p = d.posts.find((x) => x.id === postId), t = d.thread, listing = t.kind === "listing";
  const box = $(`#p-${CSS.escape(postId)} .bd-postbody`);
  if (!p || !box || $(".bd-editform", box)) return;
  const events = p.op && !listing ? await upcomingEvents(t.eventId) : [];
  const keep = box.innerHTML;
  box.innerHTML = `<form class="bd-form bd-editform">
    <h3 class="bd-h2 bd-full">Edit your ${p.op ? (listing ? "listing" : "post") : "reply"}</h3>
    ${p.op ? metaFields(listing, { ...t, eventId: t.eventId, contact: d.contact }, events) : ""}
    ${composerFields({ bodyLabel: listing && p.op ? "Details" : "Your post", required: p.op && !listing, rows: 7, body: p.body, hasPhotos: p.photos.length > 0 })}
    <p class="bd-row bd-full"><button class="btn primary" type="submit">Save changes</button> <button class="btn" type="button" data-cancel>Cancel</button></p>
    <p class="form-msg bd-full" role="status"></p>
  </form>`;
  const f = $(".bd-editform", box);
  const c = bindComposer(f, { photos: p.photos, route: p.route });
  if (p.op && !listing) limitTags(f);
  if (p.op && listing) bindContact(f);
  $("[data-cancel]", f).addEventListener("click", () => { box.innerHTML = keep; });
  f.elements.body.focus();
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => {
      await api("edit", { postId, body: f.elements.body.value, route: c.route(), photos: c.photos(), ...(p.op ? metaValues(f, listing) : {}) });
      history.replaceState(null, "", `${location.pathname}${location.search}#p-${postId}`);
      location.reload();
    });
  });
}

// ---------------------------------------------------------------- writing: body, photos, route
function composerFields({ bodyLabel = "Your post", required = true, rows = 6, body = "", hasPhotos = false } = {}) {
  return `<label class="f bd-full"><span>${bodyLabel}</span><textarea name="body" rows="${rows}" maxlength="5000"${required ? " required" : ""}>${esc(body)}</textarea></label>
    ${PHOTOS || hasPhotos ? `<div class="bd-full"><div class="bd-thumbs"></div>
      ${PHOTOS ? `<label class="btn bd-addphotos"><input type="file" accept="image/*" multiple class="visually-hidden"> Add photos</label>
      <span class="bd-small">Up to 8. Location data is stripped before they upload.</span>` : ""}</div>` : ""}
    <div class="bd-full bd-routebox">
      <button class="btn" type="button" data-route-toggle>Add a route</button>
      <div class="bd-route-ed" hidden>
        <p class="bd-small">Stops in order: a start, anything along the way, and a finish. An address, a place name or a "lat, lng" all work. Up to 10.</p>
        <ol class="bd-stops"></ol>
        <p class="bd-row"><button class="btn" type="button" data-add-stop>Add a stop</button> <a class="btn" target="_blank" rel="noopener" data-test-route href="#">Check it in Google Maps</a> <button class="btn" type="button" data-route-clear>Remove the route</button></p>
      </div>
    </div>`;
}
function bindComposer(root, init = {}) {
  const photos = [];
  const ed = $(".bd-route-ed", root), list = $(".bd-stops", root), toggle = $("[data-route-toggle]", root);
  const stops = () => $$("input", list).map((i) => i.value.trim()).filter(Boolean);
  const relabel = () => $$("li", list).forEach((li, i) => { $(".bd-stop", li).textContent = LETTERS[i]; $("input", li).setAttribute("aria-label", `Stop ${LETTERS[i]}`); });
  const addStop = (v = "") => {
    if ($$("li", list).length >= 10) return toast("Ten stops is the most.");
    const li = document.createElement("li");
    li.innerHTML = `<span class="bd-stop" aria-hidden="true"></span><input maxlength="120" placeholder="Address, place or lat, lng">
      <button class="bd-ghost" type="button" data-mv="-1" aria-label="Move up">↑</button><button class="bd-ghost" type="button" data-mv="1" aria-label="Move down">↓</button><button class="bd-ghost" type="button" data-rm aria-label="Remove this stop">×</button>`;
    $("input", li).value = v;
    list.append(li); relabel();
    return li;
  };
  toggle.addEventListener("click", () => {
    ed.hidden = false; toggle.hidden = true;
    if (!$$("li", list).length) { addStop(); addStop(); }
    $("input", list).focus();
  });
  $("[data-add-stop]", root).addEventListener("click", () => { const li = addStop(); if (li) $("input", li).focus(); });
  $("[data-route-clear]", root).addEventListener("click", () => { list.innerHTML = ""; ed.hidden = true; toggle.hidden = false; });
  $("[data-test-route]", root).addEventListener("click", (e) => {
    const s = stops();
    if (s.length < 2) { e.preventDefault(); return toast("Add a start and a finish first."); }
    e.currentTarget.href = gmapsUrl(s);
  });
  list.addEventListener("click", (e) => {
    const li = e.target.closest("li");
    if (!li) return;
    if (e.target.closest("[data-rm]")) { li.remove(); relabel(); }
    const mv = e.target.closest("[data-mv]");
    if (mv) {
      const sib = mv.dataset.mv === "-1" ? li.previousElementSibling : li.nextElementSibling;
      if (sib) mv.dataset.mv === "-1" ? sib.before(li) : sib.after(li);
      relabel();
    }
  });
  const thumbBox = $(".bd-thumbs", root);
  const addThumb = (id, src) => {
    const ph = document.createElement("span");
    ph.className = "bd-thumb";
    ph.innerHTML = `<img src="${esc(src)}" alt=""><button type="button" aria-label="Remove this photo">×</button>`;
    $("button", ph).addEventListener("click", () => { photos.splice(photos.indexOf(id), 1); ph.remove(); });
    thumbBox.append(ph);
  };
  for (const id of init.photos || []) { photos.push(id); if (thumbBox) addThumb(id, `/bp/${id}`); }
  if (init.route && init.route.length) {
    ed.hidden = false; toggle.hidden = true;
    for (const stop of init.route) addStop(stop);
  }
  const file = $('input[type="file"]', root);
  if (file) file.addEventListener("change", async () => {
    const thumbs = $(".bd-thumbs", root);
    for (const fl of [...file.files]) {
      if (photos.length >= 8) { toast("Eight photos is the most."); break; }
      const ph = document.createElement("span");
      ph.className = "bd-thumb busy"; ph.textContent = "Uploading";
      thumbs.append(ph);
      try {
        const { blob, thumb } = await shrink(fl);
        const r = await fetch("/api/board/photo", { method: "POST", headers: { "content-type": "image/jpeg" }, body: blob });
        const j = await r.json().catch(() => ({}));
        if (!j.ok) throw new Error(j.error || "That photo didn't upload.");
        photos.push(j.id);
        ph.remove();
        addThumb(j.id, thumb);
      } catch (err) { ph.remove(); toast(err.message || "That photo didn't work. Try a JPEG."); }
    }
    file.value = "";
  });
  return { route: () => (ed.hidden ? null : stops()), photos: () => photos.slice() };
}
// Resize to 1600 px and re-encode as JPEG in the browser: smaller uploads, and no GPS or camera data.
async function shrink(fl) {
  const bmp = await createImageBitmap(fl, { imageOrientation: "from-image" });
  const draw = (max) => {
    const s = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = document.createElement("canvas");
    c.width = Math.round(bmp.width * s); c.height = Math.round(bmp.height * s);
    c.getContext("2d").drawImage(bmp, 0, 0, c.width, c.height);
    return c;
  };
  const big = draw(1600);
  let blob = await new Promise((r) => big.toBlob(r, "image/jpeg", 0.82));
  if (blob && blob.size > 1_400_000) blob = await new Promise((r) => big.toBlob(r, "image/jpeg", 0.6));
  if (!blob) throw new Error("That photo didn't work. Try a JPEG.");
  return { blob, thumb: draw(200).toDataURL("image/jpeg", 0.7) };
}
async function send(form, fn) {
  const btn = $('button[type="submit"]', form), msg = $(".form-msg", form);
  btn.disabled = true; msg.textContent = ""; msg.classList.remove("err");
  try { await fn(); } catch (err) {
    msg.textContent = err.message; msg.classList.add("err");
    if (err.status === 401) msg.innerHTML = `${esc(err.message)} <a href="/board?view=signin">Sign in</a>`;
  } finally { btn.disabled = false; }
}

// ---------------------------------------------------------------- reaching a seller, and private messages
const convoHref = (listingId, buyerId) => `/board?${new URLSearchParams({ view: "inbox", l: listingId, b: buyerId })}`;
const telHref = (p) => p.replace(/[^\d+]/g, "");
// Under a listing's price: the seller's phone, email or Instagram (signed-in members only), or a private
// message box. Listings set to "ask on the listing" show nothing extra; the reply box does the job.
function reachBox(d) {
  const t = d.thread, c = d.contact || { mode: "board" };
  if (c.mode === "show") {
    if (c.signIn) return `<div class="bd-reach"><span class="bd-eyebrow">Contact the seller</span>
      <p><a class="btn primary" href="/board?view=join">Sign up</a> or <a href="/board?view=signin">sign in</a> to see the seller's phone, email or Instagram.</p></div>`;
    const items = [];
    if (c.phone) {
      items.push(`<li><span class="bd-small">${c.texts ? "Text only" : "Phone"}</span> <strong>${esc(c.phone)}</strong>
        <span class="bd-row">${c.texts ? "" : `<a class="btn" href="tel:${esc(telHref(c.phone))}">Call</a>`}<a class="btn" href="sms:${esc(telHref(c.phone))}">Text</a></span></li>`);
    }
    if (c.email) items.push(`<li><span class="bd-small">Email</span> <a href="mailto:${esc(c.email)}?subject=${encodeURIComponent(`${t.title} (Moto Cal)`)}"><strong>${esc(c.email)}</strong></a></li>`);
    if (c.instagram) items.push(`<li><span class="bd-small">Instagram</span> <a href="https://www.instagram.com/${encodeURIComponent(c.instagram)}/" rel="noopener nofollow" target="_blank"><strong>@${esc(c.instagram)}</strong></a></li>`);
    return `<div class="bd-reach"><span class="bd-eyebrow">Contact the seller${d.mine ? " (shown to signed-in members)" : ""}</span><ul class="bd-contact">${items.join("")}</ul>
      ${d.mine ? "" : `<p class="bd-small">Never pay before you've seen it. Meet somewhere public.</p>`}</div>`;
  }
  if (c.mode === "relay") {
    if (d.mine) return `<div class="bd-reach"><span class="bd-eyebrow">Private messages on</span>
      <p>Buyers can message you here without seeing your email. <a href="/board?view=inbox">Your messages${badge(UNREAD)}</a></p></div>`;
    if (!ME) return `<div class="bd-reach"><span class="bd-eyebrow">Message the seller</span>
      <p><a class="btn primary" href="/board?view=join">Sign up</a> or <a href="/board?view=signin">sign in</a> to message the seller privately.</p></div>`;
    if (d.myConvo) return `<div class="bd-reach"><span class="bd-eyebrow">Message the seller</span>
      <p><a class="btn primary" href="${convoHref(t.id, d.myConvo.buyerId)}">Open your conversation</a></p>
      <p class="bd-small">${plural(d.myConvo.messages, "message")} so far, private between you and ${esc(t.author.handle)}.</p></div>`;
    if (ME.banned) return "";
    return `<form class="bd-reach bd-form" id="bd-dm"><span class="bd-eyebrow bd-full">Message the seller privately</span>
      <label class="f bd-full"><span class="visually-hidden">Your message</span><textarea name="body" rows="3" maxlength="2000" required placeholder="Is it still around? Would you take $..."></textarea></label>
      <p class="bd-row bd-send bd-full"><span class="bd-small">Only ${esc(t.author.handle)} sees this. Neither of you sees the other's email.</span><button class="btn primary" type="submit">Send</button></p>
      <p class="form-msg bd-full" role="status"></p></form>`;
  }
  return "";
}

async function inbox() {
  setTab("inbox");
  headBtns.innerHTML = "";
  if (!ME) { location.replace("/board?view=join"); return; }
  const l = params.get("l"), b = params.get("b");
  if (l && b) return conversation(l, b);
  document.title = "Messages | The Board | Moto Cal";
  const d = await api("inbox");
  main.innerHTML = `<h2 class="bd-h2">Messages</h2>
    <p class="bd-small">Private conversations about listings. Nobody sees anyone's email.${EMAIL ? " New messages also get you an email." : ""}</p>
    ${d.convos.length ? `<ul class="bd-inbox">${d.convos.map((c) => `<li class="${c.unread ? "unread" : ""}">
        <a href="${convoHref(c.listingId, c.buyerId)}">
          <span class="bd-ithumb" aria-hidden="true">${c.cover ? `<img src="/bp/${esc(c.cover)}" alt="" loading="lazy">` : ""}</span>
          <span class="bd-ibody">
            <span class="bd-ititle">${esc(c.title)}${c.sold ? ` <span class="bd-kind">Sold</span>` : ""}${c.gone ? ` <span class="bd-kind">Taken down</span>` : ""}${badge(c.unread)}</span>
            <span class="bd-small">${c.role === "selling" ? "Selling to" : "Buying from"} <strong>${esc(c.other.handle)}</strong> · ${ago(c.lastAt)}</span>
            <span class="bd-isnip">${c.lastFromMe ? "You: " : ""}${esc(c.lastBody)}</span>
          </span></a></li>`).join("")}</ul>`
    : `<div class="bd-empty"><p>No messages yet. When a seller takes private messages, there's a box for it on their listing.</p><p><a class="btn" href="/board?view=classifieds">Browse the classifieds</a></p></div>`}`;
}

async function conversation(listingId, buyerId) {
  const d = await api(`convo?${new URLSearchParams({ l: listingId, b: buyerId })}`);
  if (d.cleared) { UNREAD = Math.max(0, UNREAD - d.cleared); renderSide(); setTab("inbox"); }
  const t = d.listing;
  document.title = `${d.other.handle}: ${t.title} | Messages | Moto Cal`;
  const when = (iso) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  main.innerHTML = `<nav class="bd-crumb" aria-label="Breadcrumb"><a href="/board?view=inbox">Messages</a></nav>
    <header class="bd-thead">
      <h2 class="bd-ttl-big">${esc(d.other.handle)} ${bike(d.other.bike)}</h2>
      <p class="bd-meta"><span class="bd-small">${d.role === "selling" ? "Wants your" : "About"}</span>
        ${t.gone ? `<strong>${esc(t.title)}</strong> <span class="bd-kind">Taken down</span>` : `<a href="/board?t=${esc(t.id)}"><strong>${esc(t.title)}</strong></a>`}
        <span class="bd-small">${esc(priceText(t))} · ${esc(t.city || "")}${t.sold ? " · sold" : ""}</span></p>
    </header>
    <ol class="bd-dms">${d.messages.map((m) => `<li class="${m.mine ? "mine" : ""}"><div class="bd-dm">${bodyHTML(m.body)}</div><span class="bd-small">${m.mine ? "You" : esc(d.other.handle)} · ${when(m.createdAt)}</span></li>`).join("")}</ol>
    ${d.otherBanned ? `<p class="bd-empty">${esc(d.other.handle)} is off the board, so this conversation is closed.</p>`
      : ME.banned ? `<p class="bd-empty">You're off the board for now.</p>`
      : `<form class="bd-form bd-card" id="bd-dmreply">
        <label class="f bd-full"><span>Reply to ${esc(d.other.handle)}</span><textarea name="body" rows="3" maxlength="2000" required></textarea></label>
        <p class="bd-row bd-send bd-full"><span class="bd-small">Private between you two. Never pay before you've seen it, and meet somewhere public.</span><button class="btn primary" type="submit">Send</button></p>
        <p class="form-msg bd-full" role="status"></p></form>`}`;
  const last = $(".bd-dms li:last-child");
  if (last) last.scrollIntoView({ block: "nearest" });
  const f = $("#bd-dmreply");
  if (f) f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => { await api("message", { listingId, buyerId, body: f.elements.body.value }); location.reload(); });
  });
}

// ---------------------------------------------------------------- new thread / new listing / edits
async function upcomingEvents(keep) {
  try {
    const today = todayPacific();
    const all = (await getEvents()).events;
    const list = all.filter((e) => (e.end || e.start) >= today && e.status !== "cancelled").slice(0, 150);
    const cur = keep && all.find((e) => e.id === keep);
    if (cur && !list.includes(cur)) list.unshift(cur);
    return list;
  } catch { return []; }
}
// v = the values to start with (empty for a new post)
function metaFields(listing, v = {}, events = []) {
  const type = v.listingType || "sell";
  if (listing) return `<fieldset class="bd-full bd-seg"><legend>What kind?</legend>${Object.entries(KIND).map(([k, l]) => `<label><input type="radio" name="listingType" value="${k}"${k === type ? " checked" : ""}> ${l}</label>`).join("")}</fieldset>
    <label class="f bd-full"><span>Title</span><input name="title" maxlength="120" required placeholder="What is it?" value="${esc(v.title || "")}"></label>
    <label class="f"><span>Price in dollars</span><input name="price" inputmode="numeric" maxlength="9" placeholder="$" value="${v.price != null && type !== "free" ? esc(v.price) : ""}"><small class="bd-small">Needed for a sale. For wanted or trade it's optional.</small></label>
    <label class="f"><span>Category</span><select name="category">${Object.entries(CATS).map(([k, l]) => `<option value="${k}"${k === v.category ? " selected" : ""}>${l}</option>`).join("")}</select></label>
    <label class="f bd-full"><span>Where is it? A city or ZIP</span><input name="city" maxlength="60" required placeholder="Oakland" value="${esc(v.city || "")}"><small class="bd-small">Used for the distance sort. Don't put your street address.</small></label>
    ${contactFields(v.contact)}`;
  const tags = v.tags || [];
  return `<label class="f bd-full"><span>Title</span><input name="title" maxlength="120" required placeholder="What's it about?" value="${esc(v.title || "")}"></label>
    <fieldset class="bd-full bd-seg"><legend>Tags, up to 3</legend>${TAGS.map((t) => `<label><input type="checkbox" name="tags" value="${esc(t)}"${tags.includes(t) ? " checked" : ""}> #${esc(t)}</label>`).join("")}</fieldset>
    <label class="f bd-full"><span>About an event on the calendar? (optional)</span><select name="eventId"><option value="">No</option>${events.map((e) => `<option value="${esc(e.id)}"${e.id === v.eventId ? " selected" : ""}>${esc(shortWhen(e))}: ${esc(e.title)}</option>`).join("")}</select></label>`;
}
// How buyers reach the seller: ask on the listing, private messages, or contact info shown to members.
const REACH = {
  board: ["Questions on the listing", "Buyers ask in the replies under your listing, where everyone can see."],
  relay: ["Private messages", "Buyers message you on the board. Your email and number stay hidden."],
  show: ["Show my contact info", "Your phone, email or Instagram show on the listing, to people signed in to the board only."],
};
function contactFields(c = {}) {
  const mode = REACH[c.mode] ? c.mode : "board";
  return `<fieldset class="bd-full bd-seg" data-reach><legend>How buyers reach you</legend>${Object.entries(REACH).map(([k, [label]]) => `<label><input type="radio" name="contactMode" value="${k}"${k === mode ? " checked" : ""}> ${label}</label>`).join("")}</fieldset>
    <p class="bd-small bd-full" data-reach-help>${REACH[mode][1]}${mode === "relay" && EMAIL ? " New messages also land in your email." : ""}</p>
    <div class="bd-full bd-cfields" data-reach-show${mode === "show" ? "" : " hidden"}>
      <label class="f"><span>Phone</span><input name="cPhone" type="tel" maxlength="30" autocomplete="tel" placeholder="(510) 555-0123" value="${esc(c.phone || "")}"></label>
      <label class="bd-check"><input type="checkbox" name="cTexts"${c.texts ? " checked" : ""}> Texts only, no calls</label>
      <label class="f"><span>Email</span><input name="cEmail" type="email" maxlength="200" autocomplete="email" value="${esc(c.email || "")}"></label>
      <label class="f"><span>Instagram</span><input name="cIg" maxlength="80" placeholder="@handle" value="${esc(c.instagram ? `@${c.instagram}` : "")}"></label>
      <small class="bd-small bd-full">Fill in at least one. Anyone signed in can see these, so only share what you'd put on a flyer.</small>
    </div>`;
}
function bindContact(f) {
  const box = $("[data-reach]", f);
  if (!box) return;
  box.addEventListener("change", () => {
    const mode = f.elements.contactMode.value;
    $("[data-reach-show]", f).hidden = mode !== "show";
    $("[data-reach-help]", f).textContent = REACH[mode][1] + (mode === "relay" && EMAIL ? " New messages also land in your email." : "");
  });
}
function metaValues(f, listing) {
  const el = f.elements;
  if (listing) return { title: el.title.value, listingType: el.listingType.value, price: el.price.value, category: el.category.value, city: el.city.value,
    contact: { mode: el.contactMode.value, phone: el.cPhone.value, texts: el.cTexts.checked, email: el.cEmail.value, instagram: el.cIg.value } };
  return { title: el.title.value, tags: $$('input[name="tags"]:checked', f).map((i) => i.value), eventId: el.eventId.value || null };
}
function limitTags(f) {
  f.addEventListener("change", (e) => {
    if (e.target.name === "tags" && $$('input[name="tags"]:checked', f).length > 3) { e.target.checked = false; toast("Three tags at most."); }
  });
}

async function compose(kind) {
  const listing = kind === "listing";
  setTab(listing ? "classifieds" : "feed");
  headBtns.innerHTML = "";
  if (!ME) { location.replace("/board?view=join"); return; }
  document.title = `${listing ? "Post a listing" : "New post"} | The Board | Moto Cal`;
  const events = listing ? [] : await upcomingEvents();
  main.innerHTML = `<form class="bd-form bd-card" id="bd-new">
    <h2 class="bd-h2">${listing ? "Post a listing" : "New post"}</h2>
    ${metaFields(listing, {}, events)}
    ${composerFields({ bodyLabel: listing ? "Details: condition, what fits it, why you're selling" : "Your post", required: !listing, rows: 8 })}
    <p class="bd-row bd-send bd-full"><span class="bd-small">Posting as <strong>${esc(ME.handle)}</strong> ${bike(ME.bike)}${listing ? ". Listings run 30 days." : ""}</span><button class="btn primary bd-big" type="submit">${listing ? "Post listing" : "Post it"}</button></p>
    <p class="form-msg bd-full" role="status"></p>
  </form>`;
  const f = $("#bd-new");
  const c = bindComposer(f);
  if (!listing) limitTags(f); else bindContact(f);
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => {
      const r = await api("thread", { kind, body: f.elements.body.value, route: c.route(), photos: c.photos(), ...metaValues(f, listing) });
      location.href = `/board?t=${encodeURIComponent(r.id)}`;
    });
  });
}

// ---------------------------------------------------------------- sign up, sign in, profile
// Signing in drops you back where you were on the board (the listing you wanted to ask about, say).
const BACK = "motocal.back";
function rememberPlace() { try { sessionStorage.setItem(BACK, location.pathname + location.search); } catch {} }
function goBack() {
  let to = "/board";
  try { const b = sessionStorage.getItem(BACK); sessionStorage.removeItem(BACK); if (b && /^\/board(\?|$)/.test(b)) to = b; } catch {}
  location.href = to;
}
// Password boxes: the name and autocomplete values are what make browsers and phones offer to save and fill them.
const passwordField = ({ id, name, label, auto, help = "" }) => `<div class="f"><label for="${id}">${label}</label>
  <span class="bd-pw"><input id="${id}" name="${name}" type="password" required maxlength="128"${auto === "new-password" ? ' minlength="8" passwordrules="minlength: 8;"' : ""} autocomplete="${auto}" autocapitalize="none" spellcheck="false"><button class="btn" type="button" data-showpw="${id}" aria-label="Show password" aria-pressed="false">Show</button></span>
  ${help ? `<small class="bd-small">${help}</small>` : ""}</div>`;
// Chrome and Edge can be asked outright to save it; the others notice on their own when the page moves on.
async function offerToSave(form) {
  if (!("PasswordCredential" in window)) return;
  try { await Promise.race([navigator.credentials.store(new PasswordCredential(form)), new Promise((r) => setTimeout(r, 800))]); } catch {}
}
const OTHER_DEVICE = `On a phone or computer where you're already signed in, open <strong>Your profile</strong> and tap <strong>Sign in another device</strong>. Open that link here and you're in.`;

function join() {
  setTab(null);
  headBtns.innerHTML = "";
  if (location.hash === "#signin") { location.replace("/board?view=signin"); return; } // old links
  document.title = "Join the board | Moto Cal";
  if (ME) { location.replace("/board?view=me"); return; }
  main.innerHTML = `<form class="bd-form bd-card" id="bd-join">
      <h2 class="bd-h2">Sign up</h2>
      <p class="bd-full">Already on the board? <a href="/board?view=signin">Sign in</a></p>
      <label class="f"><span>Handle</span><input name="handle" maxlength="20" required pattern="[A-Za-z0-9_]{3,20}" autocomplete="username" autocapitalize="none" spellcheck="false" placeholder="kickstart_kat"><small class="bd-small">Shows on everything you post. 3 to 20 letters, numbers or underscores.</small></label>
      <label class="f"><span>Email</span><input name="email" type="email" maxlength="200" required autocomplete="email"><small class="bd-small">Only for signing in and message alerts. Never shown.</small></label>
      ${passwordField({ id: "jn-pass", name: "password", label: "Password", auto: "new-password", help: "At least 8 characters. Let your phone or browser save it." })}
      <label class="f"><span>Your current bike</span><input name="bike" maxlength="40" required placeholder="'79 Shovelhead"><small class="bd-small">Type whatever you ride. It shows next to your name, and you can change it any time.</small></label>
      <div class="bd-full bd-preview"><span class="bd-eyebrow">How it shows on your posts</span><span>by <strong data-pv="handle">your_handle</strong> <span class="bd-bike" data-pv="bike">'79 Shovelhead</span> · just now</span></div>
      <p class="bd-row bd-send bd-full"><span class="bd-small">You're agreeing to the house rules: don't be a cunt, no scams, no spam or ragebait.</span><button class="btn primary bd-big" type="submit">Join the board</button></p>
      <p class="form-msg bd-full" role="status"></p>
    </form>`;
  const f = $("#bd-join");
  f.addEventListener("input", () => {
    $('[data-pv="handle"]', f).textContent = f.elements.handle.value.replace(/[^A-Za-z0-9_]/g, "") || "your_handle";
    $('[data-pv="bike"]', f).textContent = f.elements.bike.value || "'79 Shovelhead";
  });
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => {
      await api("signup", { handle: f.elements.handle.value, email: f.elements.email.value, password: f.elements.password.value, bike: f.elements.bike.value });
      await offerToSave(f);
      toast("Welcome to the board.");
      goBack();
    });
  });
}

function signin() {
  setTab(null);
  headBtns.innerHTML = "";
  document.title = "Sign in | The Board | Moto Cal";
  if (ME) { location.replace("/board?view=me"); return; }
  main.innerHTML = `<section class="bd-card bd-signin">
      <h2 class="bd-h2">Sign in</h2>
      <form class="bd-form bd-one" id="bd-login">
        <label class="f"><span>Email or handle</span><input name="login" maxlength="200" required autocomplete="username" autocapitalize="none" spellcheck="false"></label>
        ${passwordField({ id: "si-pass", name: "password", label: "Password", auto: "current-password" })}
        <p class="form-msg" role="status"></p>
        <p class="bd-row"><button class="btn primary bd-big" type="submit">Sign in</button> <button class="bd-textbtn" type="button" id="bd-forgot">Forgot your password?</button></p>
      </form>
      <p class="bd-forgot" id="bd-forgot-help" hidden></p>
      ${EMAIL ? `<p class="bd-or"><span>or</span></p>
      <form class="bd-form bd-one" id="bd-link">
        <label class="f"><span>Get a link by email instead</span><input name="email" type="email" maxlength="200" required autocomplete="email" placeholder="you@example.com"></label>
        <p class="form-msg" role="status"></p>
        <p class="bd-row"><button class="btn" type="submit">Email me a sign-in link</button></p>
      </form>` : ""}
      ${SMS ? `<p class="bd-or"><span>or</span></p>
      <form class="bd-form bd-one" id="bd-text">
        <label class="f"><span>Get a code by text instead</span><input name="phone" type="tel" maxlength="20" required autocomplete="tel-national" placeholder="(510) 555-0123"><small class="bd-small">Only works if you've added this number to your profile.</small></label>
        <p class="form-msg" role="status"></p>
        <p class="bd-row"><button class="btn" type="submit">Text me a code</button></p>
      </form>
      ${codeForm("bd-code", "Sign in")}` : ""}
      <p class="bd-newhere">New here? <a href="/board?view=join">Join the board</a></p>
    </section>`;

  const f = $("#bd-login"), lf = $("#bd-link"), help = $("#bd-forgot-help");
  const typedEmail = () => (f.elements.login.value.includes("@") ? f.elements.login.value.trim() : "");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => {
      await api("login", { login: f.elements.login.value, password: f.elements.password.value });
      await offerToSave(f);
      goBack();
    });
  });
  // Forgot it: an emailed link that lands on "pick a new password". Without email switched on, the other ways in.
  let reset = false;
  $("#bd-forgot").addEventListener("click", () => {
    if (!lf) { help.innerHTML = `${SMS ? "Sign in with a code by text, below, then set a new password on your profile. Or: " : ""}${OTHER_DEVICE}`; help.hidden = false; return; }
    reset = true;
    $("label > span", lf).textContent = "Your email, so we can send a link to set a new password";
    $('button[type="submit"]', lf).textContent = "Email me a reset link";
    if (!lf.elements.email.value) lf.elements.email.value = typedEmail();
    lf.elements.email.focus();
  });
  if (lf) lf.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(lf, async () => {
      await api("signin", { email: lf.elements.email.value, reset });
      $(".form-msg", lf).textContent = "If that email has an account, a link is on its way. It works for 30 minutes. Check spam too.";
    });
  });
  if (SMS) bindCode($("#bd-text"), $("#bd-code"), {
    start: "text-code", finish: "use-code", sent: "If that number's on an account, a code is on its way.", done: goBack,
  });
}

// A phone number form followed by a "type the code" form: signing in, and adding a number on the profile.
const codeForm = (id, label) => `<form class="bd-form bd-one" id="${id}" hidden>
    <label class="f"><span>Code from the text</span><input name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="10" required></label>
    <p class="form-msg" role="status"></p>
    <p class="bd-row"><button class="btn primary" type="submit">${label}</button></p>
  </form>`;
function bindCode(pf, cf, { start, finish, sent, done }) {
  pf.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(pf, async () => {
      await api(start, { phone: pf.elements.phone.value });
      $(".form-msg", pf).textContent = sent;
      cf.hidden = false; cf.elements.code.value = ""; cf.elements.code.focus();
    });
  });
  cf.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(cf, async () => done(await api(finish, { phone: pf.elements.phone.value, code: cf.elements.code.value })));
  });
}

function profile() {
  setTab(null);
  headBtns.innerHTML = "";
  if (!ME) { location.replace("/board?view=signin"); return; }
  document.title = "Your profile | The Board | Moto Cal";
  main.innerHTML = `<form class="bd-form bd-card" id="bd-me">
      <h2 class="bd-h2">${esc(ME.handle)}</h2>
      <p class="bd-full bd-small">Joined ${month(ME.joined)} · signed up with ${esc(ME.email)}</p>
      <label class="f"><span>Your current bike</span><input name="bike" maxlength="40" required value="${esc(ME.bike)}"></label>
      <label class="f"><span>Signature (optional)</span><input name="signature" maxlength="140" value="${esc(ME.signature)}" placeholder="'79 FLH, rigid, kickstart only"><small class="bd-small">Shows under your posts.</small></label>
      <p class="bd-row bd-full"><button class="btn primary" type="submit">Save</button></p>
      <p class="form-msg bd-full" role="status"></p>
    </form>
    <section class="bd-card" id="password"></section>
    ${SMS ? `<section class="bd-card" id="phone"></section>` : ""}
    <section class="bd-card">
      <h2 class="bd-h2">Sign in another device</h2>
      <p>Get a one-time link, then open it on your other phone or computer. It works once, for 15 minutes.</p>
      <p class="bd-row"><button class="btn" type="button" id="bd-devlink">Get a sign-in link</button></p>
      <p class="bd-row" id="bd-devlink-out" hidden><input readonly aria-label="Your sign-in link" size="40"><button class="btn" type="button" data-copy="">Copy</button></p>
    </section>`;
  const f = $("#bd-me");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => { const r = await api("profile", { bike: f.elements.bike.value, signature: f.elements.signature.value }); ME = { ...ME, ...r.me }; renderSide(); toast("Saved."); });
  });
  passwordCard();
  if (SMS) phoneCard();
  $("#bd-devlink").addEventListener("click", async () => {
    try {
      const r = await api("device-link", {});
      const out = $("#bd-devlink-out");
      out.hidden = false; $("input", out).value = r.link; $("[data-copy]", out).dataset.copy = r.link;
      $("input", out).select();
    } catch (err) { toast(err.message); }
  });
  if (location.hash === "#password") {
    $("#password").scrollIntoView();
    $("#password input:not(.visually-hidden)").focus({ preventScroll: true });
  }
}
// The handle rides along, out of sight, so a password manager knows which login it's saving.
function passwordCard() {
  const el = $("#password");
  el.innerHTML = `<h2 class="bd-h2">${ME.hasPassword ? ME.needsCurrent ? "Change your password" : "Set a new password" : "Set a password"}</h2>
    ${ME.hasPassword ? "" : `<p>Then you can sign in on any phone or computer with your handle or email.</p>`}
    <form class="bd-form bd-one" id="bd-pass">
      <input class="visually-hidden" name="username" autocomplete="username" value="${esc(ME.handle)}" readonly tabindex="-1" aria-hidden="true">
      ${ME.needsCurrent ? passwordField({ id: "pw-current", name: "current", label: "Current password", auto: "current-password" }) : ""}
      ${passwordField({ id: "pw-new", name: "password", label: "New password", auto: "new-password", help: `At least 8 characters.${ME.hasPassword ? " Changing it signs you out everywhere else." : ""}` })}
      <p class="form-msg" role="status"></p>
      <p class="bd-row"><button class="btn primary" type="submit">Save password</button></p>
    </form>`;
  const f = $("#bd-pass");
  f.addEventListener("submit", async (e) => {
    e.preventDefault();
    await send(f, async () => {
      await api("password", { current: f.elements.current ? f.elements.current.value : undefined, password: f.elements.password.value });
      await offerToSave(f);
      ME = { ...ME, hasPassword: true, needsCurrent: true };
      renderSide(); passwordCard();
      $("#bd-pass .form-msg").textContent = "Password saved.";
    });
  });
}
function phoneCard() {
  const el = $("#phone");
  el.innerHTML = `<h2 class="bd-h2">Sign in by text</h2>
    ${ME.phoneEnd ? `<p>Codes go to the number ending in <strong>${esc(ME.phoneEnd)}</strong>.</p><p class="bd-row"><button class="btn" type="button" id="bd-nophone">Remove it</button></p>`
    : `<p>Add your cell number and you can sign in with a code by text. It's never shown on the board.</p>
      <form class="bd-form bd-one" id="bd-phone">
        <label class="f"><span>Cell number (US)</span><input name="phone" type="tel" maxlength="20" required autocomplete="tel-national" placeholder="(510) 555-0123"></label>
        <p class="form-msg" role="status"></p>
        <p class="bd-row"><button class="btn" type="submit">Text me a code</button> <span class="bd-small">Your carrier's message rates apply.</span></p>
      </form>
      ${codeForm("bd-phone-code", "Add this number")}`}`;
  const rm = $("#bd-nophone");
  if (rm) rm.addEventListener("click", async () => {
    try { await api("phone-remove", {}); ME = { ...ME, phoneEnd: null }; phoneCard(); toast("Number removed."); } catch (err) { toast(err.message); }
  });
  else bindCode($("#bd-phone"), $("#bd-phone-code"), {
    start: "phone", finish: "phone-confirm", sent: "Code sent. It works for 10 minutes.",
    done: (r) => { ME = { ...ME, phoneEnd: r.phoneEnd }; phoneCard(); toast("Number added."); },
  });
}

// ---------------------------------------------------------------- clicks that work on every view
document.addEventListener("click", async (e) => {
  const eye = e.target.closest("[data-showpw]");
  if (eye) {
    const box = document.getElementById(eye.dataset.showpw), on = box.type === "password";
    box.type = on ? "text" : "password";
    eye.textContent = on ? "Hide" : "Show"; eye.setAttribute("aria-label", on ? "Hide password" : "Show password"); eye.setAttribute("aria-pressed", String(on));
    return;
  }
  const copy = e.target.closest("[data-copy]");
  if (copy && copy.dataset.copy) {
    try { await navigator.clipboard.writeText(copy.dataset.copy); toast("Copied."); } catch { window.prompt("Copy this:", copy.dataset.copy); }
    return;
  }
  const v = e.target.closest("[data-vote], [data-react], [data-flag]");
  if (!v) return;
  if (!ME) { location.href = "/board?view=join"; return; }
  try {
    if (v.dataset.flag) {
      if (!confirm("Report this post? Three reports hides it until a mod looks.")) return;
      await api("flag", { postId: v.dataset.flag });
      toast("Reported. Thanks.");
      return;
    }
    const postId = v.dataset.vote || v.dataset.post, kind = v.dataset.vote ? "up" : v.dataset.react;
    const r = await api("vote", { postId, kind });
    v.setAttribute("aria-pressed", String(r.on));
    v.classList.toggle("on", r.on);
    if (v.dataset.vote) { const n = $(`[data-count="${CSS.escape(postId)}"]`); if (n) n.textContent = r.count; }
    else { const n = $("[data-n]", v); if (n) n.textContent = kind === "up" ? r.count : r.count ? ` · ${r.count}` : ""; }
  } catch (err) { toast(err.message); }
});

// ---------------------------------------------------------------- start
async function start() {
  const link = params.get("link");
  let landOn = null;
  if (link) {
    const reset = params.get("next") === "password";
    history.replaceState(null, "", "/board");
    try {
      await api("use-link", { token: link }); toast("You're signed in.");
      if (reset) { landOn = "me"; history.replaceState(null, "", "/board?view=me#password"); }
    } catch (err) { toast(err.message); }
  }
  try {
    const m = await api("me");
    ME = m.me; PHOTOS = m.photos; EMAIL = m.email; SMS = m.sms; TAGS = m.tags; UNREAD = (m.me && m.me.unread) || 0;
  } catch (err) { return fail(err); }
  renderSide();
  try {
    const t = params.get("t"), view = link ? landOn : params.get("view");
    if (!ME && !["join", "signin", "me"].includes(view)) rememberPlace();
    if (t) await thread(t);
    else if (view === "classifieds") await classifieds();
    else if (view === "new") await compose("post");
    else if (view === "sell") await compose("listing");
    else if (view === "join") join();
    else if (view === "signin") signin();
    else if (view === "me") profile();
    else if (view === "inbox") await inbox();
    else await feed();
  } catch (err) { fail(err); }
}
start();
