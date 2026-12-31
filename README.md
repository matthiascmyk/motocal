# Moto Cal

A month calendar of California chopper and grassroots motorcycle events, kept current by a daily scout and public submissions. Live at **https://motocal.co**.

Build spec: https://claude.ai/artifact/DEnQJ2AinuLyq8naLMpmdd

## How it fits together

| Piece | Where | What it does |
|---|---|---|
| Events | `public/data/events.json` | Every confirmed and expected event. The daily scout edits this file and pushes. |
| Types, regions, tags | `public/data/meta.json` | The 12 types in 6 color families, 11 regions, the tag list, site settings (tip jar link, Instagram handle). |
| Site | `public/` | Static pages, CSS and JS. The calendar, map, submit form, archive, poster, QR cards and admin page. |
| Worker | `src/worker.js` | `/api/*` (events, submissions, reports, admin), `/e/<id>` event pages, `/feed.ics`, `/sitemap.xml`. It also draws this weekend and this month into the home page, and sends `http://` and `www.` to `https://motocal.co`. |
| Browse pages | `src/pages.js`, `src/landing.js` | The pages people find in search: `/this-weekend`, `/events` (and one per month, `/events/2027-01`), one per place (`/bay-area`), one per kind (`/swap-meets`), and both together (`/los-angeles/swap-meets`, listed once it has 4 events coming up). They fill themselves from the event list. |
| Database | Cloudflare D1 `motocal` | Submissions, submitters (trusted after 3 approvals) and reports. Schema in `migrations/0001_init.sql`. |
| Board | `src/board.js`, `public/js/board.js` | The message board at /board: a Feed (tags; Active, Hot and New sorts), Classifieds (sort by distance), light accounts (handle, email, password, bike), route cards that open in Google Maps or Waze, photos. Tables are `board_*` in D1 (`migrations/0003_board.sql` and `0004_auth.sql`; the Worker creates them on first use). Sign-in (passwords, emailed links, texted codes) is in `src/board.js` and `src/auth.js`; password hashing runs in a small Durable Object because the free plan's CPU limit is too short for it. Moderation is in admin. |
| Instagram | `scripts/make-ig-post.py`, `scripts/ig-queue.mjs`, `.github/workflows/ig-posts.yml` | Matthias posts these to @motocal69 by hand, with a song (nothing posts itself since 2026-12-30): "This weekend" on Friday morning (a story image with the 15 hottest, and a swipe post with one image per day) and "This week" on Sunday evening (the same, with the 10 hottest, Monday to Friday). A scheduled Claude run makes the image and caption and sends them to him; the steps are in `scout/SCOUT.md` section 8. |
| Scout | `scout/` | `SCOUT.md` is the scout's manual; `sources.json` its reading list; `log/` its run log; `review.md` the things it wants a human call on. |

**Hosting:** a Cloudflare Worker named `motocal`, connected to this repo. Every push to `main` deploys. The build step runs `node scripts/validate.mjs`, so a broken `events.json` never goes live.

## Things only Matthias can do

- **Admin password.** In the Cloudflare dashboard: Workers & Pages, `motocal`, Settings, Variables and Secrets, add a **Secret** named `ADMIN_PASSWORD`. Then open motocal.co/admin. Until it's set, the admin page stays locked.
- **Board photos.** Uploads stay off until you switch them on in admin (The Board section).
- **Board sign-in emails.** People can always sign in with a password. "Email me a sign-in link" and "Forgot your password?" emails start working (and the email box shows up on the sign-in page) once you add a Resend API key as a Secret named `RESEND_API_KEY` and a Variable `BOARD_EMAIL_FROM` (like `Moto Cal <board@motocal.co>`, on a domain verified in Resend). Until then, someone who forgets their password needs a device where they're still signed in.
- **Board sign-in by text (optional, costs money).** Make a Verify service in Twilio and an API key, then add three Secrets: `TWILIO_API_KEY` (starts with SK), `TWILIO_API_SECRET` and `TWILIO_VERIFY_SID` (starts with VA). About 6 cents per sign-in (December 2026: $0.05 plus $0.0083 a text). The option shows up once all three are set. Codes only go to US numbers people have confirmed on their profile, at most 60 texts a day for the whole site (`TEXTS_A_DAY` in `src/board.js`).
- **Search Console.** Add motocal.co as a Domain property at search.google.com/search-console, then submit `https://motocal.co/sitemap.xml`. Bing Webmaster Tools can import it from there.
- **Tip jar.** Put the link in `public/data/meta.json` under `site.tipJarUrl` and commit. The footer link appears on its own.
- **Instagram API token** (for the scout's Instagram watchlist and the two weekly posts): save it as a GitHub Actions secret. Steps are in the build spec.

## Editing by hand

- Fix an event: edit `public/data/events.json` on github.com and commit. Keep the format of the entries around it; the build check tells you if something's off.
- Change the header, footer or a static page: edit `src/chrome.js` or `scripts/build-pages.mjs`, then run `node scripts/build-pages.mjs`.
- Add a browse page: add it to `src/pages.js` and its two addresses to `run_worker_first` in `wrangler.jsonc`. The build check tells you if you forget.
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

Next to it, the 3D chopper opens Outlaw Chopper 64, which is hosted on this site at `/ride64/` (`public/ride64/`: the page, `three.min.js` and `game.js`, kept as separate files so the site's script policy allows them). The picture is `public/img/chopper64.png`, rendered from the game.

## Credits

Fonts: Grenze Gotisch and Archivo (SIL Open Font License). Map: Leaflet, with map data and tiles from OpenStreetMap contributors. QR codes: qrcode-generator (MIT).
