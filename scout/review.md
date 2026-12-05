# Weekly review

Things the scout wants a human call on. Clear an item by deleting it (on github.com: open this file, edit, commit).

## Needs a fix

- **The scout can't read motocal.co/api/status.** The page reader is refused by the site's robots.txt, and the shell's network proxy blocks motocal.co. So takedowns (`removed`) and waiting submissions can't be checked. Allow `/api/status` in robots.txt, or have a GitHub Action copy the status JSON into the repo or the `ig-cache` branch. (2026-12-05)
- **Six watchlist Instagram handles fail in the cache** with "Invalid user id": eastbayratsmotorcycleclub, sinners.mc.original, friscochoppers, vansandchoppers, steady_rolling_motorcycles, greasykulture. Probably renamed, private or gone (Frisco Choppers posts as friscochoppersofficial, which works). (2026-12-05)
- **NorCal Cycle & Car Swap 2027 dates** are only in the organizer's flyer post (instagram.com/p/Df2HvhnBGm9). The scout isn't allowed to open the image, and the website still shows 2026 only. The organizer says 2027 goes every other month starting in February, so the guessed Jan 3 entry was removed. If you can read the flyer, add the dates or paste them here. (2026-12-05)
- **Aggregator sources:** American Rider's events page now redirects to ridermagazine.com/american-rider/, and Cyclefish's California page returns an error. Update or retire them in `sources.json`. The search query "chopper run California {month} {year}" returns helicopter news; consider "chopper motorcycle run California". (2026-12-05)

## Possible duplicates

(none yet)

## Unsure about the type or grassroots call

- **Frisco Choppers Bike Show** (Jan 17, 2027, San Francisco): listed as a ride-in show, not grassroots ($25 admission, $50 bike entry, judged classes). Could be a major show. The organizer's site lists the Carousel Ballroom, but part of that page still shows the 2026 date, so the venue may be stale.
- **NorCal Chopper Show** (Sept 17–18, 2027): listed as a ride-in show, not grassroots (promoter-run, ticketed). Venue for 2027 isn't posted; the entry is placed in Lockeford, where the 2026 show was.

## New sources added this week

- `frisco-choppers`: https://www.friscochoppers.com/ (organizer of the Frisco Choppers Bike Show). Added 2026-12-05.
- Instagram `norcal_choppershow` (NorCal Chopper Show). Added 2026-12-05.
