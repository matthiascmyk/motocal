// Finds the exact map spot for an event. Usage: node scripts/find-pin.mjs "Venue name" "123 Main St, Oakland, CA 94601"
// Compares OpenStreetMap (the venue by name, and the address) with the US Census street estimate.
const [venue = "", address = ""] = process.argv.slice(2);
if (!address) { console.error('Usage: node scripts/find-pin.mjs "Venue name" "street address, town, CA zip"'); process.exit(1); }
const UA = { "user-agent": "MotoCal/1.0 (+https://motocal.co)", referer: "https://motocal.co" };
const plain = address.replace(/,?\s*(suite|ste|unit|#)\.?\s*[\w-]+/i, "");
const num = (/^\s*(\d+)/.exec(plain) || [])[1];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const meters = (a, b) => { const k = Math.PI / 180; return Math.round(6371000 * Math.hypot((b.lat - a.lat) * k, (b.lng - a.lng) * k * Math.cos(a.lat * k))); };
async function osm(params) {
  const r = await fetch(`https://nominatim.openstreetmap.org/search?${new URLSearchParams({ format: "jsonv2", addressdetails: "1", limit: "5", countrycodes: "us,mx", ...params })}`, { headers: UA });
  await sleep(1100); // one search a second
  return (await r.json()).map((x) => ({ lat: +x.lat, lng: +x.lon, name: x.name, kind: `${x.category}/${x.type}`, num: (x.address || {}).house_number || "", full: x.display_name }));
}
const census = await fetch(`https://geocoding.geo.census.gov/geocoder/locations/onelineaddress?${new URLSearchParams({ address: plain, benchmark: "Public_AR_Current", format: "json" })}`)
  .then((r) => r.json()).then((j) => j.result.addressMatches.map((m) => ({ lat: m.coordinates.y, lng: m.coordinates.x, full: m.matchedAddress }))).catch(() => []);
const byAddress = (await osm({ q: plain })).filter((x) => num && x.num.split(/\D+/).includes(num));
const near = byAddress[0] || census[0];
const name = venue.replace(/\(.*?\)|, .*$/g, "").trim();
const byName = name && near ? await osm({ q: name, bounded: "1", viewbox: [near.lng - 0.012, near.lat + 0.012, near.lng + 0.012, near.lat - 0.012].join(",") }) : [];
const show = (label, list) => list.slice(0, 3).forEach((x) => console.log(`${label.padEnd(12)} ${x.lat.toFixed(5)}, ${x.lng.toFixed(5)}  ${near ? `${meters(near, x)} m`.padStart(7) : ""}  ${x.kind || "street estimate"}  ${x.full.slice(0, 110)}`));
show("venue", byName); show("address", byAddress); show("census", census);
const solid = byAddress.find((x) => x.kind !== "place/house");
const pick = byName[0] || solid || (byAddress[0] && census[0] && meters(byAddress[0], census[0]) < 150 ? byAddress[0] : null);
console.log(pick ? `\nUse: "lat": ${pick.lat.toFixed(5)}, "lng": ${pick.lng.toFixed(5)}, "geo": "exact"${pick.kind === "place/house" ? "  (an estimate along the street: look for the venue's own map link if you can)" : "  (check that the name above is the right place)"}`
  : "\nNo spot to trust. Look for the organizer's own map link, or use the town with geo \"city\".");
