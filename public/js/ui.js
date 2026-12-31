// Browser-side chrome shared by every page: theme toggle, the chopper, saves, share, reports.
const SAVED_KEY = "motocal.saved";

export function $(sel, root = document) { return root.querySelector(sel); }
export function $$(sel, root = document) { return [...root.querySelectorAll(sel)]; }

let metaPromise;
export function getMeta() {
  metaPromise ||= fetch("/data/meta.json").then((r) => r.json());
  return metaPromise;
}

export async function getEvents() {
  try {
    const r = await fetch("/api/events", { headers: { accept: "application/json" } });
    if (!r.ok) throw new Error(r.status);
    return await r.json();
  } catch {
    const r = await fetch("/data/events.json");
    return await r.json();
  }
}

// ---------- theme ----------
function setTheme(t) {
  document.documentElement.setAttribute("data-theme", t);
  try { localStorage.setItem("motocal.theme", t); } catch {}
  const b = $(".theme-toggle");
  if (b) b.setAttribute("aria-label", t === "dark" ? "Switch to the light theme" : "Switch to the dark theme");
  document.dispatchEvent(new CustomEvent("themechange", { detail: t }));
}
export function theme() { return document.documentElement.getAttribute("data-theme") || "dark"; }

// ---------- saves (on this device only) ----------
export function savedSet() {
  try { return new Set(JSON.parse(localStorage.getItem(SAVED_KEY) || "[]")); } catch { return new Set(); }
}
function writeSaved(set) { try { localStorage.setItem(SAVED_KEY, JSON.stringify([...set])); } catch {} }
export function toggleSaved(id) {
  const s = savedSet();
  if (s.has(id)) s.delete(id); else s.add(id);
  writeSaved(s);
  document.dispatchEvent(new CustomEvent("savedchange"));
  return s.has(id);
}

// ---------- toast ----------
let toastTimer;
export function toast(msg) {
  let t = $(".toast");
  if (!t) { t = document.createElement("div"); t.className = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.hidden = true; }, 2400);
}

