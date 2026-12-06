"""Builds the weekly "This week" Instagram post for @motocal69.

Writes public/social/week-<monday>.jpg and prints JSON {"image", "caption", "count"}.
Lists confirmed (and changed) events whose dates touch Monday..Sunday of the current
Pacific week. Run by .github/workflows/ig-weekly.yml every Monday morning.
"""
import json, re, sys, urllib.request
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent
FONT = str(ROOT / "scripts/fonts/Anton-Regular.ttf")
GOLD, BONE, DIM, BG = (217, 162, 31), (242, 232, 204), (165, 154, 130), (12, 11, 9)
# Matthias: always include #choppers (2026-12-06).
HASHTAGS = "#choppers #californiamotorcycles #motorcycleevents #bikenight #socalriders #norcalriders #motorcyclelife"
MAX_ROWS = 6


def load_events():
    try:
        req = urllib.request.Request("https://motocal.co/api/events", headers={"user-agent": "motocal-weekly-post"})
        data = json.load(urllib.request.urlopen(req, timeout=20))
    except Exception as err:  # fall back to the repo copy (no approved submissions)
        print(f"api/events failed ({err}); using events.json", file=sys.stderr)
        data = json.loads((ROOT / "public/data/events.json").read_text())
    return data["events"] if isinstance(data, dict) else data


def clock(t):
    if not t:
        return ""
    h, m = map(int, t.split(":")[:2])
    suffix = "am" if h < 12 else "pm"
    h = h % 12 or 12
    if h == 12 and m == 0:
        return "noon" if suffix == "pm" else "midnight"
    return f"{h}:{m:02d} {suffix}" if m else f"{h} {suffix}"


def main():
    import os
    today = date.fromisoformat(os.environ["MOTOCAL_TODAY"]) if os.environ.get("MOTOCAL_TODAY") else datetime.now(ZoneInfo("America/Los_Angeles")).date()
    monday = today - timedelta(days=today.weekday())
    sunday = monday + timedelta(days=6)
    picks = []
    for e in load_events():
        if e.get("status") not in ("confirmed", "changed") or not e.get("start"):
            continue
        s = date.fromisoformat(e["start"][:10])
        en = date.fromisoformat((e.get("end") or e["start"])[:10])
        if en < monday or s > sunday or e.get("region") == "elsewhere":
            continue
        picks.append((max(s, monday), e))
    picks.sort(key=lambda p: (p[0], p[1].get("startTime") or "99", p[1].get("title", "")))
    if not picks:
        print(json.dumps({"count": 0}))
        return
    shown, extra = picks[:MAX_ROWS], len(picks) - MAX_ROWS

    W, H = 1080, 1350
    im = Image.new("RGB", (W, H), BG)
    d = ImageDraw.Draw(im)
    F = lambda s: ImageFont.truetype(FONT, s)

    def fit(text, size, maxw):
        while d.textlength(text, font=F(size)) > maxw and size > 18:
            size -= 2
        return F(size)

    d.rectangle([16, 16, W - 17, H - 17], outline=GOLD, width=10)
    d.rectangle([40, 40, W - 41, H - 41], outline=GOLD, width=3)
    logo = Image.open(ROOT / "public/img/logo.png").convert("RGBA")
    lh = 210
    lg = logo.resize((int(logo.width * lh / logo.height), lh), Image.LANCZOS)
    im.paste(lg, (80, 80), lg)
    x0 = 80 + lg.width + 40
    d.text((x0, 72), "THIS WEEK", font=fit("THIS WEEK", 150, W - 80 - x0), fill=GOLD)
    span = f"{monday:%b} {monday.day}–{sunday.day}" if monday.month == sunday.month else f"{monday:%b} {monday.day}–{sunday:%b} {sunday.day}"
    d.text((x0 + 4, 250), f"{span}, {sunday.year}  ·  CALIFORNIA".upper(), font=F(40), fill=BONE)

    top, bottom = 355, 1085 - (70 if extra > 0 else 0)
    step = min(182, (bottom - top) // len(shown))
    box = step - 27
    for day, e in shown:
        y = top
        d.rectangle([80, y, 225, y + box], fill=GOLD)
        d.text((152, y + box * 0.07), f"{day:%a}".upper(), font=F(int(box * 0.27)), fill=BG, anchor="ma")
        d.text((152, y + box * 0.36), str(day.day), font=F(int(box * 0.54)), fill=BG, anchor="ma")
        tx, mw = 257, W - 80 - 257
        title = e["title"].upper()
        venue = re.sub(r"\s*\([^)]*\)", "", e.get("venue") or "")
        place = ", ".join(x for x in [venue, e.get("city")] if x) or e.get("city") or ""
        when = clock(e.get("startTime"))
        sub = "  ·  ".join(x for x in [place, when] if x).upper()
        d.text((tx, y + box * 0.09), title, font=fit(title, int(box * 0.36), mw), fill=BONE)
        d.text((tx, y + box * 0.64), sub, font=fit(sub, int(box * 0.22), mw), fill=DIM)
        top += step
    if extra > 0:
        d.text((W // 2, 1085 - 60), f"+ {extra} MORE THIS WEEK", font=F(40), fill=GOLD, anchor="ma")
    y = 1085
    d.line([80, y + 8, W - 80, y + 8], fill=GOLD, width=3)
    d.text((W // 2, y + 32), "EVERY KIND OF BIKE. FULL CALENDAR + MAP:", font=F(38), fill=BONE, anchor="ma")
    d.text((W // 2, y + 84), "MOTOCAL.CO", font=F(92), fill=GOLD, anchor="ma")

    out = ROOT / f"public/social/week-{monday.isoformat()}.jpg"
    out.parent.mkdir(parents=True, exist_ok=True)
    im.save(out, quality=92)

    lines = [f"This week in California 🏍️ ({span})", ""]
    for day, e in picks[:12]:
        tag = f" (@{e['organizerInstagram']})" if e.get("organizerInstagram") else ""
        bits = [x for x in [e.get("city"), clock(e.get("startTime"))] if x]
        lines.append(f"{day:%a}".upper() + f" {day.month}/{day.day}. {e['title']}{tag}, " + ", ".join(bits) + ".")
    if len(picks) > 12:
        lines.append(f"+ {len(picks) - 12} more on the calendar.")
    lines += ["", "Details change, so check with the organizer before you ride out. Full calendar and map at motocal.co (link in bio). Know a run we're missing? Submit it at motocal.co/submit", "", HASHTAGS]
    print(json.dumps({"image": out.name, "caption": "\n".join(lines), "count": len(picks)}, ensure_ascii=False))


if __name__ == "__main__":
    main()
