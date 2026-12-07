// Matthias's editor: add an event, or change any field of one, straight from the site.
// Saves through /api/admin/event with the passcode from the tortoise. His edits win over the scout's.
import { getMeta, toast } from "./ui.js";

const KEY = "motocal.admin";
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

async function api(body) {
  const r = await fetch("/api/admin/event", {
    method: "POST",
    headers: { "content-type": "application/json", authorization: `Bearer ${sessionStorage.getItem(KEY) || ""}` },
    body: JSON.stringify(body),
  });
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { sessionStorage.removeItem(KEY); throw new Error("Your passcode expired. Tap the tortoise and sign in again."); }
  if (!r.ok) throw new Error(j.error || `That didn't save (error ${r.status}).`);
  return j;
}

const opt = (list, cur, blank) => (blank ? `<option value="">${esc(blank)}</option>` : "") +
  list.map((x) => `<option value="${esc(x.id)}"${x.id === cur ? " selected" : ""}>${esc(x.label)}</option>`).join("");

export async function openEditor(ev) {
  const meta = await getMeta();
  const e = ev || { status: "confirmed", tags: [] };
  const isNew = !ev;
  let dlg = document.querySelector("dialog.editor");
  if (!dlg) { dlg = document.createElement("dialog"); dlg.className = "sheet editor"; document.body.append(dlg); }
  const f = (name, label, value, attrs = "") => `<label class="f"><span>${label}</span><input name="${name}" value="${esc(value)}" ${attrs}></label>`;
  dlg.innerHTML = `<form class="sheet-in" novalidate>
    <h2 class="display">${isNew ? "Add an event" : "Edit event"}</h2>
    <div class="ed-grid">
      ${f("title", "Name", e.title, 'required class="wide"')}
      <label class="f"><span>Type</span><select name="type" required>${opt(meta.types, e.type, "Pick one")}</select></label>
      <label class="f"><span>Status</span><select name="status">${opt(meta.statuses, e.status)}</select></label>
      ${f("start", "Start date", e.start, 'type="date" required')}
      ${f("end", "End date (if more than a day)", e.end && e.end !== e.start ? e.end : "", 'type="date"')}
      ${f("startTime", "Starts", e.startTime, 'type="time"')}
      ${f("endTime", "Ends", e.endTime, 'type="time"')}
      ${f("timeNote", "Time note", e.timeNote, 'class="wide" placeholder="KSU noon, staging from 7 am"')}
      ${f("venue", "Venue", e.venue)}
      ${f("city", "City", e.city, "required")}
      ${f("address", "Address", e.address, 'class="wide"')}
      <label class="f"><span>Region</span><select name="region">${opt(meta.regions, e.region, "Pick one")}</select></label>
      ${f("admission", "Admission", e.admission, 'placeholder="$20, kids free"')}
      <label class="f chk"><input type="checkbox" name="free"${e.free ? " checked" : ""}> <span>Free</span></label>
      <label class="f chk"><input type="checkbox" name="grassroots"${e.grassroots ? " checked" : ""}> <span>Grassroots</span></label>
      ${f("organizer", "Organizer", e.organizer)}
      ${f("organizerInstagram", "Organizer's Instagram", e.organizerInstagram, 'placeholder="handle"')}
      ${f("website", "Website", e.website, 'type="url" placeholder="https://"')}
      ${f("ticketUrl", "Tickets", e.ticketUrl, 'type="url" placeholder="https://"')}
      ${f("instagramPost", "Flyer: Instagram post link", e.instagramPost, 'type="url" class="wide" placeholder="https://www.instagram.com/p/…"')}
      ${f("flyer", "Flyer: image link (organizer's site)", e.flyer, 'type="url" class="wide" placeholder="https://"')}
      <label class="f wide"><span>About</span><textarea name="summary" rows="3">${esc(e.summary)}</textarea></label>
      ${f("camping", "Camping", e.camping, 'class="wide"')}
      ${f("statusNote", "Status note", e.statusNote, 'class="wide"')}
      <fieldset class="f wide"><legend>Tags</legend><div class="ed-tags">${meta.tags.map((t) =>
        `<label><input type="checkbox" name="tags" value="${esc(t.id)}"${(e.tags || []).includes(t.id) ? " checked" : ""}> ${esc(t.label)}</label>`).join("")}</div></fieldset>
    </div>
    <p class="ed-msg" role="status"></p>
    <p class="ed-actions">
      <button class="btn primary" type="submit">${isNew ? "Add to the calendar" : "Save changes"}</button>
      <button class="btn" type="button" data-ed="cancel">Cancel</button>
      ${isNew ? "" : `<button class="btn" type="button" data-ed="delete">Take it off the calendar</button>`}
      ${!isNew && ev.editedByMatthias ? `<button class="btn" type="button" data-ed="revert">Undo my edits</button>` : ""}
    </p>
  </form>`;
  const form = dlg.querySelector("form"), msg = dlg.querySelector(".ed-msg");

  const read = () => {
    const fd = new FormData(form);
    const out = {};
    for (const name of ["title", "type", "status", "start", "end", "startTime", "endTime", "timeNote", "venue", "city", "address", "region",
      "admission", "organizer", "organizerInstagram", "website", "ticketUrl", "instagramPost", "flyer", "summary", "camping", "statusNote"]) {
      out[name] = (fd.get(name) || "").toString().trim();
    }
    out.free = fd.get("free") === "on";
    out.grassroots = fd.get("grassroots") === "on";
    out.tags = fd.getAll("tags");
    if (!out.end) out.end = out.start;
    if (isNew) return out;
    // Only send what changed, so the scout keeps the fields Matthias didn't touch.
    const was = (k) => (k === "end" ? (e.end || e.start) : e[k]);
    const same = (a, b) => JSON.stringify(a ?? "") === JSON.stringify(b ?? "") || ((a ?? "") === "" && (b ?? "") === "") ||
      (Array.isArray(a) && Array.isArray(b) && [...a].sort().join() === [...b].sort().join()) || (typeof b === "boolean" && !!a === b);
    return Object.fromEntries(Object.entries(out).filter(([k, v]) => !same(was(k), v)));
  };

  const done = (text, id) => {
    dlg.close(); toast(text);
    setTimeout(() => { if (id && location.pathname.startsWith("/e/")) location.href = `/e/${id}`; else location.reload(); }, 700);
  };

  form.addEventListener("submit", async (x) => {
    x.preventDefault();
    const fields = read();
    if (!isNew && !Object.keys(fields).length) { dlg.close(); return; }
    msg.textContent = "Saving…";
    try { const r = await api({ id: isNew ? null : ev.id, fields }); done(isNew ? "Added to the calendar." : "Saved.", r.id); }
    catch (err) { msg.textContent = err.message; }
  });
  dlg.addEventListener("click", async (x) => {
    const b = x.target.closest("[data-ed]");
    if (!b) return;
    if (b.dataset.ed === "cancel") return dlg.close();
    if (b.dataset.ed === "delete") {
      if (!confirm(`Take "${ev.title}" off the calendar? You can bring it back from the admin page.`)) return;
      try { await api({ id: ev.id, delete: true }); done("Taken off the calendar.", null); } catch (err) { msg.textContent = err.message; }
    }
    if (b.dataset.ed === "revert") {
      try { await api({ id: ev.id, revert: true }); done("Back to the scout's version.", ev.id); } catch (err) { msg.textContent = err.message; }
    }
  });
  dlg.showModal();
}
