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
  loadExtras();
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
        <dt>From</dt><dd>${esc(s.email)}${s.instagram ? `, <a href="https://www.instagram.com/${esc(s.instagram)}/" target="_blank" rel="noopener">@${esc(s.instagram)}</a>` : ", no Instagram given"}${s.is_organizer ? ", the organizer" : ""}${s.credit_opt_in ? ", wants credit" : ""}</dd>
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
    <tr><td>${esc(p.email)}</td><td>${p.instagram ? `@${esc(p.instagram)}` : ""}</td><td>${p.approved_count}</td><td><label><input type="checkbox" data-trust="${esc(p.email)}"${p.trusted ? " checked" : ""}> trusted</label></td></tr>`).join("")}</tbody></table>` : `<p>Nobody yet. Submitters become trusted after 3 approved events.</p>`;

  loadBackups();
  loadEdits();
  loadChat();
  loadBoard();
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

// ---------- Peanut Gallery ----------
let chatOn = false, wordsDirty = false;
async function loadChat() {
  let c;
  try { c = await api("chat"); } catch (err) { if (err.message !== "auth") $("#pg-state").textContent = err.message; return; }
  chatOn = c.enabled;
  $("#pg-state").innerHTML = c.enabled
    ? `<strong>On for everyone.</strong> ${c.online} in the chat right now.`
    : `<strong>Test mode.</strong> Only browsers that opened the test link (and you, signed in) see it. ${c.online} in the chat right now.`;
  const t = $("#pg-toggle");
  t.hidden = false;
  t.textContent = c.enabled ? "Back to test mode" : "Turn it on for everyone";
  t.classList.toggle("primary", !c.enabled);
  const label = { 0: "", 1: " (flagged down)", 2: " (deleted)" };
  $("#pg-msgs").innerHTML = c.messages.length ? `<ul class="pg-admin-list">${c.messages.slice(0, 100).map((m) => `
    <li data-mid="${m.id}"${m.hidden ? ' class="down"' : ""}><b>${esc(m.name)}</b> <small>${esc(new Date(m.at).toLocaleString())} · ${m.staff ? "you" : `key ${esc(m.key)}`}${m.flags ? ` · ${m.flags} flag${m.flags === 1 ? "" : "s"}` : ""}${label[m.hidden]}</small><br>${esc(m.body)}
      <span class="row-btns">${m.hidden ? `<button class="btn" type="button" data-pg-do="restore">Put back</button>` : `<button class="btn" type="button" data-pg-do="delete">Delete</button>`}${m.staff ? "" : `<button class="btn" type="button" data-pg-do="ban">Ban 30 days</button>`}</span></li>`).join("")}</ul>` : "<p>No messages yet.</p>";
  if (!wordsDirty) {
    $("#pg-words").value = (c.words || []).join("\n");
    $('#pg-words-form [name="slurs"]').checked = c.slurs !== false;
  }
  $("#pg-bans").innerHTML = c.bans.length ? `<ul>${c.bans.map((b) => `<li>${esc(b.name || "")} (key ${esc(b.key)}) until ${esc(b.until.slice(0, 10))} <button class="btn" type="button" data-pg-unban="${esc(b.key)}">Unban</button></li>`).join("")}</ul>` : "<p>Nobody's banned.</p>";
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("#pg-toggle, #pg-copy, [data-pg-do], [data-pg-unban]");
  if (!b) return;
  try {
    if (b.id === "pg-copy") {
      try { await navigator.clipboard.writeText("https://motocal.co/?peanut"); toast("Test link copied"); }
      catch { window.prompt("Copy this link:", "https://motocal.co/?peanut"); }
      return;
    }
    b.disabled = true;
    if (b.id === "pg-toggle") { await api("chat", { action: chatOn ? "disable" : "enable" }); toast(chatOn ? "Back in test mode." : "The Peanut Gallery is open to everyone."); }
    else if (b.dataset.pgUnban) { await api("chat", { action: "unban", key: b.dataset.pgUnban }); toast("Unbanned."); }
    else {
      const action = b.dataset.pgDo, id = Number(b.closest("[data-mid]").dataset.mid);
      if (action === "ban" && !confirm("Ban this person from the Peanut Gallery for 30 days?")) { b.disabled = false; return; }
      const r = await api("chat", { action, id });
      toast(action === "ban" ? `Banned. ${r.removed} message${r.removed === 1 ? "" : "s"} taken down.` : "Done.");
    }
    loadChat();
  } catch (err) { if (err.message !== "auth") toast(err.message); b.disabled = false; }
});
$("#pg-words-form").addEventListener("input", () => { wordsDirty = true; });
$("#pg-words-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const f = e.target, msg = $("#pg-words-msg"), btn = f.querySelector("button");
  btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Saving…";
  try {
    const r = await api("chat", { action: "words", words: f.elements.words.value, slurs: f.elements.slurs.checked });
    wordsDirty = false;
    f.elements.words.value = r.words.join("\n");
    msg.textContent = `Saved. ${r.words.length} word${r.words.length === 1 ? "" : "s"} banned${r.slurs ? ", plus the slur filter" : ", slur filter off"}.${r.removed ? ` Took down ${r.removed} message${r.removed === 1 ? "" : "s"}.` : ""}`;
    loadChat();
  } catch (err) { if (err.message !== "auth") { msg.className = "form-msg err"; msg.textContent = err.message; } }
  finally { btn.disabled = false; }
});
$("#pg-post").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = e.target.elements.body;
  if (!input.value.trim()) return;
  try { await api("chat", { action: "post", body: input.value }); input.value = ""; toast("Posted."); loadChat(); }
  catch (err) { if (err.message !== "auth") toast(err.message); }
});

