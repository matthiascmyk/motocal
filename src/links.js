// Which links the Peanut Gallery lets through. Three sources, rebuilt on every deploy
// (the scout's daily push redeploys, so new event sites show up on their own):
//   1. every site the scout reads (scout/sources.json)
//   2. every site an event on the calendar points to: its website, tickets, flyer, sources (events.json)
//   3. established motorcycle brands, shops, magazines, forums and riding orgs (BRANDS below)
// A site counts with its subdomains (harley-davidson.com covers www. and shop.). A page on a shared
// platform (someclub.squarespace.com) only lets that one page's host through, never the whole platform.
// Shorteners, file hosts, CDNs and the like never get through, even when an event uses one.
import EVENTS from "../public/data/events.json";
import SOURCES from "../scout/sources.json";

export const BRANDS = [
  // Moto Cal and Instagram, where every event lives
  "motocal.co", "instagram.com",
  // manufacturers
  "harley-davidson.com", "h-d.com", "indianmotorcycle.com", "triumphmotorcycles.com", "ducati.com", "bmwmotorcycles.com",
  "bmw-motorrad.com", "ktm.com", "husqvarna-motorcycles.com", "gasgas.com", "honda.com", "yamahamotorsports.com",
  "yamaha-motor.com", "suzukicycles.com", "globalsuzuki.com", "kawasaki.com", "royalenfield.com", "motoguzzi.com",
  "aprilia.com", "mvagusta.com", "zeromotorcycles.com", "livewire.com", "norton-motorcycles.com", "imz-ural.com",
  "janusmotorcycles.com", "brp.com", "vespa.com", "benelli.com", "cfmoto.com", "buell.com",
  // parts, gear, tires, shops
  "biltwell.com", "biltwellinc.com", "lowbrowcustoms.com", "tcbros.com", "burlybrand.com", "sscycle.com", "kuryakyn.com",
  "vanceandhines.com", "rolandsands.com", "arlenness.com", "performancemachine.com", "progressivesuspension.com",
  "dragspecialties.com", "vtwinmfg.com", "dimecitycycles.com", "saddlemen.com", "mustangseats.com", "motionpro.com",
  "barnettclutches.com", "revzilla.com", "cyclegear.com", "jpcycles.com", "denniskirk.com", "partzilla.com", "motosport.com",
  "alpinestars.com", "dainese.com", "revitsport.com", "klim.com", "bellhelmets.com", "shoei-helmets.com", "araiamericas.com",
  "agv.com", "rideicon.com", "foxracing.com", "dunlopmotorcycletires.com", "metzeler.com", "pirelli.com", "michelin.com",
  "avontyres.com", "cardosystems.com", "sena.com",
  // magazines, news, forums, auctions
  "cycleworld.com", "cyclenews.com", "motorcycle.com", "motorcyclistonline.com", "rideapart.com", "ultimatemotorcycling.com",
  "roadracingworld.com", "advpulse.com", "americanrider.com", "cyclesource.com", "easyriders.com", "dicemagazine.com",
  "lowsidemag.com", "bikeexif.com", "pipeburn.com", "returnofthecaferacers.com", "silodrome.com", "motorcyclenews.com",
  "visordown.com", "asphaltandrubber.com", "thechopcult.com", "hdforums.com", "xlforum.net", "advrider.com",
  "bayarearidersforum.com", "cyclefish.com", "hagerty.com", "bringatrailer.com", "mecum.com", "mooneyes.com",
  // riding orgs, racing, safety, big rallies and shows
  "americanmotorcyclist.com", "americanflattrack.com", "msf-usa.org", "californiamotorcyclist.com", "ca.gov", "cmausa.org",
  "sturgismotorcyclerally.com", "laughlinriverrun.com", "aimexpo.com", "bornfreeshow.com", "babesrideout.com",
  // where event tickets get sold
  "eventbrite.com", "eventbrite.ca", "tixr.com", "runsignup.com",
];

// Never, wherever they turn up: they can point anywhere.
const NEVER = [
  "bit.ly", "tinyurl.com", "t.co", "goo.gl", "forms.gle", "ow.ly", "buff.ly", "rebrand.ly", "cutt.ly", "is.gd", "shorturl.at",
  "linktr.ee", "lnk.bio", "beacons.ai", "bio.link", "sites.google.com", "docs.google.com", "drive.google.com",
  "googleusercontent.com", "dropbox.com", "wsimg.com", "simpleviewinc.com", "cloudfront.net", "amazonaws.com", "imgur.com",
  "discord.gg", "discord.com", "t.me", "telegram.me", "wa.me", "cash.app", "venmo.com", "paypal.me", "onlyfans.com",
];
// Shared platforms: a club's page on one is fine, the platform itself isn't.
const PLATFORMS = [
  "squarespace.com", "wixsite.com", "wix.com", "wordpress.com", "blogspot.com", "weebly.com", "github.io", "carrd.co",
  "godaddysites.com", "myshopify.com", "wildapricot.org", "netlify.app", "vercel.app", "pages.dev", "workers.dev",
  "web.app", "firebaseapp.com", "hogscan.com",
];

export const hostOf = (raw) => {
  const m = /^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[^@/\s]*@)?([^/?#:\s]+)/i.exec(String(raw).trim());
  return m ? m[1].toLowerCase().replace(/\.+$/, "").replace(/^www\./, "") : "";
};

function* urlsIn(o) {
  if (typeof o === "string") { if (/^https?:\/\//i.test(o)) yield o; }
  else if (Array.isArray(o)) for (const v of o) yield* urlsIn(v);
  else if (o && typeof o === "object") for (const v of Object.values(o)) yield* urlsIn(v);
}

function under(host, list) {
  for (const d of list) if (host === d || host.endsWith(`.${d}`)) return true;
  return false;
}

export const ALLOWED = (() => {
  const set = new Set(BRANDS);
  const add = (u) => {
    const h = hostOf(u);
    if (h.includes(".") && !PLATFORMS.includes(h) && !under(h, NEVER)) set.add(h);
  };
  for (const u of urlsIn(SOURCES)) add(u);
  for (const e of EVENTS.events || []) {
    for (const k of ["website", "ticketUrl", "flyer", "flyerSource", "instagramPost"]) if (e[k]) add(e[k]);
    for (const s of e.sources || []) if (s && s.url) add(s.url);
  }
  return set;
})();

export function linkAllowed(raw) {
  const host = hostOf(raw);
  if (!host || under(host, NEVER)) return false;
  // walk up the labels: shop.harley-davidson.com -> harley-davidson.com
  const parts = host.split(".");
  for (let i = 0; i < parts.length - 1; i++) if (ALLOWED.has(parts.slice(i).join("."))) return true;
  return false;
}
