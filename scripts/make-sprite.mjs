// Renders the Outlaw Chopper bike (the red-tank chopper from totse.co's game) as a
// two-frame pixel sprite sheet: public/img/chopper.svg. Run: node scripts/make-sprite.mjs
import { writeFileSync } from "node:fs";

const CHROME = "#d8d8d8", BLACK = "#111", TANK = "#b0121b", DENIM = "#2b4a7a", SKIN = "#e0a878", LEATHER = "#2a1a10", GOLD = "#f5d33b";

function frame(spin) {
  const cells = new Map(); // "x,y" -> color; later draws win, like the canvas
  const px = (x, y, w, h, c) => { for (let i = 0; i < w; i++) for (let j = 0; j < h; j++) cells.set(`${x + i},${y + j}`, c); };
  const line = (x0, y0, x1, y1, c) => {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    for (;;) {
      px(x0, y0, 1, 1, c);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x0 += sx; }
      if (e2 <= dx) { err += dx; y0 += sy; }
    }
  };
  const ring = (cx, cy, r, edge, fill) => {
    for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) {
      const d = Math.sqrt(x * x + y * y);
      if (d > r + 0.4) continue;
      if (d > r - 1.2) px(cx + x, cy + y, 1, 1, edge); else if (fill) px(cx + x, cy + y, 1, 1, fill);
    }
  };
  // Same drawing as chopperSide() in totse's public/chopper.js: red tank, rider aboard.
  ring(6, 14, 4, BLACK, "#333"); ring(42, 14, 4, BLACK, "#333");
  const sp = spin % 2 ? 1 : 0;
  line(4 + sp, 12, 8 - sp, 16, CHROME); line(40 + sp, 12, 44 - sp, 16, CHROME);
  line(6, 14, 13, 9, BLACK); line(13, 9, 27, 6, BLACK); line(18, 13, 27, 7, BLACK);
  line(3, 12, 19, 12, CHROME); line(2, 11, 3, 12, CHROME);
  px(15, 9, 5, 4, "#777"); px(16, 8, 3, 1, CHROME); px(15, 10, 5, 1, "#999");
  px(19, 5, 7, 3, TANK); px(20, 6, 5, 1, GOLD);
  line(27, 4, 42, 14, CHROME); line(28, 4, 43, 13, "#9a9a9a");
  line(27, 4, 26, -1, CHROME); px(24, -1, 3, 1, CHROME);
  px(10, 8, 6, 1, LEATHER);
  line(9, 8, 7, -3, CHROME); line(7, -3, 9, -4, CHROME); line(9, -4, 10, -3, CHROME); line(10, -3, 10, 7, CHROME);
  px(13, 8, 5, 2, DENIM); px(17, 10, 2, 2, DENIM); px(17, 12, 2, 1, BLACK);
  px(11, 2, 4, 6, LEATHER); px(12, 3, 1, 4, "#4a3020");
  line(14, 3, 23, -1, LEATHER); px(24, -1, 1, 1, SKIN);
  px(11, -2, 4, 4, BLACK); px(14, -1, 1, 2, SKIN); px(11, 0, 1, 1, GOLD);
  return cells;
}

const frames = [frame(0), frame(1)];
let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
for (const f of frames) for (const k of f.keys()) {
  const [x, y] = k.split(",").map(Number);
  minX = Math.min(minX, x); minY = Math.min(minY, y); maxX = Math.max(maxX, x); maxY = Math.max(maxY, y);
}
const w = maxX - minX + 1, h = maxY - minY + 1;
let rects = "";
frames.forEach((f, i) => {
  // merge horizontal runs of the same color to keep the file small
  const rows = new Map();
  for (const [k, c] of f) { const [x, y] = k.split(",").map(Number); if (!rows.has(y)) rows.set(y, []); rows.get(y).push([x, c]); }
  for (const [y, list] of rows) {
    list.sort((a, b) => a[0] - b[0]);
    let start = list[0][0], prev = start, col = list[0][1];
    const flush = () => { rects += `<rect x="${start - minX + i * w}" y="${y - minY}" width="${prev - start + 1}" height="1" fill="${col}"/>`; };
    for (let n = 1; n < list.length; n++) {
      const [x, c] = list[n];
      if (x === prev + 1 && c === col) { prev = x; continue; }
      flush(); start = prev = x; col = c;
    }
    flush();
  }
});
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w * 2} ${h}" width="${w * 2}" height="${h}" shape-rendering="crispEdges">${rects}</svg>\n`;
writeFileSync(new URL("../public/img/chopper.svg", import.meta.url), svg);
console.log(`chopper.svg: two ${w}x${h} frames`);
