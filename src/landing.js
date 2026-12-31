// Server-drawn pages for search engines and the people they send: places, kinds, this weekend, one page per month,
// and the extras on /e/<id> pages. Everything comes from the same merged event list as the calendar.
import META from "../public/data/meta.json";
import {
  esc, addDays, covers, dayName, dateRangeText, fold, fmtTime, monthBounds, monthLabel, parseISO, rowHTML,
  safeUrl, igUrl, shortDate, shortWhen, toISO, typeLabel, weekendRange, TZ,
} from "../public/js/render.js";
import { head, masthead, footer, ASSET_V } from "./chrome.js";
import { PLACES, KINDS, MIN_COMBO } from "./pages.js";

const SITE = "https://motocal.co";
const OUTSIDE = new Set(["out-of-state", "baja", "elsewhere"]);
const bySlug = (list, slug) => list.find((x) => x.slug === slug) || null;
const town = (s) => fold(s).trim().replace(/, ca$/, "");
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// Each place as two sets, with the quick areas in meta.json spelled out.
const REACH = new Map(PLACES.map((p) => {
  const areas = (p.areas || []).map((id) => META.areas.find((a) => a.id === id)).filter(Boolean);
  return [p.slug, {
    regions: new Set([...(p.regions || []), ...areas.flatMap((a) => a.regions || [])]),
    towns: new Set([...(p.cities || []), ...areas.flatMap((a) => a.cities || [])].map(town)),
  }];
}));
const inPlace = (e, p) => { const r = REACH.get(p.slug); return !OUTSIDE.has(e.region) && (r.regions.has(e.region) || r.towns.has(town(e.city))); };
// A category is a set of event types, or (vans & buses) a tag.
const isKind = (e, k) => k.types.includes(e.type) || (k.tags || []).some((t) => (e.tags || []).includes(t));

// What's still to come, with cancelled ones left out. Worked out once per copy of the event list.
let memo = { events: null, today: "", up: null };
function upcoming(events, today) {
  if (memo.events !== events || memo.today !== today) {
    const up = events.filter((e) => (e.end || e.start) >= today && e.status !== "cancelled")
      .map((e) => ({ e, places: new Set(PLACES.filter((p) => inPlace(e, p)).map((p) => p.slug)), kinds: new Set(KINDS.filter((k) => isKind(e, k)).map((k) => k.slug)) }));
    memo = { events, today, up };
  }
  return memo.up;
}
const pick = (events, today, place, kind) => upcoming(events, today).filter((x) => (!place || x.places.has(place.slug)) && (!kind || x.kinds.has(kind.slug))).map((x) => x.e);

// ---------------------------------------------------------------- words
const cut = (s, n) => { if (s.length <= n) return s; const t = s.slice(0, n - 1); return `${t.slice(0, Math.max(t.lastIndexOf(" "), n - 30)).replace(/[\s,.;:]+$/, "")}…`; };
const fit = (parts, n) => parts.filter(Boolean).reduce((s, x) => (s && s.length + 1 + x.length > n ? s : s ? `${s} ${x}` : x), ""); // whole sentences only
const datedList = (list) => list.filter((e) => e.status !== "expected");
const yearsOf = (list) => { const y = datedList(list).map((e) => e.start.slice(0, 4)); return y.length ? (y[0] === y[y.length - 1] ? y[0] : `${y[0]}–${y[y.length - 1]}`) : ""; };
const span = (a, b) => { const A = parseISO(a), B = parseISO(b); return `${shortDate(a)}–${A.m === B.m ? B.d : shortDate(b)}, ${B.y}`; };

