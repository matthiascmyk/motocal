// Works out the little map on a route card: where the stops are, the road line between them,
// and gas stations along the way. Runs once per route, after the post is saved (never while someone waits).
//   stops      in order: "lat, lng" typed in; an event on the calendar ("norcal cycle swap"); Nominatim
//              (OpenStreetMap search); then Photon (komoot's fuzzier OpenStreetMap search), nudged toward
//              the stop before it
//   road line  the public OSRM server (router.project-osrm.org); if it's down, straight lines between stops
//   gas        Overpass (OpenStreetMap data): amenity=fuel within about a mile of the line, thinned out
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

  let gas = [];
  try {
    const along = sample(line, 60);
    const q = `[out:json][timeout:8];node["amenity"="fuel"](around:1600,${along.map((p) => `${p[0]},${p[1]}`).join(",")});out 300;`;
    const r = await f("https://overpass-api.de/api/interpreter", {
      method: "POST", headers: { ...UA, "content-type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(q)}`, signal: AbortSignal.timeout(10000),
    });
    const found = ((await r.json()).elements || []).filter((e) => typeof e.lat === "number").map((e) => {
      const p = [e.lat, e.lon];
      let best = 0, d = Infinity;
      along.forEach((a, i) => { const x = miles(a, p); if (x < d) { d = x; best = i; } });
      return { p, i: best, name: String((e.tags && (e.tags.brand || e.tags.name)) || "Gas").slice(0, 40) };
    }).sort((a, b) => a.i - b.i);
    // keep them spread out: in town there are dozens, and the map only needs "there's gas around here"
    const gap = Math.max(1.5, (mi || 0) / MAX_GAS);
    for (const g of found) {
      if (gas.length >= MAX_GAS) break;
      if (gas.every((k) => miles(k.p, g.p) >= gap)) gas.push(g);
    }
    gas = gas.map((g) => [r4(g.p[0]), r4(g.p[1]), g.name]);
  } catch {}
  return { v: GEO_V, stops: pts, line, gas, mi, min, road, missing, at: Date.now() };
}
