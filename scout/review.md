# Weekly review

Things the scout wants a human call on. Clear an item by deleting it (on github.com: open this file, edit, commit).

## Needs a fix

- **The scout can't read motocal.co/api/status.** The page reader is refused by the site's robots.txt, and the shell's network proxy blocks motocal.co. So takedowns (`removed`) and waiting submissions can't be checked. Allow `/api/status` in robots.txt, or have a GitHub Action copy the status JSON into the repo or the `ig-cache` branch. (2026-12-05)
- **Six watchlist Instagram handles fail in the cache** with "Invalid user id": eastbayratsmotorcycleclub, sinners.mc.original, friscochoppers, vansandchoppers, steady_rolling_motorcycles, greasykulture. That error usually means the account is private, personal rather than a business or creator account, or renamed, so the handle can be right and still fail. Website search on 2026-12-05 found no official site for any of them. Steady Rolling (Oakland shop) still uses the same handle; East Bay Rats have no site the scout could find, so their funcheap venue listing was added as a source. Frisco Choppers works as friscochoppersofficial. If these accounts switch to business or creator, the cache picks them up. (2026-12-05)
- **NorCal Cycle & Car Swap 2027 dates** are only in the organizer's flyer post (instagram.com/p/Df2HvhnBGm9). The scout isn't allowed to open the image, and the website still shows 2026 only. The organizer says 2027 goes every other month starting in February, so the guessed Jan 3 entry was removed. If you can read the flyer, add the dates or paste them here. (2026-12-05)
- **Aggregator sources:** American Rider's events page now redirects to ridermagazine.com/american-rider/, and Cyclefish's California page returns an error. Update or retire them in `sources.json`. The search query "chopper run California {month} {year}" returns helicopter news; consider "chopper motorcycle run California". (2026-12-05)

- **The Instagram watchlist is thin on California grassroots events.** Of 468 recent posts, only a handful announce California events; most accounts are parts brands, magazines and out-of-state shows. More coverage will need California shop, club and crew handles (bike nights, ride-ins, shop parties). Add any you know to `sources.json` `instagram`. (2026-12-05)
- **Flyer images can't be viewed** in the scout's session (the image download was refused), so flyers attached on 2026-12-05 were picked by caption. Check that the posts on the NorCal swap (Dec 6) and Parts & Labor entries show the flyer. (2026-12-05)

## Possible duplicates

(none yet)

## Unsure about the type or grassroots call

- **Frisco Choppers Bike Show** (Jan 17, 2027, San Francisco): listed as a ride-in show, not grassroots ($25 admission, $50 bike entry, judged classes). Could be a major show. The organizer's site lists the Carousel Ballroom, but part of that page still shows the 2026 date, so the venue may be stale.
- **NorCal Chopper Show** (Sept 17–18, 2027): listed as a ride-in show, not grassroots (promoter-run, ticketed). Venue for 2027 isn't posted; the entry is placed in Lockeford, where the 2026 show was.
- **Vintage Bike OC meets** (second Sundays, Huntington Beach): marked grassroots. The organizer doesn't state a price; it's a two-hour meet at a taqueria, so it's very likely free.
- **Bay Area Throttle Fest** (May 1, 2027, San Jose): listed as a rally, not grassroots ($10, nonprofit benefit, but around 60 vendors and a stunt show). Could be grassroots.
- **V-Twin Takeover** (May 15, 2027, Stockton): the organizer, FasterFXR, lists the date and sells show passes, but its site doesn't name the venue or say what the event is. Venue and hours come from LightningCustoms; the type (ride-in show) is a guess from the pass name.

## New sources added this week

- `frisco-choppers`: https://www.friscochoppers.com/ (organizer of the Frisco Choppers Bike Show). Added 2026-12-05.
- Instagram `norcal_choppershow` (NorCal Chopper Show). Added 2026-12-05.
- `vintage-bike-oc`: https://vintagebikeoc.com/events/. Added 2026-12-05.
- `bay-area-throttle-fest`: https://bayareathrottlefest.com/ and Instagram `bayareathrottlefest`. Added 2026-12-05.
- `fasterfxr`: https://fasterfxr.com/ (V-Twin Takeover). Added 2026-12-05.
- `west-coast-thunder`: https://www.westcoastthunder.com/. Added 2026-12-05.
- `east-bay-rats-funcheap`: https://sf.funcheap.com/venue/east-bay-rats-mc/ (aggregator; East Bay Rats public events, none listed right now). Added 2026-12-05.
