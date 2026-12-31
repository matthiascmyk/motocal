// Pure helpers shared by the browser and the Worker (no DOM, no window).
// The Worker imports this file to render /e/<id> pages; the site imports it as a module.

export const TZ = "America/Los_Angeles";
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const MON = MONTHS.map((m) => m.slice(0, 3));
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

// ---------- dates (all event dates are Pacific calendar dates, "YYYY-MM-DD") ----------
export function todayPacific(now = new Date()) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: TZ, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(now);
  const g = (t) => p.find((x) => x.type === t).value;
  return `${g("year")}-${g("month")}-${g("day")}`;
}
export function parseISO(iso) { const [y, m, d] = iso.split("-").map(Number); return { y, m, d }; }
export function toISO(y, m, d) { const dt = new Date(Date.UTC(y, m - 1, d)); return dt.toISOString().slice(0, 10); }
export function addDays(iso, n) { const { y, m, d } = parseISO(iso); return toISO(y, m, d + n); }
export function dow(iso) { const { y, m, d } = parseISO(iso); return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); }
export function daysBetween(a, b) { const A = parseISO(a), B = parseISO(b); return Math.round((Date.UTC(B.y, B.m - 1, B.d) - Date.UTC(A.y, A.m - 1, A.d)) / 864e5); }
export function monthLabel(ym) { const [y, m] = ym.split("-").map(Number); return `${MONTHS[m - 1]} ${y}`; }
export function monthName(m) { return MONTHS[m - 1]; }
export function shortDate(iso) { const { m, d } = parseISO(iso); return `${MON[m - 1]} ${d}`; }
export function dayName(iso, short) { const n = DAYS[dow(iso)]; return short ? n.slice(0, 3) : n; }
export function longDate(iso) { const { y, m, d } = parseISO(iso); return `${DAYS[dow(iso)]}, ${MONTHS[m - 1]} ${d}, ${y}`; }

export function fmtTime(t) {
  if (!t) return "";
  const [h, mi] = t.split(":").map(Number);
  const ap = h < 12 ? "am" : "pm";
  const hh = h % 12 === 0 ? 12 : h % 12;
  if (h === 12 && mi === 0) return "noon";
  return mi ? `${hh}:${String(mi).padStart(2, "0")} ${ap}` : `${hh} ${ap}`;
}

export function dateRangeText(ev) {
  if (!ev.end || ev.end === ev.start) return longDate(ev.start);
  const a = parseISO(ev.start), b = parseISO(ev.end);
  const dA = DAYS[dow(ev.start)].slice(0, 3), dB = DAYS[dow(ev.end)].slice(0, 3);
  if (a.y === b.y && a.m === b.m) return `${dA}–${dB}, ${MONTHS[a.m - 1]} ${a.d}–${b.d}, ${a.y}`;
  if (a.y === b.y) return `${dA}, ${MON[a.m - 1]} ${a.d} – ${dB}, ${MON[b.m - 1]} ${b.d}, ${a.y}`;
  return `${shortDate(ev.start)}, ${a.y} – ${shortDate(ev.end)}, ${b.y}`;
}
export function timeText(ev) {
  if (ev.startTime && ev.endTime) return `${fmtTime(ev.startTime)} – ${fmtTime(ev.endTime)}`;
  if (ev.startTime) return `From ${fmtTime(ev.startTime)}`;
  return "Time TBA";
}
export function shortWhen(ev) { // for lists: "Sun Dec 6, 8 am"
  const day = `${dayName(ev.start, true)} ${shortDate(ev.start)}`;
  const span = ev.end && ev.end !== ev.start ? `–${shortDate(ev.end)}` : "";
  return ev.startTime ? `${day}${span}, ${fmtTime(ev.startTime)}` : `${day}${span}`;
}

// ---------- lookups ----------
export function index(meta) {
  if (meta._idx) return meta._idx;
  const types = Object.fromEntries(meta.types.map((t) => [t.id, t]));
  const regions = Object.fromEntries(meta.regions.map((r) => [r.id, r]));
  const tags = Object.fromEntries(meta.tags.map((t) => [t.id, t]));
  const families = Object.fromEntries(meta.families.map((f) => [f.id, f]));
  Object.defineProperty(meta, "_idx", { value: { types, regions, tags, families }, enumerable: false });
  return meta._idx;
}
export function familyOf(ev, meta) { const t = index(meta).types[ev.type]; return t ? t.family : "shows"; }
export function typeLabel(ev, meta) { const t = index(meta).types[ev.type]; return t ? t.label : ev.type; }
export function typeShort(ev, meta) { const t = index(meta).types[ev.type]; return t ? t.short : ev.type; }
export function regionLabel(id, meta) { const r = index(meta).regions[id]; return r ? r.label : ""; }
export function tagLabel(id, meta) { const t = index(meta).tags[id]; return t ? t.label : id; }
export function isPast(ev, today) { return (ev.end || ev.start) < today; }

