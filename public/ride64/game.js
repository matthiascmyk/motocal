
"use strict";
// ---------- helpers ----------
const TAU = Math.PI * 2;
const PHONE = (typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches) || "ontouchstart" in window;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v, lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a, b) => a + Math.random() * (b - a), pick = a => a[Math.floor(Math.random() * a.length)];
const money = c => (c < 0 ? "-$" : "$") + (Math.abs(Math.round(c)) / 100).toFixed(2);
const $ = id => document.getElementById(id);
function store(k, v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(k)); if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, JSON.stringify(v)); } catch (e) { return null; } }
function hash2(x, y) { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi, u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(hash2(xi, yi), hash2(xi + 1, yi), u), lerp(hash2(xi, yi + 1), hash2(xi + 1, yi + 1), u), v);
}
const fbm = (x, y) => vnoise(x, y) * 0.6 + vnoise(x * 2.1 + 7, y * 2.1 + 3) * 0.3 + vnoise(x * 4.3 + 1, y * 4.3 + 9) * 0.1;

// ---------- low-poly geometry kit ----------
const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
function M(x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = sx, sz = sx) {
  return new THREE.Matrix4().compose(V3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), V3(sx, sy, sz));
}
function paintGeo(g, color, jit) {
  const c = new THREE.Color(color), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i += 3) {
    const k = jit ? 1 + (Math.random() - 0.5) * jit : 1;
    for (let j = i; j < i + 3 && j < n; j++) { a[j * 3] = c.r * k; a[j * 3 + 1] = c.g * k; a[j * 3 + 2] = c.b * k; }
  }
  g.setAttribute("color", new THREE.BufferAttribute(a, 3));
}
function mergeGeos(list) {
  let n = 0; for (const g of list) n += g.attributes.position.count;
  const P = new Float32Array(n * 3), C = new Float32Array(n * 3); let o = 0;
  for (const g of list) { P.set(g.attributes.position.array, o); C.set(g.attributes.color.array, o); o += g.attributes.position.count * 3; }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.BufferAttribute(P, 3)); g.setAttribute("color", new THREE.BufferAttribute(C, 3));
  g.computeVertexNormals(); g.computeBoundingSphere(); return g;
}
class Kit {
  constructor(jit = 0.08) { this.lit = []; this.glow = []; this.chrome = []; this.jit = jit; }
  add(geo, color, m, glow) { const g = geo.index ? geo.toNonIndexed() : geo.clone(); for (const k of Object.keys(g.attributes)) if (k !== "position") g.deleteAttribute(k); if (m) g.applyMatrix4(m); paintGeo(g, color, glow ? 0 : this.jit); (glow ? this.glow : color === CHROME ? this.chrome : this.lit).push(g); return this; }
  box(w, h, d, color, m, glow) { return this.add(new THREE.BoxGeometry(w, h, d), color, m, glow); }
  ball(r, color, m, ws = 7, hs = 5, glow) { return this.add(new THREE.SphereGeometry(r, ws, hs), color, m, glow); }
  cyl(rt, rb, h, color, m, seg = 7, glow) { return this.add(new THREE.CylinderGeometry(rt, rb, h, seg), color, m, glow); }
  tube(a, b, r, color, seg = 5, glow, r2) {
    const A = V3(...a), B = V3(...b), d = B.clone().sub(A), L = d.length() || 0.001, mid = A.clone().add(B).multiplyScalar(0.5);
    const q = new THREE.Quaternion().setFromUnitVectors(V3(0, 1, 0), d.multiplyScalar(1 / L));
    return this.add(new THREE.CylinderGeometry(r2 == null ? r : r2, r, L, seg, 1), color, new THREE.Matrix4().compose(mid, q, V3(1, 1, 1)), glow);
  }
  path(pts, r, color, seg = 5) { for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, color, seg); return this; }
  geo() { return mergeGeos(this.lit.concat(this.chrome)); }
  build() {
    const g = new THREE.Group();
    if (this.lit.length) { const m = new THREE.Mesh(mergeGeos(this.lit), MAT.lit); m.castShadow = true; g.add(m); }
    if (this.glow.length) { const m = new THREE.Mesh(mergeGeos(this.glow), MAT.glow); g.add(m); }
    if (this.chrome.length) { const m = new THREE.Mesh(mergeGeos(this.chrome), MAT.chrome || MAT.lit); m.castShadow = true; g.add(m); }
    return g;
  }
}
function canvasTex(w, h, draw, nearest) {
  const c = document.createElement("canvas"); c.width = w; c.height = h; draw(c.getContext("2d"), w, h);
  const t = new THREE.CanvasTexture(c); if (nearest) { t.magFilter = THREE.NearestFilter; } return t;
}
const BLOB = () => canvasTex(64, 64, (x, w) => { const g = x.createRadialGradient(32, 32, 2, 32, 32, 31); g.addColorStop(0, "rgba(0,0,0,.6)"); g.addColorStop(1, "rgba(0,0,0,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });
const GLOWT = () => canvasTex(64, 64, (x) => { const g = x.createRadialGradient(32, 32, 1, 32, 32, 31); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(255,255,255,.5)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 64, 64); });

// ---------- sound: V-twin engine, synth sequencer, effects. No steady noise layers. ----------
let AC = null, AU = null, pendingSong = null;
const SET = Object.assign({ music: true, sfx: true }, store("oc64_settings") || {});
const mf = n => 440 * Math.pow(2, (n - 69) / 12);
function audioInit() {
  if (AC) { if (AC.state === "suspended") AC.resume(); return; }
  try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { AC = null; return; }
  const master = AC.createGain(); master.gain.value = 0.85;
  const comp = AC.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp); comp.connect(AC.destination);
  const music = AC.createGain(), sfx = AC.createGain(), eng = AC.createGain();
  music.gain.value = SET.music ? 0.28 : 0; sfx.gain.value = SET.sfx ? 0.55 : 0; eng.gain.value = 0;
  music.connect(master); sfx.connect(master); eng.connect(master);
  // small room reverb for music and some effects (decaying impulse: no tail once the notes stop)
  const rev = AC.createConvolver(), len = AC.sampleRate * 1.4, ib = AC.createBuffer(2, len, AC.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ib.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2) * 0.5; }
  rev.buffer = ib; const wet = AC.createGain(); wet.gain.value = 0.22; rev.connect(wet); wet.connect(master);
  // engine: two detuned oscillators, low-passed, amplitude-modulated for the lope
  const o1 = AC.createOscillator(), o2 = AC.createOscillator(), lp = AC.createBiquadFilter(), amp = AC.createGain(), lfo = AC.createOscillator(), lg = AC.createGain();
  o1.type = "sawtooth"; o2.type = "square"; lp.type = "lowpass"; lp.frequency.value = 500; lp.Q.value = 3;
  amp.gain.value = 0.55; lfo.type = "sine"; lg.gain.value = 0.45; lfo.connect(lg); lg.connect(amp.gain);
  const g2 = AC.createGain(); g2.gain.value = 0.5; o1.connect(lp); o2.connect(g2); g2.connect(lp); lp.connect(amp); amp.connect(eng);
  o1.start(); o2.start(); lfo.start();
  AU = { master, music, sfx, eng, rev, o1, o2, lp, lfo, seq: null, song: null, step: 0, next: 0, timer: null, siren: null };
  AU.timer = setInterval(schedule, 40);
  try { voxPrep(); } catch (e) {}
  if (pendingSong) playSong(pendingSong, true);
}
function setVol() { if (!AU) return; const t = AC.currentTime; AU.music.gain.setTargetAtTime(SET.music ? (AU.duck ? 0.1 : 0.28) : 0, t, 0.1); AU.sfx.gain.setTargetAtTime(SET.sfx ? 0.55 : 0, t, 0.05); store("oc64_settings", SET); }
function engineSet(on, sp) {
  if (!AU) return; const t = AC.currentTime;
  const gears = [0, 8, 15, 23, 32, 42, 55, 80]; let g = 1; while (g < gears.length - 1 && sp > gears[g]) g++;
  const fr = clamp((sp - gears[g - 1]) / (gears[g] - gears[g - 1]), 0, 1), f = 24 + fr * 34 + g * 1.5;
  AU.o1.frequency.setTargetAtTime(f, t, 0.06); AU.o2.frequency.setTargetAtTime(f * 0.501, t, 0.06); AU.lfo.frequency.setTargetAtTime(f * 0.5, t, 0.06);
  AU.lp.frequency.setTargetAtTime(380 + fr * 900 + sp * 6, t, 0.08);
  AU.eng.gain.setTargetAtTime(on && SET.sfx ? 0.13 : 0, t, 0.15);
}
function tone(type, f, t, dur, vol, o = {}) {
  if (!AU) return; const os = AC.createOscillator(), g = AC.createGain(); os.type = type; os.frequency.setValueAtTime(f, t);
  if (o.slide) os.frequency.exponentialRampToValueAtTime(Math.max(20, o.slide), t + dur);
  if (o.det) os.detune.value = o.det;
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + (o.att || 0.005)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out = g;
  if (o.lp) { const f2 = AC.createBiquadFilter(); f2.type = "lowpass"; f2.frequency.value = o.lp; g.connect(f2); out = f2; }
  out.connect(o.bus || AU.sfx); if (o.wet) out.connect(AU.rev);
  os.connect(g); os.start(t); os.stop(t + dur + 0.05);
}
function hissN(t, dur, vol, freq) { // a tortoise hiss: bright noise, quick in, slow out
  if (!AU) return; const n = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) { const u = i / n; d[i] = (Math.random() * 2 - 1) * Math.min(1, u * 12) * Math.pow(1 - u, 1.5); }
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = b; f.type = "bandpass"; f.frequency.value = freq; f.Q.value = 0.9; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(AU.sfx); s.start(t);
}
function burst(t, dur, vol, freq) { // short filtered noise, only for crashes and bumps
  if (!AU) return; const n = Math.floor(AC.sampleRate * dur), b = AC.createBuffer(1, n, AC.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = b; f.type = "lowpass"; f.frequency.value = freq; g.gain.value = vol;
  s.connect(f); f.connect(g); g.connect(AU.sfx); s.start(t);
}
const SFX = {
  coin: (t, p) => { const b = pick([81, 83, 84, 86]) + p; tone("triangle", mf(b), t, 0.07, 0.1); tone("triangle", mf(b + pick([4, 5, 7])), t + 0.06, 0.16, 0.09, { wet: true }); },
  close: (t, p) => { const b = 74 + p; tone("triangle", mf(b), t, 0.08, 0.13); tone("triangle", mf(b + pick([5, 7, 12])), t + 0.06, 0.16, 0.12, { wet: true }); },
  dodge: (t, p) => tone("sine", mf(72 + p), t, 0.06, 0.05),
  hiss: (t, p) => { hissN(t, 0.55, 0.22, 4200 + p * 900); tone("sawtooth", 180 + p * 30, t, 0.3, 0.02, { slide: 120, lp: 900 }); },
  thunder: t => { burst(t, 1.6, 0.5, 220); burst(t + 0.05, 0.4, 0.3, 900); },
  choir: t => { for (const [f, d] of [[57, 0], [61, 0.02], [64, 0.04], [69, 0.06], [73, 0.5], [76, 0.52]]) tone("triangle", mf(f), t + d, 2.4, 0.06, { wet: true, att: 0.3 }); },
  hawk: t => { tone("sine", 2600, t, 0.9, 0.05, { slide: 1500, wet: true }); tone("sine", 2900, t + 0.05, 0.7, 0.02, { slide: 1700, wet: true }); },
  coyote: t => { tone("sine", 520, t, 0.5, 0.05, { slide: 900, wet: true, att: 0.1 }); tone("sine", 900, t + 0.5, 1.1, 0.05, { slide: 640, wet: true }); tone("sine", 700, t + 1.7, 0.6, 0.035, { slide: 980, wet: true }); },
  crickets: t => { for (let i = 0; i < 14; i++) tone("sine", 4400 + (i % 2) * 120, t + i * 0.11 + (i % 3) * 0.02, 0.04, 0.018); },
  gull: t => { for (let i = 0; i < 3; i++) tone("triangle", 1500, t + i * 0.22, 0.18, 0.03, { slide: 1100, wet: true }); },
  squeal: t => { tone("sawtooth", 1500, t, 0.5, 0.035, { slide: 1250, lp: 2600 }); tone("triangle", 1720, t, 0.45, 0.04, { slide: 1500 }); },
  wobble: t => { for (let i = 0; i < 4; i++) tone("sine", 90, t + i * 0.09, 0.08, 0.25, { slide: 60 }); },
  hit: t => { tone("square", 220, t, 0.25, 0.25, { slide: 60, lp: 1200 }); burst(t, 0.18, 0.5, 1500); },
  crash: t => { tone("sawtooth", 160, t, 0.9, 0.3, { slide: 30, lp: 900 }); burst(t, 0.6, 0.7, 1800); burst(t + 0.25, 0.4, 0.4, 900); },
  loc: t => { for (let i = 0; i < 5; i++) tone("square", 1800 + i * 90, t + i * 0.045, 0.03, 0.08); tone("triangle", mf(84), t + 0.25, 0.25, 0.18, { wet: true }); },
  sel: t => tone("square", 660, t, 0.05, 0.07),
  ok: t => [72, 76, 79].forEach((n, i) => tone("square", mf(n), t + i * 0.06, 0.12, 0.09)),
  deny: t => tone("square", 140, t, 0.2, 0.12, { lp: 800 }),
  beer: t => { tone("sine", 900, t, 0.25, 0.2, { slide: 300 }); tone("triangle", mf(72), t + 0.2, 0.3, 0.15, { wet: true }); },
  fire: t => { tone("sawtooth", 500, t, 0.5, 0.12, { slide: 70, lp: 1400 }); },
  bang: t => { burst(t, 0.08, 1.1, 7000); burst(t, 0.7, 0.55, 800); tone("sine", 95, t, 0.4, 0.6, { slide: 32 }); },
  boom: t => { tone("sine", 110, t, 0.6, 0.5, { slide: 30 }); burst(t, 0.5, 0.6, 1200); },
  bump: t => { tone("sine", 90, t, 0.25, 0.5, { slide: 40 }); burst(t, 0.12, 0.3, 700); },
  horn: t => { tone("square", 311, t, 0.45, 0.07, { lp: 1400 }); tone("square", 392, t, 0.45, 0.07, { lp: 1400 }); },
  bray: t => { for (let i = 0; i < 3; i++) { tone("sawtooth", 520, t + i * 0.32, 0.16, 0.1, { slide: 380, lp: 1600 }); tone("sawtooth", 260, t + i * 0.32 + 0.16, 0.16, 0.1, { slide: 200, lp: 1200 }); } },
  bark: t => { tone("square", 420, t, 0.08, 0.12, { slide: 250, lp: 1500 }); tone("square", 420, t + 0.16, 0.08, 0.12, { slide: 250, lp: 1500 }); },
  save: t => [60, 67, 72, 79].forEach((n, i) => tone("triangle", mf(n), t + i * 0.08, 0.3, 0.13, { wet: true })),
  wrench: t => { tone("square", 2400, t, 0.03, 0.08); tone("square", 2100, t + 0.12, 0.03, 0.08); tone("square", 2600, t + 0.24, 0.03, 0.08); },
};
const SFX_GAP = { hiss: 0.35, thunder: 2, dodge: 0.7, close: 0.25, coin: 0.1, horn: 3, bark: 2, bray: 3, bump: 0.3, squeal: 0.9, fire: 0.6 }, sfxLast = {};
function sfx(n, p = 0) {
  if (!AU) return; const now = AC.currentTime;
  if (SFX_GAP[n] && now - (sfxLast[n] || -9) < SFX_GAP[n]) return; sfxLast[n] = now;
  try { SFX[n](now + 0.01, p); } catch (e) {}
}
function siren(on) {
  if (!AU) return;
  if (on && !AU.siren) { const o = AC.createOscillator(), g = AC.createGain(), l = AC.createOscillator(), lg = AC.createGain(); o.type = "triangle"; o.frequency.value = 800; l.frequency.value = 1.6; lg.gain.value = 260; l.connect(lg); lg.connect(o.frequency); g.gain.value = 0.05; o.connect(g); g.connect(AU.sfx); o.start(); l.start(); AU.siren = { o, l, g }; }
  if (!on && AU.siren) { try { AU.siren.o.stop(); AU.siren.l.stop(); } catch (e) {} AU.siren = null; }
}
function sirenVol(v) { if (AU && AU.siren) AU.siren.g.gain.setTargetAtTime(v, AC.currentTime, 0.1); }


// ---------- talking tortoises: a real human voice (Piper TTS, Ryan voice) pitched up and quavered, played back with real Doppler ----------
const VOX_LINES = [
  { id: "chop", say: "NICE CHOP BUDDYYYYY", dur: 1.7 },
  { id: "sick", say: "SIIIIICK", dur: 1.1 },
  { id: "smoke", say: "YOU GOT A SMOKE?", dur: 1.1 },
  { id: "hate", say: "MAN, FUCK YOU, I HATE MOTORCYCLES", dur: 2.8 },
];
const VOX = {};
const VOX_MP3 = {chop:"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",sick:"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eGmcJzLRLE//c+v/0+6Czr6J8ABBcCOg+UE4ON2CBwPv8TjXzv/zUsTnHZm+UAzTxrQXkCgIftU3PxguEqrmlqoKZgVBmlShU6kcdN6GWQl3o49Stb49QYUrSCYjNNu12OM/ijPmkPNSrGZ+wwDaL5LTXczmBVmF8pSmQ51ZAgTDfmAlmppqQcuGENi4K1nj45ezQbzceGylkwlThQprXKOLQ3SnhvTr//NQxOYdYeJgpMvGnIUTvXSXU8ysW1fql8P9JLKsY59O9QX9DYqe5N1A+SZ/z6ZKRH1W2dhVMlXPWbklM+QBuFWYxjhzFDgzIjTuZWKTjTOJz2vP0J33SgqgCBIFAP5ZXYjAMcyoCpsrxcW5FR6Kq0dlwaZmAx0uS7NVY1jBmaLCqv/zUsTlLpq+XArDzY2xFM5JJUSrCKTQZY4jQkDR0JStCVXw+BwabZB0++LMYgVIWAYXTt5ChnZ/MrGnXPX3oOBIcMmRFEjBF8/zvOeXs+qgjvSscdiM7cjvDMM1j+0QIdIgZjya0tUAIQwe4oUJwVks9SIhE8mRNiF6xEKiI0FQRHSH//NSxKAgyvp2FnpG3cLxZFK/4y2McvaRIlkbPVnGWqhUM4qioiJpXiRxoTUyRR7TuMak4KM1mqrP4aqoYUGgaeQESj1vPB07EQl7AaAoahV0OnWcRB0ZhpWABrkp/8barhVAUAjY1UvygIqj1b/+q+u2pQwoCJXY1UmMucZj+fqWFIP/81DEkhnRumVMSYeATA0WPSynkeqn//t//VbV+R8j9v1c7LIVDKNZJCRFQ8cRsPzVa0j/WWykasFDAg6ORkZLP2UMDBhHIyNWl/2KCBKR+7Mi/2/RPYwUECBw0aBkWaoWF9Yq00BQqKB54FCos2LC7MWFf4qLam8WFf4qLEpUUFtT//NSxJ8QUWpFVhiGsD+tTEFNRTMuMTAwVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVX/81DE0xextZQCSMScVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV//NSxIkAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVX/81LEiQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zUMSKAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=",smoke:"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",hate:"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ckIAxOQ44BKOVunh9aD1sDcSXDdrfMuVXEgFVfCVnV/r5JGyMwx2vLy2u/NNpR7bDv/zUsTjGdKunnwwjWjV/ql/w1UvXakx2MU41L8odXWL5Q89QTdIMZBRgzfD9S/jAzCgJWJy61rTZ7cXHR8leZW817rT65sxTE57bJYzkxQichk1IWky8RXEMdQ6CqOzS4yenyJEGWaRzzh2aCkSKNVUz/3IybVOidC51huXzndZFExC//NSxPEeyvpxsCsNqABeAi4RMJKU+cMRomE1nEa+aE80X4uIYTQpoX+hBCTVr/Mmqsa1Dqw1iH5frS/1hsDRxgmmIVRBpRKVREt3///6ksT/858xVxJ+jjTX+ilFSm/uY7//iWQ4k3/5RZTTfbRVTEFNRTMuMTAwVVVVVVVVVVVVVVX/81DE6xy6vjAAGw2pVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVUxBTUUzLjEwMFVVVVVVVVVVVVVV//NSxOwYmg3dighGvVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVTEFNRTMuMTAwVVVVVVVVVVVVVVX/81DEigAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVMQU1FMy4xMDBVVVVVVVVVVVVV//NSxIkAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/81LEiQAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVQ=="};
function voxPrep() {
  if (VOX._prep || !AC) return; VOX._prep = true;
  for (const l of VOX_LINES) {
    const b64 = VOX_MP3[l.id]; if (!b64) continue;
    const bin = atob(b64), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const ok = buf => { VOX[l.id] = buf; l.dur = buf.duration; };
    try { const pr = AC.decodeAudioData(u.buffer, ok, () => {}); if (pr && pr.catch) pr.catch(() => {}); } catch (e) {}
  }
}
const VOICES = [];
// speak from a point in the world; pos(out) fills a world-space Vector3 every frame
function voxSay(id, pos, rate = 1) {
  if (!AU || !VOX[id] || !SET.sfx) return null;
  const n = AC.createBufferSource(), g = AC.createGain(), pn = AC.createStereoPanner ? AC.createStereoPanner() : null;
  n.buffer = VOX[id]; n.playbackRate.value = rate; g.gain.value = 0;
  n.connect(g); if (pn) { g.connect(pn); pn.connect(AU.sfx); } else g.connect(AU.sfx);
  const wet = AC.createGain(); wet.gain.value = 0.25; g.connect(wet); wet.connect(AU.rev);
  const v = { n, g, pn, pos, rate, last: -1, vr: 0, done: false, log: [] };
  n.onended = () => { v.done = true; }; n.start(); VOICES.push(v); return v;
}
const _vp = new THREE.Vector3();
function voxUpdate(dt, ear, camera) { // ear: listener position; Doppler for a moving listener: f' = f (c - dr/dt) / c
  if (!AU) return; const now = AC.currentTime;
  for (let i = VOICES.length - 1; i >= 0; i--) {
    const v = VOICES[i]; if (v.done) { VOICES.splice(i, 1); continue; }
    v.pos(_vp); const d = _vp.distanceTo(ear);
    if (v.last >= 0 && dt > 0) v.vr = lerp(v.vr, (d - v.last) / dt, clamp(dt * 12, 0, 1)); v.last = d;
    const dop = clamp((343 - v.vr) / 343, 0.7, 1.4);
    v.n.playbackRate.setTargetAtTime(v.rate * dop, now, 0.02);
    v.g.gain.setTargetAtTime(Math.min(2.2, 9 / (3 + d)), now, 0.03);
    if (v.pn && camera) { _vp.applyMatrix4(camera.matrixWorldInverse); v.pn.pan.setTargetAtTime(clamp(_vp.x / (Math.abs(_vp.z) + 3), -0.9, 0.9), now, 0.03); }
    if (TEST.voxLog) TEST.voxLog.push([+d.toFixed(1), +dop.toFixed(3)]);
  }
}
function voxStop() { for (const v of VOICES) { try { v.n.stop(); } catch (e) {} v.done = true; } VOICES.length = 0; }

// ---------- music: original tunes built from a chord progression each time, so no two passes sound the same ----------
// Every song is a set of rules (key, scale, chords, groove, instruments). The player writes a new arrangement
// (intro, verses, riffs, breaks) with fresh melodies each time it comes round.
const SCALES = {
  minPent: [0, 3, 5, 7, 10], majPent: [0, 2, 4, 7, 9], dorian: [0, 2, 3, 5, 7, 9, 10], mixo: [0, 2, 4, 5, 7, 9, 10],
  minor: [0, 2, 3, 5, 7, 8, 10], phryDom: [0, 1, 4, 5, 7, 8, 10], blues: [0, 3, 5, 6, 7, 10],
};
// drums: k kick, s snare, h hat, o open hat, c crash. 16 steps a bar
const GROOVES = {
  rock:   { A: "k.h.s.h.k.k.s.h.", B: "k.h.s.hkk.h.s.ho", fill: "k.h.s.h.s.ssssss" },
  rock2:  { A: "k.hks.h.k.hks.h.", B: "kohks.hokohks.ho", fill: "k.hks.h.sss.s.ss" },
  boogie: { A: "k..hs..hk..hs..h", B: "k.hhs.hhk.hhs.hh", fill: "k..hs..hs.s.ssss" },
  slow:   { A: "k.......s.......", B: "k...h...s...h.k.", fill: "k.......s...s.ss" },
  shuffle:{ A: "k..hs..hk.khs..h", B: "k.hhs.hhk.hhs.hh", fill: "k..hs..hs.sss.ss" },
  fast:   { A: "k.hsk.hsk.hsk.hs", B: "kchskchskchskchs", fill: "k.hsk.hsssssssss" },
  cumbia: { A: "k..hk.h.k..hk.h.", B: "k.shk.hsk.shk.hs", fill: "k..hk.h.s.s.ssss" },
  soft:   { A: "k...............", B: "k.......h.......", fill: "k...........h.h." },
  none:   { A: "................", B: "................", fill: "................" },
};
// bass figures: [step, scale-step offset or "o" octave or "5" fifth]
const BASSLINES = {
  eighths: [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0], [14, "o"]],
  gallop:  [[0, 0], [3, 0], [4, 0], [6, 0], [8, "5"], [11, 0], [12, 0], [14, "o"]],
  boogie:  [[0, 0], [2, "3"], [4, "5"], [6, "6"], [8, "o"], [10, "6"], [12, "5"], [14, "3"]],
  roots:   [[0, 0], [8, "5"]],
  walk:    [[0, 0], [4, "5"], [8, "o"], [12, "5"]],
  cumbia:  [[0, 0], [6, "5"], [8, "5"], [12, 0], [14, "5"]],
  pedal:   [[0, 0], [2, 0], [4, 0], [6, 0], [8, 0], [10, 0], [12, 0], [14, 0]],
};
const SONGS = {
  title:   { bpm: 86, root: 40, scale: "minPent", prog: [0, 0, -2, -5], groove: "slow", bass: "roots", lead: "twang", rhythm: "strum", swing: 0.1, form: ["intro", "A", "B", "A", "break", "B"] },
  // rock tracks for the riding levels
  rock1:   { bpm: 132, root: 40, scale: "minPent", prog: [0, 0, 3, 5, 0, 0, -2, -2], groove: "rock", bass: "eighths", lead: "solo", rhythm: "power", form: ["intro", "riff", "A", "B", "riff", "solo", "A", "B", "riff"] },
  rock2:   { bpm: 118, root: 43, scale: "blues", prog: [0, 0, 5, 0, 7, 5, 0, 7], groove: "boogie", bass: "boogie", lead: "solo", rhythm: "boogie", swing: 0.18, form: ["intro", "A", "A", "solo", "B", "A", "solo", "riff"] },
  rock3:   { bpm: 146, root: 45, scale: "minPent", prog: [0, -4, -2, 0, 0, -4, -5, -2], groove: "rock2", bass: "gallop", lead: "solo", rhythm: "power", form: ["intro", "riff", "A", "B", "solo", "riff", "A", "B"] },
  rock4:   { bpm: 104, root: 38, scale: "dorian", prog: [0, 0, 5, 5, 3, 3, 0, -2], groove: "rock", bass: "walk", lead: "solo", rhythm: "power", swing: 0.06, form: ["intro", "A", "B", "riff", "solo", "break", "B", "riff"] },
  desert:  { bpm: 108, root: 38, scale: "dorian", prog: [0, -2, 0, -4], groove: "shuffle", bass: "walk", lead: "twang", rhythm: "strum", swing: 0.2, form: ["intro", "A", "B", "A", "break", "riff", "B"] },
  night:   { bpm: 90, root: 38, scale: "minor", prog: [0, -4, -2, 0, 0, -4, -5, -2], groove: "slow", bass: "roots", lead: "twang", rhythm: "power", swing: 0.08, form: ["intro", "A", "break", "B", "A", "solo", "break"] },
  hell:    { bpm: 152, root: 38, scale: "phryDom", prog: [0, 1, 0, -1], groove: "fast", bass: "pedal", lead: "solo", rhythm: "power", form: ["intro", "riff", "A", "solo", "riff", "B", "solo"] },
  chase:   { bpm: 168, root: 41, scale: "minPent", prog: [0, 0, 3, 5], groove: "fast", bass: "gallop", lead: "solo", rhythm: "power", form: ["intro", "riff", "A", "B", "solo", "riff", "B"] },
  peace:   { bpm: 84, root: 43, scale: "majPent", prog: [0, 5, 7, 5], groove: "soft", bass: "roots", lead: "flute", rhythm: "strum", form: ["intro", "A", "B", "break", "A", "B"] },
  baja:    { bpm: 138, root: 45, scale: "mixo", prog: [0, 7, 7, 0, 0, 5, 7, 0], groove: "cumbia", bass: "cumbia", lead: "twang", rhythm: "chuck", form: ["intro", "A", "B", "A", "break", "B", "A"] },
  final:   { bpm: 116, root: 43, scale: "majPent", prog: [0, 5, -3, 7], groove: "rock", bass: "walk", lead: "twang", rhythm: "strum", swing: 0.08, form: ["intro", "A", "B", "solo", "A", "B"] },
  shop:    { bpm: 96, root: 45, scale: "mixo", prog: [0, 5, 0, 7], groove: "soft", bass: "walk", lead: "organ", rhythm: "none", swing: 0.15, form: ["A", "break", "B", "break"] },
  over:    { bpm: 68, root: 38, scale: "minor", prog: [0, -2, -4, -5], groove: "none", bass: "roots", lead: "flute", rhythm: "none", form: ["A", "break"] },
};
const ROCK_LIST = ["rock1", "rock2", "rock3", "rock4"];

let MZ = null; // live arrangement
function arrange(name) {
  const S = SONGS[name]; if (!S) return null;
  const sc = SCALES[S.scale], form = S.form.slice();
  // shuffle the middle of the form a little so the order changes each time round
  for (let i = 1; i < form.length - 1; i++) if (Math.random() < 0.3) { const j = 1 + Math.floor(Math.random() * (form.length - 2)); [form[i], form[j]] = [form[j], form[i]]; }
  return { name, S, sc, form, sec: 0, bar: 0, step: 0, motifs: {}, barsInSec: 8, riff: makeRiff(sc), solo: null };
}
// a melody motif: two bars of 16ths, notes as scale degrees (can go negative or above an octave)
function makeMotif(sc, density, long) {
  const out = []; let deg = Math.floor(Math.random() * 3) + (Math.random() < 0.5 ? 0 : sc.length);
  for (let i = 0; i < 32; i++) {
    const strong = i % 4 === 0, p = strong ? density : density * (i % 2 ? 0.35 : 0.6);
    if (Math.random() < p) { deg += pick([-2, -1, -1, 1, 1, 2, 0, 3, -3]); deg = clamp(deg, -2, sc.length * 2); out.push({ d: deg, len: long ? pick([2, 3, 4, 6]) : pick([1, 2, 2, 3]) }); }
    else out.push(null);
  }
  out[30] = null; out[31] = null; return out;
}
function makeRiff(sc) { // a guitar riff on low strings: scale degrees + rests, 1 bar
  const r = []; for (let i = 0; i < 16; i++) r.push(i === 0 ? 0 : Math.random() < 0.45 ? pick([0, 0, 1, 2, -1, 3]) : null); return r;
}
const degNote = (sc, d) => { const n = sc.length, o = Math.floor(d / n), i = ((d % n) + n) % n; return sc[i] + o * 12; };
function playSong(name, force) {
  if (name === "ride") name = ROCK_LIST[((G && G.lvl) || Math.floor(Math.random() * 4)) % ROCK_LIST.length];
  if (!AU) { pendingSong = name; return; }
  if (AU.song === name && !force) return; AU.song = name; MZ = arrange(name); AU.next = AC.currentTime + 0.12;
}
function guitarBus() {
  if (AU.gtr) return AU.gtr;
  const inG = AC.createGain(), sh = AC.createWaveShaper(), lp = AC.createBiquadFilter(), pk = AC.createBiquadFilter(), out = AC.createGain();
  const c = new Float32Array(1024); for (let i = 0; i < 1024; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * 6) * 0.8; }
  sh.curve = c; sh.oversample = "2x"; inG.gain.value = 1.0; lp.type = "lowpass"; lp.frequency.value = 3200; lp.Q.value = 0.8;
  pk.type = "peaking"; pk.frequency.value = 900; pk.gain.value = 4; pk.Q.value = 1; out.gain.value = 0.16;
  inG.connect(sh); sh.connect(pk); pk.connect(lp); lp.connect(out); out.connect(AU.music); out.connect(AU.rev);
  AU.gtr = inG; return inG;
}
function schedule() {
  if (!AU || !MZ || !SET.music) { if (AU) AU.next = AC.currentTime + 0.05; return; }
  const Z = MZ, S = Z.S, sc = Z.sc, dt = 60 / S.bpm / 4;
  while (AU.next < AC.currentTime + 0.18) {
    const i = Z.step % 16, sw = (i % 2 === 1 ? (S.swing || 0) * dt : 0), t = AU.next + sw;
    if (i === 0 && Z.step > 0) { // new bar
      Z.bar++;
      const secName = Z.form[Z.sec], len = secName === "intro" ? 4 : secName === "break" ? 4 : secName === "riff" ? 4 : 8;
      if (Z.bar >= len) { Z.bar = 0; Z.sec++; if (Z.sec >= Z.form.length) { MZ = arrange(Z.name); MZ.bar = 0; MZ.sec = 0; MZ.step = 0; return; } }
    }
    const sec = Z.form[Z.sec], chord = S.prog[(Z.bar + (sec === "B" ? 4 : 0)) % S.prog.length], root = S.root + chord;
    const G2 = GROOVES[S.groove], lastBar = Z.bar === (sec === "intro" || sec === "break" || sec === "riff" ? 3 : 7);
    // drums
    let pat = sec === "break" ? G2.A.replace(/[sh]/g, ".") : sec === "intro" && Z.bar < 2 ? G2.A.replace(/k/g, ".") : (sec === "B" || sec === "solo") ? G2.B : G2.A;
    if (lastBar && sec !== "break" && Math.random() < 0.8) pat = G2.fill;
    const d = pat[i];
    if (i === 0 && Z.bar === 0 && (sec === "A" || sec === "riff") && S.groove !== "soft" && S.groove !== "none") drum("c", t);
    if (d && d !== ".") drum(d, t);
    // bass
    if (!(sec === "intro" && Z.bar < 2)) for (const [st, v] of BASSLINES[S.bass]) if (st === i) {
      const iv = v === "o" ? 12 : v === "5" ? 7 : v === "3" ? (sc.includes(4) ? 4 : 3) : v === "6" ? 9 : v;
      tone("triangle", mf(root - 12 + iv), t, dt * 1.7, 0.2, { bus: AU.music }); tone("sawtooth", mf(root - 12 + iv), t, dt * 1.2, 0.07, { lp: 420, bus: AU.music });
    }
    // rhythm guitar / keys
    const rh = S.rhythm;
    if (rh === "power" && sec !== "break") {
      const chug = sec === "riff" ? Z.riff[i] : (i % 2 === 0 ? 0 : null);
      if (chug != null && (sec !== "intro" || Z.bar >= 2)) power(root + (sec === "riff" ? degNote(sc, chug) : 0), t, sec === "riff" ? dt * 1.6 : dt * 1.1, sec === "riff" ? 1 : 0.7);
    } else if (rh === "boogie" && sec !== "break") {
      if (i % 4 === 0 || i % 4 === 2) { const six = (i % 8 === 4 || i % 8 === 6) ? 9 : 7; power(root, t, dt * 1.4, 0.75, six); }
    } else if (rh === "strum" && (i === 0 || i === 6 || i === 10)) strum(root, sc, t, dt * (i === 0 ? 6 : 3));
    else if (rh === "chuck" && (i % 4 === 2)) strum(root, sc, t, dt * 0.8, 0.5);
    if (sec === "break" && i === 0) pad(root, sc, t, dt * 16);
    // lead
    if (sec === "A" || sec === "B" || sec === "solo" || (sec === "break" && S.lead === "flute")) {
      const key = sec + ":" + (Z.bar >> 1 & 1);
      if (!Z.motifs[sec] || (Z.bar === 0 && i === 0 && Math.random() < 0.5)) Z.motifs[sec] = makeMotif(sc, sec === "solo" ? 0.85 : sec === "B" ? 0.5 : 0.4, sec !== "solo");
      const m = Z.motifs[sec], idx = (Z.bar % 2) * 16 + i; let n = m[idx];
      if (n && Z.bar >= 4 && Z.bar < 6 && Math.random() < 0.3) n = { d: n.d + pick([-1, 1, 2]), len: n.len };
      if (Z.bar === 7 && i === 0) n = { d: sc.length, len: 10 };
      else if (Z.bar === 7) n = null;
      if (n) lead(S.lead, S.root + 12 + degNote(sc, n.d) + (chord % 12 === 0 ? 0 : 0), t, dt * n.len, sec === "solo");
      void key;
    }
    Z.step++; AU.next += dt;
  }
}
function drum(d, t) {
  const b = AU.music;
  if (d === "k") { tone("sine", 120, t, 0.18, 0.55, { slide: 40, bus: b }); tone("triangle", 60, t, 0.12, 0.3, { bus: b }); }
  else if (d === "s") { tone("triangle", 200, t, 0.1, 0.28, { slide: 130, bus: b }); snap(t, 0.12, 0.16); }
  else if (d === "h") snap(t, 0.03, 0.035, 7000);
  else if (d === "o") snap(t, 0.12, 0.03, 6000);
  else if (d === "c") snap(t, 0.9, 0.05, 5000);
}
function snap(t, dur, vol, hp) { // short noise hit for snare and cymbals only; decays to silence
  const n = Math.max(1, Math.floor(AC.sampleRate * dur)), bf = AC.createBuffer(1, n, AC.sampleRate), d = bf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  const s = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain(); s.buffer = bf;
  f.type = hp ? "highpass" : "bandpass"; f.frequency.value = hp || 1800; g.gain.value = vol; s.connect(f); f.connect(g); g.connect(AU.music); s.start(t);
}
function power(root, t, dur, vel, top) { // distorted power chord: root, fifth, octave
  const bus = guitarBus();
  for (const iv of [0, top || 7, 12]) { tone("sawtooth", mf(root - 12 + iv), t, dur, 0.22 * vel, { bus, det: rnd(-6, 6) }); }
}
function strum(root, sc, t, dur, vol = 1) {
  const third = sc.includes(4) ? 4 : 3;
  [0, 7, 12, 12 + third, 19].forEach((iv, j) => tone("triangle", mf(root + iv), t + j * 0.012, dur, 0.045 * vol, { lp: 2200, bus: AU.music, wet: true }));
}
function pad(root, sc, t, dur) { const third = sc.includes(4) ? 4 : 3; [0, 7, 12 + third].forEach(iv => tone("triangle", mf(root + iv), t, dur, 0.035, { att: 0.4, bus: AU.music, wet: true })); }
function lead(kind, note, t, dur, hot) {
  if (kind === "solo") { const bus = guitarBus(); tone("sawtooth", mf(note + 12), t, dur * 1.1, hot ? 0.2 : 0.14, { bus, det: 4 }); tone("square", mf(note + 12), t, dur, 0.05, { bus, det: -6 }); }
  else if (kind === "twang") { tone("sawtooth", mf(note + 12), t, dur * 1.4, 0.055, { lp: 1900, bus: AU.music, wet: true }); tone("triangle", mf(note + 12), t, dur * 1.6, 0.05, { det: 7, bus: AU.music, wet: true }); }
  else if (kind === "organ") { tone("square", mf(note + 12), t, dur, 0.03, { lp: 1400, bus: AU.music }); tone("sine", mf(note + 24), t, dur, 0.03, { bus: AU.music }); }
  else { tone("sine", mf(note + 12), t, dur * 1.2, 0.07, { att: 0.04, bus: AU.music, wet: true }); }
}
function duck(on) { if (!AU) return; AU.duck = on; setVol(); }

