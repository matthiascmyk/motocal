# Weekly review

Things the scout wants a human call on. Clear an item by deleting it (on github.com: open this file, edit, commit).

## Needs a fix

- **The 4 am run couldn't read motocal.co/api/status, so takedowns weren't checked.** In the scheduled session the page reader only opens addresses that turned up in a web search during the run; anything else (the status page, and organizer pages typed in from `events.json`) waits for a permission prompt nobody is there to answer, and the shell proxy blocks motocal.co. A read-only query of the same counts in the Cloudflare database was also refused. The scout worked around it for organizer pages by searching for them first, but the status page can't be found that way. Fix: allow motocal.co for this scheduled task (or the cloud environment's allowed domains), or have the status counts pushed into the repo. Meanwhile, check motocal.co/admin for submissions and removal requests yourself. (2026-12-06; still unreachable on the Dec 6 weekend check)
- **Seven watchlist Instagram handles fail in the cache** with "Invalid user id": eastbayratsmotorcycleclub, sinners.mc.original, friscochoppers, vansandchoppers, steady_rolling_motorcycles, greasykulture, and (new on Dec 6) bayareathrottlefest. That error usually means the account is private, personal rather than a business or creator account, or renamed, so the handle can be right and still fail. Website search on 2026-12-05 found no official site for any of them. Steady Rolling (Oakland shop) still uses the same handle; East Bay Rats have no site the scout could find, so their funcheap venue listing was added as a source. Frisco Choppers works as friscochoppersofficial. If these accounts switch to business or creator, the cache picks them up. (2026-12-05)
- **Aggregator sources:** American Rider's events page now redirects to ridermagazine.com/american-rider/; update or retire it in `sources.json`. (Cyclefish fixed on Dec 5: the working page is cyclefish.com/motorcycle_events/CALIFORNIA.) The search query "chopper run California {month} {year}" returns helicopter news; consider "chopper motorcycle run California". (2026-12-05)

- **The Instagram watchlist is thin on California grassroots events.** Of 601 posts in the Dec 6 cache, only a handful announce California events; most accounts are parts brands, magazines and out-of-state shows. More coverage will need California shop, club and crew handles (bike nights, ride-ins, shop parties). Add any you know to `sources.json` `instagram`. The scout added three handles seen in captions (millerbuilt_cycles_inc, hangtownchoppers, 2lanelife); if any is misspelled it will show up as an error in the cache. (2026-12-05)
- **Flyer images can't be viewed** in the scout's session, but the cache's OCR text now helps: it confirms the NorCal swap Dec 6 post is that date's flyer. The Parts & Labor post is still picked by caption only. (2026-12-05)

## Scope calls

- **Thunder Road Trading Post** (Sat Dec 12, 2 to 6 pm, Thunder Road Cafe & Motorcycles, West Hollywood, free): the organizer's Eventbrite page confirms it, but it's a vintage and makers holiday market in the shop's parking lot rather than a motorcycle event, so it was left off. Say if you want these monthly parking-lot parties listed as shop parties. (2026-12-05)
- **StateRide 2027 dates look projected.** StateRide lists many annual rides for 2027 with long write-ups but no organizer links, and some point to last year's ticket pages. Those are kept as candidates only and StateRide is marked as an aggregator. (2026-12-05)
- **NorCal Cycle & Car Swap 2027 dates came from OCR** of the organizer's schedule flyer (instagram.com/p/Df2HvhnBGm9): Feb 7, Apr 4, Jun 13, Aug 1, Oct 3 and Dec 5 (the last read as "DECS"). All six are Sundays, which fits. The Motherlode Motorcycle Show (June 5) is confirmed by Matthias and is live with the venue as "Gold Country (venue TBA)". Where is it held? Add the town and hours, or tell the scout. A glance at the flyer would settle the Dec 5 swap date. (2026-12-05)

