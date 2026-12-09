// The Peanut Gallery: one chat room for the whole site, kept in a single Durable Object.
// Browsers connect over a WebSocket (/api/chat/ws); the Worker checks the origin, works out a
// "who" key (a salted hash of the visitor's IP, never sent to anyone) and hands the socket here.
// Hibernation keeps idle sockets free: the object sleeps between messages.
//
// Stored in the object's own SQLite: the last KEEP messages, flags, bans and the on/off switch.
// Off (the default) means test mode: the room works, but the site only shows it to browsers that
// opened a ?peanut link and to Matthias. He flips it on for everyone from the admin page.
import { DurableObject } from "cloudflare:workers";
import { linkAllowed } from "./links.js";

const KEEP = 300;            // messages kept; older ones are deleted for good
const BACKLOG = 80;          // messages sent to someone who just joined
const MAX_LEN = 280;
const FLAGS_TO_HIDE = 3;     // distinct people flagging a message takes it down until Matthias looks
const BAN_DAYS = 30;
const STAFF_NAME = "Moto Cal";
const NAME_OK = /^[\p{L}\p{N}][\p{L}\p{N} ._'-]{1,23}$/u;
const RESERVED = /^(moto\s*cal|motocal(69)?|admin(istrator)?|mod(erator)?s?|staff|official|system)$/i;
// Anything that looks like a link: a scheme, www., or a bare domain. Which ones pass is up to links.js
// (event sites, scout sources, known motorcycle brands); everything else is spam bait.
export const LINK = /(?:https?:\/\/|www\.)[^\s<>"]+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|co|us|uk|de|it|fr|es|nl|se|jp|ca|au|mx|gov|edu|info|biz|me|tv|cc|app|dev|xyz|ru|cn|shop|store|site|online|top|link|ly|gg|club|moto|bike|in|at|show|events?)\b(?:\/[^\s<>"]*)?/gi;
// Hate slurs only. Swearing is fine; this is a motorcycle site.
const SLURS = /\b(n+[i!]+g+(?:[e]+r+|[a]+h?|u+h)s?|f+[a]+g+(?:[o]+t+)?s?|k+[i]+k+e+s?|c+h+[i]+n+k+s?|s+p+[i]+c+k?s?|w+e+t+b+a+c+k+s?|b+e+a+n+e+r+s?|t+r+[a]+n+n+(?:y|ie)s?|g+[o]{2,}k+s?|r+a+g+h+e+a+d+s?|t+o+w+e+l+h+e+a+d+s?)\b/i;
const LEET = { "0": "o", "1": "i", "3": "e", "4": "a", "@": "a", "$": "s", "5": "s", "7": "t", "!": "i", "|": "i" };