// ---------- materials ----------
const MAT = {
  lit: new THREE.MeshLambertMaterial({ vertexColors: true }),
  glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
  ground: null, // set in world (phong so the headlight pools on the road)
};
const CHROME = "#e4e6ee", DARK = "#18181b", TIRE = "#131313", BLACK = "#0c0c0e";
const PAINTS = [
  { n: "CANDY APPLE RED", c: ["#ff4a3a", "#b0101a"], s: "#f0c840" },
  { n: "METALFLAKE PURPLE", c: ["#c070ff", "#6a1cb0"], s: "#f4f4f4" },
  { n: "FLAT BLACK PRIMER", c: ["#4a4a50", "#2a2a2e"], s: "#a01818" },
  { n: "HOT ROD FLAMES", c: ["#3a3ab0", "#18187a"], s: "#ffb030", flames: true },
  { n: "SALT FLATS BLUE", c: ["#7ac8ff", "#2a82e0"], s: "#ffffff" },
  { n: "SEAFOAM AND CREAM", c: ["#9ae8cc", "#4aa888"], s: "#fff4dc" },
  { n: "GOLD LEAF", c: ["#ffe070", "#c89010"], s: "#1a1a1a" },
];

// ---------- riders: every look is its own person ----------
const PLAYER_LOOK = { hat: "half", hc: "#141414", goggles: true, hair: "#4a2e16", beard: "#4a2e16", jacket: "#3a2214", tee: "#e8e4d8", jeans: "#33507a", skin: "#e2ae8a", boots: "#1a120c" };
const PACK_LOOKS = {
  lupe:  { female: true, hat: "none", hair: "#140c08", long: true, jacket: "#4a6a9a", tee: "#c02a2a", jeans: "#202024", skin: "#c8906a", shades: true, paint: 5, wheels: "spoke" },
  prof:  { hat: "half", hc: "#e8e8e0", hair: "#bdbdb5", beard: "#c8c8c0", jacket: "#7a5a3a", tee: "#d8cca8", jeans: "#5a5a50", skin: "#e8c0a0", glasses: true, paint: 6, wheels: "spoke" },
  p1:    { hat: "beanie", hc: "#e0e0e0", hair: "#6a4a20", jacket: "#6a6a70", jeans: "#4a6a9a", skin: "#f0c8a8", paint: 2, wheels: "spoke", sporty: true },
  steve: { hat: "cowboy", hc: "#6a4a2a", hair: "#8a5a2a", long: true, beard: "#8a5a2a", jacket: "#5a7aa8", jeans: "#2a2a30", skin: "#d8a078", paint: 4, wheels: "invader" },
  jim:   { hat: "german", hc: "#1a1a1c", hair: "#a8a8a8", beard: "#a8a8a8", bigBeard: true, belly: true, jacket: "#18181a", patch: "#c8c8c8", jeans: "#8aa0c0", skin: "#e0b090", paint: 0, wheels: "spoke", pipesUp: true },
  doc:   { hat: "bandana", hc: "#b01818", hair: "#111111", beard: "#111111", jacket: "#141416", tee: "#e8e8e0", jeans: "#5a6a88", skin: "#8a5a3a", tats: true, paint: 3, wheels: "spoke" },
  p2:    { hat: "beanie", hc: "#2a6a3a", hair: "#a8502a", beard: "#b8602a", bigBeard: true, jacket: "#a82020", jeans: "#4a5a7a", skin: "#f0c0a0", paint: 1, wheels: "invader" },
  guero: { hat: "half", hc: "#f0f0ea", hair: "#e8d890", long: true, beard: "#e0d0a0", jacket: "#6a4a2a", tee: "#2a2a2a", jeans: "#3a3a40", skin: "#f0c8a8", shades: true, paint: 6, wheels: "invader" },
  flaca: { female: true, hat: "beanie", hc: "#151515", hair: "#2a1a10", long: true, jacket: "#3a4a2a", jeans: "#5a6a88", skin: "#a06a48", shades: true, paint: 0, wheels: "spoke" },
};
const BAGGER_DADS = [
  { fat: true, hat: "full", hc: "#f2f2f2", jacket: "#2a3a6a", jeans: "#c8b890", skin: "#e8b898", stache: "#c8a878" },
  { fat: true, hat: "full", hc: "#c8281a", jacket: "#dcdcdc", jeans: "#3a3a44", skin: "#d8a888" },
  { fat: true, hat: "half", hc: "#2a2a2a", hair: "#c8c8c8", beard: "#c8c8c8", jacket: "#7a2a2a", jeans: "#2a3a5a", skin: "#e0b8a0", shades: true },
  { fat: true, hat: "half", hc: "#e8e8e8", hair: "#8a6a4a", stache: "#8a6a4a", jacket: "#18181a", tee: "#ff8a20", jeans: "#5a6a88", skin: "#f0b8a0", shades: true },
  { fat: true, hat: "full", hc: "#2a4a2a", jacket: "#e8d8b0", jeans: "#5a4a3a", skin: "#c89070" },
  { fat: true, hat: "cowboy", hc: "#e8e0c8", stache: "#e0e0e0", jacket: "#4a6a9a", tee: "#e8e8e0", jeans: "#2a2a30", skin: "#f0c0a0", glasses: true },
];
const COP_LOOK = { hat: "full", hc: "#f4f4f4", jacket: "#2a3040", jeans: "#2a3040", skin: "#d8a888", shades: true };

function addHead(k, L, hx, hy, hz) {
  const skin = L.skin;
  k.ball(0.115, skin, M(hx, hy, hz), 7, 6);
  if (L.hair && (L.long || L.female)) k.box(0.22, L.female ? 0.4 : 0.3, 0.09, L.hair, M(hx, hy - (L.female ? 0.15 : 0.1), hz + 0.08));
  if (L.beard) k.box(0.17, L.bigBeard ? 0.26 : 0.12, 0.09, L.beard, M(hx, hy - (L.bigBeard ? 0.15 : 0.09), hz - 0.07));
  if (L.fat) k.ball(0.11, skin, M(hx, hy - 0.1, hz - 0.03, 0, 0, 0, 1.25, 0.65, 1)); // jowls
  if (L.stache) k.box(0.17, 0.04, 0.05, L.stache, M(hx, hy - 0.045, hz - 0.11));
  if (L.bigHair) k.ball(0.16, L.hair, M(hx, hy + 0.05, hz + 0.03, 0, 0, 0, 1.25, 1.05, 1.1));
  const h = L.hat;
  if (h === "half") k.add(new THREE.SphereGeometry(0.128, 8, 4, 0, TAU, 0, Math.PI / 2), L.hc, M(hx, hy + 0.01, hz));
  if (h === "german") { k.add(new THREE.SphereGeometry(0.135, 8, 4, 0, TAU, 0, Math.PI / 2), L.hc, M(hx, hy + 0.01, hz)); k.cyl(0.16, 0.17, 0.04, L.hc, M(hx, hy - 0.005, hz), 9); }
  if (h === "full") { k.ball(0.15, L.hc, M(hx, hy + 0.01, hz, 0, 0, 0, 1, 0.95, 1.05)); k.box(0.2, 0.08, 0.04, "#1a2230", M(hx, hy + 0.01, hz - 0.14), true); }
  if (h === "cowboy") { k.cyl(0.26, 0.26, 0.02, L.hc, M(hx, hy + 0.06, hz), 10); k.cyl(0.1, 0.12, 0.14, L.hc, M(hx, hy + 0.13, hz), 8); k.cyl(0.122, 0.122, 0.025, "#c8a040", M(hx, hy + 0.085, hz), 8); }
  if (h === "bandana") { k.add(new THREE.SphereGeometry(0.122, 8, 4, 0, TAU, 0, Math.PI / 2), L.hc, M(hx, hy + 0.005, hz)); k.box(0.06, 0.1, 0.04, L.hc, M(hx, hy - 0.02, hz + 0.13, 0.3)); }
  if (h === "beanie") k.ball(0.13, L.hc, M(hx, hy + 0.04, hz, 0, 0, 0, 1, 0.85, 1));
  if (h === "none" && L.hair) k.ball(0.122, L.hair, M(hx, hy + 0.02, hz + 0.01, 0, 0, 0, 1, 0.9, 1));
  if (L.goggles) k.box(0.2, 0.05, 0.05, "#2a3848", M(hx, hy + 0.02, hz - 0.1));
  if (L.shades) k.box(0.18, 0.035, 0.04, "#0a0a0a", M(hx, hy + 0.015, hz - 0.105));
  if (L.glasses) k.box(0.18, 0.03, 0.03, "#c8c8d0", M(hx, hy + 0.015, hz - 0.11));
}
// seated rider, hands at (gx, gy, gz)
function addRider(k, L, o = {}) {
  const hip = o.hip || [0, 0.86, 0.36], gx = o.gx || 0.36, gy = o.gy || 1.56, gz = o.gz || -0.52, peg = o.peg || [0.21, 0.36, -0.46];
  const lean = o.lean == null ? 0.15 : o.lean, tw = L.fat ? (L.female ? 0.54 : 0.6) : L.belly ? 0.42 : L.female ? 0.32 : 0.38;
  const tc = [hip[0], hip[1] + 0.26, hip[2] + Math.sin(lean) * 0.26];
  k.box(tw, 0.52, 0.24, L.jacket, M(tc[0], tc[1], tc[2], lean));
  if (L.tee) k.box(tw * 0.42, 0.44, 0.02, L.tee, M(tc[0], tc[1] + 0.02, tc[2] - 0.12, lean));
  if (L.patch) k.box(tw * 0.8, 0.26, 0.02, L.patch, M(tc[0], tc[1] + 0.06, tc[2] + 0.125, lean));
  if (L.belly) k.ball(0.19, L.jacket, M(tc[0], tc[1] - 0.1, tc[2] - 0.1, 0, 0, 0, 1.05, 0.95, 0.85));
  if (L.fat) { k.ball(0.36, L.tee || L.jacket, M(tc[0], tc[1] - 0.16, tc[2] - 0.17, 0, 0, 0, 1.05, 0.9, 1.0)); k.ball(0.3, L.jeans, M(hip[0], hip[1] + 0.04, hip[2] + 0.06, 0, 0, 0, 1.25, 0.6, 1.0)); for (const s of [-1, 1]) k.ball(0.14, L.jacket, M(s * tw * 0.5, tc[1] - 0.12, tc[2], 0, 0, 0, 1, 1.2, 1.2)); }
  const sh = [tc[1] + 0.22, tc[2] + Math.sin(lean) * 0.22];
  addHead(k, L, tc[0], sh[0] + 0.17, sh[1] + 0.02);
  for (const s of [-1, 1]) {
    const S = [s * tw * 0.5, sh[0], sh[1]], E = [s * (gx * 0.75 + 0.05), (sh[0] + gy) / 2 - 0.1, (sh[1] + gz) / 2 + 0.05], H = [s * gx, gy, gz];
    k.tube(S, E, 0.055, L.tats ? L.skin : (L.sleeve || L.jacket)); k.tube(E, H, 0.048, L.tats ? L.skin : (L.sleeve || L.jacket));
    if (L.tats) k.tube(E, [E[0] + (H[0] - E[0]) * 0.5, E[1] + (H[1] - E[1]) * 0.5, E[2] + (H[2] - E[2]) * 0.5], 0.052, "#2a3a5a");
    k.box(0.07, 0.07, 0.09, "#1a1410", M(...H));
    const Hp = [s * 0.12, hip[1], hip[2]], Kn = [s * 0.2, hip[1] + 0.08, hip[2] - 0.42], F = [s * peg[0], peg[1] + 0.06, peg[2]];
    k.tube(Hp, Kn, 0.075, L.jeans); k.tube(Kn, F, 0.06, L.jeans);
    k.box(0.1, 0.12, 0.2, L.boots || "#1a120c", M(F[0], F[1] - 0.02, F[2] - 0.04));
  }
}
function standingRider(L) {
  const k = new Kit(), arm = new Kit();
  const tw = L.belly ? 0.42 : L.female ? 0.32 : 0.38;
  for (const s of [-1, 1]) { k.tube([s * 0.1, 0.92, 0], [s * 0.12, 0.08, 0], 0.07, L.jeans); k.box(0.11, 0.12, 0.24, L.boots || "#1a120c", M(s * 0.12, 0.06, -0.04)); }
  k.box(tw, 0.56, 0.24, L.jacket, M(0, 1.2, 0)); if (L.tee) k.box(tw * 0.42, 0.48, 0.02, L.tee, M(0, 1.22, -0.125));
  if (L.belly) k.ball(0.19, L.jacket, M(0, 1.08, -0.1, 0, 0, 0, 1.05, 0.95, 0.85));
  if (L.patch) k.box(tw * 0.8, 0.26, 0.02, L.patch, M(0, 1.26, 0.125));
  addHead(k, L, 0, 1.64, 0);
  k.tube([-tw / 2, 1.44, 0], [-tw / 2 - 0.08, 0.98, 0.02], 0.055, L.tats ? L.skin : (L.sleeve || L.jacket));
  arm.tube([0, 0, 0], [0.1, 0.5, -0.05], 0.055, L.tats ? L.skin : (L.sleeve || L.jacket)); arm.box(0.08, 0.08, 0.08, L.skin, M(0.1, 0.55, -0.05));
  const g = k.build(), a = arm.build(); a.position.set(tw / 2, 1.44, 0); g.add(a); g.userData.arm = a; return g;
}

// ---------- bikes ----------
function wheel(R, w, kind, rimC) {
  const k = new Kit(0.03);
  k.add(new THREE.TorusGeometry(R, w, 6, 16), TIRE, M(0, 0, 0, 0, Math.PI / 2));
  k.add(new THREE.TorusGeometry(R - w * 0.9, 0.016, 4, 16), rimC || CHROME, M(0, 0, 0, 0, Math.PI / 2));
  k.cyl(0.05, 0.05, 0.12, rimC || CHROME, M(0, 0, 0, 0, 0, Math.PI / 2), 8);
  const n = kind === "invader" ? 5 : kind === "disc" ? 0 : 12, rr = R - w * 0.9;
  if (kind === "disc") k.cyl(rr, rr, 0.03, "#2a2a2e", M(0, 0, 0, 0, 0, Math.PI / 2), 12);
  for (let i = 0; i < n; i++) { const a = (i / n) * TAU, y = Math.cos(a) * rr, z = Math.sin(a) * rr; k.tube([0, 0, 0], [0, y, z], kind === "invader" ? 0.022 : 0.006, CHROME, 4); }
  return k.build();
}
// style: chopper | bagger | cop | sport. returns {g, wf, wr, lean}
function makeBike(o) {
  const style = o.style || "chopper", P = PAINTS[o.paint || 0] || PAINTS[0], pc = o.color || P.c[0], pc2 = o.color2 || P.c[1];
  const k = new Kit(), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  let fa, ra = [0, 0.36, 0.92], neck, rider = o.rider;
  if (style === "chopper") {
    const ov = o.over || 0, ny = 0.98 + ov * 0.8, nz = -0.52 - ov * 0.13; // ov: fork tubes stretched this far (12 over = 0.3)
    fa = [0, 0.36, -1.28 - ov * 0.85]; neck = [0, ny, nz];
    const fr = o.frame || DARK, dy = ny - 0.98, dz = nz + 0.52;
    k.tube(neck, [0, 0.8, 0.35], 0.03, fr); k.tube([0, 0.8, 0.35], [0, 0.32, 0.5], 0.028, fr);
    for (const s of [-1, 1]) {
      k.path([[s * 0.04, 0.92 + dy, -0.5 + dz], [s * 0.07, 0.2, -0.2], [s * 0.07, 0.22, 0.55], [s * 0.09, 0.36, 0.92]], 0.022, fr);
      k.tube([s * 0.06, 0.78, 0.38], [s * 0.09, 0.38, 0.92], 0.02, fr);
      k.tube([s * 0.075, ny, nz], [s * 0.075, fa[1], fa[2]], 0.024, CHROME);
      if (ov) k.tube([s * 0.075, ny - 0.1, nz - 0.03], [s * 0.075, ny - 0.1 - (ny - 0.36) * 0.55, nz - 0.03 - (nz - fa[2]) * 0.55], 0.032, CHROME); // fat lower legs
      k.tube([s * 0.08, 1.12 + dy, -0.58 + dz], [s * 0.3, 1.58 + dy, -0.58 + dz], 0.016, CHROME); k.tube([s * 0.3, 1.58 + dy, -0.58 + dz], [s * 0.38, 1.56 + dy, -0.52 + dz], 0.022, BLACK);
      k.cyl(0.018, 0.018, 0.16, BLACK, M(s * 0.2, 0.32, -0.46, 0, 0, Math.PI / 2), 5);
      if (!o.noSissy) { k.tube([s * 0.07, 0.8, 0.6], [s * 0.07, 1.42, 0.74], 0.012, CHROME); }
    }
    if (!o.noSissy) k.tube([-0.07, 1.42, 0.74], [0.07, 1.42, 0.74], 0.012, CHROME);
    k.tube([-0.3, 1.32 + dy, -0.58 + dz], [0.3, 1.32 + dy, -0.58 + dz], 0.012, CHROME);
    k.box(0.2, 0.28, 0.42, "#3a3a40", M(0, 0.36, 0.14));
    k.cyl(0.13, 0.13, 0.04, CHROME, M(-0.13, 0.33, 0.34, 0, 0, Math.PI / 2), 10);
    for (const [bz, ang] of [[0.04, -0.5], [0.24, 0.5]]) {
      const cx = 0, cy = 0.5 + Math.cos(ang) * 0.15, cz = bz + Math.sin(ang) * 0.15;
      k.cyl(0.075, 0.075, 0.3, "#5a5a62", M(cx, cy, cz, ang), 8);
      for (let f = 0; f < 4; f++) k.cyl(0.1, 0.1, 0.014, "#7a7a82", M(cx, cy + Math.cos(ang) * (f * 0.06 - 0.04), cz + Math.sin(ang) * (f * 0.06 - 0.04), ang), 8);
      if (o.cone) { // shovelhead rocker boxes: two-piece covers, the top one domed like an upside-down shovel
        const hx = cy + Math.cos(ang) * 0.17, hz = cz + Math.sin(ang) * 0.17;
        k.box(0.17, 0.045, 0.19, CHROME, M(cx, hx, hz, ang)); k.box(0.15, 0.04, 0.17, "#b8b8c0", M(cx, hx + Math.cos(ang) * 0.04, hz + Math.sin(ang) * 0.04, ang));
        k.ball(1, CHROME, M(cx, hx + Math.cos(ang) * 0.065, hz + Math.sin(ang) * 0.065, ang, 0, 0, 0.075, 0.035, 0.085), 8, 4);
      } else k.box(0.13, 0.07, 0.15, CHROME, M(cx, cy + Math.cos(ang) * 0.17, cz + Math.sin(ang) * 0.17, ang));
    }
    if (o.cone) { // the cone: a cone-shaped cam cover on the right side, and the alternator primary
      k.cyl(0.035, 0.105, 0.08, CHROME, M(0.15, 0.37, 0.02, 0, 0, -Math.PI / 2), 12); k.cyl(0.03, 0.03, 0.02, "#d8d8e0", M(0.195, 0.37, 0.02, 0, 0, -Math.PI / 2), 8);
      k.cyl(0.08, 0.08, 0.06, "#4a4a52", M(0.12, 0.58, 0.18, 0, 0, Math.PI / 2), 10); k.cyl(0.055, 0.055, 0.02, CHROME, M(0.155, 0.58, 0.18, 0, 0, Math.PI / 2), 10); // S&S teardrop-ish air cleaner
    } else k.cyl(0.1, 0.1, 0.05, CHROME, M(0.13, 0.6, 0.14, 0, 0, Math.PI / 2), 10);
    k.ball(1, pc, M(0, 0.93 + dy * 0.45, -0.17, 0.12 + dy * 0.9, 0, 0, 0.15, 0.12, 0.3), 9, 6);
    k.ball(1, P.s, M(0, 0.93 + dy * 0.45, -0.17, 0.12 + dy * 0.9, 0, 0, 0.152, 0.03, 0.302), 9, 4);
    if (P.flames) for (const s of [-1, 1]) for (let i = 0; i < 3; i++) k.add(new THREE.ConeGeometry(0.03, 0.16, 4), "#ffb030", M(s * 0.14, 0.92 + dy * 0.5 + (i - 1) * 0.035, -0.27 + i * 0.05, Math.PI / 2 + 0.1 + dy, 0, 0));
    k.box(0.2, 0.06, 0.34, "#2a1a10", M(0, 0.83, 0.42, -0.08));
    k.add(new THREE.CylinderGeometry(0.4, 0.4, 0.17, 10, 1, true, -0.2, 1.9), pc2, M(0, 0.36, 0.92, 0, 0, Math.PI / 2));
    k.cyl(0.09, 0.07, 0.12, CHROME, M(0, 0.98 + dy * 0.7, -0.7 + dz - dy * 0.15, Math.PI / 2), 9); k.cyl(0.08, 0.08, 0.01, "#fff6c0", M(0, 0.98 + dy * 0.7, -0.765 + dz - dy * 0.15, Math.PI / 2), 9, true);
    k.box(0.08, 0.04, 0.04, "#ff2010", M(0, 0.76, 1.12), true);
    if (o.lanesplitter) { k.path([[0.12, 0.68, -0.1], [0.17, 0.42, 0.08], [0.18, 0.4, 0.25]], 0.028, CHROME); k.path([[0.12, 0.66, 0.32], [0.19, 0.45, 0.3], [0.18, 0.4, 0.25]], 0.028, CHROME); k.tube([0.18, 0.4, 0.25], [0.18, 0.38, 0.85], 0.034, CHROME); k.tube([0.18, 0.38, 0.85], [0.18, 0.4, 1.22], 0.04, "#1c1c1e", 7, false, 0.1); }
    else if (o.pipesUp) { k.path([[0.12, 0.68, -0.1], [0.19, 0.45, 0.1], [0.2, 0.62, 1.2]], 0.03, CHROME); k.path([[0.12, 0.66, 0.32], [0.24, 0.55, 0.4], [0.25, 0.76, 1.2]], 0.03, CHROME); }
    else { k.path([[0.12, 0.68, -0.1], [0.18, 0.42, 0.1], [0.18, 0.44, 1.18]], 0.03, CHROME); k.path([[0.12, 0.66, 0.32], [0.22, 0.52, 0.38], [0.22, 0.56, 1.24]], 0.03, CHROME); }
    if (o.plow) { k.path([[-0.42, 0.18, -1.62], [0, 0.18, -1.75], [0.42, 0.18, -1.62]], 0.025, CHROME); for (let i = -3; i <= 3; i++) k.tube([i * 0.12, 0.08, -1.6 - (3 - Math.abs(i)) * 0.04], [i * 0.06, 0.5, -1.35], 0.016, CHROME); }
    if (o.sack) { // canvas army sea bag strapped across the sissy bar
      const OD = "#5c5e3a";
      k.cyl(0.14, 0.14, 0.56, OD, M(0, 1.02, 0.84, 0, 0, Math.PI / 2), 9); k.ball(1, OD, M(-0.28, 1.02, 0.84, 0, 0, 0, 0.05, 0.13, 0.13), 7, 4); k.ball(1, "#4e5032", M(0.28, 1.02, 0.84, 0, 0, 0, 0.07, 0.12, 0.12), 7, 4);
      k.cyl(0.03, 0.01, 0.06, "#4e5032", M(0.34, 1.02, 0.84, 0, 0, Math.PI / 2), 5); k.box(0.02, 0.01, 0.12, "#c8b890", M(0.37, 1.0, 0.86)); // cinched end and the cord
      for (const x of [-0.16, 0.16]) k.cyl(0.148, 0.148, 0.035, "#1a1a1a", M(x, 1.02, 0.84, 0, 0, Math.PI / 2), 9); // straps
      k.box(0.16, 0.05, 0.005, "#1c1c10", M(0, 1.06, 0.98)); k.box(0.08, 0.04, 0.005, "#1c1c10", M(0, 0.98, 0.983)); // stenciled US and a serial
    }
    if (rider) addRider(k, rider, ov ? { gy: 1.56 + dy, gz: -0.52 + dz } : {});
  } else if (style === "bagger" || style === "cop") {
    fa = [0, 0.36, -0.98]; neck = [0, 0.95, -0.45];
    for (const s of [-1, 1]) { k.tube([s * 0.08, 0.95, -0.45], [s * 0.08, 0.36, -0.98], 0.035, CHROME); k.box(0.2, 0.36, 0.5, pc, M(s * 0.26, 0.6, 0.72)); k.tube([s * 0.08, 1.15, -0.45], [s * 0.36, 1.18, -0.28], 0.016, BLACK); k.box(0.16, 0.05, 0.4, "#555", M(s * 0.26, 0.24, -0.25)); }
    k.box(0.36, 0.5, 1.1, pc, M(0, 0.62, 0.1)); k.box(0.3, 0.3, 0.42, "#454548", M(0, 0.36, 0.0));
    k.ball(1, pc, M(0, 1.06, -0.55, 0, 0, 0, 0.42, 0.24, 0.2), 9, 5); k.box(0.62, 0.28, 0.02, "#a0c0d0", M(0, 1.36, -0.55, -0.3));
    k.box(0.26, 0.1, 0.5, "#1a1a1a", M(0, 0.9, 0.45)); k.box(0.44, 0.3, 0.38, pc, M(0, 0.95, 1.25));
    k.cyl(0.1, 0.1, 0.02, "#fff6c0", M(0, 0.98, -0.76, Math.PI / 2), 9, true);
    k.box(0.3, 0.05, 0.03, "#ff2010", M(0, 0.82, 1.2), true);
    for (const s of [-1, 1]) k.tube([s * 0.16, 0.3, 0.2], [s * 0.18, 0.36, 1.2], 0.04, CHROME);
    if (style === "cop") { k.box(0.12, 0.08, 0.08, "#ff1a1a", M(-0.18, 1.32, 1.0), true); k.box(0.12, 0.08, 0.08, "#2a4aff", M(0.18, 1.32, 1.0), true); k.box(0.38, 0.06, 0.1, "#ffffff", M(0, 0.72, 0.3)); }
    if (style === "bagger") baggerBling(k, pc);
    if (rider) addRider(k, rider, rider.fat ? { hip: [0, 1.0, 0.46], gx: 0.4, gy: 1.2, gz: -0.28, peg: [0.36, 0.48, -0.7], lean: -0.14 } : { hip: [0, 0.98, 0.42], gx: 0.36, gy: 1.2, gz: -0.28, peg: [0.24, 0.3, -0.25], lean: 0.02 });
    if (o.wife) addRider(k, o.wife, { hip: [0, 1.14, 0.92], gx: 0.33, gy: 1.2, gz: 0.5, peg: [0.3, 0.55, 0.72], lean: -0.05 });
  } else if (style === "sport") {
    fa = [0, 0.32, -0.75]; neck = [0, 0.9, -0.4];
    k.box(0.3, 0.42, 0.9, pc, M(0, 0.72, -0.05, 0.25)); k.box(0.28, 0.2, 0.5, pc, M(0, 0.85, 0.45, -0.3)); k.box(0.28, 0.3, 0.12, "#202020", M(0, 1.0, -0.45, -0.6));
    k.box(0.26, 0.3, 0.42, "#333", M(0, 0.45, 0)); k.tube([0.12, 0.4, 0.1], [0.14, 0.7, 0.75], 0.05, "#888");
    for (const s of [-1, 1]) k.tube([s * 0.08, 0.92, -0.42], [s * 0.08, 0.32, -0.75], 0.03, "#c8a030");
    ra = [0, 0.32, 0.72];
  }
  for (const s of [-1, 1]) if (style !== "chopper") k.tube([s * 0.09, 0.42, 0.2], [s * 0.09, ra[1], ra[2]], 0.025, DARK);
  body.add(k.build());
  const front = style === "chopper" ? 0.36 : 0.33, wf = wheel(style === "chopper" ? 0.32 : 0.28, style === "chopper" ? 0.04 : 0.065, o.wheels || (style === "chopper" ? "spoke" : "disc"));
  wf.position.set(...fa); const wr = wheel(style === "chopper" ? 0.285 : 0.27, style === "chopper" ? 0.078 : 0.08, o.wheels === "invader" ? "invader" : style === "chopper" ? "spoke" : "disc");
  wr.position.set(...ra); body.add(wf, wr);
  root.userData = { wf, wr, body, r: front };
  return root;
}

// ---------- traffic ----------
function makeCar(kind, color) {
  const k = new Kit(), c = color || pick(["#c8c0b0", "#8a1a14", "#2a4a7a", "#d8d8d0", "#3a5a3a", "#b8a070", "#4a4a50", "#e0c030"]);
  let L = 4.4, W = 1.8;
  if (kind === "semi") {
    L = 15; W = 2.5;
    k.box(2.4, 1.6, 2.4, c, M(0, 1.7, -6.2)); k.box(2.3, 1.2, 1.4, c, M(0, 2.9, -5.8)); k.box(2.0, 0.6, 0.05, "#90b0c0", M(0, 3.0, -6.52));
    k.box(2.5, 3.0, 10.5, "#e8e8e4", M(0, 2.6, 1.5)); k.box(2.52, 0.3, 10.6, "#c8381a", M(0, 1.3, 1.5));
    k.box(0.6, 0.12, 0.05, "#c0c0c0", M(0, 1.2, -7.42));
    k.tube([0.95, 1.6, -5.2], [0.95, 3.9, -5.2], 0.08, CHROME); k.tube([-0.95, 1.6, -5.2], [-0.95, 3.9, -5.2], 0.08, CHROME);
    for (const z of [-6.0, -3.2, 4.5, 5.9]) for (const s of [-1, 1]) k.cyl(0.52, 0.52, 0.35, TIRE, M(s * 1.05, 0.52, z, 0, 0, Math.PI / 2), 9);
    for (const s of [-1, 1]) { k.box(0.3, 0.2, 0.05, "#fff8d0", M(s * 0.9, 1.4, -7.43), true); k.box(0.25, 0.25, 0.05, "#ff1808", M(s * 1.0, 1.4, 6.77), true); }
  } else if (kind === "pickup") {
    L = 5.2; W = 1.9;
    k.box(1.9, 0.85, 5.2, c, M(0, 0.85, 0)); k.box(1.8, 0.7, 1.7, c, M(0, 1.6, -0.4)); k.box(1.7, 0.55, 0.05, "#90b0c0", M(0, 1.62, -1.26, -0.2));
    k.box(1.7, 0.3, 2.0, "#2a2a2a", M(0, 1.15, 1.4));
    for (const z of [-1.6, 1.7]) for (const s of [-1, 1]) k.cyl(0.4, 0.4, 0.3, TIRE, M(s * 0.95, 0.4, z, 0, 0, Math.PI / 2), 9);
    for (const s of [-1, 1]) { k.box(0.3, 0.16, 0.05, "#fff8d0", M(s * 0.65, 0.95, -2.62), true); k.box(0.2, 0.3, 0.05, "#ff1808", M(s * 0.8, 1.0, 2.62), true); }
  } else {
    k.box(1.8, 0.7, 4.4, c, M(0, 0.7, 0)); k.box(1.6, 0.6, 2.2, c, M(0, 1.35, 0.25)); k.box(1.5, 0.5, 0.05, "#90b0c0", M(0, 1.35, -0.86, -0.4)); k.box(1.5, 0.45, 0.05, "#90b0c0", M(0, 1.35, 1.36, 0.4));
    for (const z of [-1.4, 1.4]) for (const s of [-1, 1]) k.cyl(0.36, 0.36, 0.26, TIRE, M(s * 0.88, 0.36, z, 0, 0, Math.PI / 2), 9);
    for (const s of [-1, 1]) { k.box(0.34, 0.16, 0.05, "#fff8d0", M(s * 0.6, 0.8, -2.22), true); k.box(0.3, 0.16, 0.05, "#ff1808", M(s * 0.65, 0.85, 2.22), true); }
    if (kind === "cop") { k.box(1.82, 0.2, 4.42, "#f0f0f0", M(0, 0.95, 0)); k.box(0.6, 0.14, 0.3, "#ff1a1a", M(-0.35, 1.72, 0.2), true); k.box(0.6, 0.14, 0.3, "#2a4aff", M(0.35, 1.72, 0.2), true); }
  }
  const g = k.build(); g.userData = { L: L / 2, W: W / 2 };
  // turn signals: amber lamps front and back on each side, off until the driver signals
  const im = new THREE.MeshBasicMaterial({ color: 0xffa018 }), ind = { l: new THREE.Group(), r: new THREE.Group() };
  for (const [sd, grp] of [[-1, ind.l], [1, ind.r]]) {
    for (const z of [-L / 2 - 0.03, L / 2 + 0.03]) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.2, 0.06), im); m.position.set(sd * (W / 2 - 0.12), kind === "semi" ? 1.4 : 0.85, z); grp.add(m); const gl = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, color: 0xffa018, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); gl.scale.set(1.3, 1.3, 1); gl.position.copy(m.position); grp.add(gl); }
    if (kind === "semi") { const m = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.16, 0.3), im); m.position.set(sd * (W / 2 + 0.02), 1.4, -1.0); grp.add(m); }
    grp.visible = false; g.add(grp);
  }
  g.userData.ind = ind; return g;
}

