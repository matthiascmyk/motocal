// Printable month poster for shop walls. Works on a black-and-white copier:
// type names are spelled out instead of relying on color.
/* global qrcode */
import { $, getMeta, getEvents, initChrome } from "./ui.js";
import { esc, todayPacific, addDays, dow, toISO, monthLabel, typeShort, matches, readFilters, sortEvents } from "./render.js";

initChrome();
const short12 = (t) => { const [h, m] = t.split(":").map(Number); return `${h % 12 || 12}${m ? ":" + String(m).padStart(2, "0") : ""}${h < 12 ? "a" : "p"}`; };

(async () => {
  const [meta, data] = await Promise.all([getMeta(), getEvents()]);
  const p = new URLSearchParams(location.search);
  const today = todayPacific();
  const month = /^\d{4}-\d{2}$/.test(p.get("m") || "") ? p.get("m") : today.slice(0, 7);
  const f = readFilters(p); f.saved = false;
  const sel = $("#poster-month");
  for (let i = -1; i < 12; i++) {
    const [y, m] = today.slice(0, 7).split("-").map(Number);
    const v = toISO(y, m + i, 1).slice(0, 7);
    sel.insertAdjacentHTML("beforeend", `<option value="${v}"${v === month ? " selected" : ""}>${monthLabel(v)}</option>`);
  }
  sel.addEventListener("change", () => { p.set("m", sel.value); location.search = p.toString(); });
  $("#print").addEventListener("click", () => window.print());

  const [y, m] = month.split("-").map(Number);
  const first = `${month}-01`, last = toISO(y, m + 1, 0);
  const start = addDays(first, -dow(first)), end = addDays(last, 6 - dow(last));
  const evs = data.events.filter((e) => e.status !== "cancelled" && e.start <= last && (e.end || e.start) >= first && matches(e, f, meta, null)).sort(sortEvents);
  $("#p-month").textContent = monthLabel(month);
  let cells = "";
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const inMonth = d.slice(0, 7) === month;
    const here = inMonth ? evs.filter((e) => e.start <= d && (e.end || e.start) >= d) : [];
    cells += `<div class="p-day${inMonth ? "" : " out"}"><span class="p-n">${inMonth ? Number(d.slice(8)) : ""}</span>${here.slice(0, 5).map((e) => `
      <p class="p-ev${e.grassroots ? " gr" : ""}${e.status === "expected" ? " ex" : ""}"><b>${esc(typeShort(e, meta))}</b> ${e.startTime && e.start === d ? `${short12(e.startTime)} ` : ""}${esc(e.title)}, ${esc(e.city)}${e.status === "expected" ? " (date TBA)" : ""}</p>`).join("")}${here.length > 5 ? `<p class="p-ev">+${here.length - 5} more at motocal.co</p>` : ""}</div>`;
  }
  $("#p-grid").innerHTML = cells;
  const qr = qrcode(0, "M");
  qr.addData("https://motocal.co/?src=poster");
  qr.make();
  $("#p-qr").innerHTML = qr.createSvgTag({ cellSize: 3, margin: 0, scalable: true });
})();