export function statusNote(ev, today) {
  switch (ev.status) {
    case "expected": return { cls: "expected", label: "Expected", text: ev.statusNote || "This happens every year, but the date isn't announced yet." };
    case "cancelled": return { cls: "cancelled", label: "Cancelled", text: ev.statusNote || "The organizer called this one off." };
    case "postponed": return { cls: "postponed", label: "Postponed", text: ev.statusNote || "Moved to a date that isn't announced yet." };
    case "changed": {
      if (ev.changedAt && today && daysBetween(ev.changedAt, today) > 3) return null;
      return { cls: "changed", label: "Changed", text: ev.statusNote || "Details changed recently. Check the new date, time or place." };
    }
    default: return null;
  }
}

// ---------- links ----------
export function igUrl(handle) { return handle ? `https://www.instagram.com/${encodeURIComponent(handle.replace(/^@/, ""))}/` : null; }
// Where an event goes on the map. `geo: "exact"` is the real spot; "city" means only the town is known.
// `spots` is for one listing at several places (a bike night at five stores).
export function eventPins(ev) {
  if (Array.isArray(ev.spots) && ev.spots.length) return ev.spots.map((s) => ({ lat: s.lat, lng: s.lng, exact: true, place: s.name, address: s.address }));
  if (typeof ev.lat !== "number" || typeof ev.lng !== "number") return [];
  return [{ lat: ev.lat, lng: ev.lng, exact: ev.geo === "exact", place: ev.venue, address: ev.address }];
}
export function mapsUrl(ev) {
  // No street address, but the exact spot is known (a desert race start): send people to the spot itself.
  if (ev.geo === "exact" && !ev.address && typeof ev.lat === "number") return `https://www.google.com/maps/search/?api=1&query=${ev.lat},${ev.lng}`;
  const q = [(ev.venue || "").replace(/\s*\([^)]*\)/g, ""), ev.address || ev.city, ev.address ? "" : "CA"].filter(Boolean).join(", ");
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}`;
}
export function safeUrl(u) {
  try { const x = new URL(u); return x.protocol === "https:" || x.protocol === "http:" ? x.href : null; } catch { return null; }
}
function compact(iso) { return iso.replace(/-/g, ""); }
export function gcalUrl(ev, siteUrl) {
  let dates;
  if (ev.startTime) {
    const endDay = ev.end || ev.start;
    const endT = ev.endTime || (ev.end && ev.end !== ev.start ? "23:00" : addHours(ev.startTime, 3));
    dates = `${compact(ev.start)}T${ev.startTime.replace(":", "")}00/${compact(endDay)}T${endT.replace(":", "")}00`;
  } else {
    dates = `${compact(ev.start)}/${compact(addDays(ev.end || ev.start, 1))}`;
  }
  const details = [ev.summary, `${siteUrl}/e/${ev.id}`].filter(Boolean).join("\n\n");
  const loc = [ev.venue, ev.address || ev.city].filter(Boolean).join(", ");
  const p = new URLSearchParams({ action: "TEMPLATE", text: ev.title, dates, ctz: TZ, details, location: loc });
  return `https://calendar.google.com/calendar/render?${p}`;
}
function addHours(t, h) { const [H, M] = t.split(":").map(Number); const n = Math.min(23, H + h); return `${String(n).padStart(2, "0")}:${String(M).padStart(2, "0")}`; }
export function igShortcode(u) {
  const m = /instagram\.com\/(?:[A-Za-z0-9_.]+\/)?(p|reel)\/([A-Za-z0-9_-]{5,40})/.exec(u || "");
  return m ? { kind: m[1], code: m[2] } : null;
}