// ---------- the big tortoise's bike: a black 2001 Sportster XL1200 ----------
// black, 2-into-1 stainless pipe, sissy bar, short T-bars, black 13-spoke mags. o.rider: true puts him on it.
function magWheel(R, w) {
  const k = new Kit(0.03), BK = "#0e0e10";
  k.add(new THREE.TorusGeometry(R, w, 6, 18), TIRE, M(0, 0, 0, 0, Math.PI / 2));
  k.add(new THREE.TorusGeometry(R - w * 0.95, 0.024, 4, 18), BK, M(0, 0, 0, 0, Math.PI / 2));
  k.add(new THREE.TorusGeometry(R - w * 0.95 + 0.012, 0.006, 3, 18), "#6a6a70", M(0.03, 0, 0, 0, Math.PI / 2)); // machined lip catches the light
  k.cyl(0.07, 0.07, 0.11, BK, M(0, 0, 0, 0, 0, Math.PI / 2), 10); k.cyl(0.03, 0.03, 0.13, "#8a8a90", M(0, 0, 0, 0, 0, Math.PI / 2), 6);
  const rr = R - w * 0.95;
  for (let i = 0; i < 13; i++) { const a = (i / 13) * TAU; k.box(0.03, rr - 0.06, 0.022, BK, M(0, Math.cos(a) * (rr / 2 + 0.035), Math.sin(a) * (rr / 2 + 0.035), a)); }
  return k.build();
}
function makeSportster(o = {}) {
  const k = new Kit(), root = new THREE.Group(), body = new THREE.Group(); root.add(body);
  const BK = "#0c0c0e", GL = "#16161a", SS = "#c8ccd2", FIN = "#9a9aa2", fa = [0, 0.33, -0.92], ra = [0, 0.32, 0.72], ny = 1.0, nz = -0.5;
  k.tube([0, ny, nz], [0, 0.84, 0.32], 0.028, BK); k.tube([0, ny, nz], [0, 0.22, -0.2], 0.03, BK);
  for (const s of [-1, 1]) {
    k.tube([s * 0.06, 0.22, -0.2], [s * 0.08, 0.2, 0.46], 0.024, BK); k.tube([s * 0.08, 0.2, 0.46], [s * 0.09, 0.32, 0.72], 0.022, BK); k.tube([s * 0.06, 0.82, 0.34], [s * 0.09, 0.32, 0.72], 0.02, BK);
    k.tube([s * 0.115, 0.36, 0.7], [s * 0.115, 0.8, 0.46], 0.022, CHROME); k.tube([s * 0.115, 0.5, 0.62], [s * 0.115, 0.72, 0.5], 0.036, BK); // shocks
    k.tube([s * 0.075, ny + 0.02, nz], [s * 0.075, fa[1], fa[2]], 0.022, CHROME); k.tube([s * 0.075, 0.64, -0.76], [s * 0.075, 0.36, -0.9], 0.032, "#b0b0b8"); // fork, polished lowers
    k.tube([s * 0.12, 0.28, -0.04], [s * 0.2, 0.3, -0.36], 0.012, BK); k.box(0.1, 0.02, 0.05, "#2a2a2a", M(s * 0.24, 0.3, -0.38)); // forward pegs
  }
  k.box(0.2, 0.04, 0.06, CHROME, M(0, ny + 0.03, nz)); // top clamp
  k.tube([0, ny + 0.05, nz], [0, 1.24, -0.47], 0.02, CHROME); k.tube([-0.3, 1.24, -0.47], [0.3, 1.24, -0.47], 0.016, CHROME); // short T-bar
  for (const s of [-1, 1]) { k.cyl(0.02, 0.02, 0.12, "#1a1a1a", M(s * 0.33, 1.24, -0.47, 0, 0, Math.PI / 2), 6); k.tube([s * 0.24, 1.24, -0.47], [s * 0.3, 1.2, -0.38], 0.006, BK); }
  k.ball(1, GL, M(0, 0.94, -0.18, 0.12, 0, 0, 0.12, 0.11, 0.27), 9, 6); k.box(0.02, 0.012, 0.1, "#8a8a90", M(0, 1.05, -0.2, 0.1)); // peanut tank and its dash strip
  k.box(0.2, 0.06, 0.36, "#141414", M(0, 0.86, 0.36, -0.06)); // solo seat
  k.box(0.11, 0.2, 0.2, GL, M(0.13, 0.6, 0.3)); // oil tank on the right
  for (const [bz, ang] of [[0.02, -0.45], [0.22, 0.45]]) { // Evo V-twin
    const cy = 0.52 + Math.cos(ang) * 0.14, cz = bz + Math.sin(ang) * 0.14;
    k.cyl(0.075, 0.075, 0.28, "#6a6a72", M(0, cy, cz, ang), 8);
    for (let f = 0; f < 5; f++) k.cyl(0.098, 0.098, 0.012, FIN, M(0, cy + Math.cos(ang) * (f * 0.05 - 0.08), cz + Math.sin(ang) * (f * 0.05 - 0.08), ang), 8);
    k.box(0.15, 0.06, 0.17, CHROME, M(0, cy + Math.cos(ang) * 0.17, cz + Math.sin(ang) * 0.17, ang));
  }
  k.box(0.22, 0.24, 0.42, "#4a4a52", M(0, 0.36, 0.12)); // cases
  k.cyl(0.12, 0.12, 0.04, CHROME, M(-0.14, 0.34, 0.3, 0, 0, Math.PI / 2), 12); k.box(0.04, 0.1, 0.34, CHROME, M(-0.14, 0.3, 0.12)); // primary, left
  k.box(0.04, 0.16, 0.2, CHROME, M(0.14, 0.38, 0.02)); k.cyl(0.1, 0.1, 0.05, CHROME, M(0.14, 0.6, 0.12, 0, 0, Math.PI / 2), 12); // cam cover and round air cleaner, right
  // 2-into-1 stainless: two head pipes meet in a collector, one can out the back on the right
  k.path([[0.1, 0.66, -0.1], [0.17, 0.44, -0.18], [0.19, 0.3, 0.12], [0.2, 0.32, 0.34]], 0.028, SS);
  k.path([[0.1, 0.66, 0.32], [0.18, 0.5, 0.3], [0.2, 0.34, 0.34]], 0.028, SS);
  k.cyl(0.045, 0.045, 0.1, SS, M(0.2, 0.33, 0.36, Math.PI / 2 - 0.08), 8);
  k.tube([0.2, 0.34, 0.4], [0.21, 0.42, 1.06], 0.05, SS, 9); k.cyl(0.035, 0.035, 0.02, "#2a2a2a", M(0.21, 0.42, 1.07, Math.PI / 2 - 0.12), 8);
  k.add(new THREE.CylinderGeometry(0.37, 0.37, 0.17, 10, 1, true, -0.3, 2.0), BK, M(0, ra[1], ra[2], 0, 0, Math.PI / 2)); // rear fender
  k.add(new THREE.CylinderGeometry(0.37, 0.37, 0.13, 8, 1, true, -1.2, 1.3), BK, M(0, fa[1], fa[2], 0, 0, Math.PI / 2)); // short front fender
  for (const s of [-1, 1]) k.tube([s * 0.1, 0.74, 0.66], [s * 0.08, 1.34, 0.8], 0.013, CHROME); k.tube([-0.08, 1.34, 0.8], [0.08, 1.34, 0.8], 0.013, CHROME); // sissy bar
  k.box(0.14, 0.14, 0.02, "#1a1a1c", M(0, 1.16, 0.78)); // pad
  k.cyl(0.09, 0.08, 0.12, BK, M(0, 0.98, -0.68, Math.PI / 2), 9); k.cyl(0.075, 0.075, 0.01, "#fff6c0", M(0, 0.98, -0.745, Math.PI / 2), 9, true);
  k.box(0.08, 0.04, 0.04, "#ff2010", M(0, 0.72, 1.08), true);
  k.cyl(0.13, 0.13, 0.008, "#8a8a90", M(-0.06, fa[1], fa[2], 0, 0, Math.PI / 2), 12); // front rotor
  body.add(k.build());
  const wf = magWheel(0.33, 0.05), wr = magWheel(0.31, 0.075); wf.position.set(...fa); wr.position.set(...ra); body.add(wf, wr);
  root.userData = { wf, wr, body, r: 0.33 };
  if (o.rider) { // the big tortoise rides it sitting up: shell to the sissy bar, belly forward, front feet on the T-bar, shades on
    const t = makeDesertTort(true), sc = o.sc || 1.35, th = 1.22; t.scale.setScalar(sc);
    t.rotation.x = th; t.position.set(0, 1.2, 0.36); body.add(t); for (const l of t.userData.legs) l.visible = false;
    const h = t.userData.head; h.rotation.x = -th - 0.1; h.scale.setScalar(1.15);
    const lk = new Kit(), SK = "#a8946a", FT = "#7a6a48";
    for (const s of [-1, 1]) { lk.path([[s * 0.24, 1.42, 0.18], [s * 0.3, 1.36, -0.12], [s * 0.31, 1.26, -0.44]], 0.055, SK); lk.ball(0.065, FT, M(s * 0.31, 1.25, -0.47));
      lk.path([[s * 0.2, 0.92, 0.3], [s * 0.24, 0.62, -0.02], [s * 0.24, 0.34, -0.36]], 0.065, SK); lk.box(0.1, 0.05, 0.14, FT, M(s * 0.24, 0.32, -0.4)); }
    body.add(lk.build());
    const sk = new Kit(); sk.box(0.2, 0.045, 0.02, "#050505", M(0, 0.135, -0.33)); sk.box(0.012, 0.012, 0.14, "#050505", M(0.1, 0.135, -0.26)); sk.box(0.012, 0.012, 0.14, "#050505", M(-0.1, 0.135, -0.26)); h.add(sk.build());
    root.userData.tort = t;
  }
  return root;
}

// ---------- critters, hazards, pickups ----------
function makeThing(type) {
  const k = new Kit();
  switch (type) {
    case "tumble": { k.add(new THREE.IcosahedronGeometry(0.55, 1), "#a8885a"); k.add(new THREE.IcosahedronGeometry(0.7, 0), "#8a6a40", M(0, 0, 0, 0.5, 0.3)); break; }
    case "hole": { k.cyl(0.95, 1.05, 0.03, "#0e0d0c", M(0, 0.015, 0, 0, 0, 0, 1, 1, 0.75), 10); k.cyl(1.12, 1.18, 0.02, "#4a4640", M(0, 0.008, 0, 0, 0, 0, 1, 1, 0.75), 10); break; }
    case "burro": {
      k.box(0.5, 0.55, 1.2, "#8a7a6a", M(0, 1.05, 0)); k.box(0.3, 0.35, 0.5, "#8a7a6a", M(0, 1.45, -0.7, -0.7)); k.box(0.24, 0.24, 0.4, "#6a5a4a", M(0, 1.38, -1.0, 0.2));
      k.box(0.2, 0.2, 0.1, "#d8d0c0", M(0, 1.33, -1.2)); for (const s of [-1, 1]) { k.box(0.06, 0.34, 0.08, "#6a5a4a", M(s * 0.1, 1.85, -0.85, 0.2)); k.tube([s * 0.17, 0.85, -0.45], [s * 0.17, 0, -0.45], 0.06, "#6a5a4a"); k.tube([s * 0.17, 0.85, 0.45], [s * 0.17, 0, 0.45], 0.06, "#6a5a4a"); }
      k.box(0.06, 0.6, 1.0, "#3a2a1a", M(0, 1.3, 0)); k.tube([0, 1.1, 0.6], [0, 0.6, 0.75], 0.03, "#3a2a1a"); break;
    }
    case "perro": { k.box(0.28, 0.28, 0.7, "#c8a070", M(0, 0.45, 0)); k.box(0.22, 0.22, 0.28, "#c8a070", M(0, 0.62, -0.42)); k.box(0.12, 0.1, 0.16, "#a88050", M(0, 0.57, -0.6)); for (const s of [-1, 1]) { k.box(0.06, 0.12, 0.04, "#8a6040", M(s * 0.08, 0.78, -0.4)); k.tube([s * 0.1, 0.35, -0.25], [s * 0.1, 0, -0.25], 0.035, "#a88050"); k.tube([s * 0.1, 0.35, 0.25], [s * 0.1, 0, 0.25], 0.035, "#a88050"); } k.tube([0, 0.5, 0.35], [0, 0.75, 0.55], 0.03, "#c8a070"); break; }
    case "tope": { for (let i = -5; i <= 5; i++) k.box(0.95, 0.14, 0.7, i % 2 ? "#f0c020" : "#1a1a1a", M(i * 0.95, 0.07, 0)); break; }
    case "tort": { k.add(new THREE.SphereGeometry(0.32, 8, 4, 0, TAU, 0, Math.PI / 2), "#5a5030", M(0, 0.06, 0, 0, 0, 0, 1, 0.7, 1.2)); k.box(0.12, 0.1, 0.18, "#7a6a48", M(0, 0.1, -0.42)); for (const s of [-1, 1]) for (const z of [-0.2, 0.2]) k.box(0.08, 0.08, 0.1, "#7a6a48", M(s * 0.25, 0.04, z)); break; }
    case "cash": { k.box(0.55, 0.03, 0.27, "#5ac85a", M(0, 0, 0)); k.box(0.2, 0.035, 0.12, "#2a7a2a", M(0, 0, 0)); break; }
    case "beer": { k.cyl(0.09, 0.09, 0.32, "#7a3a08", M(0, 0, 0), 8); k.cyl(0.035, 0.07, 0.14, "#7a3a08", M(0, 0.22, 0), 8); k.cyl(0.092, 0.092, 0.12, "#f0e0b0", M(0, -0.02, 0), 8); break; }
    case "loc": { k.cyl(0.08, 0.1, 0.24, "#c81818", M(0, 0, 0), 8); k.cyl(0.03, 0.06, 0.12, "#f0f0f0", M(0, 0.18, 0), 8); k.cyl(0.102, 0.102, 0.08, "#f0f0f0", M(0, -0.02, 0), 8); break; }
    case "gascan": { k.box(0.34, 0.44, 0.18, "#d81c10", M(0, 0, 0)); k.tube([-0.1, 0.24, 0], [0.1, 0.24, 0], 0.025, "#1a1a1a"); k.cyl(0.03, 0.04, 0.14, "#e0c020", M(0.14, 0.28, 0, 0, 0, -0.6), 6); break; }
    case "fire": { k.ball(0.75, "#ffb020", M(0, 0, 0), 8, 6, true); k.ball(0.95, "#ff4a08", M(0, 0, 0), 7, 5, true); break; }
    case "devil": {
      const red = "#b01410", dk = "#5a0808";
      for (const s of [-1, 1]) { k.tube([s * 0.25, 1.0, 0], [s * 0.3, 0.05, 0.1], 0.14, dk); k.box(0.24, 0.12, 0.34, "#1a0a06", M(s * 0.3, 0.04, 0.05)); k.add(new THREE.ConeGeometry(0.09, 0.5, 5), "#e8d8a0", M(s * 0.22, 2.55, 0, 0, 0, s * -0.5)); }
      k.box(0.8, 0.9, 0.45, red, M(0, 1.5, 0)); k.box(0.6, 0.35, 0.4, dk, M(0, 1.0, 0)); k.ball(0.32, red, M(0, 2.25, 0), 8, 6);
      k.box(0.08, 0.05, 0.02, "#ffe040", M(-0.11, 2.3, -0.29), true); k.box(0.08, 0.05, 0.02, "#ffe040", M(0.11, 2.3, -0.29), true);
      k.box(0.2, 0.25, 0.1, "#2a0404", M(0, 2.0, -0.22)); k.tube([0.1, 1.0, 0.2], [0.5, 0.4, 0.6], 0.04, dk); k.add(new THREE.ConeGeometry(0.08, 0.2, 4), dk, M(0.52, 0.3, 0.64, 2.5));
      k.tube([-0.45, 1.85, 0], [-0.75, 1.3, -0.2], 0.1, red); k.tube([-0.75, 1.3, -0.2], [-0.8, 0.85, -0.35], 0.09, red); break;
    }
    case "flipped": { k.add(new THREE.SphereGeometry(0.32, 8, 4, 0, TAU, 0, Math.PI / 2), "#5a5030", M(0, 0.2, 0, Math.PI, 0, 0, 1, 0.7, 1.2)); for (const s of [-1, 1]) for (const z of [-0.2, 0.2]) k.box(0.08, 0.14, 0.08, "#7a6a48", M(s * 0.22, 0.28, z, 0, 0, s * 0.5)); k.box(0.12, 0.1, 0.18, "#7a6a48", M(0, 0.12, -0.42)); break; }
  }
  return k.build();
}
function signTex(lines, bg = "#f0c020", fg = "#111") {
  return canvasTex(128, 128, (x) => {
    x.fillStyle = bg; x.fillRect(0, 0, 128, 128); x.strokeStyle = fg; x.lineWidth = 6; x.strokeRect(9, 9, 110, 110);
    x.fillStyle = fg; x.textAlign = "center"; x.textBaseline = "middle"; const n = lines.length;
    lines.forEach((t, i) => { let s = 28; x.font = `bold ${s}px Arial,sans-serif`; while (x.measureText(t).width > 96 && s > 12) { s -= 2; x.font = `bold ${s}px Arial,sans-serif`; } x.fillText(t, 64, 64 + (i - (n - 1) / 2) * (s + 4)); });
  });
}
const _signCache = {};
function makeSign(lines, diamond = true, bg, fg) {
  const key = lines.join("|") + diamond + bg; const g = new THREE.Group(), k = new Kit();
  k.tube([0, 0, 0], [0, 2.4, 0], 0.05, "#8a8a8a"); g.add(k.build());
  const tex = _signCache[key] || (_signCache[key] = signTex(lines, bg, fg));
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 1.25), new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  m.position.set(0, 2.6, -0.06); if (diamond) m.rotation.z = Math.PI / 4; g.add(m); return g;
}
function makeBillboard(lines, bg, fg) {
  const g = new THREE.Group(), k = new Kit(); for (const s of [-1, 1]) k.tube([s * 2.6, 0, 0], [s * 2.6, 5, 0], 0.12, "#5a4028"); k.box(6.4, 2.9, 0.15, "#3a2a1a", M(0, 5.6, 0.1)); g.add(k.build());
  const tex = canvasTex(256, 112, (x) => { x.fillStyle = bg; x.fillRect(0, 0, 256, 112); x.fillStyle = fg; x.textAlign = "center"; x.textBaseline = "middle"; lines.forEach((t, i) => { let s = lines.length > 1 ? 40 : 52; x.font = `900 ${s}px Impact,Arial Black,sans-serif`; while (x.measureText(t).width > 236) { s -= 2; x.font = `900 ${s}px Impact,Arial Black,sans-serif`; } x.fillText(t, 128, 56 + (i - (lines.length - 1) / 2) * 46); }); });
  tex.userData.own = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(6.2, 2.7), new THREE.MeshLambertMaterial({ map: tex })); m.position.set(0, 5.6, 0.19); g.add(m); return g;
}

// ---------- roadside decor (merged geometry for instancing) ----------
const DECOR = {
  cactus: () => { const k = new Kit(), g = "#3a7a3a"; k.cyl(0.32, 0.36, 4.2, g, M(0, 2.1, 0), 7); k.ball(0.32, g, M(0, 4.2, 0), 7, 4); k.cyl(0.22, 0.22, 1.0, g, M(0.75, 1.9, 0, 0, 0, Math.PI / 2), 6); k.cyl(0.22, 0.24, 1.5, g, M(1.15, 2.6, 0), 6); k.ball(0.22, g, M(1.15, 3.35, 0), 6, 4); k.cyl(0.2, 0.2, 0.7, g, M(-0.6, 2.6, 0, 0, 0, Math.PI / 2), 6); k.cyl(0.2, 0.22, 1.0, g, M(-0.9, 3.0, 0), 6); k.ball(0.2, g, M(-0.9, 3.5, 0), 6, 4); return k; },
  joshua: () => { const k = new Kit(), t = "#6a5a3a", l = "#5a7a3a"; k.path([[0, 0, 0], [0.1, 1.6, 0], [0.9, 2.8, 0.2], [1.3, 3.7, 0.1]], 0.2, t); k.path([[0.1, 1.6, 0], [-0.7, 2.5, -0.2], [-0.9, 3.4, 0]], 0.16, t); k.path([[0.9, 2.8, 0.2], [0.5, 3.5, 0.5]], 0.13, t); for (const p of [[1.3, 3.8, 0.1], [-0.9, 3.5, 0], [0.5, 3.6, 0.5]]) k.add(new THREE.IcosahedronGeometry(0.42, 0), l, M(...p)); return k; },
  rock: () => { const k = new Kit(), c = "#9a8068"; k.add(new THREE.DodecahedronGeometry(1.2, 0), c, M(0, 0.4, 0, 0.3, 0.5, 0, 1.3, 0.7, 1)); k.add(new THREE.DodecahedronGeometry(0.7, 0), "#8a7058", M(1.1, 0.2, 0.4, 0.8)); return k; },
  darkrock: () => { const k = new Kit(); k.add(new THREE.DodecahedronGeometry(1.4, 0), "#3a3438", M(0, 0.5, 0, 0.3, 0.5, 0, 1.2, 0.8, 1)); return k; },
  redrock: () => { const k = new Kit(); k.add(new THREE.DodecahedronGeometry(2.2, 0), "#b05a32", M(0, 1.0, 0, 0.2, 0.4, 0, 1.4, 0.8, 1)); k.add(new THREE.DodecahedronGeometry(1.2, 0), "#c8703a", M(1.8, 0.4, 0.5, 0.8)); return k; },
  spire: () => { const k = new Kit(); k.cyl(1.0, 2.4, 14, "#b0562e", M(0, 7, 0), 6); k.cyl(1.3, 1.0, 2.2, "#c8703a", M(0, 15.1, 0), 6); k.cyl(2.4, 3.2, 3, "#9a4a28", M(0, 1.5, 0), 6); return k; },
  mesa: () => { const k = new Kit(); k.cyl(16, 22, 18, "#a85430", M(0, 9, 0), 7); k.cyl(16.5, 16, 1.6, "#c8703a", M(0, 18.6, 0), 7); return k; },
  deadtree: () => { const k = new Kit(), t = "#4a3a30"; k.path([[0, 0, 0], [0.1, 2.2, 0], [0.8, 3.6, 0.2]], 0.16, t); k.path([[0.1, 2.2, 0], [-0.9, 3.2, -0.1], [-1.2, 3.9, 0]], 0.1, t); k.path([[0.4, 2.9, 0.1], [0.3, 4.1, 0.5]], 0.07, t); return k; },
  skull: () => { const k = new Kit(); k.box(0.5, 0.35, 0.7, "#ece4d0", M(0, 0.18, 0)); for (const s of [-1, 1]) k.path([[s * 0.25, 0.3, -0.1], [s * 0.7, 0.45, -0.1], [s * 0.9, 0.8, -0.2]], 0.05, "#ece4d0"); k.add(new THREE.DodecahedronGeometry(0.6, 0), "#5a5048", M(0.9, 0.2, 0.6)); return k; },
  hellspire: () => { const k = new Kit(); k.cyl(0.4, 2.0, 11, "#2a0806", M(0, 5.5, 0), 5); k.cyl(0.2, 0.6, 3, "#3a0a08", M(1.2, 1.5, 0.4, 0, 0, 0.3), 5); return k; },
  flame: () => { const k = new Kit(); k.add(new THREE.ConeGeometry(0.7, 2.6, 6), "#ff6a10", M(0, 1.3, 0), true); k.add(new THREE.ConeGeometry(0.4, 1.8, 5), "#ffd040", M(0.1, 0.9, 0.1), true); k.add(new THREE.DodecahedronGeometry(0.9, 0), "#2a0806", M(0, 0.1, 0, 0, 0, 0, 1.3, 0.4, 1.3)); return k; },
  poppy: () => { const k = new Kit(0.15); for (let i = 0; i < 9; i++) { const x = rnd(-1.6, 1.6), z = rnd(-1.6, 1.6); k.tube([x, 0, z], [x, 0.4, z], 0.02, "#4a7a2a", 3); k.add(new THREE.ConeGeometry(0.14, 0.12, 5), i % 4 ? "#ff8a10" : "#ffb020", M(x, 0.45, z, Math.PI)); } k.add(new THREE.DodecahedronGeometry(1.1, 0), "#6a8a3a", M(0, 0, 0, 0, 0, 0, 1.6, 0.18, 1.6)); return k; },
  lupine: () => { const k = new Kit(0.15); for (let i = 0; i < 6; i++) { const x = rnd(-1.2, 1.2), z = rnd(-1.2, 1.2); k.add(new THREE.ConeGeometry(0.09, 0.55, 5), i % 3 ? "#7a4ad8" : "#a070f0", M(x, 0.42, z)); k.tube([x, 0, z], [x, 0.18, z], 0.03, "#4a7a2a", 3); } return k; },
  palm: () => { const k = new Kit(), t = "#8a6a48"; k.path([[0, 0, 0], [0.4, 3, 0], [1.2, 6, 0], [2.0, 8.2, 0]], 0.22, t); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; k.add(new THREE.ConeGeometry(0.35, 3.2, 3), i % 2 ? "#3a7a2a" : "#4a8a32", M(2.0 + Math.cos(a) * 1.3, 8.0, Math.sin(a) * 1.3, Math.sin(a) * 1.9, 0, -Math.cos(a) * 1.9, 1, 1, 0.25)); } return k; },
  pole: () => { const k = new Kit(); k.cyl(0.13, 0.16, 8, "#5a4028", M(0, 4, 0), 6); k.box(2.2, 0.15, 0.15, "#5a4028", M(0, 7.4, 0)); for (const x of [-0.9, 0, 0.9]) k.cyl(0.05, 0.05, 0.15, "#8ab0c0", M(x, 7.55, 0), 5); return k; },
  creosote: () => { const k = new Kit(0.15); for (let i = 0; i < 4; i++) k.add(new THREE.IcosahedronGeometry(0.55, 0), i % 2 ? "#6a7a3a" : "#5a6a30", M(rnd(-0.5, 0.5), 0.45, rnd(-0.5, 0.5), 0, 0, 0, 1, 0.8, 1)); return k; },
  agave: () => { const k = new Kit(0.1); for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.add(new THREE.ConeGeometry(0.16, 1.4, 3), "#6a9a8a", M(Math.cos(a) * 0.3, 0.5, Math.sin(a) * 0.3, Math.sin(a) * 0.8, 0, -Math.cos(a) * 0.8)); } return k; },
  ocotillo: () => { const k = new Kit(); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, l = rnd(3, 4.5); k.tube([0, 0, 0], [Math.cos(a) * 0.9, l, Math.sin(a) * 0.9], 0.05, "#5a5a3a", 4); k.add(new THREE.ConeGeometry(0.08, 0.35, 4), "#e83010", M(Math.cos(a) * 0.95, l + 0.1, Math.sin(a) * 0.95)); } return k; },
  hut: () => { const k = new Kit(); k.box(4, 2.6, 3.4, "#d8c8a8", M(0, 1.3, 0)); k.box(4.4, 0.2, 3.8, "#8a6a48", M(0, 2.7, 0, 0.05)); k.box(1, 1.9, 0.05, "#3a2a1a", M(0, 0.95, -1.72)); k.box(0.8, 0.7, 0.05, "#5a7a9a", M(1.2, 1.5, -1.72)); return k; },
};

// ---------- round 2: comical baggers, Panamerica Jesus, demon tortoises ----------
const BAG_WIVES = [
  { female: true, fat: true, hat: "none", hair: "#f0d878", bigHair: true, jacket: "#2a1a12", tee: "#e870a8", jeans: "#2a3a5a", skin: "#f0c0a0", shades: true },
  { female: true, fat: true, hat: "half", hc: "#e070b0", hair: "#c84a20", long: true, jacket: "#e8e0d0", tee: "#7a2a8a", jeans: "#1a1a20", skin: "#e8b090" },
  { female: true, fat: true, hat: "none", hair: "#c8c8d0", bigHair: true, jacket: "#5a2a6a", tee: "#40c0b0", jeans: "#3a4a6a", skin: "#d8a888", glasses: true },
  { female: true, fat: true, hat: "full", hc: "#8a3ad0", jacket: "#141414", tee: "#ffd040", jeans: "#5a6a88", skin: "#c89070" },
  { female: true, fat: true, hat: "none", hair: "#2a1a10", bigHair: true, jacket: "#a8281a", tee: "#f0f0f0", jeans: "#2a2a30", skin: "#a87050", shades: true },
];
// Chrome reflects a fake sky so the bagger bling actually shines.
function makeChromeMat() {
  const env = canvasTex(256, 128, (x) => {
    const g = x.createLinearGradient(0, 0, 0, 128);
    g.addColorStop(0, "#5a7ab8"); g.addColorStop(0.42, "#e8f0ff"); g.addColorStop(0.5, "#ffffff"); g.addColorStop(0.53, "#6a5a48"); g.addColorStop(1, "#1a1410");
    x.fillStyle = g; x.fillRect(0, 0, 256, 128);
    x.fillStyle = "rgba(255,255,255,.9)"; for (let i = 0; i < 6; i++) x.fillRect(i * 44 + 6, 40, 10, 16);
  });
  env.mapping = THREE.EquirectangularReflectionMapping;
  return new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 90, specular: 0xffffff, envMap: env, combine: THREE.MixOperation, reflectivity: 0.55 });
}
// the bagger's bling, added in makeBike
function baggerBling(k, pc) {
  for (const s of [-1, 1]) {
    k.path([[s * 0.18, 0.28, -0.3], [s * 0.42, 0.42, -0.38], [s * 0.42, 0.66, -0.42], [s * 0.2, 0.84, -0.44]], 0.026, CHROME); // front crash bar
    k.path([[s * 0.36, 0.32, 0.45], [s * 0.44, 0.42, 0.72], [s * 0.42, 0.52, 1.0]], 0.024, CHROME); // bag guard
    k.tube([s * 0.42, 0.5, -0.4], [s * 0.62, 0.5, -0.5], 0.02, CHROME); // highway pegs
    k.cyl(0.09, 0.07, 0.11, CHROME, M(s * 0.22, 0.66, -0.72, Math.PI / 2), 9); k.cyl(0.07, 0.07, 0.01, "#fff6c0", M(s * 0.22, 0.66, -0.78, Math.PI / 2), 9, true); // spotlights
    k.tube([s * 0.3, 1.2, -0.5], [s * 0.42, 1.46, -0.5], 0.012, CHROME); k.ball(0.065, CHROME, M(s * 0.44, 1.5, -0.5, 0, 0, 0, 1.3, 1, 0.5), 7, 5); // mirrors
    k.cyl(0.075, 0.05, 0.22, CHROME, M(s * 0.18, 0.34, 1.3, Math.PI / 2), 7); // fishtails
    k.box(0.02, 0.04, 0.5, CHROME, M(s * 0.365, 0.72, 0.72)); // bag trim
    k.tube([s * 0.18, 1.12, 1.3], [s * 0.2, 2.1, 1.42], 0.006, "#1a1a1a"); k.ball(0.025, "#e8e8e8", M(s * 0.2, 2.12, 1.42), 5, 4); // antenna whips
    for (let i = 0; i < 3; i++) k.box(0.05, 0.035, 0.035, "#ffa020", M(s * (0.12 + i * 0.09), 0.88, -0.45), true); // light bar
  }
  k.tube([-0.42, 0.66, -0.42], [0.42, 0.66, -0.42], 0.022, CHROME);
  k.box(0.5, 0.03, 0.42, CHROME, M(0, 1.15, 1.25)); for (const s of [-1, 1]) k.tube([s * 0.22, 1.15, 1.05], [s * 0.22, 1.24, 1.45], 0.014, CHROME); // tour pack rack
  k.box(0.46, 0.04, 0.02, CHROME, M(0, 0.82, 1.43)); k.box(0.64, 0.03, 0.03, CHROME, M(0, 1.22, -0.56, -0.3)); // trim
  k.ball(1, CHROME, M(0, 0.95, -0.72, 0, 0, 0, 0.13, 0.13, 0.05), 8, 5); // headlight ring
  k.box(0.3, 0.12, 0.34, "#1a1a1a", M(0, 0.98, 0.9)); // pillion pad
}
function makePanAm() { // a big orange adventure bike
  const k = new Kit(), g = new THREE.Group();
  const O = "#e8640c", A = "#9aa0a8";
  k.box(0.34, 0.34, 0.6, O, M(0, 0.95, -0.15)); k.box(0.3, 0.26, 0.5, "#1a1a1c", M(0, 0.62, 0.05)); k.box(0.24, 0.12, 0.62, "#1a1a1c", M(0, 1.12, 0.35, -0.05));
  k.box(0.36, 0.42, 0.06, "#a8c8d8", M(0, 1.5, -0.6, -0.35)); k.box(0.32, 0.3, 0.2, O, M(0, 1.22, -0.55, -0.3));
  for (const s of [-1, 1]) { k.box(0.16, 0.36, 0.48, A, M(s * 0.32, 0.72, 0.75)); k.tube([s * 0.08, 1.0, -0.5], [s * 0.08, 0.4, -1.0], 0.035, "#c8a030"); k.tube([s * 0.1, 1.38, -0.45], [s * 0.42, 1.42, -0.4], 0.018, BLACK); k.tube([s * 0.2, 0.32, -0.3], [s * 0.36, 0.7, -0.4], 0.02, BLACK); }
  k.box(0.46, 0.34, 0.4, A, M(0, 1.2, 0.95)); k.cyl(0.07, 0.06, 0.5, A, M(0.2, 0.55, 0.85, Math.PI / 2), 7);
  k.cyl(0.08, 0.08, 0.01, "#fff6c0", M(0, 1.18, -0.68, Math.PI / 2), 8, true);
  g.add(k.build());
  const wf = wheel(0.4, 0.07, "spoke"); wf.position.set(0, 0.4, -1.0); const wr = wheel(0.38, 0.08, "spoke"); wr.position.set(0, 0.38, 0.95); g.add(wf, wr);
  return g;
}
const JESUS_LOOK = { hat: "none", hair: "#4a2a12", long: true, beard: "#4a2a12", bigBeard: true, jacket: "#f2eee4", jeans: "#f2eee4", tee: "#c8301a", skin: "#c8946a", boots: "#7a4a22" };
// Panamerica Jesus, standing (waving a wrench) or flying in with arms out
function makeJesus(fly) {
  const k = new Kit(), arm = new Kit(), L = JESUS_LOOK, g = new THREE.Group();
  k.cyl(0.2, 0.36, 1.0, L.jacket, M(0, 0.55, 0), 8); // robe skirt
  k.box(0.4, 0.56, 0.24, L.jacket, M(0, 1.2, 0)); k.box(0.08, 0.6, 0.02, L.tee, M(0.08, 1.15, -0.125, 0, 0, 0.5)); // sash
  k.box(0.1, 0.06, 0.24, L.boots, M(-0.1, 0.04, -0.04)); k.box(0.1, 0.06, 0.24, L.boots, M(0.1, 0.04, -0.04));
  addHead(k, L, 0, 1.64, 0);
  k.add(new THREE.TorusGeometry(0.2, 0.025, 4, 16), "#ffe070", M(0, 1.92, 0.08, Math.PI / 2 - 0.25), true); // halo
  if (fly) {
    for (const s of [-1, 1]) { k.tube([s * 0.2, 1.44, 0], [s * 0.72, 1.58, 0.05], 0.06, L.jacket); k.box(0.08, 0.08, 0.08, L.skin, M(s * 0.78, 1.6, 0.05)); }
    for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; k.box(0.04, 0.9, 0.01, "#fff4c0", M(Math.cos(a) * 0.55, 1.2 + Math.sin(a) * 0.55, 0.3, 0, 0, a + Math.PI / 2), true); }
  } else {
    k.tube([-0.2, 1.44, 0], [-0.28, 0.98, 0.02], 0.06, L.jacket);
    arm.tube([0, 0, 0], [0.1, 0.5, -0.05], 0.06, L.jacket); arm.box(0.08, 0.08, 0.08, L.skin, M(0.1, 0.55, -0.05)); arm.box(0.04, 0.32, 0.03, "#b8b8c0", M(0.12, 0.72, -0.05));
  }
  g.add(k.build());
  if (!fly) { const a = arm.build(); a.position.set(0.2, 1.44, 0); g.add(a); g.userData.arm = a; }
  return g;
}
function makeDemonTort() {
  const k = new Kit(), g = new THREE.Group(), body = new THREE.Group(), SH = "#5a1610";
  k.add(new THREE.SphereGeometry(0.62, 9, 5, 0, TAU, 0, Math.PI / 2), SH, M(0, 0.18, 0, 0, 0, 0, 1, 0.8, 1.25));
  k.cyl(0.66, 0.7, 0.12, "#8a2a10", M(0, 0.16, 0, 0, 0, 0), 10);
  for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; k.add(new THREE.ConeGeometry(0.07, 0.34, 4), "#d8c8a0", M(Math.cos(a) * 0.38, 0.56, Math.sin(a) * 0.5, Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5)); }
  k.add(new THREE.ConeGeometry(0.09, 0.42, 4), "#d8c8a0", M(0, 0.85, 0));
  for (let i = 0; i < 8; i++) k.box(0.55, 0.03, 0.04, "#ff6a10", M(rnd(-0.2, 0.2), 0.42 + rnd(-0.05, 0.08), rnd(-0.45, 0.45), 0, rnd(0, 3), 0.3), true); // lava cracks
  k.add(new THREE.ConeGeometry(0.08, 0.3, 4), SH, M(0, 0.15, 0.85, -Math.PI / 2));
  body.add(k.build()); g.add(body);
  // four legs on hip pivots so they can walk, paw and stomp
  const legs = [];
  for (const z of [-0.4, 0.4]) for (const sd of [-1, 1]) {
    const lk = new Kit(); lk.box(0.17, 0.27, 0.17, "#3a1a12", M(0, -0.11, 0)); lk.add(new THREE.ConeGeometry(0.05, 0.14, 3), "#d8c8a0", M(sd * 0.04, -0.22, -0.1, Math.PI / 2));
    const lg = lk.build(); lg.position.set(sd * 0.52, 0.19, z); body.add(lg); legs.push(lg);
  }
  // head on a neck, pointing -z, with a jaw that opens
  const hk = new Kit(), jk = new Kit();
  hk.tube([0, 0, 0], [0, 0.22, -0.3], 0.1, "#3a1a12");
  hk.box(0.26, 0.14, 0.34, "#4a1a10", M(0, 0.29, -0.44));
  hk.box(0.16, 0.08, 0.04, "#ff2a10", M(0, 0.19, -0.58), true); // mouth glow
  for (const sd of [-1, 1]) { hk.box(0.08, 0.07, 0.04, "#ffe020", M(sd * 0.08, 0.33, -0.61), true); hk.add(new THREE.ConeGeometry(0.035, 0.22, 4), "#e8d8a0", M(sd * 0.12, 0.42, -0.38, -0.5, 0, sd * -0.5)); }
  for (let i = 0; i < 4; i++) hk.add(new THREE.ConeGeometry(0.014, 0.06, 3), "#ffffff", M(-0.08 + i * 0.054, 0.2, -0.6, Math.PI));
  jk.box(0.22, 0.06, 0.3, "#2a0806", M(0, -0.03, -0.15));
  for (let i = 0; i < 3; i++) jk.add(new THREE.ConeGeometry(0.014, 0.06, 3), "#ffffff", M(-0.06 + i * 0.06, 0.02, -0.27));
  const h = hk.build(), jaw = jk.build(); jaw.position.set(0, 0.22, -0.3); h.add(jaw);
  h.position.set(0, 0.28, -0.6); body.add(h);
  Object.assign(g.userData, { head: h, jaw, body, legs });
  return g;
}

function makeDesertTort(sepLegs) {
  const k = new Kit(), hk = new Kit(), g = new THREE.Group();
  k.add(new THREE.SphereGeometry(0.34, 10, 6, 0, TAU, 0, Math.PI / 2), "#4a361c", M(0, 0.07, 0, 0, 0, 0, 1, 1.0, 1.2));
  for (let i = 0; i < 6; i++) { const a = (i + 0.5) / 6 * TAU, c = Math.cos(a), sn = Math.sin(a); k.box(0.17, 0.035, 0.17, "#d8b468", M(c * 0.235, 0.3, sn * 0.285, sn * 0.75, 0, -c * 0.75)); }
  k.box(0.19, 0.04, 0.22, "#e0c070", M(0, 0.405, 0));
  for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; k.box(0.1, 0.06, 0.03, "#c09a54", M(Math.cos(a) * 0.335, 0.12, Math.sin(a) * 0.40, 0, -a + Math.PI / 2, 0)); }
  k.cyl(0.35, 0.36, 0.05, "#2e2214", M(0, 0.07, 0), 10);
  if (!sepLegs) for (const sx of [-1, 1]) for (const z of [-0.22, 0.22]) k.box(0.09, 0.1, 0.11, "#8a7a58", M(sx * 0.27, 0.04, z));
  else { g.userData.legs = []; for (const sx of [-1, 1]) for (const z of [-0.22, 0.22]) { const lk = new Kit(); lk.box(0.09, 0.13, 0.11, "#8a7a58", M(sx * 0.03, -0.05, 0)); lk.box(0.1, 0.03, 0.13, "#6a5a40", M(sx * 0.035, -0.11, -0.01)); const lg = lk.build(), pv = new THREE.Group(); pv.position.set(sx * 0.25, 0.09, z); pv.add(lg); pv.userData.sx = sx; pv.userData.z = z; g.add(pv); g.userData.legs.push(pv); } }
  hk.tube([0, 0, 0], [0, 0.08, -0.15], 0.055, "#a8946a"); hk.box(0.15, 0.12, 0.19, "#a8946a", M(0, 0.1, -0.22));
  for (const sx of [-1, 1]) { hk.box(0.035, 0.035, 0.012, "#f0e8d0", M(sx * 0.05, 0.135, -0.312)); hk.box(0.018, 0.018, 0.01, "#120c04", M(sx * 0.05, 0.135, -0.32)); }
  hk.box(0.1, 0.014, 0.01, "#3a2a18", M(0, 0.07, -0.316));
  g.add(k.build()); const h = hk.build(); h.position.set(0, 0.1, -0.38); g.add(h); g.userData.head = h;
  return g;
}

// ---------- the run: 18 levels, same titles as the 32-bit version ----------
const LEVELS = 15, BAJA = 16, FINAL = 18, BOSS = 13, CHASE = 14, PEACE = 15, WAR_LEVEL = 8, PAN_LEVEL = 10;
const TITLES = [null, "Sunrise on Speed", "Born Too Loose", "When the Loctite Runs Dry", "Idle Hands Are the Hogcranker's Plaything", "Fuck a Knuck", "Jerry Springer",
  "Mama Barely Tried", "Satan's Sissybar", "Rigid Rear, Rough Road", "Did I Tighten My Axle Nut?", "...That Noise Is Back", "Bad Moon Over Barstow",
  "The Devil's Road", "Stars and Stripes Forever", "Superbloom", "Hold Fast", "Run What You Brung", "Cheap Tacos, Cold Beer"];
const SUBS = [null, "The sun comes up. So do you.", "Biketokers posted up. Link in bio.", "The pigs are up. So is the coffee.", "Baggers drifting. Keep your line.", "High noon. The tar is soft.",
  "Gas stop ahead. Somebody's watching.", "Red rock afternoon. Keep it pinned.", "Gas just doubled. Earn it back.", "No suspension. No mercy.", "A guy on the shoulder is waving a wrench.",
  "Dusk. The desert gets loud.", "The moon is the wrong color.", "He throws fire. Keep riding.", "The pig is on your tail.", "Nothing can hurt you here.",
  "The border. Then the dirt.", "Burros don't move for anybody.", "The road runs out at the sea."];
