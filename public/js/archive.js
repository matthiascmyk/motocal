// Past events, by year and month.
import { $, getMeta, getEvents, initChrome } from "./ui.js";
import { esc, todayPacific, isPast, monthLabel, shortWhen, typeLabel, familyOf, fold } from "./render.js";

initChrome();
(async () => {
  const [meta, data] = await Promise.all([getMeta(), getEvents()]);
  const today = todayPacific();
  const p = new URLSearchParams(location.search);
  const q = (p.get("q") || "").trim();
  const past = data.events.filter((e) => isPast(e, today) && e.status !== "expected")
    .filter((e) => !q || fold([e.title, e.city, e.venue, e.organizer].join(" ")).includes(fold(q)));
  const years = [...new Set(past.map((e) => e.start.slice(0, 4)))].sort().reverse();
  const year = years.includes(p.get("year")) ? p.get("year") : years[0];
  $("#years").innerHTML = years.map((y) => `<a class="chip" href="?year=${y}${q ? `&q=${encodeURIComponent(q)}` : ""}" ${y === year ? 'aria-pressed="true"' : ""}>${y}</a>`).join("");
  if (q) $("#archive-q").textContent = `Matching “${q}”. `;
  const list = past.filter((e) => e.start.startsWith(year || "")).sort((a, b) => b.start.localeCompare(a.start));
  const months = [...new Set(list.map((e) => e.start.slice(0, 7)))];
  $("#archive").innerHTML = months.length ? months.map((m) => `<section class="archive-month"><h2>${esc(monthLabel(m))}</h2><ul class="rows">${list.filter((e) => e.start.startsWith(m)).map((e) => `
    <li><a class="row fam-${familyOf(e, meta)}${e.grassroots ? " gr" : ""}${e.status === "cancelled" ? " cancelled" : ""}" href="/e/${esc(e.id)}">
      <span class="rs" aria-hidden="true"></span><span class="rw">${esc(shortWhen(e))}</span>
      <span><span class="rt">${esc(e.title)}</span><br><span class="rm">${esc(typeLabel(e, meta))} in ${esc(e.city)}</span></span></a></li>`).join("")}</ul></section>`).join("")
    : `<p class="empty">No past events here yet.</p>`;
})();
