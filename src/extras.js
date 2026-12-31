// The Dec 31, 2026 additions (Matthias approved all 16 changes): "I'm going" counts, weather, flyer uploads,
// listing claims, the Thursday email signup and the embeddable "our next events" widget.
// Tables are made on first use, like the board's, so a deploy needs no migration step.
import { esc, todayPacific, addDays, shortWhen, sortEvents, fold } from "../public/js/render.js";

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS going (event_id TEXT NOT NULL, voter TEXT NOT NULL, ip_hash TEXT, created_at TEXT NOT NULL, PRIMARY KEY (event_id, voter))`,
  `CREATE TABLE IF NOT EXISTS flyer_uploads (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, data TEXT NOT NULL, contact TEXT, ip_hash TEXT,
    state TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL, reviewed_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS claims (id TEXT PRIMARY KEY, event_id TEXT NOT NULL, name TEXT, role TEXT, email TEXT, proof TEXT, ip_hash TEXT,
    state TEXT NOT NULL DEFAULT 'waiting', created_at TEXT NOT NULL, reviewed_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, region TEXT, source TEXT, ip_hash TEXT, created_at TEXT NOT NULL, unsubscribed INTEGER NOT NULL DEFAULT 0)`,
];
let ready = null;
export function ensureExtras(env) {
  ready ||= env.DB.batch(SCHEMA.map((q) => env.DB.prepare(q))).catch((err) => { ready = null; throw err; });
  return ready;
}

const id16 = () => crypto.randomUUID().replace(/-/g, "").slice(0, 16);
const clean = (v, max) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");
const okId = (s) => /^[a-z0-9][a-z0-9-]{1,140}$/.test(s);
const hourAgo = () => new Date(Date.now() - 3600e3).toISOString();

// ---------------------------------------------------------------- what the event list needs from here
// Approved flyers and claims, laid over the events in loadEvents.
export async function overlays(env) {
  try {
    await ensureExtras(env);
    const [f, c] = await env.DB.batch([
      env.DB.prepare("SELECT id, event_id, contact, reviewed_at FROM flyer_uploads WHERE state = 'approved' ORDER BY reviewed_at DESC"),
      env.DB.prepare("SELECT DISTINCT event_id FROM claims WHERE state = 'approved'"),
    ]);
    const flyers = new Map();
    for (const r of f.results) if (!flyers.has(r.event_id)) flyers.set(r.event_id, r);
    return { flyers, claimed: new Set(c.results.map((r) => r.event_id)) };
  } catch (err) {
    console.error("overlays", err);
    return { flyers: new Map(), claimed: new Set() };
  }
}
export function applyOverlays(events, { flyers, claimed }, site) {
  return events.map((e) => {
    const fl = flyers.get(e.id), cl = claimed.has(e.id);
    if (!cl && !(fl && !e.flyer && !e.instagramPost)) return e;
    const out = { ...e };
    if (cl) out.claimed = true;
    if (fl && !e.flyer && !e.instagramPost) {
      out.flyer = `${site}/fu/${fl.id}`;
      out.flyerSource = `${site}/e/${e.id}`;
      out.flyerVerified = (fl.reviewed_at || "").slice(0, 10) || todayPacific();
    }
    return out;
  });
}

// ---------------------------------------------------------------- the public API
export async function extrasApi(request, env, url, path, h) {
  const { json, bad, ipHash, sameOrigin, loadEvents } = h;
  if (!env.DB) return bad("This is offline right now.", 503);
  await ensureExtras(env);
  const post = request.method === "POST";
  if (post && !sameOrigin(request)) return bad("Send this from motocal.co.", 403);
  const body = post ? await request.json().catch(() => null) : null;
  if (post && (!body || typeof body !== "object")) return bad("That didn't come through. Try again.");

  // I'm going: GET gives every upcoming count; POST {id, on, voter} sets this browser's vote.
  if (path === "going" && !post) {
    const since = addDays(todayPacific(), -1);
    const { events } = await loadEvents();
    const live = new Set(events.filter((e) => (e.end || e.start) >= since).map((e) => e.id));
    const { results } = await env.DB.prepare("SELECT event_id, COUNT(*) AS n FROM going GROUP BY event_id").all();
    const counts = {};
    for (const r of results) if (live.has(r.event_id)) counts[r.event_id] = r.n;
    return json({ ok: true, counts }, 200, { "cache-control": "public, max-age=30" });
  }
  if (path === "going" && post) {
    const id = clean(body.id, 150), voter = clean(body.voter, 40);
    if (!okId(id) || !/^[a-f0-9]{16,40}$/.test(voter)) return bad("Reload the page and try again.");
    const { events } = await loadEvents();
    if (!events.some((e) => e.id === id)) return bad("That event isn't on the calendar anymore.", 404);
    const ip = await ipHash(request);
    if (body.on) {
      const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM going WHERE ip_hash = ? AND created_at > ?").bind(ip, hourAgo()).first();
      if (n && n.n >= 60) return bad("Easy there. Try again in a bit.", 429);
      await env.DB.prepare("INSERT OR IGNORE INTO going (event_id, voter, ip_hash, created_at) VALUES (?, ?, ?, ?)").bind(id, voter, ip, new Date().toISOString()).run();
    } else {
      await env.DB.prepare("DELETE FROM going WHERE event_id = ? AND voter = ?").bind(id, voter).run();
    }
    const c = await env.DB.prepare("SELECT COUNT(*) AS n FROM going WHERE event_id = ?").bind(id).first();
    return json({ ok: true, count: c ? c.n : 0 });
  }

  // Weather for one day at one place (Open-Meteo, no key), kept at the edge for three hours.
  if (path === "weather" && !post) {
    const lat = Number(url.searchParams.get("lat")), lng = Number(url.searchParams.get("lng")), date = url.searchParams.get("date") || "";
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return bad("Bad request.");
    const api = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(2)}&longitude=${lng.toFixed(2)}&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max&temperature_unit=fahrenheit&timezone=America%2FLos_Angeles&start_date=${date}&end_date=${date}`;
    const r = await fetch(api, { cf: { cacheTtl: 10800, cacheEverything: true } }).catch(() => null);
    if (!r || !r.ok) return json({ ok: false }, 200, { "cache-control": "public, max-age=600" });
    const d = (await r.json()).daily || {};
    if (!d.time || !d.time.length) return json({ ok: false }, 200, { "cache-control": "public, max-age=600" });
    return json({ ok: true, date, hi: d.temperature_2m_max[0], lo: d.temperature_2m_min[0], rain: d.precipitation_probability_max[0] ?? 0, summary: wmo(d.weather_code[0]) },
      200, { "cache-control": "public, max-age=10800" });
  }

  // A rider sends in a flyer: kept until Matthias approves it in admin.
  if (path === "flyer" && post) {
    const eventId = clean(body.eventId, 150), contact = clean(body.contact, 200), image = typeof body.image === "string" ? body.image : "";
    if (!okId(eventId)) return bad("Which event? Reload the page and try again.");
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(image)) return bad("That doesn't look like a picture. Try a photo or screenshot.");
    if (image.length > 1_400_000) return bad("That picture is too big. Try a smaller photo or a screenshot.");
    const { events } = await loadEvents();
    if (!events.some((e) => e.id === eventId)) return bad("That event isn't on the calendar anymore.", 404);
    const ip = await ipHash(request);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM flyer_uploads WHERE ip_hash = ? AND created_at > ?").bind(ip, hourAgo()).first();
    if (n && n.n >= 6) return bad("That's a lot of flyers in an hour. Try again later.", 429);
    await env.DB.prepare("INSERT INTO flyer_uploads (id, event_id, data, contact, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?)")
      .bind(id16(), eventId, image, contact || null, ip, new Date().toISOString()).run();
    return json({ ok: true });
  }

  // An organizer claims a listing: kept until Matthias approves it in admin.
  if (path === "claim" && post) {
    const eventId = clean(body.eventId, 150), name = clean(body.name, 100), role = clean(body.role, 100), email = clean(body.email, 200).toLowerCase(), proof = clean(body.proof, 300);
    if (!okId(eventId)) return bad("Which event? Reload the page and try again.");
    if (name.length < 2) return bad("Add your name.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return bad("That email doesn't look right.");
    const { events } = await loadEvents();
    if (!events.some((e) => e.id === eventId)) return bad("That event isn't on the calendar anymore.", 404);
    const ip = await ipHash(request);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM claims WHERE ip_hash = ? AND created_at > ?").bind(ip, hourAgo()).first();
    if (n && n.n >= 5) return bad("That's a lot of claims in an hour. Try again later.", 429);
    await env.DB.prepare("INSERT INTO claims (id, event_id, name, role, email, proof, ip_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id16(), eventId, name, role || null, email, proof || null, ip, new Date().toISOString()).run();
    return json({ ok: true });
  }

  // The Thursday email list.
  if (path === "subscribe" && post) {
    if (clean(body.company, 100)) return json({ ok: true }); // honeypot
    const email = clean(body.email, 200).toLowerCase();
    const region = ["all", "norcal", "bay", "sac", "central", "socal", "la", "ie", "sd"].includes(body.region) ? body.region : "all";
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return bad("That email doesn't look right.");
    const ip = await ipHash(request);
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE ip_hash = ? AND created_at > ?").bind(ip, hourAgo()).first();
    if (n && n.n >= 5) return bad("Try again in a bit.", 429);
    await env.DB.prepare(`INSERT INTO subscribers (email, region, source, ip_hash, created_at) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT(email) DO UPDATE SET region = excluded.region, unsubscribed = 0`).bind(email, region, clean(body.from, 20) || null, ip, new Date().toISOString()).run();
    return json({ ok: true });
  }
  return bad("Not found.", 404);
}

// An approved flyer image, served from the database.
export async function serveFlyer(env, id) {
  if (!env.DB || !/^[a-f0-9]{16}$/.test(id)) return new Response("Not found", { status: 404 });
  await ensureExtras(env);
  const r = await env.DB.prepare("SELECT data FROM flyer_uploads WHERE id = ? AND state = 'approved'").bind(id).first();
  if (!r) return new Response("Not found", { status: 404 });
  const m = /^data:(image\/[a-z]+);base64,(.*)$/.exec(r.data);
  const bin = Uint8Array.from(atob(m[2]), (c) => c.charCodeAt(0));
  return new Response(bin, { headers: { "content-type": m[1], "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff" } });
}

// ---------------------------------------------------------------- admin
export async function extrasAdmin(request, env, action, h) {
  const { json, bad } = h;
  await ensureExtras(env);
  if (action === "extras" && request.method === "GET") {
    const [fl, cl, subs, regions] = await env.DB.batch([
      env.DB.prepare("SELECT id, event_id, data, contact, created_at FROM flyer_uploads WHERE state = 'waiting' ORDER BY created_at ASC LIMIT 50"),
      env.DB.prepare("SELECT * FROM claims WHERE state = 'waiting' ORDER BY created_at ASC LIMIT 100"),
      env.DB.prepare("SELECT COUNT(*) AS n FROM subscribers WHERE unsubscribed = 0"),
      env.DB.prepare("SELECT region, COUNT(*) AS n FROM subscribers WHERE unsubscribed = 0 GROUP BY region ORDER BY n DESC"),
    ]);
    return json({ ok: true, flyers: fl.results, claims: cl.results, subscribers: subs.results[0].n, byRegion: regions.results });
  }
  if (action === "extras" && request.method === "POST") {
    const b = await request.json().catch(() => ({}));
    const now = new Date().toISOString();
    const state = b.approve ? "approved" : "rejected";
    if (b.kind === "flyer") await env.DB.prepare("UPDATE flyer_uploads SET state = ?, reviewed_at = ? WHERE id = ?").bind(state, now, String(b.id)).run();
    else if (b.kind === "claim") await env.DB.prepare("UPDATE claims SET state = ?, reviewed_at = ? WHERE id = ?").bind(state, now, String(b.id)).run();
    else return bad("Approve what?");
    h.dropCache();
    return json({ ok: true });
  }
  if (action === "subscribers.csv" && request.method === "GET") {
    const { results } = await env.DB.prepare("SELECT email, region, created_at FROM subscribers WHERE unsubscribed = 0 ORDER BY created_at").all();
    const csv = "email,region,signed_up\n" + results.map((r) => [r.email, r.region, r.created_at].map((x) => `"${String(x || "").replace(/"/g, '""')}"`).join(",")).join("\n");
    return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="motocal-subscribers.csv"', "cache-control": "no-store" } });
  }
  return null;
}

// ---------------------------------------------------------------- the embeddable widget
// /embed?ig=<organizer's Instagram>&q=<words>&n=5: a small list of next events for a club or shop website.
export function embedPage(events, url, site) {
  const ig = clean(url.searchParams.get("ig") || "", 40).replace(/^@/, "").toLowerCase();
  const q = clean(url.searchParams.get("q") || "", 80);
  const n = Math.min(10, Math.max(1, Number(url.searchParams.get("n")) || 5));
  const light = url.searchParams.get("theme") === "light";
  const today = todayPacific();
  const words = fold(q).split(/\s+/).filter(Boolean);
  const list = events.filter((e) => (e.end || e.start) >= today && e.status !== "cancelled" && e.status !== "expected")
    .filter((e) => (!ig || (e.organizerInstagram || "").replace(/^@/, "").toLowerCase() === ig)
      && (!words.length || words.every((w) => fold([e.title, e.organizer, e.city, e.venue].join(" ")).includes(w))))
    .sort(sortEvents).slice(0, n);
  const bg = light ? "#fbf7ee" : "#0c0b09", ink = light ? "#1d1a16" : "#ede5d3", gold = light ? "#9a6f00" : "#d9a21f", dim = light ? "#6b6256" : "#8d8267";
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>Next events on Moto Cal</title><style>
body{margin:0;font:15px/1.35 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:${bg};color:${ink}}
.w{padding:12px 14px}h1{margin:0 0 8px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:${gold}}
ul{list-style:none;margin:0;padding:0}li{padding:8px 0;border-top:1px solid ${dim}55}a{color:inherit;text-decoration:none}a:hover .t{color:${gold}}
.d{font-size:12px;color:${dim};font-weight:700;text-transform:uppercase;letter-spacing:.04em}.t{font-weight:700}.c{font-size:13px;color:${dim}}
.f{margin-top:8px;font-size:12px;color:${dim}}.f a{color:${gold};font-weight:700}
</style></head><body><div class="w"><h1>Coming up</h1>
${list.length ? `<ul>${list.map((e) => `<li><a href="${site}/e/${esc(e.id)}" target="_blank" rel="noopener"><div class="d">${esc(shortWhen(e))}</div><div class="t">${esc(e.title)}</div><div class="c">${esc(e.city)}</div></a></li>`).join("")}</ul>` : `<p class="c">Nothing listed right now.</p>`}
<p class="f">Find us on <a href="${site}/" target="_blank" rel="noopener">Moto Cal</a>, California's motorcycle calendar</p></div></body></html>`;
}

function wmo(c) {
  if (c === 0) return "Clear";
  if (c <= 2) return "Partly cloudy";
  if (c === 3) return "Cloudy";
  if (c <= 48) return "Fog";
  if (c <= 57) return "Drizzle";
  if (c <= 67) return "Rain";
  if (c <= 77) return "Snow";
  if (c <= 82) return "Showers";
  if (c <= 86) return "Snow showers";
  return "Thunderstorms";
}
