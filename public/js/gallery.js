// The Peanut Gallery: the site's chat room. On desktop it's a sidebar (a gold tab on the right edge
// until you open it); on phones it's a bar along the bottom that pulls up into the full chat.
// ui.js loads this only when the room is switched on, or for test links (?peanut) and for Matthias.
// It connects only while the chat is open (and for two minutes after), so closed tabs cost nothing.
import { toast } from "./ui.js";

const NAME_KEY = "motocal.pg.name", OPEN_KEY = "motocal.pg.open", MINE_KEY = "motocal.pg.mine", ADMIN_KEY = "motocal.admin";
const WIDE = matchMedia("(min-width: 900px)");
const DOCK = matchMedia("(min-width: 1200px)");
const NAME_OK = /^[\p{L}\p{N}][\p{L}\p{N} ._'-]{1,23}$/u;
// Same shape as the server's link check (src/gallery.js); the server already decided which links may stay.
const LINKS = /(?:https?:\/\/|www\.)[^\s<>"]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|us|uk|de|it|fr|es|nl|se|jp|ca|au|mx|gov|edu|info|biz|me|tv|cc|app|dev|xyz|ru|cn|shop|store|site|online|top|link|ly|gg|club|moto|bike|in|at|show|events?)\b(?:\/[^\s<>"]*)?/gi;
const HANDLES = ["Shovelhead", "Panhead", "Knucklehead", "Ironhead", "Flathead", "Hardtail", "Sissy Bar", "Ape Hanger", "Kickstart",
  "Springer", "Jockey Shift", "Peanut Tank", "King Queen", "Fishtail", "Mousetrap", "Magneto", "Wishbone", "Bobber", "Rigid", "Gooseneck"];

const S = {
  root: null, ws: null, open: false, enabled: false, admin: false, online: 0, last: null, unread: 0,
  retry: 0, want: false, idleTimer: null, pingTimer: null, pollTimer: null, banned: false, ready: false,
  mine: readMine(), name: readName(), pending: null,
};
const $ = (sel) => S.root.querySelector(sel);
const html = document.documentElement;

export function mount(info) {
  if (S.root) return;
  S.enabled = !!info.enabled;
  S.online = info.online || 0;
  S.last = info.last || null;
  try { S.admin = !!sessionStorage.getItem(ADMIN_KEY); } catch {}
  S.root = document.createElement("div");
  S.root.className = "pg-root";
  S.root.innerHTML = `
<button class="pg-launch" type="button" aria-expanded="false" aria-controls="pg-panel">
  <span class="pg-launch-name">Peanut Gallery</span>
  <span class="pg-launch-n" aria-hidden="true"></span>
  <span class="pg-launch-last"></span>
  <span class="pg-launch-dot" hidden></span>
  <svg class="pg-chev" viewBox="0 0 12 8" width="12" height="8" aria-hidden="true"><path d="M1 7l5-5 5 5" fill="none" stroke="currentColor" stroke-width="2"/></svg>
</button>
<aside class="pg" id="pg-panel" aria-label="Peanut Gallery chat" hidden>
  <header class="pg-head">
    <h2 class="pg-title">Peanut Gallery</h2>
    <p class="pg-sub"><span class="pg-live" aria-hidden="true"></span><span class="pg-status">Connecting…</span></p>
    <button class="icon-btn pg-close" type="button" aria-label="Close the Peanut Gallery">&#10005;</button>
  </header>
  <p class="pg-test" hidden>Test mode. Only people with the test link can see this room.</p>
  <div class="pg-scroll">
    <ol class="pg-log" role="log" aria-live="polite" aria-relevant="additions"></ol>
    <p class="pg-empty" hidden>Nobody's said anything yet. Go on.</p>
    <button class="pg-newer" type="button" hidden>New messages &#8595;</button>
  </div>
  <form class="pg-form" autocomplete="off">
    <p class="pg-as">Talking as <button class="pg-name" type="button" title="Change your name"></button>
      <label class="pg-staff admin-only"><input type="checkbox" name="staff"> as Moto Cal</label></p>
    <div class="pg-name-edit" hidden>
      <label class="visually-hidden" for="pg-name-in">Your name in the chat</label>
      <input id="pg-name-in" name="name" maxlength="24" spellcheck="false">
      <button class="btn" type="button" data-pg="name-save">Save</button>
    </div>
    <div class="pg-row">
      <label class="visually-hidden" for="pg-say">Message</label>
      <input id="pg-say" name="body" maxlength="280" placeholder="Say something" enterkeyhint="send">
      <button class="btn primary" type="submit">Send</button>
    </div>
    <p class="pg-msg" role="status"></p>
    <p class="pg-rules">Be cool. No hate, no selling, no doxxing. Flag what breaks it. Links: event pages, Instagram and known motorcycle sites.</p>
  </form>
</aside>`;
  document.body.append(S.root);
  html.classList.add("pg-on");
  $(".pg-name").textContent = S.name;
  layout();
  WIDE.addEventListener("change", layout);
  DOCK.addEventListener("change", layout);
  paintLaunch();
  paintMode();
  bind();
  poll();
  let wasOpen = false;
  try { wasOpen = localStorage.getItem(OPEN_KEY) === "1"; } catch {}
  if (wasOpen && WIDE.matches) openPanel(false);
}

