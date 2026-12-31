// Shared page chrome: <head>, masthead and footer. Used by the Worker (event pages)
// and by scripts/build-pages.mjs (static pages in public/). Edit here, then run
// `node scripts/build-pages.mjs` to refresh the static pages.
import { esc } from "../public/js/render.js";
import { PLACES, KINDS } from "./pages.js";

export const ASSET_V = "20261231d"; // bump to bust browser caches for css/js

export function head({ title, description, path = "/", image = "/img/og.png", noindex = false, extra = "" }) {
  const full = title ? `${title} | Moto Cal` : "California motorcycle events calendar | Moto Cal";
  const desc = description || "A month calendar of California motorcycle events for every kind of bike: runs, swap meets, bike nights, rallies and shows, from parking-lot meetups to the big ones.";
  const url = `https://motocal.co${path}`;
  return `<!doctype html>
<html lang="en" data-theme="dark">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>${esc(full)}</title>
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${esc(url)}">
${noindex ? '<meta name="robots" content="noindex">\n' : ""}<meta name="theme-color" content="#0c0b09">
<meta property="og:site_name" content="Moto Cal">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title || "Moto Cal")}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${esc(url)}">
<meta property="og:image" content="https://motocal.co${esc(image)}">
<meta name="twitter:card" content="summary_large_image">
<link rel="icon" href="/img/favicon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
<link rel="manifest" href="/site.webmanifest">
<link rel="preload" href="/fonts/grenze-gotisch-latin-900-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/fonts/archivo-latin-standard-normal.woff2" as="font" type="font/woff2" crossorigin>
<script src="/js/theme-init.js?v=${ASSET_V}"></script>
<link rel="stylesheet" href="/css/site.css?v=${ASSET_V}">
${extra}</head>`;
}

// Four items so the nav fits a phone (Matthias, Dec 31, 2026). Board and Classifieds live in the footer as the Garage.
const NAV = [
  ["calendar", "/", "Calendar"],
  ["map", "/?view=map", "Map"],
  ["submit", "/submit", "Submit"],
  ["about", "/about", "About"],
];

export function masthead(active) {
  return `<a class="skip" href="#main">Skip to content</a>
<header class="masthead">
  <div class="masthead-in">
    <a class="brand" href="/" aria-label="Moto Cal, home">
      <img class="logo" src="/img/logo-160.png" width="56" height="80" alt="">
      <span class="wordmark">Moto Cal</span>
    </a>
    <p class="tagline">California motorcycle rides, swaps, meets and shows, plus the big rallies</p>
    <nav class="nav" aria-label="Site">
      ${NAV.map(([id, href, label]) => `<a href="${href}" data-nav="${id}"${id === active ? ' aria-current="page"' : ""}>${label}</a>`).join("\n      ")}
    </nav>
    <div class="mast-tools">
      <a class="chopper" href="https://totse.co/#ride" title="Outlaw Chopper: take it for a ride" aria-label="Play Outlaw Chopper on totse.co">
        <span class="sprite" aria-hidden="true"></span>
      </a>
      <a class="chopper chopper64" href="/ride64/" title="Outlaw Chopper 64: the 3D one" aria-label="Play Outlaw Chopper 64">
        <span class="sprite" aria-hidden="true"></span>
      </a>
    </div>
  </div>
  <div class="halftone" aria-hidden="true"></div>
</header>`;
}

