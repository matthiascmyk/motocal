// Reads every flyer attached to an upcoming event (OCR) and checks that the listing's date
// appears on it. Writes <outDir>/flyer-check.json; the scout must fix every "mismatch".
// Runs in the Instagram workflow (the runner has tesseract and open network access).
// Images are downloaded to a temp file, read, and deleted at once.
import { readFileSync, writeFileSync, mkdirSync, unlinkSync, existsSync } from "node:fs";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
const run = promisify(execFile);
const outDir = process.argv[2] || "ig-out";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Los_Angeles" });

const { events } = JSON.parse(readFileSync(new URL("../public/data/events.json", import.meta.url)));
const cachePath = `${outDir}/latest.json`;
const cache = existsSync(cachePath) ? JSON.parse(readFileSync(cachePath)) : { accounts: {} };
const igImage = {};
for (const [handle, a] of Object.entries(cache.accounts || {})) for (const p of a.posts || []) if (p.url) igImage[p.url.replace(/\/$/, "")] = { handle, image: p.image, text: p.flyerText, caption: p.caption || "" };

// Reading a flyer takes about 20 seconds, so what it said is kept (flyer-ocr.json, next to the results) and used
// again until it's a week old; an Instagram post's image never changes, so those keep for a month. Without this,
// every push re-read every flyer: 20 minutes a time, against GitHub's 2,000 free minutes a month (Dec 15, 2026).
// Dates and verdicts are still worked out fresh each run. A flyer that couldn't be downloaded is tried again.
let known = {};
try { known = JSON.parse(readFileSync(process.env.PREVIOUS_OCR)); } catch {}
const kept = {};
let reread = 0, reused = 0;
async function readOnce(key, url, days) {
  const k = known[key];
  if (k && Date.now() - Date.parse(k.at) < days * 864e5) { kept[key] = k; reused++; return k.text; }
  const text = await ocr(url);
  reread++;
  if (text) kept[key] = { at: new Date().toISOString(), text };
  return text;
}

// Stylized flyers often defeat a single OCR pass, so read each image several ways
// (as is, enlarged and evened out, and inverted for light-on-dark lettering) and keep all the text.
async function ocr(url) {
  const tmp = `/tmp/fc-${Math.random().toString(36).slice(2)}`;
  const files = [`${tmp}.img`, `${tmp}-a.png`, `${tmp}-b.png`];
  try {
    const r = await fetch(url, { headers: { "user-agent": "MotoCal flyer check (+https://motocal.co)" } });
    if (!r.ok) return null;
    writeFileSync(files[0], Buffer.from(await r.arrayBuffer()));
    const texts = [];
    const read = async (f, psm) => {
      try { const { stdout } = await run("tesseract", [f, "-", "--psm", psm], { timeout: 60000 }); texts.push(stdout); } catch {}
    };
    await read(files[0], "11");
    try {
      await run("convert", [files[0] + "[0]", "-resize", "200%", "-colorspace", "Gray", "-normalize", "-sharpen", "0x1", files[1]], { timeout: 60000 });
      await run("convert", [files[1], "-negate", files[2]], { timeout: 60000 });
      await read(files[1], "11"); await read(files[1], "3"); await read(files[2], "11");
      // Dates and times usually sit in a band at the top or bottom: read each half again, bigger.
      for (const [i, g] of [["c", "North"], ["d", "South"]]) {
        const f = `${tmp}-${i}.png`; files.push(f);
        await run("convert", [files[0] + "[0]", "-gravity", g, "-crop", "100%x45%+0+0", "+repage", "-resize", "300%", "-colorspace", "Gray", "-normalize", f], { timeout: 60000 });
        await read(f, "11");
        const fi = `${tmp}-${i}i.png`; files.push(fi);
        await run("convert", [f, "-negate", fi], { timeout: 60000 });
        await read(fi, "11");
      }
    } catch {}
    const text = texts.join(" ").replace(/\s+/g, " ").trim();
    return text || null;
  } catch { return null; } finally { for (const f of files) try { unlinkSync(f); } catch {} }
}

function dateOnFlyer(text, iso) {
  const T = fixDates(` ${text.toUpperCase().replace(/[^A-Z0-9/.\- ]/g, " ")} `);
  const [y, m, d] = iso.split("-").map(Number);
  const month = MONTHS[m - 1];
  // The day has to sit right next to the month ("JULY 10", "10 JULY", "DEC. 5TH"), not anywhere on the flyer.
  const named = new RegExp(`${month}[A-Z]*\\.?,? ?0?${d}(ST|ND|RD|TH)?([^0-9]|$)|(^|[^0-9])0?${d}(ST|ND|RD|TH)? (OF )?${month}`).test(T);
  const numeric = new RegExp(`(^|[^0-9])0?${m}[/.\\-]0?${d}([^0-9]|$)`).test(T);
  return named || numeric;
}