// ------------------------------------------------------------ layout
function layout() {
  html.classList.toggle("pg-side", WIDE.matches);
  html.classList.toggle("pg-bar", !WIDE.matches);
  html.classList.toggle("pg-docked", S.open && DOCK.matches);
  if (S.root) fitSheet();
}

function openPanel(focus = true) {
  S.open = true;
  $(".pg").hidden = false;
  $(".pg-launch").setAttribute("aria-expanded", "true");
  html.classList.add("pg-open");
  layout();
  fitSheet();
  if (WIDE.matches) try { localStorage.setItem(OPEN_KEY, "1"); } catch {}
  S.unread = 0; paintLaunch();
  clearTimeout(S.idleTimer);
  S.want = true;
  if (!S.ws) connect();
  toBottom();
  if (focus) setTimeout(() => $("#pg-say").focus({ preventScroll: true }), 30);
}

function closePanel() {
  S.open = false;
  $(".pg").hidden = true;
  $(".pg-launch").setAttribute("aria-expanded", "false");
  html.classList.remove("pg-open", "pg-docked");
  try { localStorage.removeItem(OPEN_KEY); } catch {}
  // Stay connected a couple of minutes so reopening is instant, then let go.
  clearTimeout(S.idleTimer);
  S.idleTimer = setTimeout(() => { if (!S.open) disconnect(); }, 120_000);
  $(".pg-launch").focus({ preventScroll: true });
}

