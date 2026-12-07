// Review queue. The password lives only in this browser tab (sessionStorage).
import { $, $$, getMeta, initChrome, toast } from "./ui.js";
import { esc, longDate, fmtTime } from "./render.js";

initChrome();
const KEY = "motocal.admin";
let meta;

async function api(path, body) {
  const pass = sessionStorage.getItem(KEY) || "";
  const r = await fetch(`/api/admin/${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${pass}`, ...(body ? { "content-type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const j = await r.json().catch(() => ({ ok: false, error: `Error ${r.status}` }));
  if (r.status === 401) { sessionStorage.removeItem(KEY); showLogin("Wrong password."); throw new Error("auth"); }
  if (!j.ok) throw new Error(j.error || "That didn't work.");
  return j;
}

function showLogin(msg) {
  $("#login").hidden = false; $("#queue").hidden = true;
  $("#login-msg").textContent = msg || "";
}

$("#login").addEventListener("submit", async (e) => {
  e.preventDefault();
  sessionStorage.setItem(KEY, $("#pass").value);
  $("#pass").value = "";
  load();
});
$("#logout").addEventListener("click", () => { sessionStorage.removeItem(KEY); showLogin("Signed out."); });

const typeOpts = (sel) => meta.types.map((t) => `<option value="${t.id}"${t.id === sel ? " selected" : ""}>${esc(t.label)}</option>`).join("");
const regionOpts = (sel) => `<option value="">(none)</option>` + meta.regions.map((r) => `<option value="${r.id}"${r.id === sel ? " selected" : ""}>${esc(r.label)}</option>`).join("");
const link = (u) => (u ? `<a href="${esc(u)}" rel="noopener" target="_blank">${esc(u)}</a>` : "");

async function load() {
  meta ||= await getMeta();
  let q;
  try { q = await api("queue"); } catch (err) { if (err.message !== "auth") showLogin(err.message); return; }
  $("#login").hidden = true; $("#queue").hidden = false;
  $("#n-waiting").textContent = q.waiting.length;
  $("#subs").innerHTML = q.waiting.length ? q.waiting.map((s) => {
    const d = s.dates || {};
    return `<article class="card" data-id="${esc(s.id)}">
      <h3>${esc(s.title)}</h3>
      <p class="meta">${esc(longDate(d.start))}${d.end && d.end !== d.start ? ` to ${esc(longDate(d.end))}` : ""}${d.startTime ? `, ${esc(fmtTime(d.startTime))}` : ""}${d.endTime ? `–${esc(fmtTime(d.endTime))}` : ""}. ${esc(s.city)}</p>
      <dl class="kv">
        <dt>Venue</dt><dd>${esc(s.venue || "")} ${esc(s.address || "")}</dd>
        ${d.meetup ? `<dt>Meetup</dt><dd>${esc(d.meetup)}</dd>` : ""}${d.destination ? `<dt>Destination</dt><dd>${esc(d.destination)}</dd>` : ""}
        <dt>Admission</dt><dd>${esc(s.admission || "")}</dd>
        <dt>Organizer</dt><dd>${esc(s.organizer || "")} ${s.organizer_instagram ? `<a href="https://www.instagram.com/${esc(s.organizer_instagram)}/" target="_blank" rel="noopener">@${esc(s.organizer_instagram)}</a>` : ""}</dd>
        <dt>Links</dt><dd>${link(s.website)} ${link(s.ticket_url)}</dd>
        <dt>Flyer</dt><dd>${link(s.flyer_url)} ${s.flyer_url ? (s.flyer_permission ? "(permission given)" : "(no permission)") : ""}</dd>
        <dt>Description</dt><dd>${esc(s.description || "")}</dd>
        <dt>Tags</dt><dd>${esc((s.tags || []).join(", "))}</dd>
        <dt>From</dt><dd>${esc(s.email)}, <a href="https://www.instagram.com/${esc(s.instagram)}/" target="_blank" rel="noopener">@${esc(s.instagram)}</a>${s.is_organizer ? ", the organizer" : ""}${s.credit_opt_in ? ", wants credit" : ""}</dd>
        ${s.note ? `<dt>Note</dt><dd>${esc(s.note)}</dd>` : ""}
      </dl>
      <div class="edit">
        <label>Title <input name="title" value="${esc(s.title)}"></label>
        <label>Type <select name="type">${typeOpts(s.type)}</select></label>
        <label>Region <select name="region">${regionOpts(s.region)}</select></label>
        <label>Summary, in our words <input name="summary" maxlength="400" value=""></label>
        <label><span><input type="checkbox" name="grassroots"> Grassroots</span></label>
      </div>
      <div class="row-btns">
        <button class="btn primary" data-do="approve">Approve</button>
        <button class="btn" data-do="reject">Reject</button>
        <input name="note" placeholder="Note (optional)">
      </div>
    </article>`;
  }).join("") : `<p>Nothing waiting.</p>`;

  $("#n-reports").textContent = q.reports.length;
  $("#reports").innerHTML = q.reports.length ? q.reports.map((r) => `<article class="card" data-rid="${esc(r.id)}">
      <h3>${r.state === "remove" ? "Removal request: " : "Report: "}<a href="/e/${esc(r.event_id)}" target="_blank">${esc(r.title)}</a></h3>
      <p class="meta">${esc(new Date(r.created_at).toLocaleString())}${r.contact ? `. Contact: ${esc(r.contact)}` : ""}</p>
      <p>${esc(r.message)}</p>
      <div class="row-btns">${r.state === "remove"
        ? `<button class="btn primary" data-rdo="remove">Keep it down for good</button><button class="btn" data-rdo="restore">Put it back up</button>`
        : `<button class="btn" data-rdo="close">Done</button>`}</div>
    </article>`).join("") : `<p>No open reports.</p>`;

  $("#people").innerHTML = q.submitters.length ? `<table class="type-table"><thead><tr><th>Email</th><th>Instagram</th><th>Approved</th><th>Trusted</th></tr></thead><tbody>${q.submitters.map((p) => `
    <tr><td>${esc(p.email)}</td><td>@${esc(p.instagram || "")}</td><td>${p.approved_count}</td><td><label><input type="checkbox" data-trust="${esc(p.email)}"${p.trusted ? " checked" : ""}> trusted</label></td></tr>`).join("")}</tbody></table>` : `<p>Nobody yet. Submitters become trusted after 3 approved events.</p>`;

  loadBackups();
  loadEdits();
  $("#recent").innerHTML = q.recent.length ? `<ul>${q.recent.map((r) => `<li>${esc(r.state)}: ${esc(r.title)} <small>(${esc((r.reviewed_at || "").slice(0, 10))}${r.review_note ? `, ${esc(r.review_note)}` : ""})</small></li>`).join("")}</ul>` : "<p>Nothing yet.</p>";
}

document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-do], [data-rdo]");
  if (!b) return;
  b.disabled = true;
  try {
    if (b.dataset.do) {
      const card = b.closest(".card");
      const v = (n) => card.querySelector(`[name="${n}"]`);
      await api("submission", {
        id: card.dataset.id, action: b.dataset.do, note: v("note").value,
        edits: { title: v("title").value, type: v("type").value, region: v("region").value, summary: v("summary").value, grassroots: v("grassroots").checked },
      });
      toast(b.dataset.do === "approve" ? "Approved. It's live." : "Rejected.");
    } else {
      await api("report", { id: b.closest(".card").dataset.rid, action: b.dataset.rdo });
      toast("Done.");
    }
    load();
  } catch (err) { if (err.message !== "auth") toast(err.message); b.disabled = false; }
});
document.addEventListener("change", async (e) => {
  const c = e.target.closest("[data-trust]");
  if (!c) return;
  try { await api("trust", { email: c.dataset.trust, trusted: c.checked }); toast(c.checked ? "Trusted." : "No longer trusted."); }
  catch (err) { if (err.message !== "auth") toast(err.message); }
});

