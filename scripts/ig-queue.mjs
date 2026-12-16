// Posts whatever is waiting in scout/ig/ to @motocal69 (run by .github/workflows/ig-posts.yml).
// Each file is one post from make-ig-post.py: { key, image, notBefore, notAfter, caption, posted }.
// Nothing goes out outside its time window, and nothing goes out twice: the file records the post once it's
// up, and before posting, the account's own recent posts are checked for the same first line (that also covers
// a run that published and then died before it could write that down).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { execFileSync } from "node:child_process";

const { IG_ACCESS_TOKEN: TOKEN, IG_USER_ID: IGID } = process.env;
if (!TOKEN || !IGID) { console.error("Missing IG_ACCESS_TOKEN or IG_USER_ID."); process.exit(1); }
const dir = new URL("../scout/ig/", import.meta.url);
const now = new Date();
const firstLine = (t) => (t || "").split("\n")[0].trim();

const r = await fetch(`https://graph.facebook.com/v21.0/${IGID}/media?${new URLSearchParams({ fields: "caption,permalink,timestamp", limit: "15", access_token: TOKEN })}`);
const recent = await r.json();
// Can't see what's already up: don't risk a double post. The next run tries again.
if (!r.ok || recent.error) { console.error(`Couldn't read the account's recent posts: ${JSON.stringify(recent.error || recent)}`); process.exit(1); }
console.log(`Instagram answers. Latest posts: ${recent.data.slice(0, 3).map((m) => `"${firstLine(m.caption)}" ${m.timestamp}`).join("; ")}`);

let waiting = 0, failed = 0;
for (const name of readdirSync(dir).filter((f) => f.endsWith(".json")).sort()) {
  const file = new URL(name, dir), post = JSON.parse(readFileSync(file));
  if (post.posted) continue;
  if (now < new Date(post.notBefore) || now > new Date(post.notAfter)) { console.log(`${post.key}: only goes out between ${post.notBefore} and ${post.notAfter}. Left alone.`); continue; }
  waiting++;
  let link = (recent.data.find((m) => firstLine(m.caption) === firstLine(post.caption)) || {}).permalink;
  if (link) console.log(`${post.key}: already up at ${link}`);
  else {
    try {
      const out = execFileSync("node", [new URL("ig-post.mjs", import.meta.url).pathname], {
        encoding: "utf8", stdio: ["ignore", "pipe", "inherit"],
        env: { ...process.env, IMAGE_URL: `https://motocal.co/social/${post.image}`, CAPTION: post.caption },
      });
      link = (/Published: (\S+)/.exec(out) || [])[1];
      console.log(`${post.key}: ${out.trim()}`);
    } catch (err) { failed++; console.error(`${post.key}: not posted (${err.status ?? err.message})`); continue; }
  }
  writeFileSync(file, JSON.stringify({ ...post, posted: { at: new Date().toISOString(), link: link || null } }, null, 2) + "\n");
}
if (!waiting) console.log("Nothing to post right now.");
process.exit(failed ? 1 : 0);
