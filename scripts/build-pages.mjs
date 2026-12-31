// Writes the static pages in public/ from the shared chrome in src/chrome.js.
// Run after editing this file or src/chrome.js:  node scripts/build-pages.mjs
import { writeFileSync } from "node:fs";
import { head, masthead, footer, signupHTML, ASSET_V } from "../src/chrome.js";

const v = ASSET_V;
const mod = (name) => `<script type="module" src="/js/${name}.js?v=${v}"></script>`;
const page = ({ file, title, description, path, active, bodyClass = "", body, scripts = "", extraHead = "", noindex = false }) => {
  const out = `${head({ title, description, path, noindex, extra: extraHead })}
<body class="${bodyClass}">
${masthead(active)}
${body}
${footer()}
${scripts}
</body>
</html>
`;
  writeFileSync(new URL(`../public/${file}`, import.meta.url), out);
  console.log("wrote", file);
};

const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].map((d) => `<span>${d}</span>`).join("");

// Who we are, for search engines: the site's name, logo and Instagram.
const SITE_LD = { "@context": "https://schema.org", "@graph": [
  { "@type": "WebSite", "@id": "https://motocal.co/#site", name: "Moto Cal", alternateName: ["MotoCal", "motocal.co"], url: "https://motocal.co/", publisher: { "@id": "https://motocal.co/#org" } },
  { "@type": "Organization", "@id": "https://motocal.co/#org", name: "Moto Cal", url: "https://motocal.co/", logo: "https://motocal.co/img/icon-512.png", sameAs: ["https://www.instagram.com/motocal69/"] },
] };
// The Worker swaps what's between these marks for the real thing (homePage in src/worker.js).
const slot = (name, fallback) => `<!--slot:${name}-->${fallback}<!--/slot-->`;