// ---------------------------------------------------------------- structured data
const ld = (...blocks) => blocks.filter(Boolean).map((b) => `<script type="application/ld+json">${JSON.stringify({ "@context": "https://schema.org", ...b }).replace(/</g, "\\u003c")}</script>\n`).join("");
const crumbsLD = (trail) => ({ "@type": "BreadcrumbList", itemListElement: trail.map(([name, path], i) => ({ "@type": "ListItem", position: i + 1, name, item: `${SITE}${path}` })) });
const listLD = (list) => list.length ? { "@type": "ItemList", itemListElement: list.slice(0, 50).map((e, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE}/e/${e.id}` })) } : null;

function offset(iso) { // "-08:00" or "-07:00", whichever Pacific time is on that day
  const p = new Intl.DateTimeFormat("en-US", { timeZone: TZ, timeZoneName: "longOffset" }).formatToParts(new Date(`${iso}T20:00:00Z`));
  return p.find((x) => x.type === "timeZoneName").value.replace("GMT", "") || "Z";
}
function stamp(iso, time, pacific) { return time ? `${iso}T${time}:00${pacific ? offset(iso) : ""}` : iso; }

// No end time on a one-day event: say nothing. A party that runs past midnight ends the next day.
function endOf(ev, pacific) {
  const day = ev.end || ev.start, oneDay = day === ev.start;
  if (!ev.endTime) return oneDay && ev.startTime ? undefined : day;
  return stamp(oneDay && ev.startTime && ev.endTime <= ev.startTime ? addDays(day, 1) : day, ev.endTime, pacific);
}

function postal(ev) {
  const out = { "@type": "PostalAddress" };
  const full = /^(.*?),\s*([^,]+),\s*([A-Z]{2})\s*(\d{5})?$/.exec(ev.address || "");
  const c = /^(.+?),\s*([A-Z]{2})$/.exec(ev.city || "");
  if (full) Object.assign(out, { streetAddress: full[1], addressLocality: full[2], addressRegion: full[3], postalCode: full[4] });
  else Object.assign(out, { streetAddress: ev.address || undefined, addressLocality: c ? c[1] : ev.city, addressRegion: c ? c[2] : ev.region === "baja" ? "Baja California" : OUTSIDE.has(ev.region) ? undefined : "CA" });
  out.addressCountry = ev.region === "baja" ? "MX" : /, (AB|BC|MB|NB|NS|ON|QC|SK)\b/.test(`${ev.address || ""}, ${ev.city}`) ? "CA" : "US";
  return out;
}

function eventLD(ev, description) {
  // Arizona and anywhere east keep their own clock, so leave the offset off there: no offset means local time.
  const pacific = ev.region !== "elsewhere" && !/, AZ$/.test(ev.city || "");
  const tickets = safeUrl(ev.ticketUrl), web = safeUrl(ev.website), flyer = safeUrl(ev.flyer);
  return {
    "@type": "Event", name: ev.title, url: `${SITE}/e/${ev.id}`, description,
    startDate: stamp(ev.start, ev.startTime, pacific),
    endDate: endOf(ev, pacific),
    eventStatus: `https://schema.org/${ev.status === "cancelled" ? "EventCancelled" : ev.status === "postponed" ? "EventPostponed" : "EventScheduled"}`,
    eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
    location: { "@type": "Place", name: ev.venue || ev.meetup || ev.city, address: postal(ev) },
    image: flyer ? [flyer] : undefined,
    isAccessibleForFree: ev.free ? true : undefined,
    offers: ev.free ? { "@type": "Offer", price: 0, priceCurrency: "USD", url: tickets || `${SITE}/e/${ev.id}` } : tickets ? { "@type": "Offer", url: tickets } : undefined,
    organizer: ev.organizer ? { "@type": "Organization", name: ev.organizer, url: web || (ev.organizerInstagram ? igUrl(ev.organizerInstagram) : undefined) } : undefined,
  };
}

// ---------------------------------------------------------------- shared bits of page
const crumb = (trail) => `<p class="crumb">${trail.map(([name, path], i) => i === trail.length - 1 ? `<span aria-current="page">${esc(name)}</span>` : `<a href="${path}">${esc(name)}</a>`).join(` <span aria-hidden="true">/</span> `)}</p>`;
const chips = (label, links) => links.length ? `<nav class="browse-chips" aria-label="${esc(label)}">${links.map(([name, path]) => `<a class="chip" href="${path}">${esc(name)}</a>`).join("")}</nav>` : "";
const rows = (list, today, showDate = true) => `<ul class="rows">${list.map((e) => rowHTML(e, META, { today, showDate })).join("")}</ul>`;

function byMonth(list, today) {
  const months = new Map();
  for (const e of list) { const m = (e.start < today ? today : e.start).slice(0, 7); if (!months.has(m)) months.set(m, []); months.get(m).push(e); }
  return [...months].sort((a, b) => a[0].localeCompare(b[0])).map(([m, l]) => `<section class="archive-month"><h2>${esc(monthLabel(m))}</h2>${rows(l, today)}</section>`).join("\n  ");
}

