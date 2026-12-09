// Works out the little map on a route card: where the stops are, the road line between them,
// and gas stations along the way. Runs once per route, after the post is saved (never while someone waits).
//   stops      in order: "lat, lng" typed in; an event on the calendar ("norcal cycle swap"); Nominatim
//              (OpenStreetMap search); then Photon (komoot's fuzzier OpenStreetMap search), nudged toward
//              the stop before it
//   road line  the public OSRM server (router.project-osrm.org); if it's down, straight lines between stops
//   gas        Overpass (OpenStreetMap data): amenity=fuel within about a mile of the line, thinned out.
//              Done separately (gasAlong) so the map can show before the gas lookup finishes. A long
//              route is asked for in pieces, two at a time, with a second Overpass server as a backup.
// Every step can fail on its own without losing the rest.
const UA = { "user-agent": "MotoCal/1.0 (+https://motocal.co)", referer: "https://motocal.co" };
const LATLNG = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/;
const MAX_LINE = 300, MAX_GAS = 24;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r4 = (n) => Math.round(n * 1e4) / 1e4;

export function miles(a, b) {
  const R = 3958.8, rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b[0] - a[0]), dLng = rad(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
function sample(line, max) {
  if (line.length <= max) return line;
  const out = [];
  for (let i = 0; i < max; i++) out.push(line[Math.round((i * (line.length - 1)) / (max - 1))]);
  return out;
}

export const GEO_V = 2; // bump when the way stops are found gets better: older failures are tried again

async function photon(q, near, f) {
  try {
    const p = new URLSearchParams({ q, limit: "5", lang: "en" });
    if (near) { p.set("lat", near[0]); p.set("lon", near[1]); }
    const r = await f(`https://photon.komoot.io/api/?${p}`, { headers: UA, signal: AbortSignal.timeout(5000) });
    const hit = ((await r.json()).features || []).find((x) => ["US", "MX"].includes(x.properties && x.properties.countrycode));
    if (!hit) return null;
    const [lng, lat] = hit.geometry.coordinates;
    return [r4(lat), r4(lng)];
  } catch { return null; }
}

export async function buildRouteGeo(stops, geocode, f = fetch, pause = 1100, findEvent = () => null) {
  const pts = [];
  let asked = false;
  for (const s of stops) {
    const m = LATLNG.exec(s);
    if (m && Math.abs(+m[1]) <= 90 && Math.abs(+m[2]) <= 180) { pts.push([r4(+m[1]), r4(+m[2])]); continue; }
    const e = findEvent(s);
    if (e) { pts.push([r4(e.lat), r4(e.lng)]); continue; }
    if (asked) await sleep(pause); // Nominatim asks for one search a second
    asked = true;
    const g = await geocode(s).catch(() => null);
    if (g) { pts.push([g.lat, g.lng]); continue; }
    const near = [...pts].reverse().find(Boolean) || [37.5, -120.5]; // the stop before, or the middle of California
    pts.push(await photon(s, near, f));
  }
  const placed = pts.filter(Boolean);
  const missing = pts.map((p, i) => (p ? -1 : i)).filter((i) => i >= 0);
  if (placed.length < 2) return { v: GEO_V, fail: Date.now(), missing };

  let line = placed, mi = null, min = null, road = false;
  try {
    const r = await f(`https://router.project-osrm.org/route/v1/driving/${placed.map((p) => `${p[1]},${p[0]}`).join(";")}?overview=full&geometries=geojson`,
      { headers: UA, signal: AbortSignal.timeout(7000) });
    const j = await r.json();
    const rt = j.code === "Ok" && j.routes && j.routes[0];
    if (rt && rt.geometry.coordinates.length > 1) {
      line = sample(rt.geometry.coordinates, MAX_LINE).map(([lng, lat]) => [r4(lat), r4(lng)]);
      mi = Math.round(rt.distance / 1609.34); min = Math.round(rt.duration / 60); road = true;
    }
  } catch {}
  if (!road) mi = Math.round(placed.slice(1).reduce((n, p, i) => n + miles(placed[i], p), 0));

  return { v: GEO_V, stops: pts, line, gas: null, mi, min, road, missing, at: Date.now() }; // gas: null = not looked up yet
}

// Overpass's public servers mostly don't answer the Worker in time (shared Cloudflare addresses use up
// their per-IP quota; the mirrors were down on Dec 8), so it gets a short try and Nominatim does the rest.
const OVERPASS = ["https://overpass-api.de/api/interpreter"];
// Ask every server at once; the first good answer wins. Whole thing gives up at `ms`.
async function overpass(q, f, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  const errs = [];
  try {
    return await Promise.any(OVERPASS.map(async (host) => {
      const name = new URL(host).host;
      try {
        const r = await f(host, { method: "POST", headers: { ...UA, "content-type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(q)}`, signal: ctl.signal });
        const text = await r.text();
        let j;
        try { j = JSON.parse(text); } catch {
          // Overpass answers errors (busy, rate limited, bad query) as an HTML page: keep its message
          const m = /Error<\/strong>:?\s*([^<]{1,220})/i.exec(text);
          throw new Error(`${name} ${r.status}: ${(m ? m[1] : text.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim().slice(0, 200)}`);
        }
        if (!r.ok) throw new Error(`${name} ${r.status}`);
        if (j.remark && /error|timed out|runtime/i.test(j.remark)) throw new Error(`${name}: ${String(j.remark).slice(0, 70)}`);
        return j.elements || [];
      } catch (e) { const m = String(e && e.message || e).slice(0, 220); errs.push(m.startsWith(name) ? m : `${name}: ${m}`); throw e; }
    })).then((els) => { ctl.abort(); return { els }; });
  } catch { return { err: errs.join("; ") || "no answer" }; }
  finally { clearTimeout(timer); }
}
// Nominatim's "gas station" search, bounded to a box around each stretch of the route (up to 14
// stretches, one search a second, stopping at the deadline). 40 results a box at most.
async function nominatimFuel(g, f, deadline) {
  const k = Math.min(14, Math.max(1, Math.ceil((g.mi || 30) / 30)));
  const pts = sample(g.line, Math.min(g.line.length, k * 12 + 1));
  const per = Math.max(1, Math.floor((pts.length - 1) / k));
  const els = [], errs = [];
  for (let i = 0; i < pts.length - 1 && Date.now() < deadline - 1500; i += per) {
    const seg = pts.slice(i, i + per + 1);
    const lats = seg.map((p) => p[0]), lngs = seg.map((p) => p[1]);
    const pLat = 0.02, pLng = 0.02 / Math.cos((lats[0] * Math.PI) / 180);
    const box = [Math.min(...lngs) - pLng, Math.max(...lats) + pLat, Math.max(...lngs) + pLng, Math.min(...lats) - pLat].map((x) => x.toFixed(4)).join(",");
    if (i) await sleep(1050);
    try {
      const u = `https://nominatim.openstreetmap.org/search?${new URLSearchParams({ q: "gas station", format: "jsonv2", limit: "40", bounded: "1", viewbox: box })}`;
      const r = await f(u, { headers: UA, signal: AbortSignal.timeout(Math.max(1000, Math.min(6000, deadline - Date.now()))) });
      if (!r.ok) { errs.push(`nominatim ${r.status}`); continue; }
      for (const x of await r.json()) {
        if (x.category && x.category !== "amenity") continue;
        if (x.type && x.type !== "fuel") continue;
        els.push({ type: x.osm_type || "n", id: x.osm_id || x.place_id, lat: Number(x.lat), lon: Number(x.lon), tags: { name: x.name || "" } });
      }
    } catch (e) { errs.push(`nominatim: ${String(e && e.message || e).slice(0, 60)}`); }
  }
  return { els, err: errs.length ? errs.slice(0, 3).join("; ") : els.length ? null : "nominatim: no gas stations in range" };
}

// Gas stations along an already-drawn route: { gas: [[lat, lng, name], ...], gasErr?, gasAt }.
// One query: a small box around each ~4-mile stretch of the route (fast for Overpass, unlike a
// corridor around the whole line), stations mapped as points or as buildings. Then only the ones
// within about a mile and a half of the route, spread out to at most MAX_GAS.
export async function gasAlong(g, f = fetch, ms = 25000) {
  const n = Math.min(160, Math.max(2, Math.ceil((g.mi || 40) / 4) + 1));
  const along = sample(g.line, n);
  const boxes = [];
  for (let i = 0; i < Math.max(1, along.length - 1); i++) {
    const a = along[i], b = along[Math.min(i + 1, along.length - 1)];
    const pLat = 0.02, pLng = 0.02 / Math.cos((a[0] * Math.PI) / 180);
    boxes.push([Math.min(a[0], b[0]) - pLat, Math.min(a[1], b[1]) - pLng, Math.max(a[0], b[0]) + pLat, Math.max(a[1], b[1]) + pLng].map((x) => x.toFixed(4)).join(","));
  }
  const q = `[out:json][timeout:20];(${boxes.map((b) => `nwr["amenity"="fuel"](${b});`).join("")});out center 600;`;
  const t0 = Date.now();
  let res = await overpass(q, f, Math.min(6000, ms));
  if (!res.els || !res.els.length) {
    const nom = await nominatimFuel(g, f, t0 + ms);
    if (nom.els.length || !res.els) res = { els: nom.els, err: nom.els.length ? null : [res.err, nom.err].filter(Boolean).join(" | ") };
  }
  const dense = sample(g.line, Math.min(g.line.length, 600));
  const seen = new Set();
  const found = (res.els || []).map((e) => {
    const lat = typeof e.lat === "number" ? e.lat : e.center && e.center.lat, lon = typeof e.lon === "number" ? e.lon : e.center && e.center.lon;
    if (typeof lat !== "number" || seen.has(`${e.type}${e.id}`)) return null;
    seen.add(`${e.type}${e.id}`);
    const p = [lat, lon];
    let best = 0, d = Infinity;
    dense.forEach((a, i) => { const x = miles(a, p); if (x < d) { d = x; best = i; } });
    return d <= 1.5 ? { p, i: best, name: String((e.tags && (e.tags.brand || e.tags.name)) || "Gas").slice(0, 40) } : null;
  }).filter(Boolean).sort((a, b) => a.i - b.i);
  // keep them spread out: in town there are dozens, and the map only needs "there's gas around here"
  const gap = Math.max(1.5, (g.mi || 0) / MAX_GAS);
  const gas = [];
  for (const x of found) {
    if (gas.length >= MAX_GAS) break;
    if (gas.every((k) => miles(k.p, x.p) >= gap)) gas.push(x);
  }
  const out = { gas: gas.map((x) => [r4(x.p[0]), r4(x.p[1]), x.name]), gasAt: Date.now() };
  if (res.err) out.gasErr = `${res.err} [${boxes.length} boxes, ${q.length} chars]`.slice(0, 900);
  return out;
}
