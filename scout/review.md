# Weekly review

Things the scout wants a human call on. Clear an item by deleting it (on github.com: open this file, edit, commit).

## Needs a fix

- **Fixed Dec 14: the Instagram read worked again** (Dec 14, 01:09 UTC: 137 accounts, 117 with posts; only the usual "Invalid user id" handles and the two permission errors failed). Earlier: **Dec 13: the overnight Instagram read hit Meta's rate limit.** 122 of the watchlist accounts failed with "(#4) Application request limit reached", so the Dec 13 cache (fetched 02:05 UTC) holds only 37 accounts and 30 new posts. If the next read fails the same way, the workflow may need to space its requests out or retry later in the day; a push with `[read instagram]` in its message still triggers a fresh read. (2026-12-13)

- **Dec 9: the overnight Instagram sync didn't land again.** At 3:45 am Pacific the `ig-cache` branch still held the Dec 8 midday read (fetched 11:53 am, saved 2:13 pm), so neither the 1:20 am nor the 2:20 am schedule had produced a new cache (GitHub's Actions list shows no scheduled run yet on Dec 9; the Dec 8 scheduled runs fired around 1:30 and 2 pm Pacific, hours late). The scout re-read the Dec 8 cache in full (913 posts in 30 days); nothing new. If the schedule keeps skipping, a push with `[read instagram]` in its message still triggers a read. (2026-12-09)
- **Fixed Dec 8, 11:53 am: Instagram cache refreshed** (106 accounts, 371 new posts) by a push tagged `[read instagram]`; with your OK the workflow now lets a push whose message says that do a full read, for when the schedule skips (both Dec 8 scheduled times were skipped). Earlier note: **The Instagram cache didn't refresh on Dec 7, so the 42 new Bay Area accounts weren't in it.** The scheduled sync (it fired at 3:52 pm Pacific, hours late) read 105 accounts in 34 minutes, then the flyer check ran into the job's 45-minute limit and the run was cancelled before it saved anything. The cache on the `ig-cache` branch is still the Dec 6 read. The scout raised the job limit to 100 minutes (commit 2d5e6d2). It couldn't start a run itself (GitHub refused the manual trigger), so the new cache arrives with the next scheduled sync, or sooner if you press "Run workflow" on the Instagram watchlist action. (2026-12-08)
- **Instagram permissions:** the Dec 7 read reported `@tagged`: "Application does not have permission for this action", and every hashtag: "Instagram Public Content Access ... must be reviewed and approved by Facebook". So tagged posts and hashtag posts won't come through until the Meta app gets those permissions. (2026-12-08)
- **Eleven of the 42 new watchlist handles fail with "Invalid user id"** (private, personal rather than business or creator, renamed, or misspelled): bayareabike9t, frmfchoppershow, chopperbros2, zenith_motoco, chopperos_1, choppaheadtv, markfkirkland, motocal6999, gremlinwiring, exilecycles, hells_angels_oakland. (2026-12-08)
- **Fixed Dec 13: the scout can read the site's status and edits again.** The Web page cache workflow (`.github/workflows/web-cache.yml`) copies motocal.co/api/status and /api/edits onto the `web-cache` branch before the daily run and the weekend check, and the scout reads them with git. First read (Dec 13, 9:15 am): 0 waiting, 0 open reports, 0 pending removals, 0 removed, 0 edits, so no takedowns were missed. The same cache also holds every source page in `sources.json` and the organizer pages of upcoming listings: the first run read 89 of 98 pages. Still blocked from GitHub's servers: Eventbrite's listing pages (HTTP 405), d76riders.com, the Quaid and Territorial Harley dealer pages, San Diego Reader (403) and Monterey County Now (429); the scout still reaches those through searches. Sturgis's /dates/ page is gone (404), so that source needs a new address. (2026-12-13)
- **The 4 am run can't open organizer pages unless a search turned them up first.** Both Moto Cal tasks already run with automatic approval; the block is the page reader's own rule (it opens only addresses from a search in the same run, or written in the task prompt). SCOUT.md now tells the scout to search for each page before reading it. The daily task's prompt now also lists the 47 source addresses plus motocal.co/api/status (edited Dec 7 with your OK), so the 4 am run can read them directly. Clear this once a run shows the status page and organizer sites opening. (2026-12-07) **Dec 8: the addresses written in the task prompt still don't open** (the status page and socalcycleswapmeet.com both stopped at an unanswered permission prompt), so the prompt list doesn't count as approval. Pages a search returned, and pages on the same sites, did open (about 80 read). So takedowns are still unchecked: look at motocal.co/admin yourself. **Dec 9: still refused, and the rule is narrower than it looked.** Only the exact address a search returned opens. Other pages on the same site are refused: lightningcustoms.com/state/california was refused until a search returned that exact page, and Eventbrite event pages under a listing that had opened were refused too. So each run reaches only what its 40 searches return, and the status page, the edits page and the source rotation stay out of reach. Fix: allow motocal.co (and ideally the source sites) for this scheduled task, or have the status counts pushed into the repo.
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