// ---------- the event detail block (dialog on the calendar, and the /e/<id> page) ----------
export function eventDetailHTML(ev, meta, opt = {}) {
  const site = opt.siteUrl || "https://motocal.co";
  const today = opt.today || todayPacific();
  const fam = familyOf(ev, meta);
  const st = statusNote(ev, today);
  const past = isPast(ev, today);
  const H = opt.page ? "h1" : "h2";
  const where = [ev.venue, ev.address || ev.city].filter(Boolean);
  if (ev.address && ev.city && !ev.address.includes(ev.city)) where.push(ev.city);
  const facts = [];
  const fact = (k, v) => { if (v) facts.push(`<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`); };
  if (ev.meetup) fact("Meetup", esc(ev.meetup));
  if (ev.destination) fact("Destination", esc(ev.destination));
  fact("Admission", ev.admission ? esc(ev.admission) : ev.free ? "Free" : "");
  if (ev.fees) fact("Fees", esc(ev.fees));
  if (ev.organizer || ev.organizerInstagram) {
    const ig = ev.organizerInstagram ? ` <a href="${esc(igUrl(ev.organizerInstagram))}" rel="noopener" target="_blank">@${esc(ev.organizerInstagram.replace(/^@/, ""))}</a>` : "";
    fact("Organizer", `${esc(ev.organizer || "")}${ig}`);
  }
  const web = safeUrl(ev.website);
  if (web) fact("Website", `<a href="${esc(web)}" rel="noopener" target="_blank">${esc(new URL(web).hostname.replace(/^www\./, ""))}</a>`);
  const tix = safeUrl(ev.ticketUrl);
  if (tix) fact("Tickets", `<a href="${esc(tix)}" rel="noopener" target="_blank">Buy tickets</a>`);
  if (ev.ageLimit) fact("Ages", esc(ev.ageLimit));
  if (ev.rainPlan) fact("Weather", esc(ev.rainPlan));
  if (ev.camping) fact("Camping", esc(ev.camping));
  if (ev.region) fact("Region", esc(regionLabel(ev.region, meta)));
  if (ev.tags && ev.tags.length) fact("Tags", ev.tags.map((t) => `<span class="tag">${esc(tagLabel(t, meta))}</span>`).join(" "));
  if (ev.credit) fact("Submitted by", `<a href="${esc(igUrl(ev.credit))}" rel="noopener" target="_blank">@${esc(ev.credit.replace(/^@/, ""))}</a>`);

  const flyer = flyerHTML(ev);
  const sources = (ev.sources || []).map((s) => {
    const u = safeUrl(s.url);
    return `<li>${u ? `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(s.label || u)}</a>` : esc(s.label || "")}</li>`;
  }).join("");

  return `<article class="event fam-${fam}${ev.grassroots ? " gr" : ""} st-${esc(ev.status || "confirmed")}${past ? " past" : ""}" data-id="${esc(ev.id)}">
  <p class="kind"><span class="swatch" aria-hidden="true"></span>${esc(typeLabel(ev, meta))}${ev.grassroots ? `<span class="gr-mark">Grassroots</span>` : ""}${ev.claimed ? `<span class="claimed-mark">From the organizer</span>` : ""}</p>
  <${H} class="title">${esc(ev.title)}</${H}>
  <p class="when"><span>${esc(dateRangeText(ev))}</span><span>${esc(timeText(ev))}</span></p>
  ${st ? `<p class="status ${st.cls}"><strong>${esc(st.label)}.</strong> ${esc(st.text)}</p>` : ""}
  ${past ? `<p class="status past-note">This one already happened.</p>` : ""}
  ${flyer}
  ${ev.timeNote ? `<p class="note">${esc(ev.timeNote)}</p>` : ""}
  ${where.length ? `<p class="where">${esc(where.join(", "))}</p>` : ""}
  ${ev.spots && ev.spots.length ? `<ul class="spots">${ev.spots.map((s) => `<li><a href="${esc(mapsUrl({ venue: s.name, address: s.address }))}" rel="noopener" target="_blank">${esc(s.name)}</a>, ${esc(s.address)}</li>`).join("")}</ul>` : ""}
  <div class="actions">
    ${past || ev.status === "cancelled" || ev.status === "expected" ? "" : `<button class="btn going" type="button" data-act="going" data-id="${esc(ev.id)}" aria-pressed="false">I'm going</button>`}
    ${ev.status === "expected" || ev.status === "cancelled" ? "" : `<details class="addcal"><summary class="btn">Add to calendar</summary><div class="addcal-menu">
      <a href="${esc(gcalUrl(ev, site))}" rel="noopener" target="_blank">Google Calendar</a>
      <a href="/e/${esc(ev.id)}.ics">Apple or Outlook</a></div></details>`}
    ${ev.spots && ev.spots.length ? "" : `<a class="btn" href="${esc(mapsUrl(ev))}" rel="noopener" target="_blank">Directions</a>`}
    <button class="btn" type="button" data-act="share" data-id="${esc(ev.id)}" data-story="${ev.status === "cancelled" ? "0" : "1"}" data-url="${esc(`${site}/e/${ev.id}`)}" data-title="${esc(ev.title)}">Share</button>
    <button class="btn save" type="button" data-act="save" data-id="${esc(ev.id)}" aria-pressed="false">Save</button>
    <button class="btn admin-only" type="button" data-act="edit" data-id="${esc(ev.id)}">Edit</button>
  </div>
  <p class="going-line" data-going-line="${esc(ev.id)}" hidden></p>
  ${weatherSlot(ev, today)}
  ${ev.summary ? `<p class="summary">${esc(ev.summary)}</p>` : ""}
  ${facts.length ? `<dl class="facts">${facts.join("")}</dl>` : ""}
  <p class="verified">Checked ${esc(shortDate(ev.lastVerified || ev.start))}, ${esc(String(parseISO(ev.lastVerified || ev.start).y))}${ev.verifiedVia ? `, from ${esc(lowerFirst(ev.verifiedVia))}` : ""}.</p>
  ${partnerCredit(ev)}
  ${sources ? `<details class="sources"><summary>Sources</summary><ul>${sources}</ul></details>` : ""}
  ${!past && !ev.flyer && !ev.instagramPost && ev.status !== "cancelled" ? `<details class="sendflyer">
    <summary>Got the flyer? Send it in</summary>
    <form class="flyer-form" data-id="${esc(ev.id)}">
      <p>A photo or screenshot of the official flyer. It goes up once we've checked it.</p>
      <input type="file" name="flyer" accept="image/*" required>
      <label class="field">Email or Instagram, if you want credit <input name="contact" maxlength="200"></label>
      <button class="btn primary" type="submit">Send the flyer</button>
      <p class="form-msg" role="status" aria-live="polite"></p>
    </form>
  </details>` : ""}
  ${past ? "" : `<details class="claim">
    <summary>Run this event? Claim the listing</summary>
    <form class="claim-form" data-id="${esc(ev.id)}">
      <p>Organizers who claim a listing get a "From the organizer" badge on it, and their fixes go to the front of the line.</p>
      <label class="field">Your name <input name="name" required maxlength="100"></label>
      <label class="field">Your role <input name="role" maxlength="100" placeholder="Organizer, club officer, shop owner"></label>
      <label class="field">Email <input name="email" type="email" required maxlength="200" autocomplete="email"></label>
      <label class="field">Instagram or website that shows you run it <input name="proof" maxlength="300"></label>
      <button class="btn primary" type="submit">Claim it</button>
      <p class="form-msg" role="status" aria-live="polite"></p>
    </form>
  </details>`}
  <details class="report">
    <summary>Report a problem or ask for removal</summary>
    <form class="report-form" data-id="${esc(ev.id)}">
      <fieldset>
        <legend>What's wrong?</legend>
        <label><input type="radio" name="kind" value="wrong" checked> Wrong date, time or place</label>
        <label><input type="radio" name="kind" value="cancelled"> It's cancelled or moved</label>
        <label><input type="radio" name="kind" value="remove"> I'm the organizer and want it taken down</label>
        <label><input type="radio" name="kind" value="other"> Something else</label>
      </fieldset>
      <label class="field">Details <textarea name="message" rows="3" maxlength="1000" placeholder="What should it say? A link helps."></textarea></label>
      <label class="field">Email or Instagram, if you want a reply <input name="contact" maxlength="200" autocomplete="email"></label>
      <button class="btn primary" type="submit">Send report</button>
      <p class="form-msg" role="status" aria-live="polite"></p>
    </form>
  </details>
  <p class="disclaimer">${esc(meta.site.disclaimer)}</p>