// ------------------------------------------------------------ connection
function connect() {
  if (S.ws) return;
  const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/chat/ws`);
  S.ws = ws;
  status("Connecting…");
  ws.addEventListener("open", () => {
    S.retry = 0;
    clearInterval(S.pingTimer);
    S.pingTimer = setInterval(() => { if (ws.readyState === 1) ws.send('{"t":"ping"}'); }, 30_000);
  });
  ws.addEventListener("message", (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } onMessage(m); });
  ws.addEventListener("close", () => {
    if (S.ws !== ws) return;
    S.ws = null; S.ready = false;
    clearInterval(S.pingTimer);
    html.classList.remove("pg-live-on");
    if (!S.want) return;
    const wait = Math.min(30_000, 1000 * 2 ** S.retry++);
    status(navigator.onLine === false ? "Offline. Waiting for a signal…" : "Lost the line. Reconnecting…");
    setTimeout(() => { if (S.want && !S.ws) connect(); }, wait);
  });
}
function disconnect() {
  S.want = false;
  clearInterval(S.pingTimer);
  if (S.ws) { const ws = S.ws; S.ws = null; S.ready = false; try { ws.close(1000); } catch {} }
  html.classList.remove("pg-live-on");
}
function sendWS(data) {
  if (!S.ws || S.ws.readyState !== 1) return false;
  S.ws.send(JSON.stringify(data));
  return true;
}

function onMessage(m) {
  if (m.t === "hello") {
    S.ready = true;
    S.enabled = !!m.enabled; S.online = m.online || 0;
    html.classList.add("pg-live-on");
    $(".pg-log").replaceChildren(...(m.messages || []).map(msgEl));
    S.last = (m.messages || []).at(-1) || S.last;
    setBanned(!!m.banned);
    paintMode(); paintOnline(); paintEmpty(); toBottom(); paintLaunch();
  } else if (m.t === "msg") {
    addMessage(m.m);
  } else if (m.t === "ok") {
    if (S.pending && m.nonce === S.pending.nonce) {
      S.mine.add(m.id); saveMine();
      const el = S.root.querySelector(`.pg-m[data-id="${m.id}"]`);
      if (el) el.classList.add("mine");
      $("#pg-say").value = ""; S.pending = null; say("");
    }
  } else if (m.t === "err") {
    if (!m.nonce || (S.pending && m.nonce === S.pending.nonce)) { S.pending = null; say(m.error, true); }
  } else if (m.t === "gone") {
    const el = S.root.querySelector(`.pg-m[data-id="${m.id}"]`);
    if (el) el.remove();
    paintEmpty();
  } else if (m.t === "online") {
    S.online = m.n; paintOnline(); paintLaunch();
  } else if (m.t === "mode") {
    S.enabled = !!m.enabled; paintMode();
  } else if (m.t === "banned") {
    setBanned(true);
  } else if (m.t === "flagged") {
    const b = S.root.querySelector(`.pg-m[data-id="${m.id}"] .pg-flag`);
    if (b) { b.disabled = true; b.textContent = "Flagged"; }
  }
}

function addMessage(m) {
  const log = $(".pg-log");
  if (log.querySelector(`.pg-m[data-id="${m.id}"]`)) return;
  const near = atBottom();
  const el = msgEl(m);
  const after = [...log.children].reverse().find((x) => Number(x.dataset.id) < m.id);
  if (after) after.after(el); else log.prepend(el);
  while (log.children.length > 300) log.firstElementChild.remove();
  S.last = m; paintEmpty();
  if (!S.open && !S.mine.has(m.id)) S.unread++;
  paintLaunch();
  if (near || S.mine.has(m.id) || S.pending) toBottom(); else $(".pg-newer").hidden = false;
}

// ------------------------------------------------------------ rendering
function msgEl(m) {
  const li = document.createElement("li");
  li.className = `pg-m${m.staff ? " staff" : ""}${S.mine.has(m.id) ? " mine" : ""}`;
  li.dataset.id = m.id;
  const head = document.createElement("p");
  head.className = "pg-who";
  const who = document.createElement("b");
  who.textContent = m.name;
  const t = document.createElement("time");
  t.dateTime = m.at; t.title = new Date(m.at).toLocaleString(); t.textContent = ago(m.at);
  head.append(who, " ", t);
  const body = document.createElement("p");
  body.className = "pg-body";
  linkify(body, m.body);
  li.append(head, body);
  if (S.admin) {
    const tools = document.createElement("span");
    tools.className = "pg-tools";
    tools.innerHTML = `<button type="button" data-pg="del">Delete</button>${m.staff ? "" : `<button type="button" data-pg="ban">Ban</button>`}`;
    head.append(tools);
  } else if (!m.staff && !S.mine.has(m.id)) {
    const f = document.createElement("button");
    f.type = "button"; f.className = "pg-flag"; f.dataset.pg = "flag"; f.textContent = "Flag";
    f.setAttribute("aria-label", `Flag this message from ${m.name}`);
    head.append(f);
  }
  return li;
}

function linkify(p, text) {
  let i = 0;
  for (const match of text.matchAll(LINKS)) {
    if (match.index > i) p.append(text.slice(i, match.index));
    const raw = match[0].replace(/[).,!?:;'"]+$/, "");
    const href = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const a = document.createElement("a");
    a.href = href; a.textContent = raw.replace(/^https?:\/\/(www\.)?/i, "");
    if (!/^(https?:\/\/)?(www\.)?motocal\.co(\/|$)/i.test(raw)) { a.target = "_blank"; a.rel = "noopener nofollow ugc"; }
    p.append(a);
    i = match.index + raw.length;
  }
  if (i < text.length) p.append(text.slice(i));
}

function ago(iso) {
  const s = (Date.now() - Date.parse(iso)) / 1000;
  if (s < 60) return "now";
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
}
setInterval(() => { if (S.root && S.open) for (const t of S.root.querySelectorAll(".pg-m time")) t.textContent = ago(t.dateTime); }, 60_000);

function paintLaunch() {
  const n = S.online;
  $(".pg-launch-n").textContent = n ? `${n} in` : "";
  const last = $(".pg-launch-last");
  last.textContent = S.last ? `${S.last.name}: ${S.last.body}` : "Talk bikes with whoever's here";
  const dot = $(".pg-launch-dot");
  dot.hidden = !S.unread;
  $(".pg-launch").setAttribute("aria-label", `Open the Peanut Gallery chat${n ? `, ${n} here` : ""}${S.unread ? `, ${S.unread} new` : ""}`);
}
function paintOnline() {
  const n = S.online;
  status(n <= 1 ? "Just you in here right now" : `${n} in here now`);
}
function paintMode() {
  const t = $(".pg-test");
  t.hidden = S.enabled;
  if (S.admin && !S.enabled) t.textContent = "Test mode: only test-link visitors see this room. Turn it on for everyone in admin.";
}
function paintEmpty() { $(".pg-empty").hidden = !!$(".pg-log").children.length; }
function status(s) { $(".pg-status").textContent = s; }
function say(s, err = false) { const m = $(".pg-msg"); m.textContent = s; m.classList.toggle("err", err); }
function setBanned(on) {
  S.banned = on;
  for (const el of S.root.querySelectorAll(".pg-row input, .pg-row button")) el.disabled = on;
  if (on) say("You're out of the Peanut Gallery for now.", true);
}

function scroller() { return $(".pg-scroll"); }
function atBottom() { const s = scroller(); return s.scrollHeight - s.scrollTop - s.clientHeight < 60; }
function toBottom() { const s = scroller(); s.scrollTop = s.scrollHeight; $(".pg-newer").hidden = true; }

// ------------------------------------------------------------ input
function bind() {
  $(".pg-launch").addEventListener("click", () => (S.open ? closePanel() : openPanel()));
  $(".pg-close").addEventListener("click", closePanel);
  $(".pg-newer").addEventListener("click", toBottom);
  scroller().addEventListener("scroll", () => { if (atBottom()) $(".pg-newer").hidden = true; }, { passive: true });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && S.open && !document.querySelector("dialog[open]")) closePanel();
  });
  $(".pg-name").addEventListener("click", () => {
    $(".pg-name-edit").hidden = false;
    const i = $("#pg-name-in"); i.value = S.name; i.focus(); i.select();
  });
  const saveName = () => {
    const v = $("#pg-name-in").value.replace(/\s+/g, " ").trim();
    if (!NAME_OK.test(v)) return say("Names are 2 to 24 letters or numbers.", true);
    S.name = v; try { localStorage.setItem(NAME_KEY, v); } catch {}
    $(".pg-name").textContent = v; $(".pg-name-edit").hidden = true; say("");
    $("#pg-say").focus();
  };
  S.root.querySelector('[data-pg="name-save"]').addEventListener("click", saveName);
  $("#pg-name-in").addEventListener("keydown", (e) => {
    if (e.key === "Enter") { e.preventDefault(); saveName(); }
    if (e.key === "Escape") { e.stopPropagation(); $(".pg-name-edit").hidden = true; }
  });

  $(".pg-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    if (S.banned) return;
    const body = $("#pg-say").value.trim();
    if (!body) return;
    const staff = S.admin && $('.pg-form [name="staff"]').checked;
    if (staff) {
      try { await adminApi({ action: "post", body }); $("#pg-say").value = ""; say(""); }
      catch (err) { say(err.message, true); }
      return;
    }
    if (S.pending && Date.now() - S.pending.at < 4000) return;
    const nonce = Math.random().toString(36).slice(2, 12);
    S.pending = { nonce, at: Date.now() };
    if (!sendWS({ t: "say", name: S.name, body, nonce })) { S.pending = null; say("Not connected yet. Give it a second.", true); }
  });

  $(".pg-log").addEventListener("click", async (e) => {
    const b = e.target.closest("[data-pg]");
    if (!b) return;
    const id = Number(b.closest(".pg-m").dataset.id);
    if (b.dataset.pg === "flag") {
      if (!confirmInline(b, "Flag it?")) return;
      sendWS({ t: "flag", id });
    }
    if (b.dataset.pg === "del") {
      try { await adminApi({ action: "delete", id }); } catch (err) { toast(err.message); }
    }
    if (b.dataset.pg === "ban") {
      if (!confirmInline(b, "Ban 30 days?")) return;
      try { const r = await adminApi({ action: "ban", id }); toast(`Banned. ${r.removed} message${r.removed === 1 ? "" : "s"} taken down.`); }
      catch (err) { toast(err.message); }
    }
  });

  // Phones: tapping the dimmed page above the sheet closes it; the sheet shrinks to stay above the keyboard.
  S.root.addEventListener("click", (e) => { if (e.target === S.root && S.open && !WIDE.matches) closePanel(); });
  if (window.visualViewport) {
    visualViewport.addEventListener("resize", fitSheet);
    visualViewport.addEventListener("scroll", fitSheet);
  }
  addEventListener("pagehide", () => { if (S.ws) try { S.ws.close(1000); } catch {} });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) return;
    if (S.open && !S.ws) { S.want = true; connect(); }
  });
}

function fitSheet() {
  const p = $(".pg");
  if (!S.open || WIDE.matches || !window.visualViewport) { p.style.height = ""; p.style.bottom = ""; return; }
  const vv = visualViewport;
  const covered = Math.max(0, innerHeight - (vv.height + vv.offsetTop)); // the on-screen keyboard, mostly
  p.style.bottom = `${covered}px`;
  p.style.height = `${Math.round(Math.min(innerHeight * 0.82, vv.height - 12))}px`;
}

// Destructive taps need a second tap: the button asks first ("Flag it?"), then acts.
function confirmInline(b, q) {
  if (b.dataset.armed) return true;
  const label = b.textContent;
  b.dataset.armed = "1"; b.textContent = q;
  setTimeout(() => { delete b.dataset.armed; if (b.isConnected && !b.disabled) b.textContent = label; }, 3000);
  return false;
}

async function adminApi(body) {
  let pass = "";
  try { pass = sessionStorage.getItem(ADMIN_KEY) || ""; } catch {}
  const r = await fetch("/api/admin/chat", { method: "POST", headers: { authorization: `Bearer ${pass}`, "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({ ok: false, error: `Error ${r.status}` }));
  if (!j.ok) throw new Error(j.error || "That didn't work.");
  return j;
}

// While the chat is closed, refresh the count and the last line every couple of minutes.
function poll() {
  clearInterval(S.pollTimer);
  S.pollTimer = setInterval(async () => {
    if (document.hidden || S.ws) return;
    try {
      const info = await (await fetch("/api/chat/info")).json();
      if (S.last && info.last && info.last.id > S.last.id) S.unread++;
      S.online = info.online || 0; S.last = info.last || S.last; S.enabled = !!info.enabled;
      paintLaunch(); paintMode();
    } catch {}
  }, 120_000);
}

// ------------------------------------------------------------ this device
function readName() {
  try {
    const n = localStorage.getItem(NAME_KEY);
    if (n && NAME_OK.test(n)) return n;
  } catch {}
  const n = `${HANDLES[Math.floor(Math.random() * HANDLES.length)]} ${10 + Math.floor(Math.random() * 90)}`;
  try { localStorage.setItem(NAME_KEY, n); } catch {}
  return n;
}
function readMine() { try { return new Set(JSON.parse(localStorage.getItem(MINE_KEY) || "[]")); } catch { return new Set(); } }
function saveMine() { try { localStorage.setItem(MINE_KEY, JSON.stringify([...S.mine].slice(-200))); } catch {} }