- **Doc Wong Street Riding Clinic** (monthly, free, Belmont start, lecture then a group ride in the Santa Cruz mountains; 32nd year): a well-known Bay Area sportbike community ride, but it's billed as a clinic, and rider training is left off. Say if it should be listed. (2026-12-07)

- **More dealer-hosted holiday events left off** (same question as the Triumph parties): Lifestyle Cycles' toy drive and pancake breakfast (Sun Dec 13, Anaheim), Indian Motorcycle of Orange County's free petting zoo (Sat Dec 19, Westminster), and Riverside Harley-Davidson's "Harleys After Dark" (Dec 31). Dealer-hosted group rides and poker runs did go up (Lifestyle Cycles' Dec 12 ride, the Indian riders group ride Jan 2, Frosty Balls, Ride With Heart). (2026-12-08)
- **Freezin for a Reason** (Jan 1, 2027): StateRide puts it in Stockton, but its address reads "Hamburg, Pennsylvania, 650 Franklin Street", so it looks like an East Coast ride misfiled. Left off. (2026-12-08)
- **Lake Havasu Rockabilly Reunion** (Jan 29–31, 2027): on LightningCustoms' list, but it's a rockabilly and hot-rod festival, so it was left off. (2026-12-08)

- **Arizona Bike Week 2027 is now listed as confirmed (Mar 31 to Apr 4)** under the one-source rule: LightningCustoms and now CycleFish both list those dates ("30th anniversary"). Ticket resellers show Apr 8 to 12 and the organizer still says TBD; the listing's note says so. (2026-12-09)
- **Santa Cruise 2026** (Sat Dec 12, 3 pm, Windward Plaza, Venice; "LA's biggest holiday group ride"): on Eventbrite's motorcycle list, but the event page wouldn't open, so it isn't clear it's a motorcycle ride. Held as a candidate. Say if you know it's bikes with engines. (2026-12-09)
- **El Diablo Run is over:** Biltwell's Oct 21 article says the May 2026 run was the last official one. Nothing to list for 2027. (2026-12-09)

## Possible duplicates

- **Nevada County Food & Toy Run (Folsom group ride)**, Sat Dec 12, 9:30 am from 7620 Folsom-Auburn Rd (allevents): looks like a feeder ride to the Nevada County Toy Run, not its own event. Held as a candidate; not merged. (2026-12-07)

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
- **Los Angeles Toy Run** (39th annual, Sat Dec 12, 9 am, Harley-Davidson of Glendale): added from Eventbrite's California listing; marked not grassroots because it's a big, long-running run based at a dealer. The listing card shows the day as "Saturday", which Eventbrite uses for this coming week (the Triumph parties known to be Dec 12 show the same). The event page wouldn't open, so the route and kickstands-up time aren't filled in. (2026-12-09)

## New sources added this week (from Dec 14)

- `superhooligan-schedule`: https://www.superhooligan.com/schedule (Super Hooligan National Championship; the Laguna Seca round). Instagram `superhooligans` too. Added 2026-12-14.
- `soul-fire-dyke-mc`: https://www.meetup.com/east-bay-female-bikers-meetup/ (Soul Fire Dyke Motorcycle, East Bay queer women's group rides; nothing upcoming today). Added 2026-12-14.
- `la-scooter-group`: https://www.meetup.com/lascootergroup/ (LA Scooter Group; its rallies include the Santa Barbara Scooter Club's Swerve 'N' Curve each September). Added 2026-12-14.

## New sources added Dec 7-13 (not cleared yet)