function shell({ title, description, path, noindex, trail, h1, intro, chipsHTML = "", body, foot = "", list }) {
  return `${head({ title, description: cut(description, 165), path, noindex, extra: ld(crumbsLD(trail), listLD(list)) })}
<body class="page-browse">
${masthead("")}
<main id="main" class="wrap">
  ${crumb(trail)}
  <div class="page-head">
    <h1>${esc(h1)}</h1>
    ${intro}
  </div>
  ${chipsHTML}
  ${body}
  ${foot}
</main>
${footer()}
<script type="module" src="/js/event.js?v=${ASSET_V}"></script>
</body>
</html>`;
}

const putItUp = `Know one we're missing? <a href="/submit">Put it up</a>.`;

// ---------------------------------------------------------------- a place, a kind, or both
// SoCal pages credit Adam's SoCal Moto Calendar, where many of their listings come from (Matthias, Dec 31, 2026).
const SOCAL = new Set(["los-angeles", "orange-county", "inland-empire", "san-diego", "southern-california"]);
const ADAM_STRIP = `<a class="adam-strip" href="https://adamssportchief.com/pages/socal-events" rel="noopener" target="_blank">
      <img src="/img/partner-adams-240.webp" alt="" width="240" height="95" loading="lazy">
      <span><b>SoCal via Adam's Sport Chief.</b> Many of these come from Adam's SoCal Moto Calendar. See his map for even more rides and meets.</span></a>`;

export function browsePage(events, today, slug, sub) {
  const place = bySlug(PLACES, slug), kind = place ? (sub ? bySlug(KINDS, sub) : null) : bySlug(KINDS, slug);
  if ((!place && !kind) || (sub && !(place && kind))) return null;
  const all = pick(events, today, place, kind);
  const list = place ? all : all.filter((e) => !OUTSIDE.has(e.region));
  const far = place ? [] : all.filter((e) => OUTSIDE.has(e.region));
  const noun = kind ? kind.noun : "motorcycle events";
  const h1 = `${place ? place.label : "California"} ${noun}`;
  const years = yearsOf(list);
  const path = `/${slug}${sub ? `/${sub}` : ""}`;
  const next = datedList(list).find((e) => e.start >= today) || datedList(list)[0];
  const count = datedList(list).length;
  const about = !place ? kind.intro : kind ? `${kind.label} in ${place.where}.` : `Rides, bike nights, swap meets, shows and rallies in ${place.where}.`;
  const tally = next ? `${count} coming up.` : "Nothing on the books right now.";
  const trail = [["Moto Cal", "/"], ["Browse", "/events"], ...(place ? [[place.label, `/${place.slug}`]] : []), ...(kind ? [[kind.label, path]] : [])];
  const up = upcoming(events, today);
  const size = (p, k) => up.reduce((n, x) => n + (x.places.has(p.slug) && x.kinds.has(k.slug) ? 1 : 0), 0);
  const links = place && !kind ? KINDS.filter((k) => size(place, k) >= MIN_COMBO).map((k) => [k.label, `/${place.slug}/${k.slug}`])
    : kind && !place ? PLACES.filter((p) => size(p, kind) >= MIN_COMBO).map((p) => [p.label, `/${p.slug}/${kind.slug}`])
    : [[`All ${place.label} events`, `/${place.slug}`], [`All California ${kind.label.toLowerCase()}`, `/${kind.slug}`]];
  // The same filter on the calendar, the map and the feed. Places picked by town (Orange County) have no filter to match.
  const q = new URLSearchParams();
  if (kind && kind.types.length) q.set("type", kind.types.join(","));
  if (kind && kind.tags) q.set("tags", kind.tags.join(","));
  if (place && place.areas) q.set("area", place.areas.join(","));
  if (place && place.regions) q.set("region", place.regions.join(","));
  const qs = q.toString().replace(/%2C/g, ",");
  const tools = place && place.cities ? "" : `<a href="/?${esc(qs)}&amp;view=map">See them on the map</a> or <a href="webcal://motocal.co/feed.ics?${esc(qs)}">subscribe to just these</a> in your calendar app. `;
  return shell({
    title: years ? `${h1}, ${years}` : h1, path, h1, trail, list,
    description: fit([`${h1}${years ? ` for ${years}` : ""}${next ? `: ${count} coming up` : ""}.`, next && `Next: ${next.title}, ${shortWhen(next)}, ${next.city}.`, !place && kind.intro, "Dates, times and flyers."], 165),
    noindex: !!(place && kind) && list.length < MIN_COMBO,
    intro: `<p>${esc(about)}</p>
    <p class="tally">${esc(tally)}${next ? ` Next: <a href="/e/${esc(next.id)}">${esc(next.title)}</a>, ${esc(shortWhen(next))} in ${esc(next.city)}.` : ` ${putItUp}`}</p>${place && SOCAL.has(place.slug) ? ADAM_STRIP : ""}`,
    chipsHTML: chips(place && !kind ? `Kinds of events in ${place.inThe || place.label}` : kind && !place ? `${kind.label} by place` : "Wider", links),
    body: byMonth(list, today) + (far.length ? `\n  <section class="archive-month far"><h2>Outside California</h2>${rows(far, today)}</section>` : ""),
    foot: `<p class="browse-foot">${tools}${putItUp}</p>`,
  });
}