page({
  file: "index.html", path: "/", active: "calendar", bodyClass: "page-home",
  extraHead: `<script type="application/ld+json">${JSON.stringify(SITE_LD)}</script>\n`,
  body: `<main id="main" class="wrap">
  <h1 class="visually-hidden">Moto Cal: California motorcycle events calendar</h1>
  <section class="whatson" aria-labelledby="wo-title">
    <div class="flyer-sheet wo-sheet">
      <div class="flyer-head">
        <h2 id="wo-title">${slot("wo-title", "Next 7 days")}</h2>
        <p id="wo-counts">${slot("wo-counts", "")}</p>
        <a class="flyer-more" href="/submit">Got one? Put it up</a>
      </div>
      <nav class="wo-tabs" aria-label="When">
        <a href="/?when=weekend" data-when="weekend"><span class="lg">This </span>Weekend</a>
        <a href="/" data-when="7" aria-current="true"><span class="lg">Next </span>7 days</a>
        <a href="/?when=30" data-when="30"><span class="lg">Next </span>30 days</a>
        <a href="/?view=month" data-when="month">Month</a>
      </nav>
    </div>
    <div class="filters" id="filters"></div>
    <div id="list-view">${slot("list", `<p class="loading">Loading what's on...</p>`)}</div>
    <div id="month-view" hidden>
      <div class="cal-head">
        <h2 class="month-title" id="month-title" aria-live="polite">${slot("month-title", "&nbsp;")}</h2>
        <div class="month-nav">
          <button class="icon-btn" id="prev" type="button" aria-label="Previous month">&#8249;</button>
          <button class="icon-btn" id="today" type="button">Today</button>
          <button class="icon-btn" id="next" type="button" aria-label="Next month">&#8250;</button>
        </div>
      </div>
      <div class="cal">
        <div class="dow" aria-hidden="true">${DOW}</div>
        <div id="weeks"><p class="loading">Loading the calendar...</p></div>
      </div>
      <ul class="legend" id="legend" aria-label="Key"></ul>
      <section class="daylist" id="daylist" aria-live="polite"></section>
    </div>
    <div id="map-view" hidden>
      <div class="mapbox" id="map" role="region" aria-label="Map of events"></div>
      <p class="map-note" id="map-note"></p>
    </div>
    <noscript><p>Changing dates and filtering need JavaScript. You can still <a href="/events">browse every month</a> or <a href="/feed.ics">subscribe to the calendar feed</a>.</p></noscript>
  </section>
  ${signupHTML("home")}
</main>
<dialog class="sheet" id="event-dialog" aria-label="Event details">
  <button class="icon-btn sheet-close" id="dlg-close" type="button" aria-label="Close">&#10005;</button>
  <div class="sheet-in"></div>
</dialog>`,
  scripts: mod("calendar"),
});

page({
  file: "submit.html", path: "/submit", active: "submit", title: "Submit an event",
  description: "Put your run, swap meet, ride-in show, bike night or shop party on the Moto Cal calendar.",
  body: `<main id="main" class="wrap">
  <div class="page-head">
    <h1>Put it up</h1>
    <p>Runs, swaps, ride-in shows, bike nights, shop parties, campouts. If it's public and it's on two wheels, send it. Every submission gets checked against the flyer or the organizer's page before it goes up.</p>
  </div>
  <form class="form" id="submit-form" novalidate>
    <input type="hidden" name="t">
    <div class="hp" aria-hidden="true"><label>Company <input name="company" tabindex="-1" autocomplete="off"></label></div>

    <fieldset>
      <legend>The event</legend>
      <label class="f full"><span class="req">Name of the event</span><input name="title" required maxlength="120" autocomplete="off"></label>
      <label class="f"><span class="req">Type</span><select name="type" id="type" required><option value="">Pick one</option></select></label>
      <label class="f">Organizer<input name="organizer" maxlength="120" placeholder="Shop, club or crew"></label>
      <label class="f">Organizer's Instagram<input name="organizerInstagram" maxlength="40" placeholder="@handle" autocapitalize="off" spellcheck="false"></label>
      <label class="f">Website or event page<input name="website" type="url" maxlength="500" placeholder="https://"></label>
    </fieldset>

    <fieldset>
      <legend>When</legend>
      <label class="f"><span class="req">Date</span><input name="start" id="start" type="date" required></label>
      <label class="f">Last day <small>(multi-day events)</small><input name="end" id="end" type="date"></label>
      <label class="f">Starts<small>Kickstands-up time for runs</small><input name="startTime" type="time"></label>
      <label class="f">Ends<input name="endTime" type="time"></label>
    </fieldset>

    <fieldset>
      <legend>Where</legend>
      <label class="f"><span class="req">Town</span><input name="city" required maxlength="60" autocomplete="address-level2"></label>
      <label class="f">Region<select name="region" id="region"><option value="">Pick one</option></select></label>
      <label class="f">Venue or spot<input name="venue" maxlength="120"></label>
      <label class="f">Street address<small>Only if the organizer published it</small><input name="address" maxlength="200"></label>
      <div class="full" id="ride-fields" hidden>
        <div class="sub-grid">
          <label class="f">Meetup point<input name="meetup" maxlength="160"></label>
          <label class="f">Destination<input name="destination" maxlength="160"></label>
        </div>
      </div>
    </fieldset>

    <fieldset>
      <legend>Details</legend>
      <label class="f">Admission<input name="admission" maxlength="120" placeholder="$10, free, donation, see flyer"></label>
      <div class="f ticks"><label><input type="checkbox" name="free"> It's free</label></div>
      <label class="f">Tickets link<input name="ticketUrl" type="url" maxlength="500" placeholder="https://"></label>
      <label class="f">Flyer link<small>An Instagram post or an image link</small><input name="flyerUrl" type="url" maxlength="500" placeholder="https://"></label>
      <label class="f full">What to expect<small>One or two sentences. We may rewrite it.</small><textarea name="description" rows="3" maxlength="600"></textarea></label>
      <div class="full"><p class="hint">Tags</p><div class="checks" id="tag-checks"></div></div>
    </fieldset>

    <fieldset>
      <legend>You</legend>
      <label class="f"><span class="req">Your email</span><small>Only used to ask about this event. Deleted a year after it.</small><input name="email" type="email" required maxlength="200" autocomplete="email"></label>
      <label class="f"><span>Your Instagram</span><small>Optional. Helps us check you're real, and lets us credit you</small><input name="instagram" maxlength="40" placeholder="@handle" autocapitalize="off" spellcheck="false"></label>
      <div class="full ticks">
        <label><input type="checkbox" name="isOrganizer"> I'm the organizer, or I help run it</label>
        <label><input type="checkbox" name="flyerPermission"> I made the flyer, or the organizer says it's fine to post</label>
        <label><input type="checkbox" name="credit"> Credit my Instagram on the listing (needs your handle above)</label>
      </div>
      <label class="f full">Anything else we should know?<input name="note" maxlength="300"></label>
    </fieldset>

    <div class="send">
      <button class="btn primary" id="send" type="submit">Send it in</button>
      <p class="form-msg" id="send-msg" role="status" aria-live="polite"></p>
    </div>
  </form>
  <div class="done-box" id="done" hidden>
    <h2>Got it</h2>
    <p id="done-text"></p>
    <p><button class="btn" type="button" id="another">Send another</button> <a class="btn" href="/">Back to the calendar</a></p>
  </div>
</main>`,
  scripts: mod("submit"),
});

page({
  file: "about.html", path: "/about", active: "about", title: "About",
  description: "How Moto Cal finds, checks and lists California motorcycle events.",
  body: `<main id="main" class="wrap">
  <div class="page-head">
    <h1>About</h1>
    <p>Moto Cal is a month calendar of California motorcycle events for every kind of bike: choppers and baggers, sportbikes, ADV and dual-sport, cafe racers and vintage, scooters. Group rides, swap meets, ride-in shows, bike nights, campouts, toy runs, rider-rights rallies, and the big shows too.</p>
  </div>
  <div class="prose">
    <h2>Where it covers</h2>
    <p>California, events within about two hours of the state line, and Baja runs. Pick a region in the filters to narrow it down.</p>

    <h2>How events get on</h2>
    <p>A scout runs every other morning, with a quick check of each weekend on Saturday and Sunday. It reads organizer websites, the Instagram accounts of shops, clubs, builders and promoters, and the big event calendars. An event goes up once one source shows it with a date: the organizer's post or page, a ticket page, a news story, a flyer or a listing site. Every event page names its sources, and each listing gets checked again as it gets close. Cancellations and changes show up in red.</p>
    <p>Anyone can <a href="/submit">send an event in</a>. Submissions get checked against the flyer or the organizer's page before they go up.</p>
    <p>Dashed entries in the month view are <b>expected</b>: events that happen every year whose new date isn't announced yet. They stay out of the weekend and next-7-days lists, and turn solid once the date is posted.</p>

    <h2>What grassroots means here</h2>
    <p>Hosted by a small shop or a club, free or under $20, a ride-in or parking-lot show, no corporate title sponsor. Grassroots events get the orange edge on the calendar. The big sponsored shows stay neutral.</p>

    <h2>Event types</h2>
    <table class="type-table" id="types"><thead><tr><th>Type</th><th>What counts</th></tr></thead><tbody></tbody></table>

    <h2>What stays off</h2>
    <p>Dealer demos and sales, track days, car shows with a bike class, bicycle events and online events. Private parties, takeovers and sideshows. Club events the club doesn't promote publicly, and never a clubhouse location or member names. Racing is limited to hooligan, flat track and vintage. Hate groups and scams don't get listed at all.</p>

    <h2 id="feeds">Put it in your calendar</h2>
    <p>Every event page has buttons for Google Calendar and for Apple or Outlook. To get everything, subscribe to the feed. It updates itself every few hours:</p>
    <div class="feed-box"><input readonly value="https://motocal.co/feed.ics" aria-label="Calendar feed address" id="feed-url"><button class="btn" type="button" id="copy-feed">Copy</button><a class="btn" href="webcal://motocal.co/feed.ics">Subscribe</a></div>
    <ul>
      <li><b>Google Calendar</b> (on a computer): Other calendars, then the plus sign, then From URL. Paste the address.</li>
      <li><b>iPhone or Mac</b>: tap Subscribe above, or in Calendar choose File, New Calendar Subscription.</li>
      <li><b>Just one region or type</b>: set the filters on the calendar, then use “Subscribe to this view”.</li>
    </ul>

    <h2 id="organizers">Organizers</h2>
    <p>Want your event on? <a href="/submit">Send it in</a>. Already listed? Open its page and use <b>Claim the listing</b>: claimed listings get a "From the organizer" badge, and your fixes go to the front of the line. Something wrong, or want it taken down? Use “Report a problem” at the bottom of its page. Takedown requests hide the listing right away while we confirm. For anything else, DM <a href="https://www.instagram.com/motocal69/" rel="noopener" target="_blank">@motocal69</a>.</p>
    <p>Flyers appear with credit and a link back. Instagram flyers show through Instagram's own embed, not copied. Got a flyer we don't have? Send it from the event's page.</p>
    <h3>Put Moto Cal on your site or counter</h3>
    <p class="badge-demo"><a href="https://motocal.co/" rel="noopener" target="_blank"><img src="/img/badge-on-motocal.svg" alt="Find us on Moto Cal" width="220" height="64"></a></p>
    <p>The badge, for your website (copy this):</p>
    <div class="feed-box"><input readonly aria-label="Badge code" value='&lt;a href="https://motocal.co/"&gt;&lt;img src="https://motocal.co/img/badge-on-motocal.svg" alt="Find us on Moto Cal" width="220" height="64"&gt;&lt;/a&gt;'></div>
    <p>Your next events, always current, for your website. Swap in your Instagram handle:</p>
    <div class="feed-box"><input readonly aria-label="Widget code" value='&lt;iframe src="https://motocal.co/embed?ig=yourhandle" width="320" height="360" style="border:0" title="Our next events on Moto Cal"&gt;&lt;/iframe&gt;'></div>
    <p>And for the counter: print the <a href="/qr">QR cards</a>.</p>

    <h2 id="partners">Partners</h2>
    <p>Moto Cal gets a big assist from other riders' calendars, especially Adam's SoCal Moto Calendar (run by Adam's Sport Chief) and Rippin'. Every listing that came from one of them says so on its page, with a link back. Check them out for even more rides and meets.</p>
    <p class="partner-logo"><a href="https://adamssportchief.com/pages/socal-events" rel="noopener" target="_blank"><img class="adams" src="/img/partner-adams-480.webp" alt="Adam's Sport Chief" width="480" height="191" loading="lazy"></a><a href="https://rippin.app/motorcycle-meets/california/" rel="noopener" target="_blank"><img class="rippin" src="/img/partner-rippin-320.webp" alt="Rippin'" width="320" height="63" loading="lazy"></a></p>

    <h2>For your shop wall</h2>
    <p>Print the <a href="/poster">monthly poster</a> (it holds up on a black-and-white copier), a black <a href="/poster?style=wall">wall poster</a>, or a sheet of <a href="/qr">counter cards</a> that send people to the submit page.</p>

    <h2>Fine print</h2>
    <p>Moto Cal isn't affiliated with any event it lists. Details change, so check the organizer's page before you ride out. Ride at your own risk.</p>
  </div>
</main>`,
  scripts: mod("about"),
});

page({
  file: "archive.html", path: "/archive", title: "Past events",
  description: "Past California motorcycle events, by year.",
  body: `<main id="main" class="wrap">
  <div class="page-head">
    <h1>Past events</h1>
    <p><span id="archive-q"></span>Everything that's already happened, newest first. Good for knowing when the annual ones come around. You can also <a href="/events">go month by month</a>.</p>
  </div>
  <nav class="archive-year" id="years" aria-label="Year"></nav>
  <div class="archive" id="archive"><p class="loading">Loading...</p></div>
</main>`,
  scripts: mod("archive"),
});

page({
  file: "poster.html", path: "/poster", title: "Printable poster",
  description: "Print this month's Moto Cal calendar for a shop wall.",
  extraHead: `<link rel="stylesheet" href="/css/print.css?v=${v}">\n<link rel="stylesheet" href="/css/poster-page.css?v=${v}">\n`,
  body: `<main id="main" class="wrap">
  <div class="page-head no-print">
    <h1>Poster</h1>
    <p id="poster-blurb">This month on one sheet of letter paper, landscape. Pin it up by the register. It reads fine on a black-and-white copier.</p>
  </div>
  <nav class="poster-pick no-print" aria-label="Which poster">
    <a class="btn" href="/poster" data-style="month">This month's calendar</a>
    <a class="btn" href="/poster?style=wall" data-style="wall">Wall poster</a>
  </nav>
  <div class="sheet-tools no-print">
    <label id="month-pick">Month <select id="poster-month"></select></label>
    <button class="btn primary" id="print" type="button">Print</button>
  </div>
  <div class="poster-wrap" id="month-wrap">
    <div class="paper poster">
      <div class="p-head">
        <img src="/img/logo-160.png" alt="">
        <div><p class="p-brand">Moto Cal</p><p class="p-sub">California motorcycle runs, swaps, meets and shows</p></div>
        <p class="p-month" id="p-month"></p>
      </div>
      <div><div class="p-dow">${DOW}</div><div class="p-grid" id="p-grid"></div></div>
      <div class="p-foot">
        <div class="p-qr" id="p-qr"></div>
        <div><p class="p-big">motocal.co</p><p>Every event, kept current. Throwing one? Put it up at motocal.co/submit</p><p>Details change. Check the organizer's page before you ride out.</p></div>
        <p class="p-key"><b>Swap</b> black label: grassroots. Italic: expected, date not announced.</p>
      </div>
    </div>
  </div>
  <div class="poster-wrap" id="wall-wrap" hidden>
    <div class="wall">
      <div class="w-hero">
        <img class="w-bike" src="/img/wall-chopper.png" width="560" height="431" alt="">
        <p class="w-head"><span class="visually-hidden">Where's the ride?</span>
          <span class="w-row" aria-hidden="true">
            <span class="w-box" style="transform:rotate(-2deg)"><span style="font-size:150px;transform:rotate(-1.5deg)">W</span><span style="font-size:136px;transform:translateY(-4px)">H</span><span style="font-size:146px;transform:rotate(2deg)">E</span><span style="font-size:134px;transform:translateY(-2px)">R</span><span style="font-size:148px;transform:rotate(-2deg)">E</span><span style="font-size:138px;transform:rotate(6deg)">'</span><span style="font-size:140px;transform:rotate(1.5deg)">S</span></span>
            <span class="w-box" style="transform:rotate(1.5deg) translateY(-8px)"><span style="font-size:134px;transform:rotate(2deg)">T</span><span style="font-size:148px;transform:translateY(-3px)">H</span><span style="font-size:136px;transform:rotate(-2deg)">E</span></span>
          </span>
          <span class="w-box" aria-hidden="true" style="transform:rotate(-1deg)"><span style="font-size:148px;transform:rotate(-2deg)">R</span><span style="font-size:134px;transform:translateY(-4px)">I</span><span style="font-size:150px;transform:rotate(1.5deg)">D</span><span style="font-size:138px;transform:translateY(-2px) rotate(-1deg)">E</span><span style="font-size:152px;transform:rotate(3deg)">?</span></span>
        </p>
      </div>
      <div class="w-foot">
        <div class="w-info">
          <div class="w-weeks"><p>This weekend.</p><p>Next weekend.</p><p>Every weekend.</p></div>
          <p class="w-small">Swap meets · shakedown runs · bike shows · hangouts</p>
          <p class="w-url">motocal.co</p>
          <p class="w-tag">California motorcycle calendar</p>
        </div>
        <div class="w-scan">
          <div class="w-qr" id="w-qr"></div>
          <p>Scan it</p>
        </div>
      </div>
      <svg class="w-grain" aria-hidden="true" viewBox="0 0 816 1056" preserveAspectRatio="none">
        <filter id="w-rough"><feTurbulence type="fractalNoise" baseFrequency="0.035" numOctaves="2" seed="5" result="t"/><feDisplacementMap in="SourceGraphic" in2="t" scale="6" xChannelSelector="R" yChannelSelector="G"/></filter>
        <filter id="w-mottle" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.012" numOctaves="4" seed="11"/><feColorMatrix type="matrix" values="0 0 0 0 0.9 0 0 0 0 0.9 0 0 0 0 0.9 2.2 0 0 0 -1.05"/></filter>
        <filter id="w-speck-b" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="31"/><feColorMatrix type="matrix" values="0 0 0 0 0.04 0 0 0 0 0.04 0 0 0 0 0.04 7 0 0 0 -4.6"/></filter>
        <filter id="w-speck-w" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="23"/><feColorMatrix type="matrix" values="0 0 0 0 0.96 0 0 0 0 0.95 0 0 0 0 0.93 7 0 0 0 -4.3"/></filter>
        <rect width="816" height="1056" filter="url(#w-mottle)" opacity="0.22"/>
        <rect width="816" height="1056" filter="url(#w-speck-b)" opacity="0.6"/>
        <rect width="816" height="1056" filter="url(#w-speck-w)" opacity="0.45"/>
      </svg>
    </div>
  </div>
</main>`,
  scripts: `<script src="/vendor/qrcode/qrcode.js?v=${v}"></script>\n${mod("poster")}`,
});

page({
  file: "qr.html", path: "/qr", title: "Counter cards",
  description: "Print Moto Cal QR cards for a shop counter.",
  extraHead: `<link rel="stylesheet" href="/css/print.css?v=${v}">\n`,
  body: `<main id="main" class="wrap">
  <div class="page-head no-print">
    <h1>Counter cards</h1>
    <p>Ten business-card-size cards on a sheet of letter paper. The code opens the submit page, so the shop's next run ends up on the calendar. Cut on the dashed lines.</p>
  </div>
  <div class="sheet-tools no-print"><button class="btn primary" id="print" type="button">Print</button></div>
  <div class="cards-wrap"><div class="paper cards" id="sheet"></div></div>
</main>`,
  scripts: `<script src="/vendor/qrcode/qrcode.js?v=${v}"></script>\n${mod("qr")}`,
});

page({
  file: "admin.html", path: "/admin", title: "Admin", noindex: true,
  body: `<main id="main" class="wrap">
  <div class="page-head"><h1>Admin</h1><p>Submissions, removal requests and reports.</p></div>
  <form class="admin-login" id="login" hidden>
    <label class="visually-hidden" for="pass">Password</label>
    <input id="pass" type="password" autocomplete="current-password" placeholder="Password" required>
    <button class="btn primary" type="submit">Open the queue</button>
    <p class="form-msg err" id="login-msg" role="status"></p>
  </form>
  <div id="queue" hidden>
    <p><button class="btn" type="button" id="logout">Sign out</button></p>
    <div class="admin-grid">
      <section><h2 class="display">Waiting (<span id="n-waiting">0</span>)</h2><div id="subs"></div></section>
      <section id="ex-admin"><h2 class="display">Flyers, claims, email list</h2>
        <h3>Flyers sent in (<span id="n-flyers">0</span>)</h3><p>Approve one and it shows on the event (only if the event has no flyer yet).</p><div id="ex-flyers"></div>
        <h3>Listing claims (<span id="n-claims">0</span>)</h3><p>Approve and the listing shows "From the organizer". Check the proof first.</p><div id="ex-claims"></div>
        <h3>Thursday email list</h3><p id="ex-subs">Loading…</p><p><button class="btn" type="button" id="ex-csv">Download the list (CSV)</button></p>
      </section>
      <section><h2 class="display">Reports and removals (<span id="n-reports">0</span>)</h2><div id="reports"></div></section>
      <section><h2 class="display">Submitters</h2><div id="people"></div></section>
      <section><h2 class="display">Your edits</h2><p><button class="btn primary" type="button" id="add-event">Add an event</button></p><p>Events you added or changed on the site. Your changes win over the scout’s.</p><div id="my-edits"></div></section>
      <section><h2 class="display">Recently reviewed</h2><div id="recent"></div></section>
      <section id="pg-admin"><h2 class="display">Peanut Gallery</h2>
        <p id="pg-state">Loading…</p>
        <p class="row-btns"><button class="btn primary" type="button" id="pg-toggle" hidden></button>
          <button class="btn" type="button" id="pg-copy">Copy the test link</button> <code>motocal.co/?peanut</code></p>
        <form class="row-btns" id="pg-post"><input name="body" maxlength="280" placeholder="Say something as Moto Cal" style="flex:1 1 260px"><button class="btn" type="submit">Post as Moto Cal</button></form>
        <p>Three different people flagging a message takes it down until you look. Ban takes the person off for 30 days and removes what they said in the last day.</p>
        <div id="pg-msgs"></div>
        <h3>Bans</h3><div id="pg-bans"></div>
        <h3>Banned words</h3>
        <form id="pg-words-form" class="pg-words">
          <label class="chk"><input type="checkbox" name="slurs" checked> Block hate slurs (built in: racial, ethnic, homophobic and transphobic slurs, l33t spellings too)</label>
          <label for="pg-words">Your list, one word or phrase per line. Matches whole words in any capitalization, plus stretched (fuuuck) and l33t (sh1t) spellings. End a word with * to catch everything that starts with it: <code>fuck*</code> also gets fucking, <code>crypto*</code> gets cryptocurrency.</label>
          <textarea id="pg-words" name="words" rows="8" spellcheck="false" placeholder="one per line"></textarea>
          <p class="row-btns"><button class="btn primary" type="submit">Save banned words</button> <span class="form-msg" id="pg-words-msg" role="status"></span></p>
          <p>Saving also takes down anything already in the chat that breaks the new list. People see “Not that word. Not in here.” when they try one.</p>
        </form>
      </section>
      <section id="bd-admin"><h2 class="display">The Board</h2>
        <p id="bd-state">Loading…</p>
        <p class="row-btns"><button class="btn primary" type="button" id="bd-photos" hidden></button> <a class="btn" href="/board">Open the board</a></p>
        <p>Photo uploads stay off until you switch them on here. Three different people reporting a post hides it until you look. Delete takes a post down for good, photos included. Ban keeps the person from posting, voting or reporting for 30 days.</p>
        <div id="bd-posts"></div>
        <h3>Accounts</h3><div id="bd-users"></div>
      </section>
      <section><h2 class="display">Backups</h2><p>The database (submissions, submitters, reports) is copied every Sunday; the last 12 copies are kept.</p><div id="backups"></div><p><button class="btn" type="button" id="backup-now">Back up now</button></p></section>
      <section><h2 class="display">Scout</h2><p>The scout's sources and run log live in the GitHub repo: <code>scout/sources.json</code> and <code>scout/log/</code>.</p></section>
    </div>
  </div>
</main>`,
  scripts: mod("admin"),
});

page({
  file: "board.html", path: "/board", active: "board", bodyClass: "page-board", title: "The Board",
  description: "The Moto Cal message board: ride plans, builds, tech talk and classifieds for California riders. Every kind of bike.",
  body: `<main id="main" class="wrap board">
  <div class="bd-head">
    <div><p class="bd-eyebrow">Moto Cal message board</p><h1 class="display bd-title">The Board</h1></div>
    <div class="bd-head-btns" id="bd-head-btns"></div>
  </div>
  <nav class="bd-tabs" aria-label="Board sections">
    <a href="/board" data-tab="feed">Feed</a>
    <a href="/board?view=classifieds" data-tab="classifieds">Classifieds</a>
  </nav>
  <div class="bd-layout">
    <div class="bd-main" id="bd-main"><p class="loading">Loading the board...</p></div>
    <aside class="bd-side" id="bd-side" aria-label="Your account and the rules"></aside>
  </div>
  <noscript><p>The board needs JavaScript switched on.</p></noscript>
</main>`,
  scripts: mod("board"),
});

page({
  file: "404.html", path: "/404", title: "Wrong turn", noindex: true,
  body: `<main id="main" class="wrap">
  <div class="page-head">
    <h1>Wrong turn</h1>
    <p>That page isn't here. Maybe the event moved, or the link got chopped. The <a href="/">calendar</a> has everything that's on.</p>
  </div>
</main>`,
  scripts: mod("event"),
});
