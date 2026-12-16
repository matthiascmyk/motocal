// Publishes one image post to @motocal69 through the Instagram Graph API.
// Run by scripts/ig-queue.mjs (the Friday and Sunday posts) and .github/workflows/ig-post.yml (one-offs, by hand).
const { IG_ACCESS_TOKEN: TOKEN, IG_USER_ID: IGID, IMAGE_URL, CAPTION } = process.env;
if (!TOKEN || !IGID || !IMAGE_URL || !CAPTION) { console.error("Missing token, user id, image url or caption."); process.exit(1); }
const API = "https://graph.facebook.com/v21.0";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function call(path, params, method = "POST") {
  const body = new URLSearchParams({ ...params, access_token: TOKEN });
  const res = method === "GET" ? await fetch(`${API}/${path}?${body}`) : await fetch(`${API}/${path}`, { method, body });
  const json = await res.json();
  if (!res.ok || json.error) throw new Error(`${path}: ${JSON.stringify(json.error || json)}`);
  return json;
}
// The image has to be live on motocal.co first (the deploy can take a minute or two).
for (let i = 0; ; i++) {
  const r = await fetch(IMAGE_URL, { method: "HEAD" });
  if (r.ok && (r.headers.get("content-type") || "").includes("jpeg")) break;
  if (i >= 40) throw new Error(`Image not reachable as a JPEG: ${IMAGE_URL} (${r.status})`);
  await sleep(15000);
}
const { id: container } = await call(`${IGID}/media`, { image_url: IMAGE_URL, caption: CAPTION });
for (let i = 0; i < 20; i++) {
  const { status_code } = await call(container, { fields: "status_code" }, "GET");
  if (status_code === "FINISHED") break;
  if (status_code === "ERROR" || status_code === "EXPIRED") throw new Error(`Container ${status_code}`);
  await sleep(5000);
}
const { id } = await call(`${IGID}/media_publish`, { creation_id: container });
const { permalink } = await call(id, { fields: "permalink" }, "GET");
console.log(`Published: ${permalink}`);
