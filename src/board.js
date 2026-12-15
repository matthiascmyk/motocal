// The Board: Moto Cal's message board (motocal.co/board).
//   Feed         threads with tags; sorted Active (a reply bumps a thread), Hot (upvotes fading with age) or New
//   Classifieds  for sale / wanted / trade / free listings, sortable by distance from you or a city/ZIP.
//                The seller picks how buyers reach them: questions in the listing's replies (the default),
//                contact info shown to signed-in members (phone, email, Instagram), or private messages.
//   Messages     private messages about a listing, relayed through the board so neither side sees the
//                other's email or number. A new message also emails the recipient a heads-up (once per
//                conversation until they read it), once RESEND_API_KEY and BOARD_EMAIL_FROM are set.
//   Accounts     light: a handle, an email, a password and the bike you ride. Signing up signs you in on that
//                device. Other ways in: the password (with your handle or email), an emailed one-time link (once
//                RESEND_API_KEY and BOARD_EMAIL_FROM are set on the Worker), a texted code (once the TWILIO_*
//                secrets are set and you've added your number), or a one-time link from your profile.
//   Routes       any post can carry a list of stops that opens in Google Maps (the whole route) or Waze (the start)
//   Photos       stored in D1, resized and stripped of location data in the browser before upload.
//                Off until Matthias switches them on in admin.
// Same banned-word list and slur switch as the Peanut Gallery (set in admin), same link list (src/links.js).
import { blocked, compileWords, LINK } from "./gallery.js";
import { linkAllowed } from "./links.js";
import { buildRouteGeo, gasAlong, GEO_V } from "./routegeo.js";
import { hashPassword, checkPassword, passwordProblem, MAX_PASSWORD, smsOn, usPhone, sendCode, codeOk } from "./auth.js";