if (sessionStorage.getItem(KEY)) load(); else showLogin();

// ---------- The Board ----------
let boardPhotos = false;
async function loadBoard() {
  let b;
  try { b = await api("board"); } catch (err) { if (err.message !== "auth") $("#bd-state").textContent = err.message; return; }
  boardPhotos = b.photos;
  $("#bd-state").innerHTML = `${b.users.length} account${b.users.length === 1 ? "" : "s"}. Photo uploads are <strong>${b.photos ? "on" : "off"}</strong>.`;
  const t = $("#bd-photos");
  t.hidden = false; t.textContent = b.photos ? "Turn photo uploads off" : "Turn photo uploads on";
  $("#bd-posts").innerHTML = b.posts.length ? `<ul class="pg-admin-list">${b.posts.map((p) => `<li data-post="${esc(p.id)}" data-user="${esc(p.user_id || "")}" data-thread="${esc(p.thread_id)}"${p.hidden ? ' class="gone"' : ""}>
      <span><strong>${esc(p.handle || "?")}</strong> in <a href="/board?t=${esc(p.thread_id)}">${esc(p.title)}</a>${p.kind === "listing" ? " (listing)" : ""}${p.is_op ? " · first post" : ""}${p.flags ? ` · <strong>${p.flags} report${p.flags === 1 ? "" : "s"}</strong>` : ""}${p.photos ? ` · ${p.photos} photo${p.photos === 1 ? "" : "s"}` : ""}${p.hidden ? " · hidden" : ""}<br>${esc(String(p.body).slice(0, 220))}</span>
      <span class="row-btns">${p.hidden ? `<button class="btn" type="button" data-bd="restore">Put back</button>` : `<button class="btn" type="button" data-bd="hide">Hide</button>`}<button class="btn" type="button" data-bd="delete">Delete for good</button>${p.is_op ? `<button class="btn" type="button" data-bd="${p.pinned ? "unpin" : "pin"}">${p.pinned ? "Unpin" : "Pin"}</button><button class="btn" type="button" data-bd="${p.locked ? "unlock" : "lock"}">${p.locked ? "Unlock" : "Lock"}</button>` : ""}<button class="btn" type="button" data-bd="ban">Ban 30 days</button></span></li>`).join("")}</ul>` : "<p>No posts yet.</p>";
  $("#bd-users").innerHTML = b.users.length ? `<ul>${b.users.map((u) => `<li data-user="${esc(u.id)}"><strong>${esc(u.handle)}</strong> (${esc(u.bike || "")}) ${esc(u.email)} · ${u.posts} post${u.posts === 1 ? "" : "s"} · joined ${esc(u.created_at.slice(0, 10))}${u.banned_until && u.banned_until > new Date().toISOString() ? ` · banned until ${esc(u.banned_until.slice(0, 10))} <button class="btn" type="button" data-bd="unban">Unban</button>` : ""}</li>`).join("")}</ul>` : "<p>No accounts yet.</p>";
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("#bd-photos, [data-bd]");
  if (!b) return;
  try {
    if (b.id === "bd-photos") {
      if (!boardPhotos && !confirm("Turn on photo uploads for everyone with an account?")) return;
      await api("board", { action: "photos", on: !boardPhotos });
    } else {
      const li = b.closest("[data-user], [data-post]");
      const a = b.dataset.bd;
      if (a === "delete" && !confirm("Delete this post for good, photos too?")) return;
      if (a === "ban" && !confirm("Ban this person for 30 days?")) return;
      await api("board", { action: a, postId: li.dataset.post, threadId: li.dataset.thread, userId: li.dataset.user, days: 30 });
    }
    toast("Done.");
    loadBoard();
  } catch (err) { if (err.message !== "auth") toast(err.message); }
});