- **Expected entries from event listings.** To show more, the Dec 5 evening run turned long-running annual events that only appear on listing sites into `expected` entries with a status note saying so: Tijuana Toy Run (Solo Angeles), the Nomads' Turlock toy run, HB Santa ride, two New Year's Day rides, Biltwell 100, Mayhem Rally, CMA National Rally, Street Vibrations, Bikes by the Bay, and seven North America majors. They flip to `confirmed` when the organizer's page or a second source turns up. Say if you'd rather keep listing-only events hidden. (2026-12-05)
- **New region `elsewhere`** ("Elsewhere in North America") was added to `meta.json` for out-of-region majors. Those events have no map pin. The submit form now offers it too, and the worker geocodes it by city alone. (2026-12-05)
- **Some hosts asked for fetch permission mid-run** (mamatriedshow.com, two LightningCustoms event pages). With no one approving, the requests timed out, so Mama Tried's own site and the official Daytona and Arizona Bike Week dates weren't checked. (2026-12-05)

- **SoCal Slow Ride 2027** (Sun Jan 3, 2027, 10 am meetup at Sprouts/Vista Plaza, 4230 Pacific Coast Hwy, Torrance; California Street Vans): a big custom-van cruise, not a motorcycle event, so it was left off. The watchlist follows several van accounts; say if van cruises (and the MoonEyes Xmas Party, a car-and-bike show) should go up. (2026-12-06)
- **Dealer holiday parties left off:** Triumph's national dealer holiday parties on Sat Dec 12 (Triumph San Jose, Hollister, Concord, Elk Grove Powersports, Munroe Motors SF, SoCal Triumph in Brea, Triumph Santa Monica) and the Ducati Official Club San Diego party at GP Motorcycles. They read as dealer events under the scope rules. Say if dealer parties (not sales or demo days) should be listed. (2026-12-06)
- **Parts & Labor Industry Shindig** (Fri Jan 8, 2027, Hilton across from the Del Mar Fairgrounds): Biltwell's industry mixer with a talk by Cary Brobeck. Added as a shop party from Biltwell's own post; no start time or price posted. Delete it if it's meant for vendors only. (2026-12-06)

- **UBNC Toy Run (expected, Sun Dec 6, Arcata Plaza)** may not be happening today. UBNC's own 2026 calendar (ubnchumboldt.com/calendar-of-events.html) has no UBNC Toy Run; it lists a "U.B.N.C. Veterans ride" on Dec 6 (the same name it uses on Nov 8) and a "Kiwanis Toy Run" on Sun Dec 13, with no details. The 2025 run went from Arcata Plaza to the Eureka Vets Hall, so the Dec 6 "Veterans ride" could be the toy run under another name, or the Kiwanis run on Dec 13 could have replaced it. The entry stays `expected` with a note saying so; the Kiwanis run is a candidate. Delete the Dec 6 entry if you'd rather not show it. (2026-12-06)

## Possible duplicates

(none yet)

## Unsure about the type or grassroots call

