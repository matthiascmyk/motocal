# Moto Cal

A month calendar of California chopper and grassroots motorcycle events, kept current by a daily scout and public submissions. Live at **https://motocal.co**.

Build spec: https://claude.ai/artifact/DEnQJ2AinuLyq8naLMpmdd

## How it fits together

| Piece | Where | What it does |
|---|---|---|
| Events | `public/data/events.json` | Every confirmed and expected event. The daily scout edits this file and pushes. |
| Types, regions, tags | `public/data/meta.json` | The 12 types in 6 color families, 11 regions, the tag list, site settings (tip jar link, Instagram handle). |
| Site | `public/` | Static pages, CSS and JS. The calendar, map, submit form, archive, poster, QR cards and admin page. |
| Worker | `src/worker.js` | `/api/*` (events, submissions, reports, admin), `/e/<id>` event pages, `/feed.ics`, `/sitemap.xml`. |
| Database | Cloudflare D1 `motocal` | Submissions, submitters (trusted after 3 approvals) and reports. Schema in `migrations/0001_init.sql`. |
| Board | `src/board.js`, `public/js/board.js` | The message board at /board: a Feed (tags; Active, Hot and New sorts), Classifieds (sort by distance), light accounts (handle, email, bike), route cards that open in Google Maps or Waze, photos. Tables are `board_*` in D1 (`migrations/0003_board.sql`; the Worker creates them on first use). Moderation is in admin. |
| Scout | `scout/` | `SCOUT.md` is the scout's manual; `sources.json` its reading list; `log/` its run log; `review.md` the things it wants a human call on. |

**Hosting:** a Cloudflare Worker named `motocal`, connected to this repo. Every push to `main` deploys. The build step runs `node scripts/validate.mjs`, so a broken `events.json` never goes live.

## Things only Matthias can do

- **Admin password.** In the Cloudflare dashboard: Workers & Pages, `motocal`, Settings, Variables and Secrets, add a **Secret** named `ADMIN_PASSWORD`. Then open motocal.co/admin. Until it's set, the admin page stays locked.
- **Board photos.** Uploads stay off until you switch them on in admin (The Board section).
- **Board sign-in emails (optional).** Without them, people sign in on a new device with a one-time link from their profile. To email links instead, add a Resend API key as a Secret named `RESEND_API_KEY` and a Variable `BOARD_EMAIL_FROM` (like `Moto Cal <board@motocal.co>`, on a domain verified in Resend).
- **Tip jar.** Put the link in `public/data/meta.json` under `site.tipJarUrl` and commit. The footer link appears on its own.
- **Instagram API token** (for the scout's Instagram watchlist and the weekly post): save it as a GitHub Actions secret. Steps are in the build spec.

## Editing by hand

- Fix an event: edit `public/data/events.json` on github.com and commit. Keep the format of the entries around it; the build check tells you if something's off.
- Change the header, footer or a static page: edit `src/chrome.js` or `scripts/build-pages.mjs`, then run `node scripts/build-pages.mjs`.
- Bump `ASSET_V` in `src/chrome.js` after changing CSS or JS so browsers fetch the new files.

## Local development

```
npm install
npx wrangler d1 execute motocal --local --file migrations/0001_init.sql
echo 'ADMIN_PASSWORD="something-local"' > .dev.vars
npx wrangler dev
```

## The chopper

The little chopper in the header is the bike from Outlaw Chopper, the game on totse.co. Clicking it opens `https://totse.co/#ride`, which starts the game. Regenerate the sprite with `node scripts/make-sprite.mjs`.

## Credits

Fonts: Grenze Gotisch and Archivo (SIL Open Font License). Map: Leaflet, with map data and tiles from OpenStreetMap contributors. QR codes: qrcode-generator (MIT).