// ---------- flyers sent in, listing claims, the email list (Dec 31, 2026) ----------
async function loadExtras() {
  let x;
  try { x = await api("extras"); } catch { return; }
  $("#n-flyers").textContent = x.flyers.length;
  $("#ex-flyers").innerHTML = x.flyers.length ? x.flyers.map((f) => `<article class="card" data-kind="flyer" data-id="${esc(f.id)}">
      <p><a href="/e/${esc(f.event_id)}" target="_blank" rel="noopener">${esc(f.event_id)}</a>${f.contact ? `, from ${esc(f.contact)}` : ""}, ${esc(f.created_at.slice(0, 10))}</p>
      <img src="${esc(f.data)}" alt="Flyer sent in" style="max-width:100%;max-height:420px;display:block;border:1px solid var(--line)">
      <p class="row-btns"><button class="btn primary" type="button" data-ex="1">Approve</button><button class="btn" type="button" data-ex="0">Reject</button></p></article>`).join("") : "<p>Nothing waiting.</p>";
  $("#n-claims").textContent = x.claims.length;
  $("#ex-claims").innerHTML = x.claims.length ? x.claims.map((c) => `<article class="card" data-kind="claim" data-id="${esc(c.id)}">
      <p><a href="/e/${esc(c.event_id)}" target="_blank" rel="noopener">${esc(c.event_id)}</a></p>
      <dl class="kv"><dt>Name</dt><dd>${esc(c.name)}</dd><dt>Role</dt><dd>${esc(c.role || "")}</dd><dt>Email</dt><dd>${esc(c.email)}</dd><dt>Proof</dt><dd>${esc(c.proof || "")}</dd></dl>
      <p class="row-btns"><button class="btn primary" type="button" data-ex="1">Approve</button><button class="btn" type="button" data-ex="0">Reject</button></p></article>`).join("") : "<p>Nothing waiting.</p>";
  $("#ex-subs").textContent = `${x.subscribers} signed up` + (x.byRegion.length ? `: ${x.byRegion.map((r) => `${r.region} ${r.n}`).join(", ")}.` : ".") + " Sending starts once you pick an email service.";
}
document.addEventListener("click", async (e) => {
  const b = e.target.closest("[data-ex]");
  if (b) {
    const card = b.closest("[data-kind]");
    b.disabled = true;
    try { await api("extras", { kind: card.dataset.kind, id: card.dataset.id, approve: b.dataset.ex === "1" }); card.remove(); toast(b.dataset.ex === "1" ? "Approved" : "Rejected"); }
    catch (err) { toast(err.message); b.disabled = false; }
  }
  if (e.target.id === "ex-csv") {
    const r = await fetch("/api/admin/subscribers.csv", { headers: { authorization: `Bearer ${sessionStorage.getItem(KEY) || ""}` } });
    if (!r.ok) { toast("Couldn't download the list."); return; }
    const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await r.blob()), download: "motocal-subscribers.csv" });
    document.body.append(a); a.click(); a.remove();
  }
});