- **Frisco Choppers Bike Show** (Jan 17, 2027, San Francisco): listed as a ride-in show, not grassroots ($25 admission, $50 bike entry, judged classes). Could be a major show. (Venue settled: the organizer's newest flyer names SVN West, 10 South Van Ness Ave.)
- **NorCal Chopper Show** (Sept 17–18, 2027): listed as a ride-in show, not grassroots (promoter-run, ticketed). Venue for 2027 isn't posted; the entry is placed in Lockeford, where the 2026 show was.
- **Vintage Bike OC meets** (second Sundays, Huntington Beach): marked grassroots. The organizer doesn't state a price; it's a two-hour meet at a taqueria, so it's very likely free.
- **Bay Area Throttle Fest** (May 1, 2027, San Jose): listed as a rally, not grassroots ($10, nonprofit benefit, but around 60 vendors and a stunt show). Could be grassroots.
- **Bakersfield Toy Run** (Dec 13): kept as grassroots. It's a big, long-running community run with a $20 suggested donation (or a toy plus food).
- **Bikers for Christ Ventura County Toy Run** (Dec 12): marked grassroots (club-run, bring toys). The meetup spot is only on the organizer's flyer, so the entry shows the city.
- **V-Twin Takeover** (May 15, 2027, Stockton): the organizer, FasterFXR, lists the date and sells show passes, but its site doesn't name the venue or say what the event is. Venue and hours come from LightningCustoms; the type (ride-in show) is a guess from the pass name.

- **Moto Beach Classic** (expected, Huntington Beach): the organizer only says "October 2027". The entry sits on Sat Oct 16 as a rally, free, not grassroots.
- **Babes in Oregon** (Sept 17–19, 2027, Crescent, OR): put in the `out-of-state` region with a map pin, since Crescent is roughly two hours from the California line. Babes East Coast (Narrowsburg, NY) is under `elsewhere`.

## New sources added this week

- `frisco-choppers`: https://www.friscochoppers.com/ (organizer of the Frisco Choppers Bike Show). Added 2026-12-05.
- Instagram `norcal_choppershow` (NorCal Chopper Show). Added 2026-12-05.
- `vintage-bike-oc`: https://vintagebikeoc.com/events/. Added 2026-12-05.
- `bay-area-throttle-fest`: https://bayareathrottlefest.com/ and Instagram `bayareathrottlefest`. Added 2026-12-05.
- `fasterfxr`: https://fasterfxr.com/ (V-Twin Takeover). Added 2026-12-05.
- `west-coast-thunder`: https://www.westcoastthunder.com/. Added 2026-12-05.
- `east-bay-rats-funcheap`: https://sf.funcheap.com/venue/east-bay-rats-mc/ (aggregator; East Bay Rats public events, none listed right now). Added 2026-12-05.
- `bakersfield-toy-run`: https://bakersfieldtoyrun.org/. Added 2026-12-05.
- `bikers-for-christ`: http://bikersforchrist.org/events (motorcycle ministry; lists its California chapters' toy runs and rides). Added 2026-12-05.
- `stateride-ca`: https://stateride.info/motorcycle-events/california (aggregator). Added 2026-12-05.
- `d76riders-ca`: https://d76riders.com/events/in/california (aggregator). Added 2026-12-05.
- `rippin-toy-runs`: https://rippin.app/motorcycle-meets/toy-runs/ (aggregator, seasonal). Added 2026-12-05.
- Instagram `millerbuilt_cycles_inc` (Miller Built Cycles, Cameron Park: shop rides and bike shows), `hangtownchoppers`, `2lanelife` (LA garage party). Added 2026-12-05.
- `biltwell-events`: https://www.biltwellinc.com/pages/biltwell-events (all Biltwell events). Added 2026-12-05.
- `bikes-by-the-bay`: https://bikesbythebay.us/ (United Bikers of Northern California). Added 2026-12-05.
- `lightning-national`: https://www.lightningcustoms.com/motorcycle-events/ (aggregator, North America majors). Added 2026-12-05.
- `babes-ride-out`: https://www.babesrideout.com/ (Babes in Borrego, East Coast, Oregon). Added 2026-12-06.
- `moto-beach-classic`: https://www.motobeachclassic.com/. Added 2026-12-06.
- `sturgis-rally`: https://sturgismotorcyclerally.com/dates/. Added 2026-12-06.
- `vintage-motorcycle-days`: https://vintagemotorcycledays.com/ (AMA, Mid-Ohio). Added 2026-12-06.
- `eventbrite-norcal-moto` and `eventbrite-socal-moto`: Eventbrite motorcycle listing pages (Patterson and Victorville) that cover most of the state (aggregators). Added 2026-12-06.
- `allevents-folsom-moto`: https://allevents.in/folsom/motorcycling (aggregator, Sacramento area). Added 2026-12-06.

## Flyers Matthias sent in

- 2026-12-06: Flat Track Racing at the Hanford Swap (Apr 30, 2027, Kings Speedway) and the 2027 Hanford swap dates (Apr 30–May 1). Both listed as confirmed from his flyer, with no flyer image attached. When the organizer posts this flyer (Instagram or site), add that link as a source and attach the flyer after the usual check.