export function footer() {
  return `<footer class="site-foot">
  <div class="foot-in">
    <p class="foot-warn">Details change. Check the organizer's page before you ride out.</p>
    <p>Moto Cal isn't affiliated with any event listed here. Ride at your own risk.</p>
    <nav class="foot-browse" aria-label="Browse events">
      <p><a href="/this-weekend">This weekend</a> ${KINDS.map((k) => `<a href="/${k.slug}">${k.label}</a>`).join(" ")}</p>
      <p>${PLACES.map((p) => `<a href="/${p.slug}">${p.label}</a>`).join(" ")} <a href="/events">Every month</a></p>
    </nav>
    <p class="foot-garage"><b>Garage:</b> <a href="/board">Board</a> <a href="/board?view=classifieds">Classifieds</a></p>
    <ul class="foot-links">
      <li><a href="/archive">Past events</a></li>
      <li><a href="/poster">Printable poster</a></li>
      <li><a href="/qr">QR cards for your shop</a></li>
      <li><a href="/about#feeds">Calendar feeds</a></li>
      <li><a href="https://www.instagram.com/motocal69/" rel="noopener" target="_blank">Instagram</a></li>
      <li class="tip" hidden><a href="#" rel="noopener" target="_blank"><img src="/img/tipjar.png" alt="" width="26" height="32"> Tip jar</a></li>
      <li><button class="theme-toggle" type="button" aria-label="Switch to the light theme" title="Light or dark">
        <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 2a8 8 0 0 1 0 16z" fill="currentColor"/></svg>
        <span>Light or dark</span></button></li>
    </ul>
  </div>
</footer>
<button class="admin-add admin-only" type="button" aria-label="Add an event" title="Add an event">+</button>
<button class="tortoise" type="button" aria-label="Admin" title="Admin">
  <svg viewBox="0 0 40 26" width="34" height="22" aria-hidden="true">
    <path d="M7 17c0-7 5.5-12 13-12s13 5 13 12z" fill="currentColor"/>
    <path d="M12 16.5l3-6.5h10l3 6.5M20 5v11.5" fill="none" stroke="var(--bg)" stroke-width="1.4" stroke-linejoin="round"/>
    <path d="M33 14c2.5-.6 4.5.3 5 2.2.2.9-.6 1.5-1.6 1.4L33 17z" fill="currentColor"/>
    <circle cx="36.3" cy="15.5" r=".7" fill="var(--bg)"/>
    <path d="M10 17v4.5h3.5V17M26.5 17v4.5H30V17M7.2 15.5L3 17.5l.4 1 4.2-.9z" fill="currentColor"/>
  </svg>
  <span class="tortoise-dot" hidden></span>
</button>
<dialog class="sheet gate" aria-labelledby="gate-h">
  <form method="dialog" class="sheet-in">
    <h2 id="gate-h" class="display">Admin</h2>
    <label class="f full"><span>Passcode</span><input type="password" name="pass" autocomplete="current-password" required></label>
    <p class="gate-msg" role="status"></p>
    <p><button class="btn primary" type="submit">Open the review queue</button> <button class="btn" type="button" value="cancel" data-close>Cancel</button></p>
  </form>
</dialog>`;
}

// The Thursday "This weekend" email signup (Matthias, Dec 31, 2026). Addresses are kept in D1; sending starts once an
// email service is picked. public/js/ui.js wires the form up.
export function signupHTML(where) {
  return `<aside class="signup" aria-labelledby="su-h-${where}">
  <h2 id="su-h-${where}">The weekend, in your inbox</h2>
  <p>Every Thursday evening: what's on near you this weekend, plus anything cancelled. No spam, unsubscribe anytime.</p>
  <form class="signup-form" data-where="${where}" novalidate>
    <label class="visually-hidden" for="su-email-${where}">Email</label>
    <input id="su-email-${where}" name="email" type="email" required maxlength="200" placeholder="you@email.com" autocomplete="email">
    <label class="visually-hidden" for="su-region-${where}">Your area</label>
    <select id="su-region-${where}" name="region">
      <option value="all">All of California</option>
      <option value="norcal">Northern California</option>
      <option value="bay">Bay Area</option>
      <option value="sac">Sacramento area</option>
      <option value="central">Central Valley and Coast</option>
      <option value="socal">Southern California</option>
      <option value="la">LA, Ventura and OC</option>
      <option value="ie">Inland Empire and desert</option>
      <option value="sd">San Diego</option>
    </select>
    <div class="hp" aria-hidden="true"><label>Company <input name="company" tabindex="-1" autocomplete="off"></label></div>
    <button class="btn primary" type="submit">Sign me up</button>
    <p class="form-msg" role="status" aria-live="polite"></p>
  </form>
</aside>`;
}