// ---------- event actions: share, save, report ----------
export function bindEventActions(root) {
  // A flyer hosted on the organizer's site can disappear; hide the frame instead of a broken image.
  for (const img of $$(".flyer img", root)) {
    const hide = () => { const f = img.closest(".flyer"); if (f) f.hidden = true; };
    if (img.complete && img.naturalWidth === 0) hide(); else img.addEventListener("error", hide, { once: true });
  }
  const saved = savedSet();
  for (const b of $$('[data-act="save"]', root)) {
    b.setAttribute("aria-pressed", saved.has(b.dataset.id) ? "true" : "false");
    b.textContent = saved.has(b.dataset.id) ? "Saved" : "Save";
  }
  const mine = goingSet();
  for (const b of $$('[data-act="going"]', root)) {
    const on = mine.has(b.dataset.id);
    b.setAttribute("aria-pressed", String(on)); b.textContent = on ? "You're going" : "I'm going";
    goingCounts().then((c) => paintGoingLine(root, b.dataset.id, c[b.dataset.id] || 0));
  }
  fillWeather(root);
  bindForms(root);
  for (const d of $$("details.addcal", root)) d.addEventListener("click", (e) => { if (e.target.closest(".addcal-menu a")) d.open = false; });
  root.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-act]");
    if (!b || !root.contains(b)) return;
    if (b.dataset.act === "save") {
      const on = toggleSaved(b.dataset.id);
      b.setAttribute("aria-pressed", on ? "true" : "false");
      b.textContent = on ? "Saved" : "Save";
      toast(on ? "Saved on this device" : "Removed from your saves");
    }
    if (b.dataset.act === "edit") {
      const [{ openEditor }, events] = await Promise.all([import("./editor.js"), getEvents()]);
      const ev = (events.events || events).find((x) => x.id === b.dataset.id);
      if (ev) openEditor(ev); else toast("Couldn't find that event. Reload and try again.");
    }
    if (b.dataset.act === "story") {
      b.disabled = true;
      try {
        const [{ shareStory }, events, meta, { typeLabel }] = await Promise.all([import("./story.js"), getEvents(), getMeta(), import("./render.js")]);
        const ev = (events.events || events).find((x) => x.id === b.dataset.id);
        if (!ev) throw new Error("gone");
        const how = await shareStory(ev, typeLabel(ev, meta), b.dataset.url);
        if (how === "downloaded") toast("Story card saved. Post it from your photos.");
      } catch { toast("Couldn't make the card. Try again."); }
      finally { b.disabled = false; }
    }
    if (b.dataset.act === "going") {
      const on = b.getAttribute("aria-pressed") !== "true";
      b.disabled = true;
      try {
        const n = await setGoing(b.dataset.id, on);
        b.setAttribute("aria-pressed", String(on));
        b.textContent = on ? "You're going" : "I'm going";
        paintGoingLine(root, b.dataset.id, n);
        if (on) toast("See you there");
      } catch { toast("That didn't go through. Try again."); }
      finally { b.disabled = false; }
      return;
    }
    // On a phone, Share makes the story card (flyer-style image plus the link); elsewhere it shares or copies the link.
    if (b.dataset.act === "share" && b.dataset.story === "1" && matchMedia("(pointer: coarse)").matches) {
      b.disabled = true;
      try {
        const [{ shareStory }, events, meta, { typeLabel }] = await Promise.all([import("./story.js"), getEvents(), getMeta(), import("./render.js")]);
        const ev = (events.events || events).find((x) => x.id === b.dataset.id);
        if (!ev) throw new Error("gone");
        const how = await shareStory(ev, typeLabel(ev, meta), b.dataset.url);
        if (how === "downloaded") toast("Story card saved. Post it from your photos.");
        return;
      } catch { /* fall through to a plain link share */ }
      finally { b.disabled = false; }
    }
    if (b.dataset.act === "share") {
      const url = b.dataset.url, title = b.dataset.title;
      if (navigator.share) {
        try { await navigator.share({ title, url }); return; } catch (err) { if (err && err.name === "AbortError") return; }
      }
      try { await navigator.clipboard.writeText(url); toast("Link copied"); }
      catch { window.prompt("Copy this link:", url); }
    }
  });
  for (const form of $$(".report-form", root)) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $(".form-msg", form);
      const btn = $('button[type="submit"]', form);
      const fd = new FormData(form);
      const body = { eventId: form.dataset.id, kind: fd.get("kind"), message: fd.get("message") || "", contact: fd.get("contact") || "" };
      btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Sending...";
      try {
        const r = await fetch("/api/report", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error || "That didn't go through.");
        msg.textContent = j.hidden ? "Done. The listing is hidden while we confirm with you." : "Thanks. We'll check it against the organizer's page.";
        form.reset();
      } catch (err) {
        msg.className = "form-msg err"; msg.textContent = err.message || "That didn't go through. Try again.";
      } finally { btn.disabled = false; }
    });
  }
}

// ---------- going (one tap, no account; one vote per browser) ----------
const VOTER_KEY = "motocal.voter", GOING_KEY = "motocal.going";
function voter() {
  try {
    let v = localStorage.getItem(VOTER_KEY);
    if (!v) { v = Array.from(crypto.getRandomValues(new Uint8Array(12)), (x) => x.toString(16).padStart(2, "0")).join(""); localStorage.setItem(VOTER_KEY, v); }
    return v;
  } catch { return ""; }
}
function goingSet() { try { return new Set(JSON.parse(localStorage.getItem(GOING_KEY) || "[]")); } catch { return new Set(); } }
let countsPromise;
export function goingCounts() {
  countsPromise ||= fetch("/api/going").then((r) => (r.ok ? r.json() : { counts: {} })).then((j) => j.counts || {}).catch(() => ({}));
  return countsPromise;
}
async function setGoing(id, on) {
  const r = await fetch("/api/going", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, on, voter: voter() }) });
  const j = await r.json();
  if (!j.ok) throw new Error(j.error || "no");
  const s = goingSet(); if (on) s.add(id); else s.delete(id);
  try { localStorage.setItem(GOING_KEY, JSON.stringify([...s])); } catch {}
  return j.count || 0;
}
function paintGoingLine(root, id, n) {
  const line = $(`[data-going-line="${CSS.escape(id)}"]`, root);
  if (!line) return;
  line.hidden = !n;
  line.textContent = n === 1 ? "1 rider going" : `${n} riders going`;
}

