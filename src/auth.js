// Passwords and text codes for the board's accounts (src/board.js has the sign-in routes).
//
// Passwords are hashed with scrypt, which is slow on purpose: around a quarter second of CPU. A Worker on
// Cloudflare's free plan only gets 10 ms per request, so the hashing runs in a small Durable Object
// (Passwords, binding PASSWORDS), which gets 30 seconds. It stores nothing.
//
// Text codes go through Twilio Verify, which makes up the code, sends it and checks it. Off until
// TWILIO_API_KEY, TWILIO_API_SECRET and TWILIO_VERIFY_SID are set on the Worker.
import { DurableObject } from "cloudflare:workers";
import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

// N = 2^14, r = 8, p = 5: one of OWASP's scrypt settings, and it only needs 16 MB (a Worker gets 128).
const LOG_N = 14, R = 8, P = 5, KEY_BYTES = 32;
const derive = (password, salt, logN, r, p) => scryptSync(password, salt, KEY_BYTES, { N: 2 ** logN, r, p, maxmem: 64 * 1024 * 1024 });

export class Passwords extends DurableObject {
  // -> "scrypt$14$8$5$<salt>$<hash>": the settings travel with the hash, so they can be raised later.
  hash(password) {
    const salt = randomBytes(16);
    return ["scrypt", LOG_N, R, P, salt.toString("base64url"), derive(password, salt, LOG_N, R, P).toString("base64url")].join("$");
  }
  // With no stored hash (nobody by that name, or they never set a password) it does the same work and says no,
  // so the answer takes as long either way.
  check(password, stored) {
    const [kind, logN, r, p, salt, hash] = String(stored || "").split("$");
    if (kind !== "scrypt" || !hash) { derive(password, randomBytes(16), LOG_N, R, P); return false; }
    const want = Buffer.from(hash, "base64url");
    const got = derive(password, Buffer.from(salt, "base64url"), Number(logN), Number(r), Number(p));
    return got.length === want.length && timingSafeEqual(got, want);
  }
}
// A few objects rather than one, so one slow hash doesn't hold up everybody else's.
const desk = (env) => env.PASSWORDS.get(env.PASSWORDS.idFromName(`desk-${crypto.getRandomValues(new Uint8Array(1))[0] % 4}`));
const normal = (p) => p.normalize("NFKC");
export const hashPassword = async (env, password) => await desk(env).hash(normal(password));
export const checkPassword = async (env, password, stored) => await desk(env).check(normal(password), stored || null);

export const MIN_PASSWORD = 8, MAX_PASSWORD = 128;
const COMMON = /^(?:password|passw0rd|p@ssw0rd|qwerty(?:uiop)?|asdfghjkl?|zxcvbnm|letmein|welcome|iloveyou|trustno1|sunshine|princess|football|baseball|superman|batman|dragon|monkey|shadow|master|admin|abc|abcd|abcdefgh?|motorcycle|motorbike|harley|harleydavidson|chopper|choppers|shovelhead|panhead|knucklehead|yamaha|kawasaki|triumph|ducati|honda|suzuki|biker|california|motocal)?[\d!.@#$*_-]*$/i;
// What's wrong with a new password, in words for the person typing it, or null if it's fine.
export function passwordProblem(raw, { handle = "", email = "" } = {}) {
  if (typeof raw !== "string" || !raw) return "Pick a password.";
  const p = normal(raw), lc = p.toLowerCase();
  if ([...p].length < MIN_PASSWORD) return `Make your password at least ${MIN_PASSWORD} characters.`;
  if ([...p].length > MAX_PASSWORD) return `Keep your password under ${MAX_PASSWORD} characters.`;
  const stem = (s) => s.toLowerCase().replace(/[\d!.@#$*_-]+$/, ""); // "kickstart_kat79!" is still kickstart_kat
  if ([handle, email, email.split("@")[0]].map(stem).some((s) => s.length > 2 && s === stem(p))) return "Don't use your handle or email as your password.";
  if (new Set(lc).size < 4 || (COMMON.test(p) && [...p].length < 16)) return "That one's too easy to guess. Try a few random words, or let your browser pick one.";
  return null;
}

// ---------------------------------------------------------------- text codes (Twilio Verify)
export const smsOn = (env) => !!(env.TWILIO_API_KEY && env.TWILIO_API_SECRET && env.TWILIO_VERIFY_SID);
// +1 covers more than the US. These Caribbean and Pacific area codes cost a lot to text, which is what people
// who abuse text codes for money go after, and 900 and 976 are pay lines.
const NOT_HERE = /^(?:242|246|264|268|284|345|441|473|649|658|664|670|671|684|721|758|767|784|809|829|849|868|869|876|900|976)/;
export function usPhone(raw) {
  let d = String(raw ?? "").replace(/\D/g, "");
  if (d.length === 11 && d[0] === "1") d = d.slice(1);
  return /^[2-9]\d{2}[2-9]\d{6}$/.test(d) && !NOT_HERE.test(d) ? `+1${d}` : null;
}
async function verify(env, path, form) {
  const r = await fetch(`https://verify.twilio.com/v2/Services/${env.TWILIO_VERIFY_SID}/${path}`, {
    method: "POST",
    headers: { authorization: `Basic ${btoa(`${env.TWILIO_API_KEY}:${env.TWILIO_API_SECRET}`)}` },
    body: new URLSearchParams(form),
    signal: AbortSignal.timeout(10_000),
  });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
// Sends a code. False if Twilio wouldn't (a landline, a blocked number, an empty balance).
export async function sendCode(env, phone) {
  try {
    const r = await verify(env, "Verifications", { To: phone, Channel: "sms" });
    if (r.status >= 300) console.error("text code", r.status, r.body.code, r.body.message);
    return r.status < 300;
  } catch (err) { console.error("text code", err); return false; }
}
// Twilio forgets a code once it's used, is 10 minutes old or has been guessed at too often, and then says 404.
export async function codeOk(env, phone, code) {
  const r = await verify(env, "VerificationCheck", { To: phone, Code: code });
  if (r.status === 404 || r.status === 429) return false;
  if (r.status >= 300) { console.error("text code check", r.status, r.body.code, r.body.message); throw new Error("Twilio check failed"); }
  return r.body.status === "approved";
}
