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
for (const a of Object.values(cache.accounts || {})) for (const p of a.posts || []) if (p.url) igImage[p.url.replace(/\/$/, "")] = { image: p.image, text: p.flyerText };

async function ocr(url) {
  const tmp = `/tmp/fc-${Math.random().toString(36).slice(2)}.img`;
  try {
    const r = await fetch(url, { headers: { "user-agent": "MotoCal flyer check (+https://motocal.co)" } });
    if (!r.ok) return null;
    writeFileSync(tmp, Buffer.from(await r.arrayBuffer()));
    const { stdout } = await run("tesseract", [tmp, "-", "--psm", "11"], { timeout: 60000 });
    return stdout.replace(/\s+/g, " ").trim();
  } catch { return null; } finally { try { unlinkSync(tmp); } catch {} }
}

function dateOnFlyer(text, iso) {
  const T = ` ${text.toUpperCase().replace(/[^A-Z0-9/.\- ]/g, " ")} `;
  const [y, m, d] = iso.split("-").map(Number);
  const month = MONTHS[m - 1];
  const named = T.includes(month) && new RegExp(`(^|[^0-9])0?${d}(ST|ND|RD|TH)?([^0-9]|$)`).test(T);
  const numeric = new RegExp(`(^|[^0-9])0?${m}[/.\\-]0?${d}([^0-9]|$)`).test(T);
  return named || numeric;
}

const results = [];
for (const e of events) {
  const f = e.flyer || e.instagramPost ? e : e.flyerPending || {};
  if ((e.end || e.start) < today || !(f.flyer || f.instagramPost)) continue;
  let text = null, how;
  if (f.flyer) { text = await ocr(f.flyer); how = "site flyer"; }
  else {
    const hit = igImage[f.instagramPost.replace(/\/$/, "")];
    how = "instagram flyer";
    text = hit ? hit.text || (hit.image ? await ocr(hit.image) : null) : null;
  }
  let verdict;
  if (!text || text.length < 15) verdict = "unreadable";
  else if (dateOnFlyer(text, e.start)) verdict = "ok";
  // Only call it a mismatch when the OCR clearly read some date; stylized lettering often comes out as noise.
  else verdict = new RegExp(`\\b(${MONTHS.join("|")})[A-Z]*\\.? ?\\d{1,2}|\\b\\d{1,2}/\\d{1,2}\\b`).test(text.toUpperCase()) ? "mismatch" : "unreadable";
  results.push({ id: e.id, start: e.start, end: e.end, status: e.status, held: !!e.flyerPending, how, verdict, flyerText: text ? text.slice(0, 600) : null });
}
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/flyer-check.json`, JSON.stringify({ checked: new Date().toISOString(), results }, null, 1));
const n = (v) => results.filter((r) => r.verdict === v).length;
console.log(`flyers: ${results.length} checked, ${n("ok")} ok, ${n("mismatch")} mismatch, ${n("unreadable")} unreadable`);
for (const r of results.filter((r) => r.verdict !== "ok")) console.log(`  ${r.verdict}: ${r.id} (${r.how})`);
