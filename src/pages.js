// The browse pages search engines (and people) can land on: one per place, one per kind of event, and the two combined.
// Only the definitions live here, because the footer in chrome.js and the build check need them too.
// src/landing.js draws the pages. A new top-level slug also needs a line in wrangler.jsonc (run_worker_first);
// scripts/validate.mjs fails the build if it's missing.

// inThe is the label as it reads after "in", when that differs. regions and areas are ids from public/data/meta.json; cities adds towns by name.
export const PLACES = [
  { slug: "bay-area", label: "Bay Area", inThe: "the Bay Area", areas: ["bay"], where: "San Francisco, Oakland, San Jose and the rest of the Bay, plus Santa Cruz and Sonoma counties" },
  { slug: "sacramento", label: "Sacramento", regions: ["sacramento"], where: "Sacramento, the foothills and Gold Country" },
  { slug: "los-angeles", label: "Los Angeles", regions: ["greater-la"], where: "LA, Long Beach, the Valley, Ventura and Orange County" },
  {
    slug: "orange-county", label: "Orange County", where: "Huntington Beach, Anaheim, Costa Mesa and the rest of Orange County",
    cities: ["Aliso Viejo", "Anaheim", "Brea", "Buena Park", "Costa Mesa", "Cypress", "Dana Point", "Foothill Ranch", "Fountain Valley", "Fullerton", "Garden Grove",
      "Huntington Beach", "Irvine", "La Habra", "La Palma", "Ladera Ranch", "Laguna Beach", "Laguna Hills", "Laguna Niguel", "Laguna Woods", "Lake Forest", "Los Alamitos",
      "Midway City", "Mission Viejo", "Newport Beach", "Orange", "Placentia", "Rancho Santa Margarita", "San Clemente", "San Juan Capistrano", "Santa Ana", "Seal Beach",
      "Silverado", "Stanton", "Sunset Beach", "Trabuco Canyon", "Tustin", "Villa Park", "Westminster", "Yorba Linda"],
  },
  { slug: "inland-empire", label: "Inland Empire", inThe: "the Inland Empire", regions: ["inland-desert"], where: "Riverside, San Bernardino and Perris, out to Palm Springs, the high desert and Ridgecrest" },
  { slug: "san-diego", label: "San Diego", regions: ["san-diego"], where: "San Diego, El Cajon, San Marcos, Oceanside and the rest of the county" },
  { slug: "central-valley", label: "Central Valley", inThe: "the Central Valley", regions: ["central-valley"], where: "Stockton, Modesto, Fresno, Hanford, Bakersfield and the rest of the Valley" },
  { slug: "central-coast", label: "Central Coast", inThe: "the Central Coast", regions: ["central-coast"], where: "Hollister, Monterey, Seaside, San Luis Obispo and the coast between them" },
  { slug: "northern-california", label: "Northern California", regions: ["bay-area", "sacramento", "north-coast", "far-north"], areas: ["bay"], where: "the Bay Area and Sacramento, up the coast and north to the Oregon line" },
  { slug: "southern-california", label: "Southern California", regions: ["greater-la", "inland-desert", "san-diego"], where: "LA, Ventura, Orange County, the Inland Empire, the desert and San Diego" },
];

// noun finishes "California ..." and "Bay Area ..."
export const KINDS = [
  { slug: "swap-meets", label: "Swap meets", types: ["swap-meet"], noun: "motorcycle swap meets", intro: "Old parts, project bikes and gear, sold by the people who pulled them out of the garage." },
  { slug: "bike-nights", label: "Bike nights", types: ["bike-night"], noun: "bike nights", intro: "Weekly and monthly motorcycle meetups at bars, shops and parking lots. Roll in, park, talk bikes." },
  { slug: "group-rides", label: "Group rides", types: ["run"], noun: "motorcycle group rides", intro: "Public rides and runs with a meetup spot and a destination. Show up gassed up." },
  { slug: "charity-rides", label: "Charity rides", types: ["charity-run"], noun: "charity rides, poker runs and toy runs", intro: "Rides that raise money or haul toys: poker runs, toy drives and benefit rides." },
  { slug: "bike-shows", label: "Bike shows", types: ["major-show", "ride-in-show"], noun: "motorcycle shows", intro: "The big ticketed custom shows, and the free ride-in ones judged on whatever rolls through the gate." },
  { slug: "rallies", label: "Rallies", types: ["rally"], noun: "motorcycle rallies", intro: "Multi-day rallies and festivals with vendors, music and a lot of bikes." },
  { slug: "campouts", label: "Campouts", types: ["campout"], noun: "motorcycle campouts", intro: "Overnight rides and camping trips. Strap a tent to it." },
  { slug: "races", label: "Races", types: ["race"], noun: "motorcycle races", intro: "Flat track, hooligan, desert and vintage racing you can go watch." },
  { slug: "vans-and-buses", label: "Vans & buses", types: [], tags: ["vans-buses"], noun: "van and bus meets", intro: "Vanning and VW bus shows, swaps, campouts and van-ins. Not bikes, but the same crowd." },
];

export const MIN_COMBO = 4; // a place + kind page gets linked and indexed once it has this many events coming up

// Every top-level path the Worker draws. "/x/*" covers the combined pages and trailing slashes.
export const PAGE_PATHS = ["/", "/this-weekend", "/events", "/events/*", ...[...PLACES, ...KINDS].flatMap((p) => [`/${p.slug}`, `/${p.slug}/*`])];