// time of day / palette per level
const PAL = {
  dawn:   { top: "#3a4a8a", hor: "#ffb070", fog: "#e8a878", fn: 70, ff: 420, sun: "#ffc890", si: 0.85, el: 0.12, az: 0.35, hs: "#ffd8b0", hg: "#6a4a3a", hi: 0.75, sand: "#d0a070", far: "#b08060", road: "#4a4648", sh: "#b89068", mtn: "#8a6a8a", night: 0 },
  morn:   { top: "#4a8ad8", hor: "#d8e8f0", fog: "#d0dce0", fn: 90, ff: 460, sun: "#fff0d0", si: 0.9, el: 0.45, az: 0.2, hs: "#e0f0ff", hg: "#8a6a48", hi: 0.75, sand: "#dcbc84", far: "#c0a888", road: "#4c4a4c", sh: "#c8a878", mtn: "#8a8aa8", night: 0 },
  noon:   { top: "#2a6ad0", hor: "#c8e0f0", fog: "#d8e4e8", fn: 90, ff: 470, sun: "#ffffff", si: 0.95, el: 1.1, az: 0, hs: "#ffffff", hg: "#9a7a50", hi: 0.8, sand: "#e4c890", far: "#c8b090", road: "#504c4e", sh: "#d0b080", mtn: "#9a98b0", night: 0 },
  after:  { top: "#3a6ac0", hor: "#f0d8b0", fog: "#e8d0b0", fn: 80, ff: 440, sun: "#ffe0b0", si: 0.9, el: 0.5, az: -0.4, hs: "#fff0d8", hg: "#8a5a38", hi: 0.75, sand: "#d8a870", far: "#b88860", road: "#4a4446", sh: "#c89868", mtn: "#a07a7a", night: 0 },
  red:    { top: "#4a5aa8", hor: "#ffa060", fog: "#e89868", fn: 80, ff: 430, sun: "#ffb070", si: 0.95, el: 0.3, az: -0.5, hs: "#ffd0a0", hg: "#7a3a20", hi: 0.75, sand: "#c86a3a", far: "#a85430", road: "#4a4044", sh: "#b8683a", mtn: "#8a4a5a", night: 0, biome: "red" },
  dusk:   { top: "#2a2a6a", hor: "#ff7a50", fog: "#a8586a", fn: 50, ff: 330, sun: "#ff8a50", si: 0.6, el: 0.05, az: -0.6, hs: "#ffa080", hg: "#3a2a3a", hi: 0.6, sand: "#9a6050", far: "#6a4050", road: "#3a3638", sh: "#8a5a48", mtn: "#4a2a4a", night: 0.4 },
  night:  { top: "#04061a", hor: "#1a2a4a", fog: "#0e1426", fn: 25, ff: 240, sun: "#8aa0d0", si: 0.35, el: 0.7, az: 0.5, hs: "#4a5a8a", hg: "#101018", hi: 0.45, sand: "#4a4a5a", far: "#2a2a3a", road: "#2a2a30", sh: "#3a3a44", mtn: "#141a2a", night: 1, moon: "#f0f0e0" },
  badmoon:{ top: "#0a1008", hor: "#3a4a1a", fog: "#1a2410", fn: 25, ff: 230, sun: "#c8e080", si: 0.4, el: 0.7, az: -0.3, hs: "#6a8a3a", hg: "#101008", hi: 0.45, sand: "#4a4a32", far: "#2a2a1a", road: "#2a2a26", sh: "#3a3a2a", mtn: "#1a2410", night: 1, moon: "#c8ff60" },
  hell:   { top: "#1a0202", hor: "#c82a08", fog: "#6a1004", fn: 30, ff: 300, sun: "#ff6a20", si: 0.8, el: 0.25, az: 0, hs: "#ff6a3a", hg: "#2a0404", hi: 0.65, sand: "#4a1008", far: "#3a0804", road: "#2a1816", sh: "#5a1a0a", mtn: "#2a0402", night: 0.5, biome: "hell" },
  chase:  { top: "#3a4aa0", hor: "#ffc890", fog: "#e0b898", fn: 70, ff: 420, sun: "#ffd8a0", si: 0.85, el: 0.15, az: 0.4, hs: "#ffe0c0", hg: "#6a4a3a", hi: 0.75, sand: "#c8a070", far: "#a88060", road: "#4a4648", sh: "#b89068", mtn: "#8a6a8a", night: 0 },
  bloom:  { top: "#3a8ae0", hor: "#e0f0ff", fog: "#e0ecf0", fn: 90, ff: 470, sun: "#fff8e0", si: 0.95, el: 0.6, az: 0.2, hs: "#ffffff", hg: "#7a8a4a", hi: 0.8, sand: "#b8b070", far: "#9aa060", road: "#4e4c4e", sh: "#b0a070", mtn: "#7a9ab8", night: 0, biome: "bloom" },
  baja:   { top: "#2a7ae0", hor: "#f0e8c8", fog: "#f0e0c0", fn: 80, ff: 440, sun: "#fff4d0", si: 0.95, el: 0.9, az: 0.1, hs: "#ffffff", hg: "#a07a48", hi: 0.8, sand: "#d8b478", far: "#b89868", road: "#6a5a48", sh: "#c8a070", mtn: "#a08a78", night: 0, biome: "baja" },
  coast:  { top: "#3a4aa0", hor: "#ffb880", fog: "#f0b890", fn: 80, ff: 440, sun: "#ffc070", si: 0.85, el: 0.08, az: -1.2, hs: "#ffd8b0", hg: "#7a5a48", hi: 0.75, sand: "#e0c090", far: "#c0a080", road: "#5a5048", sh: "#d0b080", mtn: "#7a6a8a", night: 0, biome: "coast" },
};
const LVPAL = [null, "dawn", "dawn", "morn", "morn", "noon", "noon", "red", "after", "red", "dusk", "night", "badmoon", "hell", "chase", "bloom", "baja", "baja", "coast"];
const DECO = {
  dawn: [["joshua", 5], ["creosote", 8], ["rock", 3], ["cactus", 2], ["skull", 0.5]], morn: [["joshua", 5], ["creosote", 8], ["cactus", 3], ["rock", 3]],
  noon: [["cactus", 5], ["creosote", 8], ["joshua", 3], ["rock", 3], ["ocotillo", 2]], after: [["cactus", 4], ["ocotillo", 3], ["creosote", 7], ["rock", 3], ["skull", 0.5]],
  red: [["redrock", 4], ["spire", 2], ["creosote", 6], ["mesa", 0.5]], dusk: [["redrock", 3], ["spire", 2], ["joshua", 3], ["creosote", 5]],
  night: [["joshua", 5], ["deadtree", 3], ["darkrock", 3], ["creosote", 4]], badmoon: [["deadtree", 5], ["darkrock", 4], ["skull", 2], ["joshua", 2]],
  hell: [["hellspire", 4], ["flame", 4], ["skull", 2], ["deadtree", 2]], chase: [["joshua", 4], ["creosote", 8], ["cactus", 3], ["rock", 3]],
  bloom: [["poppy", 14], ["lupine", 7], ["joshua", 3], ["creosote", 3]], baja: [["cactus", 5], ["agave", 5], ["ocotillo", 3], ["creosote", 4], ["hut", 0.3]],
  coast: [["palm", 6], ["agave", 4], ["rock", 2], ["hut", 0.3]],
};
const BOARDS = {
  dawn: [["LAST GAS", "80 MILES"], ["ROCK SHOP"]], morn: [["DATE SHAKES", "NEXT EXIT"], ["CACTUS MOTEL"]], noon: [["CHEAP TACOS"], ["ROCK SHOP"], ["LAST GAS", "80 MILES"]],
  after: [["DATE SHAKES", "NEXT EXIT"], ["CACTUS MOTEL"]], red: [["TRADING POST"]], dusk: [["CACTUS MOTEL", "VACANCY"]], night: [["OPEN 24 HRS"]], chase: [["SLOW DOWN"]],
  bloom: [["WILDFLOWERS", "NEXT 20 MI"]], baja: [["LLANTERA"], ["TACOS"], ["CERVEZA FRIA"]], coast: [["MARISCOS"], ["TACOS DE PESCADO"]],
};
const R_HW = 7.6; // road half width (four lanes, two each way)
const lanesOf = d => d.baja ? [-d.R / 2, d.R / 2] : [-d.R * 0.74, -d.R * 0.25, d.R * 0.25, d.R * 0.74];
const homeX = d => d.baja ? d.R / 2 : d.R * 0.25;
const gasPrice = n => (5.76 + 0.04 * n) * (n >= WAR_LEVEL ? 2 : 1);
function levelDef(n) {
  const kind = n === BOSS ? "boss" : n === CHASE ? "chase" : n === PEACE ? "peace" : n === FINAL ? "final" : n >= BAJA ? "baja" : "ride";
  const pal = LVPAL[n], cruise = n > LEVELS ? 31 + (n - BAJA) : n === PEACE ? 26 : 26 + 0.75 * (n - 1);
  const dur = kind === "boss" ? 75 : kind === "chase" ? 52 : kind === "peace" ? 40 : kind === "final" ? 42 : 38;
  const song = kind === "boss" ? "hell" : kind === "chase" ? "chase" : kind === "peace" ? "peace" : kind === "final" ? "final" : kind === "baja" ? "baja" : pal === "night" || pal === "badmoon" ? "night" : n <= 2 ? "desert" : "ride";
  return { n, kind, pal, P: PAL[pal], cruise, dur, len: cruise * dur * 1.06, song, name: TITLES[n], sub: SUBS[n], deco: DECO[pal], boards: BOARDS[pal] || [],
    curve: kind === "peace" ? 2 : kind === "baja" || kind === "final" ? 4.5 : 2 + Math.min(4, n * 0.3), hill: kind === "boss" ? 10 : kind === "final" ? 3 : 5 + Math.min(6, n * 0.4),
    poles: ["noon", "night", "chase", "after", "morn", "dawn", "red", "dusk", "badmoon"].includes(pal), fence: ["dawn", "morn", "noon", "after", "red", "dusk", "night", "chase"].includes(pal), baja: n >= BAJA, R: n >= BAJA ? 3.9 : R_HW };
}

// ---------- renderer / scene ----------
let _cloudMat = null; const CLOUD_MAT = () => _cloudMat || (_cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false }));
let mtnNear;
let renderer, scene, camera, hemi, sun, headlight, skyMesh, sunSpr, moonSpr, stars, mtnRing, groundPlane, ocean, world = null, glowTex, blobTex;
const RES = PHONE ? { w: 720, h: 405 } : { w: 854, h: 480 };
function initGL() {
  const cv = $("gl");
  renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: false, powerPreference: "high-performance" });
  renderer.setPixelRatio(1); renderer.setSize(RES.w, RES.h, false);
  scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xd0d0d0, 80, 450);
  camera = new THREE.PerspectiveCamera(62, RES.w / RES.h, 0.1, 3000);
  hemi = new THREE.HemisphereLight(0xffffff, 0x8a6a48, 0.75); scene.add(hemi);
  sun = new THREE.DirectionalLight(0xffffff, 0.9); scene.add(sun); scene.add(sun.target);
  headlight = new THREE.SpotLight(0xfff0c8, 0, 110, 0.42, 0.5, 1.2); scene.add(headlight); scene.add(headlight.target);
  MAT.ground = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 0, specular: 0x000000 }); MAT.chrome = makeChromeMat();
  glowTex = GLOWT(); blobTex = BLOB();
  const sg = new THREE.SphereGeometry(1500, 48, 24); sg.setAttribute("color", new THREE.BufferAttribute(new Float32Array(sg.attributes.position.count * 3), 3));
  skyMesh = new THREE.Mesh(sg, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); skyMesh.renderOrder = -10; scene.add(skyMesh);
  const sunTex = canvasTex(128, 128, x => { const g = x.createRadialGradient(64, 64, 4, 64, 64, 63); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.25, "rgba(255,255,255,.95)"); g.addColorStop(0.32, "rgba(255,255,255,.35)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); });
  sunSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: sunTex, fog: false, depthWrite: false, transparent: true })); sunSpr.scale.set(260, 260, 1); sunSpr.renderOrder = -9; scene.add(sunSpr);
  const moonTex = canvasTex(128, 128, x => { const g = x.createRadialGradient(64, 64, 2, 64, 64, 63); g.addColorStop(0, "rgba(255,255,255,1)"); g.addColorStop(0.3, "rgba(255,255,255,1)"); g.addColorStop(0.36, "rgba(255,255,255,.25)"); g.addColorStop(1, "rgba(255,255,255,0)"); x.fillStyle = g; x.fillRect(0, 0, 128, 128); x.fillStyle = "rgba(0,0,0,.12)"; [[52, 54, 9], [74, 70, 7], [60, 78, 5]].forEach(([a, b, r]) => { x.beginPath(); x.arc(a, b, r, 0, TAU); x.fill(); }); });
  moonSpr = new THREE.Sprite(new THREE.SpriteMaterial({ map: moonTex, fog: false, depthWrite: false, transparent: true })); moonSpr.scale.set(170, 170, 1); moonSpr.renderOrder = -9; scene.add(moonSpr);
  const sp = new Float32Array(900 * 3); for (let i = 0; i < 900; i++) { const a = Math.random() * TAU, e = Math.random() * 1.2 + 0.05, r = 1400; sp[i * 3] = Math.cos(a) * Math.cos(e) * r; sp[i * 3 + 1] = Math.sin(e) * r; sp[i * 3 + 2] = Math.sin(a) * Math.cos(e) * r; }
  const stg = new THREE.BufferGeometry(); stg.setAttribute("position", new THREE.BufferAttribute(sp, 3));
  stars = new THREE.Points(stg, new THREE.PointsMaterial({ color: 0xffffff, size: 2, sizeAttenuation: false, fog: false, transparent: true, depthWrite: false })); stars.renderOrder = -9; scene.add(stars);
  // far mountains ring
  const mk = new Kit(0.1);
  for (let i = 0; i < 46; i++) { const a = i / 46 * TAU + rnd(-0.03, 0.03), r = 1100, h = rnd(60, 190), w = rnd(90, 200); mk.add(new THREE.ConeGeometry(w, h, 4), "#ffffff", M(Math.cos(a) * r, h / 2 - 25, Math.sin(a) * r, 0, rnd(0, 3), 0)); }
  mtnRing = new THREE.Mesh(mk.geo(), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, color: 0xffffff })); mtnRing.renderOrder = -8; scene.add(mtnRing);
  // nearer ridge line: one continuous jagged range all the way round, with faces that catch the sun
  { const N = 360, rows = [[0, 0, -30], [0.45, 18, 0.55], [1, 46, 1]], pos = [], ph = rnd(0, 99);
    const hgt = a => { const u = a / TAU * 24; let h = fbm(u + ph, 3.1) * 1.0 + fbm(u * 3.3 + ph, 7.7) * 0.35 + Math.abs(Math.sin(u * 0.9 + ph)) * 0.5; return 12 + Math.pow(Math.max(0, h - 0.45), 1.6) * 150; };
    const vtx = (a, row) => { const [, inR, yy] = row, h = hgt(a), r = 980 + fbm(a * 9, 1.3) * 60 - inR * (h / 120); return [Math.cos(a) * r, yy < 0 ? yy : h * yy - 20, Math.sin(a) * r]; };
    for (let i = 0; i < N; i++) { const a0 = i / N * TAU, a1 = (i + 1) / N * TAU; for (let rI = 0; rI < rows.length - 1; rI++) { const p00 = vtx(a0, rows[rI]), p10 = vtx(a1, rows[rI]), p01 = vtx(a0, rows[rI + 1]), p11 = vtx(a1, rows[rI + 1]); pos.push(...p00, ...p01, ...p10, ...p10, ...p01, ...p11); } }
    const ng = new THREE.BufferGeometry(); ng.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); ng.setAttribute("color", new THREE.Float32BufferAttribute(new Float32Array(pos.length), 3)); ng.computeVertexNormals();
    mtnNear = new THREE.Mesh(ng, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, color: 0xffffff, side: THREE.DoubleSide })); mtnNear.renderOrder = -7; scene.add(mtnNear); }
  groundPlane = new THREE.Mesh(new THREE.CircleGeometry(2600, 24), new THREE.MeshBasicMaterial({ color: 0x8a7050 })); groundPlane.rotation.x = -Math.PI / 2; scene.add(groundPlane);
  ocean = new THREE.Mesh(new THREE.CircleGeometry(2600, 32), new THREE.MeshPhongMaterial({ color: 0x2a5a8a, shininess: 60, specular: 0x8899aa })); ocean.rotation.x = -Math.PI / 2; ocean.visible = false; scene.add(ocean);
  initLook();
}
function setSky(P) {
  const top = new THREE.Color(P.top), hor = new THREE.Color(P.hor), g = skyMesh.geometry, pos = g.attributes.position, c = g.attributes.color;
  { const el = P.el, az = P.az; world.sunDir = V3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize(); }
  const sd = world.sunDir, scol = new THREE.Color(P.moon || P.sun), fogc = new THREE.Color(P.fog), warm = hor.clone().lerp(scol, 0.35), vv = new THREE.Vector3();
  const glowK = P.biome === "hell" ? 0.2 : P.moon ? 0.25 : 0.75;
  for (let i = 0; i < pos.count; i++) {
    vv.set(pos.getX(i), pos.getY(i), pos.getZ(i)).normalize(); const y = vv.y, t = clamp(y * 2.2, 0, 1);
    const cc = y < 0 ? fogc.clone() : hor.clone().lerp(top, Math.pow(t, 0.7));
    const dd = Math.max(0, vv.dot(sd)), hz = Math.max(0, 1 - Math.abs(y) * 7);
    if (y >= -0.02) { cc.lerp(warm, Math.pow(dd, 3) * hz * 0.6 * glowK); cc.lerp(scol, Math.pow(dd, 24) * 0.55 * glowK); cc.multiplyScalar(1 + Math.pow(dd, 6) * 0.25 * glowK); }
    if (y < 0.06 && y > -0.03) cc.lerp(fogc, 0.4 * (1 - Math.abs(y - 0.015) / 0.045));
    c.setXYZ(i, cc.r, cc.g, cc.b);
  }
  c.needsUpdate = true;
  scene.fog.color.set(P.fog); scene.fog.near = P.fn; scene.fog.far = P.ff;
  hemi.color.set(P.hs); hemi.groundColor.set(P.hg); hemi.intensity = P.hi * (P.night >= 1 ? 1.0 : 0.8); sun.color.set(P.sun); sun.intensity = P.si * (P.night >= 1 ? 1.2 : 1.3);
  const el = P.el, az = P.az; world.sunDir = V3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize();
  sunSpr.material.color.set(P.sun); sunSpr.visible = !P.night || P.night < 1; sunSpr.visible = !P.moon;
  moonSpr.visible = !!P.moon; if (P.moon) moonSpr.material.color.set(P.moon);
  stars.visible = P.night >= 0.4; stars.material.opacity = P.night >= 1 ? 1 : 0.5;
  shadeRing(mtnRing, new THREE.Color(P.mtn).lerp(new THREE.Color(P.fog), 0.55), P); shadeRing(mtnNear, new THREE.Color(P.mtn).lerp(new THREE.Color(P.fog), 0.3).multiplyScalar(0.88), P);
  groundPlane.material.color.set(new THREE.Color(P.far).lerp(new THREE.Color(P.fog), 0.5));
}

function shadeRing(mesh, base, P) {
  const g = mesh.geometry, cp = g.attributes.color, nm = g.attributes.normal, ps = g.attributes.position, sd = world.sunDir, fog = new THREE.Color(P.fog), lit = new THREE.Color(P.sun), tmp = new THREE.Color();
  const dark = P.night >= 1 ? 0.35 : 0.55;
  for (let i = 0; i < cp.count; i++) {
    const nd = nm.getX(i) * sd.x + nm.getY(i) * sd.y * 0.3 + nm.getZ(i) * sd.z, k = dark + (1 - dark) * clamp(nd * 0.8 + 0.35, 0, 1);
    const hgt = clamp(ps.getY(i) / 150, 0, 1), j = 0.92 + hash2(i / 3 | 0, 11) * 0.16;
    tmp.copy(base).multiplyScalar(k * j).lerp(lit.clone().multiplyScalar(0.6), clamp(nd, 0, 1) * 0.12).lerp(fog, (1 - hgt) * 0.35);
    cp.setXYZ(i, tmp.r, tmp.g, tmp.b);
  }
  cp.needsUpdate = true;
}
// ---------- track: a bounded-heading ribbon (it can never loop back over itself) ----------
const D = 4, S0 = -240;
function buildTrack(def) {
  const N = Math.ceil((def.len + 900 - S0) / D) + 2, A = def.curve * 0.12, H = def.hill;
  const p = [Math.random() * TAU, Math.random() * TAU, Math.random() * TAU, Math.random() * TAU];
  const y0 = A * (Math.sin(p[0]) * 0.7 + Math.sin(p[1]) * 0.3);
  const yawF = s => A * (Math.sin(s / 150 + p[0]) * 0.7 + Math.sin(s / 55 + p[1]) * 0.3) - y0;
  const hyF = s => H * (Math.sin(s / 110 + p[2]) * 0.8 + Math.sin(s / 37 + p[3]) * 0.2);
  const px = new Float32Array(N), py = new Float32Array(N), pz = new Float32Array(N), yaw = new Float32Array(N), k = new Float32Array(N);
  // integrate from s=0 both ways so s=0 sits at the origin
  const i0 = Math.round(-S0 / D);
  for (let i = i0; i < N; i++) { const s = S0 + i * D; yaw[i] = yawF(s); py[i] = hyF(s) - hyF(0); if (i > i0) { const a = yaw[i - 1]; px[i] = px[i - 1] + Math.sin(a) * D; pz[i] = pz[i - 1] - Math.cos(a) * D; } }
  for (let i = i0 - 1; i >= 0; i--) { const s = S0 + i * D; yaw[i] = yawF(s); py[i] = hyF(s) - hyF(0); const a = yaw[i]; px[i] = px[i + 1] - Math.sin(a) * D; pz[i] = pz[i + 1] + Math.cos(a) * D; }
  for (let i = 0; i < N; i++) { const a = yaw[Math.max(0, i - 1)], b = yaw[Math.min(N - 1, i + 1)]; k[i] = (b - a) / (2 * D); }
  const ext = new Float32Array(N * 2);
  for (let i = 0; i < N; i++) { let km = 0; for (let j = Math.max(0, i - 14); j < Math.min(N, i + 15); j++) km = Math.max(km, Math.abs(k[j])); const lim = km > 1e-5 ? 0.8 / km : 9999; const right = k[i] >= 0; ext[i * 2] = right ? 9999 : lim; ext[i * 2 + 1] = right ? lim : 9999; if (km > 1e-5) { ext[i * 2] = Math.min(ext[i * 2], 0.8 / km); ext[i * 2 + 1] = Math.min(ext[i * 2 + 1], 0.8 / km); } }
  const T = { N, px, py, pz, yaw, k, ext, def,
    idx(s) { const f = (s - S0) / D; const i = clamp(Math.floor(f), 0, N - 2); return [i, clamp(f - i, 0, 1)]; },
    at(s, x, h, out) { const [i, f] = this.idx(s), a = lerp(yaw[i], yaw[i + 1], f), cx = lerp(px[i], px[i + 1], f), cy = lerp(py[i], py[i + 1], f), cz = lerp(pz[i], pz[i + 1], f); return (out || new THREE.Vector3()).set(cx + Math.cos(a) * x, cy + h, cz + Math.sin(a) * x); },
    yawAt(s) { const [i, f] = this.idx(s); return lerp(yaw[i], yaw[i + 1], f); },
    kAt(s) { const [i, f] = this.idx(s); return lerp(k[i], k[i + 1], f); },
    pitchAt(s) { const [i] = this.idx(s); return Math.atan2(py[i + 1] - py[i], D); },
    yAt(s) { const [i, f] = this.idx(s); return lerp(py[i], py[i + 1], f); },
  };
  return T;
}
// terrain height beside the road
function terrainH(T, i, x, def) {
  const s = S0 + i * D, d = Math.abs(x) - def.R - 2.6, base = T.py[i] - 0.18;
  if (d <= 0) return base - Math.max(0, Math.abs(x) - def.R) * 0.06;
  const P = def.P, amp = Math.pow(Math.min(1, d / 70), 1.4) * (P.biome === "red" ? 46 : P.biome === "bloom" ? 12 : P.biome === "coast" ? 10 : P.biome === "hell" ? 30 : 24);
  let n = fbm(s * 0.006 + (x > 0 ? 40 : 0), Math.abs(x) * 0.012);
  let h = base - d * 0.02 + amp * (n * 1.5 - 0.45);
  if (P.biome === "red" && d > 50) h = base + Math.floor((h - base) / 9) * 9;
  if (P.biome === "coast" && x < 0) h = base - Math.min(16, d * 0.35) - 2;
  return h;
}
const COLS = [0, 2.6, 6, 11, 18, 30, 48, 75, 115, 170, 250, 340];
function faceUp(pos, col) {
  for (let i = 0; i < pos.length; i += 9) {
    const ax = pos[i + 3] - pos[i], az = pos[i + 5] - pos[i + 2], bx = pos[i + 6] - pos[i], bz = pos[i + 8] - pos[i + 2];
    if (az * bx - ax * bz < 0) for (let k = 0; k < 3; k++) { const t = pos[i + 3 + k]; pos[i + 3 + k] = pos[i + 6 + k]; pos[i + 6 + k] = t; const u = col[i + 3 + k]; col[i + 3 + k] = col[i + 6 + k]; col[i + 6 + k] = u; }
  }
}
function buildWorld(def) {
  if (world) disposeWorld();
  const T = buildTrack(def), P = def.P;
  world = { T, def, group: new THREE.Group(), sunDir: V3(0, 1, 0) };
  scene.add(world.group); setSky(P);
  // --- road ribbon ---
  const R = def.R, road = new THREE.Color(P.road), sh = new THREE.Color(P.sh), white = new THREE.Color("#e8e4d8"), yel = new THREE.Color(def.baja ? "#e8e4d8" : "#f0c020");
  const strips = def.baja
    ? [[-R - 1.2, -R, sh], [-R, -0.08, road], [-0.08, 0.08, "dash"], [0.08, R, road], [R, R + 1.2, sh]]
    : [[-R - 2.6, -R, sh], [-R, -R + 0.16, white], [-R + 0.16, -R / 2 - 0.07, road], [-R / 2 - 0.07, -R / 2 + 0.07, "wdash"], [-R / 2 + 0.07, -0.16, road], [-0.16, -0.05, yel], [-0.05, 0.05, road], [0.05, 0.16, yel], [0.16, R / 2 - 0.07, road], [R / 2 - 0.07, R / 2 + 0.07, "wdash"], [R / 2 + 0.07, R - 0.16, road], [R - 0.16, R, white], [R, R + 2.6, sh]];
  const pos = [], col = [], v = new THREE.Vector3(), cc = new THREE.Color();
  const push = (a, b, c, d, color) => { for (const q of [a, b, c, a, c, d]) { pos.push(q.x, q.y, q.z); col.push(color.r, color.g, color.b); } };
  for (let i = 0; i < T.N - 1; i++) {
    const s = S0 + i * D, j = hash2(i, 3) * 0.06 - 0.03;
    for (const [x0, x1, c] of strips) {
      let color = c;
      if (c === "dash") color = (Math.floor(s / 12) % 2) ? yel : road;
      if (c === "wdash") color = (Math.floor(s / 4) % 3 === 0) ? white : road;
      cc.copy(color).multiplyScalar(1 + j);
      if (color === road) { const xm = (x0 + x1) / 2; cc.multiplyScalar(0.9 + fbm(s * 0.012 + xm * 0.21, xm * 0.37 + 5) * 0.18); if (!def.baja && Math.abs(Math.abs(xm) - R * 0.5) < R * 0.3 && hash2(Math.floor(s / 4), Math.floor(xm)) > 0.95) cc.multiplyScalar(0.86); }
      const shoulder = Math.abs(x0) >= R - 0.01 && Math.abs(x1) >= R - 0.01;
      const dy0 = shoulder ? -Math.max(0, Math.abs(x0) - R) * 0.06 : 0, dy1 = shoulder ? -Math.max(0, Math.abs(x1) - R) * 0.06 : 0;
      const a = T.at(s, x0, dy0 + 0.0), b = T.at(s, x1, dy1), c2 = T.at(s + D, x1, dy1), d2 = T.at(s + D, x0, dy0);
      push(a, d2, c2, b, cc);
    }
  }
  faceUp(pos, col); const rg = new THREE.BufferGeometry(); rg.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute("color", new THREE.Float32BufferAttribute(col, 3)); rg.computeVertexNormals();
  const roadMesh = new THREE.Mesh(rg, MAT.ground); roadMesh.receiveShadow = true; world.group.add(roadMesh);
  // --- terrain ribbons ---
  const tp = [], tc = [], sand = new THREE.Color(P.sand), far = new THREE.Color(P.far), tmp = new THREE.Color();
  const tH = (i, x) => terrainH(T, i, x, def);
  const posAt = (i, x, out) => { const s = S0 + i * D; const a = T.yaw[i]; return out.set(T.px[i] + Math.cos(a) * x, tH(i, x), T.pz[i] + Math.sin(a) * x); };
  const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), Dd = new THREE.Vector3();
  for (let i = 0; i < T.N - 1; i++) for (const side of [-1, 1]) {
    const lim0 = T.ext[i * 2 + (side > 0 ? 1 : 0)], lim1 = T.ext[(i + 1) * 2 + (side > 0 ? 1 : 0)];
    for (let c = 0; c < COLS.length - 1; c++) {
      const xa = R + COLS[c], xb = R + COLS[c + 1];
      const x0a = side * Math.min(xa, lim0), x0b = side * Math.min(xb, lim0), x1a = side * Math.min(xa, lim1), x1b = side * Math.min(xb, lim1);
      if (Math.abs(x0a - x0b) < 0.01 && Math.abs(x1a - x1b) < 0.01) continue;
      posAt(i, x0a, A); posAt(i, x0b, B); posAt(i + 1, x1b, C); posAt(i + 1, x1a, Dd);
      const t = c / (COLS.length - 1), nz = hash2(i * 7 + c, side + 5);
      tmp.copy(sand).lerp(far, t * 0.9); tmp.multiplyScalar(0.84 + nz * 0.12 + fbm((S0 + i * D) * 0.008 + side * 31, c * 0.55) * 0.22);
      if (P.biome === "bloom" && c > 0 && c < 8 && nz > 0.4) tmp.lerp(new THREE.Color(nz > 0.78 ? "#ff8a10" : nz > 0.6 ? "#a060f0" : "#f0d020"), 0.6);
      if (P.biome === "hell" && nz > 0.93) tmp.set("#ff5a10");
      if (P.biome === "coast" && side < 0 && c > 3) tmp.lerp(new THREE.Color("#e8d0a0"), 0.4);
      const tri = side > 0 ? [A, Dd, C, A, C, B] : [A, B, C, A, C, Dd];
      for (const q of tri) { tp.push(q.x, q.y, q.z); tc.push(tmp.r, tmp.g, tmp.b); }
    }
  }
  faceUp(tp, tc); const tg = new THREE.BufferGeometry(); tg.setAttribute("position", new THREE.Float32BufferAttribute(tp, 3)); tg.setAttribute("color", new THREE.Float32BufferAttribute(tc, 3)); tg.computeVertexNormals();
  { const tm = new THREE.Mesh(tg, MAT.ground); tm.receiveShadow = true; world.group.add(tm); }
  let miny = 1e9; for (let i = 0; i < T.N; i++) miny = Math.min(miny, T.py[i]); world.miny = miny;
  groundPlane.position.y = miny - 22;
  ocean.visible = P.biome === "coast"; ocean.position.y = miny - 3.5;
  // --- decor (instanced) ---
  const tot = def.deco.reduce((a, d) => a + d[1], 0), count = Math.floor(def.len / 1000 * 260);
  const mats = {}; const dummy = new THREE.Object3D();
  for (const [type, w] of def.deco) {
    const n = Math.max(1, Math.round(count * w / tot)); const geo = DECOR[type]().geo();
    const im = new THREE.InstancedMesh(geo, MAT.lit, n); im.frustumCulled = false; let used = 0;
    for (let t = 0; t < n * 3 && used < n; t++) {
      const s = rnd(-150, def.len + 650), side = Math.random() < 0.5 ? -1 : 1, big = type === "mesa" || type === "spire";
      let x = def.R + 4.5 + (big ? rnd(40, 230) : Math.pow(Math.random(), 1.6) * 110);
      const [i] = T.idx(s); if (x > T.ext[i * 2 + (side > 0 ? 1 : 0)] - 4) continue;
      if (P.biome === "coast" && side < 0 && x > 20) continue;
      x *= side; const p = T.at(s, x, 0); p.y = terrainH(T, i, x, def) - 0.1;
      dummy.position.copy(p); dummy.rotation.set(0, rnd(0, TAU), 0); const sc = rnd(0.75, 1.35); dummy.scale.set(sc, sc * rnd(0.85, 1.2), sc); dummy.updateMatrix();
      im.setMatrixAt(used++, dummy.matrix);
    }
    im.count = used; im.castShadow = true; world.group.add(im);
  }
  if (def.poles) {
    const geo = DECOR.pole().geo(), n = Math.floor((def.len + 800) / 55), im = new THREE.InstancedMesh(geo, MAT.lit, n); im.frustumCulled = false;
    for (let j = 0; j < n; j++) { const s = -150 + j * 55, [ii] = T.idx(s), p = T.at(s, def.R + 5.5, 0); p.y = terrainH(T, ii, def.R + 5.5, def); dummy.position.copy(p); dummy.rotation.set(0, -T.yawAt(s), rnd(-0.04, 0.04)); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix); }
    im.castShadow = true; world.group.add(im); addWires(T, def, n);
  }
  addRoadside(T, def);
  // roadside reflector posts, every 40 m on both edges
  if (P.biome !== "hell") {
    const n = Math.floor((def.len + 700) / 40) * 2, pk = new Kit(0), rk = new Kit(0);
    pk.box(0.08, 0.9, 0.06, "#e8e8e0", M(0, 0.45, 0)); rk.box(0.07, 0.12, 0.07, "#ffb030", M(0, 0.78, 0));
    const pm = new THREE.InstancedMesh(pk.geo(), MAT.lit, n), rm = new THREE.InstancedMesh(mergeGeos(rk.lit), MAT.glow, n); pm.frustumCulled = rm.frustumCulled = false;
    for (let j = 0; j < n; j++) { const s = -150 + Math.floor(j / 2) * 40, side = j % 2 ? -1 : 1, x = side * (def.R + 0.9); const p = T.at(s, x, 0); p.y = T.yAt(s); dummy.position.copy(p); dummy.rotation.set(0, -T.yawAt(s), 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); pm.setMatrixAt(j, dummy.matrix); rm.setMatrixAt(j, dummy.matrix); }
    world.group.add(pm, rm);
  }
  // clouds, lit by the palette, far off (they follow the camera like the sky)
  world.clouds = null;
  if (!P.night && P.biome !== "hell") {
    const ck = new Kit(0.05), cc = new THREE.Color(P.hor).lerp(new THREE.Color("#ffffff"), 0.6).getStyle(), cs = new THREE.Color(P.hor).lerp(new THREE.Color(P.top), 0.35).lerp(new THREE.Color("#ffffff"), 0.35).getStyle();
    for (let i = 0; i < 14; i++) {
      const a = rnd(0, TAU), r = rnd(650, 1050), cx = Math.cos(a) * r, cz = Math.sin(a) * r, cy = rnd(150, 300), w = rnd(50, 110);
      for (let b = 0; b < 5; b++) { const bx = cx + rnd(-w, w) * Math.abs(Math.sin(a)), bz = cz + rnd(-w, w) * Math.abs(Math.cos(a)); ck.add(new THREE.SphereGeometry(rnd(22, 40), 6, 4), b < 3 ? cc : cs, M(bx, cy + rnd(-6, 10), bz, 0, rnd(0, 3), 0, 1.6, 0.55, 1.6)); }
    }
    world.clouds = new THREE.Mesh(ck.geo(), CLOUD_MAT()); world.clouds.renderOrder = -8; world.group.add(world.clouds);
  }
  // vultures circling ahead, and dust devils, in the open desert
  world.birds = []; world.devils = [];
  if (["dawn", "morn", "noon", "after", "red", "chase", "dusk"].includes(def.pal)) {
    for (let i = 0; i < 3; i++) { const bk = new Kit(0); bk.box(0.25, 0.12, 0.7, "#1a1412", M(0, 0, 0)); bk.box(2.4, 0.04, 0.5, "#241a16", M(0, 0.05, 0.05)); bk.ball(0.12, "#c84a3a", M(0, 0.02, -0.42)); const b = new THREE.Mesh(bk.geo(), MAT.lit); world.group.add(b); world.birds.push({ m: b, ph: i * 2.1, r: rnd(9, 15), h: rnd(28, 40), sp: rnd(0.35, 0.55) }); }
  }
  if (["morn", "noon", "after", "red", "chase"].includes(def.pal)) {
    for (let i = 0; i < 2; i++) { const g = new THREE.Mesh(new THREE.ConeGeometry(3.2, 22, 7, 1, true), new THREE.MeshBasicMaterial({ color: new THREE.Color(P.sand).lerp(new THREE.Color("#ffffff"), 0.25), transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide })); g.rotation.x = Math.PI; world.group.add(g); world.devils.push({ m: g, s: rnd(150, 500) + i * 300, x: (Math.random() < 0.5 ? -1 : 1) * rnd(26, 60), vx: rnd(-2, 2), ph: Math.random() * 9 }); }
  }
  for (const [j, b] of def.boards.entries()) {
    const s = def.len * (0.15 + 0.7 * (j + Math.random() * 0.6) / Math.max(1, def.boards.length)), side = j % 2 ? -1 : 1, x = side * (def.R + 13);
    const bb = makeBillboard(b, pick(["#f0e8d0", "#ffd040", "#e8e0c8", "#c8382a"]), "#1a1410"); const [i] = T.idx(s); const p = T.at(s, x, 0); p.y = terrainH(T, i, x, def);
    bb.position.copy(p); bb.rotation.y = -T.yawAt(s) + (side > 0 ? -0.35 : 0.35); world.group.add(bb);
  }
  lookLevel(P);
  return world;
}
function disposeWorld() {
  if (!world) return;
  for (const d of world.devils || []) d.m.material.dispose();
  world.group.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material && o.material.map && o.material.map.userData.own) { o.material.map.dispose(); o.material.dispose(); } });
  scene.remove(world.group); world = null;
}
// place an object on the road at (s, x)
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
function placeOn(obj, s, x, h = 0, yawAdd = 0, roll = 0) {
  const T = world.T; T.at(s, x, h, obj.position); _e.set(T.pitchAt(s), -T.yawAt(s) + yawAdd, roll, "YXZ"); obj.quaternion.setFromEuler(_e);
}
function groundAt(s, x) { const T = world.T, [i] = T.idx(s); return Math.abs(x) <= world.def.R ? T.yAt(s) : terrainH(T, i, x, world.def); }