// ---------------------------------------------------------------- this weekend
export function weekendPage(events, today) {
  const { fri, sun } = weekendRange(today);
  const up = upcoming(events, today).map((x) => x.e);
  const within = (a, b) => up.filter((e) => e.start <= b && (e.end || e.start) >= a);
  const now = within(fri, sun), home = now.filter((e) => !OUTSIDE.has(e.region)), far = now.filter((e) => OUTSIDE.has(e.region));
  const fri2 = addDays(fri, 7), sun2 = addDays(sun, 7);
  const later = within(fri2, sun2).filter((e) => !OUTSIDE.has(e.region) && !home.includes(e));
  const days = [0, 1, 2].map((i) => addDays(fri, i)).filter((d) => d >= today);
  const seen = new Set();
  const body = days.map((d) => {
    const list = home.filter((e) => covers(e, d) && !seen.has(e.id));
    list.forEach((e) => seen.add(e.id));
    return `<section class="archive-month"><h2>${esc(`${dayName(d)}, ${shortDate(d)}`)}</h2>${list.length ? rows(list, today, false) : `<p class="empty">Nothing on the calendar for this day yet.</p>`}</section>`;
  }).join("\n  ");
  const n = home.length;
  return shell({
    title: `California motorcycle events this weekend, ${span(fri, sun)}`, path: "/this-weekend", h1: "California motorcycle events this weekend",
    trail: [["Moto Cal", "/"], ["Browse", "/events"], ["This weekend", "/this-weekend"]], list: home,
    description: `${n ? `${plural(n, "motorcycle event")} in California this weekend` : "Motorcycle events in California this weekend"}, ${span(fri, sun)}: rides, swap meets, bike nights and shows, with times, places and flyers.`,
    intro: `<p>${esc(`${dayName(fri)}, ${shortDate(fri)} to ${dayName(sun)}, ${shortDate(sun)}.`)} ${n ? esc(`${plural(n, "thing")} to ride to.`) : putItUp}</p>`,
    chipsHTML: chips("By place", PLACES.map((p) => [p.label, `/${p.slug}`])),
    body: body + (far.length ? `\n  <section class="archive-month far"><h2>Outside California</h2>${rows(far, today)}</section>` : "")
      + (later.length ? `\n  <section class="archive-month"><h2>${esc(`Next weekend, ${span(fri2, sun2).replace(/, \d{4}$/, "")}`)}</h2>${rows(later, today)}</section>` : ""),
    foot: `<p class="browse-foot">${putItUp}</p>`,
  });
}

// ---------------------------------------------------------------- months, past and coming
function monthsOf(events) {
  const real = events.filter((e) => e.status !== "expected");
  if (!real.length) return [];
  const from = real[0].start.slice(0, 7), to = real.reduce((m, e) => (e.start > m ? e.start : m), "").slice(0, 7);
  const out = [];
  for (let m = from; m <= to && out.length < 120; m = shift(m, 1)) out.push(m);
  return out;
}
const shift = (ym, n) => { const [y, m] = ym.split("-").map(Number); return toISO(y, m + n, 1).slice(0, 7); };

