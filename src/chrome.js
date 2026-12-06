// Shared page chrome: <head>, masthead and footer. Used by the Worker (event pages)
// and by scripts/build-pages.mjs (static pages in public/). Edit here, then run
// `node scripts/build-pages.mjs` to refresh the static pages.
import { esc } from "../public/js/render.js";

export const ASSET_V = "20261206b"; // bump to bust browser caches for css/js

export function head({ title, description, path = "/", image = "/img/og.png", noindex = false, extra = "" }) {
  const full = title ? `${title} | Moto Cal` : "Moto Cal: the California motorcycle event calendar";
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

const NAV = [
  ["calendar", "/", "Calendar"],
  ["map", "/?view=map", "Map"],
  ["submit", "/submit", "Submit an event"],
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
    <p class="tagline">California motorcycle runs, swaps, meets and shows</p>
    <nav class="nav" aria-label="Site">
      ${NAV.map(([id, href, label]) => `<a href="${href}" data-nav="${id}"${id === active ? ' aria-current="page"' : ""}>${label}</a>`).join("\n      ")}
    </nav>
    <div class="mast-tools">
      <button class="theme-toggle" type="button" aria-label="Switch to the light theme" title="Light or dark">
        <svg viewBox="0 0 20 20" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M10 2a8 8 0 0 1 0 16z" fill="currentColor"/></svg>
      </button>
      <a class="chopper" href="https://totse.co/#ride" title="Outlaw Chopper: take it for a ride" aria-label="Play Outlaw Chopper on totse.co">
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
    <ul class="foot-links">
      <li><a href="/archive">Past events</a></li>
      <li><a href="/poster">Printable poster</a></li>
      <li><a href="/qr">QR cards for your shop</a></li>
      <li><a href="/about#feeds">Calendar feeds</a></li>
      <li><a href="https://www.instagram.com/motocal69/" rel="noopener" target="_blank">Instagram</a></li>
      <li class="tip" hidden><a href="#" rel="noopener" target="_blank"><img src="/img/tipjar.png" alt="" width="26" height="32"> Tip jar</a></li>
    </ul>
  </div>
</footer>`;
}