// ---------- the look: post-processing (grade, bloom, shimmer, grain, vignette), sun shadows, weather ----------
const LOOK = { on: true, flash: 0, horizon: 0.5 };
const GRADE = {
  //       lift                gain                sat   con   bloom thr   shimmer grain
  dawn:   [[0.04, 0.01, 0.07], [1.06, 0.98, 0.90], 1.18, 1.10, 0.55, 0.72, 0.2, 0.035],
  morn:   [[0.00, 0.01, 0.03], [1.03, 1.00, 0.95], 1.12, 1.08, 0.35, 0.80, 0.6, 0.03],
  noon:   [[0.03, 0.01, 0.00], [1.0, 0.95, 0.84], 1.15, 1.12, 0.30, 0.9, 1.0, 0.03],
  after:  [[0.03, 0.00, 0.02], [1.09, 0.97, 0.85], 1.22, 1.12, 0.40, 0.78, 0.8, 0.03],
  red:    [[0.04, 0.00, 0.03], [1.10, 0.95, 0.84], 1.25, 1.14, 0.45, 0.76, 0.7, 0.035],
  dusk:   [[0.06, 0.00, 0.09], [1.12, 0.92, 0.95], 1.28, 1.16, 0.85, 0.58, 0.1, 0.045],
  night:  [[0.02, 0.03, 0.07], [1.15, 1.25, 1.5], 0.95, 1.1, 1.10, 0.45, 0.0, 0.05],
  badmoon:[[0.02, 0.05, 0.02], [1.2, 1.38, 1.05], 0.92, 1.1, 1.10, 0.45, 0.0, 0.055],
  hell:   [[0.05, 0.00, 0.00], [1.22, 0.90, 0.80], 1.30, 1.26, 1.00, 0.55, 1.6, 0.05],
  chase:  [[0.04, 0.01, 0.06], [1.06, 0.98, 0.90], 1.18, 1.12, 0.55, 0.72, 0.3, 0.035],
  bloom:  [[0.00, 0.01, 0.02], [1.01, 1.03, 0.98], 1.32, 1.06, 0.45, 0.80, 0.3, 0.025],
  baja:   [[0.03, 0.01, 0.00], [0.98, 0.94, 0.88], 1.12, 1.1, 0.35, 0.9, 0.7, 0.03],
  coast:  [[0.05, 0.01, 0.05], [1.12, 0.97, 0.88], 1.26, 1.12, 0.75, 0.66, 0.2, 0.035],
};
let rtMain, rtA, rtB, postScene, postCam, postQuad, matBright, matBlur, matPost, sunHalo, mwStars, beam, stationLight, bolt, windPlan = null;
const VS = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
function initLook() {
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = PHONE ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
  sun.castShadow = true; sun.shadow.mapSize.set(PHONE ? 1024 : 2048, PHONE ? 1024 : 2048); const sc = sun.shadow.camera; sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 320; sc.updateProjectionMatrix();
  sun.shadow.bias = -0.0006; sun.shadow.normalBias = 0.05;
  const mk = (w, h) => new THREE.WebGLRenderTarget(w, h, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter });
  rtMain = mk(RES.w, RES.h); const gl2 = renderer.capabilities.isWebGL2 && (renderer.extensions.has("EXT_color_buffer_float") || renderer.extensions.has("EXT_color_buffer_half_float"));
  if (gl2) { rtMain.texture.type = THREE.HalfFloatType; LOOK.hdr = true; } rtA = mk(RES.w >> 2, RES.h >> 2); rtB = mk(RES.w >> 2, RES.h >> 2);
  postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); postScene = new THREE.Scene();
  postQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); postQuad.frustumCulled = false; postScene.add(postQuad);
  matBright = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, thr: { value: 0.8 } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: "uniform sampler2D t; uniform float thr; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb; float l = max(c.r, max(c.g, c.b)); float k = smoothstep(thr, thr + 0.25, l); gl_FragColor = vec4(c * k, 1.0); }" });
  matBlur = new THREE.ShaderMaterial({ uniforms: { t: { value: null }, d: { value: new THREE.Vector2() } }, vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: "uniform sampler2D t; uniform vec2 d; varying vec2 vUv; void main(){ vec3 c = texture2D(t, vUv).rgb * 0.227; c += (texture2D(t, vUv + d * 1.38).rgb + texture2D(t, vUv - d * 1.38).rgb) * 0.316; c += (texture2D(t, vUv + d * 3.23).rgb + texture2D(t, vUv - d * 3.23).rgb) * 0.07; gl_FragColor = vec4(c, 1.0); }" });
  matPost = new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, tb: { value: null }, time: { value: 0 }, lift: { value: new THREE.Vector3() }, gain: { value: new THREE.Vector3(1, 1, 1) }, sat: { value: 1 }, con: { value: 1 }, bk: { value: 0.4 }, shim: { value: 0 }, grain: { value: 0.03 }, vig: { value: 0.38 }, flash: { value: 0 }, hor: { value: 0.5 }, res: { value: new THREE.Vector2(RES.w, RES.h) }, dmg: { value: 0 } },
    vertexShader: VS, depthTest: false, depthWrite: false,
    fragmentShader: `uniform sampler2D t, tb; uniform float time, sat, con, bk, shim, grain, vig, flash, hor, dmg; uniform vec3 lift, gain; uniform vec2 res; varying vec2 vUv;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 uv = vUv;
        float band = smoothstep(hor - 0.2, hor - 0.03, uv.y) * (1.0 - smoothstep(hor - 0.01, hor + 0.02, uv.y));
        uv.x += sin(uv.y * 310.0 + time * 9.0) * 0.0016 * shim * band; uv.y += sin(uv.x * 140.0 + time * 6.0) * 0.0007 * shim * band;
        vec3 c = texture2D(t, uv).rgb + texture2D(tb, vUv).rgb * bk;
        c = mix(c, 0.72 + 0.28 * (1.0 - exp(-(c - 0.72) / 0.28)), step(0.72, c));
        c = c * gain + lift * (1.0 - c);
        float l = dot(c, vec3(0.299, 0.587, 0.114)); c = mix(vec3(l), c, sat);
        c = (c - 0.5) * con + 0.5 + flash;
        vec2 d = vUv - 0.5; d.x *= res.x / res.y * 0.75; float r = length(d);
        c *= 1.0 - vig * smoothstep(0.32, 0.95, r);
        c = mix(c, vec3(0.6, 0.0, 0.02), dmg * smoothstep(0.2, 0.8, r));
        c += (h(floor(vUv * res) + fract(time * 7.13) * 91.7) - 0.5) * grain;
        gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
      }` });
  // a soft halo round the sun, the Milky Way, the headlight beam, the station's lamp, a lightning bolt
  sunHalo = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex, fog: false, depthWrite: false, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending })); sunHalo.scale.set(1100, 1100, 1); sunHalo.renderOrder = -9; scene.add(sunHalo);
  const n = 4200, mp = new Float32Array(n * 3), mc = new Float32Array(n * 3), up = V3(0.35, 0.8, -0.5).normalize(), ax = V3(1, 0, 0.35).normalize(), az = new THREE.Vector3().crossVectors(up, ax).normalize();
  for (let i = 0; i < n; i++) { const a = Math.random() * TAU, off = (Math.random() + Math.random() + Math.random() - 1.5) * 0.22 * (1 + 0.6 * Math.sin(a * 3)), v = ax.clone().multiplyScalar(Math.cos(a)).addScaledVector(az, Math.sin(a)).addScaledVector(up, off).normalize(); if (v.y < -0.05) v.y = -v.y; v.multiplyScalar(1380); mp.set([v.x, v.y, v.z], i * 3); const k = 0.25 + Math.random() * 0.5, w = Math.random(); mc.set([k * (0.8 + w * 0.3), k * 0.85, k * (1.1 - w * 0.2)], i * 3); }
  const mg = new THREE.BufferGeometry(); mg.setAttribute("position", new THREE.BufferAttribute(mp, 3)); mg.setAttribute("color", new THREE.BufferAttribute(mc, 3));
  mwStars = new THREE.Points(mg, new THREE.PointsMaterial({ size: 1.5, sizeAttenuation: false, vertexColors: true, fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })); mwStars.renderOrder = -9; scene.add(mwStars);
  const bg = new THREE.CylinderGeometry(0.12, 6.5, 34, 20, 8, true); bg.translate(0, -17, 0); bg.rotateX(-Math.PI / 2);
  { const p = bg.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const u = Math.min(1, Math.abs(p.getZ(i)) / 34), k = Math.pow(1 - u, 2.2) * Math.min(1, u * 8); c[i * 3] = c[i * 3 + 1] = c[i * 3 + 2] = k; } bg.setAttribute("color", new THREE.BufferAttribute(c, 3)); }
  beam = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xfff0c0, vertexColors: true, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false })); beam.visible = false; scene.add(beam);
  stationLight = new THREE.PointLight(0xffd8a0, 0, 34, 1.6); scene.add(stationLight);
  const bk = new Kit(0); let p = [0, 0, 0]; for (let i = 0; i < 9; i++) { const q = [p[0] + rnd(-14, 14), p[1] - rnd(14, 26), p[2] + rnd(-6, 6)]; bk.tube(p, q, 1.4, "#f4f0ff", 4, true); if (i === 3 || i === 6) { const f = [q[0] + rnd(-30, 30), q[1] - rnd(20, 40), q[2]]; bk.tube(q, f, 0.8, "#c8c0ff", 4, true); } p = q; }
  bolt = new THREE.Mesh(mergeGeos(bk.glow), new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, transparent: true, opacity: 1, depthWrite: false })); bolt.visible = false; bolt.renderOrder = -7; scene.add(bolt);
}
function lookLevel(P) {
  const g = GRADE[world.def.pal] || GRADE.morn, u = matPost.uniforms;
  u.lift.value.set(...g[0]); u.gain.value.set(...g[1]); u.sat.value = g[2]; u.con.value = g[3]; u.bk.value = g[4]; matBright.uniforms.thr.value = g[5]; u.shim.value = g[6]; u.grain.value = g[7];
  sunHalo.material.color.set(P.sun); sunHalo.visible = !P.moon && P.biome !== "hell"; sunHalo.material.opacity = P.night >= 1 ? 0.15 : 0.45;
  mwStars.visible = P.night >= 1 && P.biome !== "hell";
  // weather for this level
  const pal = world.def.pal;
  world.wx = { storm: ["dusk", "night", "badmoon", "chase", "red"].includes(pal) && world.def.kind !== "peace", dust: ["morn", "noon", "after", "red", "chase", "baja"].includes(pal), next: rnd(3, 7) };
}
const _lk = new THREE.Vector3(), _lk2 = new THREE.Vector3();
function updateLook(dt) {
  if (!world) return; const P = world.def.P, cp = camera.position;
  sunHalo.position.copy(cp).addScaledVector(world.sunDir, 1150); mwStars.position.copy(cp);
  if (stars.visible) stars.material.opacity = (P.night >= 1 ? 0.9 : 0.5) + Math.sin(clock * 3.1) * 0.08;
  // shadows: a box of sun-shadow that rides along just ahead of you
  const T = world.T, fs = (mode === "ride" || mode === "arrive" || mode === "crash") ? P_s() + 20 : P_s();
  T.at(fs, (mode === "ride" ? P_x() * 0.5 : P_x()), 0, _lk); const step = 92 / 2048; _lk.x = Math.round(_lk.x / step) * step; _lk.z = Math.round(_lk.z / step) * step;
  sun.target.position.copy(_lk); sun.position.copy(_lk).addScaledVector(world.sunDir, 160);
  // the horizon line on screen, for the heat shimmer
  _lk2.set(camera.position.x + Math.sin(-camera.rotation.y) * 0, 0, 0); camera.getWorldDirection(_lk2); _lk2.y = 0; _lk2.normalize().multiplyScalar(900).add(cp); _lk2.y = cp.y; _lk2.project(camera); LOOK.horizon = clamp(_lk2.y * 0.5 + 0.5, 0, 1);
  // weather
  const wx = world.wx;
  if (wx) {
    wx.next -= dt;
    if (wx.storm && wx.next <= 0 && (mode === "ride" || mode === "title")) { wx.next = rnd(5, 13); const a = Math.atan2(_lk.x - cp.x, _lk.z - cp.z) + rnd(-0.9, 0.9), r = rnd(520, 820); bolt.position.set(cp.x + Math.sin(a) * r, world.miny + rnd(220, 300), cp.z + Math.cos(a) * r); bolt.rotation.set(0, rnd(0, TAU), rnd(-0.2, 0.2)); bolt.visible = true; bolt.userData.t = 0.22; LOOK.flash = 0.22 * (P.night >= 1 ? 1.3 : 0.8); setTimeout(() => sfx("thunder"), rnd(700, 2200)); }
    if (bolt.visible) { bolt.userData.t -= dt; bolt.material.opacity = Math.random() < 0.7 ? 1 : 0.2; if (bolt.userData.t <= 0) bolt.visible = false; }
    if (wx.dust && mode === "ride" && Math.random() < dt * 26) { const w = windPlan && windPlan.on ? windPlan.dir * 12 : 3.5; const p = T.at(P_s() + rnd(-4, 40), P_x() - Math.sign(w) * rnd(6, 26) + rnd(-3, 3), rnd(0.05, 1.6)); FX.add(p, V3(0, rnd(-0.2, 0.3), 0).addScaledVector(T.right ? T.right(P_s()) : V3(1, 0, 0), w * rnd(0.8, 1.3)), Math.random() < 0.5 ? "#e8d4b0" : "#c8b088", rnd(1.2, 2.4), 0.3); }
  }
  LOOK.flash = Math.max(0, LOOK.flash - dt * 1.6);
  // headlight beam at night
  const night = P.night >= 0.4 && (mode === "ride" || mode === "arrive");
  beam.visible = night && !!bike; if (beam.visible) { beam.position.copy(headlight.position); beam.lookAt(headlight.target.position); beam.material.opacity = P.night >= 1 ? 0.075 : 0.04; }
  // gas station: lamp, flickering neon, windmill, moths
  if (station && station.userData.neon) {
    const U = station.userData; stationLight.intensity = P.night >= 0.4 ? 2.4 : 0; station.localToWorld(stationLight.position.set(0, 4.2, -0.5));
    for (const n of U.neon) { n.t -= dt; if (n.t <= 0) { n.on = n.dead ? Math.random() < 0.3 : Math.random() < 0.93; n.t = n.on ? rnd(0.3, 4) : rnd(0.04, 0.18); n.m.material.color.copy(n.c).multiplyScalar(n.on ? 1 : 0.25); } }
    if (U.fan) U.fan.rotation.z += dt * (1.2 + Math.sin(clock * 0.4) * 0.8);
    if (U.moths) { U.moths.visible = P.night >= 0.4; if (U.moths.visible) U.moths.children.forEach((m, i) => { const a = clock * (3 + i * 0.37) + i; m.position.set(Math.cos(a) * (0.5 + (i % 3) * 0.3), 4.3 + Math.sin(a * 1.7) * 0.35, Math.sin(a * 1.3) * (0.6 + (i % 2) * 0.4) - 0.5); }); }
    if (U.dogTail) U.dogTail.rotation.y = Math.sin(clock * 9) * 0.5;
  }
}
const P_s = () => (typeof P !== "undefined" && L && mode !== "title") ? P.s : 40, P_x = () => (typeof P !== "undefined" && L && mode !== "title") ? P.x : (world ? world.def.R + 1.5 : 0);
// if the device can't keep up, drop the costly parts one at a time: sun shadows first, then the glow and grade pass
const PERF = { t: 0, n: 0, step: 0 };
function perfWatch(rawDt) {
  if (mode !== "ride" || document.hidden || rawDt > 0.5) { PERF.t = 0; PERF.n = 0; return; }
  PERF.t += rawDt; PERF.n++;
  if (PERF.t < 3) return;
  const fps = PERF.n / PERF.t; PERF.t = 0; PERF.n = 0;
  if (fps >= 27 || PERF.step >= 2) return;
  PERF.step++;
  if (PERF.step === 1) sun.castShadow = false; else LOOK.on = false;
  TEST.perf = (TEST.perf || []).concat(PERF.step + "@" + fps.toFixed(1));
}
function renderLook() {
  if (!LOOK.on) { renderer.setRenderTarget(null); renderer.render(scene, camera); return; }
  renderer.setRenderTarget(rtMain); renderer.render(scene, camera);
  postQuad.material = matBright; matBright.uniforms.t.value = rtMain.texture; renderer.setRenderTarget(rtA); renderer.render(postScene, postCam);
  postQuad.material = matBlur; const bu = matBlur.uniforms;
  for (let i = 0; i < 2; i++) {
    bu.t.value = rtA.texture; bu.d.value.set((1 + i) / rtA.width, 0); renderer.setRenderTarget(rtB); renderer.render(postScene, postCam);
    bu.t.value = rtB.texture; bu.d.value.set(0, (1 + i) / rtA.height); renderer.setRenderTarget(rtA); renderer.render(postScene, postCam);
  }
  const u = matPost.uniforms; u.t.value = rtMain.texture; u.tb.value = rtA.texture; u.time.value = clock; u.flash.value = LOOK.flash; u.hor.value = LOOK.horizon;
  u.dmg.value = (typeof P !== "undefined" && L && mode === "crash") ? clamp(P.crash / 2.6, 0, 1) * 0.5 : 0;
  postQuad.material = matPost; renderer.setRenderTarget(null); renderer.render(postScene, postCam);
}

// ---------- roadside depth: sagging phone wires, barbed-wire fence, dead cars, scrub and stones ----------
function addWires(T, def, n) {
  const pts = [], x0 = def.R + 5.5, seg = 10, a = new THREE.Vector3(), b = new THREE.Vector3();
  for (let j = 0; j < n - 1; j++) {
    const s0 = -150 + j * 55, s1 = s0 + 55;
    for (const ox of [-0.9, 0, 0.9]) {
      const [i0] = T.idx(s0), [i1] = T.idx(s1), y0 = terrainH(T, i0, x0, def) + 7.6, y1 = terrainH(T, i1, x0, def) + 7.6;
      for (let k = 0; k < seg; k++) {
        const u0 = k / seg, u1 = (k + 1) / seg, sag = u => 4 * u * (1 - u) * 1.1;
        T.at(lerp(s0, s1, u0), x0 + ox, 0, a); a.y = lerp(y0, y1, u0) - sag(u0);
        T.at(lerp(s0, s1, u1), x0 + ox, 0, b); b.y = lerp(y0, y1, u1) - sag(u1);
        pts.push(a.x, a.y, a.z, b.x, b.y, b.z);
      }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(pts, 3));
  world.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: def.P.night >= 1 ? 0x0a0a10 : 0x1a1612, transparent: true, opacity: 0.85 })));
}
function addRoadside(T, def) {
  const P = def.P, dummy = new THREE.Object3D(), R = def.R;
  if (P.biome === "hell") return;
  // scrub tufts and stones close to the road, so the ground has texture right where you look
  const tk = new Kit(0.15); for (let i = 0; i < 7; i++) { const a = i / 7 * TAU; tk.add(new THREE.ConeGeometry(0.05, rnd(0.35, 0.6), 3), P.biome === "bloom" ? "#5a8a3a" : P.biome === "coast" ? "#8a9a5a" : "#8a7a4a", M(Math.cos(a) * 0.12, 0.22, Math.sin(a) * 0.12, Math.cos(a) * 0.5, 0, Math.sin(a) * 0.5)); }
  const sk = new Kit(0.2); sk.add(new THREE.DodecahedronGeometry(0.22, 0), new THREE.Color(P.sand).multiplyScalar(0.62).getStyle(), M(0, 0.06, 0, 0, 0, 0, 1, 0.55, 1.2));
  for (const [kit, n, shade] of [[tk, 900, true], [sk, 700, true]]) {
    const im = new THREE.InstancedMesh(kit.geo(), MAT.lit, n); im.frustumCulled = false; im.castShadow = shade; let used = 0;
    for (let t = 0; t < n; t++) {
      const s = rnd(-150, def.len + 600), side = Math.random() < 0.5 ? -1 : 1, x = side * (R + 1.2 + Math.pow(Math.random(), 1.8) * 30), [i] = T.idx(s);
      if (Math.abs(x) > T.ext[i * 2 + (side > 0 ? 1 : 0)] - 2) continue; if (P.biome === "coast" && side < 0 && Math.abs(x) > R + 8) continue;
      const p = T.at(s, x, 0); p.y = terrainH(T, i, x, def); dummy.position.copy(p); dummy.rotation.set(0, rnd(0, TAU), 0); const sc = rnd(0.6, 1.5); dummy.scale.set(sc, sc, sc); dummy.updateMatrix(); im.setMatrixAt(used++, dummy.matrix);
    }
    im.count = used; world.group.add(im);
  }
  // a barbed-wire fence that runs along the right of way, with a gap now and then
  if (def.fence && !def.baja) {
    const fx = R + 15, posts = [], lines = []; const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (const side of [-1, 1]) {
      let gap = rnd(150, 400);
      for (let s = -150; s < def.len + 600; s += 4.5) {
        if (s > gap) { s += rnd(30, 90); gap = s + rnd(200, 500); continue; }
        const [i] = T.idx(s), [i2] = T.idx(s + 4.5); if (fx > T.ext[i * 2 + (side > 0 ? 1 : 0)] - 2) continue;
        T.at(s, side * fx, 0, a); a.y = terrainH(T, i, side * fx, def); posts.push([a.clone(), -T.yawAt(s), rnd(-0.08, 0.08)]);
        T.at(s + 4.5, side * fx, 0, b); b.y = terrainH(T, i2, side * fx, def);
        for (const h of [0.45, 0.8, 1.15]) lines.push(a.x, a.y + h, a.z, b.x, b.y + h - 0.06, b.z);
      }
    }
    const pk = new Kit(0.1); pk.cyl(0.05, 0.06, 1.35, "#6a5038", M(0, 0.67, 0), 5);
    const im = new THREE.InstancedMesh(pk.geo(), MAT.lit, posts.length); im.frustumCulled = false; im.castShadow = true;
    posts.forEach(([p, y, r], j) => { dummy.position.copy(p); dummy.rotation.set(r, y, r * 0.5); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(j, dummy.matrix); });
    world.group.add(im);
    const g = new THREE.BufferGeometry(); g.setAttribute("position", new THREE.Float32BufferAttribute(lines, 3)); world.group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x3a3430, transparent: true, opacity: 0.7 })));
  }
  // a couple of dead cars rusting out in the scrub
  if (P.biome !== "bloom") for (let j = 0; j < 3; j++) {
    const s = def.len * (0.1 + 0.3 * j + rnd(0, 0.2)), side = Math.random() < 0.6 ? 1 : -1, x = side * (R + rnd(9, 24)), [i] = T.idx(s);
    if (Math.abs(x) > T.ext[i * 2 + (side > 0 ? 1 : 0)] - 4) continue;
    const c = makeWreck(); const p = T.at(s, x, 0); p.y = terrainH(T, i, x, def) - 0.15; c.position.copy(p); c.rotation.set(rnd(-0.05, 0.05), rnd(0, TAU), rnd(-0.08, 0.08)); world.group.add(c);
  }
}
function makeWreck() {
  const k = new Kit(0.22), rust = pick(["#7a3a1c", "#6a4a2a", "#8a5030", "#5a5a5a"]), r2 = "#4a2a14";
  const body = pick([0, 1]);
  if (body) { k.box(1.9, 0.75, 5.0, rust, M(0, 0.55, 0)); k.box(1.75, 0.6, 1.8, rust, M(0, 1.2, -0.2)); k.box(1.6, 0.4, 0.05, "#1a1a1a", M(0, 1.25, -1.12, -0.2)); k.box(1.6, 0.4, 2.0, r2, M(0, 0.95, 1.4)); }
  else { k.box(1.9, 0.6, 4.8, rust, M(0, 0.5, 0)); k.box(1.7, 0.55, 2.4, rust, M(0, 1.05, 0.2)); k.box(1.5, 0.45, 0.05, "#141414", M(0, 1.05, -1.02, -0.45)); k.box(1.0, 0.1, 1.2, r2, M(0.2, 0.82, -1.7, 0.6)); }
  for (const z of [-1.5, 1.5]) for (const sx of [-1, 1]) if (Math.random() < 0.6) k.cyl(0.34, 0.34, 0.24, "#1a1816", M(sx * 0.92, 0.2, z, 0, 0, Math.PI / 2), 8);
  const g = k.build(); g.traverse(o => { if (o.isMesh) o.castShadow = true; }); return g;
}

// ---------- the gas station: a real roadside stop with neon that buzzes and flickers ----------
const BRANDS = [
  { name: "LAST CHANCE", sub: "GAS · FOOD · BEER", c: "#c8281a", c2: "#f0e8d0", glow: "#ff3a2a" },
  { name: "SIDEWINDER", sub: "FUEL & BAIT", c: "#1a5a8a", c2: "#f4d040", glow: "#40c8ff" },
  { name: "VULTURE'S REST", sub: "GAS · ICE · AMMO", c: "#2a2a2a", c2: "#f08a20", glow: "#ff9a30" },
  { name: "JOSHUA JUNCTION", sub: "GAS · DIESEL", c: "#2a6a3a", c2: "#f0e8d0", glow: "#5aff8a" },
  { name: "DESERT ROSE", sub: "GAS · CAFE", c: "#c84a7a", c2: "#f8e8e0", glow: "#ff60c0" },
];
const BAJA_BRANDS = [{ name: "EL OASIS", sub: "GASOLINA · TACOS", c: "#e0a020", c2: "#1a6a3a", glow: "#ffd040" }, { name: "LA ÚLTIMA", sub: "GASOLINA · CERVEZA", c: "#2a8a5a", c2: "#f0e8d0", glow: "#40ffb0" }];
function neonTex(text, color, w = 256, h = 64, size = 40) {
  return canvasTex(w, h, x => {
    x.clearRect(0, 0, w, h); x.font = `900 ${size}px "Brush Script MT",Impact,Arial Black,sans-serif`; x.textAlign = "center"; x.textBaseline = "middle";
    x.shadowColor = color; x.shadowBlur = 14; x.strokeStyle = color; x.lineWidth = 4; x.strokeText(text, w / 2, h / 2); x.shadowBlur = 4; x.fillStyle = "#ffffff"; x.lineWidth = 1.5; x.strokeStyle = "#ffffff"; x.strokeText(text, w / 2, h / 2);
  });
}
function neonPlane(text, color, w, h, pw, ph, size) {
  const t = neonTex(text, color, pw, ph, size); t.userData.own = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: t, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
  return m;
}
function makeStation(def) {
  const g = new THREE.Group(), k = new Kit(0.06), B = def.baja ? pick(BAJA_BRANDS) : BRANDS[(def.n * 3 + Math.floor(Math.random() * 2)) % BRANDS.length];
  const U = g.userData = { neon: [], brand: B.name };
  const conc = "#9a948a", stucco = pick(["#d8c8a8", "#e0d0b8", "#c8b494", "#d4b8a0"]), trim = B.c;
  // apron with oil stains and expansion joints (its own mesh, so the canopy throws shade on it)
  const ak = new Kit(0.04); ak.box(28, 0.3, 22, conc, M(0, 0.15, 0));
  for (let i = 0; i < 14; i++) ak.box(rnd(0.6, 2.2), 0.02, rnd(0.6, 2.4), "#6a645c", M(rnd(-11, 6), 0.31, rnd(-9, 9), 0, rnd(0, 3), 0));
  for (const z of [-5.5, 0, 5.5]) ak.box(28, 0.02, 0.06, "#7a746a", M(0, 0.31, z)); for (const x of [-7, 0, 7]) ak.box(0.06, 0.02, 22, "#7a746a", M(x, 0.31, 0));
  { const am = ak.build(); am.traverse(o => { if (o.isMesh) { o.castShadow = false; o.receiveShadow = true; } }); g.add(am); }
  // canopy over the pumps
  const cx = -3, ch = 5.0;
  k.box(9, 0.4, 15, "#ece6da", M(cx, ch + 0.2, 0)); k.box(9.3, 0.95, 15.3, "#f2ede4", M(cx, ch + 0.65, 0)); k.box(9.34, 0.28, 15.34, trim, M(cx, ch + 0.45, 0)); k.box(9.36, 0.08, 15.36, B.c2, M(cx, ch + 0.95, 0));
  for (const z of [-5.6, 5.6]) { k.box(0.5, ch, 0.5, "#e8e2d8", M(cx, ch / 2, z)); k.box(0.54, 0.6, 0.54, trim, M(cx, 0.6, z)); }
  k.box(8.4, 0.05, 14.4, "#fff0d0", M(cx, ch - 0.02, 0), true); // lit underside
  for (const z of [-4.5, -1.5, 1.5, 4.5]) k.box(1.2, 0.06, 0.5, "#ffffff", M(cx, ch - 0.06, z), true);
  // pump islands with old-style pumps and glowing globes
  for (const z of [-2.8, 2.8]) {
    k.box(1.4, 0.28, 4.4, "#d8d2c4", M(cx, 0.44, z)); k.box(0.2, 1.2, 0.2, "#e8c020", M(cx, 0.9, z - 2.3)); k.box(0.2, 1.2, 0.2, "#e8c020", M(cx, 0.9, z + 2.3));
    for (const dz of [-0.95, 0.95]) {
      const pz = z + dz; k.box(0.7, 1.7, 0.55, trim, M(cx, 1.42, pz)); k.box(0.72, 0.5, 0.57, B.c2, M(cx, 1.7, pz)); k.box(0.02, 0.36, 0.4, "#20201c", M(cx - 0.36, 1.72, pz)); k.box(0.02, 0.36, 0.4, "#20201c", M(cx + 0.36, 1.72, pz));
      k.ball(0.28, B.c2, M(cx, 2.55, pz), 9, 7, true); k.cyl(0.18, 0.18, 0.12, trim, M(cx, 2.32, pz), 9);
      k.path([[cx - 0.36, 1.3, pz + 0.15], [cx - 0.6, 0.9, pz + 0.25], [cx - 0.55, 0.45, pz + 0.3], [cx - 0.38, 1.0, pz + 0.3]], 0.03, "#141414", 4);
    }
  }
  // the store: stucco box, parapet, big lit windows, awning
  const bx = 7.5, bz = -0.5, fx = bx - 3.5;
  k.box(7, 4.2, 12, stucco, M(bx, 2.25, bz)); k.box(7.3, 0.7, 12.3, stucco, M(bx, 4.6, bz)); k.box(7.32, 0.16, 12.32, trim, M(bx, 4.3, bz));
  k.box(0.06, 1.8, 3.6, "#3a3020", M(fx - 0.02, 1.95, bz - 2.6)); k.box(0.07, 1.6, 3.4, "#ffe2a8", M(fx - 0.04, 1.95, bz - 2.6), true);
  k.box(0.06, 1.8, 2.6, "#3a3020", M(fx - 0.02, 1.95, bz + 3.1)); k.box(0.07, 1.6, 2.4, "#ffe2a8", M(fx - 0.04, 1.95, bz + 3.1), true);
  for (const z of [-3.5, -2.6, -1.7]) k.box(0.08, 1.6, 0.06, "#3a3020", M(fx - 0.06, 1.95, bz + z + 0.9));
  k.box(0.08, 2.3, 1.2, "#3a2a1a", M(fx - 0.03, 1.45, bz + 0.6)); k.box(0.09, 1.2, 0.8, "#ffd890", M(fx - 0.05, 1.8, bz + 0.6), true);
  k.add(new THREE.BoxGeometry(1.4, 0.08, 10), "#8a3a2a", M(fx - 0.7, 3.25, bz, 0, 0, -0.35));
  for (let z = -4.8; z < 5; z += 0.8) k.box(1.42, 0.09, 0.38, B.c2, M(fx - 0.7, 3.26, bz + z, 0, 0, -0.35));
  // ice machine, propane cage, bench, trash, payphone
  k.box(1.5, 1.9, 0.9, "#f2f2f0", M(fx - 0.6, 1.25, bz - 5.2)); k.box(1.3, 0.5, 0.02, "#2a6ac8", M(fx - 1.06, 1.7, bz - 5.2, 0, -Math.PI / 2));
  k.box(1.2, 1.4, 1.0, "#c8c8c8", M(fx - 0.6, 1.0, bz + 5.0)); for (let i = 0; i < 4; i++) k.cyl(0.16, 0.16, 0.5, "#f0f0f0", M(fx - 0.6 + (i % 2) * 0.35 - 0.17, 0.6 + Math.floor(i / 2) * 0.55, bz + 5.0 - 0.2 + (i % 2) * 0.1), 7);
  for (let i = 0; i < 8; i++) k.box(0.02, 1.4, 1.0, "#8a8a8a", M(fx - 1.2 + i * 0.1, 1.0, bz + 5.0));
  k.box(1.8, 0.08, 0.45, "#7a5a3a", M(fx - 0.5, 0.75, bz + 1.9)); for (const dz of [-0.75, 0.75]) k.box(0.08, 0.45, 0.4, "#3a3a3a", M(fx - 0.5, 0.52, bz + 1.9 + dz));
  k.cyl(0.3, 0.27, 0.9, "#3a5a3a", M(cx + 0.9, 0.75, 6.2), 8);
  k.box(0.6, 2.0, 0.5, "#a8a8a0", M(fx - 0.4, 1.3, bz - 3.9)); k.box(0.62, 0.3, 0.52, "#2a5ac8", M(fx - 0.4, 2.2, bz - 3.9));
  // out back: drums, a tire stack, a junk truck, an old windmill
  for (let i = 0; i < 4; i++) k.cyl(0.32, 0.32, 0.9, pick(["#5a3a20", "#2a4a6a", "#7a2a1a", "#4a4a3a"]), M(bx + 4.2 + (i % 2) * 0.7, 0.75, bz + 7 + Math.floor(i / 2) * 0.7, rnd(-0.05, 0.05)), 9);
  k.cyl(0.32, 0.32, 0.9, "#6a4020", M(bx + 5.6, 0.62, bz + 6.5, Math.PI / 2, 0.6), 9);
  for (let i = 0; i < 5; i++) k.add(new THREE.TorusGeometry(0.42, 0.16, 5, 10), "#161616", M(bx + 4.5, 0.45 + i * 0.3, bz - 7.5, Math.PI / 2 + rnd(-0.1, 0.1), 0, rnd(0, 1)));
  g.add(k.build());
  const jt = makeWreck(); jt.position.set(bx + 8, 0.15, bz + 4); jt.rotation.set(0, 1.9, 0.05); g.add(jt);
  // windmill
  const wm = new Kit(0.05), wx = bx + 9, wz = -8.5; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) wm.tube([wx + a * 1.2, 0, wz + b * 1.2], [wx + a * 0.25, 10, wz + b * 0.25], 0.06, "#6a6a66", 4);
  for (let h = 2; h < 10; h += 2.4) { const w = 1.2 - h * 0.095; wm.box(w * 2, 0.06, 0.06, "#6a6a66", M(wx, h, wz + w)); wm.box(w * 2, 0.06, 0.06, "#6a6a66", M(wx, h, wz - w)); wm.box(0.06, 0.06, w * 2, "#6a6a66", M(wx + w, h, wz)); wm.box(0.06, 0.06, w * 2, "#6a6a66", M(wx - w, h, wz)); }
  wm.box(0.6, 0.5, 1.8, "#5a5a56", M(wx, 10.3, wz + 0.3)); wm.box(0.05, 1.2, 1.8, "#8a8a84", M(wx, 10.4, wz + 1.9));
  g.add(wm.build());
  const fk = new Kit(0.05); for (let i = 0; i < 16; i++) { const a = i / 16 * TAU; fk.add(new THREE.BoxGeometry(0.28, 1.5, 0.03), "#9a9a92", M(Math.cos(a) * 0.95, Math.sin(a) * 0.95, 0, 0, 0.3, a - Math.PI / 2)); }
  fk.cyl(0.14, 0.14, 0.3, "#4a4a46", M(0, 0, 0, Math.PI / 2), 8);
  const fan = fk.build(); fan.position.set(wx, 10.4, wz - 0.75); fan.rotation.y = 0.3; g.add(fan); U.fan = fan;
  // the guy on a bucket and his dog, both in the shade of the store
  const gk = new Kit(0.05), sx = fx - 1.4, sz = bz - 1.4;
  gk.cyl(0.2, 0.17, 0.5, "#d8d8d0", M(sx, 0.55, sz), 8); gk.box(0.42, 0.55, 0.26, pick(["#5a6a7a", "#8a3a2a", "#e0d8c8"]), M(sx, 1.15, sz, 0.1)); gk.box(0.38, 0.14, 0.45, "#3a4a6a", M(sx - 0.05, 0.86, sz - 0.18));
  gk.box(0.14, 0.5, 0.14, "#3a4a6a", M(sx - 0.13, 0.58, sz - 0.4)); gk.box(0.14, 0.5, 0.14, "#3a4a6a", M(sx + 0.1, 0.58, sz - 0.4)); gk.box(0.16, 0.1, 0.26, "#2a1a10", M(sx - 0.13, 0.36, sz - 0.46)); gk.box(0.16, 0.1, 0.26, "#2a1a10", M(sx + 0.1, 0.36, sz - 0.46));
  gk.ball(0.15, "#c8946a", M(sx, 1.58, sz - 0.02), 7, 5); gk.box(0.34, 0.1, 0.34, "#e8e0c8", M(sx, 1.7, sz - 0.05)); gk.box(0.32, 0.03, 0.22, "#e8e0c8", M(sx, 1.66, sz - 0.24)); gk.box(0.2, 0.12, 0.04, "#6a5a4a", M(sx, 1.53, sz - 0.15));
  gk.tube([sx - 0.2, 1.35, sz], [sx - 0.2, 1.0, sz - 0.3], 0.05, "#c8946a"); gk.tube([sx + 0.2, 1.35, sz], [sx + 0.12, 1.05, sz - 0.32], 0.05, "#c8946a"); gk.cyl(0.035, 0.035, 0.12, "#c87a2a", M(sx + 0.12, 1.1, sz - 0.36), 6);
  const dx = sx - 1.1, dz = sz + 1.3, dc = pick(["#8a6a3a", "#3a2a1a", "#c8a878"]);
  gk.add(new THREE.SphereGeometry(0.3, 7, 5), dc, M(dx, 0.5, dz, 0, 0, 0, 0.75, 0.55, 1.5)); gk.ball(0.16, dc, M(dx - 0.05, 0.48, dz - 0.48), 7, 5); gk.box(0.12, 0.1, 0.18, dc, M(dx - 0.05, 0.43, dz - 0.62));
  gk.box(0.06, 0.14, 0.08, "#2a1a10", M(dx - 0.13, 0.62, dz - 0.44, 0, 0, 0.4)); gk.box(0.06, 0.14, 0.08, "#2a1a10", M(dx + 0.05, 0.62, dz - 0.44, 0, 0, -0.4));
  for (const [a, b] of [[-0.12, -0.75], [0.1, -0.7]]) gk.box(0.08, 0.06, 0.3, dc, M(dx + a, 0.36, dz + b));
  g.add(gk.build());
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.04, 0.45, 5), new THREE.MeshLambertMaterial({ color: dc })); tail.geometry.translate(0, 0.22, 0); tail.rotation.x = 1.9; const tg = new THREE.Group(); tg.position.set(dx, 0.52, dz + 0.42); tg.add(tail); g.add(tg); U.dogTail = tg;
  // neon: brand on the canopy, OPEN and COLD BEER in the windows
  const add = (m, color, dead) => { g.add(m); U.neon.push({ m, c: m.material.color.clone(), t: rnd(0, 3), on: true, dead }); return m; };
  for (const z of [-7.7, 7.7]) { const nm = add(neonPlane(B.name, B.glow, 7.8, 0.8, 512, 64, 46), B.glow); nm.position.set(cx, ch + 0.65, z); nm.rotation.y = z > 0 ? 0 : Math.PI; }
  const nmS = add(neonPlane(B.name, B.glow, 13, 0.8, 512, 64, 46)); nmS.position.set(cx - 4.7, ch + 0.65, 0); nmS.rotation.y = -Math.PI / 2;
  const op = add(neonPlane("OPEN", "#ff2a3a", 1.4, 0.55, 128, 48, 34), "", false); op.position.set(fx - 0.12, 2.2, bz - 1.6); op.rotation.y = -Math.PI / 2;
  const cb = add(neonPlane(def.baja ? "CERVEZA" : "COLD BEER", "#3ac8ff", 1.9, 0.5, 192, 48, 30), "", Math.random() < 0.6); cb.position.set(fx - 0.12, 2.25, bz + 3.1); cb.rotation.y = -Math.PI / 2;
  // tall pylon sign out by the road, facing the way you come
  const pk = new Kit(0.05), px = -12, pz = 9; pk.box(0.45, 10, 0.45, "#6a6a66", M(px, 5, pz)); pk.box(5.4, 3.1, 0.5, B.c, M(px, 10.6, pz)); pk.box(5.6, 0.2, 0.6, B.c2, M(px, 12.25, pz)); pk.box(4.6, 1.5, 0.3, "#1a1a18", M(px, 8.2, pz));
  g.add(pk.build());
  const st = canvasTex(512, 300, x => { x.fillStyle = B.c; x.fillRect(0, 0, 512, 300); x.strokeStyle = B.c2; x.lineWidth = 14; x.strokeRect(12, 12, 488, 276); x.fillStyle = B.c2; x.textAlign = "center"; x.textBaseline = "middle"; let s = 96; x.font = `900 ${s}px Impact,Arial Black,sans-serif`; while (x.measureText(B.name).width > 460) { s -= 4; x.font = `900 ${s}px Impact,Arial Black,sans-serif`; } x.fillText(B.name, 256, 120); x.font = "700 44px Impact,Arial Black,sans-serif"; x.fillText(B.sub, 256, 225); });
  st.userData.own = true; for (const sgn of [1, -1]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(5.2, 2.9), new THREE.MeshLambertMaterial({ map: st, emissive: 0x222222, emissiveMap: st })); m.position.set(px, 10.6, pz + sgn * 0.26); if (sgn < 0) m.rotation.y = Math.PI; g.add(m); }
  const price = "$" + gasPrice(def.n + 1).toFixed(2);
  for (const sgn of [1, -1]) { const pm = add(neonPlane(price, "#ffb030", 4.2, 1.2, 256, 72, 60), ""); pm.position.set(px, 8.2, pz + sgn * 0.17); if (sgn < 0) pm.rotation.y = Math.PI; }
  // moths round the canopy lights at night
  const mg = new THREE.Group(); for (let i = 0; i < 14; i++) { const mm = new THREE.Mesh(new THREE.SphereGeometry(0.04, 4, 3), new THREE.MeshBasicMaterial({ color: 0xfff4d8 })); mg.add(mm); } mg.position.set(cx, 0, 0); g.add(mg); U.moths = mg;
  return g;
}