- **Dec 11 late run: 38 accounts Matthias follows were added to the watchlist** (deathmetalcycle, goldenstatechoppers, chopperazzi_mag, golden.city.cycles, arrowchoppers, hansen_handmade, pokinbearschopperchillout, ridetothewarehouse, california_choppers, born.to.braise, sfmc1904, eightyfourbelow, whothefuckiseric, sugar_cycles, mammothfeelgood, industwetrustfest, henchmen_san_jose, 4q69, beware_choppers, hawgsupply, hollisterdirtbikeclub, bmcmotorcyclecompany, eastoaklandmotorcycles, onekickspeedshop, kmgoakland, santacruz_hellsangels, edscustomcycles, throttle_island_t.i, indianlarrymotorcycles, choppahead, easyriders, definitionofthechopper, illmanneredcustoms, rolandsandsdesign, arlennessmotorcycles, vampires_mc, old.bones.society, juniorshandmade), and the typo `bayareabike9t` became `bayareabikenight`. His full follow list is now in `scout/instagram-follows.md`. Any that fail with "Invalid user id" will show in the next cache. (2026-12-11)

- `homoto-mc`: https://www.meetup.com/homoto-motorcycle-club/ (Homoto Motorcycle Club, LGBTQ+ riders in the Bay Area; rides, hikes and parties on Meetup). Added 2026-12-13.
- `rippin-california`: https://rippin.app/motorcycle-meets/california/ (aggregator; 150+ upcoming California meets, rides and bike nights). Added 2026-12-12.
- `four-corners-mc`: https://www.meetup.com/fourcornersmotorcycleclub/ (San Jose club rides). Added 2026-12-12.
- `barf-social-gatherings` and `barf-group-rides`: the Bay Area Riders Forum's dated-thread forums. Added 2026-12-12.
- `dual-sport-west`: http://www.dualsportwest.com/ (Hi Desert 250 and other SoCal dual-sport rides). Added 2026-12-07.
- `advpulse-calendar`: https://www.advpulse.com/adv-calendar/ (aggregator; ADV rallies and dual-sport rides). Added 2026-12-07.
- `lightning-nevada`: https://www.lightningcustoms.com/state/nevada (aggregator; Reno, Tahoe, Laughlin, Las Vegas). Added 2026-12-07.
- Search `q-dual-sport-rides`: "dual sport ride OR ADV rally California {month} {year}". Added 2026-12-07.
- Instagram `lifestyle.cycles` (Lifestyle Cycles, Anaheim: its riding group posts monthly rides). Added 2026-12-08.
- `eventbrite-california-moto`: https://www.eventbrite.com/d/united-states--california/motorcycle-events/ (aggregator; statewide Eventbrite motorcycle list, where the LA Toy Run turned up). Added 2026-12-09.

## New sources added Dec 5-6 (not cleared yet)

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

- 2026-12-06: Flat Track Racing at the Hanford Swap (Apr 30, 2027, Kings Speedway) and the 2027 Hanford swap dates (Apr 30–May 1). Both listed as confirmed from his flyer, with no flyer image attached. When the organizer posts this flyer (Instagram or site), add that link as a source and attach the flyer after the usual check. **Dec 8: the organizer posted the flat track flyer** (instagram.com/p/DgHFmH9vlEW, Nov 24: Friday night races, classes TBA, Kings 3/8-mile banked clay); it's attached to the flat track listing and added as a source on the swap.

## Still no flyer

