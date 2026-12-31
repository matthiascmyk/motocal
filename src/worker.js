// Moto Cal Worker: serves the static site from ./public and handles the dynamic bits:
//   GET  /api/events     merged event list (public/data/events.json + approved submissions)
//   POST /api/submit     public event submissions -> D1 (wait for review unless trusted)
//   POST /api/report     "report a problem" / removal requests
//   GET  /api/status     queue counts and removed ids (read by the daily scout)
//   *    /api/admin/...  review queue and backups (needs the ADMIN_PASSWORD secret)
// Also: a weekly database backup into the BACKUPS KV namespace (Sundays, on the daily cron).
//   GET  /e/<id>         shareable event page;  /e/<id>.ics  one-event calendar file
//   GET  /feed.ics       subscribable calendar feed, same filters as the site
//   GET  /api/chat/info  Peanut Gallery: on/off and how many are in;  /api/chat/ws  the room's WebSocket
//   GET  /               the home page, with this weekend and this month already drawn in
//   GET  /this-weekend, /events, /events/<month>, /bay-area, /swap-meets, /bay-area/swap-meets ...  browse pages (src/landing.js)
//   http:// and www. go to https://motocal.co
//   GET  /board          the message board page;  /api/board/*  its API (src/board.js);  /bp/<id>  board photos
import META from "../public/data/meta.json";
import {
  esc, todayPacific, addDays, daysBetween, readFilters, matches, filterSummary, sortEvents,
  eventDetailHTML, monthLabel, shortWhen, safeUrl, TZ, monthGridHTML, dayListHTML, weekendFlyer, listHTML, countsLine,
} from "../public/js/render.js";
import { masthead, footer, signupHTML, ASSET_V } from "./chrome.js";
import { extrasApi, serveFlyer, extrasAdmin, embedPage, overlays, applyOverlays } from "./extras.js";
import { browsePage, weekendPage, monthPage, hubPage, eventHead, eventCrumb, eventMore, browseURLs } from "./landing.js";
export { PeanutGallery } from "./gallery.js";
export { Passwords } from "./auth.js";
import { boardApi, boardAdmin, boardDaily, servePhoto, ensureSchema, BOARD_BACKUP_TABLES } from "./board.js";

const SITE = "https://motocal.co";
const TYPES = new Set(META.types.map((t) => t.id));
const REGIONS = new Set(META.regions.map((r) => r.id));
const TAGS = new Set(META.tags.map((t) => t.id));
const BASE_HEADERS = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "strict-origin-when-cross-origin",
  "permissions-policy": "geolocation=(), camera=(), microphone=()",
};
const CSP = [
  "default-src 'self'",
  "script-src 'self' https://static.cloudflareinsights.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https:",
  "font-src 'self'",
  "connect-src 'self' wss://motocal.co wss://www.motocal.co https://cloudflareinsights.com",
  "frame-src https://www.instagram.com",
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join("; ");

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...BASE_HEADERS, ...extra },
  });
}
function html(body, status = 200, extra = {}) {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", "content-security-policy": CSP, ...BASE_HEADERS, ...extra },
  });
}
const bad = (msg, status = 400) => json({ ok: false, error: msg }, status);

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const p = url.pathname;
    const moved = canonicalURL(request, url);
    if (moved) return new Response(null, { status: 301, headers: { location: moved, "cache-control": "public, max-age=3600" } });
    try {
      if (p === "/api/events" && request.method === "GET") return json(await loadEvents(env, url), 200, { "cache-control": "public, max-age=60" });
      if (p === "/api/submit" && request.method === "POST") return await submit(request, env);
      if (p === "/api/report" && request.method === "POST") return await report(request, env, url);
      if (p === "/api/status" && request.method === "GET") return await status(env);
      if (p === "/api/edits" && request.method === "GET") return await publicEdits(env);
      if (p.startsWith("/api/chat/")) return await chat(request, env, p.slice("/api/chat/".length));
      if (p.startsWith("/api/board/")) {
        return await boardApi(request, env, ctx, p.slice("/api/board/".length), {
          json, bad, ipHash, who: (r) => chatWho(r, env), sameOrigin, eventsById: async (id) => (await loadEvents(env, url)).events.find((e) => e.id === id) || null,
          events: async () => (await loadEvents(env, url)).events,
        });
      }
      const ex = /^\/api\/(going|weather|flyer|claim|subscribe)$/.exec(p);
      if (ex) return await extrasApi(request, env, url, ex[1], { json, bad, ipHash, sameOrigin, loadEvents: () => loadEvents(env, url) });
      if (p.startsWith("/api/admin/")) return await admin(request, env, url, p.slice("/api/admin/".length));
      if (p.startsWith("/api/")) return bad("Not found.", 404);
      if (p === "/feed.ics") return await feed(env, url);
      if (p === "/board" || p === "/board/") return await boardPage(env, url);
      const bp = /^\/bp\/([a-z2-9]{16})$/.exec(p);
      if (bp) return await servePhoto(request, env, ctx, bp[1]);
      if (p === "/sitemap.xml") return await sitemap(env, url);
      const fu = /^\/fu\/([a-f0-9]{16})$/.exec(p);
      if (fu) return await serveFlyer(env, fu[1]);
      if (p === "/embed" || p === "/embed/") {
        const { events } = await loadEvents(env, url);
        return new Response(embedPage(events, url, SITE), { headers: { "content-type": "text/html; charset=utf-8", ...BASE_HEADERS,
          "content-security-policy": CSP.replace("frame-ancestors 'none'", "frame-ancestors *"), "cache-control": "public, max-age=300" } });
      }
      const m = /^\/e\/([a-z0-9][a-z0-9-]{1,140})(\.ics)?\/?$/.exec(p);
      if (m) return await eventPage(env, url, m[1], !!m[2]);
      if (request.method === "GET" || request.method === "HEAD") {
        if (p === "/") return await homePage(request, env, ctx, url);
        const b = /^\/([a-z-]+)(?:\/([a-z0-9-]+))?\/?$/.exec(p);
        if (b && !PLAIN_PAGES.has(b[1])) return await browse(env, ctx, url, b[1], b[2] || null);
      }
      return env.ASSETS.fetch(request);
    } catch (err) {
      console.error("worker error", p, err && err.stack || err);
      if (p.startsWith("/api/")) return bad("Something broke on our end. Try again in a minute.", 500);
      return html("<!doctype html><title>Moto Cal</title><p>Something broke on our end. Try again in a minute.</p>", 500);
    }
  },

  // Daily: forget submitter emails 12 months after their event (privacy promise on the submit page).
  async scheduled(event, env, ctx) {
    if (!env.DB) return;
    ctx.waitUntil(boardDaily(env).catch((err) => console.error("board daily", err)));
    // Sundays: back up the database too (folded into the daily cron to keep the account's cron count low).
    if (new Date(event.scheduledTime).getUTCDay() === 0) ctx.waitUntil(backup(env));
    const cutoff = addDays(todayPacific(), -365);
    const { results } = await env.DB.prepare("SELECT id, dates FROM submissions WHERE email != '[deleted]' AND created_at < ?").bind(cutoff + "T00:00:00Z").all();
    for (const r of results) {
      const d = parse(r.dates, {});
      if ((d.end || d.start || "9999") < cutoff) await env.DB.prepare("UPDATE submissions SET email = '[deleted]' WHERE id = ?").bind(r.id).run();
    }
  },
};