// ---------- crosswind gusts: a warning, then a shove sideways you have to steer against ----------
const WIND = { next: 10, st: 0, t: 0, dir: 1, str: 0, env: 0, push: 0, au: null };
function windAudio() {
  if (!AU || WIND.au) return WIND.au;
  const len = AC.sampleRate * 3, b = AC.createBuffer(1, len, AC.sampleRate), d = b.getChannelData(0); let br = 0;
  for (let i = 0; i < len; i++) { br = br * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = br * 6 + (Math.random() * 2 - 1) * 0.25; } // brownish noise with some air in it
  const src = AC.createBufferSource(); src.buffer = b; src.loop = true;
  const low = AC.createBiquadFilter(); low.type = "lowpass"; low.frequency.value = 260; low.Q.value = 0.7;
  const howl = AC.createBiquadFilter(); howl.type = "bandpass"; howl.frequency.value = 520; howl.Q.value = 5;
  const hiss = AC.createBiquadFilter(); hiss.type = "highpass"; hiss.frequency.value = 2500;
  const gl = AC.createGain(), gh = AC.createGain(), gs = AC.createGain(), out = AC.createGain(), pan = AC.createStereoPanner ? AC.createStereoPanner() : AC.createGain();
  gl.gain.value = 0.9; gh.gain.value = 0.55; gs.gain.value = 0.05; out.gain.value = 0;
  src.connect(low); src.connect(howl); src.connect(hiss); low.connect(gl); howl.connect(gh); hiss.connect(gs); gl.connect(out); gh.connect(out); gs.connect(out); out.connect(pan); pan.connect(AU.sfx);
  src.start(); return (WIND.au = { out, howl, low, pan, gs });
}
function windOk() { const d = L && L.def; return d && ["ride", "chase", "baja", "final"].includes(d.kind) && d.n >= 2 && !TEST.noWind; }
function updateWind(dt) {
  WIND.push = 0; if (!L) return;
  const d = L.def, cr = d.cruise;
  if (mode !== "ride" || !windOk()) { WIND.env = Math.max(0, WIND.env - dt * 2); WIND.st = 0; }
  else {
    if (WIND.st === 0) { WIND.next -= dt; if (WIND.next <= 0 && P.s < d.len - 150 && L.t > 4) { WIND.st = 1; WIND.t = 1.7; WIND.dir = Math.random() < 0.5 ? -1 : 1; WIND.str = rnd(2.5, 3.7) * (TEST.windStr || 1); WIND.dur = rnd(2.8, 4.6); pop(WIND.dir < 0 ? "◄◄ CROSSWIND" : "CROSSWIND ►►", "#e8f0ff", 40, 1800); if (Math.random() < 0.5) spawn("tumble", P.s + rnd(70, 100), -WIND.dir * (d.R + 3), { vx: WIND.dir * rnd(6, 8) }); } }
    else if (WIND.st === 1) { WIND.t -= dt; WIND.env = Math.min(0.25, WIND.env + dt * 0.2); if (WIND.t <= 0) { WIND.st = 2; WIND.t = WIND.dur; WIND.t0 = WIND.dur; } }
    else if (WIND.st === 2) {
      WIND.t -= dt; const u = 1 - WIND.t / WIND.t0, shape = Math.min(1, u / 0.18) * Math.min(1, WIND.t / 0.7);
      WIND.env = shape * (0.75 + 0.25 * Math.sin(clock * 7.3) * Math.sin(clock * 3.1 + 1));
      WIND.push = WIND.dir * WIND.str * WIND.env * clamp(P.speed / cr, 0.5, 1.3);
      shake = Math.max(shake, WIND.env * 0.12);
      if (WIND.t <= 0) { WIND.st = 0; WIND.next = rnd(12, 24) * (TEST.windEvery || 1); }
    }
  }
  windPlan = WIND.env > 0.05 ? { on: true, dir: WIND.dir } : null;
  // dust thickens the air while it blows, on the dusty levels
  if (world && world.wx && world.wx.dust) { const P0 = world.def.P, k = WIND.env; scene.fog.near = lerp(P0.fn, P0.fn * 0.35, k); scene.fog.far = lerp(P0.ff, P0.ff * 0.45, k); scene.fog.color.set(P0.fog).lerp(new THREE.Color(P0.sand), k * 0.45); }
  const au = windAudio(); if (au) { const t = AC.currentTime, e = WIND.env;
    au.out.gain.setTargetAtTime(SET.sfx ? e * 0.9 : 0, t, 0.12); au.howl.frequency.setTargetAtTime(380 + e * 520 + Math.sin(clock * 2.3) * 90, t, 0.2); au.low.frequency.setTargetAtTime(200 + e * 320, t, 0.2); au.gs.gain.setTargetAtTime(0.03 + e * 0.12, t, 0.2);
    if (au.pan.pan) au.pan.pan.setTargetAtTime(-WIND.dir * 0.65, t, 0.3); }
}

// ---------- rules carried over from the 32-bit version ----------
const STRANDS = [
  { id: "lupe", name: "Lupe", n: 1, ask: "Got any gas?", fix: "She ran her peanut tank dry. You siphon her a quart of yours.", cost: 300 },
  { id: "prof", name: "The Professor", n: 4, ask: "Anybody got a 7/16?", fix: "Loose battery cable. You snug it up with your 7/16.", cost: 0 },
  { id: "p1", name: "The Kid", n: 5, ask: "Nail in my tire.", fix: "A kid on a Sportster with a nail in the rear. You plug it and air it up.", cost: 1200 },
  { id: "steve", name: "Steve", n: 7, ask: "Spare plug?", fix: "Front plug's fouled black. You give him your spare.", cost: 800 },
  { id: "jim", name: "Big Jim", n: 8, ask: "Blew a fuse.", fix: "Big Jim blew his ignition fuse. You keep spares taped under the seat.", cost: 300 },
  { id: "doc", name: "Doc", n: 9, ask: "Need a jump.", fix: "Dead battery. You jump him off yours. He doesn't ask where you're headed.", cost: 0 },
  { id: "p2", name: "Red", n: 11, ask: "Headlight's out.", fix: "His headlight plug shook loose. You push it back on.", cost: 0 },
  { id: "guero", name: "El Güero", n: 16, ask: "Ayuda, güey.", fix: "El Güero's throttle cable snapped. You rig it with safety wire.", cost: 500 },
  { id: "flaca", name: "La Flaca", n: 17, ask: "Threw my chain.", fix: "La Flaca threw her chain. You knock the axle back and set the slack.", cost: 0 },
];
const PARTS = [["carb", "Linkert carb", "throttle", 3000], ["pipes", "SPC Lanesplitter pipes", "throttle", 5000], ["ign", "Dyna 2000i ignition", "throttle", 6000], ["cams", "Feuling cams", "throttle", 7000],
  ["wheels", "Invader wheels", "swerve", 5000], ["fork", "Öhlins fork", "swerve", 10000], ["bore", "S&S 93\" big bore", "throttle", 15000, 12], ["emu", "Race Tech emulators", "swerve", 9000, 12]];
const LOC_COST = 599, LOC_MAX = 9, PLOW_COST = 4500, TANK = 2;
const RANKS = [[18, "Legend of the highway"], [15, "Legend of the highway"], [14, "Pig shaker"], [13, "Joshua Tree saint"], [11, "Road captain"], [8, "Patched member"], [5, "Hangaround"], [3, "Prospect"], [0, "Weekend warrior"]];
const rankOf = n => RANKS.find(r => n >= r[0])[1];
const SLOTS = [[-1.8, 1.2], [1.5, 3.0], [-1.8, 4.6], [1.5, 6.6], [-1.8, 8.6], [1.5, 10.6], [-1.8, 12.6], [1.5, 14.6], [-1.8, 16.6]];

// ---------- state ----------
let mode = "boot", modeT = 0, clock = 0, shake = 0;
const G = { lvl: 0 }, P = { s: 0, x: 2.2, speed: 0, lean: 0, inv: 0, crash: 0, hop: 0, hv: 0, ctl: 0, roll: 0 };
let L = null, bike = null, bikeShadow = null, station = null;
const TEST = { god: false, bot: false, forceAxle: false, forceFlip: false, errors: [] };
const keys = {}, TOUCH = { l: 0, r: 0, g: 0, b: 0 };
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tv = new THREE.Vector3(), tv2 = new THREE.Vector3();

function newRun() {
  for (const k of Object.keys(G)) delete G[k];
  Object.assign(G, { lvl: 1, money: 2000, earned: 0, loc: 3, lives: 3, thr: 0, swv: 0, plow: false, parts: {}, paint: 0, pack: [], dodged: 0, close: 0, chain: 0, best: 0,
    spentGas: 0, spentParts: 0, savedTortoise: false, freeGas: false, owed: false, reached: 1, flipLevel: pick([2, 3]), how: "", atShop: false });
  rebuildBike(); startLevel(1);
}
function earn(c) { G.money += c; G.earned += c; }
function spend(c, gas) { G.money -= c; if (gas) G.spentGas += c; else G.spentParts += c; }
const combo = () => Math.min(4, 1 + Math.floor(G.chain / 5));
function rebuildBike(noRider) {
  if (bike) drop(bike);
  bike = makeBike({ style: "chopper", cone: true, over: 0.3, sack: true, paint: G.paint || 0, rider: noRider ? null : PLAYER_LOOK, wheels: G.parts && G.parts.wheels ? "invader" : "spoke", lanesplitter: G.parts && G.parts.pipes, plow: G.plow });
  scene.add(bike);
  if (!bikeShadow) { bikeShadow = shadowMesh(0.7, 1.6); scene.add(bikeShadow); }
}
function shadowMesh(w, l) { const m = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, l * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })); m.rotation.x = -Math.PI / 2; m.renderOrder = 1; return m; }
function addShadow(g, w, l) { const m = shadowMesh(w, l); m.position.y = 0.04; g.add(m); return m; }

// ---------- levels ----------
function startLevel(n) {
  clearLevel(); L = null;
  G.lvl = n; G.reached = Math.max(G.reached || 1, n); G.atShop = false;
  const def = levelDef(n); buildWorld(def);
  if (station) { drop(station); station = null; }
  L = { def, t: 0, obs: [], props: [], pack: [], spawnT: 3, pickT: rnd(2.5, 4), done: false, arriveT: 0, snap: JSON.stringify(G), banner: "", events: {}, fx: [] };
  P.s = 0; P.x = homeX(def); P.speed = def.cruise; P.inv = 2; P.crash = 0; P.lean = 0; P.hop = 0; P.hv = 0; P.ctl = 0; P.slip = 0; P.weave = 0; P.pctl = 0;
  if (def.kind !== "final") { station = makeStation(def); placeOn(station, def.len + 45, def.R + 11, 0); station.position.y = groundAt(def.len + 45, def.R + 4); scene.add(station); }
  // set pieces
  const st = STRANDS.find(s => s.n === n && !G.pack.includes(s.id));
  if (st && (def.kind === "ride" || def.kind === "baja")) {
    const s = def.len * rnd(0.32, 0.55); L.events.strand = { s, st, state: 0, x: def.R + 1.4 };
    const look = PACK_LOOKS[st.id], b = makeBike({ style: "chopper", paint: look.paint, wheels: look.wheels, pipesUp: look.pipesUp });
    L.events.strand.bike = addProp(b, s + 4, def.R + 1.4, 0, 0.12, -0.25); const rp = standingRider(look); addProp(rp, s, def.R + 2.4, 0, Math.PI * 0.6); L.events.strand.rider = rp;
    addProp(makeSign(["RIDER", "AHEAD"]), s - 230, def.R + 3.2, 0, Math.PI);
  }
  if ((n === G.flipLevel || TEST.forceFlip) && def.kind === "ride") {
    const s = def.len * (L.events.strand ? 0.75 : rnd(0.35, 0.6)); L.events.flip = { s, state: 0, x: def.R + 1.9, off: 2.4 };
    { const fg = new THREE.Group(), t = makeDesertTort(true), sc = 3.6; t.scale.setScalar(sc); t.rotation.z = Math.PI; t.position.y = 0.41 * sc; fg.add(t); L.events.flip.mesh = addProp(fg, s, def.R + 1.9, 0, 0); L.events.flip.t = t; L.events.flip.sc = sc;
      // his black Sportster, laid down on its right side just ahead of him: he was riding it when he went over
      L.events.flip.bike = addProp(makeSportster(), s + 4.6, def.R + 1.5, 0.15, Math.PI - 0.45, -(Math.PI / 2 - 0.3)); } addProp(makeSign(["TORTOISE", "XING"]), s - 220, def.R + 3.2, 0, Math.PI);
  }
  if (n === PAN_LEVEL && !G.savedPan) {
    const s = def.len * 0.35; L.events.pan = { s, state: 0, x: def.R + 1.6 };
    addProp(makePanAm(), s + 5, def.R + 1.6, 0, 0.3); L.events.pan.man = addProp(makeJesus(false), s, def.R + 2.6, 0, Math.PI * 0.6);
    addProp(makeSign(["BIKE", "BROKE DOWN"]), s - 230, def.R + 3.2, 0, Math.PI);
  }
  if ((TEST.forceAxle || Math.random() < 0.01) && def.kind === "ride") L.events.axle = { at: rnd(6, def.dur - 8), t: -1 };
  if (n > 1) TEST.forceAxle = TEST.forceFlip = false;
  if (def.kind === "boss") {
    const d = makeThing("devil"); d.scale.setScalar(24); scene.add(d); L.devil = { mesh: d, throwT: 3.5, sink: 0 };
    L.boss = { t: 0, goal: G.savedPan ? 15 : 30, won: false, jesus: null, sky: 0, flash: 0, wonT: 0 }; setSky(PAL.dusk);
    L.torts = [];
    for (let s = 70, i = 0; s < def.len - 20; s += rnd(26, 44), i++) {
      const side = i % 2 ? -1 : 1, x = side * (def.R + rnd(2.0, 4.0)), m = makeDemonTort(); m.scale.setScalar(rnd(1.8, 2.5));
      addProp(m, s, x, 0, side > 0 ? Math.PI / 2 : -Math.PI / 2); L.torts.push({ mesh: m, s, x, side, yaw: side > 0 ? Math.PI / 2 : -Math.PI / 2, hissed: false, ph: Math.random() * 9, turn: 0, lastA: 0, sc: m.scale.x });
    }
  }
  L.dtorts = [];
  if (def.kind !== "boss" && !/coast|hell/.test(def.P.biome)) { // desert tortoises on the shoulder, some with opinions
    for (let s = rnd(90, 160); s < def.len - 120; s += rnd(130, 230)) {
      if (L.events.flip && Math.abs(s - L.events.flip.s) < 90) continue;
      if (L.events.strand && Math.abs(s - L.events.strand.s) < 40) continue;
      const side = Math.random() < 0.75 ? 1 : -1, x = side * (def.R + rnd(0.6, 1.2)), m = makeDesertTort(); m.scale.setScalar(rnd(2.3, 2.7)); addShadow(m, 0.45, 0.55);
      addProp(m, s, x, 0, (side > 0 ? Math.PI / 2 : -Math.PI / 2) + side * rnd(0.2, 0.5)); L.dtorts.push({ mesh: m, s, x, said: false, talk: null, ph: Math.random() * 9 });
    }
  }
  if (def.kind === "peace") L.events.truck = { s: def.len * 0.45, state: 0 };
  if (def.kind === "chase") { const c = makeCar("cop"); scene.add(c); addShadow(c, 1.1, 2.4); L.cop = { mesh: c, s: -75, x: homeX(def), flash: 0 }; siren(true); }
  if (def.kind === "baja" && n === BAJA) { addProp(makeBillboard(["BIENVENIDOS", "A MÉXICO"], "#f0e8d0", "#2a6a3a"), 90, def.R + 9, 0, -0.35); }
  spawnPack();
  if (G.beerInv) { P.inv = 5; G.beerInv = 0; }
  playSong(def.song); setMode("ride"); showCard();
}
function addProp(mesh, s, x, h = 0, yaw = 0, roll = 0) { placeOn(mesh, s, x, 0, yaw, roll); mesh.position.y = groundAt(s, x) + h; scene.add(mesh); L.props.push(mesh); return mesh; }
function drop(o) {
  if (!o) return; scene.remove(o);
  o.traverse(c => { if (c.geometry) c.geometry.dispose(); const ms = Array.isArray(c.material) ? c.material : c.material ? [c.material] : []; for (const m of ms) if (m !== MAT.lit && m !== MAT.glow && m !== MAT.ground && m !== MAT.chrome) { if (m.map && m.map.userData.own) m.map.dispose(); m.dispose(); } });
}
function clearLevel() {
  if (!L) return;
  for (const o of L.obs) { drop(o.mesh); if (o.marker) drop(o.marker); } for (const m of L.props) drop(m); for (const p of L.pack) drop(p.mesh);
  if (L.devil) drop(L.devil.mesh); if (L.cop) drop(L.cop.mesh); siren(false);
  if (L.boss && L.boss.jesus) drop(L.boss.jesus);
  voxStop();
}
function spawnPack() {
  for (const p of L.pack) drop(p.mesh); L.pack = [];
  G.pack.forEach((id, i) => {
    const look = PACK_LOOKS[id], m = makeBike({ style: "chopper", paint: look.paint, rider: look, wheels: look.wheels, pipesUp: look.pipesUp }); addShadow(m, 0.6, 1.5);
    const sl = SLOTS[i % SLOTS.length]; scene.add(m); L.pack.push({ id, mesh: m, ox: sl[0], oz: sl[1], x: P.x + sl[0], s: P.s - sl[1], lean: 0, ph: Math.random() * 9 });
  });
}

// ---------- entities ----------
const BAG_COL = ["#2a2a2e", "#5a1a1a", "#c8c0b0", "#1a3a6a", "#3a3a3a", "#6a5a3a"];
function spawn(type, s, x, o = {}) {
  const d = L.def, cr = d.cruise; let m, ob = { type, s, x, v: 0, vx: 0, w: 0.5, l: 0.6, h: 0, solid: true, yaw: 0, spin: 0, passed: false, hit: false };
  switch (type) {
    case "bagger": m = makeBike({ style: "bagger", color: pick(BAG_COL), rider: pick(BAGGER_DADS), wife: (TEST.wife || Math.random() < 0.35) ? pick(BAG_WIVES) : null }); addShadow(m, 0.6, 1.4); Object.assign(ob, { v: cr * rnd(0.55, 0.68), w: 0.45, l: 1.3 }); break;
    case "pig": m = makeBike({ style: "cop", color: "#f2f2f2", rider: COP_LOOK }); addShadow(m, 0.6, 1.4); Object.assign(ob, { v: cr * 0.7, w: 0.45, l: 1.3 }); break;
    case "car": case "pickup": case "semi": { m = makeCar(type); const u = m.userData; addShadow(m, u.W + 0.2, u.L + 0.3); Object.assign(ob, { v: o.same ? cr * (o.vf || 0.5) : -cr * rnd(0.65, 0.8), w: u.W, l: u.L, yaw: o.same ? 0 : Math.PI, same: !!o.same }); if (!o.same && !o.quiet) sfx("horn"); if (o.lc) ob.lc = { t: o.lc, st: 0 }; break; }
    case "downed": { m = new THREE.Group(); const b = makeBike({ style: "bagger", color: pick(BAG_COL) }); b.rotation.z = Math.PI / 2 * 0.92; b.position.y = 0.45; m.add(b); const r = standingRider(pick(BAGGER_DADS)); r.position.set(1.3, 0, 0.6); r.rotation.y = 2.4; m.add(r); Object.assign(ob, { w: 1.0, l: 1.3 }); break; }
    case "toker": { m = new THREE.Group(); const b = makeBike({ style: "sport", color: pick(["#40d040", "#ff6a10", "#1a8aff"]) }); b.rotation.z = 0.12; m.add(b); const r = standingRider({ hat: "full", hc: "#202020", jacket: "#e8e8e8", jeans: "#202024", skin: "#e0b090" }); r.position.set(-0.9, 0, 0.3); r.rotation.y = -1.2; m.add(r); const k = new Kit(); k.tube([0, 0, 0], [0.2, 0.9, -0.4], 0.015, "#202020"); k.box(0.1, 0.16, 0.02, "#111", M(0.2, 0.95, -0.42)); const st = k.build(); st.position.set(-0.55, 1.4, 0.25); m.add(st); Object.assign(ob, { w: 0.9, l: 1.1 }); break; }
    case "tumble": m = makeThing("tumble"); Object.assign(ob, { w: 0.55, l: 0.55, h: 0.55, vx: o.vx || 3, spin: 1, smash: true }); break;
    case "hole": m = makeThing("hole"); Object.assign(ob, { w: 0.85, l: 0.75 }); break;
    case "burro": m = makeThing("burro"); Object.assign(ob, { w: 0.6, l: 0.6, vx: o.vx || 0.8, yaw: (o.vx || 0.8) > 0 ? -Math.PI / 2 : Math.PI / 2 }); break;
    case "perro": m = makeThing("perro"); Object.assign(ob, { w: 0.35, l: 0.35, vx: o.vx || 4.5, yaw: (o.vx || 4.5) > 0 ? -Math.PI / 2 : Math.PI / 2 }); break;
    case "tope": m = makeThing("tope"); Object.assign(ob, { w: 99, l: 0.5, solid: false, tope: true }); addProp(makeSign(["TOPE"]), s - 110, d.R + 2.2, 0, Math.PI); break;
    case "fire": m = makeThing("fire"); Object.assign(ob, { w: 0.75, l: 0.75, h: 0.8, solid: false, fly: o.fly, smash: true }); { const mk = shadowMesh(1.2, 1.2); mk.material = mk.material.clone(); mk.material.color.set("#ff3000"); scene.add(mk); ob.marker = mk; } break;
    case "cash": case "beer": case "loc": case "gascan": m = makeThing(type); Object.assign(ob, { w: 0.55, l: 0.7, h: 0.85, solid: false, pickup: true, spin: 2.5 }); break;
  }
  ob.mesh = m; scene.add(m); L.obs.push(ob); posObj(ob); return ob;
}
function posObj(o) {
  if (o.fly) { const f = o.fly, t = clamp(f.t / f.dur, 0, 1); placeOn(o.mesh, lerp(f.s0, f.s1, t), lerp(f.x0, f.x1, t), 0); o.mesh.position.y += lerp(f.h0, 0.8, t) + Math.sin(t * Math.PI) * 30; if (o.marker) { placeOn(o.marker, f.s1, f.x1, 0.06); o.marker.rotateX(-Math.PI / 2); o.marker.scale.setScalar(0.4 + t); } return; }
  placeOn(o.mesh, o.s, o.x, 0, o.yaw + (o.lc && o.v ? -Math.atan2(o.vx, Math.abs(o.v)) * Math.sign(o.v) * 0.9 : 0)); o.mesh.position.y = groundAt(o.s, o.x) + (o.h || 0) + (o.bob ? Math.sin(clock * 3 + o.s) * 0.12 : 0);
  if (o.spin && o.pickup) o.mesh.rotateY(clock * o.spin);
  if (o.type === "tumble") { o.mesh.rotateZ(-o.x / 0.55); o.mesh.position.y += Math.abs(Math.sin(clock * 5 + o.s)) * 0.5; }
  if (o.type === "fire") { o.mesh.rotateX(-o.s / 0.8); const k = 1 + Math.sin(clock * 20) * 0.08; o.mesh.scale.set(k, k, k); }
  if (o.type === "burro" || o.type === "perro") o.mesh.position.y += Math.abs(Math.sin(clock * (o.type === "perro" ? 14 : 5))) * 0.05;
}
function removeObj(o) { drop(o.mesh); if (o.marker) drop(o.marker); o.dead = true; }

const TABLES = {
  ride: n => [["tumble", 3], ["hole", 2], ["car", 2.2], ["pickup", n >= 2 ? 1 : 0], ["bagger", n >= 4 ? 3 : n >= 2 ? 1.2 : 0.6], ["toker", n >= 2 ? 0.8 : 0], ["pig", n >= 3 ? 1.6 : 0], ["downed", n >= 5 ? 0.9 : 0], ["semi", n >= 5 ? 1 : 0.3], ["slowsemi", n >= 6 ? 0.5 : 0]],
  baja: () => [["burro", 3], ["perro", 2], ["tope", 1.4], ["hole", 2], ["car", 1], ["pickup", 1], ["semi", 0.4]],
  final: () => [["burro", 1.2], ["perro", 1.2], ["tope", 1], ["car", 1], ["pickup", 0.8]],
  boss: () => [],
  chase: () => [["car", 2.5], ["semi", 1], ["pickup", 1], ["hole", 1], ["pig", 1]],
  peace: () => [],
};
function wpick(list) { const t = list.reduce((a, b) => a + b[1], 0); let r = Math.random() * t; for (const [k, w] of list) { if ((r -= w) <= 0) return k; } return list[0][0]; }
function spawnHazard() {
  const d = L.def, R = d.R, list = TABLES[d.kind](d.n).filter(x => x[1] > 0); if (!list.length) return;
  const type = wpick(list), lanes = lanesOf(d), mine = lanes.filter(v => v > 0), theirs = lanes.filter(v => v < 0);
  let s = P.s + rnd(210, 250), x = pick(lanes) + rnd(-0.9, 0.9), o = {};
  if (type === "car" || type === "pickup" || type === "semi") { s = P.s + rnd(360, 420); x = (d.baja ? theirs[0] : theirs[theirs.length - 1]) + rnd(-0.3, 0.3); if (type === "semi" && !d.baja && Math.random() < 0.5) o.lc = rnd(0.5, 2.5); }
  if (type === "slowsemi") { x = mine[mine.length - 1]; if (!d.baja) o.lc = rnd(1.5, 4.5); }
  if (type === "bagger" || type === "pig") { x = pick(mine) + rnd(-0.6, 0.6); }
  if (type === "downed") x = mine[mine.length - 1] + rnd(0, 1.2);
  if (type === "toker") x = R - 0.4;
  if (type === "tumble" || type === "burro" || type === "perro") { const dir = Math.random() < 0.5 ? 1 : -1; x = -dir * (R + 3); o.vx = dir * (type === "tumble" ? rnd(2.5, 4.5) : type === "burro" ? rnd(0.6, 1.1) : rnd(4, 5.5)); if (type === "burro") { x = -dir * rnd(R * 0.3, R + 1); s = P.s + rnd(160, 210); } }
  if (type === "tope") x = 0;
  // keep one lane open near this spot
  for (const q of L.obs) if (!q.dead && !q.pickup && Math.abs(q.s - s) < 26 && (q.tope || type === "tope" || (d.baja ? Math.sign(q.x) !== Math.sign(x) : (q.x > -0.5 && x > -0.5)) || Math.abs(q.x - x) < 2.4)) return;
  if (L.events.strand && Math.abs(s - L.events.strand.s) < 90) return;
  if (L.events.flip && Math.abs(s - L.events.flip.s) < 90) return;
  if (type === "slowsemi") { o.same = true; spawn("semi", s, x, o); return; }
  spawn(type, s, x, o);
}
// everyday traffic: a steady stream the other way, and slower cars and rigs in your two lanes
function trafficGap(d) { return d.kind === "ride" ? rnd(1.3, 2.6) * lerp(1.15, 0.8, clamp((d.n - 1) / 11, 0, 1)) : d.kind === "chase" ? rnd(1.2, 2.2) : d.kind === "baja" || d.kind === "final" ? rnd(2.6, 4.5) : 99; }
function spawnTraffic() {
  const d = L.def; if (!["ride", "chase", "baja", "final"].includes(d.kind)) return;
  const lanes = lanesOf(d), mine = lanes.filter(v => v > 0), theirs = lanes.filter(v => v < 0);
  const kind = wpick([["car", 5], ["pickup", 2.2], ["semi", d.n >= 2 ? 1.6 : 0.6]]), same = !d.baja && Math.random() < (d.n >= 3 ? 0.38 : 0.25);
  let s, x, o = { quiet: true };
  if (same) { s = P.s + rnd(230, 280); x = pick(mine) + rnd(-0.25, 0.25); o.same = true; o.vf = kind === "semi" ? rnd(0.45, 0.55) : rnd(0.5, 0.72); if (Math.random() < (kind === "semi" ? 0.6 : 0.25)) o.lc = rnd(1, 5); }
  else { s = P.s + rnd(380, 460); x = pick(theirs) + rnd(-0.25, 0.25); if (!d.baja && Math.random() < (kind === "semi" ? 0.45 : 0.15)) o.lc = rnd(0.5, 3); }
  for (const q of L.obs) if (!q.dead && !q.pickup && Math.abs(q.s - s) < (same ? 34 : 22) && (Math.abs(q.x - x) < 2.4 || q.tope || (same && q.x > -0.5))) return;
  for (const ev of [L.events.strand, L.events.flip, L.events.pan]) if (ev && Math.abs(s - ev.s) < 90) return;
  spawn(kind, s, x, o);
}
// turn signals, then a slow lane change; the bot and the collision code see it through o.vx
function laneChange(o, dt) {
  const c = o.lc, d = L.def, lanes = lanesOf(d), U = o.mesh.userData;
  if (c.st === 0) { c.t -= dt; if (c.t > 0) return;
    const side = lanes.filter(v => Math.sign(v) === Math.sign(o.x)); const to = side.reduce((a, v) => Math.abs(v - o.x) > Math.abs(a - o.x) ? v : a, side[0]);
    if (Math.abs(to - o.x) < 1) { o.lc = null; return; }
    for (const q of L.obs) if (q !== o && !q.dead && !q.pickup && Math.abs(q.x - to) < 2 && Math.abs(q.s - o.s) < o.l + q.l + 8) { c.t = rnd(1, 2); return; }
    c.st = 1; c.to = to; c.blink = 0; c.sig = 2.4; const ds = o.s - P.s; if (o.type === "semi" && ds > 0 && ds < 170 && mode === "ride") pop("BIG RIG SIGNALING", "#ffb030", 40);
    c.local = Math.sign(to - o.x) * (o.yaw ? -1 : 1);
  }
  c.blink += dt; const on = (c.blink % 0.7) < 0.38; if (U.ind) { U.ind.l.visible = on && c.local < 0; U.ind.r.visible = on && c.local > 0; }
  if (c.st === 1) { c.sig -= dt; if (c.sig <= 0) { c.st = 2; o.vx = (c.to - o.x) / 2.6; } }
  else if (c.st === 2 && Math.abs(c.to - o.x) < Math.abs(o.vx) * dt * 1.5 + 0.02) { o.x = c.to; o.vx = 0; c.st = 3; c.left = 1.2; }
  else if (c.st === 3) { c.left -= dt; if (c.left <= 0) { if (U.ind) U.ind.l.visible = U.ind.r.visible = false; o.lc = null; } }
}
function spawnPickup() {
  const d = L.def, R = d.R; if (d.kind === "boss") return; let t = "cash"; const r = Math.random();
  if (r < 0.13 && G.loc < LOC_MAX) t = "loc"; else if (r < 0.23) t = "beer"; else if (r < 0.3 && !G.freeGas) t = "gascan";
  const s = P.s + rnd(200, 240), x = pick(lanesOf(d)) + rnd(-0.8, 0.8);
  for (const q of L.obs) if (!q.dead && Math.abs(q.s - s) < 14) return;
  const o = spawn(t, s, x); o.bob = true;
}

// ---------- pops / banner / card ----------
function pop(text, color = "#ffd040", y = 34, ms = 1400) { const e = document.createElement("div"); e.className = "pop"; e.textContent = text; e.style.color = color; e.style.top = y + "%"; e.style.fontSize = "1.25em"; if (ms > 1400) e.style.animationDuration = ms / 1000 + "s"; $("pops").appendChild(e); setTimeout(() => e.remove(), ms); }
function banner(html) { const b = $("banner"); if (L.banner === html) return; L.banner = html; b.innerHTML = html; b.style.display = html ? "block" : "none"; }
function showCard() { const d = L.def; $("cN").textContent = `LEVEL ${d.n} OF ${FINAL}`; $("cT").textContent = d.name; $("cS").textContent = d.sub; $("card").style.display = "flex"; L.cardT = 3.6; }
function setMode(m) { if (m !== "ride" && m !== "arrive") voxStop(); mode = m; modeT = 0; $("hud").style.display = (m === "ride" || m === "arrive" || m === "crash") ? "block" : "none"; showTouch(); }

// ---------- hits ----------
function hit(o, why) {
  if (P.inv > 0 || P.crash > 0 || TEST.god || L.hold || L.def.kind === "peace") return false;
  o.hit = true; if (G.chain >= 5) pop("COMBO BROKEN", "#aaaaaa", 44); G.chain = 0; shake = 0.7; sfx("hit"); dust(P.s, P.x, 14, "#c8a878");
  if (o.smash && G.plow && o.type !== "fire") { removeObj(o); pop("PLOWED", "#e0e0e0"); earn(100); return false; }
  if (o.smash && G.plow && o.type === "fire") { removeObj(o); pop("PLOWED THROUGH FIRE", "#ffb030"); return false; }
  if (o.type === "tumble" || o.type === "fire") removeObj(o);
  if (G.loc > 0) { G.loc--; P.inv = 1.8; P.speed *= 0.55; sfx("loc"); pop(G.loc ? "LOCTITE! BOLTS HOLD" : "LAST LOCTITE!", "#ff6a5a"); P.hv = 2.2; return true; }
  spill(why || o.type); return true;
}
const WHY = { lowside: "a lowside, leaned too hard at speed", highside: "a highside, flicked it back and forth too hard", tumble: "a tumbleweed", hole: "a pothole", bagger: "a bagger", pig: "a motor cop", car: "an oncoming car", pickup: "an oncoming pickup", semi: "a big rig", downed: "a downed bagger", toker: "a biketoker", burro: "a burro", perro: "a perro", tope: "a tope at speed", fire: "a fireball", axle: "a loose axle nut", busted: "the pig" };
function spill(why) {
  if (why !== "lowside" && why !== "highside") P.crashKind = "hit";
  G.lives--; G.how = WHY[why] || why; P.crash = 2.6; P.cs = P.speed; sfx("crash"); shake = 1.2; dust(P.s, P.x, 30, "#d8b888"); setMode("crash");
  pop(G.lives > 0 ? `SPILL! ${G.lives} LEFT` : "THAT'S THE LAST ONE", "#ff4a3a", 40);
}
function dust(s, x, n, color) { const p = world.T.at(s, x, 0.4); for (let i = 0; i < n; i++) FX.add(p, V3(rnd(-3, 3), rnd(1, 4), rnd(-3, 3)), color, rnd(0.5, 1.1)); }

// ---------- particles ----------
const FX = {
  n: 420, init() { const g = new THREE.BufferGeometry(); this.pos = new Float32Array(this.n * 3); this.col = new Float32Array(this.n * 3); g.setAttribute("position", new THREE.BufferAttribute(this.pos, 3)); g.setAttribute("color", new THREE.BufferAttribute(this.col, 3)); this.pts = new THREE.Points(g, new THREE.PointsMaterial({ size: 0.28, vertexColors: true })); this.pts.frustumCulled = false; scene.add(this.pts); this.p = []; for (let i = 0; i < this.n; i++) { this.p.push({ x: 0, y: -999, z: 0, vx: 0, vy: 0, vz: 0, life: 0 }); this.pos[i * 3 + 1] = -9999; } this.i = 0; },
  add(p, v, color, life, grav = 9) { const q = this.p[this.i], c = new THREE.Color(color); Object.assign(q, { x: p.x, y: p.y, z: p.z, vx: v.x, vy: v.y, vz: v.z, life, g: grav }); this.col[this.i * 3] = c.r; this.col[this.i * 3 + 1] = c.g; this.col[this.i * 3 + 2] = c.b; this.i = (this.i + 1) % this.n; },
  update(dt) { for (let i = 0; i < this.n; i++) { const q = this.p[i]; if (q.life > 0) { q.life -= dt; q.vy -= q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt; this.pos[i * 3] = q.x; this.pos[i * 3 + 1] = q.life > 0 ? q.y : -9999; this.pos[i * 3 + 2] = q.z; } } this.pts.geometry.attributes.position.needsUpdate = true; this.pts.geometry.attributes.color.needsUpdate = true; },
};

