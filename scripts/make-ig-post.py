"""Builds Moto Cal's two regular Instagram handoffs for @motocal69 (Matthias's rules, 2026-12-15 and 2026-12-31):

  weekend   Friday morning, "This weekend": Friday to Sunday
  week      Sunday evening, "This week": Monday to Friday

Each makes a story image (9:16: the 15 or 10 hottest events and "+ N more on website") and, for the regular
swipe post, one image per day with every event, plus its caption. Matthias posts them by hand; pushing posts nothing.

  python scripts/make-ig-post.py weekend --list              everything in range, hottest first, with ids
  python scripts/make-ig-post.py weekend --picks picks.json --names names.json
  python scripts/make-ig-post.py weekend                     automatic ranking, no short names

picks.json (the story) is a list of { "id": "...", "short": "name for the image" }; names.json is
{ "id": "short name" } for the other events, which only show on the day slides. About 30 characters reads best;
a title that already fits needs none. Writes public/social/<key>-story.jpg, public/social/<key>-1-fri.jpg and so on,
and scout/ig/<key>.json, where <key> is weekend-<friday> or week-<monday>.
"""
import argparse, json, re, sys, urllib.request
from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = str(ROOT / "scripts/fonts/Anton-Regular.ttf")
PT = ZoneInfo("America/Los_Angeles")
GOLD, BONE, DIM, RULE, BG = (217, 162, 31), (242, 232, 204), (182, 170, 143), (58, 50, 34), (12, 11, 9)
# Matthias: always include #choppers (2026-12-06).
HASHTAGS = "#choppers #californiamotorcycles #motorcycleevents #bikenight #socalriders #norcalriders #motorcyclelife"
CAPTION_MAX, MENTIONS_MAX = 2200, 20  # Instagram refuses a post over either one
COUNT = {"weekend": 15, "week": 10}
SLIDE_MAX = 18
HEADLINE = {"weekend": "THIS WEEKEND", "week": "THIS WEEK"}


def load_events():
    try:
        req = urllib.request.Request("https://motocal.co/api/events", headers={"user-agent": "motocal-ig-post"})
        data = json.load(urllib.request.urlopen(req, timeout=20))
    except Exception as err:  # fall back to the repo copy (no approved submissions or hand edits)
        print(f"api/events failed ({err}); using events.json", file=sys.stderr)
        data = json.loads((ROOT / "public/data/events.json").read_text())
    return data["events"] if isinstance(data, dict) else data


def span(kind, today):
    """First and last day the post covers: the weekend we're in or heading into, or the coming Monday to Friday."""
    wd = today.weekday()
    if kind == "weekend":
        first = today + timedelta(days=4 - wd)  # this week's Friday, even when it's already Saturday or Sunday
        return first, first + timedelta(days=2)
    first = today if wd == 0 else today + timedelta(days=7 - wd)  # Monday: this week; any other day: next week
    return first, first + timedelta(days=4)


def window(kind, first):
    """When the post may go out. Outside it the poster does nothing, so an old file can never post late."""
    at = lambda d, h: datetime.combine(d, time(h), PT).isoformat()
    if kind == "weekend":
        return at(first, 5), at(first + timedelta(days=1), 10)  # Friday 5 am to Saturday 10 am
    return at(first - timedelta(days=1), 16), at(first, 12)  # Sunday 4 pm to Monday noon


TYPE_HEAT = {"major-show": 100, "rally": 85, "ride-in-show": 80, "race": 75, "campout": 70, "swap-meet": 70, "art": 55,
             "charity-run": 50, "shop-party": 45, "club-party": 40, "run": 30, "bike-night": 25}
TAG_HEAT = {"live-music": 6, "vendors": 8, "bike-show": 8, "food": 4, "swap-area": 4, "camping": 4, "raffle": 3}