// ---------------------------------------------------------------- one address for every page
// http:// and www. used to serve their own copy of the site. Pages go to https://motocal.co; the API and the
// calendar feeds answer where they're asked, so open tabs and subscribed calendars keep working.
// Cloudflare's cf-visitor header says which scheme the visitor used; it isn't there in local development.
function canonicalURL(request, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return null;
  if (url.pathname.startsWith("/api/") || url.pathname.endsWith(".ics")) return null;
  const plain = /"scheme":\s*"http"/.test(request.headers.get("cf-visitor") || "");
  if (url.hostname !== "www.motocal.co" && !(plain && url.hostname === "motocal.co")) return null;
  return `${SITE}${url.pathname}${url.search}`;
}

// Drawn pages are kept at the edge for two minutes, so a busy day doesn't redraw them for every visitor.
const PAGE_SECONDS = 120;
async function keep(ctx, path, draw) {
  const key = new Request(`${SITE}/__drawn${path}?v=${ASSET_V}&d=${todayPacific()}`);
  const store = typeof caches !== "undefined" ? caches.default : null;
  const hit = store && await store.match(key).catch(() => null);
  if (hit) return await hit.text();
  const body = await draw();
  if (body && store) ctx.waitUntil(store.put(key, new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": `public, max-age=${PAGE_SECONDS}` } })).catch(() => {}));
  return body;
}

// ---------------------------------------------------------------- the home page
// public/index.html is the shell. The Worker fills its <!--slot--> marks so the events are in the page itself, for search
// engines and slow phones; calendar.js redraws the same markup once it has fresh data. Anything wrong here serves the plain shell.
async function homePage(request, env, ctx, url) {
  try {
    const body = await keep(ctx, "/", async () => {
      const [res, { events }] = await Promise.all([env.ASSETS.fetch(new Request(new URL("/", url.origin))), loadEvents(env, url)]);
      if (!res.ok) throw new Error(`shell ${res.status}`);
      const today = todayPacific(), month = today.slice(0, 7);
      const slots = {
        "wo-title": "Next 7 days", "wo-counts": esc(countsLine(events, today)), list: listHTML(events, META, { range: "7", today }),
        "month-title": esc(monthLabel(month)),
      };
      return (await res.text()).replace(/<!--slot:([a-z-]+)-->[\s\S]*?<!--\/slot-->/g, (whole, name) => slots[name] || whole);
    });
    // "Near me" on the home page asks for location; every other page keeps it off.
    return html(body, 200, { "cache-control": "public, max-age=60", "permissions-policy": "geolocation=(self), camera=(), microphone=()" });
  } catch (err) {
    console.error("home page", err && err.stack || err);
    return env.ASSETS.fetch(request);
  }
}

// ---------------------------------------------------------------- browse pages
const PLAIN_PAGES = new Set(["about", "submit", "archive", "poster", "qr", "admin"]);
async function browse(env, ctx, url, slug, sub) {
  const path = `/${slug}${sub ? `/${sub}` : ""}`;
  const body = await keep(ctx, path, async () => {
    const { events } = await loadEvents(env, url);
    const today = todayPacific();
    if (slug === "this-weekend") return sub ? null : weekendPage(events, today);
    if (slug === "events") return sub ? monthPage(events, today, sub) : hubPage(events, today);
    return browsePage(events, today, slug, sub);
  });
  if (!body) return await notFound(env, url);
  if (url.pathname !== path) return new Response(null, { status: 301, headers: { location: `${path}${url.search}` } });
  return html(body, 200, { "cache-control": "public, max-age=60" });
}
async function notFound(env, url) {
  const nf = await env.ASSETS.fetch(new Request(new URL("/404.html", url.origin)));
  return html(await nf.text(), 404);
}

// ---------------------------------------------------------------- events
let cache = { at: 0, data: null };

async function loadEvents(env, url) {
  if (cache.data && Date.now() - cache.at < 30_000) return cache.data;
  const res = await env.ASSETS.fetch(new Request(new URL("/data/events.json", url.origin)));
  const base = await res.json();
  let events = base.events || [];
  let hidden = new Set();
  if (env.DB) {
    const [subs, reps, edits] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM submissions WHERE state = 'approved' AND merged = 0 ORDER BY created_at DESC LIMIT 500"),
      env.DB.prepare("SELECT DISTINCT event_id FROM reports WHERE state IN ('remove', 'removed')"),
      env.DB.prepare("SELECT * FROM edits"),
    ]);
    hidden = new Set(reps.results.map((r) => r.event_id));
    const replaced = new Set(events.flatMap((e) => e.replaces || []));
    events = events.concat(subs.results.map(submissionToEvent).filter((e) => e && !replaced.has(e.id)));
    events = applyEdits(events, edits.results);
    events = applyOverlays(events, await overlays(env), SITE);
  }
  events = events.filter((e) => !hidden.has(e.id)).sort(sortEvents);
  const data = { updated: base.updated, timezone: TZ, count: events.length, events };
  cache = { at: Date.now(), data };
  return data;
}