export function monthPage(events, today, ym) {
  const months = monthsOf(events);
  if (!months.includes(ym)) return null;
  const { first, last } = monthBounds(ym);
  const all = events.filter((e) => e.start <= last && (e.end || e.start) >= first);
  const home = all.filter((e) => !OUTSIDE.has(e.region)), far = all.filter((e) => OUTSIDE.has(e.region));
  const past = last < today, name = monthLabel(ym), n = datedList(home).filter((e) => e.status !== "cancelled").length;
  const near = [shift(ym, -1), shift(ym, 1)].filter((m) => months.includes(m)).map((m) => [monthLabel(m), `/events/${m}`]);
  return shell({
    title: `California motorcycle events in ${name}`, path: `/events/${ym}`, h1: `California motorcycle events, ${name}`,
    trail: [["Moto Cal", "/"], ["Browse", "/events"], [name, `/events/${ym}`]], list: home, noindex: !all.length,
    description: `${n ? plural(n, "motorcycle event") : "Motorcycle events"} in California in ${name}: rides, swap meets, bike nights, shows and rallies, with dates, towns and flyers.`,
    intro: `<p>${past ? `What happened in ${esc(name)}. Good for knowing when the annual ones come around.` : `Every ride, swap, show, bike night and rally on the calendar for ${esc(name)}.`} <a href="/?m=${ym}">Open this month on the calendar</a>.</p>`,
    chipsHTML: chips("Other months", near),
    body: (home.length ? `<section class="archive-month"><h2>In California</h2>${rows(home, today)}</section>` : `<p class="empty">Nothing on the calendar for this month yet.</p>`)
      + (far.length ? `\n  <section class="archive-month far"><h2>Outside California</h2>${rows(far, today)}</section>` : ""),
    foot: `<p class="browse-foot">${putItUp}</p>`,
  });
}

// ---------------------------------------------------------------- the index of all of it
export function hubPage(events, today) {
  const up = upcoming(events, today);
  // the same count the page itself gives: in California, with a date announced
  const n = (key, slug) => up.reduce((c, x) => c + (x[key].has(slug) && x.e.status !== "expected" && !OUTSIDE.has(x.e.region) ? 1 : 0), 0);
  const item = (name, path, count) => `<li><a href="${path}">${esc(name)}</a>${count == null ? "" : ` <span class="n">${count}</span>`}</li>`;
  const months = monthsOf(events), cur = today.slice(0, 7);
  return shell({
    title: "Browse California motorcycle events by place, kind and month", path: "/events", h1: "Browse motorcycle events",
    trail: [["Moto Cal", "/"], ["Browse", "/events"]], list: [],
    description: "California motorcycle events by place, by kind and by month: Bay Area, Sacramento, Los Angeles, Orange County, San Diego and more, plus swap meets, bike nights, rides, shows and rallies.",
    intro: `<p>Everything on the calendar, sorted the way you'd ask for it. The numbers are what's coming up.</p>`,
    body: `<div class="browse-cols">
    <section><h2>When</h2><ul class="browse-list">${item("This weekend", "/this-weekend")}${months.filter((m) => m >= cur).map((m) => item(monthLabel(m), `/events/${m}`)).join("")}</ul></section>
    <section><h2>Where</h2><ul class="browse-list">${PLACES.map((p) => item(p.label, `/${p.slug}`, n("places", p.slug))).join("")}</ul></section>
    <section><h2>What</h2><ul class="browse-list">${KINDS.map((k) => item(k.label, `/${k.slug}`, n("kinds", k.slug))).join("")}</ul></section>
    <section><h2>Already happened</h2><ul class="browse-list">${months.filter((m) => m < cur).reverse().map((m) => item(monthLabel(m), `/events/${m}`)).join("")}${item("All past events", "/archive")}</ul></section>
  </div>`,
  });
}

// ---------------------------------------------------------------- /e/<id>: the head, the trail and what else is on
const homePlace = (e) => (OUTSIDE.has(e.region) ? null : ["orange-county", "bay-area", "sacramento", "los-angeles", "inland-empire", "san-diego", "central-valley", "central-coast", "northern-california"]
  .map((s) => bySlug(PLACES, s)).find((p) => inPlace(e, p)) || null);

