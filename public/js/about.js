// About page: the type table and the feed copy button.
import { $, getMeta, initChrome, toast } from "./ui.js";
import { esc } from "./render.js";

initChrome();
getMeta().then((meta) => {
  const fam = Object.fromEntries(meta.families.map((f) => [f.id, f.label]));
  $("#types tbody").innerHTML = meta.types.map((t) => `<tr class="fam-${t.family}"><td><span class="sw"></span>${esc(t.label)}<br><small>${esc(fam[t.family])}</small></td><td>${esc(t.about)}</td></tr>`).join("");
});
$("#copy-feed").addEventListener("click", async () => {
  try { await navigator.clipboard.writeText($("#feed-url").value); toast("Copied"); }
  catch { $("#feed-url").select(); }
});
