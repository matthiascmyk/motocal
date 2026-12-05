// The submission form.
import { $, $$, getMeta, initChrome } from "./ui.js";
import { esc, todayPacific, addDays } from "./render.js";

initChrome();
const form = $("#submit-form");
const RIDES = new Set(["run", "charity-run", "campout"]);

getMeta().then((meta) => {
  $("#type").insertAdjacentHTML("beforeend", meta.families.map((f) => `<optgroup label="${esc(f.label)}">${meta.types.filter((t) => t.family === f.id).map((t) => `<option value="${t.id}">${esc(t.label)}</option>`).join("")}</optgroup>`).join(""));
  $("#region").insertAdjacentHTML("beforeend", meta.regions.map((r) => `<option value="${r.id}">${esc(r.label)}</option>`).join(""));
  $("#tag-checks").innerHTML = meta.tags.filter((t) => t.id !== "free").map((t) => `<label><input type="checkbox" name="tags" value="${t.id}"> ${esc(t.label)}</label>`).join("");
  const today = todayPacific();
  $("#start").min = today; $("#start").max = addDays(today, 450);
  $("#end").min = today;
});

form.elements.t.value = String(Date.now());
$("#type").addEventListener("change", () => { $("#ride-fields").hidden = !RIDES.has($("#type").value); });
$("#start").addEventListener("change", () => { $("#end").min = $("#start").value; });

function showErrors(fields = {}) {
  for (const n of $$(".err", form)) n.remove();
  for (const n of $$("[aria-invalid]", form)) n.removeAttribute("aria-invalid");
  let first = null;
  for (const [name, msg] of Object.entries(fields)) {
    const input = form.elements[name];
    if (!input || !input.closest) continue;
    input.setAttribute("aria-invalid", "true");
    const p = document.createElement("span");
    p.className = "err"; p.textContent = msg;
    input.closest("label").append(p);
    first ||= input;
  }
  if (first) first.focus();
}

form.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fd = new FormData(form);
  const body = Object.fromEntries([...fd.entries()].filter(([k]) => k !== "tags"));
  body.tags = fd.getAll("tags");
  for (const k of ["isOrganizer", "flyerPermission", "credit", "free"]) body[k] = fd.get(k) === "on";
  const btn = $("#send");
  const msg = $("#send-msg");
  btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Sending...";
  try {
    const r = await fetch("/api/submit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({ ok: false, error: "That didn't go through. Try again in a minute." }));
    if (!j.ok) { showErrors(j.fields); throw new Error(j.error || "That didn't go through."); }
    showErrors();
    const done = $("#done");
    done.hidden = false;
    $("#done-text").innerHTML = j.state === "approved"
      ? `You're a trusted submitter, so it's on the calendar now. <a href="/e/${esc(j.id)}">See the listing</a>.`
      : "It goes up once it's checked against the flyer or the organizer's page, usually within a few days. If something's off we'll email you.";
    form.hidden = true;
    done.scrollIntoView({ block: "start" });
  } catch (err) {
    msg.className = "form-msg err"; msg.textContent = err.message;
  } finally { btn.disabled = false; }
});
$("#another").addEventListener("click", () => { form.reset(); form.elements.t.value = String(Date.now()); form.hidden = false; $("#done").hidden = true; $("#send-msg").textContent = ""; form.scrollIntoView({ block: "start" }); });