// ---------- riding ----------
function input() {
  if (TEST.bot) return botInput();
  return { steer: (keys.right || TOUCH.r ? 1 : 0) - (keys.left || TOUCH.l ? 1 : 0), gas: keys.up || TOUCH.g, brake: keys.down || TOUCH.b };
}
function botInput() {
  const R = L.def.R; let best = P.x, bestScore = -1e9, brake = false, gas = false;
  const ev = L.events.strand && L.events.strand.state === 0 && L.events.strand.s - P.s < 300 && L.events.strand.s - P.s > -2 ? L.events.strand : L.events.flip && L.events.flip.state === 0 && L.events.flip.s - P.s < 300 && L.events.flip.s - P.s > -2 ? L.events.flip : L.events.pan && L.events.pan.state === 0 && L.events.pan.s - P.s < 300 && L.events.pan.s - P.s > -2 ? L.events.pan : null;
  if (ev && TEST.botHelp !== false) { const ds = ev.s - P.s; return { steer: clamp((ev.x - (ev.off || 1.2) - P.x) * 0.5, -0.6, 0.6), gas: false, brake: P.speed > Math.sqrt(2 * 10 * Math.max(0, ds - 1)) + 0.6 || ds < 0.6 }; }
  const fh = L.events.flip; if (fh && fh.state === 1) return { steer: 0, gas: TEST.botHelp !== false, brake: false };
  if (L.events.axle && L.events.axle.t >= 0 && !L.events.axle.done) return { steer: clamp((R + 1 - P.x), -1, 1), gas: false, brake: true };
  for (const cx of [-R + 0.7, -R / 2, -0.3, 0.3, R * 0.25, R / 2, R * 0.74, R - 0.7]) {
    let sc = -Math.abs(cx - P.x) * 0.3 - (cx < 0 ? 0.6 : 0);
    for (const o of L.obs) {
      if (o.dead || o.fly || (o.tope)) continue; const ds = o.s - P.s; if (ds < -2 || ds > 90) continue;
      const tt = ds / Math.max(1, P.speed - o.v), ox = o.x + o.vx * tt, dx = Math.abs(ox - cx);
      if (o.pickup) { if (dx < 1.2) sc += 3; continue; }
      if (dx < o.w + 1.1) sc -= 1000 / (1 + Math.max(0, ds) * 0.05);
    }
    if (sc > bestScore) { bestScore = sc; best = cx; }
  }
  if (TEST.sloppy && Math.random() < TEST.sloppy) best = P.x;
  for (const o of L.obs) if (o.tope && o.s - P.s < 60 && o.s - P.s > 0) brake = P.speed > 12;
  if (L.cop) gas = true;
  const spF = P.speed / (L.def.cruise * 1.08), lim = clamp(0.8 / (spF * spF), 0.3, 1);
  return { steer: clamp((best - P.x) * 1.0, -lim, lim), gas, brake };
}
// Real-ish bike limits. Grip: hard steering at speed above cruise slides the tires (hold it and you lowside).
// Weave: flicking left-right-left at speed, or snapping back while sliding, throws you over the high side.
function bikePhysics(dt, k, cr) {
  const spF = P.speed / (cr * 1.08), dctl = Math.abs(P.ctl - (P.pctl || 0)); P.pctl = P.ctl;
  const grip = Math.abs(P.ctl) * spF * spF * 0.8 + Math.abs(k) * P.speed * P.speed * 0.016; P.grip = grip;
  if (grip > 1) { P.slip = (P.slip || 0) + (grip - 1) * dt * 1.15; if (Math.abs(P.ctl) > 0.2 && ((P.slipPeak || 0) < 0.05 || !P.slipDir)) P.slipDir = Math.sign(P.ctl); }
  else P.slip = Math.max(0, (P.slip || 0) - dt * 0.9);
  P.weave = (P.weave || 0) * Math.exp(-dt * 1.7) + dctl * spF * spF;
  P.slipPeak = Math.max((P.slipPeak || 0) * Math.exp(-dt * 1.2), P.slip); // a slide you just came out of can still throw you
  P.warnT = Math.max(0, (P.warnT || 0) - dt);
  if (P.inv > 0 || TEST.god) { P.slip = 0; P.slipPeak = 0; return false; }
  if (P.slipPeak > 0.12 && P.ctl * (P.slipDir || 0) < -0.5) { physCrash("highside", -P.slipDir); return true; }
  if (P.weave > 6.2 && spF > 0.8) { physCrash("highside", -Math.sign(P.ctl || 1)); return true; }
  if (P.slip > 0.38) { physCrash("lowside", P.slipDir || 1); return true; }
  if (P.slip > 0.04) {
    if (Math.random() < dt * 30) { const p = world.T.at(P.s + 0.9, P.x, 0.15); FX.add(p, V3(rnd(-1, 1), rnd(0.5, 1.5), rnd(-1, 1)), "#c8c4bc", 0.7); }
    if (P.warnT <= 0) { P.warnT = 1.2; sfx("squeal"); pop("TIRES SLIDING", "#ffb030", 44); }
    shake = Math.max(shake, P.slip * 0.6);
  } else if (P.weave > 4.2 && P.warnT <= 0) { P.warnT = 1.2; sfx("wobble"); pop("WOBBLE!", "#ffb030", 44); shake = Math.max(shake, 0.25); }
  return false;
}
function physCrash(kind, dir) {
  P.crashKind = kind; P.crashDir = dir || 1; P.slip = 0; P.slipPeak = 0; P.weave = 0;
  if (kind === "highside") { P.hv = 6.5; }
  spill(kind); pop(kind === "lowside" ? "LOWSIDE!" : "HIGHSIDE!", "#ff4a3a", 30);
}
function updateRide(dt) {
  const d = L.def, T = world.T, R = d.R, cr = d.cruise, maxV = cr * 1.4 + G.thr * 1.6;
  L.t += dt; P.inv = Math.max(0, P.inv - dt);
  const inp = mode === "ride" && !L.hold ? input() : { steer: 0, gas: false, brake: !!L.hold };
  if (mode === "arrive") { inp.steer = clamp((R + 4 - P.x) * 0.5, -1, 1); }
  // speed
  let target = inp.gas ? maxV : inp.brake ? 0 : cr;
  if (mode === "arrive") target = Math.max(0, (d.len + 42 - P.s) * 0.9);
  if (L.events.axle && L.events.axle.t >= 0 && !L.events.axle.done && !inp.brake) target = Math.min(target, cr * 0.85);
  // easing off near something on the shoulder rolls you to a stop right beside it
  if (L.nearStop != null && !inp.gas && P.speed < 14) target = Math.min(target, P.speed, clamp(L.nearStop * 0.4, 0, cr));
  if (L.hold) { target = 0; P.speed = Math.max(0, P.speed - 30 * dt); }
  const acc = target > P.speed ? (inp.gas ? 9 : 5) : inp.brake || mode === "arrive" ? 16 : 6;
  P.speed += clamp(target - P.speed, -acc * dt, acc * dt);
  if (Math.abs(P.x) > R && P.speed > 14) P.speed -= 6 * dt;
  // steering + curve push
  const steerV = (7.5 + G.swv * 1.1) * clamp(P.speed / 12, 0.25, 1);
  P.ctl = lerp(P.ctl, inp.steer, clamp(dt * 9, 0, 1));
  const k = T.kAt(P.s), push = -k * P.speed * P.speed * 0.32;
  if (mode === "ride" && bikePhysics(dt, k, cr)) return;
  let wob = 0; if (L.events.axle && L.events.axle.t >= 0 && !L.events.axle.done) wob = Math.sin(clock * 11) * 1.6;
  P.x += (P.ctl * steerV + push + wob + (mode === "ride" ? WIND.push : 0)) * dt; P.x = clamp(P.x, -R - 2.2, R + (mode === "arrive" ? 6 : 2.2));
  P.lean = lerp(P.lean, P.ctl * 0.5 * clamp(P.speed / cr, 0.3, 1.3) + k * P.speed * P.speed * 0.012 + wob * 0.05 - (mode === "ride" ? WIND.push : 0) * 0.04 + (P.slip || 0) * Math.sign(P.ctl) * 0.6, clamp(dt * 7, 0, 1));
  P.s += P.speed * dt;
  P.hv -= 22 * dt; P.hop = Math.max(0, P.hop + P.hv * dt); if (P.hop === 0) P.hv = 0;
  if (Math.abs(P.x) > R + 0.3 && P.speed > 5 && Math.random() < dt * 20) dust(P.s + 0.9, P.x, 1, d.P.sh);
}
function updateObs(dt) {
  const d = L.def, R = d.R;
  for (const o of L.obs) {
    if (o.dead) continue;
    if (o.fly) { o.fly.t += dt; if (o.fly.t >= o.fly.dur) { o.s = o.fly.s1; o.x = o.fly.x1; o.fly = null; o.solid = true; o.v = -13; sfx("boom"); shake = Math.max(shake, 0.4); if (o.marker) { scene.remove(o.marker); o.marker = null; } dust(o.s, o.x, 16, "#ff8a20"); } posObj(o); continue; }
    const ps = o.s - P.s;
    if (o.lc) laneChange(o, dt);
    o.s += o.v * dt; o.x += o.vx * dt;
    if ((o.type === "tumble" || o.type === "perro") && Math.abs(o.x) > R + 6) { removeObj(o); continue; }
    if (o.type === "burro" && Math.abs(o.x) > R + 2) o.vx = -o.vx, o.yaw = o.vx > 0 ? -Math.PI / 2 : Math.PI / 2;
    if (o.type === "burro" && !o.brayed && ps < 90) { o.brayed = true; sfx("bray"); }
    if (o.type === "perro" && !o.barked && ps < 70) { o.barked = true; sfx("bark"); }
    const ds = o.s - P.s;
    if (ds < -45 || ds > 800) { removeObj(o); continue; }
    posObj(o);
    if (P.crash > 0 || mode !== "ride") continue;
    // swept overlap along the road
    const near = (Math.abs(ds) < o.l + 0.9 || (Math.sign(ds) !== Math.sign(ps) && Math.abs(ds - ps) < 60));
    if (near && !o.hit) {
      const dx = Math.abs(o.x - P.x);
      if (o.pickup && dx < o.w + 0.4) { collect(o); continue; }
      if (o.tope) { if (P.hop <= 0.01) { if (P.speed > 15) { hit(o, "tope"); pop("TOPE!", "#ffd040", 46); } else { P.hv = 3.5; sfx("bump"); } o.hit = true; } continue; }
      if (o.solid && dx < o.w + 0.33) { hit(o); continue; }
    }
    if (!o.passed && ds < -(o.l + 0.9)) {
      o.passed = true;
      if (o.solid && !o.hit && !o.pickup) {
        const dx = Math.abs(o.x - P.x);
        if (dx < o.w + 1.5) { G.close++; G.chain++; earn(150 * combo()); sfx("close"); pop(`CLOSE ONE +${money(150 * combo())}`, "#7affd0", 30); }
        else if (Math.abs(ds - ps) > 0) { G.dodged++; G.chain++; earn(100 * combo()); sfx("dodge"); }
        G.best = Math.max(G.best, G.chain);
      }
    }
  }
  L.obs = L.obs.filter(o => !o.dead);
}
function collect(o) {
  removeObj(o);
  if (o.type === "cash") { earn(500); sfx("coin"); pop("+$5.00", "#8cff8c"); }
  if (o.type === "loc") { G.loc = Math.min(LOC_MAX, G.loc + 1); sfx("loc"); pop("+1 LOCTITE", "#ff6a5a"); }
  if (o.type === "beer") { P.inv = Math.max(P.inv, 5); sfx("beer"); pop("COLD ONE: 5 SEC INVINCIBLE", "#ffe0a0"); }
  if (o.type === "gascan") { G.freeGas = true; sfx("coin"); pop("FREE GAS AT THE NEXT STOP", "#ff8a6a"); }
}
// ---------- a desert tortoise on his back: stop beside him, get off, flip him by hand ----------
const _fA = new THREE.Vector3(), _fB = new THREE.Vector3(), _fC = new THREE.Vector3(), _fD = new THREE.Vector3();
function flipLegs(t, sp, amp) { for (const lg of t.userData.legs || []) lg.rotation.x = Math.sin(clock * sp + lg.userData.sx * 1.7 + lg.userData.z * 9) * amp; }
function updateFlip(fl, dt) {
  const t = fl.t, sc = fl.sc, G0 = fl.mesh, ds = fl.s - P.s; let b = "";
  if (fl.state === 0 || fl.state === 1 || fl.state === 3) { flipLegs(t, 13, 0.9); if (t.userData.head) t.userData.head.rotation.y = Math.sin(clock * 3.1) * 0.6; }
  if (fl.state === 0) {
    if (ds < 420 && ds > -5) { b = stopBanner(fl, ds, "TORTOISE ON HIS BACK", "SOMETHING ON THE SHOULDER"); nearAssist(fl, ds); }
    if (nextTo(fl, ds)) { fl.gas0 = !!input().gas; fl.state = 1; L.hold = true; P.speed = 0; }
    if (ds < -5) fl.state = 2;
  } else if (fl.state === 1) {
    const inp = input(); b = `FLIP HIM OVER<small>Press ▲ to get off and flip him by hand · ◄ ► to ride on</small>`;
    if (!inp.gas) fl.gas0 = false;
    if (inp.gas && !fl.gas0) startFlip(fl);
    else if (inp.steer) { fl.state = 2; L.hold = false; P.inv = Math.max(P.inv, 1); }
  } else if (fl.state === 3) stepFlip(fl, dt);
  else if (fl.state === 4) { // he walks off into the desert
    fl.wt += dt; if (fl.wt < 9) { if (fl.wt < 1.2) G0.rotateY(fl.side * Math.PI / 2 * dt / 1.2); G0.translateZ(-0.22 * dt); flipLegs(t, 7, 0.45); t.position.y = 0.012 * Math.abs(Math.sin(clock * 7)); if (t.userData.head) t.userData.head.rotation.y = Math.sin(clock * 1.3) * 0.25; }
    else flipLegs(t, 0, 0);
  }
  return b;
}
function startFlip(fl) {
  fl.state = 3; fl.ft = 0; rebuildBike(true); placeOn(bike, P.s, P.x, 0); bike.position.y += P.hop;
  const w = standingRider(PLAYER_LOOK); scene.add(w); L.props.push(w); fl.walker = w;
  // which side of him your bike is on, in his own frame; you walk round his head to the far side and roll him toward the road
  const m = fl.mesh, sc = fl.sc; m.updateMatrixWorld(); world.T.at(P.s, P.x, 0, _fA); m.worldToLocal(_fA); const side = fl.side = _fA.x >= 0 ? 1 : -1;
  fl.from = world.T.at(P.s + 0.2, P.x + 0.65 * (Math.sign(fl.x - P.x) || 1), 0, new THREE.Vector3());
  fl.via = m.localToWorld(new THREE.Vector3(side * 0.1, 0, -(0.5 * sc + 0.75)));
  fl.to = m.localToWorld(new THREE.Vector3(-side * (0.36 * sc + 0.46), 0, -0.05));
  for (const v of [fl.from, fl.via, fl.to]) { const loc = m.worldToLocal(v.clone()); v.y = m.position.y; }
  L.cam = { pos: m.localToWorld(new THREE.Vector3(side * 4.8, 2.5, -7.2)), look: m.localToWorld(new THREE.Vector3(-side * 0.5, 0.5, -1.7)) };
  sfx("bump");
}
function faceTo(obj, at) { _fD.set(2 * obj.position.x - at.x, obj.position.y, 2 * obj.position.z - at.z); obj.lookAt(_fD); }
const _fP = new THREE.Vector3();
function walkPath(w, pts, u, faceEnd) { // u 0..1 along the polyline pts, face the way you walk (or faceEnd at the end)
  const segs = [], tot = pts.slice(1).reduce((a, p, i) => { const d = p.distanceTo(pts[i]); segs.push(d); return a + d; }, 0);
  let d = u * tot, i = 0; while (i < segs.length - 1 && d > segs[i]) { d -= segs[i]; i++; }
  const k = segs[i] ? clamp(d / segs[i], 0, 1) : 1; w.position.lerpVectors(pts[i], pts[i + 1], k);
  const ph = u * tot * 2.6; w.position.y += Math.abs(Math.sin(ph * Math.PI)) * 0.05;
  if (u >= 0.97 && faceEnd) faceTo(w, faceEnd); else { _fP.copy(pts[i + 1]).sub(pts[i]).multiplyScalar(4).add(w.position); _fP.y = w.position.y; faceTo(w, _fP); }
  w.rotateZ(Math.sin(ph * Math.PI) * 0.05); w.userData.arm.rotation.x = Math.sin(ph * Math.PI) * 0.35 - 2.75;
}
function stepFlip(fl, dt) {
  const t = fl.t, sc = fl.sc, w = fl.walker, arm = w.userData.arm, ws = -fl.side; fl.ft += dt; const ft = fl.ft;
  const tort = fl.mesh.localToWorld(_fB.set(0, 0, 0));
  if (ft < 1.7) walkPath(w, [fl.from, fl.via, fl.to], ft / 1.7, tort);
  else if (ft < 3.5) { // crouch, get the hand under the far edge of his shell, roll him over toward the road
    w.position.copy(fl.to); faceTo(w, tort);
    const bend = clamp((ft - 1.7) / 0.35, 0, 1) * (1 - clamp((ft - 3.1) / 0.4, 0, 1));
    w.rotateX(-0.3 * bend); w.position.y -= 0.1 * bend;
    const u = clamp((ft - 2.1) / 0.75, 0, 1), e = u * u * (3 - 2 * u);
    arm.rotation.x = lerp(-2.75, -1.9, bend) + Math.sin(e * Math.PI) * 0.9;
    t.rotation.z = ws * Math.PI * (1 - e); t.position.y = lerp(0.41 * sc, 0, e) + Math.sin(e * Math.PI) * 0.3 * sc; t.position.x = -ws * 0.18 * sc * e;
    if (u > 0 && u < 1 && !fl.grunt) { fl.grunt = true; sfx("wrench"); }
    if (u >= 1 && !fl.landed) {
      fl.landed = true; t.rotation.z = 0; t.position.y = 0; shake = Math.max(shake, 0.25); sfx("bump");
      for (let i = 0; i < 14; i++) FX.add(fl.mesh.localToWorld(_fC.set(rnd(-0.4, 0.4) * sc, 0.05, rnd(-0.4, 0.4) * sc)), V3(rnd(-1.2, 1.2), rnd(0.4, 1.6), rnd(-1.2, 1.2)), "#c8b48a", 0.8);
      G.savedTortoise = true; G.loc = Math.min(LOC_MAX, G.loc + 1); sfx("ok");
      pop("HE LOOKS AT YOU LIKE YOU OWE HIM MONEY", "#c8ffa0", 28); pop("+1 LOCTITE (KARMA)", "#ff6a5a", 38);
    }
    if (fl.landed && !fl.spoke && ft > 3.1) { fl.spoke = true; const m = t; lastTalk = -99; sayLine(out => m.localToWorld(out.set(0, 0.2, -0.45)), 1); }
    if (fl.landed) { flipLegs(t, 5, 0.25); if (t.userData.head) t.userData.head.rotation.y = Math.sin(clock * 6) * 0.35; }
  } else if (ft < 5.2) walkPath(w, [fl.to, fl.via, fl.from], (ft - 3.5) / 1.7, null);
  else { // back on the bike
    drop(w); const i = L.props.indexOf(w); if (i >= 0) L.props.splice(i, 1); fl.walker = null;
    rebuildBike(false); L.hold = false; L.cam = null; fl.state = 4; fl.wt = 0; P.inv = Math.max(P.inv, 0.6);
  }
}
// ---------- the superbloom: a pickup comes up on your left. If you flipped that big tortoise, he rides up on your right on his black Sportster ----------
function muzzle(p, dir) { for (let i = 0; i < 12; i++) FX.add(p.clone(), V3(dir.x * rnd(4, 9) + rnd(-1, 1), rnd(-0.5, 1.5), dir.z * rnd(4, 9) + rnd(-1, 1)), i < 6 ? "#fff0a0" : "#ff8a20", 0.25); for (let i = 0; i < 6; i++) FX.add(p.clone(), V3(rnd(-0.5, 0.5), rnd(0.3, 1), rnd(-0.5, 0.5)), "#c8c8c8", 0.9); }
const _tk = new THREE.Vector3(), _tk2 = new THREE.Vector3();
function updateTruck(tk, dt) {
  const R = L.def.R; let b = "";
  if (tk.state === 0) {
    if (P.s < tk.s || mode !== "ride" || P.crash > 0) return "";
    tk.state = 1; tk.t = 0; tk.ts = P.s - 32; tk.tx = clamp(P.x - 2.5, -R + 1, R - 2.5); tk.yaw = 0; tk.vs = P.speed + 9;
    const c = makeCar("pickup", "#6e5a3c"), gk = new Kit();
    gk.box(0.03, 0.42, 1.1, "#1a2228", M(0.915, 1.62, -0.45)); gk.box(0.03, 0.42, 1.1, "#1a2228", M(-0.915, 1.62, -0.45)); // side windows
    gk.box(0.85, 0.05, 0.05, "#141414", M(1.25, 1.52, -0.55)); gk.box(0.3, 0.09, 0.07, "#4a3020", M(0.95, 1.5, -0.55)); gk.ball(0.08, "#d8a880", M(0.98, 1.47, -0.45)); // a shotgun out the passenger window
    gk.box(0.5, 0.06, 0.12, "#3a5a8a", M(0, 2.0, -0.4)); // hat on the dash, whatever
    c.add(gk.build()); scene.add(c); L.props.push(c); tk.mesh = c; sfx("horn");
    if (G.savedTortoise) { const sp = makeSportster({ rider: true }); scene.add(sp); L.props.push(sp); tk.sp = sp; tk.ss = P.s - 46; tk.sx = clamp(P.x + 1.7, -R, R + 0.6); tk.svs = P.speed + 12; }
  }
  if (tk.state === 1 || tk.state === 2) {
    tk.t += dt; const t = tk.t, saved = !!tk.sp;
    // the truck pulls up alongside on your left and sits there
    if (!tk.shot) { const want = P.s - 0.6; tk.vs = lerp(tk.vs, P.speed + clamp((want - tk.ts) * 0.9, -6, 9), clamp(dt * 2, 0, 1)); tk.tx = lerp(tk.tx, clamp(P.x - 2.5, -R + 1, R - 2.5), clamp(dt * 1.5, 0, 1)); }
    else { tk.vs = Math.max(0, tk.vs - 16 * dt); tk.yaw += tk.spin * dt; tk.spin = Math.max(0, tk.spin - 1.6 * dt); tk.tx -= 2.2 * dt * clamp(tk.vs / 10, 0, 1); for (let i = 0; i < 2; i++) if (Math.random() < dt * 40) { const f = Math.random(); FX.add(tk.mesh.localToWorld(_tk.set(rnd(-0.7, 0.7), rnd(0.9, 1.4), rnd(-2.5, -1.4))), V3(rnd(-0.6, 0.6), rnd(1.5, 3.5), rnd(-0.6, 0.6)), f < 0.35 ? "#ff6a10" : f < 0.55 ? "#ffc030" : "#2e2a28", f < 0.55 ? 0.9 : 2.2, -1.5); } }
    tk.ts += tk.vs * dt; placeOn(tk.mesh, tk.ts, tk.tx, 0, tk.yaw); tk.mesh.position.y = groundAt(tk.ts, tk.tx);
    if (t < 4.2) b = `A PICKUP TRUCK COMES UP ON YOUR LEFT<small>Two guys. One of them has a shotgun out the window.</small>`;
    if (saved) {
      const sp = tk.sp; if (!tk.gone) { const want = tk.shot && t > 6 ? P.s + 400 : P.s + 0.2; tk.svs = lerp(tk.svs, P.speed + clamp((want - tk.ss) * 0.8, -8, tk.shot ? 14 : 12), clamp(dt * 2, 0, 1)); }
      tk.ss += tk.svs * dt; tk.sx = lerp(tk.sx, clamp(P.x + 1.7, -R, R + 0.6), clamp(dt, 0, 1));
      placeOn(sp, tk.ss, tk.sx, 0, 0, Math.sin(clock * 1.3) * 0.03); sp.position.y = groundAt(tk.ss, tk.sx);
      const U = sp.userData; U.wf.rotation.x -= tk.svs * dt / 0.33; U.wr.rotation.x -= tk.svs * dt / 0.31;
      if (t > 1.6 && t < 4.6) b = `THE TORTOISE YOU SAVED RIDES UP BESIDE YOU<small>Same black Sportster. Shades on.</small>`;
      if (t > 4.6 && !tk.shot) {
        tk.shot = true; tk.spin = 5; sfx("bang"); shake = Math.max(shake, 0.5);
        muzzle(sp.localToWorld(_tk.set(-0.35, 1.3, -0.6)), _tk2.copy(tk.mesh.position).sub(sp.position).setY(0).normalize());
        setTimeout(() => { if (tk.mesh.parent) { sfx("boom"); for (let i = 0; i < 26; i++) FX.add(tk.mesh.localToWorld(_tk.set(rnd(-0.9, 0.9), 1, rnd(-2.4, -1))), V3(rnd(-2, 2), rnd(1, 5), rnd(-2, 2)), i % 3 ? "#ff8a20" : "#ffd040", 1.2); } }, 250);
        pop("THE TORTOISE SHOT FIRST.", "#c8ffa0", 30, 2600);
      }
      if (t > 7.5 && t < 10 && !tk.nod) { tk.nod = true; pop("HE NODS ONCE AND RIDES ON AHEAD", "#e8e0c8", 38, 2400); }
      if (t > 14) { tk.gone = true; sp.visible = tk.ss - P.s < 260; }
    } else if (t > 4.9 && !tk.shot) {
      tk.shot = true; tk.spin = 0; tk.vs = P.speed + 4; sfx("bang"); shake = Math.max(shake, 1.4);
      muzzle(tk.mesh.localToWorld(_tk.set(1.7, 1.52, -0.55)), _tk2.set(P.x - tk.tx, 0, 0).normalize());
      for (let i = 0; i < 30; i++) FX.add(world.T.at(P.s, P.x, 1.3), V3(rnd(-2, 2), rnd(0, 3), rnd(-2, 2)), i % 2 ? "#c0101a" : "#7a0a10", 1.0, 9);
      G.lives = 1; G.overLine = "Two guys in a pickup didn't like your hair. Rode through hell, beat the devil, and that's how it ends. (Flip the big tortoise next time.)";
      spill("two guys in a pickup who didn't like your hair");
    }
    if (tk.shot && tk.ts - P.s < -140) { drop(tk.mesh); tk.state = 3; }
  }
  return b;
}
// pulling over: you have to actually stop right next to the thing
function nextTo(ev, ds) { return ds < 6 && ds > -5 && Math.abs(P.x - ev.x) < 3.4 && P.speed < 1.2 && mode === "ride"; }
function nearAssist(ev, ds) { if (ds < 70 && ds > -1 && Math.abs(P.x - ev.x) < 3.4) L.nearStop = L.nearStop == null ? ds : Math.min(L.nearStop, ds); }
function stopBanner(ev, ds, near, far) {
  const m = Math.max(0, Math.round(ds));
  if (ds >= 70) return `${far} · ${m} M<small>Slow down and pull over on the right</small>`;
  if (Math.abs(P.x - ev.x) >= 3.4) return `${near} · ${m} M<small>Move over to the right (►)</small>`;
  if (P.speed >= 14) return `${near} · ${m} M<small>Brake (▼) and roll up next to it</small>`;
  if (ds < -1) return `${near}<small>You rolled past it. Brake (▼) to stop here</small>`;
  return `${near} · ${m} M<small>Ease off and stop right beside it</small>`;
}
function updateEvents(dt) {
  const d = L.def, R = d.R, E = L.events; let b = ""; L.nearStop = null;
  const st = E.strand;
  if (st && st.state === 0) {
    const ds = st.s - P.s;
    if (st.rider) st.rider.userData.arm.rotation.z = Math.sin(clock * 6) * 0.6;
    if (ds < 460 && ds > -5) { b = stopBanner(st, ds, "RIDER ON THE SHOULDER", "RIDER ON THE SHOULDER"); nearAssist(st, ds); }
    if (nextTo(st, ds)) { st.state = 1; openStrand(st); }
    if (ds < -5) st.state = 2;
  }
  const fl = E.flip;
  if (fl) { const fb = updateFlip(fl, dt); if (fb) b = fb; }
  const pn = E.pan;
  if (pn && pn.state === 0) {
    const ds = pn.s - P.s;
    if (pn.man) pn.man.userData.arm.rotation.z = Math.sin(clock * 5) * 0.7;
    if (ds < 460 && ds > -5) { b = stopBanner(pn, ds, "BROKE-DOWN BIKE", "BIKE BROKE DOWN AHEAD"); nearAssist(pn, ds); }
    if (nextTo(pn, ds)) { pn.state = 1; openPan(pn); }
    if (ds < -5) { pn.state = 2; if (!E.axle) E.axle = { at: L.t + rnd(7, 12), t: -1 }; }
  }
  const ax = E.axle;
  if (ax && mode === "ride") {
    if (ax.t < 0 && L.t >= ax.at) { ax.t = 0; sfx("deny"); }
    if (ax.t >= 0 && !ax.done) { ax.t += dt; b = `DID I TIGHTEN MY AXLE NUT? · ${Math.max(0, Math.ceil(12 - ax.t))}<small>Pull over and stop before it lets go</small>`; if (P.speed < 8) { ax.done = true; openAxle(); } else if (ax.t > 12) { ax.done = true; spill("axle"); } }
  }
  if (E.truck) { const tb = updateTruck(E.truck, dt); if (tb) b = tb; }
  talkTorts(dt);
  if (L.devil) updateDevil(dt);
  if (L.cop) updateCop(dt);
  banner(b);
}
const _tv = new THREE.Vector3(), _tw = new THREE.Vector3();
function animTort(t, dt) {
  const ds = t.s - P.s, m = t.mesh;
  if (t.gone || ds < -40 || ds > 230) { m.visible = false; return; } m.visible = true;
  const U = m.userData, R = L.def.R, c = clock + t.ph, near = ds < 60 && ds > -6;
  const anger = clamp((60 - ds) / 35, 0, 1) * (ds > -6 ? 1 : 0);
  // crawl toward the road edge, never onto it
  const edge = t.side * (R + 0.4 + 0.65 * t.sc), crawl = ds < 160 && Math.abs(t.x - edge) > 0.05 && anger < 0.5;
  if (crawl) t.x += Math.sign(edge - t.x) * Math.min(Math.abs(edge - t.x), dt * 0.9);
  // swing round to face you as you come, and watch you go
  const want = ds > 0 ? t.side * 0.55 * anger : t.side * -0.5;
  t.turn = lerp(t.turn, want, clamp(dt * 3, 0, 1));
  placeOn(m, t.s, t.x, 0, t.yaw + t.turn); m.position.y = groundAt(t.s, t.x);
  // legs: walk cycle when crawling, pawing and stomping when mad, still otherwise
  const lg = U.legs, b = U.body;
  if (crawl) { for (let i = 0; i < 4; i++) lg[i].rotation.x = Math.sin(c * 9 + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.55; b.rotation.z = Math.sin(c * 9) * 0.05; }
  else { for (let i = 0; i < 4; i++) lg[i].rotation.x = lerp(lg[i].rotation.x, 0, clamp(dt * 6, 0, 1)); b.rotation.z = 0; }
  const a = anger > 0.05 ? Math.pow(0.5 + 0.5 * Math.sin(c * 6.5), 2) : 0;
  b.rotation.x = 0.5 * a * anger; b.position.y = 0.18 * a * anger;
  if (anger > 0.05) { lg[0].rotation.x = lg[1].rotation.x = -1.1 * a * anger + Math.sin(c * 22) * 0.3 * a; }
  if (t.lastA > 0.25 && a < 0.06 && anger > 0.3 && mode === "ride") { // front feet slam down
    for (let i = 0; i < 6; i++) { lg[i % 2].getWorldPosition(_tv); FX.add(_tv, V3(rnd(-2, 2), rnd(1, 3), rnd(-2, 2)), pick(["#4a2018", "#7a3a20", "#ff6a20"]), rnd(0.4, 0.8)); }
    if (ds < 30 && ds > -4) { shake = Math.max(shake, 0.06); sfx("bump", -0.6); }
  }
  t.lastA = a;
  // breathing and head
  b.scale.set(1, 1 + Math.sin(c * 2.2) * 0.04, 1);
  const h = U.head, look = Math.atan2(-(P.x - t.x) * -t.side, Math.max(1, ds)) * 0.6;
  h.rotation.y = lerp(h.rotation.y, clamp(look - t.turn * 0.6, -0.9, 0.9), clamp(dt * 8, 0, 1));
  const lunge = ds < 16 && ds > -4 ? 1 : 0;
  h.position.z = lerp(h.position.z, -0.6 - 0.32 * lunge - 0.08 * anger, clamp(dt * 10, 0, 1));
  h.rotation.x = anger > 0.05 ? -0.25 * anger + Math.sin(c * 30) * 0.04 * anger : Math.sin(c * 1.7) * 0.15;
  U.jaw.rotation.x = anger > 0.05 ? (lunge ? 0.75 + Math.sin(c * 18) * 0.15 : 0.1 + 0.55 * Math.max(0, Math.sin(c * 11))) : 0.05 + Math.max(0, Math.sin(c * 0.9)) * 0.15;
  // a hiss and a short spit of sparks when you ride past
  if (lunge && mode === "ride") {
    if (!t.hissed && ds > 0) { t.hissed = true; sfx("hiss", rnd(-1, 1)); }
    if (Math.random() < dt * 40) { U.jaw.getWorldPosition(_tv); world.T.at(P.s, P.x, 1, _tw); _tw.sub(_tv).normalize().multiplyScalar(rnd(4, 6)); FX.add(_tv, _tw, pick(["#ff4a10", "#ffb040", "#ff7a20"]), rnd(0.2, 0.35), 1); }
  }
}
let lastTalk = -99, talkBag = [], lastSaid = "";
function sayLine(pos, rate) {
  if (!talkBag.length) talkBag = VOX_LINES.map(l => l).sort(() => Math.random() - 0.5);
  const line = TEST.talkLine ? VOX_LINES.find(l => l.id === TEST.talkLine) : talkBag.pop();
  voxSay(line.id, pos, rate); lastTalk = clock; lastSaid = line.say; pop("\u201c" + line.say + "\u201d", "#d8f0a0", 46, line.dur * 1000 + 900); return line;
}
function talkTorts(dt) {
  if (!L.dtorts) return;
  for (const t of L.dtorts) {
    const ds = t.s - P.s, h = t.mesh.userData.head; if (ds > 200 || ds < -40) continue;
    if (!t.said && ds < 34 && ds > 14 && mode === "ride" && !(L.events.truck && L.events.truck.state >= 1 && L.events.truck.t < 16)) {
      t.said = true;
      if (clock - lastTalk > 8 && (TEST.talk || !G.heardTort || Math.random() < 0.45)) { G.heardTort = true; sayLine(out => t.mesh.localToWorld(out.set(0, 0.25, -0.45)), rnd(0.95, 1.07)); t.talk = clock + (VOX_LINES.find(l => l.say === lastSaid) || { dur: 2 }).dur; }
    }
    const talking = t.talk && clock < t.talk; // head yaps while it talks, watches you otherwise
    h.rotation.x = talking ? -0.2 + Math.sin(clock * 22 + t.ph) * 0.2 : Math.sin(clock * 1.3 + t.ph) * 0.08;
    h.position.z = lerp(h.position.z, talking ? -0.47 : ds < 90 ? -0.43 : -0.38, clamp(dt * 8, 0, 1)); h.position.y = lerp(h.position.y, ds < 90 ? 0.19 : 0.1, clamp(dt * 4, 0, 1));
  }
  voxUpdate(dt, camera.position, camera);
}
function updateDevil(dt) {
  const dv = L.devil, ds = 340, B = L.boss;
  placeOn(dv.mesh, P.s + ds, 0, 0, Math.PI); dv.mesh.position.y = world.T.yAt(P.s + ds) - 6 - dv.sink;
  if (B) updateHell(dt);
  if (L.done || (B && (B.won || B.jesus))) { dv.sink += dt * (B && B.jesus ? 9 : 18); return; }
  if (mode !== "ride") return;
  dv.throwT -= dt;
  if (dv.throwT <= 0 && P.s < L.def.len - 160) {
    dv.throwT = rnd(1.5, 2.5) * (1 - Math.min(0.45, (B ? B.t : L.t) / 55));
    const R = L.def.R, x1 = Math.random() < 0.5 ? clamp(P.x + rnd(-0.5, 0.5), -R + 0.6, R - 0.6) : pick([-R / 2, R / 2]) + rnd(-0.7, 0.7);
    const dur = 2.1, s1 = P.s + P.speed * dur + rnd(70, 110);
    spawn("fire", P.s + ds, -0.8 * 24 * 0.5, { fly: { t: 0, dur, s0: P.s + ds - 10, s1, x0: -9, x1, h0: 34 } }); sfx("fire");
    if (Math.random() < 0.25) pop("HA HA HA", "#ff5040", 18);
  }
}
// mix two palettes for the sky turning
function mixPal(A, Bp, t) {
  const o = Object.assign({}, t < 0.5 ? A : Bp);
  for (const k of Object.keys(Bp)) { const a = A[k], b = Bp[k]; if (typeof a === "string" && a[0] === "#" && typeof b === "string") o[k] = "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString(); else if (typeof a === "number" && typeof b === "number") o[k] = a + (b - a) * t; }
  o.moon = null; o.night = 0; return o;
}
function updateHell(dt) {
  const B = L.boss, d = L.def, T = world.T;
  if (mode === "ride" && !B.won) B.t += dt;
  // the sky goes from dusk to hell, and back to gold if he comes
  const want = B.jesus ? Math.max(0, 1 - B.wonT / 3) : clamp((B.t - 1) / 5, 0, 1);
  if (Math.abs(want - B.sky) > 0.004) { B.sky = want; setSky(B.jesus ? mixPal(PAL.coast, PAL.hell, want) : mixPal(PAL.dusk, PAL.hell, want)); }
  if (B.sky > 0.6 && !B.jesus) { B.flash -= dt; if (B.flash <= 0) { B.flash = rnd(2.5, 6); hemi.intensity = 2.2; shake = Math.max(shake, 0.12); sfx("thunder"); } else hemi.intensity = lerp(hemi.intensity, PAL.hell.hi, clamp(dt * 4, 0, 1)); }
  // embers rising off the road
  if (B.sky > 0.3) for (let i = 0; i < 2; i++) if (Math.random() < dt * 30) { const p = T.at(P.s + rnd(2, 70), rnd(-14, 14), rnd(0, 1)); FX.add(p, V3(rnd(-0.6, 0.6), rnd(1.5, 4), rnd(-0.6, 0.6)), pick(["#ff8a20", "#ffb040", "#ff4a10"]), rnd(1.5, 3), -0.6); }
  // demon tortoises crawl to the road, rear up, stomp, snap and hiss
  for (const t of L.torts) animTort(t, dt);
  // the clock
  if (!B.won && !B.jesus && mode === "ride") {
    const left = Math.max(0, Math.ceil(B.goal - B.t));
    banner(`SURVIVE THE DEVIL · ${left}<small>${G.savedPan ? "Hang on. Someone owes you one." : "Dodge the fireballs for 30 seconds"}</small>`);
  }
  if (B.t >= B.goal && !B.won && !B.jesus) {
    for (const o of L.obs) if (o.type === "fire") removeObj(o); L.obs = L.obs.filter(o => !o.dead);
    if (G.savedPan) { // he swoops in
      const j = makeJesus(true); j.scale.setScalar(3.6); scene.add(j); B.jesus = j; B.jt = 0; B.wonT = 0;
      pop("HE CAME BACK FOR YOU", "#ffffff", 22); sfx("choir");
    } else winHell("YOU OUTLASTED THE DEVIL");
  }
  if (B.jesus) {
    B.jt += dt; const j = B.jesus, jt = B.jt;
    let s, h, x;
    if (jt < 2.4) { const u = jt / 2.4, e = u * u * (3 - 2 * u); s = P.s - 25 + e * 45; h = 28 - e * 23.5; x = -6 + e * 6; } // swoops down over you
    else if (jt < 6.5) { s = P.s + 15; h = 4.2 + Math.sin(jt * 2) * 0.6; x = Math.sin(jt * 0.9) * 1.5; } // rides point ahead of you
    else { const u = jt - 6.5; s = P.s + 15 + u * 25; h = 4.2 + u * u * 6; x = 0; } // and goes home
    placeOn(j, s, x, h, Math.PI); j.rotation.z = Math.sin(jt * 3) * 0.08;
    if (Math.random() < dt * 40) FX.add(j.position.clone().add(V3(rnd(-1.5, 1.5), rnd(0, 5), rnd(-1.5, 1.5))), V3(rnd(-1, 1), rnd(-1, 1), rnd(-1, 1)), pick(["#ffffff", "#ffe070", "#fff4c0"]), rnd(0.8, 1.6), 0);
    if (jt > 2.4 && !B.won) { winHell("THE DEVIL HAS BEEN DEFEATED"); G.angel = true; shake = 0.6; sfx("boom"); hemi.intensity = 2.5; }
    if (B.won) B.wonT += dt;
    if (jt > 10) { drop(j); B.jesus = null; }
  }
}
function winHell(msg) {
  const B = L.boss, d = L.def; B.won = true; dv_bonus();
  pop(msg, "#ffd040", 30); sfx("ok");
  d.len = Math.min(d.len, P.s + Math.max(120, P.speed * 7));
  if (station) { placeOn(station, d.len + 45, d.R + 11, 0); station.position.y = groundAt(d.len + 45, d.R + 4); }
  for (const t of L.torts) if (t.s > d.len - 10 && t.s < d.len + 80 && Math.abs(t.x) < d.R + 12) { t.mesh.visible = false; t.gone = true; }
}
function dv_bonus() { earn(2500); pop("+$25.00 STILL ALIVE", "#8cff8c", 40); }
function updateCop(dt) {
  const c = L.cop, d = L.def, v = d.cruise * 1.07;
  if (!L.done) c.s += v * dt; c.flash += dt;
  if (P.s - c.s > 150) c.s = P.s - 150;
  const gap = P.s - c.s; c.x = lerp(c.x, P.x, dt * 0.8);
  placeOn(c.mesh, c.s, c.x, 0); c.mesh.children[1].visible = Math.floor(c.flash * 8) % 2 === 0;
  sirenVol(clamp(0.09 - gap / 2400, 0.015, 0.09));
  $("hChase").style.width = clamp(100 - gap / 1.5, 0, 100) + "%";
  if (gap < 7 && mode === "ride" && P.inv <= 0 && !TEST.god && !L.hold) { c.s = P.s - 95; sfx("deny"); spill("busted"); pop("BUSTED", "#6a8aff", 46); }
  if (L.done) { siren(false); }
}
function atmosphere() {
  if (!world) return; const cp = camera.position, T = world.T;
  if (world.clouds) world.clouds.position.set(cp.x, 0, cp.z);
  for (const b of world.birds || []) { const c = (Math.floor(P.s / 600) + 1) * 600 + 60, a = clock * b.sp + b.ph, base = T.at(c, 18, 0); b.m.position.set(base.x + Math.cos(a) * b.r, T.yAt(c) + b.h + Math.sin(a * 2) * 1.5, base.z + Math.sin(a) * b.r); b.m.rotation.set(0, -a, 0.35); }
  for (const d of world.devils || []) {
    if (d.s < P.s - 40) { d.s = P.s + rnd(250, 520); d.x = (Math.random() < 0.5 ? -1 : 1) * rnd(26, 60); d.vx = rnd(-2, 2); }
    d.x += d.vx * 0.016; const p = T.at(d.s, d.x, 0); p.y = groundAt(d.s, d.x) + 11; d.m.position.copy(p); d.m.rotation.y = clock * 4 + d.ph; d.m.rotation.z = Math.PI + Math.sin(clock * 1.3 + d.ph) * 0.08;
  }
}
// now and then, a sound from out there
function ambient(dt) {
  if (!L || mode !== "ride") return; L.ambT = (L.ambT == null ? rnd(8, 18) : L.ambT) - dt; if (L.ambT > 0) return; L.ambT = rnd(15, 35);
  const pal = L.def.pal; if (pal === "hell") return;
  sfx(pal === "night" || pal === "badmoon" ? pick(["coyote", "crickets", "crickets"]) : pal === "baja" || pal === "coast" ? pick(["gull", "hawk"]) : pick(["hawk", "hawk", "crickets"]));
}
function speedStreaks(dt) {
  if (!L || mode !== "ride") return; const over = P.speed / L.def.cruise - 1.12; if (over <= 0) return;
  if (Math.random() < dt * 60 * Math.min(1, over * 3)) { const p = world.T.at(P.s + rnd(6, 26), P.x + (Math.random() < 0.5 ? -1 : 1) * rnd(1.8, 4.5), rnd(0.4, 2.4)); FX.add(p, V3(0, 0, 0), "#f4f0e8", 0.25, 0); }
}
function arriveCheck() {
  const d = L.def;
  if (!L.done && P.s >= d.len && mode === "ride") { L.done = true; setMode("arrive"); banner(d.kind === "final" ? "THE ROAD RUNS OUT AT THE SEA" : "GAS STOP"); earn(200); pop("+$2.00 MADE IT", "#8cff8c"); for (const o of L.obs) if (!o.pickup) removeObj(o); L.obs = L.obs.filter(o => !o.dead); if (L.cop) siren(false); }
  if (mode === "arrive") { L.arriveT += 1 / 60; if (P.speed < 0.6 && P.s > d.len + 20) { P.speed = 0; if (d.kind === "final") openEnding(); else openShop(false); } }
}
function updatePack(dt) {
  const R = L.def.R;
  for (const p of L.pack) {
    const tx = mode === "arrive" ? clamp(P.x + p.ox * 0.8 - 0.5, -R, R + 5) : clamp(P.x + p.ox, -R + 0.6, R - 0.6);
    const ts = P.s - p.oz + Math.sin(clock * 0.5 + p.ph) * 0.8;
    const nx = lerp(p.x, tx, clamp(dt * 1.6, 0, 1)); p.lean = lerp(p.lean, (nx - p.x) / Math.max(dt, 0.001) * 0.08, clamp(dt * 5, 0, 1)); p.x = nx;
    p.s = mode === "crash" ? p.s + P.speed * dt : lerp(p.s + P.speed * dt, ts, clamp(dt * 2.5, 0, 1));
    p.mesh.visible = !((mode === "ride" || mode === "crash") && p.oz > 5);
    placeOn(p.mesh, p.s, p.x, 0, 0, -clamp(p.lean, -0.4, 0.4)); const ud = p.mesh.userData; ud.wf.rotation.x -= P.speed * dt / 0.36; ud.wr.rotation.x -= P.speed * dt / 0.36;
  }
}
// ---------- camera & bike drawing ----------
const _crashBox = new THREE.Box3(), _crashV = new THREE.Vector3();
function drawBike(dt) {
  if (!bike || !world) return;
  let roll = -P.lean, yawAdd = 0;
  if (P.crash > 0) {
    const t = 2.6 - P.crash, kd = P.crashKind;
    if (kd === "lowside") { roll = -P.crashDir * Math.min(1.5, Math.abs(P.lean) + t * 5); yawAdd = P.crashDir * Math.min(0.9, t * 0.8); }
    else if (kd === "highside") { roll = -P.crashDir * (t < 1.0 ? t * 6.5 : 6.5 + Math.min(1.5, (t - 1) * 2)); yawAdd = -P.crashDir * t * 1.6; }
    else { roll = -Math.min(1.45, t * 3) * (P.x > 0 ? -1 : 1); yawAdd = t * 2.2; }
  }
  placeOn(bike, P.s, P.x, 0, yawAdd, roll); bike.position.y += P.hop;
  if (P.crash > 0) { // keep a rolling, flipping bike on top of the road instead of sinking through it
    bike.updateMatrixWorld(true); _crashBox.makeEmpty().expandByObject(bike); const gy = world.T.at(P.s, P.x, 0, _crashV).y;
    if (_crashBox.min.y < gy - 0.06) bike.position.y += gy - 0.06 - _crashBox.min.y;
  }
  bike.visible = !(P.inv > 0 && P.inv < 1.9 && Math.floor(clock * 14) % 2 === 0) || P.inv > 4;
  const ud = bike.userData; ud.wf.rotation.x -= P.speed * dt / 0.36; ud.wr.rotation.x -= P.speed * dt / 0.36;
  placeOn(bikeShadow, P.s, P.x, 0.05); bikeShadow.rotateX(-Math.PI / 2);
  // headlight
  const n = L ? L.def.P.night : 0; headlight.intensity = n >= 1 ? 3.4 : n > 0 ? 1.2 : 0;
  world.T.at(P.s - 0.2, P.x, 1.0, headlight.position); world.T.at(P.s + 45, P.x + P.lean * 8, 0, headlight.target.position);
}
function updateCamera(dt) {
  if (!world) return;
  const T = world.T; let fov = 60;
  if (mode === "ride" || mode === "arrive" || mode === "crash") {
    const behind = 8.2 + P.speed * 0.02, cs = P.s - behind;
    T.at(cs, P.x * 0.82, 3.0 + Math.max(0, T.yAt(P.s) - T.yAt(cs)) * 0.4, tv); T.at(P.s + 14, P.x * 0.9, 1.1, tv2);
    if (P.crash > 0) { // crash cam: drop low and off to the side, and follow the bike as it slides and tumbles
      const ct = 2.6 - P.crash, side = (P.crashDir || 1) * (P.crashKind === "highside" ? -1 : 1);
      T.at(P.s - lerp(6.5, 9, clamp(ct / 2, 0, 1)), P.x + side * lerp(1.5, 4.2, clamp(ct, 0, 1)), lerp(2.6, 1.7, clamp(ct, 0, 1)) + P.hop * 0.4, tv); T.at(P.s + 1.5, P.x, 0.5 + P.hop * 0.6, tv2);
    }
    if (L.cam) { tv.copy(L.cam.pos); tv2.copy(L.cam.look); }
    camPos.lerp(tv, clamp(dt * (L.cam ? 2.5 : P.crash > 0 ? 14 : 8), 0, 1)); camLook.lerp(tv2, clamp(dt * (L.cam ? 3 : 10), 0, 1));
    fov = 58 + clamp((P.speed / L.def.cruise - 1) * 22, -4, 12);
  } else if (mode === "shop" || mode === "ending" || mode === "event") {
    const a = clock * 0.18, c = world.T.at(P.s, P.x, 1.0); tv.set(c.x + Math.cos(a) * 7.5, c.y + 2.4, c.z + Math.sin(a) * 7.5); camPos.lerp(tv, clamp(dt * 2, 0, 1)); camLook.lerp(c, clamp(dt * 3, 0, 1));
  } else { // title
    const a = clock * 0.12, c = world.T.at(40, world.def.R + 1.5, 0.9); tv.set(c.x + Math.cos(a) * 6.5, c.y + 1.6, c.z + Math.sin(a) * 6.5); camPos.copy(tv); camLook.copy(c);
  }
  camera.position.copy(camPos); if (shake > 0) { camera.position.x += rnd(-1, 1) * shake * 0.25; camera.position.y += rnd(-1, 1) * shake * 0.2; }
  camera.lookAt(camLook); if (mode === "ride" || mode === "arrive") camera.rotateZ(-P.lean * 0.25);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = lerp(camera.fov, fov, clamp(dt * 3, 0, 1)); camera.updateProjectionMatrix(); }
  atmosphere();
  const cp = camera.position; skyMesh.position.copy(cp); stars.position.copy(cp); mtnRing.position.set(cp.x, world.miny, cp.z); mtnNear.position.set(cp.x, world.miny, cp.z); groundPlane.position.x = cp.x; groundPlane.position.z = cp.z; ocean.position.x = cp.x; ocean.position.z = cp.z;
  sunSpr.position.copy(cp).addScaledVector(world.sunDir, 1200); moonSpr.position.copy(cp).addScaledVector(world.sunDir, 1200);
  sun.position.copy(cp).addScaledVector(world.sunDir, 100); sun.target.position.copy(cp);
}

// ---------- menus ----------
let MENU = null;
function showMenu(o) {
  MENU = { opts: o.opts, sel: Math.max(0, o.opts.findIndex(x => !x.off)), panel: o.panel || "menu", back: o.back };
  if (MENU.panel === "menu") { $("mH").textContent = o.title || ""; $("mB").innerHTML = o.body || ""; $("mK").textContent = o.hint || ""; }
  $(MENU.panel).style.display = "flex"; drawOpts(); showTouch();
}
function hideMenus() { $("menu").style.display = "none"; $("title").style.display = "none"; MENU = null; showTouch(); }
function drawOpts() {
  const box = MENU.panel === "title" ? $("tOpts") : $("mOpts"); box.innerHTML = "";
  MENU.opts.forEach((o, i) => {
    const b = document.createElement("button"); b.className = "opt" + (i === MENU.sel ? " sel" : "") + (o.off ? " off" : "");
    const l = document.createElement("span"); l.textContent = o.label; b.appendChild(l);
    if (o.right) { const r = document.createElement("em"); r.textContent = o.right; b.appendChild(r); }
    b.onpointerenter = () => { if (MENU && MENU.sel !== i) { MENU.sel = i; drawOpts(); } };
    b.onclick = e => { e.stopPropagation(); audioInit(); if (!MENU) return; MENU.sel = i; choose(); };
    box.appendChild(b);
  });
}
function menuKey(k) {
  if (!MENU) return false; const n = MENU.opts.length;
  if (k === "up" || k === "down") { let i = MENU.sel; for (let t = 0; t < n; t++) { i = (i + (k === "up" ? -1 : 1) + n) % n; if (!MENU.opts[i].off) break; } MENU.sel = i; sfx("sel"); drawOpts(); return true; }
  if (k === "ok") { choose(); return true; }
  if (k === "back" && MENU.back) { MENU.back(); return true; }
  return false;
}
function choose() { const o = MENU.opts[MENU.sel]; if (!o) return; if (o.off) { sfx("deny"); return; } o.fn(); }

// ---------- title ----------
function openTitle() {
  clearLevel(); L = null; siren(false);
  if (!world || world.def.n !== 1 || world.title !== true) { buildWorld(Object.assign(levelDef(1), { pal: "dawn" })); world.title = true; }
  if (station) { scene.remove(station); station = null; }
  if (!bike) { G.paint = G.paint || 0; rebuildBike(); }
  placeOn(bike, 40, world.def.R + 1.5, 0, 0.5, -0.14); placeOn(bikeShadow, 40, world.def.R + 1.5, 0.05); bikeShadow.rotateX(-Math.PI / 2); headlight.intensity = 0;
  P.speed = 0; setMode("title"); playSong("title");
  const sv = store("oc64_save_v1"), opts = [];
  if (sv && sv.G) opts.push({ label: `Continue · level ${sv.G.atShop ? sv.G.lvl + " gas stop" : sv.G.lvl}`, fn: () => continueRun(sv) });
  opts.push({ label: "New ride", fn: () => { hideMenus(); store("oc64_save_v1", null); newRun(); } });
  opts.push({ label: "Best runs", fn: openBoard });
  opts.push({ label: `Music ${SET.music ? "on" : "off"}`, fn: () => { SET.music = !SET.music; setVol(); openTitle(); } });
  $("tHint").innerHTML = esc(isTouch() ? "Tap a button to ride. On the road: ◀ ▶ steer, GAS and BRAKE." : "◀ ▶ steer · ▲ gas · ▼ brake · P pause · Enter to choose") + '<br><span style="opacity:.55;font-size:.8em">Tortoise voice: Piper TTS, Ryan voice (CC BY-NC-SA 4.0)</span>';
  showMenu({ panel: "title", opts });
}
function continueRun(sv) {
  hideMenus(); for (const k of Object.keys(G)) delete G[k]; Object.assign(G, sv.G); rebuildBike();
  if (G.atShop) { startLevel(G.lvl); clearLevel(); L.obs = []; L.props = []; L.pack = []; L.events = {}; L.devil = null; L.cop = null; L.cardT = 0; $("card").style.display = "none"; spawnPack(); P.s = L.def.len + 42; P.x = L.def.R + 4; P.speed = 0; L.done = true; openShop(true); } else startLevel(G.lvl);
}
function openBoard() {
  const b = store("oc64_board_v1") || [];
  const rows = b.length ? `<table class="st">${b.map((r, i) => `<tr><td>${i + 1}. ${esc(rankOf(r.lvl))}</td><td>level ${r.lvl}</td><td>${money(r.earned)}</td><td>${esc(r.date || "")}</td></tr>`).join("")}</table>` : "<p>No runs yet. Go ride.</p>";
  hideMenus(); showMenu({ title: "Best runs", body: rows, opts: [{ label: "Back", fn: () => { hideMenus(); openTitle(); } }], back: () => { hideMenus(); openTitle(); } });
}
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function recordRun(won) {
  const b = store("oc64_board_v1") || [], d = new Date();
  b.push({ lvl: won ? FINAL : G.reached, earned: G.earned, date: `${d.getMonth() + 1}/${d.getDate()}/${String(d.getFullYear()).slice(2)}`, won: !!won });
  b.sort((a, c) => c.lvl - a.lvl || c.earned - a.earned); store("oc64_board_v1", b.slice(0, 10));
}
function saveGame() { store("oc64_save_v1", { G: JSON.parse(JSON.stringify(G)), v: 1 }); }

// ---------- pull-over events ----------
function stopForEvent() { P.speed = 0; setMode("event"); duck(true); }
function resumeRide() { hideMenus(); duck(false); setMode("ride"); P.inv = Math.max(P.inv, 1); }
function openStrand(ev) {
  const st = ev.st; stopForEvent();
  const cost = st.cost, can = G.money >= cost;
  showMenu({ title: `${st.name}: “${st.ask}”`, body: `<p>${esc(st.fix)}</p><p class="k">If you help, ${esc(st.name)} rides with your pack the rest of the way. Wallet ${money(G.money)}.</p>`,
    opts: [{ label: cost ? `Help out` : "Help out", right: cost ? money(cost) : "free", off: !can, fn: () => { spend(cost); G.pack.push(st.id); sfx("wrench"); setTimeout(() => sfx("ok"), 350); scene.remove(ev.rider); if (ev.bike) scene.remove(ev.bike); spawnPack(); const p = L.pack[L.pack.length - 1]; p.s = P.s + 3; p.x = P.x + 1.2; resumeRide(); pop(`${st.name.toUpperCase()} JOINED THE PACK`, "#ffd040", 30); } },
      { label: "Ride on", fn: () => { resumeRide(); } }] });
}
function openPan(ev) {
  stopForEvent();
  showMenu({ title: "A big bearded guy and a Pan America", body: "<p>Long hair, sandals, an orange Pan America that won't start. He doesn't seem worried about it. He looks at your rear wheel instead. “That axle nut's been talking to me from a mile away.”</p><p class=\"k\">Give him a hand with his bike?</p>",
    opts: [{ label: "Help him", fn: () => { G.savedPan = true; sfx("wrench"); setTimeout(() => sfx("ok"), 350); resumeRide(); pop("HE SNUGS YOUR AXLE NUT. “I'LL SEE YOU AGAIN.”", "#fff4c0", 28); } },
      { label: "Ride on", fn: () => { resumeRide(); if (!L.events.axle) L.events.axle = { at: L.t + rnd(7, 12), t: -1 }; } }] });
}
function openAxle() { stopForEvent(); showMenu({ title: "Axle nut", body: "<p>It was finger tight. You snug it down with the big wrench and pin it. Close one.</p>", opts: [{ label: "Ride on", fn: () => { sfx("wrench"); resumeRide(); } }] }); }

// ---------- gas stop ----------
function openShop(already) {
  setMode("shop"); playSong("shop"); headlight.intensity = 0;
  const next = G.lvl + 1;
  if (!already) {
    G.atShop = true; const cost = Math.round(gasPrice(G.lvl) * TANK * 100);
    if (G.freeGas) { G.freeGas = false; L.gasNote = `Fill-up: ${TANK} gal. The gas can covers it.`; }
    else if (G.money >= cost) { spend(cost, true); L.gasNote = `Fill-up: ${TANK} gal at $${gasPrice(G.lvl).toFixed(2)} = ${money(cost)}.`; }
    else if (!G.owed) { G.owed = true; L.gasNote = `Fill-up: ${money(cost)}. You had ${money(G.money)}. The attendant lets it slide. Once.`; spend(Math.max(0, G.money), true); }
    else { G.how = "an empty tank"; return gameOver("You ran dry. The attendant remembers you."); }
    saveGame(); sfx("save");
  }
  shopMenu();
}
function shopMenu(sel) {
  const next = G.lvl + 1, nd = levelDef(next);
  const war = next === WAR_LEVEL ? `<div class="paper"><b>WAR IN IRAN: GAS PRICES DOUBLE OVERNIGHT</b>From here on the pump says $${gasPrice(next).toFixed(2)} a gallon.</div>` : "";
  const body = `${war}<p>${esc(L.gasNote || "")}</p><p>Wallet <b style="color:#8cff8c">${money(G.money)}</b> · Loctite ${G.loc} · spills left ${G.lives}${G.pack.length ? " · pack " + (G.pack.length + 1) : ""}</p><p class="k">Next: level ${next}, ${esc(nd.name)}. Game saved.</p>`;
  const opts = [];
  opts.push({ label: `Ride on to level ${next}`, fn: () => { hideMenus(); G.atShop = false; G.lvl = next; saveGame(); clearLevel(); startLevel(next); } });
  opts.push({ label: `Loctite (${G.loc}/${LOC_MAX})`, right: money(LOC_COST), off: G.loc >= LOC_MAX || G.money < LOC_COST, fn: () => { spend(LOC_COST); G.loc++; sfx("loc"); saveGame(); shopMenu(1); } });
  for (const [id, name, kind, price, min] of PARTS) {
    if (G.parts[id] || (min && next < min)) continue;
    opts.push({ label: `${name} · ${kind === "throttle" ? "more top speed" : "quicker steering"}`, right: money(price), off: G.money < price, fn: () => { spend(price); G.parts[id] = 1; if (kind === "throttle") G.thr++; else G.swv++; sfx("ok"); rebuildBike(); parkBike(); saveGame(); shopMenu(); } });
  }
  if (!G.plow) opts.push({ label: "Cattle plow · smashes tumbleweeds and fire", right: money(PLOW_COST), off: G.money < PLOW_COST, fn: () => { spend(PLOW_COST); G.plow = true; sfx("ok"); rebuildBike(); parkBike(); saveGame(); shopMenu(); } });
  opts.push({ label: `Repaint · ${PAINTS[G.paint || 0].n.toLowerCase()}`, right: "free", fn: () => { G.paint = ((G.paint || 0) + 1) % PAINTS.length; sfx("sel"); rebuildBike(); parkBike(); saveGame(); const s = MENU.sel; shopMenu(s); } });
  opts.push({ label: "Quit to title", fn: () => { hideMenus(); openTitle(); } });
  showMenu({ title: `Gas stop · level ${G.lvl} done`, body, opts, hint: isTouch() ? "" : "▲ ▼ to pick · Enter to buy" });
  if (sel != null && MENU) { MENU.sel = clamp(sel, 0, MENU.opts.length - 1); drawOpts(); }
}
function parkBike() { if (bike && world) { placeOn(bike, P.s, P.x, 0, 0, -0.12); } }

// ---------- endings ----------
function gameOver(line) {
  setMode("over"); playSong("over"); siren(false); recordRun(false);
  const sv = store("oc64_save_v1");
  const body = `<p>${esc(line || `You went down on level ${G.lvl}. It was ${G.how}.`)}</p><table class="st"><tr><td>Rank</td><td>${esc(rankOf(G.reached))}</td></tr><tr><td>Reached</td><td>level ${G.reached} of ${FINAL}</td></tr><tr><td>Earned</td><td>${money(G.earned)}</td></tr><tr><td>Dodged · close ones</td><td>${G.dodged} · ${G.close}</td></tr><tr><td>Best combo</td><td>${G.best}</td></tr><tr><td>Pack</td><td>${G.pack.length ? G.pack.map(id => STRANDS.find(s => s.id === id).name).join(", ") : "just you"}</td></tr></table>`;
  const opts = [];
  if (G.overLine) store("oc64_save_v1", null); // the pickup ending: that run is over
  else if (sv && sv.G) opts.push({ label: sv && sv.G && !sv.G.atShop ? `Try again from the start of level ${sv.G.lvl}` : `Try again from the last gas stop`, fn: () => { hideMenus(); continueRun(store("oc64_save_v1")); } });
  opts.push({ label: "New ride", fn: () => { hideMenus(); store("oc64_save_v1", null); clearLevel(); newRun(); } });
  opts.push({ label: "Title", fn: () => { hideMenus(); openTitle(); } });
  showMenu({ title: "You went down", body, opts });
}
function openEnding() {
  setMode("ending"); playSong("final"); earn(5000); G.won = true; recordRun(true); store("oc64_save_v1", null);
  // park the pack on the sand by the water
  const s0 = P.s; L.pack.forEach((p, i) => { p.s = s0 - 3 - i * 2.6; p.x = -L.def.R - 2 - (i % 2) * 1.5; placeOn(p.mesh, p.s, p.x, 0, 0.6, 0.12); p.mesh.position.y = groundAt(p.s, p.x); });
  P.x = -L.def.R - 2; placeOn(bike, P.s, P.x, 0, 0.6, 0.12); bike.position.y = groundAt(P.s, P.x);
  if (G.savedTortoise) { const sp = makeSportster({ rider: true }), ts = s0 + 3.0, tx = -L.def.R - 1.0; placeOn(sp, ts, tx, 0, 0.9, 0.1); sp.position.y = groundAt(ts, tx); scene.add(sp); L.props.push(sp); }
  const body = `<p>The road runs out at the sea. ${G.pack.length ? `${G.pack.length === 1 ? "One rider" : G.pack.length + " riders"} parked next to you in the sand.` : "You park alone in the sand. Fine by you."} Cheap tacos, cold beer.${G.savedTortoise ? " The tortoise you flipped is already here, parked on his black Sportster. He saved you a seat." : ""}${G.savedPan ? " Panamerica Jesus is at the next table. He picks up your check." : ""}</p><table class="st"><tr><td>Rank</td><td>${esc(rankOf(18))}</td></tr><tr><td>Earned</td><td>${money(G.earned)} (with the $50 ending bonus)</td></tr><tr><td>Dodged · close ones</td><td>${G.dodged} · ${G.close}</td></tr><tr><td>Spills left</td><td>${G.lives}</td></tr><tr><td>Tortoise</td><td>${G.savedTortoise ? "saved" : "never met"}</td></tr></table>`;
  const showEnd = () => { if (mode === "ending") showMenu({ title: "Cheap tacos, cold beer", body, opts: [{ label: "New ride", fn: () => { hideMenus(); clearLevel(); newRun(); } }, { label: "Title", fn: () => { hideMenus(); openTitle(); } }] }); };
  if (G.savedTortoise) { pop("THE TORTOISE SAVED YOU A SEAT", "#c8ffa0", 26, 4200); setTimeout(showEnd, 4500); } else showEnd();
}
function openPause() {
  if (!(mode === "ride" || mode === "arrive" || mode === "crash")) return;
  const prev = mode; setMode("pause"); duck(true); engineSet(false, 0);
  const back = () => { hideMenus(); duck(false); setMode(prev); };
  showMenu({ title: "Paused", body: `<p>Level ${G.lvl}: ${esc(L.def.name)}</p>`, back, opts: [
    { label: "Ride on", fn: back },
    { label: `Music ${SET.music ? "on" : "off"}`, fn: () => { SET.music = !SET.music; setVol(); hideMenus(); mode = prev; openPause(); } },
    { label: `Sound ${SET.sfx ? "on" : "off"}`, fn: () => { SET.sfx = !SET.sfx; setVol(); hideMenus(); mode = prev; openPause(); } },
    { label: "Restart this level", fn: () => { hideMenus(); duck(false); const n = G.lvl, snap = JSON.parse(L.snap); clearLevel(); for (const k of Object.keys(G)) delete G[k]; Object.assign(G, snap); rebuildBike(); startLevel(n); } },
    { label: "Quit to title", fn: () => { hideMenus(); duck(false); openTitle(); } }] });
}

// ---------- HUD ----------
const HUDC = {};
function hudSet(id, v, prop = "textContent") { if (HUDC[id + prop] === v) return; HUDC[id + prop] = v; $(id)[prop] = v; }
function updateHud() {
  if (!L) return; const d = L.def;
  hudSet("hLvl", `LEVEL ${d.n}/${FINAL}`); hudSet("hName", d.name); hudSet("hMoney", money(G.money));
  hudSet("hCombo", G.chain >= 5 ? `COMBO x${combo()}` : G.chain ? `chain ${G.chain}` : "");
  hudSet("hMph", String(Math.round(P.speed * 2.237)));
  hudSet("hLoc", `LOCTITE ${G.loc}`); hudSet("hLives", `SPILLS LEFT ${G.lives}`);
  if (G.pack.length) { $("hPack").style.display = ""; hudSet("hPack", `PACK ${G.pack.length + 1}`); } else $("hPack").style.display = "none";
  const left = Math.max(0, d.len - P.s); hudSet("hNext", d.kind === "final" ? `THE SEA · ${(left / 1609).toFixed(1)} MI` : `GAS STOP · ${(left / 1609).toFixed(1)} MI`);
  $("hProg").style.width = clamp(P.s / d.len * 100, 0, 100) + "%";
  $("chase").style.display = L.cop && !L.done ? "block" : "none";
}

// ---------- input ----------
const KEYMAP = { ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right", ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down" };
addEventListener("keydown", e => {
  audioInit();
  const k = KEYMAP[e.code];
  if (MENU) {
    if (k === "up" || false) { menuKey("up"); e.preventDefault(); return; }
    if (k === "down") { menuKey("down"); e.preventDefault(); return; }
    if (e.code === "Enter" || e.code === "Space") { menuKey("ok"); e.preventDefault(); return; }
    if (e.code === "Escape" || e.code === "KeyP") { menuKey("back"); e.preventDefault(); return; }
    return;
  }
  if (k) { keys[k] = true; e.preventDefault(); }
  if (e.code === "Escape" || e.code === "KeyP") openPause();
});
addEventListener("keyup", e => { const k = KEYMAP[e.code]; if (k) keys[k] = false; });
addEventListener("blur", () => { for (const k in keys) keys[k] = false; if (mode === "ride") openPause(); });
document.addEventListener("visibilitychange", () => { if (document.hidden && mode === "ride") openPause(); });
const isTouch = () => matchMedia("(pointer: coarse)").matches || "ontouchstart" in window;
function showTouch() { const on = isTouch() && !MENU && (mode === "ride" || mode === "arrive" || mode === "crash"); $("touch").style.display = on ? "block" : "none"; $("rot").style.visibility = on ? "hidden" : ""; $("stage").classList.toggle("touchon", isTouch()); }
function bindTouch(id, key) {
  const b = $(id);
  const on = e => { e.preventDefault(); audioInit(); TOUCH[key] = 1; b.classList.add("on"); }, off = e => { e.preventDefault(); TOUCH[key] = 0; b.classList.remove("on"); };
  b.addEventListener("pointerdown", e => { try { b.releasePointerCapture(e.pointerId); } catch (_) {} on(e); }); b.addEventListener("pointerup", off); b.addEventListener("pointercancel", off); b.addEventListener("pointerleave", off);
  b.addEventListener("pointerenter", e => { if (e.pointerType !== "mouse" || e.buttons) on(e); }); // slide a thumb from ◀ to ▶ and back to swerve
}
bindTouch("tL", "l"); bindTouch("tR", "r"); bindTouch("tG", "g"); bindTouch("tB", "b");
$("tP").addEventListener("pointerdown", e => { e.preventDefault(); openPause(); });
$("rotFlip").addEventListener("click", () => { $("wrap").classList.toggle("flip"); try { localStorage.setItem("oc64flip", $("wrap").classList.contains("flip") ? "1" : ""); } catch (_) {} });
try { if (localStorage.getItem("oc64flip")) $("wrap").classList.add("flip"); } catch (_) {}
addEventListener("pointerdown", () => audioInit());
addEventListener("pointerup", () => audioInit()); addEventListener("touchend", () => audioInit());

// ---------- main loop ----------
let last = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000 || 0.016, dt = Math.min(0.07, raw); last = now; perfWatch(raw); clock += dt; modeT += dt;
  try { if (!TEST.hold) step(dt); } catch (e) { TEST.errors.push(String(e && e.stack || e)); console.error(e); }
  renderLook();
}
function step(dt) {
  shake = Math.max(0, shake - dt * 2.5);
  if (L && L.cardT > 0) { L.cardT -= dt; if (L.cardT <= 0) $("card").style.display = "none"; }
  if (mode === "ride" || mode === "arrive") {
    const n = Math.ceil(dt / 0.02), h = dt / n;
    for (let i = 0; i < n; i++) { updateWind(h); updateRide(h); updateObs(h); }
    updateEvents(dt); arriveCheck(); ambient(dt); speedStreaks(dt);
    L.spawnT -= dt; L.pickT -= dt;
    if (mode === "ride" && L.t > 1.5 && P.s < L.def.len - 120) {
      const d = L.def, rate = d.kind === "ride" ? lerp(1.75, 0.95, clamp((d.n - 1) / 11, 0, 1)) : d.kind === "baja" ? 1.15 : d.kind === "final" ? 1.5 : d.kind === "boss" ? 2.4 : d.kind === "chase" ? 1.25 : 99;
      if (L.spawnT <= 0) { L.spawnT = rate * rnd(0.75, 1.25); spawnHazard(); }
      L.trafT = (L.trafT || 0) - dt; if (L.trafT <= 0) { L.trafT = trafficGap(d); spawnTraffic(); }
      if (L.pickT <= 0) { L.pickT = d.kind === "peace" ? rnd(1.2, 2.2) : rnd(3, 5); spawnPickup(); }
    }
    updatePack(dt); engineSet(true, P.speed);
  } else if (mode === "crash") {
    if (L.events.truck && L.events.truck.state < 3) updateTruck(L.events.truck, dt);
    P.crash -= dt; P.speed = Math.max(0, P.speed - (P.crashKind === "lowside" ? 11 : 18) * dt); P.s += P.speed * dt; updateObs(dt); updatePack(dt); engineSet(false, 0);
    P.hv -= 22 * dt; P.hop = Math.max(0, P.hop + P.hv * dt); if (P.hop === 0) P.hv = P.hv < -4 ? -P.hv * 0.3 : 0;
    if (P.crashKind === "lowside") { P.x = clamp(P.x - P.crashDir * P.speed * 0.06 * dt, -L.def.R - 2.2, L.def.R + 2.2); if (P.speed > 3 && Math.random() < dt * 40) { const p = world.T.at(P.s + 0.6, P.x, 0.1); FX.add(p, V3(rnd(-2, 2), rnd(1, 3), rnd(-2, 2)), pick(["#ffb030", "#ffe080", "#ff7020"]), 0.4); } }
    if (P.crash <= 0) {
      if (G.lives <= 0) { P.crash = 0; gameOver(G.overLine); }
      else { P.crash = 0; P.hop = 0; P.hv = 0; P.slip = 0; P.slipPeak = 0; P.weave = 0; P.x = homeX(L.def); P.speed = L.def.cruise * 0.55; P.inv = 2.6; for (const o of L.obs) if (!o.pickup && o.s - P.s < 80 && o.s - P.s > -5) removeObj(o); L.obs = L.obs.filter(o => !o.dead); if (L.cop) L.cop.s = Math.min(L.cop.s, P.s - 95); setMode("ride"); }
    }
  } else if (mode === "shop" || mode === "event" || mode === "ending") { engineSet(mode !== "ending", 0); if (L) updatePack(0.016 * 0); }
  else engineSet(false, 0);
  if (L && (mode === "ride" || mode === "arrive" || mode === "crash")) drawBike(dt);
  if (L && L.devil) { if (mode !== "ride" && mode !== "arrive") placeOn(L.devil.mesh, P.s + 340, 0, 0, Math.PI); }
  FX.update(dt); updateCamera(dt); updateLook(dt); updateHud();
  if (world && world.def.P.biome === "hell" && Math.random() < dt * 30) { const p = world.T.at(P.s + rnd(10, 120), rnd(-60, 60), rnd(0, 6)); FX.add(p, V3(0, rnd(2, 5), 0), "#ff6a20", 1.5); }
}

// ---------- boot ----------
function boot() {
  initGL(); FX.init(); openTitle(); $("loading").remove();
  requestAnimationFrame(frame);
}
window.OC64 = {
  TEST, get G() { return G; }, get P() { return P; }, get L() { return L; }, get mode() { return mode; },
  start(n, opts = {}) { hideMenus(); newRun(); if (opts.pack) { G.pack = opts.pack.slice(); } if (opts.parts) { Object.assign(G, opts.parts); rebuildBike(); } if (n !== 1) { clearLevel(); startLevel(n); } else spawnPack(); },
  choose(i) { if (MENU) { MENU.sel = i; choose(); } }, menu() { return MENU && MENU.opts.map(o => o.label); },
  skipTo(frac) { if (L) P.s = L.def.len * frac; }, step,
  get bike() { return bike; }, get camera() { return camera; }, get scene() { return scene; }, get renderer() { return renderer; },
};
try { boot(); } catch (e) { TEST.errors.push(String(e && e.stack || e)); const l = $("loading"); if (l) l.textContent = "Could not start 3D graphics on this device."; console.error(e); }