// Matthias's edits win over the scout's events.json and over submissions, field by field.
function applyEdits(events, rows) {
  const byId = new Map(events.map((e) => [e.id, e]));
  for (const r of rows) {
    const data = parse(r.data, {});
    const ev = byId.get(r.id);
    if (r.deleted) { byId.delete(r.id); continue; }
    if (ev) byId.set(r.id, { ...ev, ...data, editedByMatthias: Object.keys(data) });
    else if (r.created && data.title && data.start) byId.set(r.id, { ...BLANK_EVENT, ...data, id: r.id, editedByMatthias: Object.keys(data) });
  }
  return [...byId.values()];
}
const BLANK_EVENT = {
  series: null, tags: [], end: null, startTime: null, endTime: null, timeNote: null, venue: null, address: null, city: "",
  region: null, lat: null, lng: null, meetup: null, destination: null, admission: null, free: false, organizer: null,
  organizerInstagram: null, website: null, ticketUrl: null, flyer: null, instagramPost: null, summary: null, ageLimit: null,
  rainPlan: null, camping: null, status: "confirmed", statusNote: null, grassroots: false, sources: [{ label: "Added by Moto Cal", kind: "organizer" }],
};
// What Matthias can set from the site, and how each field is cleaned.
const EDIT_FIELDS = {
  title: "text", type: "text", tags: "list", start: "date", end: "date", startTime: "time", endTime: "time", timeNote: "text",
  venue: "text", address: "text", city: "text", region: "text", lat: "num", lng: "num", admission: "text", free: "bool",
  organizer: "text", organizerInstagram: "handle", website: "url", ticketUrl: "url", flyer: "url", instagramPost: "url",
  summary: "text", status: "text", statusNote: "text", grassroots: "bool", camping: "text", ageLimit: "text", rainPlan: "text",
};
function cleanEdit(input) {
  const out = {};
  for (const [k, kind] of Object.entries(EDIT_FIELDS)) {
    if (!(k in input)) continue;
    let v = input[k];
    if (v === "" || v === undefined) v = null;
    if (v === null) { out[k] = kind === "list" ? [] : kind === "bool" ? false : null; continue; }
    if (kind === "text") v = String(v).trim().slice(0, 2000) || null;
    else if (kind === "list") v = (Array.isArray(v) ? v : String(v).split(",")).map((x) => String(x).trim()).filter(Boolean).slice(0, 30);
    else if (kind === "date") { if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) throw new Error(`${k} has to be a date like 2027-01-08.`); }
    else if (kind === "time") { if (!/^\d{2}:\d{2}$/.test(v)) throw new Error(`${k} has to be a time like 18:00.`); }
    else if (kind === "num") { v = Number(v); if (!Number.isFinite(v)) throw new Error(`${k} has to be a number.`); }
    else if (kind === "bool") v = v === true || v === "true" || v === "on" || v === 1;
    else if (kind === "handle") v = String(v).trim().replace(/^@/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//, "").replace(/\/.*$/, "") || null;
    else if (kind === "url") { v = String(v).trim(); if (!/^https:\/\//.test(v)) throw new Error(`${k} has to start with https://`); }
    out[k] = v;
  }
  return out;
}
const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60);

function submissionToEvent(s) {
  const d = parse(s.dates, null);
  if (!d || !d.start) return null;
  const admission = s.admission || null;
  return {
    id: `sub-${s.id}`,
    series: null,
    title: s.title,
    type: s.type,
    tags: parse(s.tags, []),
    start: d.start,
    end: d.end || d.start,
    startTime: d.startTime || null,
    endTime: d.endTime || null,
    timeNote: d.timeNote || null,
    venue: s.venue || null,
    address: s.address || null,
    city: s.city,
    region: s.region || null,
    lat: typeof d.lat === "number" ? d.lat : null,
    lng: typeof d.lng === "number" ? d.lng : null,
    geo: typeof d.lat === "number" ? d.geo || "city" : null,
    meetup: d.meetup || null,
    destination: d.destination || null,
    admission,
    free: !!d.free || /^\s*(free|\$0\b)/i.test(admission || ""),
    organizer: s.organizer || null,
    organizerInstagram: s.organizer_instagram || null,
    website: s.website || null,
    ticketUrl: s.ticket_url || null,
    flyer: s.flyer_permission && s.flyer_url && !/instagram\.com/.test(s.flyer_url) ? s.flyer_url : null,
    instagramPost: s.flyer_url && /instagram\.com\/(p|reel)\//.test(s.flyer_url) ? s.flyer_url : null,
    summary: d.summary || s.description || null,
    ageLimit: d.ageLimit || null,
    rainPlan: null,
    camping: null,
    status: "confirmed",
    statusNote: null,
    grassroots: !!d.grassroots,
    credit: s.credit_opt_in ? s.instagram : null,
    sources: [{ url: s.website || null, label: s.is_organizer ? "Sent in by the organizer" : "Sent in by a rider", kind: "submission" }],
    lastVerified: (s.reviewed_at || s.created_at).slice(0, 10),
    verifiedVia: s.is_organizer ? "The organizer's submission" : "A reviewed submission",
  };
}

function parse(s, fallback) { try { return s ? JSON.parse(s) : fallback; } catch { return fallback; } }

// ---------------------------------------------------------------- submissions
const clean = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const handle = (v) => clean(v, 40).replace(/^@+/, "").replace(/^https?:\/\/(www\.)?instagram\.com\//i, "").replace(/\/.*$/, "");
const okHandle = (h) => /^[A-Za-z0-9._]{1,30}$/.test(h);
const okDate = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d + "T12:00:00Z"));
const okTime = (t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t);

