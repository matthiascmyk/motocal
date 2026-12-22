// Reads the last 30 days of posts from the watchlist accounts in scout/sources.json through
// Instagram's Business Discovery API and writes <outDir>/latest.json for the scout.
// The workflow stores it on the ig-cache branch as a single commit, replaced every day,
// so no history of other accounts' captions builds up. Skips quietly until the secrets exist.
import { readFileSync, writeFileSync, mkdirSync, unlinkSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const execFileAsync = (cmd, args, opts) => promisify(execFile)(cmd, args, opts).then((r) => r.stdout);

const TOKEN = process.env.IG_ACCESS_TOKEN, IGID = process.env.IG_USER_ID;
const outDir = process.argv[2] || "ig-out";
if (!TOKEN || !IGID) { console.log("No Instagram token yet (IG_ACCESS_TOKEN / IG_USER_ID secrets). Skipping."); process.exit(0); }

// Two schedule times run an hour apart as a backup, because GitHub sometimes skips a scheduled run.
// Read Instagram at most once per 6 hours on a schedule, so the backup never doubles up on Meta.
if (process.env.GITHUB_EVENT_NAME === "schedule" && process.env.PREVIOUS_CACHE) {
  try {
    const prev = JSON.parse(readFileSync(process.env.PREVIOUS_CACHE));
    if (!prev.stale && Date.now() - Date.parse(prev.fetched) < 6 * 3600e3) { console.log(`Cache is fresh (read ${prev.fetched}); skipping this scheduled read.`); process.exit(0); }
  } catch {}
}

const { instagram = [], hashtags = [] } = JSON.parse(readFileSync(new URL("../scout/sources.json", import.meta.url)));
const since = Date.now() - 45 * 864e5;
const out = { fetched: new Date().toISOString(), note: "Scout input only. Never copy captions onto the site.", accounts: {}, errors: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// The last good cache: accounts that can't be read tonight keep their posts from it (marked stale),
// and posts already read keep their flyer text, so the OCR only runs on new images.
let prevCache = null;
try { if (process.env.PREVIOUS_CACHE) prevCache = JSON.parse(readFileSync(process.env.PREVIOUS_CACHE)); } catch {}

// Meta caps how many calls the app makes per rolling hour (error #4, "Application request limit reached").
// Pace the reads so a long watchlist spreads over more than an hour, watch the usage Meta reports back,
// and stop at the first limit error instead of knocking on every remaining account.
const PER_HOUR = 180;
const PACE = instagram.length + 2 > PER_HOUR ? Math.ceil(3600e3 / PER_HOUR) : 4000;
const LIMIT_CODES = new Set([4, 17, 32, 613, 80001, 80002]);
const isLimit = (e) => !!e && (LIMIT_CODES.has(e.code) || /request limit|rate limit|too many calls/i.test(e.message || ""));
let limited = null; // the error message once Meta says stop
let pauses = 0;
async function watchUsage(r) {
  try {
    const u = JSON.parse(r.headers.get("x-app-usage") || "{}");
    const pct = Math.max(u.call_count || 0, u.total_time || 0, u.total_cputime || 0);
    if (pct >= 90 && pauses < 3) { pauses++; console.log(`Meta reports ${pct}% of the hourly limit used; pausing 10 minutes.`); await sleep(600e3); }
  } catch {}
}

for (const handle of instagram) {
  if (limited) { out.errors[handle] = `not read: Meta's request limit was reached earlier in this read (${limited})`; continue; }
  const fields = `business_discovery.username(${handle}){username,name,website,media.limit(25){caption,timestamp,permalink,media_type,media_url,thumbnail_url}}`;
  const url = `https://graph.facebook.com/v21.0/${IGID}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(TOKEN)}`;
  try {
    const r = await fetch(url);
    const j = await r.json();
    await watchUsage(r);
    if (j.error) { out.errors[handle] = j.error.message; if (isLimit(j.error)) limited = j.error.message; continue; }
    const bd = j.business_discovery || {};
    out.accounts[handle] = {
      name: bd.name || null,
      website: bd.website || null,
      posts: ((bd.media && bd.media.data) || [])
        .filter((m) => Date.parse(m.timestamp) >= since)
        .map((m) => ({ when: m.timestamp, url: m.permalink, kind: m.media_type, image: m.media_url || m.thumbnail_url || null, caption: m.caption || "" })),
    };
  } catch (err) {
    out.errors[handle] = String(err && err.message || err);
  }
  await sleep(PACE);
}
// Hashtag search: the last 24 hours of public posts under each hashtag (Instagram's Hashtag Search API).
// Instagram allows 30 different hashtags per rolling 7 days, so the list stays short and fixed.
// These posts carry no account name, so to the scout they are leads only, never confirmation.
out.hashtags = {};
for (const tag of limited ? [] : hashtags.slice(0, 20)) {
  const api = (path, params) => fetch(`https://graph.facebook.com/v21.0/${path}?${new URLSearchParams({ ...params, access_token: TOKEN })}`).then((r) => r.json());
  try {
    const found = await api("ig_hashtag_search", { user_id: IGID, q: tag });
    if (found.error) {
      out.errors[`#${tag}`] = found.error.message;
      // A permission problem won't fix itself mid-run; don't keep knocking (Meta flags that).
      if ([10, 200, 190].includes(found.error.code) || /permission|access/i.test(found.error.message)) break;
      continue;
    }
    const id = found.data && found.data[0] && found.data[0].id;
    if (!id) continue;
    await sleep(4000);
    const media = await api(`${id}/recent_media`, { user_id: IGID, limit: "25", fields: "caption,timestamp,permalink,media_type,media_url" });
    if (media.error) { out.errors[`#${tag}`] = media.error.message; continue; }
    out.hashtags[tag] = (media.data || []).map((m) => ({ when: m.timestamp, url: m.permalink, kind: m.media_type, image: m.media_url || null, caption: m.caption || "" }));
  } catch (err) {
    out.errors[`#${tag}`] = String(err && err.message || err);
  }
  await sleep(4000);
}

// Posts that tag @motocal69 in the photo: people pointing us at their event. Instagram's /tags edge
// lists media the account is tagged in (caption @mentions only arrive by webhook, so they aren't here).
out.tagged = [];
if (limited) out.errors["@tagged"] = "not read: Meta's request limit was reached earlier in this read";
else try {
  const r = await fetch(`https://graph.facebook.com/v21.0/${IGID}/tags?${new URLSearchParams({ fields: "caption,timestamp,permalink,media_type,media_url,thumbnail_url,username", limit: "50", access_token: TOKEN })}`);
  const j = await r.json();
  if (j.error) out.errors["@tagged"] = j.error.message;
  else out.tagged = (j.data || []).filter((m) => Date.parse(m.timestamp) >= since)
    .map((m) => ({ when: m.timestamp, url: m.permalink, kind: m.media_type, image: m.media_url || m.thumbnail_url || null, caption: m.caption || "", account: m.username || null }));
} catch (err) {
  out.errors["@tagged"] = String(err && err.message || err);
}

// Reads the words on a flyer image so the scout gets dates, times and places that aren't in the caption.
// The image is downloaded to a temp file, read, and deleted at once; nothing is kept but the text.
async function ocr(url) {
  if (!url || !process.env.OCR) return null;
  const tmp = `/tmp/ig-${Math.random().toString(36).slice(2)}.jpg`;
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
    const text = await execFileAsync("tesseract", [tmp, "-", "--psm", "11"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"], timeout: 30000 });
    return text.replace(/[ \t]+/g, " ").replace(/\n{2,}/g, "\n").trim().slice(0, 1500) || null;
  } catch { return null; }
  finally { try { unlinkSync(tmp); } catch {} }
}

// Accounts Instagram didn't return tonight (limit, outage) keep their posts from the last cache, marked stale,
// so one bad read doesn't wipe them for the scout. Posts older than the window drop off as usual.
const keptFromLast = [];
if (prevCache && prevCache.accounts) {
  for (const handle of instagram) {
    const p = prevCache.accounts[handle];
    if (out.accounts[handle] || !p || !(p.posts || []).length) continue;
    out.accounts[handle] = { ...p, stale: true, staleSince: p.staleSince || prevCache.fetched, posts: p.posts.filter((m) => Date.parse(m.when) >= since) };
    keptFromLast.push(handle);
  }
}
if (limited || keptFromLast.length) out.partial = { reason: limited || "some accounts failed", keptFromLastCache: keptFromLast.length, at: out.fetched };
// Nothing read fresh at all (token expired, app blocked): flag the cache stale so the backup schedule may try again.
if (keptFromLast.length && keptFromLast.length === Object.keys(out.accounts).length) out.stale = { since: prevCache.fetched, lastError: limited || Object.values(out.errors)[0] || "no accounts read", at: out.fetched };

// Reuse flyer text already read for a post; OCR only the new images, four at a time (the runner has four cores).
const knownText = new Map();
for (const a of Object.values((prevCache && prevCache.accounts) || {})) for (const p of a.posts || []) if (p.flyerText !== undefined) knownText.set(p.url, p.flyerText);
for (const p of Object.values(out.accounts).flatMap((a) => a.posts)) if (p.flyerText === undefined && knownText.has(p.url)) p.flyerText = knownText.get(p.url);
// OCR only the watched accounts' new posts, newest first, at most 120 a day: GitHub Actions minutes are
// limited, and OCR was most of them. Hashtag and tagged posts are leads; their captions are enough.
const queue = Object.values(out.accounts).flatMap((a) => a.posts).filter((p) => p.image && p.kind !== "VIDEO" && p.flyerText === undefined)
  .sort((a, b) => String(b.when).localeCompare(String(a.when))).slice(0, 120);
await Promise.all(Array.from({ length: 4 }, async () => { while (queue.length) { const p = queue.shift(); p.flyerText = await ocr(p.image); } }));

mkdirSync(outDir, { recursive: true });
// If Instagram refused every account (token expired, app blocked), keep the last good cache instead of wiping it.
if (!Object.keys(out.accounts).length && process.env.PREVIOUS_CACHE) {
  try {
    const prev = JSON.parse(readFileSync(process.env.PREVIOUS_CACHE));
    if (Object.keys(prev.accounts || {}).length) {
      prev.stale = { since: prev.fetched, lastError: Object.values(out.errors)[0] || "no accounts read", at: out.fetched };
      writeFileSync(`${outDir}/latest.json`, JSON.stringify(prev, null, 1));
      console.log("Instagram refused every account; kept the previous cache. Error:", prev.stale.lastError);
      process.exit(0);
    }
  } catch {}
}
writeFileSync(`${outDir}/latest.json`, JSON.stringify(out, null, 1));
if (keptFromLast.length) console.log(`kept ${keptFromLast.length} accounts' posts from the last cache (${limited ? "Meta's request limit" : "read errors"})`);
console.log(`read ${Object.keys(out.accounts).length - keptFromLast.length} accounts, ${Object.keys(out.hashtags).length} hashtags, ${out.tagged.length} tagged posts, ${Object.keys(out.errors).length} errors`);
for (const [h, e] of Object.entries(out.errors)) console.log(`  ${h}: ${e}`);
