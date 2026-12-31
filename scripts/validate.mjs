// Checks public/data/events.json before every deploy (it's the Workers Builds build command).
// A bad scout commit fails the build, so the last good version stays live.
import { existsSync, readFileSync } from "node:fs";
import { PAGE_PATHS, PLACES, KINDS } from "../src/pages.js";

const meta = JSON.parse(readFileSync(new URL("../public/data/meta.json", import.meta.url)));
const data = JSON.parse(readFileSync(new URL("../public/data/events.json", import.meta.url)));
const TYPES = new Set(meta.types.map((t) => t.id));
const REGIONS = new Set(meta.regions.map((r) => r.id));
const TAGS = new Set(meta.tags.map((t) => t.id));
const STATUSES = new Set(meta.statuses.map((s) => s.id));
const DATE = /^\d{4}-\d{2}-\d{2}$/, TIME = /^([01]\d|2[0-3]):[0-5]\d$/, ID = /^[a-z0-9][a-z0-9-]{1,140}$/;
const errors = [];
const seen = new Set();
const isUrl = (u) => { try { return ["http:", "https:"].includes(new URL(u).protocol); } catch { return false; } };

if (!Array.isArray(data.events)) errors.push("events.json has no events array");
for (const [i, e] of (data.events || []).entries()) {
  const where = `event ${i} (${e && e.id})`;
  const err = (m) => errors.push(`${where}: ${m}`);
  if (!e || typeof e !== "object") { err("not an object"); continue; }
  if (!ID.test(e.id || "")) err("id must be lowercase letters, digits and dashes");
  if (seen.has(e.id)) err("duplicate id"); seen.add(e.id);
  if (!e.title || typeof e.title !== "string") err("missing title");
  if (!TYPES.has(e.type)) err(`unknown type "${e.type}"`);
  if (!DATE.test(e.start || "")) err("start must be YYYY-MM-DD");
  if (e.end && (!DATE.test(e.end) || e.end < e.start)) err("end must be YYYY-MM-DD and not before start");
  for (const k of ["startTime", "endTime"]) if (e[k] && !TIME.test(e[k])) err(`${k} must be HH:MM (24h)`);
  if (!e.city) err("missing city");
  if (e.region && !REGIONS.has(e.region)) err(`unknown region "${e.region}"`);
  for (const t of e.tags || []) if (!TAGS.has(t)) err(`unknown tag "${t}"`);
  if (!STATUSES.has(e.status)) err(`unknown status "${e.status}" (unverified events must not be in this file)`);
  if ((e.lat == null) !== (e.lng == null)) err("lat and lng go together");
  if (e.lat != null && (typeof e.lat !== "number" || e.lat < 22 || e.lat > 46 || e.lng < -125 || e.lng > -109)) err("lat/lng outside the coverage area");
  if (e.geo != null && !["exact", "city"].includes(e.geo)) err('geo must be "exact", "city" or null');
  if (e.lat != null && !e.geo) err('a pin needs geo: "exact" (the real spot) or "city" (only the town is known)');
  if (e.geo === "exact" && e.lat == null) err('geo "exact" needs lat and lng');
  if (e.geo === "exact" && [e.lat, e.lng].some((n) => (String(n).split(".")[1] || "").length < 4)) err('geo "exact" needs at least 4 decimals');
  for (const s of e.spots || []) if (!s || !s.name || !s.address || typeof s.lat !== "number" || typeof s.lng !== "number") err("every spot needs name, address, lat and lng");
  for (const k of ["website", "ticketUrl", "flyer", "instagramPost", "flyerSource"]) if (e[k] && !isUrl(e[k])) err(`${k} is not a URL`);
  if (!Array.isArray(e.sources) || !e.sources.length) err("needs at least one source");
  for (const s of e.sources || []) if (s.url && !isUrl(s.url)) err(`source URL is not a URL: ${s.url}`);
  if (!DATE.test(e.lastVerified || "")) err("lastVerified must be YYYY-MM-DD");
  if (typeof e.grassroots !== "boolean") err("grassroots must be true or false");
  if (e.summary && e.summary.length > 400) err("summary over 400 characters");
  if (e.status === "expected" && (e.flyer || e.instagramPost)) err("has an official flyer but is marked expected: an organizer's flyer announces the date, so read it and use its dates (status confirmed)");
  if ((e.flyer || e.instagramPost) && !/^\d{4}-\d{2}-\d{2}$/.test(e.flyerVerified || "")) err("flyer attached without flyerVerified (YYYY-MM-DD): read the flyer and confirm the listing matches it before attaching");
}
// formerIds: old addresses that forward to this listing. They must look like ids and can't be a live id or claimed twice.
const formerSeen = new Set();
for (const e of data.events || []) {
  if (e.formerIds == null) continue;
  if (!Array.isArray(e.formerIds)) { errors.push(`event ${e.id}: formerIds must be a list of old ids`); continue; }
  for (const f of e.formerIds) {
    if (!ID.test(f || "")) errors.push(`event ${e.id}: formerIds entry "${f}" isn't an id`);
    else if (seen.has(f)) errors.push(`event ${e.id}: formerIds entry "${f}" is still a live event id`);
    else if (formerSeen.has(f)) errors.push(`event ${e.id}: formerIds entry "${f}" is claimed by two events`);
    formerSeen.add(f);
  }
}
// The browse pages (src/pages.js) only work if wrangler.jsonc sends their addresses to the Worker.
const routed = new Set(readFileSync(new URL("../wrangler.jsonc", import.meta.url), "utf8").match(/"run_worker_first":\s*\[([\s\S]*?)\]/)?.[1].match(/"[^"]+"/g)?.map((s) => s.slice(1, -1)) || []);
for (const p of PAGE_PATHS) if (!routed.has(p)) errors.push(`wrangler.jsonc: add "${p}" to run_worker_first (src/pages.js has a page there)`);
for (const p of [...PLACES, ...KINDS]) {
  if (existsSync(new URL(`../public/${p.slug}.html`, import.meta.url))) errors.push(`public/${p.slug}.html hides the browse page at /${p.slug}`);
  for (const r of p.regions || []) if (!REGIONS.has(r)) errors.push(`src/pages.js: ${p.slug} has unknown region "${r}"`);
  for (const a of p.areas || []) if (!meta.areas.some((x) => x.id === a)) errors.push(`src/pages.js: ${p.slug} has unknown area "${a}"`);
  for (const t of p.types || []) if (!TYPES.has(t)) errors.push(`src/pages.js: ${p.slug} has unknown type "${t}"`);
}
if (errors.length) {
  console.error(`Build check found ${errors.length} problem(s):\n- ` + errors.slice(0, 60).join("\n- "));
  process.exit(1);
}
console.log(`events.json OK: ${data.events.length} events`);