async function ipHash(request) {
  const ip = request.headers.get("cf-connecting-ip") || "0.0.0.0";
  const data = new TextEncoder().encode(`${ip}|${todayPacific()}|motocal`);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return [...new Uint8Array(buf)].slice(0, 12).map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function readBody(request) {
  const type = request.headers.get("content-type") || "";
  if (type.includes("application/json")) return await request.json();
  const fd = await request.formData();
  const o = {};
  for (const [k, v] of fd) o[k] = k in o ? [].concat(o[k], v) : v;
  return o;
}

function sameOrigin(request) {
  const o = request.headers.get("origin");
  if (!o) return true; // some browsers omit it on same-origin POSTs
  try { const h = new URL(o).hostname; return h === new URL(request.url).hostname || h === "motocal.co" || h === "www.motocal.co" || h === "localhost" || h === "127.0.0.1"; } catch { return false; }
}

async function submit(request, env) {
  if (!env.DB) return bad("Submissions are offline right now.", 503);
  if (!sameOrigin(request)) return bad("Send this from motocal.co.", 403);
  let b;
  try { b = await readBody(request); } catch { return bad("That form didn't come through. Try again."); }
  if (clean(b.company, 100)) return json({ ok: true, state: "waiting" }); // honeypot: pretend it worked
  const loaded = Number(b.t || 0);
  if (loaded && Date.now() - loaded < 3000) return bad("That was fast. Give the form another look and send it again.");

  const today = todayPacific();
  const f = {
    title: clean(b.title, 120),
    type: clean(b.type, 30),
    start: clean(b.start, 10),
    end: clean(b.end, 10),
    startTime: clean(b.startTime, 5),
    endTime: clean(b.endTime, 5),
    city: clean(b.city, 60),
    region: clean(b.region, 30),
    venue: clean(b.venue, 120),
    address: clean(b.address, 200),
    meetup: clean(b.meetup, 160),
    destination: clean(b.destination, 160),
    admission: clean(b.admission, 120),
    organizer: clean(b.organizer, 120),
    organizerInstagram: handle(b.organizerInstagram),
    website: clean(b.website, 500),
    ticketUrl: clean(b.ticketUrl, 500),
    flyerUrl: clean(b.flyerUrl, 500),
    description: typeof b.description === "string" ? b.description.trim().slice(0, 600) : "",
    tags: [].concat(b.tags || []).map((t) => clean(t, 30)).filter((t) => TAGS.has(t)).slice(0, 12),
    email: clean(b.email, 200).toLowerCase(),
    instagram: handle(b.instagram),
    isOrganizer: b.isOrganizer === "on" || b.isOrganizer === true || b.isOrganizer === "1",
    flyerPermission: b.flyerPermission === "on" || b.flyerPermission === true || b.flyerPermission === "1",
    credit: b.credit === "on" || b.credit === true || b.credit === "1",
    free: b.free === "on" || b.free === true || b.free === "1",
    note: clean(b.note, 300),
  };
  const errors = {};
  if (f.title.length < 3) errors.title = "Give the event its name.";
  if (!TYPES.has(f.type)) errors.type = "Pick the closest type.";
  if (!okDate(f.start)) errors.start = "Add the date.";
  else if (f.start < addDays(today, -1)) errors.start = "That date has passed.";
  else if (f.start > addDays(today, 450)) errors.start = "That's more than a year out. Send it closer to the date.";
  if (f.end && (!okDate(f.end) || f.end < f.start)) errors.end = "The end date comes before the start.";
  else if (f.end && daysBetween(f.start, f.end) > 14) errors.end = "Events longer than two weeks need a note. Use the box at the bottom.";
  if (f.startTime && !okTime(f.startTime)) errors.startTime = "Use a time like 10:00.";
  if (f.endTime && !okTime(f.endTime)) errors.endTime = "Use a time like 16:00.";
  if (f.city.length < 2) errors.city = "Which town?";
  if (f.region && !REGIONS.has(f.region)) errors.region = "Pick a region from the list.";
  for (const k of ["website", "ticketUrl", "flyerUrl"]) if (f[k] && !safeUrl(f[k])) errors[k] = "That link doesn't look right. Paste the full address, starting with https://";
  if (f.organizerInstagram && !okHandle(f.organizerInstagram)) errors.organizerInstagram = "That handle doesn't look right.";
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(f.email)) errors.email = "Add an email so we can reach you about it.";
  // Instagram is optional (Matthias, Dec 9); if given, it has to look like a handle.
  if (f.instagram && !okHandle(f.instagram)) errors.instagram = "That doesn't look like an Instagram handle.";
  if (!f.instagram) f.credit = false; // nothing to credit
  if (Object.keys(errors).length) return json({ ok: false, error: "A few fields need a look.", fields: errors }, 400);

  const ip = await ipHash(request);
  const hourAgo = new Date(Date.now() - 3600e3).toISOString();
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE ip_hash = ? AND created_at > ?").bind(ip, hourAgo).first();
  if (recent && recent.n >= 6) return bad("That's a lot of events in an hour. Send the rest later, or DM @motocal69.", 429);

  const now = new Date().toISOString();
  const who = await env.DB.prepare("SELECT trusted FROM submitters WHERE email = ?").bind(f.email).first();
  const trusted = !!(who && who.trusted);
  const id = crypto.randomUUID().slice(0, 13).replace(/-/g, "");
  const dates = { start: f.start, end: f.end || f.start, startTime: f.startTime || null, endTime: f.endTime || null, meetup: f.meetup || null, destination: f.destination || null, free: f.free };
  if (trusted) Object.assign(dates, await geocode(f.city, f.region, f.address));

  await env.DB.batch([
    env.DB.prepare(`INSERT INTO submissions (id, created_at, state, title, type, dates, venue, city, region, address, admission, organizer, organizer_instagram, website, ticket_url, flyer_url, description, tags, email, instagram, is_organizer, flyer_permission, credit_opt_in, note, ip_hash, reviewed_at, review_note)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      id, now, trusted ? "approved" : "waiting", f.title, f.type, JSON.stringify(dates), f.venue || null, f.city, f.region || null, f.address || null,
      f.free && !f.admission ? "Free" : f.admission || null, f.organizer || null, f.organizerInstagram || null, f.website || null, f.ticketUrl || null, f.flyerUrl || null,
      f.description || null, JSON.stringify(f.tags), f.email, f.instagram, f.isOrganizer ? 1 : 0, f.flyerPermission ? 1 : 0, f.credit ? 1 : 0, f.note || null, ip,
      trusted ? now : null, trusted ? "auto: trusted submitter" : null),
    env.DB.prepare("INSERT INTO submitters (email, instagram, created_at) VALUES (?, ?, ?) ON CONFLICT(email) DO UPDATE SET instagram = COALESCE(excluded.instagram, submitters.instagram)").bind(f.email, f.instagram || null, now),
  ]);
  if (trusted) {
    await env.DB.prepare("UPDATE submitters SET approved_count = approved_count + 1 WHERE email = ?").bind(f.email).run();
    cache.at = 0;
  }
  return json({ ok: true, state: trusted ? "approved" : "waiting", id: trusted ? `sub-${id}` : null });
}

// ---------------------------------------------------------------- weekly backup
// Every table, as JSON, into KV under backup/<date>. Keeps the newest 12 (about three months);
// D1 Time Travel covers the last 30 days on top of that.
async function backup(env) {
  if (!env.BACKUPS) return;
  await ensureSchema(env);
  const tables = ["submissions", "submitters", "reports", "edits", ...BOARD_BACKUP_TABLES];
  const out = { at: new Date().toISOString(), tables: {} };
  for (const t of tables) out.tables[t] = (await env.DB.prepare(`SELECT * FROM ${t}`).all()).results;
  const key = `backup/${out.at.slice(0, 10)}`;
  await env.BACKUPS.put(key, JSON.stringify(out), { metadata: Object.fromEntries(tables.map((t) => [t, out.tables[t].length])) });
  const { keys } = await env.BACKUPS.list({ prefix: "backup/" });
  for (const k of keys.map((k) => k.name).sort().slice(0, -12)) await env.BACKUPS.delete(k);
}

// Finds the pin for an event: the exact spot when the street address is found (geo "exact"), else the town (geo "city").
async function geocode(city, region, address = null) {
  const country = region === "baja" ? "mx" : "us";
  const out = (q) => region === "baja" ? `${q}, Baja California` : region === "out-of-state" || region === "elsewhere" ? q : `${q}, California`;
  const ask = async (q) => {
    const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=3&countrycodes=${country}&q=${encodeURIComponent(q)}`;
    const r = await fetch(u, { headers: { "user-agent": "MotoCal/1.0 (+https://motocal.co)", referer: SITE }, signal: AbortSignal.timeout(4000) });
    return await r.json();
  };
  const round = (n, d) => Math.round(Number(n) * 10 ** d) / 10 ** d;
  const num = (/^\s*(\d+)\s/.exec(address || "") || [])[1];
  if (num) {
    try {
      const plain = address.replace(/,?\s*(suite|ste|unit|#)\.?\s*[\w-]+/i, "");
      const town = String(city || "").split(",")[0].trim();
      const q = plain.toLowerCase().includes(town.toLowerCase()) ? plain : `${plain}, ${out(town)}`;
      // Only a hit on that very house number counts. A street or a town would look exact and be wrong.
      const hit = (await ask(q)).find((h) => String((h.address || {}).house_number || "").split(/\D+/).includes(num));
      if (hit) return { lat: round(hit.lat, 5), lng: round(hit.lon, 5), geo: "exact" };
    } catch { /* fall back to the town */ }
  }
  try {
    const [hit] = await ask(out(city));
    return hit ? { lat: round(hit.lat, 3), lng: round(hit.lon, 3), geo: "city" } : {};
  } catch { return {}; }
}

// ---------------------------------------------------------------- reports
async function report(request, env, url) {
  if (!env.DB) return bad("Reports are offline right now.", 503);
  if (!sameOrigin(request)) return bad("Send this from motocal.co.", 403);
  let b;
  try { b = await readBody(request); } catch { return bad("That didn't come through. Try again."); }
  const eventId = clean(b.eventId, 150);
  const kind = ["wrong", "cancelled", "remove", "other"].includes(b.kind) ? b.kind : "other";
  const message = typeof b.message === "string" ? b.message.trim().slice(0, 1000) : "";
  const contact = clean(b.contact, 200);
  if (!/^[a-z0-9][a-z0-9-]{1,140}$/.test(eventId)) return bad("Which event? Reload the page and try again.");
  if (kind !== "remove" && message.length < 3) return bad("Tell us what's wrong in the details box.");
  const { events } = await loadEvents(env, url);
  if (!events.some((e) => e.id === eventId)) return bad("That event isn't on the calendar anymore.", 404);
  const ip = await ipHash(request);
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE ip_hash = ? AND created_at > ?").bind(ip, new Date(Date.now() - 3600e3).toISOString()).first();
  if (recent && recent.n >= 10) return bad("That's a lot of reports in an hour. Try again later.", 429);
  await env.DB.prepare("INSERT INTO reports (id, created_at, event_id, message, contact, state, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(crypto.randomUUID().replace(/-/g, "").slice(0, 16), new Date().toISOString(), eventId, `[${kind}] ${message}`.trim(), contact || null, kind === "remove" ? "remove" : "open", ip).run();
  if (kind === "remove") cache.at = 0;
  return json({ ok: true, hidden: kind === "remove" });
}

// Matthias's own edits, read-only, for the scout: it never overwrites a field he set.
async function publicEdits(env) {
  if (!env.DB) return json({ edits: [] });
  const { results } = await env.DB.prepare("SELECT id, data, created, deleted, updated_at FROM edits ORDER BY updated_at DESC").all();
  return json({ edits: results.map((r) => ({ id: r.id, created: !!r.created, deleted: !!r.deleted, updated: r.updated_at, fields: parse(r.data, {}) })) }, 200, { "cache-control": "no-store" });
}

async function status(env) {
  if (!env.DB) return json({ ok: false, error: "No database bound." }, 503);
  const [w, r, rem] = await env.DB.batch([
    env.DB.prepare("SELECT COUNT(*) AS n FROM submissions WHERE state = 'waiting'"),
    env.DB.prepare("SELECT COUNT(*) AS n FROM reports WHERE state IN ('open', 'remove')"),
    env.DB.prepare("SELECT event_id, state FROM reports WHERE state IN ('remove', 'removed')"),
  ]);
  return json({
    ok: true,
    waiting: w.results[0].n,
    openReports: r.results[0].n,
    pendingRemovals: rem.results.filter((x) => x.state === "remove").map((x) => x.event_id),
    removed: rem.results.filter((x) => x.state === "removed").map((x) => x.event_id),
  });
}

// ---------------------------------------------------------------- admin
async function admin(request, env, url, action) {
  if (!env.ADMIN_PASSWORD) return bad("The admin page is locked until an ADMIN_PASSWORD secret is set on the motocal Worker in Cloudflare.", 503);
  if (!env.DB) return bad("No database bound.", 503);
  const auth = request.headers.get("authorization") || "";
  const given = new TextEncoder().encode(auth.replace(/^Bearer\s+/i, ""));
  const want = new TextEncoder().encode(env.ADMIN_PASSWORD);
  const ok = given.byteLength === want.byteLength && crypto.subtle.timingSafeEqual(given, want);
  if (!ok) { await new Promise((r) => setTimeout(r, 600)); return bad("Wrong password.", 401); }
  const extra = await extrasAdmin(request, env, action, { json, bad, dropCache: () => { cache.at = 0; } });
  if (extra) return extra;

  if (action === "queue" && request.method === "GET") {
    const [waiting, recent, reports, trusted] = await env.DB.batch([
      env.DB.prepare("SELECT * FROM submissions WHERE state = 'waiting' ORDER BY created_at ASC LIMIT 200"),
      env.DB.prepare("SELECT id, title, state, reviewed_at, review_note, email, instagram FROM submissions WHERE state != 'waiting' ORDER BY reviewed_at DESC LIMIT 30"),
      env.DB.prepare("SELECT * FROM reports WHERE state IN ('open', 'remove') ORDER BY created_at ASC LIMIT 200"),
      env.DB.prepare("SELECT email, instagram, approved_count, trusted FROM submitters WHERE trusted = 1 OR approved_count > 0 ORDER BY approved_count DESC LIMIT 200"),
    ]);
    const { events } = await loadEvents(env, url);
    const titles = Object.fromEntries(events.map((e) => [e.id, `${e.title} (${shortWhen(e)})`]));
    return json({
      ok: true,
      waiting: waiting.results.map((s) => ({ ...s, dates: parse(s.dates, {}), tags: parse(s.tags, []) })),
      recent: recent.results,
      reports: reports.results.map((r) => ({ ...r, title: titles[r.event_id] || r.event_id })),
      submitters: trusted.results,
    });
  }

  if (action === "event" && request.method === "POST") {
    const body = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return bad("Send the event as JSON.");
    const now = new Date().toISOString();
    if (body.revert) { await env.DB.prepare("DELETE FROM edits WHERE id = ?").bind(String(body.id)).run(); cache.at = 0; return json({ ok: true, id: body.id }); }
    if (body.delete) {
      const { events: all } = await loadEvents(env, url);
      if (!all.some((e) => e.id === String(body.id))) return bad("That event isn't on the calendar.", 404);
      await env.DB.prepare("INSERT INTO edits (id, data, deleted, updated_at) VALUES (?, '{}', 1, ?) ON CONFLICT(id) DO UPDATE SET deleted = 1, updated_at = excluded.updated_at")
        .bind(String(body.id), now).run();
      cache.at = 0; return json({ ok: true, id: body.id, deleted: true });
    }
    let fields;
    try { fields = cleanEdit(body.fields || {}); } catch (err) { return bad(err.message); }
    const { events } = await loadEvents(env, url);
    const meta = META;
    if (fields.type && !meta.types.some((x) => x.id === fields.type)) return bad("Pick a type from the list.");
    if (fields.region && !meta.regions.some((x) => x.id === fields.region)) return bad("Pick a region from the list.");
    if (fields.status && !meta.statuses.some((x) => x.id === fields.status)) return bad("Pick a status from the list.");
    let id = body.id ? String(body.id) : null;
    const existing = id ? events.find((e) => e.id === id) : null;
    if (id && !existing) {
      const row = await env.DB.prepare("SELECT id FROM edits WHERE id = ?").bind(id).first();
      if (!row) return bad("That event isn't on the calendar anymore.", 404);
    }
    if (!id) {
      if (!fields.title || !fields.start || !fields.type || !fields.city) return bad("A new event needs a name, a start date, a type and a city.");
      id = `${slugify(fields.title)}-${fields.start}`;
      if (events.some((e) => e.id === id)) id = `${id}-${crypto.randomUUID().slice(0, 4)}`;
    }
    const merged = { ...(existing || {}), ...fields };
    if (merged.end && merged.start && merged.end < merged.start) return bad("The end date is before the start date.");
    if (!merged.end && merged.start) fields.end = merged.start;
    // Matthias vouches for any flyer he puts on: it counts as checked.
    if (("flyer" in fields && fields.flyer) || ("instagramPost" in fields && fields.instagramPost)) fields.flyerVerified = now.slice(0, 10);
    // Find the spot on the map when the place changed and no coordinates were given.
    if ((fields.city || fields.address) && !("lat" in fields) && merged.region) {
      const g = await geocode(merged.city, merged.region, merged.address);
      if (g.lat) Object.assign(fields, g);
    } else if (typeof fields.lat === "number") fields.geo = "exact"; // typed in by hand
    const prev = await env.DB.prepare("SELECT data, created FROM edits WHERE id = ?").bind(id).first();
    const data = { ...(prev ? parse(prev.data, {}) : {}), ...fields, lastVerified: now.slice(0, 10), verifiedVia: "Matthias" };
    await env.DB.prepare("INSERT INTO edits (id, data, created, deleted, updated_at) VALUES (?, ?, ?, 0, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data, deleted = 0, updated_at = excluded.updated_at")
      .bind(id, JSON.stringify(data), existing ? (prev ? prev.created : 0) : 1, now).run();
    cache.at = 0;
    return json({ ok: true, id });
  }
  if (action === "edits" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM edits ORDER BY updated_at DESC").all();
    return json({ ok: true, edits: results.map((r) => ({ ...r, data: parse(r.data, {}) })) });
  }
  if (action === "backups" && request.method === "GET") {
    if (!env.BACKUPS) return bad("No backup store bound.", 503);
    const { keys } = await env.BACKUPS.list({ prefix: "backup/" });
    return json({ ok: true, backups: keys.map((k) => ({ name: k.name, rows: k.metadata })) });
  }
  if (action === "backup" && request.method === "GET") {
    if (!env.BACKUPS) return bad("No backup store bound.", 503);
    const name = url.searchParams.get("name") || "";
    if (!/^backup\/\d{4}-\d{2}-\d{2}$/.test(name)) return bad("Which backup?");
    const body = await env.BACKUPS.get(name);
    if (!body) return bad("No such backup.", 404);
    return new Response(body, { headers: { "content-type": "application/json", "content-disposition": `attachment; filename="motocal-${name.slice(7)}.json"`, "cache-control": "no-store" } });
  }
  if (action === "backup-now" && request.method === "POST") { await backup(env); return json({ ok: true }); }
  if (action === "board") {
    const r = await boardAdmin(request, env, url);
    return json(r, r.ok ? 200 : 400);
  }
  if (action === "chat") {
    if (!env.GALLERY) return bad("The Peanut Gallery isn't set up on this Worker.", 503);
    const r = request.method === "POST"
      ? await gallery(env).fetch("https://gallery/admin/do", { method: "POST", headers: { "content-type": "application/json" }, body: await request.text() })
      : await gallery(env).fetch("https://gallery/admin/list");
    chatInfo.at = 0;
    return json(await r.json(), r.status);
  }

  if (request.method !== "POST") return bad("Not found.", 404);
  let b;
  try { b = await request.json(); } catch { return bad("Bad request."); }
  const now = new Date().toISOString();

  if (action === "submission") {
    const s = await env.DB.prepare("SELECT * FROM submissions WHERE id = ?").bind(String(b.id || "")).first();
    if (!s) return bad("That submission is gone.", 404);
    if (b.action === "reject") {
      await env.DB.prepare("UPDATE submissions SET state = 'rejected', reviewed_at = ?, review_note = ? WHERE id = ?").bind(now, clean(b.note, 300) || null, s.id).run();
      return json({ ok: true });
    }
    if (b.action !== "approve") return bad("Approve or reject?");
    const dates = parse(s.dates, {});
    const e = b.edits || {};
    if (TYPES.has(e.type)) s.type = e.type;
    if (REGIONS.has(e.region)) s.region = e.region;
    if (typeof e.title === "string" && e.title.trim().length >= 3) s.title = clean(e.title, 120);
    if (typeof e.summary === "string") dates.summary = e.summary.trim().slice(0, 400) || null;
    dates.grassroots = !!e.grassroots;
    if (typeof dates.lat !== "number") Object.assign(dates, await geocode(s.city, s.region, s.address));
    await env.DB.batch([
      env.DB.prepare("UPDATE submissions SET state = 'approved', reviewed_at = ?, review_note = ?, type = ?, region = ?, title = ?, dates = ? WHERE id = ?")
        .bind(now, clean(b.note, 300) || null, s.type, s.region, s.title, JSON.stringify(dates), s.id),
      env.DB.prepare("UPDATE submitters SET approved_count = approved_count + 1, trusted = CASE WHEN approved_count + 1 >= 3 THEN 1 ELSE trusted END WHERE email = ?").bind(s.email),
    ]);
    cache.at = 0;
    return json({ ok: true, id: `sub-${s.id}` });
  }

  if (action === "report") {
    const map = { close: "done", restore: "restored", remove: "removed" };
    const st = map[b.action];
    if (!st) return bad("Close, restore or remove?");
    const r = await env.DB.prepare("SELECT * FROM reports WHERE id = ?").bind(String(b.id || "")).first();
    if (!r) return bad("That report is gone.", 404);
    if (st === "restored") await env.DB.prepare("UPDATE reports SET state = 'restored' WHERE event_id = ? AND state = 'remove'").bind(r.event_id).run();
    else await env.DB.prepare("UPDATE reports SET state = ? WHERE id = ?").bind(st, r.id).run();
    cache.at = 0;
    return json({ ok: true });
  }

  if (action === "trust") {
    const email = clean(b.email, 200).toLowerCase();
    await env.DB.prepare("UPDATE submitters SET trusted = ? WHERE email = ?").bind(b.trusted ? 1 : 0, email).run();
    return json({ ok: true });
  }
  return bad("Not found.", 404);
}

// ---------------------------------------------------------------- Peanut Gallery (chat)
// The room itself is the PeanutGallery Durable Object in gallery.js; this just routes to it.
const gallery = (env) => env.GALLERY.get(env.GALLERY.idFromName("main"));
let chatInfo = { at: 0, data: null };

async function chat(request, env, action) {
  if (!env.GALLERY) return bad("The Peanut Gallery is offline.", 503);
  if (action === "info" && request.method === "GET") {
    if (!chatInfo.data || Date.now() - chatInfo.at > 10_000) {
      chatInfo = { at: Date.now(), data: await (await gallery(env).fetch("https://gallery/info")).json() };
    }
    return json(chatInfo.data);
  }
  if (action === "ws") {
    if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") return bad("Connect with a WebSocket.", 426);
    if (!sameOrigin(request)) return bad("Join from motocal.co.", 403);
    const headers = new Headers(request.headers);
    headers.set("x-who", await chatWho(request, env));
    return gallery(env).fetch("https://gallery/ws", { headers });
  }
  return bad("Not found.", 404);
}

// Who's who in the chat, for rate limits and bans (and the board's sign-in limits): a salted hash of the IP (the /64 block for IPv6,
// so a ban can't be dodged by hopping addresses inside one connection). Never shown or stored anywhere else.
async function chatWho(request, env) {
  let ip = request.headers.get("cf-connecting-ip") || "0.0.0.0";
  if (ip.includes(":")) ip = ip.split(":").slice(0, 4).join(":");
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${ip}|${env.CHAT_SALT || "motocal-peanut-gallery"}`));
  return [...new Uint8Array(buf)].slice(0, 16).map((b) => b.toString(16).padStart(2, "0")).join("");
}

// ---------------------------------------------------------------- the board page
// Static shell from public/board.html (built by scripts/build-pages.mjs); served here so it can allow
// "near me" (geolocation) for the Classifieds distance sort. Everything else on the site keeps it off.
async function boardPage(env, url) {
  const res = await env.ASSETS.fetch(new Request(new URL("/board", url.origin)));
  if (!res.ok) return res;
  return html(await res.text(), 200, { "permissions-policy": "geolocation=(self), camera=(), microphone=()", "cache-control": "public, max-age=60" });
}

// ---------------------------------------------------------------- event pages
async function eventPage(env, url, id, ics) {
  const { events } = await loadEvents(env, url);
  const ev = events.find((e) => e.id === id);
  if (!ev) {
    // A listing that moved to a new id (formerIds) or a merged submission (replaces) keeps its old address working.
    const now = events.find((e) => (e.formerIds || []).includes(id) || (e.replaces || []).includes(id));
    if (now) return new Response(null, { status: 301, headers: { location: `${SITE}/e/${now.id}${ics ? ".ics" : ""}${url.search}`, "cache-control": "public, max-age=3600" } });
    return await notFound(env, url);
  }
  if (ics) {
    return new Response(calendar([ev], ev.title), {
      headers: { "content-type": "text/calendar; charset=utf-8", "content-disposition": `attachment; filename="${id}.ics"`, ...BASE_HEADERS },
    });
  }
  const today = todayPacific();
  const page = `${eventHead(ev, ev.status === "expected")}
<body class="page-event">
${masthead("calendar")}
<main id="main" class="wrap narrow">
  ${eventCrumb(ev)}
  ${eventDetailHTML(ev, META, { siteUrl: SITE, today, page: true })}
  ${eventMore(ev, events, today)}
  ${signupHTML("event")}
</main>
${footer()}
<script type="module" src="/js/event.js?v=${ASSET_V}"></script>
</body>
</html>`;
  return html(page, 200, { "cache-control": "public, max-age=120" });
}

async function sitemap(env, url) {
  const { events } = await loadEvents(env, url);
  const today = todayPacific(), from = addDays(today, -400);
  // lastmod is the day the listing was last checked, which is printed on the page
  const urls = [["/", today], ...browseURLs(events, today), ...["/board", "/submit", "/about", "/archive", "/poster"].map((u) => [u, ""]),
    ...events.filter((e) => e.status !== "expected" && (e.end || e.start) >= from).map((e) => [`/e/${e.id}`, e.lastVerified || ""])];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([u, d]) => `<url><loc>${esc(SITE + u)}</loc>${/^\d{4}-\d{2}-\d{2}$/.test(d) ? `<lastmod>${d}</lastmod>` : ""}</url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600", ...BASE_HEADERS } });
}

// ---------------------------------------------------------------- .ics
async function feed(env, url) {
  const { events } = await loadEvents(env, url);
  const f = readFilters(url.searchParams);
  f.saved = false;
  const from = addDays(todayPacific(), -30);
  const list = events.filter((e) => e.status !== "expected" && (e.end || e.start) >= from && matches(e, f, META, null));
  const what = filterSummary(f, META);
  return new Response(calendar(list, what ? `Moto Cal: ${what}` : "Moto Cal"), {
    headers: { "content-type": "text/calendar; charset=utf-8", "cache-control": "public, max-age=900", ...BASE_HEADERS },
  });
}

function icsText(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
function fold(line) {
  const out = [];
  let cur = "", bytes = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (bytes + b > 74) { out.push(cur); cur = " "; bytes = 1; }
    cur += ch; bytes += b;
  }
  out.push(cur);
  return out.join("\r\n");
}
const ymd = (iso) => iso.replace(/-/g, "");
const hms = (t) => t.replace(":", "") + "00";

function calendar(list, name) {
  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const L = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Moto Cal//motocal.co//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    `X-WR-CALNAME:${icsText(name)}`, "X-WR-TIMEZONE:America/Los_Angeles",
    "X-WR-CALDESC:California motorcycle events from motocal.co. Details change. Check the organizer's page before you ride out.",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H", "X-PUBLISHED-TTL:PT6H",
    "BEGIN:VTIMEZONE", "TZID:America/Los_Angeles", "X-LIC-LOCATION:America/Los_Angeles",
    "BEGIN:DAYLIGHT", "TZOFFSETFROM:-0800", "TZOFFSETTO:-0700", "TZNAME:PDT", "DTSTART:19700308T020000", "RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU", "END:DAYLIGHT",
    "BEGIN:STANDARD", "TZOFFSETFROM:-0700", "TZOFFSETTO:-0800", "TZNAME:PST", "DTSTART:19701101T020000", "RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU", "END:STANDARD",
    "END:VTIMEZONE",
  ];
  for (const e of list) {
    const end = e.end || e.start;
    L.push("BEGIN:VEVENT", `UID:${e.id}@motocal.co`, `DTSTAMP:${stamp}`);
    if (e.startTime) {
      L.push(`DTSTART;TZID=America/Los_Angeles:${ymd(e.start)}T${hms(e.startTime)}`);
      if (e.endTime) L.push(`DTEND;TZID=America/Los_Angeles:${ymd(end)}T${hms(e.endTime)}`);
      else if (end !== e.start) L.push(`DTEND;TZID=America/Los_Angeles:${ymd(addDays(end, 1))}T000000`);
      else L.push("DURATION:PT3H");
    } else {
      L.push(`DTSTART;VALUE=DATE:${ymd(e.start)}`, `DTEND;VALUE=DATE:${ymd(addDays(end, 1))}`);
    }
    L.push(`SUMMARY:${icsText(e.status === "cancelled" ? `Cancelled: ${e.title}` : e.title)}`);
    const loc = [e.venue, e.address || e.city].filter(Boolean).join(", ");
    if (loc) L.push(`LOCATION:${icsText(loc)}`);
    const desc = [e.summary, e.timeNote, e.admission ? `Admission: ${e.admission}` : "", `Details: ${SITE}/e/${e.id}`, "Details change. Check the organizer's page before you ride out."].filter(Boolean).join("\n");
    L.push(`DESCRIPTION:${icsText(desc)}`, `URL:${SITE}/e/${e.id}`);
    L.push(`STATUS:${e.status === "cancelled" ? "CANCELLED" : e.status === "postponed" ? "TENTATIVE" : "CONFIRMED"}`);
    L.push("END:VEVENT");
  }
  L.push("END:VCALENDAR");
  return L.map(fold).join("\r\n") + "\r\n";
}
