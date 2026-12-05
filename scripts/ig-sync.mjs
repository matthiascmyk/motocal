// Reads the last 30 days of posts from the watchlist accounts in scout/sources.json through
// Instagram's Business Discovery API and writes <outDir>/latest.json for the scout.
// The workflow stores it on the ig-cache branch as a single commit, replaced every day,
// so no history of other accounts' captions builds up. Skips quietly until the secrets exist.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";

const TOKEN = process.env.IG_ACCESS_TOKEN, IGID = process.env.IG_USER_ID;
const outDir = process.argv[2] || "ig-out";
if (!TOKEN || !IGID) { console.log("No Instagram token yet (IG_ACCESS_TOKEN / IG_USER_ID secrets). Skipping."); process.exit(0); }

const { instagram = [] } = JSON.parse(readFileSync(new URL("../scout/sources.json", import.meta.url)));
const since = Date.now() - 30 * 864e5;
const out = { fetched: new Date().toISOString(), note: "Scout input only. Never copy captions onto the site.", accounts: {}, errors: {} };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const handle of instagram) {
  const fields = `business_discovery.username(${handle}){username,name,website,media.limit(15){caption,timestamp,permalink,media_type,media_url,thumbnail_url}}`;
  const url = `https://graph.facebook.com/v21.0/${IGID}?fields=${encodeURIComponent(fields)}&access_token=${encodeURIComponent(TOKEN)}`;
  try {
    const r = await fetch(url);
    const j = await r.json();
    if (j.error) { out.errors[handle] = j.error.message; continue; }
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
  await sleep(1200);
}
mkdirSync(outDir, { recursive: true });
writeFileSync(`${outDir}/latest.json`, JSON.stringify(out, null, 1));
console.log(`read ${Object.keys(out.accounts).length} accounts, ${Object.keys(out.errors).length} errors`);
for (const [h, e] of Object.entries(out.errors)) console.log(`  ${h}: ${e}`);
