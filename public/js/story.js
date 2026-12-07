// Instagram Story card for one event: a 1080x1920 image drawn in the browser (nothing is stored).
// Shared through the phone's share sheet when it takes files, otherwise downloaded.
import { longDate, fmtTime, parseISO } from "./render.js";

const W = 1080, H = 1920;
const GOLD = "#d9a21f", BONE = "#f2e8cc", DIM = "#a59a82", BG = "#0c0b09";
const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
const DAYS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

function setFont(ctx, weight, size, stretch) {
  ctx.font = `${weight} ${size}px Archivo, "Helvetica Neue", Arial, sans-serif`;
  if ("fontStretch" in ctx) ctx.fontStretch = stretch; // Chrome and Safari; others draw it normal width
}

// Breaks text into lines no wider than maxW, shrinking the size until it fits in maxLines.
function fitLines(ctx, text, weight, size, stretch, maxW, maxLines, minSize) {
  for (let s = size; s >= minSize; s -= 4) {
    setFont(ctx, weight, s, stretch);
    const words = text.split(/\s+/), lines = [];
    let line = "";
    for (const w of words) {
      const next = line ? `${line} ${w}` : w;
      if (ctx.measureText(next).width <= maxW) line = next;
      else { if (line) lines.push(line); line = w; }
    }
    if (line) lines.push(line);
    if (lines.length <= maxLines && lines.every((l) => ctx.measureText(l).width <= maxW)) return { lines, size: s };
  }
  setFont(ctx, weight, minSize, stretch);
  return { lines: [text], size: minSize };
}

function loadImage(src) {
  return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = fail; i.src = src; });
}

function whenLine(ev) {
  const s = parseISO(ev.start);
  const dow = (iso) => new Date(`${iso}T12:00:00Z`).getUTCDay();
  if (ev.end && ev.end !== ev.start) {
    const e = parseISO(ev.end);
    return s.m === e.m ? `${MONTHS[s.m - 1]} ${s.d}–${e.d}` : `${MONTHS[s.m - 1]} ${s.d} – ${MONTHS[e.m - 1]} ${e.d}`;
  }
  return `${DAYS[dow(ev.start)]} ${MONTHS[s.m - 1]} ${s.d}`;
}

export async function storyCard(ev, typeName) {
  await Promise.all([
    document.fonts.load('900 100px Archivo'), document.fonts.load('700 40px Archivo'),
  ]).catch(() => {});
  const c = Object.assign(document.createElement("canvas"), { width: W, height: H });
  const ctx = c.getContext("2d");
  ctx.fillStyle = BG; ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = GOLD; ctx.lineWidth = 14; ctx.strokeRect(24, 24, W - 48, H - 48);
  ctx.lineWidth = 4; ctx.strokeRect(54, 54, W - 108, H - 108);

  // Instagram covers the top ~250px and bottom ~250px of a Story with its own UI: keep the type out of there.
  const L = 110, maxW = W - 2 * L;
  try {
    const logo = await loadImage("/img/logo.png");
    const lh = 230, lw = logo.width * lh / logo.height;
    ctx.drawImage(logo, (W - lw) / 2, 250, lw, lh);
  } catch {}

  let y = 560;
  ctx.textBaseline = "alphabetic"; ctx.textAlign = "left";
  setFont(ctx, 800, 40, "condensed");
  ctx.fillStyle = GOLD;
  ctx.fillText((typeName || "").toUpperCase(), L, y);
  y += 30;

  const t = fitLines(ctx, ev.title.toUpperCase(), 900, 150, "extra-condensed", maxW, 3, 64);
  ctx.fillStyle = BONE;
  for (const line of t.lines) { y += t.size * 0.92; setFont(ctx, 900, t.size, "extra-condensed"); ctx.fillText(line, L, y); }
  y += 70;

  // The date slab
  const slabH = 220;
  ctx.fillStyle = GOLD; ctx.fillRect(L, y, maxW, slabH);
  ctx.fillStyle = BG;
  const d = fitLines(ctx, whenLine(ev), 900, 150, "extra-condensed", maxW - 60, 1, 80);
  setFont(ctx, 900, d.size, "extra-condensed");
  ctx.fillText(d.lines[0], L + 30, y + slabH / 2 + d.size * 0.36);
  y += slabH + 70;

  const time = ev.startTime ? fmtTime(ev.startTime) + (ev.endTime ? `–${fmtTime(ev.endTime)}` : "") : "";
  const place = [ev.venue, ev.city].filter(Boolean).join(", ");
  const rows = [
    time && [time.toUpperCase(), BONE],
    place && [place.toUpperCase(), BONE],
    ev.free ? ["FREE", GOLD] : ev.admission && ev.admission.length < 60 ? [ev.admission.toUpperCase(), DIM] : null,
  ].filter(Boolean);
  const bottom = H - 400; // keep clear of the footer
  for (const [text, color] of rows) {
    const r = fitLines(ctx, text, 700, 58, "condensed", maxW, 2, 36);
    ctx.fillStyle = color;
    for (const line of r.lines) {
      if (y + r.size * 0.2 > bottom) break;
      setFont(ctx, 700, r.size, "condensed"); ctx.fillText(line, L, y); y += r.size * 1.1;
    }
    y += 18;
  }

  // Footer, above Instagram's bottom bar
  ctx.textAlign = "center";
  setFont(ctx, 700, 40, "condensed"); ctx.fillStyle = BONE;
  ctx.fillText("EVERY CALIFORNIA RUN, SWAP, MEET AND SHOW", W / 2, H - 340);
  setFont(ctx, 900, 110, "extra-condensed"); ctx.fillStyle = GOLD;
  ctx.fillText("MOTOCAL.CO", W / 2, H - 225);

  return new Promise((ok) => c.toBlob(ok, "image/png"));
}

export async function shareStory(ev, typeName, url) {
  const blob = await storyCard(ev, typeName);
  const file = new File([blob], `motocal-${ev.id}.png`, { type: "image/png" });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    try { await navigator.share({ files: [file], title: ev.title, text: url }); return "shared"; }
    catch (err) { if (err && err.name === "AbortError") return "cancelled"; }
  }
  const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: file.name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return "downloaded";
}