def heat(e):
    """A rough guess at how big a deal an event is. The scout's own picks beat it; the backup run relies on it."""
    words = " ".join(str(e.get(k) or "") for k in ("title", "summary", "timeNote")).lower()
    s = TYPE_HEAT.get(e.get("type"), 30) + sum(TAG_HEAT.get(t, 0) for t in e.get("tags") or [])
    edition = re.search(r"\b(\d{1,3})(?:st|nd|rd|th) annual", words)
    if edition:
        s += min(20, 5 + int(edition[1]) // 3)
    elif "annual" in words:
        s += 6
    if re.search(r"last one|final one|the last\b|grand opening|anniversary", words):
        s += 15
    if e.get("flyer") or e.get("instagramPost"):
        s += 8
    if (e.get("end") or e["start"]) != e["start"]:
        s += 8
    if re.search(r"\bmonthly\b|\bweekly\b|\bevery (first|second|third|fourth|last)\b|(first|second|third|fourth) (sun|mon|tues|wednes|thurs|fri|satur)day of", words):
        s -= 8
    if re.search(r"h\.?o\.?g\.?\b|\bimrg\b", words):  # chapter rides: open, but mostly their own members
        s -= 8
    if not e.get("startTime"):
        s -= 6
    return s


def in_range(events, first, last):
    out = []
    for e in events:
        if e.get("status") not in ("confirmed", "changed") or not e.get("start") or e.get("region") == "elsewhere":
            continue
        s, en = date.fromisoformat(e["start"][:10]), date.fromisoformat((e.get("end") or e["start"])[:10])
        if en >= first and s <= last:
            out.append({**e, "day": max(s, first), "heat": heat(e)})
    return out


def choose(events, n):
    """The automatic pick: hottest first, at least two from every day that has them, spread around the state."""
    left, picked, regions = sorted(events, key=lambda e: (-e["heat"], e["title"])), [], {}

    def take(pool):
        best = max(pool, key=lambda e: e["heat"] - 6 * regions.get(e.get("region"), 0))
        left.remove(best)
        picked.append(best)
        regions[best.get("region")] = regions.get(best.get("region"), 0) + 1

    for d in sorted({e["day"] for e in events}):
        for _ in range(2):
            pool = [e for e in left if e["day"] == d]
            if pool and len(picked) < n:
                take(pool)
    while left and len(picked) < n:
        take(left)
    return picked


def by_time(e):
    return (e["day"], e.get("startTime") or "99", e["title"])


def clock(t):
    if not t:
        return ""
    h, m = map(int, t.split(":")[:2])
    if (h, m) in ((12, 0), (0, 0)):
        return "noon" if h else "midnight"
    return f"{h % 12 or 12}{f':{m:02d}' if m else ''} {'am' if h < 12 else 'pm'}"


def plain(title):
    return re.sub(r"\s*\([^)]*\)", "", title).strip()


def dates(first, last):
    return f"{first:%b} {first.day}–{last.day}" if first.month == last.month else f"{first:%b} {first.day}–{last:%b} {last.day}"


def draw(kind, first, last, picks, foot, out, story=False, biggest=104):
    W, H = 1080, 1350
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    F = lambda s: ImageFont.truetype(FONT, s)

    def fit(text, size, maxw, least=20):
        while d.textlength(text, font=F(size)) > maxw and size > least:
            size -= 1
        while d.textlength(text, font=F(size)) > maxw and len(text) > 8:
            text = text.rstrip("… ")[:-1].rstrip() + "…"
        return text, F(size)

    d.rectangle([16, 16, W - 17, H - 17], outline=GOLD, width=10)
    d.rectangle([38, 38, W - 39, H - 39], outline=GOLD, width=3)
    L, Rt = 70, W - 70
    logo = Image.open(ROOT / "public/img/logo.png").convert("RGBA")
    lh = 168
    lg = logo.resize((int(logo.width * lh / logo.height), lh), Image.LANCZOS)
    im.paste(lg, (L, 66), lg)
    hx = L + lg.width + 32
    head, hf = fit(HEADLINE[kind], 118, Rt - hx)
    d.text((hx, 174), head, font=hf, fill=GOLD, anchor="ls")
    d.text((hx + 3, 222), f"{dates(first, last)}, {last.year}  ·  CALIFORNIA".upper(), font=F(36), fill=BONE, anchor="ls")

    def inked(x, y, text, size):  # centred, with its visible top exactly at y (the font has a lot of air above)
        box = d.textbbox((0, 0), text, font=F(size), anchor="lt")
        d.text((x - (box[2] - box[0]) / 2, y), text, font=F(size), fill=BG, anchor="lt")
        return box[3] - box[1]

    # The list: one gold block per day, its events beside it.
    days = [(day, [e for e in picks if e["day"] == day]) for day in sorted({e["day"] for e in picks})]
    top, bottom, gap = 262, 1172, 14
    row = min(biggest, (bottom - top - gap * (len(days) - 1)) / len(picks))
    two_line = row >= 76
    y = top + max(0, (bottom - top - gap * (len(days) - 1) - row * len(picks)) / 3)
    bw = 128
    tx = L + bw + 22
    for day, evs in days:
        h = row * len(evs)
        d.rectangle([L, y, L + bw, y + h], fill=GOLD)
        mid = y + h / 2
        if h < 88:
            d.text((L + bw / 2, mid), f"{day:%a} {day.day}".upper(), font=F(int(min(36, h * 0.6))), fill=BG, anchor="mm")
        else:
            a, b, air = (34, 64, 12) if h > 125 else (28, 44, 8)
            tall = [d.textbbox((0, 0), t, font=F(z), anchor="lt")[3] for t, z in ((f"{day:%a}".upper(), a), (str(day.day), b))]
            ty = mid - (sum(tall) + air) / 2
            inked(L + bw / 2, ty, f"{day:%a}".upper(), a)
            inked(L + bw / 2, ty + tall[0] + air, str(day.day), b)
        for i, e in enumerate(evs):
            ry = y + i * row
            if i:
                d.line([tx, ry, Rt, ry], fill=RULE, width=2)
            title = (e.get("short") or plain(e["title"])).upper()
            when, city = clock(e.get("startTime")), e.get("city") or ""
            if two_line:
                venue = plain(e.get("venue") or "")
                sub = "  ·  ".join(x for x in [", ".join(x for x in [venue, city] if x), when] if x).upper()
                t, tf = fit(title, int(row * 0.42), Rt - tx, 28)
                d.text((tx, ry + row * 0.55), t, font=tf, fill=BONE, anchor="ls")
                t, tf = fit(sub, int(row * 0.26), Rt - tx)
                d.text((tx, ry + row * 0.87), t, font=tf, fill=DIM, anchor="ls")
            else:
                # times line up in a column at the right edge, towns sit just left of them
                cy, ms = ry + row / 2, max(22, int(row * 0.43))
                d.text((Rt, cy), when.upper(), font=F(ms), fill=GOLD, anchor="rm")
                c, cf = fit(city.upper(), ms, 190)
                cx = Rt - 128
                d.text((cx, cy), c, font=cf, fill=DIM, anchor="rm")
                t, tf = fit(title, int(row * 0.6), cx - d.textlength(c, font=cf) - 22 - tx, 24)
                d.text((tx, cy), t, font=tf, fill=BONE, anchor="lm")
        y += h + gap

    d.line([L, 1188, Rt, 1188], fill=GOLD, width=3)
    d.text((L, 1244), foot.upper(), font=F(36), fill=BONE, anchor="lm")
    d.text((L, 1285), "FULL CALENDAR + MAP", font=F(24), fill=DIM, anchor="lm")
    d.text((Rt, 1250), "MOTOCAL.CO", font=F(88), fill=GOLD, anchor="rm")
    if story:  # 9:16. Instagram's own buttons cover the top and bottom, so the flyer sits in the clear middle.
        tall = Image.new("RGB", (W, 1920), BG)
        tall.paste(im, (0, (1920 - H) // 2))
        im = tall
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out, quality=92)


def slides(events):
    """The full list, one slide per day (a day too long to read on one slide gets split)."""
    out = []
    for day in sorted({e["day"] for e in events}):
        evs = sorted((e for e in events if e["day"] == day), key=by_time)
        n = -(-len(evs) // SLIDE_MAX)
        size = -(-len(evs) // n)
        out += [(day, evs[i:i + size]) for i in range(0, len(evs), size)]
    return out


def caption(kind, first, last, events, pages):
    top = f"This {kind} in California 🏍️ ({dates(first, last)})"
    days = "Friday to Sunday" if kind == "weekend" else "Monday to Friday"
    body = ["", f"{len(events)} event{'s' if len(events) != 1 else ''}, {days}." + (" Swipe for each day." if pages > 1 else "")]
    handle = lambda e: (e.get("organizerInstagram") or "").strip().lstrip("@").lower()
    hosts = list(dict.fromkeys(h for h in map(handle, sorted(events, key=lambda e: -e["heat"])) if h))[:MENTIONS_MAX]
    if hosts:
        more = any(handle(e) not in hosts for e in events)
        body += ["", "Hosted by: " + " ".join(f"@{h}" for h in hosts) + (" and more" if more else "")]
    where = "motocal.co/this-weekend" if kind == "weekend" else "motocal.co"
    tail = ["", f"Every listing, with times, meetups and cancellations: {where} (link in bio). "
            "Details change, so check with the organizer before you ride out. "
            "Know a run we're missing? Submit it at motocal.co/submit", "", HASHTAGS]
    text = "\n".join([top, *body, *tail])
    assert len(text.encode("utf-16-le")) // 2 <= CAPTION_MAX, "caption is too long"  # Instagram counts an emoji as two
    return text


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("kind", choices=["weekend", "week"])
    ap.add_argument("--list", action="store_true")
    ap.add_argument("--picks", help="json file: [{id, short?}]")
    ap.add_argument("--names", help="json file: { id: short name } for events on the day slides that aren't picks")
    ap.add_argument("--today", type=date.fromisoformat, default=datetime.now(PT).date())
    ap.add_argument("--out", type=Path, default=ROOT, help="write under this folder instead of the repo (previews)")
    a = ap.parse_args()
    first, last = span(a.kind, a.today)
    events = in_range(load_events(), first, last)
    if a.list:
        print(f"{a.kind} {first} to {last}: {len(events)} events")
        for e in sorted(events, key=lambda e: -e["heat"]):
            print(f"{e['heat']:>4}  {e['day']:%a} {e.get('startTime') or '--:--'}  {e['id']}\n      {e['title']} | {e.get('city')} ({e.get('region')}) | {e.get('type')} | {e.get('summary') or ''}")
        return
    if not events:
        print(json.dumps({"count": 0}))
        return
    if a.picks:
        have, picks = {e["id"]: e for e in events}, []
        for p in json.loads(Path(a.picks).read_text()):
            if p["id"] not in have:
                sys.exit(f"{p['id']} isn't a confirmed event between {first} and {last}")
            if p["id"] not in [q["id"] for q in picks]:
                picks.append({**have[p["id"]], "short": p.get("short")})
        if len(picks) < min(COUNT[a.kind], len(events)):
            sys.exit(f"{len(picks)} picks; this post takes at least {min(COUNT[a.kind], len(events))}")
        if len(picks) > COUNT[a.kind] + 3:
            sys.exit(f"{len(picks)} picks won't fit on the story; {COUNT[a.kind] + 3} at most")
    else:
        picks = choose(events, COUNT[a.kind])
    picks.sort(key=by_time)
    key, social = f"{a.kind}-{first}", a.out / "public/social"
    more = len(events) - len(picks)
    draw(a.kind, first, last, picks, f"+ {more} more on website" if more else "Every kind of bike", social / f"{key}-story.jpg", story=True)
    names = {**(json.loads(Path(a.names).read_text()) if a.names else {}), **{p["id"]: p["short"] for p in picks if p.get("short")}}
    pages, files = slides([{**e, "short": names.get(e["id"])} for e in events]), []
    for old in social.glob(f"{key}-[0-9]*.jpg"):
        old.unlink()
    for i, (day, evs) in enumerate(pages, 1):
        foot = "Every kind of bike" if i == len(pages) else f"Swipe for {'more' if pages[i][0] == day else f'{pages[i][0]:%A}'}"
        files.append(f"{key}-{i}-{day:%a}.jpg".lower())
        draw(a.kind, first, last, evs, foot, social / files[-1], biggest=190)
    text = caption(a.kind, first, last, events, len(pages))
    opens, closes = window(a.kind, first)
    post = {"key": key, "story": f"{key}-story.jpg", "slides": files, "notBefore": opens, "notAfter": closes, "pickedBy": "scout" if a.picks else "automatic",
            "picks": [p["id"] for p in picks], "caption": text, "posted": None}
    f = a.out / f"scout/ig/{key}.json"
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(post, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"key": key, "count": len(events), "onStory": len(picks), "slides": files, "file": str(f), "captionLength": len(post["caption"])}))


if __name__ == "__main__":
    main()