</article>`;
}

function lowerFirst(s) { return s ? s.charAt(0).toLowerCase() + s.slice(1) : s; }

export function flyerHTML(ev) {
  const sc = igShortcode(ev.instagramPost);
  if (sc) {
    return `<figure class="flyer ig"><iframe src="https://www.instagram.com/${sc.kind}/${esc(sc.code)}/embed/" loading="lazy" title="Flyer on Instagram" allowtransparency="true"></iframe><figcaption>Flyer posted on Instagram${ev.organizerInstagram ? ` by @${esc(ev.organizerInstagram.replace(/^@/, ""))}` : ""}.</figcaption></figure>`;
  }
  const img = safeUrl(ev.flyer);
  if (img) {
    const from = safeUrl(ev.flyerSource) || safeUrl(ev.website);
    return `<figure class="flyer"><img src="${esc(img)}" alt="Flyer for ${esc(ev.title)}" loading="lazy" referrerpolicy="no-referrer"><figcaption>Flyer by ${esc(ev.organizer || "the organizer")}${from ? `, from <a href="${esc(from)}" rel="noopener" target="_blank">${esc(new URL(from).hostname.replace(/^www\./, ""))}</a>` : ""}.</figcaption></figure>`;
  }
  return "";
}

// ---------- filters (shared by the calendar, the map and the .ics feed) ----------
export function readFilters(params) {
  const list = (k) => (params.get(k) || "").split(",").map((s) => s.trim()).filter(Boolean);
  return {
    types: list("type"), regions: list("region"), areas: list("area"), tags: list("tags"),
    free: params.get("free") === "1", gr: params.get("gr") === "1", saved: params.get("saved") === "1",
    q: (params.get("q") || "").trim().slice(0, 80),
  };
}
export function filtersToParams(f, params) {
  const set = (k, v) => { if (v) params.set(k, v); else params.delete(k); };
  set("type", f.types.join(",")); set("area", (f.areas || []).join(",")); set("region", f.regions.join(",")); set("tags", f.tags.join(","));
  set("free", f.free ? "1" : ""); set("gr", f.gr ? "1" : ""); set("saved", f.saved ? "1" : ""); set("q", f.q);
  return params;
}
export function fold(s) { return String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, ""); }
// Quick areas (meta.areas): a few regions plus extra towns, e.g. Bay Area = the bay-area region + Santa Cruz and Sonoma counties.
export function inArea(ev, id, meta) {
  const a = (meta.areas || []).find((x) => x.id === id);
  if (!a) return false;
  if ((a.regions || []).includes(ev.region)) return true;
  const c = fold(ev.city).trim();
  return (a.cities || []).some((x) => { const t = fold(x); return c === t || c === `${t}, ca`; });
}
export function matches(ev, f, meta, savedSet) {
  if (f.types.length && !f.types.includes(ev.type)) return false;
  // areas and regions are one "where" filter: an event passes if it's in any checked area or region
  const areas = f.areas || [];
  if ((areas.length || f.regions.length) && !(f.regions.includes(ev.region) || areas.some((a) => inArea(ev, a, meta)))) return false;
  if (f.tags.length && !f.tags.every((t) => (ev.tags || []).includes(t))) return false;
  if (f.free && !(ev.free || (ev.tags || []).includes("free"))) return false;
  if (f.gr && !ev.grassroots) return false;
  if (f.saved && !(savedSet && savedSet.has(ev.id))) return false;
  if (f.q) {
    const hay = fold([ev.title, ev.city, ev.venue, ev.organizer, ev.organizerInstagram, ev.summary, typeLabel(ev, meta), regionLabel(ev.region, meta), ...(ev.tags || []).map((t) => tagLabel(t, meta))].join(" "));
    if (!fold(f.q).split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}
export function filterSummary(f, meta) {
  const bits = [];
  if (f.types.length) bits.push(f.types.map((t) => (index(meta).types[t] || {}).label || t).join(", "));
  const where = [...(f.areas || []).map((a) => ((meta.areas || []).find((x) => x.id === a) || {}).label || a), ...f.regions.map((r) => regionLabel(r, meta))];
  if (where.length) bits.push(where.join(", "));
  if (f.tags.length) bits.push(f.tags.map((t) => tagLabel(t, meta)).join(", "));
  if (f.free) bits.push("free");
  if (f.gr) bits.push("grassroots");
  if (f.q) bits.push(`"${f.q}"`);
  return bits.join("; ");
}
export function sortEvents(a, b) {
  return a.start.localeCompare(b.start) || (a.startTime || "99").localeCompare(b.startTime || "99") || a.title.localeCompare(b.title);
}

// ---------- the home page pieces (the Worker prints them into the HTML, then calendar.js keeps them current) ----------
const MAX_LANES = 3;
export const covers = (e, d) => e.start <= d && (e.end || e.start) >= d;
export function monthBounds(ym) { const [y, m] = ym.split("-").map(Number); return { first: `${ym}-01`, last: toISO(y, m + 1, 0) }; }
const short12 = (t) => { if (!t) return ""; const [h, m] = t.split(":").map(Number); const hh = h % 12 || 12; return `${hh}${m ? ":" + String(m).padStart(2, "0") : ""}${h < 12 ? "a" : "p"}`; };
export function evClasses(e, meta, today) {
  return [`fam-${familyOf(e, meta)}`, e.grassroots ? "gr" : "", e.status === "expected" ? "expected" : "", e.status === "cancelled" ? "cancelled" : "", isPast(e, today) ? "past" : ""].filter(Boolean).join(" ");
}

// One line in a list of events.
export function rowHTML(e, meta, { today, showDate = true }) {
  const when = showDate ? shortWhen(e) : e.startTime ? fmtTime(e.startTime) : (e.end && e.end !== e.start ? `${shortDate(e.start)}–${shortDate(e.end)}` : "All day");
  const status = e.status === "expected" ? " Expected." : e.status === "cancelled" ? " Cancelled." : e.status === "postponed" ? " Postponed." : "";
  return `<li><a class="row ${evClasses(e, meta, today)}" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">
    <span class="rs" aria-hidden="true"></span>
    <span class="rw">${esc(when)}</span>
    <span><span class="rt">${esc(e.title)}</span><br><span class="rm">${esc(typeLabel(e, meta))} in ${esc(e.city)}${e.grassroots ? ` <span class="grt">Grassroots</span>` : ""}${esc(status)}</span></span>
  </a></li>`;
}

// The month grid: one .week per row, events as bars in lanes, dots for phones.
export function monthGridHTML(events, ym, meta, { today, day }) {
  const { first, last } = monthBounds(ym);
  const gridStart = addDays(first, -dow(first));
  const gridEnd = addDays(last, 6 - dow(last));
  const evs = events.filter((e) => e.start <= gridEnd && (e.end || e.start) >= gridStart);
  let out = "";
  for (let ws = gridStart; ws <= gridEnd; ws = addDays(ws, 7)) {
    const we = addDays(ws, 6);
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => addDays(ws, i));
    const here = days.map((d) => evs.filter((e) => covers(e, d)));
    out += `<div class="week">` + days.map((d, i) => {
      const n = here[i].length;
      const cls = ["day", d.slice(0, 7) !== ym ? "other" : "", d < today ? "past" : "", d === today ? "today" : "", d === day ? "sel" : ""].filter(Boolean).join(" ");
      return `<button class="${cls}" type="button" data-date="${d}" style="grid-column: ${i + 1}" aria-label="${longDate(d)}${n ? `, ${n} event${n > 1 ? "s" : ""}` : ", nothing listed"}"${d === today ? ' aria-current="date"' : ""}><span class="n">${Number(d.slice(8))}</span></button>`;
    }).join("");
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
      const tm = e.startTime && !contL && s === t ? `<span class="tm">${short12(e.startTime)}</span>` : "";
      out += `<a class="bar ${evClasses(e, meta, today)}${contL ? " cont-l" : ""}${contR ? " cont-r" : ""}" href="/e/${esc(e.id)}" data-id="${esc(e.id)}" style="grid-area: ${lane + 2} / ${s + 1} / auto / ${t + 2}" title="${esc(`${e.title}, ${shortWhen(e)}, ${e.city}${e.status === "expected" ? " (expected)" : ""}`)}">${tm}<span class="bt">${esc(e.title)}</span></a>`;
    }
    days.forEach((d, i) => {
      if (hidden[i]) out += `<button class="more" type="button" data-date="${d}" style="grid-column: ${i + 1}">+${hidden[i]} more</button>`;
      if (here[i].length) {
        out += `<span class="dots" style="grid-column: ${i + 1}" aria-hidden="true">${here[i].slice(0, 6).map((e) => `<i class="dot ${evClasses(e, meta, today)}"></i>`).join("")}${here[i].length > 6 ? `<b class="dot-more">+</b>` : ""}</span>`;
      }
    });
    out += `</div>`;
  }
  return out;
}

// The day under the grid.
export function dayListHTML(events, d, meta, today) {
  const list = events.filter((e) => covers(e, d));
  return `<h2>${esc(longDate(d).replace(/, \d{4}$/, ""))}</h2>
    ${list.length ? `<ul class="rows">${list.map((e) => rowHTML(e, meta, { today, showDate: false })).join("")}</ul>`
      : `<p class="empty">Nothing on the calendar for this day yet. Know of something? <a href="/submit">Put it up</a>.</p>`}`;
}

// Friday to Sunday: this weekend if it's already Friday or later, otherwise the one coming up.
export function weekendRange(today) {
  const wd = dow(today);
  const fri = wd === 0 ? addDays(today, -2) : addDays(today, 5 - wd);
  return { fri, sun: addDays(fri, 2) };
}

// This weekend, the flyer up top: the grassroots events.
export function weekendFlyer(events, meta, today) {
  const { fri, sun } = weekendRange(today);
  const live = (e) => e.grassroots && e.status !== "cancelled" && e.status !== "expected" && (e.end || e.start) >= today;
  let list = events.filter((e) => live(e) && e.start <= sun && (e.end || e.start) >= fri);
  let title = "This weekend", sub = `Grassroots, ${dayName(fri, true)} ${shortDate(fri)} to ${dayName(sun, true)} ${shortDate(sun)}`;
  if (!list.length) {
    list = events.filter((e) => live(e) && e.start > sun).slice(0, 5);
    title = "Coming up";
    sub = "No grassroots events on the books this weekend yet. Next ones out:";
  }
  const tabs = list.map((e) => {
    const when = `${dayName(e.start, true)}${e.start > sun || e.start < fri ? " " + shortDate(e.start) : ""}${e.startTime ? ", " + fmtTime(e.startTime) : ""}`;
    return `<a class="tab${e.status === "expected" ? " expected" : ""}" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">
      <span class="t-when">${esc(when)}</span>
      <span class="t-title">${esc(e.title)}</span>
      <span class="t-where">${esc(typeShort(e, meta))}, ${esc(e.city)}</span>
      ${e.status === "expected" ? `<span class="t-flag">Expected. Date not announced yet</span>` : ""}
    </a>`;
  }).join("");
  return { title, sub, tabs };
}

// Credit the calendars a listing came from (Matthias, Dec 31, 2026: "make sure you credit the aggregator").
// Partners with a logo show it; every other aggregator source gets a named text credit.
const PARTNERS = [
  { match: "teamup.com/ksit1tbasszz1rc1t7", name: "Adam's SoCal Moto Calendar", url: "https://adamssportchief.com/pages/socal-events", logo: "/img/partner-adams-240.webp", w: 240, h: 95, cls: "adams" },
  { match: "rippin.app", name: "Rippin'", url: "https://rippin.app/motorcycle-meets/california/", logo: "/img/partner-rippin-320.webp", w: 320, h: 63, cls: "rippin" },
];
const AGG_NAMES = {
  "lightningcustoms.com": "LightningCustoms", "cyclefish.com": "CycleFish", "stateride.info": "StateRide",
  "californiamotorcyclerider.com": "California Motorcycle Rider", "d76riders.com": "District 76 Riders", "allevents.in": "allevents",
  "eventbrite.com": "Eventbrite", "popsnbangs.com": "Pops N Bangs", "americanrider.com": "American Rider", "sf.funcheap.com": "Funcheap SF",
  "allaircooled.com": "allaircooled", "riderplanet-usa.com": "RiderPlanet", "bikernation.biz": "Biker Nation", "carsandcoffeeevents.com": "Cars and Coffee Events",
  "advpulse.com": "ADV Pulse", "happeningnext.com": "HappeningNext",
};
function hostOf(u) { try { return new URL(u).hostname.replace(/^(www|live|ftp|mail|ns1)\./, ""); } catch { return ""; } }
function partnerCredit(ev) {
  const srcs = (ev.sources || []).filter((s) => s.url);
  let logos = PARTNERS.filter((p) => srcs.some((s) => s.url.includes(p.match)));
  // Adam's calendar comes first: when he has the listing, he's the source and Rippin' (which copies him) isn't credited (Matthias, Dec 31, 2026).
  const adams = logos.some((p) => p.cls === "adams");
  if (adams) logos = logos.filter((p) => p.cls !== "rippin");
  const seen = new Set(); const others = [];
  for (const s of srcs) {
    if (s.kind !== "aggregator" || PARTNERS.some((p) => s.url.includes(p.match))) continue;
    const h = hostOf(s.url); const name = AGG_NAMES[h] || h;
    if (!h || seen.has(name)) continue; seen.add(name);
    const u = safeUrl(s.url); if (u) others.push(`<a href="${esc(u)}" rel="noopener" target="_blank">${esc(name)}</a>`);
  }
  if (!logos.length && !others.length) return "";
  const logoHTML = logos.map((p) => `<a class="pc-logo pc-${p.cls}" href="${esc(p.url)}" rel="noopener" target="_blank"><img src="${esc(p.logo)}" alt="${esc(p.name)}" width="${p.w}" height="${p.h}" loading="lazy"></a>`).join("");
  const names = [...logos.map((p) => esc(p.name)), ...others];
  return `<p class="partner-credit"><span class="pc-label">Listed with help from ${names.join(", ")}</span>${logoHTML ? `<span class="pc-logos">${logoHTML}</span>` : ""}</p>`;
}

// ---------- the list-first home page (Matthias, Dec 31, 2026) ----------
// Ranges: "weekend" (Fri-Sun), "7" (today + 6), "30" (today + 29). Expected (undated) events stay out of these lists.
export function rangeBounds(range, today) {
  if (range === "weekend") { const { fri, sun } = weekendRange(today); return { from: fri < today ? today : fri, to: sun }; }
  return { from: today, to: addDays(today, (range === "30" ? 30 : 7) - 1) };
}
export function rangeLabel(range) { return range === "weekend" ? "This weekend" : range === "30" ? "Next 30 days" : "Next 7 days"; }
export function inRange(e, range, today) {
  if (e.status === "expected") return false;
  const { from, to } = rangeBounds(range, today);
  return e.start <= to && (e.end || e.start) >= from;
}
export function relDay(d, today) {
  const n = daysBetween(today, d);
  const base = `${dayName(d, true)} ${shortDate(d)}`;
  return n === 0 ? `Today, ${base}` : n === 1 ? `Tomorrow, ${base}` : base;
}
export function miles(a, b) {
  const R = 3958.8, toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function thumbUrl(e) {
  const u = safeUrl(e.flyer);
  return u && e.flyerVerified ? u : null;
}
export function cardHTML(e, meta, { today, loc = null, going = 0, day = null }) {
  const multi = e.end && e.end !== e.start;
  const when = e.startTime && (!multi || day === e.start) ? fmtTime(e.startTime) : multi ? `${shortDate(e.start)}–${shortDate(e.end)}` : "All day";
  const st = e.status === "cancelled" ? `<span class="badge bad">Cancelled</span>` : e.status === "postponed" ? `<span class="badge bad">Postponed</span>`
    : e.status === "changed" && statusNote(e, today) ? `<span class="badge chg">Changed</span>` : "";
  let far = "";
  if (loc && typeof e.lat === "number") { const mi = miles(loc, e); far = ` · ${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`; }
  const img = thumbUrl(e);
  return `<li><a class="ecard ${evClasses(e, meta, today)}" href="/e/${esc(e.id)}" data-id="${esc(e.id)}">
    ${img ? `<img class="c-thumb" src="${esc(img)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="c-thumb none" aria-hidden="true"><span>${esc(typeShort(e, meta))}</span></span>`}
    <span class="c-body">
      <span class="c-meta"><b>${esc(when)}</b> · ${esc(typeShort(e, meta))} · ${esc(e.city)}${esc(far)}</span>
      <span class="c-title">${esc(e.title)}</span>
      <span class="c-tags">${st}${e.grassroots ? `<span class="badge gr">Grassroots</span>` : ""}${going > 0 ? `<span class="badge go" data-going="${esc(e.id)}">${going} going</span>` : `<span class="badge go" data-going="${esc(e.id)}" hidden></span>`}</span>
    </span>
  </a></li>`;
}
// The list, grouped by day. A multi-day event shows on its first day in range only.
export function listHTML(events, meta, { range, today, loc = null, going = {} }) {
  const { from, to } = rangeBounds(range, today);
  const list = events.filter((e) => inRange(e, range, today)).sort(sortEvents);
  if (!list.length) return `<p class="empty">Nothing listed for ${esc(rangeLabel(range).toLowerCase())} yet. Know of something? <a href="/submit">Put it up</a>.</p>`;
  const byDay = new Map();
  for (const e of list) { const d = e.start < from ? from : e.start; if (!byDay.has(d)) byDay.set(d, []); byDay.get(d).push(e); }
  let out = "";
  for (const d of [...byDay.keys()].sort()) {
    if (d > to) continue;
    out += `<section class="lday"><h3>${esc(relDay(d, today))}</h3><ul class="ecards">${byDay.get(d).map((e) => cardHTML(e, meta, { today, loc, going: going[e.id] || 0, day: d })).join("")}</ul></section>`;
  }
  return out;
}
export function countsLine(events, today) {
  const n = (r) => events.filter((e) => inRange(e, r, today) && e.status !== "cancelled").length;
  const towns = new Set(events.filter((e) => inRange(e, "30", today)).map((e) => e.city)).size;
  return `${n("weekend")} this weekend · ${n("7")} in the next 7 days · ${n("30")} in the next 30 days, in ${towns} towns`;
}

// Weather on the event page: events in the next 7 days with a place on the map. ui.js fills it from /api/weather.
export function weatherSlot(ev, today) {
  if (typeof ev.lat !== "number" || ev.status === "cancelled" || ev.status === "expected") return "";
  const n = daysBetween(today, ev.start);
  if (n < 0 || n > 6) return "";
  const ride = ["run", "charity-run", "campout"].includes(ev.type);
  return `<p class="wx" data-wx data-lat="${ev.lat}" data-lng="${ev.lng}" data-date="${ev.start}" data-ride="${ride ? 1 : 0}" hidden></p>`;
}