// ---------- weather (events in the next 7 days) ----------
async function fillWeather(root) {
  for (const p of $$("[data-wx]", root)) {
    try {
      const r = await fetch(`/api/weather?lat=${p.dataset.lat}&lng=${p.dataset.lng}&date=${p.dataset.date}`);
      const w = await r.json();
      if (!w.ok) continue;
      const rain = w.rain >= 50;
      p.innerHTML = `<b>Forecast:</b> ${esc(w.summary)}, high ${Math.round(w.hi)}°F, low ${Math.round(w.lo)}°F, ${w.rain}% chance of rain.${rain && p.dataset.ride === "1" ? ` <strong class="wx-warn">Rain likely: check with the organizer before you ride out.</strong>` : ""}`;
      p.classList.toggle("wet", rain);
      p.hidden = false;
    } catch {}
  }
}
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// ---------- flyer uploads and listing claims ----------
async function shrink(file) {
  const img = await createImageBitmap(file);
  const k = Math.min(1, 1600 / Math.max(img.width, img.height));
  const c = document.createElement("canvas"); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext("2d").drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL("image/jpeg", 0.85);
}
function bindForms(root) {
  for (const form of $$(".flyer-form", root)) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $(".form-msg", form), btn = $('button[type="submit"]', form), file = form.flyer.files[0];
      if (!file) { msg.textContent = "Pick a photo of the flyer first."; return; }
      btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Sending...";
      try {
        const image = await shrink(file);
        const r = await fetch("/api/flyer", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId: form.dataset.id, image, contact: form.contact.value }) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error);
        msg.textContent = "Got it, thanks. It goes up once we've checked it."; form.reset();
      } catch (err) { msg.className = "form-msg err"; msg.textContent = err.message || "That didn't go through. Try again."; }
      finally { btn.disabled = false; }
    });
  }
  for (const form of $$(".claim-form", root)) {
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $(".form-msg", form), btn = $('button[type="submit"]', form);
      const fd = Object.fromEntries(new FormData(form));
      btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Sending...";
      try {
        const r = await fetch("/api/claim", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ eventId: form.dataset.id, ...fd }) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error);
        msg.textContent = "Thanks. We'll check and get back to you by email."; form.reset();
      } catch (err) { msg.className = "form-msg err"; msg.textContent = err.message || "That didn't go through. Try again."; }
      finally { btn.disabled = false; }
    });
  }
}
function bindSignups() {
  for (const form of $$(".signup-form")) {
    if (form.dataset.bound) continue; form.dataset.bound = "1";
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      const msg = $(".form-msg", form), btn = $('button[type="submit"]', form);
      if (!form.email.value || !form.email.checkValidity()) { msg.className = "form-msg err"; msg.textContent = "That email doesn't look right."; return; }
      btn.disabled = true; msg.className = "form-msg"; msg.textContent = "Signing you up...";
      try {
        const r = await fetch("/api/subscribe", { method: "POST", headers: { "content-type": "application/json" },
          body: JSON.stringify({ email: form.email.value, region: form.region.value, company: form.company.value, from: form.dataset.where }) });
        const j = await r.json();
        if (!j.ok) throw new Error(j.error);
        msg.textContent = "You're on the list. Look for it Thursday evenings."; form.reset();
      } catch (err) { msg.className = "form-msg err"; msg.textContent = err.message || "That didn't go through. Try again."; }
      finally { btn.disabled = false; }
    });
  }
}