export function eventHead(ev, noindex) {
  const c = ev.city && !/[(]/.test(ev.city) && !fold(ev.title).includes(town(ev.city).replace(/, [a-z]{2}$/, "")) ? ` in ${ev.city}` : "";
  const day = ev.end && ev.end !== ev.start ? span(ev.start, ev.end) : `${shortDate(ev.start)}, ${ev.start.slice(0, 4)}`;
  const when = `${dateRangeText(ev)}${ev.startTime ? `, ${fmtTime(ev.startTime)}` : ""}`;
  const description = `${when} in ${ev.city}. ${typeLabel(ev, META)}.${ev.summary ? ` ${ev.summary}` : ""}`;
  const place = homePlace(ev);
  const trail = [["Moto Cal", "/"], place ? [`${place.label} events`, `/${place.slug}`] : [monthLabel(ev.start.slice(0, 7)), `/events/${ev.start.slice(0, 7)}`], [ev.title, `/e/${ev.id}`]];
  return head({
    title: ev.status === "expected" ? ev.title : `${ev.title}, ${day}${c}`, description: cut(description, 200), path: `/e/${ev.id}`, noindex,
    extra: ld(eventLD(ev, ev.summary || description), crumbsLD(trail)),
  });
}

export function eventCrumb(ev) {
  const month = ev.start.slice(0, 7), place = homePlace(ev), kind = KINDS.find((k) => isKind(ev, k));
  return `<p class="crumb"><a href="/?m=${esc(month)}">Back to ${esc(monthLabel(month))}</a>${place ? ` <span aria-hidden="true">/</span> <a href="/${place.slug}">${esc(place.label)}</a>` : ""}${kind ? ` <span aria-hidden="true">/</span> <a href="/${kind.slug}">${esc(kind.label)}</a>` : ""}</p>`;
}

export function eventMore(ev, events, today) {
  const up = upcoming(events, today), place = homePlace(ev), kind = KINDS.find((k) => isKind(ev, k));
  const same = ev.series ? up.filter((x) => x.e.series === ev.series && x.e.id !== ev.id).map((x) => x.e) : [];
  const after = ev.start < today ? today : ev.start;
  const near = place ? up.filter((x) => x.places.has(place.slug) && x.e.id !== ev.id && x.e.start >= after && !(ev.series && x.e.series === ev.series)).map((x) => x.e).slice(0, 5) : [];
  const links = [["This weekend", "/this-weekend"], ...(place && near.length ? [] : place ? [[`${place.label} events`, `/${place.slug}`]] : []), ...(kind ? [[kind.label, `/${kind.slug}`]] : []), [monthLabel(ev.start.slice(0, 7)), `/events/${ev.start.slice(0, 7)}`]];
  return `<aside class="more-like" aria-label="More events">
    ${same.length ? `<section><h2>${(ev.end || ev.start) < today ? "Next ones" : "Other dates"}</h2>${rows(same.slice(0, 6), today)}</section>` : ""}
    ${near.length ? `<section><h2>Also in ${esc(place.inThe || place.label)}</h2>${rows(near, today)}<p class="browse-foot"><a href="/${place.slug}">All ${esc(place.label)} motorcycle events</a></p></section>` : ""}
    ${chips("Keep looking", links)}
  </aside>`;
}

// ---------------------------------------------------------------- what goes in the sitemap
export function browseURLs(events, today) {
  const checked = (list) => list.reduce((m, e) => ((e.lastVerified || "") > m ? e.lastVerified : m), "");
  const up = upcoming(events, today).map((x) => x.e);
  const out = [["/this-weekend", checked(up)], ["/events", checked(up)]];
  for (const p of [...PLACES, ...KINDS]) out.push([`/${p.slug}`, checked(pick(events, today, bySlug(PLACES, p.slug), bySlug(KINDS, p.slug)))]);
  for (const p of PLACES) for (const k of KINDS) { const l = pick(events, today, p, k); if (l.length >= MIN_COMBO) out.push([`/${p.slug}/${k.slug}`, checked(l)]); }
  for (const m of monthsOf(events)) { const l = events.filter((e) => e.start.startsWith(m)); if (l.length) out.push([`/events/${m}`, checked(l)]); }
  return out;
}