const now = () => new Date().toISOString();
const squash = (s, max) => (typeof s === "string" ? s.replace(/[\u0000-\u001f\u007f​-‏‪-‮⁦-⁩]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const deLeet = (s) => s.toLowerCase().replace(/[0134@$57!|]/g, (c) => LEET[c]).replace(/[._*-]+(?=\w)/g, "");

// Matthias's banned words: one word or phrase per entry, matched as whole words in any capitalization,
// including stretched ("fuuuck") and l33t ("sh1t") spellings. A trailing * matches anything that starts
// with it ("crypto*"). Each letter run in the word becomes "at least that many", so "ass" won't hit "as".
export function cleanWords(list) {
  const out = [];
  for (const raw of Array.isArray(list) ? list : String(list || "").split(/\r?\n|,/)) {
    const w = String(raw).toLowerCase().replace(/\s+/g, " ").trim().slice(0, 60);
    if (w && /[\p{L}\p{N}]/u.test(w) && !out.includes(w)) out.push(w);
    if (out.length >= 500) break;
  }
  return out;
}
export function compileWords(words) {
  const parts = [];
  for (const w of words) {
    const star = w.endsWith("*");
    const core = w.replace(/\*+$/, "").trim();
    if (!core) continue;
    let pat = "";
    for (const run of core.match(/(.)\1*/gsu) || []) {
      const ch = run[0];
      if (ch === " ") { pat += "[^\\p{L}\\p{N}]+"; continue; }
      const esc = ch.replace(/[.*+?^${}()|[\]\\/-]/g, "\\$&");
      pat += run.length === 1 ? `${esc}+` : `${esc}{${run.length},}`;
    }
    parts.push(star ? `${pat}[\\p{L}\\p{N}]*` : pat);
  }
  return parts.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join("|")})(?![\\p{L}\\p{N}])`, "iu") : null;
}
// filter = { slurs: built-in hate-slur filter on?, words: compiled banned-word pattern or null }
export const blocked = (text, filter = { slurs: true, words: null }) => {
  const plain = deLeet(text);
  if (filter.slurs !== false && SLURS.test(plain)) return true;
  return !!(filter.words && (filter.words.test(plain) || filter.words.test(text.toLowerCase())));
};

export function checkName(raw, filter) {
  const name = squash(raw, 24);
  if (!NAME_OK.test(name)) return { error: "Pick a name: 2 to 24 letters or numbers." };
  if (RESERVED.test(name)) return { error: "That name's taken. Pick another." };
  if (blocked(name, filter)) return { error: "Pick another name." };
  return { name };
}

export function checkBody(raw, filter) {
  const body = squash(raw, MAX_LEN + 1);
  if (!body) return { error: "Say something first." };
  if (body.length > MAX_LEN) return { error: `Keep it under ${MAX_LEN} characters.` };
  if (blocked(body, filter)) return { error: "Not that word. Not in here." };
  for (const l of body.match(LINK) || []) {
    if (!linkAllowed(l.replace(/[).,!?:;'"]+$/, ""))) return { error: "Links go to event sites, Instagram and known motorcycle sites only." };
  }
  if (/(.)\1{14,}/.test(body)) return { error: "Easy on the keyboard." };
  return { body };
}

export class PeanutGallery extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        name TEXT NOT NULL,
        body TEXT NOT NULL,
        who TEXT NOT NULL,
        staff INTEGER NOT NULL DEFAULT 0,
        hidden INTEGER NOT NULL DEFAULT 0     -- 0 shown | 1 flagged down | 2 removed by Matthias
      );
      CREATE TABLE IF NOT EXISTS flags (msg_id INTEGER NOT NULL, who TEXT NOT NULL, PRIMARY KEY (msg_id, who));
      CREATE TABLE IF NOT EXISTS bans (who TEXT PRIMARY KEY, until TEXT NOT NULL, name TEXT, at TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS settings (k TEXT PRIMARY KEY, v TEXT);
      CREATE INDEX IF NOT EXISTS idx_messages_who ON messages(who, id);
    `);
    this.sends = new Map(); // who -> recent send times across all their chats (memory only: resets when the room sleeps, fine)
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('{"t":"ping"}', '{"t":"pong"}'));
  }

  // ------------------------------------------------------------ helpers
  setting(k) { const r = this.sql.exec("SELECT v FROM settings WHERE k = ?", k).toArray()[0]; return r ? r.v : null; }
  put(k, v) { this.sql.exec("INSERT INTO settings (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v", k, v); }
  enabled() { return this.setting("enabled") === "1"; }
  words() { try { return JSON.parse(this.setting("words") || "[]"); } catch { return []; } }
  filter() {
    if (!this._filter) this._filter = { slurs: this.setting("slurs") !== "0", words: compileWords(this.words()) };
    return this._filter;
  }
  ban(who) {
    const r = this.sql.exec("SELECT until FROM bans WHERE who = ?", who).toArray()[0];
    if (!r) return null;
    if (r.until < now()) { this.sql.exec("DELETE FROM bans WHERE who = ?", who); return null; }
    return r.until;
  }
  sockets(except) { return this.ctx.getWebSockets().filter((ws) => ws !== except && ws.readyState === 1); }
  online(except) { return this.sockets(except).length; } // open chats; the site only connects while the panel's open
  last() {
    const r = this.sql.exec("SELECT id, at, name, body, staff FROM messages WHERE hidden = 0 ORDER BY id DESC LIMIT 1").toArray()[0];
    return r ? pub(r) : null;
  }
  backlog() {
    return this.sql.exec("SELECT id, at, name, body, staff FROM messages WHERE hidden = 0 ORDER BY id DESC LIMIT ?", BACKLOG)
      .toArray().reverse().map(pub);
  }
  send(ws, data) { try { ws.send(JSON.stringify(data)); } catch {} }
  broadcast(data, except) {
    const s = JSON.stringify(data);
    for (const ws of this.sockets(except)) { try { ws.send(s); } catch {} }
  }
  broadcastOnline(gone) { this.broadcast({ t: "online", n: this.online(gone) }, gone); } // after a socket closes
  insert(name, body, who, staff) {
    const at = now();
    const { id } = this.sql.exec("INSERT INTO messages (at, name, body, who, staff) VALUES (?, ?, ?, ?, ?) RETURNING id", at, name, body, who, staff ? 1 : 0).one();
    const cut = this.sql.exec("SELECT id FROM messages ORDER BY id DESC LIMIT 1 OFFSET ?", KEEP).toArray()[0];
    if (cut) {
      this.sql.exec("DELETE FROM messages WHERE id <= ?", cut.id);
      this.sql.exec("DELETE FROM flags WHERE msg_id <= ?", cut.id);
    }
    return { id, at, name, body, staff: staff ? 1 : 0 };
  }

  // ------------------------------------------------------------ HTTP (from the Worker only)
  async fetch(request) {
    const url = new URL(request.url);
    const who = request.headers.get("x-who") || "anon";

    if (url.pathname === "/ws") {
      if ((request.headers.get("upgrade") || "").toLowerCase() !== "websocket") return new Response("Expected a websocket.", { status: 426 });
      const [client, server] = Object.values(new WebSocketPair());
      this.ctx.acceptWebSocket(server, [who]);
      server.serializeAttachment({ who });
      this.send(server, { t: "hello", enabled: this.enabled(), online: this.online(), banned: !!this.ban(who), max: MAX_LEN, messages: this.backlog() });
      this.broadcast({ t: "online", n: this.online() }, server); // everyone else hears the new count
      return new Response(null, { status: 101, webSocket: client });
    }
    if (url.pathname === "/info") return Response.json({ enabled: this.enabled(), online: this.online(), last: this.last() });
    // The Board (src/board.js) uses the same banned-word list and slur switch Matthias sets here.
    if (url.pathname === "/filter") return Response.json({ words: this.words(), slurs: this.filter().slurs });
    if (url.pathname === "/admin/list") return Response.json(this.adminList());
    if (url.pathname === "/admin/do" && request.method === "POST") {
      const b = await request.json().catch(() => ({}));
      try { return Response.json({ ok: true, ...this.adminDo(b) }); }
      catch (err) { return Response.json({ ok: false, error: err.message }, { status: 400 }); }
    }
    return new Response("Not found.", { status: 404 });
  }

  // ------------------------------------------------------------ sockets
  async webSocketMessage(ws, raw) {
    if (typeof raw !== "string" || raw.length > 2000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    const who = (ws.deserializeAttachment() || {}).who || "anon";
    if (m.t === "say") return this.say(ws, who, m);
    if (m.t === "flag") return this.flag(ws, who, m);
  }

  say(ws, who, m) {
    const nonce = typeof m.nonce === "string" ? m.nonce.slice(0, 20) : null;
    const no = (error) => this.send(ws, { t: "err", error, nonce });
    if (this.ban(who)) return no("You're out of the chat for now.");
    const n = checkName(m.name, this.filter());
    if (n.error) return no(n.error);
    const b = checkBody(m.body, this.filter());
    if (b.error) return no(b.error);
    // Rate limits, per open chat (so a whole bike night on one Wi-Fi isn't throttled as one person):
    // one message a second and a half, eight in thirty seconds, no instant repeats.
    // Plus a looser cap per network, so one person can't get around it with ten tabs.
    const t = Date.now();
    const a = ws.deserializeAttachment() || { who };
    const mine = (a.sent || []).filter((x) => t - x.t < 30_000);
    if (mine.length && t - mine[mine.length - 1].t < 1500) return no("Slow down a little.");
    if (mine.length >= 8) return no("Slow down. Give it thirty seconds.");
    const lower = h32(b.body.toLowerCase()); // a short hash: socket attachments are capped at 2 KB
    if (mine.some((x) => x.b === lower)) return no("You just said that.");
    const net = (this.sends.get(who) || []).filter((x) => t - x < 30_000);
    if (net.length >= 30) return no("It's busy on your network. Give it thirty seconds.");
    mine.push({ t, b: lower });
    ws.serializeAttachment({ ...a, sent: mine });
    net.push(t);
    this.sends.set(who, net);
    if (this.sends.size > 500) for (const [k, v] of this.sends) if (!v.length || t - v[v.length - 1] > 30_000) this.sends.delete(k);

    const msg = this.insert(n.name, b.body, who, false);
    this.send(ws, { t: "ok", nonce, id: msg.id });
    this.broadcast({ t: "msg", m: pub(msg) });
  }

  flag(ws, who, m) {
    const id = Number(m.id);
    if (!Number.isInteger(id)) return;
    const row = this.sql.exec("SELECT who, staff, hidden FROM messages WHERE id = ?", id).toArray()[0];
    if (!row || row.staff || row.hidden || row.who === who) return this.send(ws, { t: "flagged", id });
    this.sql.exec("INSERT OR IGNORE INTO flags (msg_id, who) VALUES (?, ?)", id, who);
    const { n } = this.sql.exec("SELECT COUNT(*) AS n FROM flags WHERE msg_id = ?", id).one();
    this.send(ws, { t: "flagged", id });
    if (n >= FLAGS_TO_HIDE) {
      this.sql.exec("UPDATE messages SET hidden = 1 WHERE id = ?", id);
      this.broadcast({ t: "gone", id });
    }
  }

  async webSocketClose(ws) {
    try { ws.close(); } catch {}
    this.broadcastOnline(ws);
  }
  async webSocketError(ws) { this.broadcastOnline(ws); }

  // ------------------------------------------------------------ admin (the Worker has already checked the password)
  adminList() {
    const messages = this.sql.exec(`SELECT m.id, m.at, m.name, m.body, m.staff, m.hidden, substr(m.who, 1, 6) AS key,
        (SELECT COUNT(*) FROM flags f WHERE f.msg_id = m.id) AS flags
      FROM messages m ORDER BY m.id DESC LIMIT 200`).toArray();
    const bans = this.sql.exec("SELECT substr(who, 1, 6) AS key, until, name, at FROM bans WHERE until > ? ORDER BY at DESC", now()).toArray();
    return { ok: true, enabled: this.enabled(), online: this.online(), messages, bans, words: this.words(), slurs: this.filter().slurs };
  }

  adminDo(b) {
    const id = Number(b.id);
    const msgRow = () => {
      const r = Number.isInteger(id) ? this.sql.exec("SELECT * FROM messages WHERE id = ?", id).toArray()[0] : null;
      if (!r) throw new Error("That message is gone.");
      return r;
    };
    switch (b.action) {
      case "enable":
      case "disable": {
        const on = b.action === "enable";
        this.put("enabled", on ? "1" : "0");
        this.broadcast({ t: "mode", enabled: on });
        return { enabled: on };
      }
      case "words": {
        // Save the banned-word list and the slur switch, then take down anything already up that breaks the new rules.
        const words = cleanWords(b.words);
        const compiled = compileWords(words);
        this.put("words", JSON.stringify(words));
        this.put("slurs", b.slurs === false ? "0" : "1");
        this._filter = { slurs: b.slurs !== false, words: compiled };
        const live = this.sql.exec("SELECT id, name, body FROM messages WHERE hidden = 0 AND staff = 0").toArray();
        let removed = 0;
        for (const r of live) {
          if (blocked(r.body, this._filter) || blocked(r.name, this._filter)) {
            this.sql.exec("UPDATE messages SET hidden = 2 WHERE id = ?", r.id);
            this.broadcast({ t: "gone", id: r.id });
            removed++;
          }
        }
        return { words, slurs: this._filter.slurs, removed };
      }
      case "delete": {
        msgRow();
        this.sql.exec("UPDATE messages SET hidden = 2 WHERE id = ?", id);
        this.broadcast({ t: "gone", id });
        return {};
      }
      case "restore": {
        const r = msgRow();
        this.sql.exec("UPDATE messages SET hidden = 0 WHERE id = ?", id);
        this.sql.exec("DELETE FROM flags WHERE msg_id = ?", id);
        this.broadcast({ t: "msg", m: pub(r) });
        return {};
      }
      case "ban": {
        // Bans the person behind a message for 30 days and takes down everything they said in the last day.
        const r = msgRow();
        if (r.staff) throw new Error("That's you.");
        const until = new Date(Date.now() + BAN_DAYS * 86400e3).toISOString();
        this.sql.exec("INSERT INTO bans (who, until, name, at) VALUES (?, ?, ?, ?) ON CONFLICT(who) DO UPDATE SET until = excluded.until, name = excluded.name, at = excluded.at", r.who, until, r.name, now());
        const since = new Date(Date.now() - 86400e3).toISOString();
        const gone = this.sql.exec("UPDATE messages SET hidden = 2 WHERE who = ? AND at > ? AND hidden = 0 RETURNING id", r.who, since).toArray();
        for (const g of gone) this.broadcast({ t: "gone", id: g.id });
        for (const ws of this.sockets()) if ((ws.deserializeAttachment() || {}).who === r.who) this.send(ws, { t: "banned" });
        return { removed: gone.length };
      }
      case "unban": {
        const key = String(b.key || "");
        if (!/^[0-9a-f]{6}$/.test(key)) throw new Error("Which ban?");
        this.sql.exec("DELETE FROM bans WHERE substr(who, 1, 6) = ?", key);
        return {};
      }
      case "post": {
        const c = checkBody(b.body, { slurs: false, words: null }); // Moto Cal isn't filtered
        if (c.error && !/^Links go to/.test(c.error)) throw new Error(c.error); // Moto Cal can link anywhere
        const body = squash(b.body, MAX_LEN);
        if (!body) throw new Error("Say something first.");
        const msg = this.insert(STAFF_NAME, body, "staff", true);
        this.broadcast({ t: "msg", m: pub(msg) });
        return { id: msg.id };
      }
      default:
        throw new Error("Unknown action.");
    }
  }
}

function h32(str) { let h = 0x811c9dc5; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36); }

// What the public sees of a message: never the "who" key.
function pub(r) { return { id: r.id, at: r.at, name: r.name, body: r.body, staff: r.staff ? 1 : 0 }; }