Major listings with no flyer yet, and where the scout looked (2026-12-07):
- **Babes East Coast and Babes in Oregon (2027):** done Dec 8: both now carry Babes Ride Out's 2027 lineup graphic (instagram.com/p/DgP9CHyFDkR), whose caption lists every 2027 date. Swap in each event's own poster when it drops.
- **Bay Area Throttle Fest, West Coast Thunder, So-Cal Cycle Swap, Vintage Bike OC:** the sites have no 2027 poster (West Coast Thunder's only graphic is a 2026 vendor promo). NorCal Chopper Show's page image is held in `flyerPending` for the flyer check.
- **Hanford swap and flat track 2027:** Matthias has the flyer; not yet posted online that the scout can see. (Dec 8: LightningCustoms and the vintagebmw.org page still show only 2026.)
- **Dec 12 look:** Colorado Motorcycle Expo (searches return only listing sites, no organizer page), The Californian (only a 2026 write-up), Hi Desert 250 (ADV Pulse's image is from 2023; the 2027 flyer is still the dualsportwest.com PDF), So-Cal swap Dec 27 (organizer reel held). Nothing attached.
- **Dec 9 look:** LA Toy Run (event page wouldn't open), High Sierra Rally (organizer page has no graphic), Colorado Motorcycle Expo and Vintage Torque Fest (no search returned the organizers' own sites; the motorcycle museum's VTF post holds only the 2016 flyer), NorCal swap (its Big Cartel site still shows 2025 dates). No new flyers attached; flyer suggestions (5 events) were all unrelated posts.
- **Dec 8 look:** So-Cal Cycle Swap's Eventeny page has only an undated cover image; the High Sierra Rally page has no graphic; Mayhem's only 2027 graphic found is on LightningCustoms (an aggregator, so not used); the Hi Desert 250 flyer is still the PDF the scout can't open. No new flyers attached today.

## Flyers to read by eye

The OCR can't read these, so the scout can't check them (2026-12-07):
- **Babes Ride Out 2027 lineup** (attached Dec 8 to Babes East Coast, Babes in Oregon and the new Babes in the Dirt): OCR reads only "SAVE THE DATE(S) BABES 2027 EVENTS"; the dates come from the caption. Check that the slides name East Coast, Oregon and Babes in the Dirt.
- **Bay Area Throttle Fest** (held in `flyerPending`, Dec 8): bayareathrottlefest.com/wp-content/uploads/IMG_7639-scaled.png, the top image on the 2027 page; filename gives no date. The flyer check will read it.
- **Mama Tried 2027** (attached): instagramPost on mama-tried-2027-02-20; OCR is noise.
- **Biltwell 100 2027** (attached): https://www.biltwellinc.com/cdn/shop/files/2027-Biltwell-100-Square-Flyer.jpg; OCR is noise.
- **David Mann Chopper Fest 2027** (attached): OCR reads the guest-builder list but no date or hours.
- **Northwest Motofest 2027** (not attached; candidate): https://www.biltwellinc.com/cdn/shop/files/2027-NWMF-FLYER-SQUARE.jpg. What are the 2027 dates? The listing goes up once they're known.
- **Hi Desert 250 2027: settled Dec 14.** The organizer flyer (dualsportwest.com/eventFlyers/27-HD.pdf, read as text) says Jan 30-31, 37th annual, start and finish at the Heritage Inn, Ridgecrest. The listing now carries its sign-in times and fees. No image flyer exists to attach, only the PDF.

## From the Dec 10 megarun

- **Moved back to expected:** Biggs H.O.G. New Year's Day ride and the Gilroy Burrito Run. Their only sources were the 2025 and 2026 editions; nothing posted for 2027 yet.
- **UBNC toy run (Dec 6, expected):** the date passed and UBNC's own calendar never listed it (Dec 6 shows a veterans ride). Suggest deleting it.
- **Biker Babes workshop (Jan 10):** $75 and sold out; its Eventbrite text also says "July 12". It's a paid workshop, which may count as a training course. Keep or drop?
- **Vintage Bike OC Aug-Dec 2027:** the organizer lists meets only through July 2027. The later entries don't come from the organizer.
- **Scope calls (left off for now):** Overland Expo SoCal (Mar 13-14, Costa Mesa, overlanding trade show), Lifestyle Cycles toy-drive pancake breakfast (Dec 13), North State Lighted Christmas Cruise (Redding, Dec 12; maybe a car cruise), Friends of Steve McQueen show (Jun 4-6, mostly cars), Lake Havasu Rockabilly Reunion (Jan 29-31), Salton Sea scooter Grand Prix (Apr 18, licensed endurance race).
- **Rippin' listings:** 17 December toy runs and rides came from rippin.app's SoCal list (one poster collects them). Each listing's timeNote says the details come from a listing. About 9 more Rippin' events (Dec 11-24) weren't opened; one is a "SoCal Shutdown" light parade that may be a street-takeover crew.
- **Majors added from listing sites only:** Laconia (motorcycles.news), Myrtle Beach spring rally and Cave Creek Bike Week (LightningCustoms). Cycle Showcase St. Louis: the year comes from the 2027 logo next to "February 13th and 14th".

### Flyers attached by filename and alt text (read by eye)
- Arizona Bike Week: azbikeweek.com 30th-anniversary 2027 logo.
- Glory Daze 2027, Cycle Showcase STL 2027, Leesburg Bikefest 2027: each organizer's 2027 logo.
- LA Toy Run: the Eventbrite main image (alt "39th Annual Los Angeles Toy Run").
- Road to Roses 2027: the Eventbrite main image (uploaded Oct 26, 2026).
- Held in flyerPending: Misfits ADV Rally Vol. 5 share image, Colorado Motorcycle Expo header image.

## Flyer and link sweep, Dec 10 (events through Jun 10, 2027)

85 upcoming listings lacked a flyer, a link, or both. Every one was searched (organizer site, host dealer or venue, ticket pages, the Instagram cache).

**Flyers attached and read by eye (flyerVerified 2026-12-10):** OAK Friday night ride (organizer's BARF post image, Dec 11, meet 7 pm, KSU 7:30), Yucaipa Christmas parade ride (parade graphic on the IE IMRG Meetup, Dec 12, 2026), Quaid H-D LLUCH toy run (dealer flyer, Dec 13, 2026, KSU 1 pm), ABATE 38 Los Ninos toy run (flyer on Territorial H-D's page, Dec 19, 2026), Modesto swap and pancake breakfast (Mitchell's flyer, Feb 13, 2027, 8 am to noon), Cave Creek Bike Week (2027 logo on the Hideaway page), Mojave Experience (ticket page flyer, Mar 19-21, 2027, JT Lake), Misfits ADV Rally Vol. 5 (the page's Vol. 5 artwork, no date), Bay Area Throttle Fest (moved out of flyerPending: shows San Jose, May 1, 2027), Hanford swap (organizer's flat track post, already on the flat track listing; it names the swap's Friday races, no date).

**Held in flyerPending:** Frosty Balls poker run (Las Vegas H-D image, alt "26th Annual Frosty Balls Poker Run"; the file downloads instead of displaying, so not read).

**Removed from flyerPending:** Colorado Motorcycle Expo header image. It's a smoky video still, not a flyer.

**Links added:** Frosty Balls (dealer events page + registration form), Modesto swap (dealer event page), Cave Creek (Hideaway 2027 page), Cycle Gear Seaside bike nights (Cycle Gear's bike night page for Jan and Feb; the store page for Mar, which gives no date), Vintage Torque Fest (event site, shows no 2027 dates yet), Fire Hogs memorial ride (club's ride page, still shows 2026), Biker Babes (Eventbrite ticket page), Mojave Experience (2027 ticket page), New Year Good Vibes ride and IMRG San Diego New Year ride (Facebook event links given as the event website on CycleFish; not opened).

**Checked, nothing found:** the small December toy runs and drives (club and Rippin' listings with no page or graphic online), Halal Harleys, Vintage Bike OC, So-Cal Cycle Swap, BMW NorCal campouts, AFT Ventura and Silver Dollar (no 2027 event pages yet), Alameda flea market, Highway Thru Hell, Banner Run, VAREP Fresno, Motherlode, West Coast Thunder, Thunder-Rode, Americade, Myrtle Beach (organizer sites confirm dates, no 2027 poster). Hi Desert 250: the 2027 flyer is a PDF on dualsportwest.com, which was down today. Biker Babes' Eventbrite image link is broken.

**Things to look at:**
- Halal Harleys Mar 14 and Apr 11: the Eventbrite link used as their website opened an unrelated event (Laughs & Lingerie, El Rukn MC, 2025). Cleared Dec 10 on Matthias's yes.
- Mojave Experience: the ticket page puts the Friday kickoff at Freedom Plaza, 29 Palms, at 5 pm. Fixed Dec 10 on Matthias's ask (start 5 pm, timeNote names both places).
- Quaid H-D toy run: the dealer page says 9 am to noon, but its flyer matches the listing (registration 10:30, KSU 1 pm).
- Biker Babes (Jan 10): the Eventbrite text still says "Sunday, July 12th".
- Folsom ride to the Nevada County Toy Run: the toy run's own flyer is in the Instagram cache (DgeTjSySheJ) but belongs to the main run, not this feeder ride, so it wasn't attached.
- Myrtle Beach: myrtlebeachbikeweek.com/events/spring-rally/ would be a better website than the home page.

## From the Dec 11 scout run

- **Ducati club holiday parties left off, same open question as the Triumph dealer parties:** Ducati Riders of Orange County's holiday party (Sun Dec 13, noon to 4 pm, at Ducati Newport Beach; no street address on the listing) and the Ducati Official Club San Diego party (Sat Dec 12, 5 pm, GP Motorcycles, reservations on Eventbrite). Say if club parties held at dealers should go up. (2026-12-11)
- **Shriners Toy Run (Dec 20):** our listing starts at the Sunland Recreation Center with kickstands up 9:30. Rippin's toy-run list gives 8274 Sunland Blvd (that's in Sun Valley) and 9:15. Left as listed; a look at the organizer's own post would settle it. (2026-12-11)
- **Quaid H-D toy run (Dec 13):** the dealer's event page now shows 9 am to noon with no kickstands-up time. The listing keeps the 1 pm kickstands-up from Rippin' and past years, with the dealer's hours in the note. (2026-12-11)
- **Misfits ADV Rally flyer flagged "mismatch" by the flyer check.** Its OCR shows no date and reads the title as "Adventure Rally Vol. 9", but the file is named LedZeppelin_V5 and sits on the Vol. 5 page, so it looks like an OCR slip. Kept attached. (2026-12-11)
- **Listing-only adds today (one source each, mostly Rippin'):** C&M Foreign parts swap (Dec 19, Upland; Rippin' took it from a flyer screenshot), Cali Bike Nights New Year ride (Jan 3), CCMA "Hangover" ride at Pozo (Jan 1, no time), The Californian at Santa Anita (Mar 6, 2027; organizer not named), Death Valley Noobs ADV rally (Mar 24-28, 2027). Delete any that look wrong. (2026-12-11)
- **Bus City link:** the stored source points to the Bus City XVII page; the 2026 edition was XVIII, so 2027 should be XIX when it's posted. (2026-12-11)

## From the Dec 11 late run (with Matthias)

- **Followed accounts the cache can't read** ("Invalid user id": private, personal or renamed): chopperbros2, chopperos_1, zenith_motoco, frmfchoppershow, gremlinwiring, markfkirkland, eastbayratsmotorcycleclub, exilecycles, friscochoppers, hells_angels_oakland, motocal6999, choppaheadtv, steady_rolling_motorcycles, vansandchoppers, greasykulture. Their events only reach the calendar through web search or you. (2026-12-11)
- **Jacumba Breakdown added as `expected` for Sat Sept 25, 2027** (Jacumba Hot Springs Hotel): it ran Oct 2024, Oct 17 2025 and Sept 26 2026, but no 2027 date is out. Fix the date when it's announced. (2026-12-11)
- **MoonEyes USA Xmas Party (Sat Dec 12)** came up again in the cache; still left off pending the car-and-bike scope call above. (2026-12-11)
- **New candidates:** Donner Party Picnic (summer campout near Grass Valley; only the July 2025 edition found) and Ride to the Warehouse (women's moto art show in San Diego; last seen Sept 2024). (2026-12-11)

## From the Dec 12 daily run (4 am)

- **Takedowns still unchecked.** The status page and the first eight addresses written in the task prompt (Rippin', CycleFish, StateRide, both LightningCustoms state pages, Bikers for Christ, Bakersfield Toy Run, Vintage Bike OC) all stopped at the unanswered permission prompt again. Pages opened only after a search returned them. Look at motocal.co/admin for submissions and removal requests. (2026-12-12)
- **35 new listings from one source each, mostly Rippin's California list** (one poster pulls together SoCal flyers). Delete any that look wrong: Bike Shed LA's monthly theme days (sportbike Dec 12, American V-twins Dec 20, British Dec 26 and Jan 23, Italian Jan 2, ADV Jan 3); five Lifestyle Cycles group rides (Dec 19 to Jan 16); San Diego Sportriders' first-Sunday Campo ride (Jan 3, Feb 7, Mar 7); bike nights at Pacific Coast Cycles, Wong's in La Mesa, Ducati Little Italy, VFW Post 1679 Ventura, Ducati North County, RevZilla Newport (Jan 13; the store ran it March to October in 2026, so the winter date may be Rippin's projection); the Pour House El Diablo screening (Oceanside, Dec 17); Coffeyshop Choppers ride-out (Valencia, Dec 19); Daygo Moto supers and superbikes meet (Dec 19); Speed Kings coffee (Brea, Dec 27); Westside Motorcycle Collective's new-HQ party (LA, Jan 3); Roadcats, OC IMRG, National City H-D, Pupusa Run and IMRG Descanso rides; South Moto and OC Distinguished Gentleman's Ride meetups. Plus Four Corners MC's Capitola ride (San Jose, Dec 19, from its Meetup page), the BARF Weaverville rally (June 18-20, 2027) and RawHyde's Wild Card Rally (below). (2026-12-12)
- **Weekly meets left off:** Rippin' also lists weekly ones: Cook's Corner (Taco Tuesday, Spaghetti Wednesday, Thirsty Thursday), Ghost Birds bike night (Pomona, Thursdays), Podnas MC bike night (Chula Vista, Tuesdays), Fastlife Racing Crew Taco Tuesday (Riverside), @inkd_owl's Wednesday ride (Stanton). Say if weekly meets should go up week by week. (2026-12-12)
- **Wild Card Rally at Zakar (Oct 22-24, 2027, $495)** went up from a BARF forum post that links RawHyde Adventures' 2027 page; that page wouldn't open. The post puts it in Mojave. Check that it's a rally and not a training course, and where Zakar is. (2026-12-12) **Answered Dec 14:** RawHyde's own 2027 page confirms Oct 22-24, 2027, Mojave, $495: a weekend ADV gathering (GPS tracks, meals, casino night) at ZAKAR, its private Mojave Desert facility, with optional paid clinics. So it stays a rally.
- **BARF Weaverville rally 2027 (June 18-20)** comes from a member's Dec 5 post listing 2027 events, not from a rally thread. (2026-12-12)
- **Left off from Rippin':** dealer parties and charity days (Ken & Joe's Season of Giving, Ducati DROC and DOCSD parties, Triumph parties, H-D Santa photos), Grinchmas market, a veterans' turkey giveaway, the SoCal Shutdown Christmas light parade (may be a takeover crew), Grand Fathers MC's monthly open house and Downaz Ridaz' monthly bike night (addresses look like clubhouses), cars-and-coffee meets (Good Trouble Redlands, Honda Collection Hall, Southbae, Del Amo Vista), club breakfasts, track days, CVMA, Supercross, Arenacross, WORCS, King of the Motos, hare scrambles, Prairie City GP, Charitos car and motorcycle show. Garage Girls at Pacific Coast Cycles (Jan 10) is the Biker Babes workshop already listed. (2026-12-12)
- **So-Cal Cycle Swap Dec 27:** the organizer's only post for it is a Dec 10 reel ("DECEMBER 27th, doors open 7-1"). It's held in `flyerPending`; the flyer check may not be able to read a video. (2026-12-12)

## From the Dec 13 daily run (4 am)

- **OC IMRG second-Sunday ride (today, Dec 13) changed route:** the group's Meetup page says Ortega Highway (SR-74) is closed this weekend, so it's now an "Orange County Loop" (about 160 miles through North County, same 8:30 meet and 9 am kickstands up). Marked changed. The Roadcats Ortega Highway ride the same morning got a heads-up in its note; Roadcats' own route wasn't found. (2026-12-13)
- **Six new listings, one source each.** Delete any that look wrong: Run For The Wall's Ontario send-off (Wed May 19, 2027, from Rippin'; the candidate is resolved), Lifestyle Cycles' Christmas Eve Santa ride to the HB Santa Claus Ride (organizer's Meetup), Palmdale Elks Riders bike night (Jan 1; monthly, but it's New Year's Day), Black Sheep Temecula Valley bike night (Jan 8, no time), FTW bike night at Cycle Gear Huntington Beach (Jan 12), and Desert Brother's MC 20th anniversary (Jun 4, 2027, Victorville; Rippin' gives a street address that may be a clubhouse, so the listing shows the town only). Grassroots: Palmdale Elks true; Black Sheep, Cycle Gear and the club anniversary false (unsure). (2026-12-13)
- **Las Vegas BikeFest held flyer dropped.** Its OCR reads "2026" and "25th anniversary", so it's last year's poster. No 2027 graphic found. (2026-12-13)
- **Left off today:** Glendale H.O.G. "first ride of the year" (Dec 27, marked a closed chapter event), Indian Motorcycle of OC's petting zoo (dealer), Lifestyle Cycles' pancake toy drive (open scope call; the group says "not a ride"), Doc Wong clinic Jan 17 and Intro to Dirt classes (training), Stink Stank Stunk Diaper Drive (Ventura, Dec 13; Rippin' gives no hint what it is), Coffee & Christ in Walnut (looks weekly), "Warm-up for Winter" (DTLA, Dec 19; unclear), Folsom Street's Miracle Mile (not a motorcycle event), Charitos show (car show), ABATE chapter meetings, Supercross, CVMA, WORCS and track days. H.O.G.'s 2027 national rallies: none in California or Nevada. (2026-12-13)
- **Still no flyer (Dec 13 look):** Hi Desert 250 (the 2027 flyer is still only the dualsportwest.com PDF), Colorado Motorcycle Expo (listing sites only), So-Cal swap Dec 27 (organizer reel still held), HB Santa Claus Ride and Halal Harleys (searches found no organizer page). Parts & Labor's site shows P_L_2027-flyer-SQUARE_1.jpg; the listing already carries Biltwell's Instagram flyer. (2026-12-13)



## From the Dec 14 daily run (run by hand, late morning)

- **Biltwell 100 moved to April 17-18, 2027** (was Apr 24-25). Biltwell's page says "the date for next year's 100 has changed to April 17-18" and it posted a new flyer file the same day; both are on the listing, marked changed. The id stays `biltwell-100-2027-04-24` so existing links and board threads keep working; rename it if you'd rather. (2026-12-14)
- **New listings, one source each** (delete any that look wrong): Countdown's 2027 California dual-sport rides from Dual Sport West's schedule (Death Valley Rally Feb 27-Mar 1 and Death Valley 350 Mar 13-14, both from Ridgecrest with their flyers' fees and sign-in times; Mammoth 300 Sep 18-19, Bishop 200 Oct 16-17, Lone Pine 300 Nov 6-7, flyers not posted yet); Super Hooligan National Championship at Laguna Seca (Jul 9-11, 2027; organizer site and RSD's schedule graphic); Hollister Dirt Bike Club holiday meetup (Dec 19, Hollister Hills SVRA, club flyer); Bike Shed LA Sports Bike Day (Jan 9, Rippin'); Biltwell's People's Champ party at Cook's Corner (Jun 25, 2027, the Friday of Born-Free weekend; Biltwell's schedule); Thunder Beach Spring Rally (Panama City Beach, Apr 28-May 2, 2027; organizer site). Countdown rides cost $130-180, so none is grassroots; the Countdown loop rides (Mammoth, Bishop, Lone Pine) and the point-to-point ones are all typed as runs. (2026-12-14)
- **Scope call: Pokin' Bears Chopper Chillout** (Fri-Sun May 28-30, 2027, near Salida, Colorado; $20 ride-in; you follow the account). A three-day chopper campout with pack rides and chopper drags. Held as a candidate because it's out of state and likely smaller than the majors list. Say if it should go up. (2026-12-14)
- **Left off today:** Corbin's "Ride-In Christmas Holiday" on D76 (Dec 19) is Corbin's service department closing for the holidays, not an event; Sierra Steel H-D Santa photos (dealer); Chariots So Cal car and motorcycle show (May 22, 2027, Lakewood; car show); a San Pedro car and motorcycle fundraiser (May 9, 2027); Supercross, Arenacross, supermoto school and track days; Ventura fairgrounds' Wednesday swap (general flea market); AIMExpo (Orlando trade show); March Moto Madness (Tennessee; candidate dropped); Rippin's monthly club breakfasts, clubhouse open houses and cars-and-coffee meets (same calls as Dec 12). (2026-12-14)
- **Flyers attached by filename and page (read by eye):** Biltwell 100's new 2027 flyer (2027-Biltwell-100-Square-Flyer_1.jpg, posted the day the date changed: check it says Apr 17-18); People's Champ 2027 graphic (People_sChamp-2027-profile-img.jpg, the page's share image); Hanford Cycle Swap's "APRIL 30 + MAY 1 2027" image from its site (replaces the flat track post on the swap listing; the flat track listing keeps the race flyer). **Held for the flyer check:** HB Santa Claus Ride (the organizer site's share image, unnamed) and RawHyde Wild Card Rally (wild-card-rally-2.png, uploaded June 2026, so it may show 2026 dates). (2026-12-14)
- **Still no flyer (Dec 14 look):** the Countdown rides (their flyers are PDFs, not images), Colorado Motorcycle Expo (its own site now shows Feb 6-7, 2027 but no poster), Thunder Beach (only the generic rally logo), Old Sac Theater of Lights ride (the thread's images are photos), BARF Moto Santa ride (no place in the post text). (2026-12-14)
- **The page cache on the `web-cache` branch was a day old** (fetched Dec 13, 17:22 UTC; no overnight refresh, which fits the every-other-day schedule). The shell could reach every site today, motocal.co included, so the scout ran `scripts/web-cache.mjs` itself and worked from a fresh copy (92 pages, 6 failed: Eventbrite, Sturgis, Territorial H-D, San Diego Reader). D76 Riders, blocked before, opened. (2026-12-14)