async function loadEdits() {
  try {
    const { edits } = await api("edits");
    $("#my-edits").innerHTML = edits.length ? `<ul>${edits.map((r) => `<li>${r.deleted ? "<s>" : ""}<a href="/e/${esc(r.id)}">${esc(r.data.title || r.id)}</a>${r.deleted ? "</s> (taken off)" : r.created ? " (added)" : ` (changed: ${esc(Object.keys(r.data).filter((k) => !["lastVerified", "verifiedVia", "flyerVerified"].includes(k)).join(", "))})`}
      <button class="btn" type="button" data-edit-revert="${esc(r.id)}">${r.deleted ? "Bring it back" : r.created ? "Delete" : "Undo"}</button></li>`).join("")}</ul>` : "<p>None yet.</p>";
  } catch (err) { if (err.message !== "auth") $("#my-edits").textContent = err.message; }
}
document.addEventListener("click", async (e) => {
  if (e.target.closest("#add-event")) return (await import("./editor.js")).openEditor(null);
  const b = e.target.closest("[data-edit-revert]");
  if (!b) return;
  const r = await fetch("/api/admin/event", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${sessionStorage.getItem(KEY) || ""}` }, body: JSON.stringify({ id: b.dataset.editRevert, revert: true }) });
  if (r.ok) { toast("Done."); loadEdits(); } else toast("That didn't work.");
});

async function loadBackups() {
  try {
    const { backups } = await api("backups");
    $("#backups").innerHTML = backups.length ? `<ul>${backups.slice().reverse().map((b) => `<li>${esc(b.name.slice(7))}: ${esc(Object.entries(b.rows || {}).map(([t, n]) => `${n} ${t}`).join(", "))} <button class="btn" type="button" data-backup="${esc(b.name)}">Download</button></li>`).join("")}</ul>` : "<p>No backups yet. The first one runs Sunday.</p>";
  } catch (err) { if (err.message !== "auth") $("#backups").textContent = err.message; }
}
document.addEventListener("click", async (e) => {
  const d = e.target.closest("[data-backup]");
  if (d) {
    const r = await fetch(`/api/admin/backup?name=${encodeURIComponent(d.dataset.backup)}`, { headers: { authorization: `Bearer ${sessionStorage.getItem(KEY) || ""}` } });
    if (!r.ok) return toast("Couldn't download that backup.");
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await r.blob()), download: `motocal-${d.dataset.backup.slice(7)}.json` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  if (e.target.closest("#backup-now")) {
    try { await api("backup-now", {}); toast("Backed up."); loadBackups(); } catch (err) { if (err.message !== "auth") toast(err.message); }
  }
});

if (sessionStorage.getItem(KEY)) load(); else showLogin();