const COOKIE = "mc_board";
const SESSION_DAYS = 365;
const PAGE = 30;
const LISTING_PAGE = 24;
export const BOARD_TAGS = ["rides", "builds", "tech", "ride-reports", "events", "swap-talk", "street", "dirt", "off-topic"];
const LISTING_TYPES = ["sell", "want", "trade", "free"];
const CATEGORIES = ["parts", "bikes", "gear", "tools", "other"];
const REACTIONS = ["up", "in", "respect", "ha"];
const HANDLE_OK = /^[A-Za-z0-9_]{3,20}$/;
const RESERVED = /^(moto_?cal(69)?|admin(istrator)?|mods?|moderators?|staff|official|system|support|root)$/i;
const MAX_TITLE = 120, MAX_BODY = 5000, MAX_STOPS = 10, MAX_PHOTOS = 8, MAX_PHOTO_BYTES = 1_500_000;
const FLAGS_TO_HIDE = 3;
const LISTING_DAYS = 30;
const CONTACT_MODES = ["board", "relay", "show"];
const MAX_MESSAGE = 2000, MESSAGE_DAYS = 180;
const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MINUTE = 60e3, HOUR = 3600e3, DAY = 86400e3;
const FRESH = 30 * MINUTE;   // after an emailed link or a texted code, how long you can set a new password without the old one
const TEXTS_A_DAY = 60;      // for the whole site: each one costs money

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS board_users (id TEXT PRIMARY KEY, handle TEXT NOT NULL, handle_lc TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL, email_lc TEXT NOT NULL UNIQUE, bike TEXT, signature TEXT, created_at TEXT NOT NULL, banned_until TEXT, ip_hash TEXT)`,
  `CREATE TABLE IF NOT EXISTS board_sessions (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, via TEXT)`,
  `CREATE TABLE IF NOT EXISTS board_links (token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, created_at TEXT NOT NULL, expires_at TEXT NOT NULL, used INTEGER NOT NULL DEFAULT 0, kind TEXT)`,
  // Password hashes and sign-in phone numbers. Their own table, so no "SELECT *" of an account ever carries them,
  // and left out of the weekly backup (BOARD_BACKUP_TABLES).
  `CREATE TABLE IF NOT EXISTS board_auth (user_id TEXT PRIMARY KEY, pass TEXT, pass_at TEXT, phone TEXT UNIQUE, phone_at TEXT)`,
  // Sign-in attempts and codes sent, for the limits. Keys are hashes; rows go after a day.
  `CREATE TABLE IF NOT EXISTS board_tries (k TEXT NOT NULL, at TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS idx_btr ON board_tries(k, at)`,
  `CREATE TABLE IF NOT EXISTS board_threads (id TEXT PRIMARY KEY, kind TEXT NOT NULL DEFAULT 'post', user_id TEXT NOT NULL,
    op_post_id TEXT, title TEXT NOT NULL, tags TEXT NOT NULL DEFAULT '[]', event_id TEXT, created_at TEXT NOT NULL,
    last_at TEXT NOT NULL, last_user_id TEXT, replies INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0,
    score INTEGER NOT NULL DEFAULT 0, pinned INTEGER NOT NULL DEFAULT 0, locked INTEGER NOT NULL DEFAULT 0,
    hidden INTEGER NOT NULL DEFAULT 0, has_route INTEGER NOT NULL DEFAULT 0, photo_count INTEGER NOT NULL DEFAULT 0,
    cover_photo TEXT, listing_type TEXT, price INTEGER, category TEXT, city TEXT, lat REAL, lng REAL,
    sold INTEGER NOT NULL DEFAULT 0, expires_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS board_posts (id TEXT PRIMARY KEY, thread_id TEXT NOT NULL, user_id TEXT NOT NULL, body TEXT NOT NULL,
    quote_id TEXT, route TEXT, photos TEXT NOT NULL DEFAULT '[]', created_at TEXT NOT NULL, hidden INTEGER NOT NULL DEFAULT 0,
    is_op INTEGER NOT NULL DEFAULT 0, edited_at TEXT, route_geo TEXT)`,
  `CREATE TABLE IF NOT EXISTS board_votes (post_id TEXT NOT NULL, user_id TEXT NOT NULL, kind TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id, kind))`,
  `CREATE TABLE IF NOT EXISTS board_flags (post_id TEXT NOT NULL, user_id TEXT NOT NULL, created_at TEXT NOT NULL, PRIMARY KEY (post_id, user_id))`,
  `CREATE TABLE IF NOT EXISTS board_photos (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, post_id TEXT, type TEXT NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS board_settings (k TEXT PRIMARY KEY, v TEXT)`,
  // Private messages about a listing. A conversation is one listing plus one buyer; the seller is the listing's owner.
  `CREATE TABLE IF NOT EXISTS board_messages (id TEXT PRIMARY KEY, listing_id TEXT NOT NULL, buyer_id TEXT NOT NULL,
    from_id TEXT NOT NULL, to_id TEXT NOT NULL, body TEXT NOT NULL, created_at TEXT NOT NULL, read_at TEXT, hidden INTEGER NOT NULL DEFAULT 0)`,
  `CREATE INDEX IF NOT EXISTS idx_bm_convo ON board_messages(listing_id, buyer_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bm_to ON board_messages(to_id, read_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bm_from ON board_messages(from_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bt_list ON board_threads(kind, hidden, pinned, last_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bt_user ON board_threads(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bp_thread ON board_posts(thread_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bp_user ON board_posts(user_id, created_at)`,
  `CREATE INDEX IF NOT EXISTS idx_bv_user ON board_votes(user_id)`,
  `CREATE INDEX IF NOT EXISTS idx_bph_user ON board_photos(user_id, created_at)`,
];
let schemaReady = false;
export async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s)));
  // Columns added after launch (Dec 8 2026): add them to tables made before, once.
  const cols = (await env.DB.prepare("PRAGMA table_info(board_posts)").all()).results.map((c) => c.name);
  if (!cols.includes("edited_at")) await env.DB.prepare("ALTER TABLE board_posts ADD COLUMN edited_at TEXT").run().catch(() => {});
  if (!cols.includes("route_geo")) await env.DB.prepare("ALTER TABLE board_posts ADD COLUMN route_geo TEXT").run().catch(() => {});
  // Dec 13: how a listing's seller wants to be reached (JSON: { mode, phone, texts, email, instagram }).
  const tcols = (await env.DB.prepare("PRAGMA table_info(board_threads)").all()).results.map((c) => c.name);
  if (!tcols.includes("contact")) await env.DB.prepare("ALTER TABLE board_threads ADD COLUMN contact TEXT").run().catch(() => {});
  // Dec 15: how a session was started, and what a one-time link is for (see migrations/0004_auth.sql).
  const scols = (await env.DB.prepare("PRAGMA table_info(board_sessions)").all()).results.map((c) => c.name);
  if (!scols.includes("via")) await env.DB.prepare("ALTER TABLE board_sessions ADD COLUMN via TEXT").run().catch(() => {});
  const lcols = (await env.DB.prepare("PRAGMA table_info(board_links)").all()).results.map((c) => c.name);
  if (!lcols.includes("kind")) await env.DB.prepare("ALTER TABLE board_links ADD COLUMN kind TEXT").run().catch(() => {});
  schemaReady = true;
}

// ---------------------------------------------------------------- small helpers
const now = () => new Date().toISOString();
const ago = (ms) => new Date(Date.now() - ms).toISOString();
const ahead = (ms) => new Date(Date.now() + ms).toISOString();
const squash = (s, max) => (typeof s === "string" ? s.replace(/[\u0000-\u0008\u000b-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "").replace(/[ \t]+/g, " ").trim().slice(0, max) : "");
const line = (s, max) => squash(String(s ?? "").replace(/\s+/g, " "), max);
const para = (s, max) => squash(String(s ?? "").replace(/\r\n?/g, "\n").replace(/\n{3,}/g, "\n\n"), max);
function rid(n = 10) {
  const a = crypto.getRandomValues(new Uint8Array(n));
  return [...a].map((b) => "abcdefghijkmnpqrstuvwxyz23456789"[b % 32]).join("");
}
function token() {
  const a = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...a)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
async function sha(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const parse = (s, fb) => { try { return s ? JSON.parse(s) : fb; } catch { return fb; } };
const int = (v) => { const n = Number.parseInt(v, 10); return Number.isFinite(n) ? n : null; };
class Oops extends Error { constructor(msg, status = 400) { super(msg); this.status = status; } }
const oops = (msg, status) => { throw new Oops(msg, status); };

function cookieToken(request) {
  const m = /(?:^|;\s*)mc_board=([A-Za-z0-9_-]{20,})/.exec(request.headers.get("cookie") || "");
  return m ? m[1] : null;
}
const setCookie = (t) => `${COOKIE}=${t}; Path=/; Max-Age=${SESSION_DAYS * 86400}; HttpOnly; Secure; SameSite=Lax`;
const clearCookie = () => `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;

async function me(env, request) {
  const t = cookieToken(request);
  if (!t) return null;
  return await env.DB.prepare("SELECT u.*, s.token_hash AS s_hash, s.via AS s_via, s.created_at AS s_at FROM board_sessions s JOIN board_users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?")
    .bind(await sha(t), now()).first();
}
async function startSession(env, userId, via) {
  const t = token();
  await env.DB.prepare("INSERT INTO board_sessions (token_hash, user_id, created_at, expires_at, via) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha(t), userId, now(), ahead(SESSION_DAYS * 86400e3), via).run();
  return setCookie(t);
}
const emailOn = (env) => !!(env.RESEND_API_KEY && env.BOARD_EMAIL_FROM);

// Counts this attempt, or says no if there have been max already. One statement, run before the work it
// guards, so a burst of requests at once can't slip under. clearTries forgets them after a sign-in that worked.
const tryKey = async (what, who) => `${what}:${(await sha(`${what}|${who}`)).slice(0, 32)}`;
async function limit(env, what, who, max, ms, msg = "Too many tries. Give it a few minutes.") {
  const r = await env.DB.prepare("INSERT INTO board_tries (k, at) SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM board_tries WHERE k = ?1 AND at > ?3) < ?4")
    .bind(await tryKey(what, who), now(), ago(ms), max).run();
  if (!r.meta.changes) oops(msg, 429);
}
const clearTries = async (env, what, who) => env.DB.prepare("DELETE FROM board_tries WHERE k = ?").bind(await tryKey(what, who)).run();
const authOf = async (env, userId) => (await env.DB.prepare("SELECT * FROM board_auth WHERE user_id = ?").bind(userId).first()) || {};
// Just signed in by email or text? Then they've shown the account is theirs, and can replace a forgotten password.
const fresh = (u) => ["email", "sms"].includes(u.s_via) && u.s_at > ago(FRESH);
const banned = (u) => !!(u && u.banned_until && u.banned_until > now());
function mustSignIn(u) {
  if (!u) oops("Sign in first.", 401);
}
function mustPost(u) {
  if (!u) oops("Sign in first.", 401);
  if (banned(u)) oops("You're off the board for now.", 403);
}

async function setting(env, k) {
  const r = await env.DB.prepare("SELECT v FROM board_settings WHERE k = ?").bind(k).first();
  return r ? r.v : null;
}
const photosOn = async (env) => (await setting(env, "photos")) === "1";

// The Peanut Gallery's banned words and slur switch, read from the chat room once a minute.
let filt = { at: 0, f: null };
async function filter(env) {
  if (filt.f && Date.now() - filt.at < 60_000) return filt.f;
  let f = { slurs: true, words: null };
  try {
    if (env.GALLERY) {
      const j = await (await env.GALLERY.get(env.GALLERY.idFromName("main")).fetch("https://gallery/filter")).json();
      f = { slurs: j.slurs !== false, words: compileWords(j.words || []) };
    }
  } catch {}
  filt = { at: Date.now(), f };
  return f;
}
async function checkText(env, text, what = "post", { emails = false } = {}) {
  if (!text) return;
  if (blocked(text, await filter(env))) oops(`Not that word. Change your ${what}.`);
  // In a private message, trading email addresses is the point; other links still have to be on the list.
  const scan = emails ? text.replace(/[^\s@<>"]+@[^\s@<>"]+\.[A-Za-z]{2,}/g, " ") : text;
  for (const l of scan.match(LINK) || []) {
    if (!linkAllowed(l.replace(/[).,!?:;'"]+$/, ""))) oops("Links go to event sites, Instagram and known motorcycle sites only. For directions, add a route instead.");
  }
  if (/(.)\1{24,}/.test(text)) oops("Easy on the keyboard.");
}

function cleanRoute(raw) {
  if (raw == null || raw === "" || (Array.isArray(raw) && !raw.length)) return null;
  if (!Array.isArray(raw)) oops("That route didn't come through. Try again.");
  const stops = raw.map((s) => line(s, 120)).filter(Boolean);
  if (stops.length < 2) oops("A route needs at least a start and a finish.");
  if (stops.length > MAX_STOPS) oops(`Keep a route to ${MAX_STOPS} stops.`);
  return stops;
}

async function geocode(q) {
  try {
    const zip = /^\d{5}$/.test(q);
    const params = new URLSearchParams({ format: "json", limit: "1", countrycodes: "us,mx" });
    if (zip) params.set("postalcode", q); else params.set("q", /,/.test(q) ? q : `${q}, California`);
    const r = await fetch(`https://nominatim.openstreetmap.org/search?${params}`, {
      headers: { "user-agent": "MotoCal/1.0 (+https://motocal.co)", referer: "https://motocal.co" },
      signal: AbortSignal.timeout(4000), cf: { cacheTtl: 604800, cacheEverything: true },
    });
    let [hit] = await r.json();
    if (!hit && !zip && !/,/.test(q)) {
      const r2 = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: "json", limit: "1", countrycodes: "us,mx", q })}`, {
        headers: { "user-agent": "MotoCal/1.0 (+https://motocal.co)", referer: "https://motocal.co" }, signal: AbortSignal.timeout(4000),
      });
      [hit] = await r2.json();
    }
    if (!hit) return null;
    return { lat: Math.round(Number(hit.lat) * 1000) / 1000, lng: Math.round(Number(hit.lon) * 1000) / 1000 };
  } catch { return null; }
}
function miles(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Public bits of a user, with post counts, upvotes received and join month.
async function people(env, ids) {
  ids = [...new Set(ids.filter(Boolean))];
  if (!ids.length) return {};
  const q = ids.map(() => "?").join(",");
  const [u, c, v] = await env.DB.batch([
    env.DB.prepare(`SELECT id, handle, bike, signature, created_at, banned_until FROM board_users WHERE id IN (${q})`).bind(...ids),
    env.DB.prepare(`SELECT user_id, COUNT(*) AS n FROM board_posts WHERE hidden = 0 AND user_id IN (${q}) GROUP BY user_id`).bind(...ids),
    env.DB.prepare(`SELECT p.user_id, COUNT(*) AS n FROM board_votes v JOIN board_posts p ON p.id = v.post_id WHERE v.kind = 'up' AND p.user_id IN (${q}) GROUP BY p.user_id`).bind(...ids),
  ]);
  const posts = Object.fromEntries(c.results.map((r) => [r.user_id, r.n]));
  const ups = Object.fromEntries(v.results.map((r) => [r.user_id, r.n]));
  return Object.fromEntries(u.results.map((r) => [r.id, {
    id: r.id, handle: r.handle, bike: r.bike || "", signature: r.signature || "", joined: r.created_at.slice(0, 7),
    posts: posts[r.id] || 0, upvotes: ups[r.id] || 0, banned: banned(r),
  }]));
}
const self = (u) => u && { id: u.id, handle: u.handle, bike: u.bike || "", signature: u.signature || "", email: u.email, joined: u.created_at.slice(0, 7), banned: banned(u) };

function threadOut(t, who) {
  const a = who[t.user_id] || {}, l = who[t.last_user_id] || {};
  return {
    id: t.id, kind: t.kind, title: t.title, tags: parse(t.tags, []), eventId: t.event_id, createdAt: t.created_at, lastAt: t.last_at,
    replies: t.replies, views: t.views, score: t.score, pinned: !!t.pinned, locked: !!t.locked, hidden: !!t.hidden,
    hasRoute: !!t.has_route, photos: t.photo_count, cover: t.cover_photo, opPostId: t.op_post_id,
    author: { handle: a.handle || "[gone]", bike: a.bike || "" }, lastBy: l.handle || a.handle || "",
    ...(t.kind === "listing" ? { listingType: t.listing_type, price: t.price, category: t.category, city: t.city, sold: !!t.sold, expiresAt: t.expires_at,
      contactMode: parse(t.contact, {}).mode || "board" } : {}),
  };
}

// ---------------------------------------------------------------- the API
// h = helpers from the Worker: { json, bad, ipHash, who, sameOrigin, eventsById }
export async function boardApi(request, env, ctx, action, h) {
  if (!env.DB) return h.bad("The board is offline right now.", 503);
  await ensureSchema(env);
  const url = new URL(request.url);
  const post = request.method === "POST";
  if (post && !h.sameOrigin(request)) return h.bad("Post from motocal.co.", 403);
  let b = {};
  if (post && action !== "photo") { try { b = await request.json(); } catch { return h.bad("Send it as JSON."); } }
  try {
    const u = await me(env, request);
    switch (`${request.method} ${action}`) {
      case "GET me": {
        const mine = u ? (await people(env, [u.id]))[u.id] || {} : null;
        const auth = u ? await authOf(env, u.id) : {};
        const unread = u ? (await env.DB.prepare("SELECT COUNT(*) AS n FROM board_messages WHERE to_id = ? AND read_at IS NULL AND hidden = 0").bind(u.id).first()).n : 0;
        return h.json({ ok: true, me: u ? { ...self(u), posts: mine.posts || 0, upvotes: mine.upvotes || 0, unread,
            hasPassword: !!auth.pass, needsCurrent: !!auth.pass && !fresh(u), phoneEnd: auth.phone ? auth.phone.slice(-4) : null } : null,
          photos: await photosOn(env), email: emailOn(env), sms: smsOn(env), tags: BOARD_TAGS });
      }
      case "GET threads": return h.json(await listThreads(env, url, u));
      case "GET listings": return h.json(await listListings(env, url, u));
      case "GET thread": return h.json(await getThread(env, ctx, url, u, h));
      case "POST signup": return await signup(env, request, b, h);
      case "POST login": return await login(env, request, b, h);
      case "POST signin": return await signin(env, ctx, request, b, h);
      case "POST text-code": return await textCode(env, ctx, request, b, h);
      case "POST use-code": return await useCode(env, request, b, h);
      case "POST password": mustSignIn(u); return h.json(await setPassword(env, u, b));
      case "POST phone": mustSignIn(u); return h.json(await addPhone(env, request, u, b, h));
      case "POST phone-confirm": mustSignIn(u); return h.json(await confirmPhone(env, u, b));
      case "POST phone-remove": mustSignIn(u);
        await env.DB.prepare("UPDATE board_auth SET phone = NULL, phone_at = NULL WHERE user_id = ?").bind(u.id).run();
        return h.json({ ok: true });
      case "POST use-link": return await useLink(env, b, h);
      case "POST device-link": mustPost(u); return await deviceLink(env, u, h);
      case "POST signout": {
        const t = cookieToken(request);
        if (t) await env.DB.prepare("DELETE FROM board_sessions WHERE token_hash = ?").bind(await sha(t)).run();
        return h.json({ ok: true }, 200, { "set-cookie": clearCookie() });
      }
      case "POST profile": return h.json(await profile(env, u, b));
      case "POST thread": return h.json(await newThread(env, ctx, u, b, h));
      case "POST reply": return h.json(await reply(env, ctx, u, b, h));
      case "POST edit": return h.json(await edit(env, ctx, u, b, h));
      case "POST vote": return h.json(await vote(env, u, b));
      case "POST flag": return h.json(await flag(env, u, b));
      case "POST sold": return h.json(await markSold(env, u, b));
      case "POST message": return h.json(await sendMessage(env, ctx, u, b));
      case "GET inbox": mustSignIn(u); return h.json(await inbox(env, u));
      case "GET convo": mustSignIn(u); return h.json(await convo(env, url, u));
      case "POST photo": return h.json(await upload(env, u, request));
      case "GET geocode": {
        const q = line(url.searchParams.get("q"), 80);
        if (!q) return h.bad("Type a city or ZIP.");
        const g = await geocode(q);
        return g ? h.json({ ok: true, ...g }) : h.bad("Couldn't find that place. Try a ZIP code.");
      }
    }
    return h.bad("Not found.", 404);
  } catch (err) {
    if (err instanceof Oops) return h.bad(err.message, err.status);
    throw err;
  }
}

// ---------------------------------------------------------------- accounts
async function signup(env, request, b, h) {
  const handle = line(b.handle, 30).replace(/^@+/, "");
  const email = line(b.email, 200).toLowerCase();
  const bike = line(b.bike, 40);
  if (!HANDLE_OK.test(handle)) oops("Handles are 3 to 20 letters, numbers or underscores.");
  if (RESERVED.test(handle)) oops("That handle's taken. Pick another.");
  if (!EMAIL_OK.test(email)) oops("That email doesn't look right.");
  const weak = passwordProblem(b.password, { handle, email });
  if (weak) oops(weak);
  if (!bike) oops("Tell us what you ride.");
  const f = await filter(env);
  if (blocked(handle, f) || blocked(bike, f)) oops("Pick something else.");
  await checkText(env, bike, "bike");
  const ip = await h.ipHash(request);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_users WHERE ip_hash = ? AND created_at > ?").bind(ip, ago(86400e3)).first();
  if (n.n >= 3) oops("That's enough new accounts from here for today.", 429);
  const taken = await env.DB.prepare("SELECT handle_lc, email_lc FROM board_users WHERE handle_lc = ? OR email_lc = ?").bind(handle.toLowerCase(), email).first();
  if (taken && taken.handle_lc === handle.toLowerCase()) oops("That handle's taken. Pick another.");
  if (taken) oops("That email already has an account. Sign in instead.");
  const id = rid(12), pass = await hashPassword(env, b.password);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO board_users (id, handle, handle_lc, email, email_lc, bike, created_at, ip_hash) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, handle, handle.toLowerCase(), email, email, bike, now(), ip),
    env.DB.prepare("INSERT INTO board_auth (user_id, pass, pass_at) VALUES (?, ?, ?)").bind(id, pass, now()),
  ]);
  const cookie = await startSession(env, id, "signup");
  const u = await env.DB.prepare("SELECT * FROM board_users WHERE id = ?").bind(id).first();
  return h.json({ ok: true, me: self(u) }, 200, { "set-cookie": cookie });
}

async function newLink(env, userId, minutes, kind) {
  const t = token();
  await env.DB.prepare("INSERT INTO board_links (token_hash, user_id, created_at, expires_at, kind) VALUES (?, ?, ?, ?, ?)")
    .bind(await sha(t), userId, now(), ahead(minutes * MINUTE), kind).run();
  return `https://motocal.co/board?link=${t}`;
}
async function deviceLink(env, u, h) {
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_links WHERE user_id = ? AND created_at > ?").bind(u.id, ago(3600e3)).first();
  if (n.n >= 10) oops("That's a lot of links. Try again in an hour.", 429);
  return h.json({ ok: true, link: await newLink(env, u.id, 15, "device"), minutes: 15 });
}
// Handle or email, plus the password. Wrong tries are limited three ways: one network on one account, one network
// on any account, and everybody on one account.
async function login(env, request, b, h) {
  const name = line(b.login, 200).toLowerCase().replace(/^@+/, "");
  const password = typeof b.password === "string" ? b.password : "";
  if (!name || !password) oops("Type your handle or email, and your password.");
  const who = await h.who(request);
  await limit(env, "login-net", who, 40, 15 * MINUTE);
  const u = await env.DB.prepare(`SELECT * FROM board_users WHERE ${name.includes("@") ? "email_lc" : "handle_lc"} = ?`).bind(name).first();
  const account = u ? u.id : name;
  await limit(env, "login-one", `${account}|${who}`, 8, 15 * MINUTE);
  await limit(env, "login-acct", account, 60, HOUR);
  const auth = u ? await authOf(env, u.id) : {};
  const ok = password.length <= MAX_PASSWORD * 2 && await checkPassword(env, password, auth.pass);
  if (!ok) oops("That doesn't match. Check your handle or email, and your password.", 403);
  await clearTries(env, "login-one", `${account}|${who}`);
  return h.json({ ok: true, me: self(u) }, 200, { "set-cookie": await startSession(env, u.id, "password") });
}

// Email me a link. reset: they forgot their password, so the link lands on the spot to pick a new one.
async function signin(env, ctx, request, b, h) {
  const email = line(b.email, 200).toLowerCase();
  if (!EMAIL_OK.test(email)) oops("That email doesn't look right.");
  if (!emailOn(env)) {
    oops("Email sign-in links aren't switched on yet. On a phone or computer where you're signed in, open your profile and tap \"Sign in another device\".", 503);
  }
  await limit(env, "link-net", await h.who(request), 12, HOUR, "That's a lot of links. Try again in an hour.");
  // same answer, just as fast, either way: don't tell strangers who has an account
  ctx.waitUntil(emailLink(env, email, !!b.reset).catch((err) => console.error("sign-in email", err)));
  return h.json({ ok: true });
}
async function emailLink(env, email, reset) {
  const u = await env.DB.prepare("SELECT id, handle FROM board_users WHERE email_lc = ?").bind(email).first();
  if (!u) return;
  const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_links WHERE user_id = ? AND kind = 'email' AND created_at > ?").bind(u.id, ago(HOUR)).first();
  if (recent.n >= 5) return;
  const link = `${await newLink(env, u.id, 30, "email")}${reset ? "&next=password" : ""}`;
  const r = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: env.BOARD_EMAIL_FROM, to: email, subject: reset ? "Set a new Moto Cal password" : "Your Moto Cal sign-in link",
      text: `Hey ${u.handle},\n\nTap this to sign in to the Moto Cal board${reset ? " and pick a new password" : ""}. It works once, for 30 minutes:\n\n${link}\n\nDidn't ask for this? Ignore it.\n`,
    }),
  });
  if (!r.ok) console.error("sign-in email", r.status, (await r.text()).slice(0, 300));
}

// Text me a code. Only goes to a number somebody already confirmed on their profile; same answer either way.
async function textCode(env, ctx, request, b, h) {
  if (!smsOn(env)) oops("Text codes aren't switched on yet.", 503);
  const phone = usPhone(b.phone);
  if (!phone) oops("Type a US phone number with the area code.");
  await limit(env, "text-net", await h.who(request), 10, HOUR, "That's a lot of codes. Try again in an hour.");
  ctx.waitUntil((async () => {
    const a = await env.DB.prepare("SELECT user_id FROM board_auth WHERE phone = ?").bind(phone).first();
    if (a) await textTo(env, phone);
  })().catch((err) => { if (!(err instanceof Oops)) console.error("text code", err); }));
  return h.json({ ok: true });
}
async function textTo(env, phone) {
  await limit(env, "text-num", phone, 5, HOUR, "That's a lot of codes. Try again in an hour.");
  await limit(env, "text-all", "site", TEXTS_A_DAY, DAY, "Text codes are maxed out for today. Try again tomorrow.");
  return await sendCode(env, phone);
}
// Guesses are limited here as well as at Twilio.
async function checkCode(env, phone, b) {
  const code = String(b.code ?? "").replace(/\D/g, "");
  if (!/^\d{4,10}$/.test(code)) oops("Type the code from the text.");
  await limit(env, "code", phone, 10, 15 * MINUTE);
  let ok;
  try { ok = await codeOk(env, phone, code); } catch { oops("Couldn't check that code. Try again in a minute.", 502); }
  if (!ok) oops("That code's wrong or too old. Check it, or get a new one.", 403);
}
async function useCode(env, request, b, h) {
  if (!smsOn(env)) oops("Text codes aren't switched on yet.", 503);
  const phone = usPhone(b.phone);
  if (!phone) oops("Type a US phone number with the area code.");
  await limit(env, "code-net", await h.who(request), 30, 15 * MINUTE);
  const u = await env.DB.prepare("SELECT u.* FROM board_auth a JOIN board_users u ON u.id = a.user_id WHERE a.phone = ?").bind(phone).first();
  if (!u) oops("That code's wrong or too old. Check it, or get a new one.", 403);
  await checkCode(env, phone, b);
  return h.json({ ok: true, me: self(u) }, 200, { "set-cookie": await startSession(env, u.id, "sms") });
}

// Set, change or replace a password. Changing it takes the current one, unless they just came in through an
// emailed link or a texted code (that's how "forgot it" works). Every other device gets signed out.
async function setPassword(env, u, b) {
  await limit(env, "set-pass", u.id, 12, HOUR);
  const auth = await authOf(env, u.id);
  if (auth.pass && !fresh(u)) {
    if (typeof b.current !== "string" || !b.current) oops("Type your current password too.");
    if (b.current.length > MAX_PASSWORD * 2 || !(await checkPassword(env, b.current, auth.pass))) oops("That isn't your current password.", 403);
  }
  const weak = passwordProblem(b.password, { handle: u.handle, email: u.email });
  if (weak) oops(weak);
  const pass = await hashPassword(env, b.password);
  await env.DB.batch([
    env.DB.prepare("INSERT INTO board_auth (user_id, pass, pass_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET pass = excluded.pass, pass_at = excluded.pass_at").bind(u.id, pass, now()),
    env.DB.prepare("DELETE FROM board_sessions WHERE user_id = ? AND token_hash != ?").bind(u.id, u.s_hash),
    env.DB.prepare("DELETE FROM board_links WHERE user_id = ? AND used = 0").bind(u.id),
    // the emailed link or code has done its job: changing it again takes the new password
    env.DB.prepare("UPDATE board_sessions SET via = 'password' WHERE token_hash = ?").bind(u.s_hash),
  ]);
  return { ok: true, changed: !!auth.pass };
}

// Add a phone number for text codes: send a code to it, then save it once they've typed the code back.
async function addPhone(env, request, u, b, h) {
  if (!smsOn(env)) oops("Text codes aren't switched on yet.", 503);
  mustPost(u);
  const phone = usPhone(b.phone);
  if (!phone) oops("Type a US phone number with the area code.");
  await limit(env, "text-net", await h.who(request), 10, HOUR, "That's a lot of codes. Try again in an hour.");
  await limit(env, "text-user", u.id, 5, DAY, "That's a lot of codes for one day. Try again tomorrow.");
  if (!(await textTo(env, phone))) oops("Couldn't text that number. Check it, and make sure it's a cell phone.");
  return { ok: true };
}
async function confirmPhone(env, u, b) {
  if (!smsOn(env)) oops("Text codes aren't switched on yet.", 503);
  const phone = usPhone(b.phone);
  if (!phone) oops("Type a US phone number with the area code.");
  await checkCode(env, phone, b);
  const other = await env.DB.prepare("SELECT user_id FROM board_auth WHERE phone = ? AND user_id != ?").bind(phone, u.id).first();
  if (other) oops("That number's already on another account.");
  await env.DB.prepare("INSERT INTO board_auth (user_id, phone, phone_at) VALUES (?, ?, ?) ON CONFLICT(user_id) DO UPDATE SET phone = excluded.phone, phone_at = excluded.phone_at")
    .bind(u.id, phone, now()).run();
  return { ok: true, phoneEnd: phone.slice(-4) };
}
async function useLink(env, b, h) {
  const t = String(b.token || "");
  if (!/^[A-Za-z0-9_-]{20,}$/.test(t)) oops("That link doesn't work.");
  const th = await sha(t);
  const row = await env.DB.prepare("SELECT * FROM board_links WHERE token_hash = ?").bind(th).first();
  if (!row || row.used || row.expires_at < now()) oops("That link has expired or was already used. Get a new one.");
  // only the first of two taps at once gets in
  const claim = await env.DB.prepare("UPDATE board_links SET used = 1 WHERE token_hash = ? AND used = 0").bind(th).run();
  if (!claim.meta.changes) oops("That link has expired or was already used. Get a new one.");
  const cookie = await startSession(env, row.user_id, row.kind === "email" ? "email" : "device");
  const u = await env.DB.prepare("SELECT * FROM board_users WHERE id = ?").bind(row.user_id).first();
  return h.json({ ok: true, me: self(u) }, 200, { "set-cookie": cookie });
}
async function profile(env, u, b) {
  if (!u) oops("Sign in first.", 401);
  const bike = line(b.bike, 40), sig = line(b.signature, 140);
  if (!bike) oops("Tell us what you ride.");
  if (blocked(bike, await filter(env))) oops("Pick something else.");
  await checkText(env, bike, "bike");
  await checkText(env, sig, "signature");
  await env.DB.prepare("UPDATE board_users SET bike = ?, signature = ? WHERE id = ?").bind(bike, sig || null, u.id).run();
  return { ok: true, me: { ...self(u), bike, signature: sig } };
}

// ---------------------------------------------------------------- reading
async function listThreads(env, url, u) {
  const q = url.searchParams;
  const sort = ["active", "hot", "new"].includes(q.get("sort")) ? q.get("sort") : "active";
  const tag = BOARD_TAGS.includes(q.get("tag")) ? q.get("tag") : null;
  const page = Math.min(Math.max(int(q.get("page")) || 1, 1), 200);
  let where = "kind = 'post' AND hidden = 0";
  const binds = [];
  if (tag) { where += " AND EXISTS (SELECT 1 FROM json_each(board_threads.tags) WHERE value = ?)"; binds.push(tag); }
  let rows, total;
  if (sort === "hot") {
    // Hot: upvotes (plus half a point per reply) divided by age, so a fresh thread with a few votes
    // beats an old one with lots. Worked out here over the 500 most recently active threads.
    const all = (await env.DB.prepare(`SELECT * FROM board_threads WHERE ${where} ORDER BY last_at DESC LIMIT 500`).bind(...binds).all()).results;
    const t0 = Date.now();
    const heat = (t) => (t.score + t.replies / 2 + 1) / Math.pow((t0 - Date.parse(t.created_at)) / 3600e3 + 2, 1.5);
    all.sort((a, b) => b.pinned - a.pinned || heat(b) - heat(a));
    total = all.length;
    rows = all.slice((page - 1) * PAGE, page * PAGE);
  } else {
    const col = sort === "new" ? "created_at" : "last_at";
    total = (await env.DB.prepare(`SELECT COUNT(*) AS n FROM board_threads WHERE ${where}`).bind(...binds).first()).n;
    rows = (await env.DB.prepare(`SELECT * FROM board_threads WHERE ${where} ORDER BY pinned DESC, ${col} DESC LIMIT ? OFFSET ?`)
      .bind(...binds, PAGE, (page - 1) * PAGE).all()).results;
  }
  const who = await people(env, rows.flatMap((t) => [t.user_id, t.last_user_id]));
  let mine = new Set();
  if (u && rows.length) {
    const ids = rows.map((t) => t.op_post_id);
    mine = new Set((await env.DB.prepare(`SELECT post_id FROM board_votes WHERE kind = 'up' AND user_id = ? AND post_id IN (${ids.map(() => "?").join(",")})`)
      .bind(u.id, ...ids).all()).results.map((r) => r.post_id));
  }
  return { ok: true, sort, tag, page, pages: Math.max(1, Math.ceil(total / PAGE)), total, threads: rows.map((t) => ({ ...threadOut(t, who), voted: mine.has(t.op_post_id) })) };
}

async function listListings(env, url, u) {
  const q = url.searchParams;
  let where = "kind = 'listing' AND hidden = 0 AND expires_at > ?";
  const binds = [now()];
  if (LISTING_TYPES.includes(q.get("type"))) { where += " AND listing_type = ?"; binds.push(q.get("type")); }
  if (CATEGORIES.includes(q.get("cat"))) { where += " AND category = ?"; binds.push(q.get("cat")); }
  const max = int(q.get("max"));
  if (max != null && max >= 0) { where += " AND (price IS NULL OR price <= ?)"; binds.push(max); }
  if (q.get("photos") === "1") where += " AND photo_count > 0";
  let rows = (await env.DB.prepare(`SELECT * FROM board_threads WHERE ${where} ORDER BY created_at DESC LIMIT 500`).bind(...binds).all()).results;
  // Where distances are measured from: the browser's location, or a city/ZIP typed in.
  let from = null, fromLabel = null;
  const lat = Number(q.get("lat")), lng = Number(q.get("lng"));
  if (q.get("lat") && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) { from = { lat, lng }; fromLabel = "you"; }
  else if (line(q.get("near"), 80)) {
    from = await geocode(line(q.get("near"), 80));
    fromLabel = line(q.get("near"), 80);
    if (!from) return { ok: false, error: "Couldn't find that place. Try a ZIP code." };
  }
  for (const r of rows) r.miles = from && r.lat != null ? Math.round(miles(from, r)) : null;
  const within = int(q.get("within"));
  if (from && within) rows = rows.filter((r) => r.miles != null && r.miles <= within);
  let sort = ["closest", "new", "price"].includes(q.get("sort")) ? q.get("sort") : from ? "closest" : "new";
  if (sort === "closest" && !from) sort = "new";
  const pr = (r) => (r.price == null ? (r.listing_type === "free" ? 0 : 1e9) : r.price);
  rows.sort((a, b) => a.sold - b.sold || (sort === "closest" ? (a.miles ?? 1e9) - (b.miles ?? 1e9)
    : sort === "price" ? pr(a) - pr(b) : b.created_at.localeCompare(a.created_at)));
  const page = Math.min(Math.max(int(q.get("page")) || 1, 1), 50);
  const total = rows.length;
  rows = rows.slice((page - 1) * LISTING_PAGE, page * LISTING_PAGE);
  const who = await people(env, rows.map((t) => t.user_id));
  return { ok: true, sort, from: fromLabel, page, pages: Math.max(1, Math.ceil(total / LISTING_PAGE)), total,
    listings: rows.map((t) => ({ ...threadOut(t, who), miles: t.miles })) };
}

async function getThread(env, ctx, url, u, h) {
  const id = String(url.searchParams.get("id") || "");
  const t = await env.DB.prepare("SELECT * FROM board_threads WHERE id = ?").bind(id).first();
  if (!t || t.hidden) oops("That thread's gone.", 404);
  const page = Math.min(Math.max(int(url.searchParams.get("page")) || 1, 1), 500);
  const per = 50;
  const posts = (await env.DB.prepare("SELECT * FROM board_posts WHERE thread_id = ? AND hidden = 0 ORDER BY created_at ASC LIMIT ? OFFSET ?")
    .bind(id, per, (page - 1) * per).all()).results;
  const count = (await env.DB.prepare("SELECT COUNT(*) AS n FROM board_posts WHERE thread_id = ? AND hidden = 0").bind(id).first()).n;
  const ids = posts.map((p) => p.id);
  const quoteIds = [...new Set(posts.map((p) => p.quote_id).filter(Boolean))];
  const qm = (a) => a.map(() => "?").join(",");
  const [rx, mine, quotes] = ids.length ? await env.DB.batch([
    env.DB.prepare(`SELECT post_id, kind, COUNT(*) AS n FROM board_votes WHERE post_id IN (${qm(ids)}) GROUP BY post_id, kind`).bind(...ids),
    env.DB.prepare(`SELECT post_id, kind FROM board_votes WHERE user_id = ? AND post_id IN (${qm(ids)})`).bind(u ? u.id : "-", ...ids),
    env.DB.prepare(`SELECT p.id, p.body, p.hidden, u.handle FROM board_posts p LEFT JOIN board_users u ON u.id = p.user_id WHERE p.id IN (${qm(quoteIds.length ? quoteIds : ["-"])})`).bind(...(quoteIds.length ? quoteIds : ["-"])),
  ]) : [{ results: [] }, { results: [] }, { results: [] }];
  const who = await people(env, [t.user_id, t.last_user_id, ...posts.map((p) => p.user_id)]);
  const counts = {}, my = {};
  for (const r of rx.results) (counts[r.post_id] ||= {})[r.kind] = r.n;
  for (const r of mine.results) (my[r.post_id] ||= []).push(r.kind);
  const qById = Object.fromEntries(quotes.results.map((q) => [q.id, q.hidden ? { handle: q.handle, body: "[removed]" } : { handle: q.handle, body: q.body.slice(0, 400) }]));
  ctx.waitUntil(env.DB.prepare("UPDATE board_threads SET views = views + 1 WHERE id = ?").bind(id).run().catch(() => {}));
  const redo = new Set();
  for (const p of posts) {
    if (!p.route || redo.size >= 2) continue;
    const g = parse(p.route_geo, null);
    const stale = !g ? Date.now() - Date.parse(p.edited_at || p.created_at) > 120e3
      : !!g.fail && ((g.v || 1) < GEO_V || Date.now() - g.fail > 86400e3);
    if (stale) { redo.add(p.id); mapRoute(env, ctx, p.id, parse(p.route, null), h); continue; }
    // gas still to find: not looked up, cut off, or came back empty with an error (retry after 10 minutes)
    const gasDue = g && g.line && Date.now() - (g.gasTry || g.at || 0) > 40e3 && (g.gas == null
      || (!g.gas.length && (!g.gasAt || (g.gasErr && Date.now() - g.gasAt > 90e3)))); // no gasAt: from before gas was looked up on its own
    if (gasDue && redo.size < 2) {
      redo.add(`gas:${p.id}`);
      const tried = { ...g, gasTry: Date.now() };
      ctx.waitUntil(env.DB.prepare("UPDATE board_posts SET route_geo = ? WHERE id = ?").bind(JSON.stringify(tried), p.id).run()
        .then(() => fillGas(env, p.id, tried)).catch((err) => console.error("route gas", err)));
    }
  }
  let event = null;
  if (t.event_id) { const e = await h.eventsById(t.event_id); if (e) event = { id: e.id, title: e.title, start: e.start, end: e.end, startTime: e.startTime, city: e.city }; }
  // How to reach the seller. Contact details only go to signed-in members (keeps them away from scrapers).
  let contact = null, myConvo = null;
  if (t.kind === "listing") {
    const c = parse(t.contact, {}), mode = CONTACT_MODES.includes(c.mode) ? c.mode : "board";
    contact = mode === "show" && !u ? { mode, signIn: true } : { ...c, mode };
    if (u && t.user_id !== u.id) {
      const m = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_messages WHERE listing_id = ? AND buyer_id = ? AND hidden = 0").bind(t.id, u.id).first();
      if (m.n) myConvo = { buyerId: u.id, messages: m.n };
    }
  }
  return {
    ok: true, thread: threadOut(t, who), event, page, pages: Math.max(1, Math.ceil(count / per)), mine: u ? t.user_id === u.id : false,
    lat: t.lat, lng: t.lng, contact, myConvo,
    posts: posts.map((p) => ({
      id: p.id, op: !!p.is_op, body: p.body, createdAt: p.created_at, route: parse(p.route, null), photos: parse(p.photos, []),
      routeGeo: !p.route || redo.has(p.id) ? null : redo.has(`gas:${p.id}`) ? { ...parse(p.route_geo, {}), gas: null } : parse(p.route_geo, null),
      routePending: redo.has(p.id),
      editedAt: p.edited_at || null, quote: p.quote_id ? qById[p.quote_id] || null : null, user: who[p.user_id] || { handle: "[gone]" }, mine: u ? p.user_id === u.id : false,
      counts: counts[p.id] || {}, reacted: my[p.id] || [],
    })),
  };
}

// ---------------------------------------------------------------- writing
async function claimPhotos(env, u, raw) {
  if (raw == null || (Array.isArray(raw) && !raw.length)) return [];
  if (!Array.isArray(raw)) oops("Those photos didn't come through.");
  if (!(await photosOn(env))) oops("Photos aren't switched on yet.");
  const ids = [...new Set(raw.map(String))].filter((x) => /^[a-z2-9]{16}$/.test(x)).slice(0, MAX_PHOTOS);
  if (!ids.length) return [];
  const rows = (await env.DB.prepare(`SELECT id FROM board_photos WHERE user_id = ? AND post_id IS NULL AND id IN (${ids.map(() => "?").join(",")})`)
    .bind(u.id, ...ids).all()).results;
  const ok = new Set(rows.map((r) => r.id));
  return ids.filter((x) => ok.has(x));
}

async function paceCheck(env, u) {
  const last = await env.DB.prepare("SELECT created_at FROM board_posts WHERE user_id = ? ORDER BY created_at DESC LIMIT 1").bind(u.id).first();
  if (last && Date.now() - Date.parse(last.created_at) < 15_000) oops("Slow down a little. Give it a few seconds.", 429);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_posts WHERE user_id = ? AND created_at > ?").bind(u.id, ago(3600e3)).first();
  if (n.n >= 30) oops("That's a lot of posts for one hour. Take a break.", 429);
}

// The route card's map: worked out after the post is saved, then stored with it (see routegeo.js).
function mapRoute(env, ctx, postId, stops, h) {
  if (!stops || stops.length < 2) return;
  ctx.waitUntil((async () => {
    let events = [];
    try { events = h && h.events ? await h.events() : []; } catch {}
    const g = await buildRouteGeo(stops, geocode, fetch, 1100, eventFinder(events));
    await env.DB.prepare("UPDATE board_posts SET route_geo = ? WHERE id = ?").bind(JSON.stringify(g), postId).run();
    if (g.line) await fillGas(env, postId, g); // if this runs out of time, the next view picks it up
  })().catch((err) => console.error("route map", err)));
}
async function fillGas(env, postId, g) {
  const more = await gasAlong(g);
  if (more.gasErr) console.error("route gas", postId, more.gasErr);
  // only write if the route hasn't been redrawn meanwhile
  await env.DB.prepare("UPDATE board_posts SET route_geo = ? WHERE id = ? AND json_extract(route_geo, '$.at') = ?")
    .bind(JSON.stringify({ ...g, ...more }), postId, g.at).run();
}
// A stop that names an event on the calendar ("norcal cycle swap") lands on that event's spot:
// every word typed has to be in the event's name, venue or city. The next one coming up wins.
const FILLER = new Set(["the", "and", "a", "an", "at", "of", "in", "to", "on"]);
const words = (s) => String(s || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").split(" ").filter((w) => w && !FILLER.has(w));
function eventFinder(events) {
  const today = new Date().toISOString().slice(0, 10);
  const indexed = events.filter((e) => typeof e.lat === "number" && typeof e.lng === "number")
    .map((e) => {
      const w = words(`${e.title} ${e.venue || ""} ${e.city || ""}`);
      return { e, have: new Set([...w, ...w.slice(1).map((x, i) => w[i] + x)]), up: (e.end || e.start) >= today }; // "so cal" also counts as "socal"
    });
  return (q) => {
    const want = words(q);
    if (want.length < 2) return null; // one word ("oakland") is a place, not an event
    let best = null;
    for (const x of indexed) {
      if (!want.every((w) => x.have.has(w))) continue;
      if (!best || (x.up && !best.up) || (x.up === best.up && (x.up ? x.e.start < best.e.start : x.e.start > best.e.start))) best = x;
    }
    return best ? { lat: best.e.lat, lng: best.e.lng } : null;
  };
}

async function newThread(env, ctx, u, b, h) {
  mustPost(u);
  const kind = b.kind === "listing" ? "listing" : "post";
  const title = line(b.title, MAX_TITLE + 1);
  const body = para(b.body, MAX_BODY + 1);
  if (title.length < 4) oops("Give it a title.");
  if (title.length > MAX_TITLE) oops(`Keep the title under ${MAX_TITLE} characters.`);
  if (kind === "post" && !body) oops("Say something first.");
  if (body.length > MAX_BODY) oops(`Keep it under ${MAX_BODY} characters.`);
  await checkText(env, title, "title");
  await checkText(env, body);
  await paceCheck(env, u);
  const since = kind === "post" ? ago(3600e3) : ago(86400e3);
  const made = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_threads WHERE user_id = ? AND kind = ? AND created_at > ?").bind(u.id, kind, since).first();
  if (made.n >= (kind === "post" ? 5 : 8)) oops(kind === "post" ? "That's enough new threads for an hour." : "That's enough listings for one day.", 429);
  const route = cleanRoute(b.route);
  if (route) for (const s of route) await checkText(env, s, "route");
  const photos = await claimPhotos(env, u, b.photos);
  const tags = [...new Set((Array.isArray(b.tags) ? b.tags : []).map(String))].filter((x) => BOARD_TAGS.includes(x)).slice(0, 3);
  let eventId = null;
  if (kind === "post" && b.eventId) {
    const e = await h.eventsById(String(b.eventId));
    if (!e) oops("That event isn't on the calendar.");
    eventId = e.id;
  }
  const L = { listing_type: null, price: null, category: null, city: null, lat: null, lng: null, expires_at: null, contact: null };
  if (kind === "listing") {
    Object.assign(L, await listingFields(env, b));
    L.expires_at = ahead(LISTING_DAYS * 86400e3);
  }
  const tid = rid(10), pid = rid(12), at = now();
  const stmts = [
    env.DB.prepare(`INSERT INTO board_threads (id, kind, user_id, op_post_id, title, tags, event_id, created_at, last_at, last_user_id, has_route, photo_count, cover_photo,
      listing_type, price, category, city, lat, lng, expires_at, contact) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
      .bind(tid, kind, u.id, pid, title, JSON.stringify(tags), eventId, at, at, u.id, route ? 1 : 0, photos.length, photos[0] || null,
        L.listing_type, L.price, L.category, L.city, L.lat, L.lng, L.expires_at, L.contact),
    env.DB.prepare("INSERT INTO board_posts (id, thread_id, user_id, body, route, photos, created_at, is_op) VALUES (?, ?, ?, ?, ?, ?, ?, 1)")
      .bind(pid, tid, u.id, body, route ? JSON.stringify(route) : null, JSON.stringify(photos), at),
  ];
  if (photos.length) stmts.push(env.DB.prepare(`UPDATE board_photos SET post_id = ? WHERE id IN (${photos.map(() => "?").join(",")})`).bind(pid, ...photos));
  await env.DB.batch(stmts);
  mapRoute(env, ctx, pid, route, h);
  return { ok: true, id: tid };
}

async function listingFields(env, b, prev = null) {
  if (!LISTING_TYPES.includes(b.listingType)) oops("For sale, wanted, trade or free?");
  if (!CATEGORIES.includes(b.category)) oops("Pick a category.");
  const L = { listing_type: b.listingType, category: b.category, price: null };
  const money = (v) => int(String(v ?? "").replace(/[$,\s]/g, ""));
  if (b.listingType === "sell") {
    const p = money(b.price);
    if (p == null || p < 0 || p > 1_000_000) oops("Put a price on it, in whole dollars.");
    L.price = p;
  } else if (b.listingType === "free") L.price = 0;
  else if (b.price !== "" && b.price != null) { const p = money(b.price); if (p != null && p >= 0 && p <= 1_000_000) L.price = p; }
  L.city = line(b.city, 60);
  if (!L.city) oops("Where is it? A city or ZIP is enough.");
  await checkText(env, L.city, "city");
  if (prev && prev.city === L.city) { L.lat = prev.lat; L.lng = prev.lng; }
  else { const g = await geocode(L.city); L.lat = g ? g.lat : null; L.lng = g ? g.lng : null; }
  // An edit from a page loaded before contact options existed sends none: keep what the listing had.
  L.contact = b.contact === undefined && prev ? prev.contact ?? null : JSON.stringify(await cleanContact(env, b.contact));
  return L;
}

// How buyers reach the seller: "board" (ask in the replies), "relay" (private messages on the board)
// or "show" (phone, email and/or Instagram, shown to signed-in members only).
async function cleanContact(env, raw) {
  const c = raw && typeof raw === "object" ? raw : {};
  const mode = CONTACT_MODES.includes(c.mode) ? c.mode : "board";
  if (mode !== "show") return { mode };
  const out = { mode };
  const phone = line(c.phone, 30);
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (!/^[+()\d\s.-]+$/.test(phone) || digits.length < 10 || digits.length > 15) oops("That phone number doesn't look right. Include the area code.");
    out.phone = phone;
    if (c.texts) out.texts = true;
  }
  const email = line(c.email, 200).toLowerCase();
  if (email) {
    if (!EMAIL_OK.test(email)) oops("That contact email doesn't look right.");
    out.email = email;
  }
  const ig = line(c.instagram, 80).replace(/^@+/, "").replace(/^(?:https?:\/\/)?(?:www\.)?instagram\.com\//i, "").replace(/[/?#].*$/, "");
  if (ig) {
    if (!/^[A-Za-z0-9._]{1,30}$/.test(ig)) oops("That Instagram handle doesn't look right.");
    if (blocked(ig, await filter(env))) oops("Pick something else.");
    out.instagram = ig;
  }
  if (!out.phone && !out.email && !out.instagram) oops("Add a phone number, an email or an Instagram handle, or pick another way for buyers to reach you.");
  return out;
}

// Editing your own post. The first post of a thread also carries the thread's title and tags
// (or, for a listing, its type, price, category and place). Photos can be removed or added, up to 8.
async function edit(env, ctx, u, b, h) {
  mustPost(u);
  const p = await env.DB.prepare("SELECT * FROM board_posts WHERE id = ?").bind(String(b.postId || "")).first();
  if (!p || p.hidden) oops("That post's gone.", 404);
  if (p.user_id !== u.id) oops("You can only edit your own posts.", 403);
  const t = await env.DB.prepare("SELECT * FROM board_threads WHERE id = ?").bind(p.thread_id).first();
  if (!t || t.hidden) oops("That thread's gone.", 404);
  if (t.locked) oops("This thread is locked.");
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_posts WHERE user_id = ? AND edited_at > ?").bind(u.id, ago(3600e3)).first();
  if (n.n >= 30) oops("That's a lot of edits for one hour. Take a break.", 429);
  const body = para(b.body, MAX_BODY + 1);
  const route = cleanRoute(b.route);
  if (body.length > MAX_BODY) oops(`Keep it under ${MAX_BODY} characters.`);
  await checkText(env, body);
  if (route) for (const s of route) await checkText(env, s, "route");
  // photos: keep the ones still listed, claim any new uploads, drop the rest
  const had = parse(p.photos, []);
  const wanted = Array.isArray(b.photos) ? [...new Set(b.photos.map(String))] : had;
  const keep = had.filter((x) => wanted.includes(x));
  const fresh = wanted.some((x) => !had.includes(x)) ? await claimPhotos(env, u, wanted.filter((x) => !had.includes(x))) : [];
  const photos = [...keep, ...fresh].slice(0, MAX_PHOTOS);
  const gone = had.filter((x) => !photos.includes(x));
  if (!body && !route && !photos.length) oops("A post can't be empty.");
  const at = now();
  const routeChanged = JSON.stringify(route) !== JSON.stringify(parse(p.route, null));
  const stmts = [env.DB.prepare("UPDATE board_posts SET body = ?, route = ?, photos = ?, edited_at = ? WHERE id = ?")
    .bind(body, route ? JSON.stringify(route) : null, JSON.stringify(photos), at, p.id)];
  if (routeChanged) stmts.push(env.DB.prepare("UPDATE board_posts SET route_geo = NULL WHERE id = ?").bind(p.id));
  if (fresh.length) stmts.push(env.DB.prepare(`UPDATE board_photos SET post_id = ? WHERE id IN (${fresh.map(() => "?").join(",")})`).bind(p.id, ...fresh));
  if (gone.length) stmts.push(env.DB.prepare(`DELETE FROM board_photos WHERE post_id = ? AND id IN (${gone.map(() => "?").join(",")})`).bind(p.id, ...gone));
  if (p.is_op) {
    const title = line(b.title, MAX_TITLE + 1);
    if (title.length < 4) oops("Give it a title.");
    if (title.length > MAX_TITLE) oops(`Keep the title under ${MAX_TITLE} characters.`);
    await checkText(env, title, "title");
    if (t.kind === "post") {
      if (!body) oops("Say something first.");
      const tags = [...new Set((Array.isArray(b.tags) ? b.tags : []).map(String))].filter((x) => BOARD_TAGS.includes(x)).slice(0, 3);
      let eventId = null;
      if (b.eventId) { const e = await h.eventsById(String(b.eventId)); if (!e) oops("That event isn't on the calendar."); eventId = e.id; }
      stmts.push(env.DB.prepare("UPDATE board_threads SET title = ?, tags = ?, event_id = ?, has_route = ?, photo_count = ?, cover_photo = ? WHERE id = ?")
        .bind(title, JSON.stringify(tags), eventId, route ? 1 : 0, photos.length, photos[0] || null, t.id));
    } else {
      const L = await listingFields(env, b, t);
      stmts.push(env.DB.prepare(`UPDATE board_threads SET title = ?, listing_type = ?, price = ?, category = ?, city = ?, lat = ?, lng = ?,
          has_route = ?, photo_count = ?, cover_photo = ?, contact = ? WHERE id = ?`)
        .bind(title, L.listing_type, L.price, L.category, L.city, L.lat, L.lng, route ? 1 : 0, photos.length, photos[0] || null, L.contact, t.id));
    }
  }
  await env.DB.batch(stmts);
  if (routeChanged) mapRoute(env, ctx, p.id, route, h);
  if (gone.length) await purgePhotoCache(gone);
  return { ok: true };
}
async function purgePhotoCache(ids) {
  try { for (const id of ids) await caches.default.delete(`https://motocal.co/bp/${id}`); } catch {}
}

async function reply(env, ctx, u, b, h) {
  mustPost(u);
  const t = await env.DB.prepare("SELECT * FROM board_threads WHERE id = ?").bind(String(b.threadId || "")).first();
  if (!t || t.hidden) oops("That thread's gone.", 404);
  if (t.locked) oops("This thread is locked.");
  const body = para(b.body, MAX_BODY + 1);
  const route = cleanRoute(b.route);
  const photos = await claimPhotos(env, u, b.photos);
  if (!body && !route && !photos.length) oops("Say something first.");
  if (body.length > MAX_BODY) oops(`Keep it under ${MAX_BODY} characters.`);
  await checkText(env, body);
  if (route) for (const s of route) await checkText(env, s, "route");
  await paceCheck(env, u);
  let quote = null;
  if (b.quoteId) {
    const q = await env.DB.prepare("SELECT id FROM board_posts WHERE id = ? AND thread_id = ? AND hidden = 0").bind(String(b.quoteId), t.id).first();
    quote = q ? q.id : null;
  }
  const pid = rid(12), at = now();
  const stmts = [
    env.DB.prepare("INSERT INTO board_posts (id, thread_id, user_id, body, quote_id, route, photos, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(pid, t.id, u.id, body, quote, route ? JSON.stringify(route) : null, JSON.stringify(photos), at),
    env.DB.prepare("UPDATE board_threads SET replies = replies + 1, last_at = ?, last_user_id = ? WHERE id = ?").bind(at, u.id, t.id),
  ];
  if (photos.length) stmts.push(env.DB.prepare(`UPDATE board_photos SET post_id = ? WHERE id IN (${photos.map(() => "?").join(",")})`).bind(pid, ...photos));
  await env.DB.batch(stmts);
  mapRoute(env, ctx, pid, route, h);
  return { ok: true, id: pid };
}

async function vote(env, u, b) {
  mustPost(u);
  const kind = String(b.kind || "");
  if (!REACTIONS.includes(kind)) oops("Which reaction?");
  const p = await env.DB.prepare("SELECT id, thread_id, user_id, is_op FROM board_posts WHERE id = ? AND hidden = 0").bind(String(b.postId || "")).first();
  if (!p) oops("That post's gone.", 404);
  if (kind === "up" && p.user_id === u.id) oops("Can't upvote your own post.");
  const had = await env.DB.prepare("SELECT 1 AS x FROM board_votes WHERE post_id = ? AND user_id = ? AND kind = ?").bind(p.id, u.id, kind).first();
  const stmts = [had
    ? env.DB.prepare("DELETE FROM board_votes WHERE post_id = ? AND user_id = ? AND kind = ?").bind(p.id, u.id, kind)
    : env.DB.prepare("INSERT OR IGNORE INTO board_votes (post_id, user_id, kind, created_at) VALUES (?, ?, ?, ?)").bind(p.id, u.id, kind, now())];
  if (kind === "up" && p.is_op) stmts.push(env.DB.prepare("UPDATE board_threads SET score = (SELECT COUNT(*) FROM board_votes WHERE post_id = ? AND kind = 'up') WHERE id = ?").bind(p.id, p.thread_id));
  await env.DB.batch(stmts);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_votes WHERE post_id = ? AND kind = ?").bind(p.id, kind).first();
  return { ok: true, on: !had, count: n.n };
}

async function flag(env, u, b) {
  mustPost(u);
  const p = await env.DB.prepare("SELECT id, thread_id, user_id, is_op FROM board_posts WHERE id = ? AND hidden = 0").bind(String(b.postId || "")).first();
  if (!p) return { ok: true };
  if (p.user_id === u.id) oops("That's your own post.");
  await env.DB.prepare("INSERT OR IGNORE INTO board_flags (post_id, user_id, created_at) VALUES (?, ?, ?)").bind(p.id, u.id, now()).run();
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_flags WHERE post_id = ?").bind(p.id).first();
  if (n.n >= FLAGS_TO_HIDE) await hidePost(env, p, true);
  return { ok: true };
}

async function hidePost(env, p, hide) {
  const stmts = [env.DB.prepare("UPDATE board_posts SET hidden = ? WHERE id = ?").bind(hide ? 1 : 0, p.id)];
  if (p.is_op) stmts.push(env.DB.prepare("UPDATE board_threads SET hidden = ? WHERE id = ?").bind(hide ? 1 : 0, p.thread_id));
  else stmts.push(env.DB.prepare("UPDATE board_threads SET replies = MAX(0, replies + ?) WHERE id = ?").bind(hide ? -1 : 1, p.thread_id));
  await env.DB.batch(stmts);
}

async function markSold(env, u, b) {
  mustPost(u);
  const t = await env.DB.prepare("SELECT id, user_id, kind FROM board_threads WHERE id = ?").bind(String(b.threadId || "")).first();
  if (!t || t.kind !== "listing") oops("That listing's gone.", 404);
  if (t.user_id !== u.id) oops("That's not your listing.", 403);
  await env.DB.prepare("UPDATE board_threads SET sold = ? WHERE id = ?").bind(b.sold ? 1 : 0, t.id).run();
  return { ok: true, sold: !!b.sold };
}

// ---------------------------------------------------------------- private messages (the relay)
// A buyer starts a conversation on a listing whose seller chose private messages; after that either
// side can write. Nobody sees the other's email. The recipient gets one email heads-up per conversation
// until they read it, so a quick back-and-forth doesn't flood their inbox.
async function sendMessage(env, ctx, u, b) {
  mustPost(u);
  const t = await env.DB.prepare("SELECT id, user_id, kind, title, hidden, contact, expires_at FROM board_threads WHERE id = ?").bind(String(b.listingId || "")).first();
  if (!t || t.kind !== "listing" || t.hidden) oops("That listing's gone.", 404);
  const selling = t.user_id === u.id;
  const buyer = selling ? String(b.buyerId || "") : u.id;
  const to = selling ? buyer : t.user_id;
  const started = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_messages WHERE listing_id = ? AND buyer_id = ?").bind(t.id, buyer).first();
  if (selling && !started.n) oops("Nobody's messaged you about this one yet.", 404);
  if (!started.n) {
    if (parse(t.contact, {}).mode !== "relay") oops("This seller isn't taking private messages. Ask on the listing instead.");
    if (t.expires_at < now()) oops("This listing has run out.");
    const fresh = await env.DB.prepare("SELECT COUNT(DISTINCT listing_id) AS n FROM board_messages WHERE buyer_id = ? AND from_id = ? AND created_at > ?").bind(u.id, u.id, ago(86400e3)).first();
    if (fresh.n >= 15) oops("That's a lot of new conversations for one day. Try again tomorrow.", 429);
  }
  const body = para(b.body, MAX_MESSAGE + 1);
  if (!body) oops("Say something first.");
  if (body.length > MAX_MESSAGE) oops(`Keep it under ${MAX_MESSAGE} characters.`);
  await checkText(env, body, "message", { emails: true });
  const last = await env.DB.prepare("SELECT created_at FROM board_messages WHERE from_id = ? ORDER BY created_at DESC LIMIT 1").bind(u.id).first();
  if (last && Date.now() - Date.parse(last.created_at) < 4_000) oops("Slow down a little.", 429);
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_messages WHERE from_id = ? AND created_at > ?").bind(u.id, ago(3600e3)).first();
  if (n.n >= 60) oops("That's a lot of messages for one hour. Take a break.", 429);
  const id = rid(12), at = now();
  await env.DB.prepare("INSERT INTO board_messages (id, listing_id, buyer_id, from_id, to_id, body, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .bind(id, t.id, buyer, u.id, to, body, at).run();
  // email heads-up: only when this is the first unread message to them in this conversation
  if (emailOn(env)) {
    const unread = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_messages WHERE listing_id = ? AND buyer_id = ? AND to_id = ? AND read_at IS NULL AND hidden = 0")
      .bind(t.id, buyer, to).first();
    const r = unread.n === 1 && await env.DB.prepare("SELECT handle, email, banned_until FROM board_users WHERE id = ?").bind(to).first();
    if (r && !banned(r)) {
      const link = `https://motocal.co/board?view=inbox&l=${encodeURIComponent(t.id)}&b=${encodeURIComponent(buyer)}`;
      const about = selling ? `the ${t.title} listing` : `your listing "${t.title}"`;
      ctx.waitUntil(fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${env.RESEND_API_KEY}`, "content-type": "application/json" },
        body: JSON.stringify({
          from: env.BOARD_EMAIL_FROM, to: r.email, subject: `${u.handle} sent you a message on the Moto Cal board`,
          text: `Hey ${r.handle},\n\n${u.handle} sent you a message about ${about}:\n\n${body}\n\n`
            + `Reply on the board (your email stays private; replying to this email won't reach them):\n${link}\n\n`
            + `You get one email per conversation until you read it. Never send money before you've seen the part, and meet somewhere public.\n`,
        }),
      }).catch((err) => console.error("message email", err)));
    }
  }
  return { ok: true, id, buyerId: buyer };
}

// Your conversations, newest first, with the other person's handle and how many you haven't read.
async function inbox(env, u) {
  const rows = (await env.DB.prepare(`SELECT m.listing_id, m.buyer_id, MAX(m.created_at) AS last_at, COUNT(*) AS n,
      SUM(CASE WHEN m.to_id = ? AND m.read_at IS NULL THEN 1 ELSE 0 END) AS unread,
      (SELECT x.body FROM board_messages x WHERE x.listing_id = m.listing_id AND x.buyer_id = m.buyer_id AND x.hidden = 0 ORDER BY x.created_at DESC LIMIT 1) AS last_body,
      (SELECT x.from_id FROM board_messages x WHERE x.listing_id = m.listing_id AND x.buyer_id = m.buyer_id AND x.hidden = 0 ORDER BY x.created_at DESC LIMIT 1) AS last_from
    FROM board_messages m WHERE (m.from_id = ? OR m.to_id = ?) AND m.hidden = 0
    GROUP BY m.listing_id, m.buyer_id ORDER BY last_at DESC LIMIT 100`).bind(u.id, u.id, u.id).all()).results;
  if (!rows.length) return { ok: true, convos: [] };
  const ids = [...new Set(rows.map((r) => r.listing_id))];
  const listings = Object.fromEntries((await env.DB.prepare(`SELECT id, user_id, title, sold, hidden, cover_photo FROM board_threads WHERE id IN (${ids.map(() => "?").join(",")})`)
    .bind(...ids).all()).results.map((t) => [t.id, t]));
  const otherOf = (r) => { const t = listings[r.listing_id]; return !t ? null : t.user_id === u.id ? r.buyer_id : t.user_id; };
  const who = await people(env, rows.map(otherOf));
  return {
    ok: true,
    convos: rows.filter((r) => listings[r.listing_id]).map((r) => {
      const t = listings[r.listing_id], other = who[otherOf(r)] || {};
      return {
        listingId: r.listing_id, buyerId: r.buyer_id, title: t.title, sold: !!t.sold, gone: !!t.hidden, cover: t.hidden ? null : t.cover_photo,
        role: t.user_id === u.id ? "selling" : "buying", other: { handle: other.handle || "[gone]", bike: other.bike || "" },
        lastAt: r.last_at, lastBody: String(r.last_body || "").slice(0, 160), lastFromMe: r.last_from === u.id, unread: r.unread, messages: r.n,
      };
    }),
  };
}

// One conversation. Opening it marks what was sent to you as read.
async function convo(env, url, u) {
  const lid = String(url.searchParams.get("l") || ""), buyer = String(url.searchParams.get("b") || "");
  const t = await env.DB.prepare("SELECT * FROM board_threads WHERE id = ? AND kind = 'listing'").bind(lid).first();
  if (!t) oops("That conversation's gone.", 404);
  const selling = t.user_id === u.id;
  if (!selling && buyer !== u.id) oops("That conversation isn't yours.", 403);
  const msgs = (await env.DB.prepare("SELECT id, from_id, body, created_at FROM board_messages WHERE listing_id = ? AND buyer_id = ? AND hidden = 0 ORDER BY created_at ASC LIMIT 300")
    .bind(lid, buyer).all()).results;
  if (!msgs.length) oops("That conversation's gone.", 404);
  const read = await env.DB.prepare("UPDATE board_messages SET read_at = ? WHERE listing_id = ? AND buyer_id = ? AND to_id = ? AND read_at IS NULL")
    .bind(now(), lid, buyer, u.id).run();
  const otherId = selling ? buyer : t.user_id;
  const who = await people(env, [t.user_id, otherId]);
  return {
    ok: true, role: selling ? "selling" : "buying", buyerId: buyer, cleared: (read.meta && read.meta.changes) || 0,
    listing: { ...threadOut(t, who), gone: !!t.hidden },
    other: who[otherId] || { handle: "[gone]" },
    otherBanned: !!(who[otherId] && who[otherId].banned),
    messages: msgs.map((m) => ({ id: m.id, mine: m.from_id === u.id, body: m.body, createdAt: m.created_at })),
  };
}

// Photos: the browser resizes to 1600 px and re-encodes as JPEG (which drops GPS and camera data)
// before sending. Here we only check it really is an image, not too big, and not too many a day.
async function upload(env, u, request) {
  mustPost(u);
  if (!(await photosOn(env))) oops("Photos aren't switched on yet.");
  const type = (request.headers.get("content-type") || "").split(";")[0].trim();
  if (!["image/jpeg", "image/png", "image/webp"].includes(type)) oops("Send a JPEG, PNG or WebP.");
  const len = int(request.headers.get("content-length"));
  if (len != null && len > MAX_PHOTO_BYTES) oops("That photo's too big.");
  const buf = new Uint8Array(await request.arrayBuffer());
  if (buf.byteLength > MAX_PHOTO_BYTES || buf.byteLength < 100) oops("That photo's too big or empty.");
  const jpg = buf[0] === 0xff && buf[1] === 0xd8, png = buf[0] === 0x89 && buf[1] === 0x50, webp = buf[8] === 0x57 && buf[9] === 0x45;
  if (!(jpg || png || webp)) oops("That isn't a photo.");
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM board_photos WHERE user_id = ? AND created_at > ?").bind(u.id, ago(86400e3)).first();
  if (n.n >= 40) oops("That's enough photos for today.", 429);
  const id = rid(16);
  await env.DB.prepare("INSERT INTO board_photos (id, user_id, type, data, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(id, u.id, jpg ? "image/jpeg" : png ? "image/png" : "image/webp", buf, now()).run();
  return { ok: true, id };
}

export async function servePhoto(request, env, ctx, id) {
  if (!/^[a-z2-9]{16}$/.test(id) || !env.DB) return new Response("Not found.", { status: 404 });
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  await ensureSchema(env);
  const r = await env.DB.prepare("SELECT type, data FROM board_photos WHERE id = ? AND post_id IS NOT NULL").bind(id).first();
  if (!r) return new Response("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
  const res = new Response(new Uint8Array(r.data), {
    headers: { "content-type": r.type, "cache-control": "public, max-age=86400", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'" },
  });
  ctx.waitUntil(cache.put(request, res.clone()));
  return res;
}

// Daily tidy (from the Worker's cron): photos never attached to a post, expired sessions and links.
export async function boardDaily(env) {
  await ensureSchema(env);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM board_photos WHERE post_id IS NULL AND created_at < ?").bind(ago(86400e3)),
    env.DB.prepare("DELETE FROM board_sessions WHERE expires_at < ?").bind(now()),
    env.DB.prepare("DELETE FROM board_links WHERE expires_at < ?").bind(ago(86400e3)),
    env.DB.prepare("DELETE FROM board_tries WHERE at < ?").bind(ago(86400e3)),
    // private messages don't hang around forever
    env.DB.prepare("DELETE FROM board_messages WHERE created_at < ?").bind(ago(MESSAGE_DAYS * 86400e3)),
  ]);
}

// ---------------------------------------------------------------- admin (behind ADMIN_PASSWORD, from worker.js)
export async function boardAdmin(request, env, url) {
  await ensureSchema(env);
  if (request.method === "GET") {
    const [posts, users, s] = await env.DB.batch([
      env.DB.prepare(`SELECT p.id, p.thread_id, p.body, p.created_at, p.hidden, p.is_op, p.photos, t.title, t.kind, t.pinned, t.locked, u.handle, u.id AS user_id,
          (SELECT COUNT(*) FROM board_flags f WHERE f.post_id = p.id) AS flags
        FROM board_posts p JOIN board_threads t ON t.id = p.thread_id LEFT JOIN board_users u ON u.id = p.user_id
        ORDER BY flags > 0 DESC, p.created_at DESC LIMIT 150`),
      env.DB.prepare(`SELECT u.id, u.handle, u.email, u.bike, u.created_at, u.banned_until,
          (SELECT COUNT(*) FROM board_posts p WHERE p.user_id = u.id) AS posts FROM board_users u ORDER BY u.created_at DESC LIMIT 200`),
      env.DB.prepare("SELECT k, v FROM board_settings"),
    ]);
    const settings = Object.fromEntries(s.results.map((r) => [r.k, r.v]));
    return { ok: true, photos: settings.photos === "1", posts: posts.results.map((p) => ({ ...p, photos: parse(p.photos, []).length })), users: users.results };
  }
  let b;
  try { b = await request.json(); } catch { return { ok: false, error: "Bad request." }; }
  const a = String(b.action || "");
  if (a === "photos") {
    await env.DB.prepare("INSERT INTO board_settings (k, v) VALUES ('photos', ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v").bind(b.on ? "1" : "0").run();
    return { ok: true, photos: !!b.on };
  }
  if (["hide", "restore", "delete"].includes(a)) {
    const p = await env.DB.prepare("SELECT id, thread_id, user_id, is_op, hidden, photos FROM board_posts WHERE id = ?").bind(String(b.postId || "")).first();
    if (!p) return { ok: false, error: "That post is gone." };
    if (a === "restore") { if (p.hidden) await hidePost(env, p, false); await env.DB.prepare("DELETE FROM board_flags WHERE post_id = ?").bind(p.id).run(); }
    else {
      if (!p.hidden) await hidePost(env, p, true);
      if (a === "delete") { // for good: the photos go too
        await env.DB.prepare("DELETE FROM board_photos WHERE post_id = ?").bind(p.id).run();
        await purgePhotoCache(parse(p.photos, []));
        await env.DB.prepare("UPDATE board_posts SET photos = '[]' WHERE id = ?").bind(p.id).run();
      }
    }
    return { ok: true };
  }
  if (["pin", "unpin", "lock", "unlock"].includes(a)) {
    const col = a.endsWith("pin") ? "pinned" : "locked";
    await env.DB.prepare(`UPDATE board_threads SET ${col} = ? WHERE id = ?`).bind(a.startsWith("un") ? 0 : 1, String(b.threadId || "")).run();
    return { ok: true };
  }
  if (a === "ban" || a === "unban") {
    const days = Math.min(Math.max(int(b.days) || 30, 1), 3650);
    const uid = String(b.userId || "");
    await env.DB.prepare("UPDATE board_users SET banned_until = ? WHERE id = ?").bind(a === "ban" ? ahead(days * 86400e3) : null, uid).run();
    if (a === "ban" && b.hideAll) {
      const ps = (await env.DB.prepare("SELECT id, thread_id, user_id, is_op FROM board_posts WHERE user_id = ? AND hidden = 0").bind(uid).all()).results;
      for (const p of ps) await hidePost(env, p, true);
    }
    // a banned account's private messages disappear from everyone's inbox (a scammer's pitch with them)
    await env.DB.prepare("UPDATE board_messages SET hidden = ? WHERE from_id = ?").bind(a === "ban" ? 1 : 0, uid).run();
    return { ok: true };
  }
  return { ok: false, error: "Not found." };
}

// board_auth (password hashes, phone numbers) is left out on purpose: after a restore people sign in with an
// emailed link and set a new password.
export const BOARD_BACKUP_TABLES = ["board_users", "board_threads", "board_posts", "board_votes", "board_flags", "board_settings", "board_messages"];