// ---------- page chrome ----------
// The tortoise in the corner: Matthias's way into the review queue. The passcode is checked by the
// Worker and kept only in this tab (sessionStorage), same as the admin page.
const ADMIN_KEY = "motocal.admin";
function initGate() {
  const btn = $(".tortoise"), dlg = $("dialog.gate");
  if (!btn || !dlg) return;
  const form = $("form", dlg), msg = $(".gate-msg", dlg), input = $("input", dlg);
  btn.addEventListener("click", () => {
    if (sessionStorage.getItem(ADMIN_KEY)) { location.href = "/admin"; return; }
    msg.textContent = ""; dlg.showModal(); input.focus();
  });
  $("[data-close]", dlg).addEventListener("click", () => dlg.close());
  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    msg.textContent = "Checking…";
    const r = await fetch("/api/admin/queue", { headers: { authorization: `Bearer ${input.value}` } }).catch(() => null);
    if (r && r.ok) { sessionStorage.setItem(ADMIN_KEY, input.value); location.href = "/admin"; return; }
    input.value = "";
    msg.textContent = !r ? "Couldn't reach the server. Try again." : r.status === 401 ? "Wrong passcode." :
      r.status === 503 ? "Admin is locked: set the ADMIN_PASSWORD secret on the motocal Worker in Cloudflare first." : `That didn't work (error ${r.status}).`;
  });
  // Signed in this tab: Edit buttons and the add button show, and a gold dot when submissions or reports are waiting.
  if (sessionStorage.getItem(ADMIN_KEY)) {
    document.documentElement.classList.add("is-admin");
    const add = $(".admin-add");
    if (add) add.addEventListener("click", async () => (await import("./editor.js")).openEditor(null));
    fetch("/api/status").then((r) => r.json()).then((s) => {
      const n = (s.waiting || 0) + (s.openReports || 0);
      if (n > 0) { $(".tortoise-dot").hidden = false; btn.title = `Admin: ${n} waiting`; }
    }).catch(() => {});
  }
}

// ---------- Peanut Gallery (the chat) ----------
// Shows once it's switched on in admin. Until then, only on browsers that opened a test link
// (motocal.co/?peanut; ?peanut=off forgets it) and for Matthias when he's signed in.
const PG_TEST = "motocal.pg.test";
function initGallery() {
  if (/^\/(poster|qr)(\.html)?\/?$/.test(location.pathname)) return; // print pages
  let test = false, admin = false;
  try {
    const p = new URLSearchParams(location.search);
    if (p.has("peanut")) {
      if (p.get("peanut") === "off") localStorage.removeItem(PG_TEST); else localStorage.setItem(PG_TEST, "1");
      p.delete("peanut");
      history.replaceState(history.state, "", location.pathname + (p.toString() ? `?${p}` : "") + location.hash);
    }
    test = localStorage.getItem(PG_TEST) === "1";
    admin = !!sessionStorage.getItem(ADMIN_KEY);
  } catch {}
  fetch("/api/chat/info").then((r) => (r.ok ? r.json() : null)).catch(() => null).then((info) => {
    if (!info || (!info.enabled && !test && !admin)) return;
    import("./gallery.js").then((m) => m.mount(info)).catch((err) => console.error("Peanut Gallery", err));
  });
}

export function initChrome() {
  initGate();
  bindSignups();
  initGallery();
  const toggle = $(".theme-toggle");
  if (toggle) {
    toggle.setAttribute("aria-label", theme() === "dark" ? "Switch to the light theme" : "Switch to the dark theme");
    toggle.addEventListener("click", () => setTheme(theme() === "dark" ? "light" : "dark"));
  }
  // The chopper rolls off before the game opens (unless motion is reduced or it's a new-tab click).
  for (const chopper of document.querySelectorAll(".chopper")) {
    chopper.addEventListener("click", (e) => {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
      if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      e.preventDefault();
      chopper.classList.add("ride-off");
      setTimeout(() => { location.href = chopper.href; }, 650);
    });
    addEventListener("pageshow", () => chopper.classList.remove("ride-off"));
  }
  getMeta().then((meta) => {
    const tip = $(".site-foot .tip");
    if (tip && meta.site.tipJarUrl) { tip.hidden = false; $("a", tip).href = meta.site.tipJarUrl; }
  }).catch(() => {});
}