// OCR often swaps look-alike characters in dates ("0CT3", "DECS", "JUNE STH"); undo that next to month names.
const LOOKALIKE = { O: "0", Q: "0", D: "0", I: "1", L: "1", Z: "2", S: "5", B: "8", G: "6", T: "7" };
function fixDates(T) {
  return T.replace(/\b0CT/g, "OCT").replace(/\b(JAN|FEB|MAR|APR|MAY|JUN|JUL|AUG|SEP|OCT|NOV|DEC)([A-Z]*\.? ?)([0-9OQDILZSBGT]{1,2})(ST|ND|RD|TH)?(?=[^A-Z0-9]|$)/g,
    (m, mon, mid, day, suf) => {
      const ok = /[0-9]/.test(day) || suf || (mid === "" && /^[SOILBZ]$/.test(day));
      return ok ? mon + mid + day.replace(/[A-Z]/g, (c) => LOOKALIKE[c] || c) + (suf || "") : m;
    });
}

// A different date read cleanly. A cut-off day ("JULY 1" for "JULY 10") is a bad read, not a different date.
function clearlyOtherDate(text, iso) {
  const T = fixDates(text.toUpperCase());
  const [, m, d] = iso.split("-").map(Number);
  const reads = [...T.matchAll(new RegExp(`\\b(${MONTHS.join("|")})[A-Z]*\\.? ?(\\d{1,2})\\b`, "g"))];
  const numeric = /\b\d{1,2}\/\d{1,2}\b/.test(T);
  if (!reads.length) return numeric;
  return reads.some(([, mon, day]) => !(MONTHS.indexOf(mon) === m - 1 && String(d).startsWith(day)));
}

const results = [];
for (const e of events) {
  const f = e.flyer || e.instagramPost ? e : e.flyerPending || {};
  if ((e.end || e.start) < today || !(f.flyer || f.instagramPost)) continue;
  let text = null, how, caption = "";
  if (f.flyer) { text = await readOnce(f.flyer, f.flyer, 7); how = "site flyer"; }
  else {
    const hit = igImage[f.instagramPost.replace(/\/$/, "")];
    how = "instagram flyer";
    // Only the organizer's own caption can vouch for a flyer.
    caption = hit && e.organizerInstagram && hit.handle.toLowerCase() === e.organizerInstagram.toLowerCase() ? hit.caption : "";
    if (hit) {
      text = hit.text || null;
      // The cached OCR is a single quick pass; read the image properly when it didn't find the date.
      if (hit.image && !(text && dateOnFlyer(text, e.start))) {
        const more = await readOnce(f.instagramPost, hit.image, 30);
        if (more) text = [text, more].filter(Boolean).join(" ");
      }
    }
  }
  let verdict;
  if (text && text.length >= 15 && dateOnFlyer(text, e.start)) verdict = "ok";
  // The organizer's own post naming the date vouches for the flyer it carries.
  else if (caption && dateOnFlyer(caption, e.start)) { verdict = "ok"; how += " (date in the post's caption)"; }
  else if (!text || text.length < 15) verdict = "unreadable";
  // Only call it a mismatch when the OCR clearly read some date; stylized lettering often comes out as noise.
  else verdict = clearlyOtherDate(text, e.start) ? "mismatch" : "unreadable";
  // Times the flyer shows, so the scout can fill in a listing that has none (the flyer is the source of truth).
  const flyerTimes = [...new Set(((text || "").toUpperCase().match(/\b\d{1,2}(:\d\d)?\s*(AM|PM)?\s*[-–]\s*\d{1,2}(:\d\d)?\s*(AM|PM)\b|\b\d{1,2}(:\d\d)?\s*(AM|PM)\b/g) || []).map((s) => s.replace(/\s+/g, "")))].slice(0, 6);
  const needsTime = !e.startTime && flyerTimes.length > 0;
  results.push({ id: e.id, start: e.start, end: e.end, status: e.status, held: !!e.flyerPending, how, verdict, listedTime: e.startTime || null, flyerTimes, needsTime, flyerText: text ? text.slice(0, 2000) : null });
}
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/flyer-check.json`, JSON.stringify({ checked: new Date().toISOString(), results }, null, 1));
writeFileSync(`${outDir}/flyer-ocr.json`, JSON.stringify(kept, null, 1));
const n = (v) => results.filter((r) => r.verdict === v).length;
console.log(`flyers: ${results.length} checked, ${n("ok")} ok, ${n("mismatch")} mismatch, ${n("unreadable")} unreadable (${reread} images read, ${reused} reused)`);
for (const r of results.filter((r) => r.verdict !== "ok")) console.log(`  ${r.verdict}: ${r.id} (${r.how})`);
