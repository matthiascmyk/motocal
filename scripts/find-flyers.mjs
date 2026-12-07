// Looks through the Instagram cache for flyers that belong to listings with no flyer yet.
// A post is a candidate when it names the event (any official graphic counts, date or not),
// or comes from the organizer's account and shows the event's start date. Writes <outDir>/flyer-suggestions.json;
// the scout attaches the good ones as flyerPending (they show only after check-flyers passes them).
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
const outDir = process.argv[2] || "ig-out";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });
const STOP = new Set("THE AND FOR WITH ANNUAL MOTORCYCLE MOTORCYCLES SHOW SWAP MEET RUN RIDE RALLY BIKE BIKES NIGHT PARTY CLUB TOY EVENT 2026 2027 OF AT IN ON A".split(" "));

const { events } = JSON.parse(readFileSync(new URL("../public/data/events.json", import.meta.url)));
const cachePath = `${outDir}/latest.json`;
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath)) : { accounts: {} };

const norm = (s) => fixDates(` ${(s || "").toUpperCase().replace(/[^A-Z0-9/.\- ]/g, " ").replace(/\s+/g, " ")} `);
function hasDate(T, iso) {
  const [, m, d] = iso.split("-").map(Number);
  const named = new RegExp(`${MONTHS[m - 1]}[A-Z]*\\.?,? ?0?${d}(ST|ND|RD|TH)?([^0-9]|$)|(^|[^0-9])0?${d}(ST|ND|RD|TH)? (OF )?${MONTHS[m - 1]}`).test(T);
  const numeric = new RegExp(`(^|[^0-9])0?${m}[/.\\-]0?${d}([^0-9]|$)`).test(T);
  return named || numeric;
}
const words = (s) => [...new Set(norm(s).trim().split(" ").filter((w) => w.length > 2 && !STOP.has(w)))];

// OCR often swaps look-alike characters in dates ("0CT3", "DECS", "JUNE STH"); undo that next to month names.
const LOOKALIKE = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", B: "8", G: "6", T: "7" };
function fixDates(T) {
  return T.replace(/\b0CT/g, "OCT").replace(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)([A-Z]*\.? ?)([0-9OQDILZSBGT]{1,2})(ST|ND|RD|TH)?(?=[^A-Z0-9]|$)/g,
    (m, mon, mid, day, suf) => {
      const ok = /[0-9]/.test(day) || suf || (mid === "" && /^[SOILBZ]$/.test(day));
      return ok ? mon + mid + day.replace(/[A-Z]/g, (c) => LOOKALIKE[c] || c) + (suf || "") : m;
    });
}

const posts = [];
for (const [handle, a] of Object.entries(cache.accounts || {}))
  for (const p of a.posts || []) if (p.url && (p.kind === "IMAGE" || p.kind === "CAROUSEL_ALBUM")) posts.push({ handle, ...p });

const out = [];
for (const e of events) {
  if ((e.end || e.start) < today || !["confirmed", "changed"].includes(e.status)) continue;
  if (e.flyer || e.instagramPost || e.flyerPending) continue;
  const key = words(e.title);
  const cands = [];
  for (const p of posts) {
    const F = norm(p.flyerText), C = norm(p.caption);
    const onFlyer = hasDate(F, e.start), inCaption = hasDate(C, e.start);
    const own = e.organizerInstagram && p.handle.toLowerCase() === e.organizerInstagram.toLowerCase();
    const named = key.filter((w) => F.includes(` ${w} `) || C.includes(` ${w} `));
    // A flier is a flier: an official graphic that names the event counts even without the date on it.
    // Naming it means the event's distinctive words: from its own account at least two (or all, if fewer);
    // from anyone else, all of them up to three, and never on one word alone.
    const namesIt = own ? named.length >= Math.min(2, key.length) : key.length >= 2 && named.length >= Math.min(3, key.length);
    if (!onFlyer && !inCaption && !namesIt) continue;
    if (!own && !namesIt) continue;
    const score = (own ? 3 : 0) + (onFlyer ? 2 : inCaption ? 1 : 0) + named.length;
    cands.push({ post: p.url, account: p.handle, when: p.when, dateOnFlyer: onFlyer, namedWords: named, score, caption: (p.caption || "").slice(0, 200) });
  }
  cands.sort((a, b) => b.score - a.score || b.when.localeCompare(a.when));
  if (cands.length) out.push({ id: e.id, title: e.title, start: e.start, candidates: cands.slice(0, 3) });
}
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/flyer-suggestions.json`, JSON.stringify({ checked: new Date().toISOString(), suggestions: out }, null, 1));
console.log(`flyer suggestions: ${out.length} listings have a likely flyer in the Instagram cache`);
