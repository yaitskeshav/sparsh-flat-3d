// sound.js — synthesised Web Audio sound engine for the flat walkthrough.
// No audio files, no network: every sound is built from oscillators and filtered noise.
// Nothing is created or played until SFX.unlock() runs inside a user gesture.
import * as THREE from 'three';

let AC = typeof window !== 'undefined' ? (window.AudioContext || window.webkitAudioContext) : null;

let ctx = null;            // AudioContext (created by unlock)
let bus = null;            // master gain (volume / enabled) -> limiter -> speakers
let noiseBuf = null;       // shared 2 s white-noise buffer
let volume = 0.8;
let spatial = false;
let resumeAt = -1e9;       // performance.now() of the last resume() request
let suspendTimer = 0;
let stepSide = 1;          // alternates left / right foot
let amb = null;            // ambience graph (built lazily)
let ambWanted = false;
let ambMuted = false;       // the outdoor bed (traffic, horns, birds) has its own switch
const ambState = { outdoor: 0, open: 0, night: 0 };
const loops = new Map();   // id -> loop record (nodes exist once the context does)
const timers = { road: 0, bird: 0 };
const lastPlay = {};       // name -> ctx time, drops accidental double triggers
const _v = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3();

// ---------------------------------------------------------------- helpers
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp01 = (v) => Math.min(1, Math.max(0, +v || 0));
const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible';
const quiet = (p) => { if (p && p.catch) p.catch(() => {}); };
const safe = (fn) => (...a) => { try { return fn(...a); } catch (e) { /* audio must never break the app */ } };
// One-shots may play while running, or in the brief window after resume() was requested.
const live = () => ctx && SFX.enabled && visible() && (ctx.state === 'running' || performance.now() - resumeAt < 500);
const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
const filt = (type, f, q = 0.7) => {
  const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n;
};
const chain = (...n) => { for (let i = 0; i < n.length - 1; i++) n[i].connect(n[i + 1]); return n[n.length - 1]; };

// Rough make-up so a noise voice's `g` is about its peak level whatever the filter bandwidth.
function norm(type, f, q) {
  const ny = ctx.sampleRate / 2;
  const frac = type === 'bandpass' ? (1.57 * f / q) / ny : type === 'lowpass' ? f / ny : 1 - f / ny;
  return 0.6 / Math.sqrt(Math.min(1, Math.max(0.004, frac)));
}

function wake() { resumeAt = performance.now(); quiet(ctx.resume()); }

function build() {
  const sr = ctx.sampleRate;
  noiseBuf = ctx.createBuffer(1, Math.floor(sr * 2), sr);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  bus = gain(SFX.enabled ? volume : 0);
  const comp = ctx.createDynamicsCompressor();   // gentle limiter
  comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 8;
  comp.attack.value = 0.003; comp.release.value = 0.25;
  chain(bus, comp, gain(0.6), ctx.destination);  // 0.6 ~ cancels the node's built-in make-up gain
  ctx.onstatechange = safe(() => { if (ctx.state === 'running') armTimers(); else clearTimers(); });
  // Hidden tab: stop the audio clock entirely (no CPU / battery use), resume when visible again.
  document.addEventListener('visibilitychange', safe(() => {
    if (!visible()) { clearTimers(); quiet(ctx.suspend()); } else if (SFX.enabled) wake();
  }));
  for (const L of loops.values()) startLoop(L);  // loops requested before unlock()
  if (ambWanted) applyAmbient();
}

// ---------------------------------------------------------------- 3D placement
function place(p, obj, fresh = true) {
  if (obj.isObject3D) { if (fresh) obj.getWorldPosition(_v); else _v.setFromMatrixPosition(obj.matrixWorld); }
  else _v.set(+obj.x || 0, +obj.y || 0, +obj.z || 0);
  if (p.positionX) { p.positionX.value = _v.x; p.positionY.value = _v.y; p.positionZ.value = _v.z; }
  else p.setPosition(_v.x, _v.y, _v.z);
}
function panner(obj) {
  const p = ctx.createPanner();
  p.panningModel = 'HRTF'; p.distanceModel = 'inverse';
  p.refDistance = 1.2; p.maxDistance = 14; p.rolloffFactor = 1.4;
  place(p, obj);
  return p;
}

// ---------------------------------------------------------------- one-shot voices
// attack -> optional hold -> exponential decay
function env(p, t, a, hold, d, g) {
  p.setValueAtTime(0.0001, t);
  p.linearRampToValueAtTime(g, t + a);
  if (hold) p.setValueAtTime(g, t + a + hold);
  p.exponentialRampToValueAtTime(0.0001, t + a + hold + d);
}
// v = { in: destination node, end, last }; k = pitch multiplier
function burst(v, k, t, o) {            // filtered-noise burst
  const { type = 'bandpass', f = 1000, f2 = 0, q = 0.8, a = 0.002, hold = 0, d = 0.08, g = 0.1 } = o;
  const s = ctx.createBufferSource(), fl = filt(type, f * k, q), e = gain(0), end = t + a + hold + d;
  s.buffer = noiseBuf; s.loop = true;
  fl.frequency.setValueAtTime(f * k, t);
  if (f2) fl.frequency.exponentialRampToValueAtTime(f2 * k, end);
  env(e.gain, t, a, hold, d, g * norm(type, f * k, q));
  chain(s, fl, e, v.in);
  s.start(t, Math.random() * 1.5); s.stop(end + 0.03);
  if (end > v.end) { v.end = end; v.last = s; }
}
function tone(v, k, t, o) {             // oscillator blip / sweep (lp = optional low-pass in Hz)
  const { type = 'sine', f = 440, f2 = 0, a = 0.003, hold = 0, d = 0.1, g = 0.1, lp = 0 } = o;
  const s = ctx.createOscillator(), e = gain(0), end = t + a + hold + d;
  s.type = type;
  s.frequency.setValueAtTime(f * k, t);
  if (f2) s.frequency.exponentialRampToValueAtTime(f2 * k, end);
  env(e.gain, t, a, hold, d, g);
  if (lp) chain(s, filt('lowpass', lp, 0.5), e, v.in); else chain(s, e, v.in);
  s.start(t); s.stop(end + 0.03);
  if (end > v.end) { v.end = end; v.last = s; }
}

// Shared building blocks. N(dt, opts) = noise burst, T(dt, opts) = tone, dt in seconds from trigger.
const click = (N, T, dt, f, g) => {     // tiny mechanical transient
  N(dt, { f, q: 1.2, a: 0.0005, d: 0.012, g });
  T(dt, { type: 'triangle', f: f * 0.6, f2: f * 0.3, a: 0.0005, d: 0.014, g: g * 0.3 });
};
const bump = (N, T, dt, g) => {         // soft low thud
  T(dt, { f: 110, f2: 55, d: 0.12, g });
  N(dt, { type: 'lowpass', f: 320, d: 0.07, g: g * 0.9 });
};
const slide = (N, T, f, f2, len, g) => { // panel on a track
  N(0, { f, f2, q: 1.4, a: len * 0.1, hold: len * 0.6, d: len * 0.3, g });              // roller rumble
  N(0, { f: 2600, q: 2, a: len * 0.15, hold: len * 0.5, d: len * 0.3, g: g * 0.18 });   // metal hiss
  bump(N, T, len * 0.95, g * 0.8);                                                      // end stop
};

const ONE = {
  switchOn(N, T) { click(N, T, 0, 2600, 0.16); click(N, T, 0.026, 3400, 0.1); },
  switchOff(N, T) { click(N, T, 0, 1900, 0.14); click(N, T, 0.022, 2300, 0.08); },
  doorOpen(N, T) {
    click(N, T, 0, 1400, 0.11); click(N, T, 0.05, 1000, 0.06);                          // latch
    T(0.09, { type: 'sawtooth', f: 76, f2: 108, a: 0.06, hold: 0.1, d: 0.22, g: 0.03, lp: 900 }); // creak
    N(0.09, { f: 520, q: 3, a: 0.08, d: 0.28, g: 0.03 });
  },
  doorClose(N, T) { bump(N, T, 0, 0.16); click(N, T, 0.04, 1500, 0.09); },
  slideOpen(N, T) { slide(N, T, 420, 580, 0.9, 0.11); },
  slideClose(N, T) { slide(N, T, 580, 400, 0.9, 0.11); click(N, T, 0.9, 1800, 0.05); },
  wardrobe(N, T) { slide(N, T, 700, 820, 0.45, 0.07); },
  curtain(N, T) {
    N(0, { f: 2600, f2: 3800, q: 0.7, a: 0.25, hold: 0.3, d: 0.45, g: 0.05 });          // fabric
    N(0, { type: 'highpass', f: 6000, a: 0.3, hold: 0.2, d: 0.4, g: 0.012 });
    for (let i = 0; i < 5; i++) T(rnd(0.1, 0.8), { f: rnd(3200, 5200), a: 0.001, d: 0.03, g: 0.01 }); // rings
  },
  fridgeOpen(N, T) {
    N(0, { f: 300, f2: 1400, q: 1.5, a: 0.06, d: 0.14, g: 0.07 });                      // seal letting go
    T(0.07, { f: 180, f2: 90, d: 0.05, g: 0.09 });                                      // pop
    T(0.17, { f: 3100, a: 0.001, d: 0.06, g: 0.006 });                                  // faint bottle clink
  },
  fridgeClose(N, T) { bump(N, T, 0, 0.15); N(0.01, { f: 900, f2: 300, q: 1, a: 0.01, d: 0.12, g: 0.03 }); },
  beep(N, T) { T(0, { f: 1900, a: 0.006, hold: 0.09, d: 0.05, g: 0.05 }); },
  igniter(N, T) {
    const n = Math.random() < 0.5 ? 4 : 5;
    for (let i = 0; i < n; i++) click(N, T, i * 0.085 + rnd(0, 0.008), 3200, 0.09);
    N(n * 0.085, { f: 500, f2: 1500, q: 0.8, a: 0.05, hold: 0.05, d: 0.4, g: 0.06 });   // flame catches
    T(n * 0.085, { f: 70, f2: 50, a: 0.01, d: 0.14, g: 0.04 });
  },
  tvOn(N, T) { click(N, T, 0, 1700, 0.05); T(0.03, { f: 320, f2: 960, a: 0.05, hold: 0.08, d: 0.25, g: 0.025 }); },
  tvOff(N, T) { click(N, T, 0, 1500, 0.05); T(0.02, { f: 900, f2: 260, a: 0.02, d: 0.22, g: 0.025 }); },
  stepTile(N, T) {
    T(0, { f: 125, f2: 70, a: 0.002, d: 0.06, g: 0.08 });                               // heel
    N(0, { type: 'lowpass', f: 420, d: 0.04, g: 0.07 });
    N(0.01, { f: 2300, q: 1.1, a: 0.001, d: 0.03, g: 0.08 });                           // bright tap
  },
  stepWood(N, T) {
    T(0, { f: 180, f2: 110, a: 0.002, d: 0.09, g: 0.09 });
    N(0, { f: 330, q: 4, a: 0.002, d: 0.07, g: 0.08 });                                 // hollow board
    N(0.008, { f: 1200, q: 1, a: 0.001, d: 0.02, g: 0.03 });
  },
  stepDeck(N, T) {
    T(0, { f: 95, f2: 60, a: 0.003, d: 0.08, g: 0.08 });
    N(0, { type: 'lowpass', f: 280, a: 0.003, d: 0.07, g: 0.09 });
    T(0.03, { type: 'sawtooth', f: 215, f2: 250, a: 0.02, d: 0.09, g: rnd(0.003, 0.009), lp: 1200 }); // creak
  },
  ui(N, T) { T(0, { f: 1400, a: 0.001, d: 0.02, g: 0.015 }); },
  doorbell(N, T) { for (const [dt, f] of [[0, 659.3], [0.55, 523.3]]) { T(dt, { f, a: 0.004, hold: 0.05, d: 1.3, g: 0.11 }); T(dt, { f: f * 2, a: 0.004, d: 0.7, g: 0.03 }); T(dt, { f: f * 3.01, a: 0.004, d: 0.35, g: 0.012 }); } },
  bell(N, T) { const f = 1180; click(N, T, 0, 3000, 0.06); for (const [m, g, d] of [[1, 0.09, 2.2], [2.76, 0.04, 1.3], [5.4, 0.02, 0.7], [0.5, 0.02, 1.6]]) T(0.005, { f: f * m, a: 0.002, d, g }); },
  liftBtn(N, T) { click(N, T, 0, 2200, 0.1); T(0.02, { f: 1250, a: 0.004, hold: 0.05, d: 0.08, g: 0.03 }); },
  liftDing(N, T) { T(0, { f: 1318, a: 0.004, hold: 0.05, d: 0.9, g: 0.07 }); T(0.32, { f: 1046, a: 0.004, hold: 0.05, d: 1.1, g: 0.07 }); },
  liftPass(N, T) { T(0, { f: 820, a: 0.003, d: 0.06, g: 0.012 }); },
  stepGrass(N, T) { N(0, { type: 'lowpass', f: 900, a: 0.004, d: 0.09, g: 0.07 }); N(0.01, { f: 3400, q: 0.8, a: 0.004, d: 0.06, g: 0.025 }); },
};
// [pitch, level] random spread per name; default is ±3 % / ±8 %.
const STEP = [0.08, 0.15];
const VARY = { doorbell: [0, 0], bell: [0.02, 0.05], stepTile: STEP, stepWood: STEP, stepDeck: STEP, stepGrass: STEP, liftDing: [0, 0], liftBtn: [0, 0.03], beep: [0, 0.03], tvOn: [0, 0.05], tvOff: [0, 0.05], ui: [0, 0] };

// ---------------------------------------------------------------- loops
// S collects every started source so the loop can be stopped later.
function nz(S, type, f, q, g) {         // looped noise -> filter -> level (returned, with .flt)
  const s = ctx.createBufferSource(), fl = filt(type, f, q), out = gain(g * norm(type, f, q));
  s.buffer = noiseBuf; s.loop = true; s.start(0, Math.random() * 1.9); S.push(s);
  out.flt = fl;
  return chain(s, fl, out);
}
function hum(S, type, f, g) {           // steady oscillator -> level (returned)
  const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.start(); S.push(o);
  return chain(o, gain(g));
}
const lfo = (S, hz, depth, param) => { chain(hum(S, 'sine', hz, depth), param); };  // wobble a param by ±depth
const wob = (S, node, hz, frac) => lfo(S, hz, node.gain.value * frac, node.gain);    // ... relative to a level

const LOOPS = {
  lift(S, out) {                                                          // traction motor and air moving in the shaft
    hum(S, 'sine', 62, 0.03).connect(out); hum(S, 'triangle', 124, 0.008).connect(out);
    const air = nz(S, 'lowpass', 260, 0.6, 0.05); wob(S, air, 0.7, 0.25); air.connect(out);
    nz(S, 'bandpass', 1900, 1.2, 0.004).connect(out);
  },
  fan(S, out) {
    const air = nz(S, 'lowpass', 420, 0.5, 0.05); wob(S, air, 3, 0.3); air.connect(out);  // blade wobble
    nz(S, 'bandpass', 1500, 0.6, 0.008).connect(out);
    hum(S, 'sine', 98, 0.004).connect(out);
  },
  ac(S, out) {
    nz(S, 'bandpass', 1300, 0.4, 0.035).connect(out);
    nz(S, 'highpass', 4500, 0.7, 0.01).connect(out);
    hum(S, 'sine', 100, 0.008).connect(out);
  },
  tv(S, out) {
    // a soft, slowly shifting chord through a small speaker: reads as a programme playing quietly, with no hiss
    const lp = filt('lowpass', 1700, 0.4); lp.connect(out);
    const notes = [[130.8, 0.010, 0.07], [196.0, 0.009, 0.11], [246.9, 0.007, 0.05], [329.6, 0.007, 0.13], [392.0, 0.005, 0.09], [587.3, 0.003, 0.17]];
    for (const [f, g, rate] of notes) {
      const v = gain(0.6); lfo(S, rate, 0.4, v.gain); v.connect(lp);
      hum(S, 'sine', f, g).connect(v); hum(S, 'triangle', f * 1.004, g * 0.35).connect(v);
    }
  },
  rain(S, out) {
    nz(S, 'highpass', 2600, 0.5, 0.05).connect(out);
    nz(S, 'bandpass', 900, 0.5, 0.03).connect(out);
    nz(S, 'lowpass', 220, 0.5, 0.025).connect(out);
  },
  hob(S, out) {
    nz(S, 'bandpass', 5200, 0.5, 0.03).connect(out);
    nz(S, 'lowpass', 350, 0.5, 0.02).connect(out);
  },
  water(S, out) {
    nz(S, 'bandpass', 2800, 0.6, 0.04).connect(out);
    nz(S, 'highpass', 6000, 0.7, 0.012).connect(out);
    const ring = nz(S, 'bandpass', 900, 8, 0.02); wob(S, ring, 7.3, 0.4); ring.connect(out); // steel sink
  },
  shower(S, out) {
    nz(S, 'highpass', 1500, 0.5, 0.05).connect(out);
    nz(S, 'bandpass', 600, 0.5, 0.03).connect(out);                      // splash on the floor
  },
  washer(S, out) {
    hum(S, 'sine', 50, 0.012).connect(out); hum(S, 'sine', 100, 0.008).connect(out);
    const sw = nz(S, 'bandpass', 340, 0.8, 0.03); wob(S, sw, 1.2, 0.7); sw.connect(out);     // drum swish
    const hi = nz(S, 'bandpass', 1800, 0.7, 0.008); wob(S, hi, 1.2, 0.6); hi.connect(out);
  },
  fridgeHum(S, out) {
    hum(S, 'sine', 50, 0.01).connect(out); hum(S, 'sine', 100, 0.007).connect(out);
    hum(S, 'triangle', 150, 0.002).connect(out);
    nz(S, 'lowpass', 220, 0.5, 0.008).connect(out);
  },
};

// Stop sources at `at`, then drop the given nodes from the graph.
function release(S, at, nodes) {
  for (const s of S) { try { s.stop(at); } catch (e) { /* already stopped */ } }
  if (S[0]) S[0].onended = () => nodes.forEach((n) => { try { if (n) n.disconnect(); } catch (e) { /* gone */ } });
}
function startLoop(L) {
  L.S = []; L.g = gain(0);
  LOOPS[L.name](L.S, L.g);
  if (L.obj) {                          // two parallel paths, cross-faded by setSpatial()
    L.panner = panner(L.obj);
    L.pos = gain(spatial ? 1 : 0); L.flat = gain(spatial ? 0 : 0.6);
    chain(L.g, L.pos, L.panner, bus); chain(L.g, L.flat, bus);
  } else L.g.connect(bus);
  L.g.gain.setTargetAtTime(L.gain, ctx.currentTime, 0.08);              // ~0.25 s fade in
}
function stopLoop(L) {
  if (!ctx || !L.g) return;
  const t = ctx.currentTime;
  L.g.gain.setTargetAtTime(0, t, 0.1);                                  // ~0.4 s fade out
  release(L.S, t + 0.7, [L.g, L.pos, L.flat, L.panner]);
}

// ---------------------------------------------------------------- ambience
function buildAmb() {
  const S = [], level = gain(0), lp = filt('lowpass', 260, 0.3), road = gain(1);
  chain(road, lp, level, bus);          // road sounds are muffled indoors; birds/crickets skip the filter
  const bed = nz(S, 'lowpass', 900, 0.3, 0.045);                        // brown-ish city bed
  wob(S, bed, 0.07, 0.3); wob(S, bed, 0.19, 0.15);                      // slow traffic swells
  bed.connect(road);
  const trill = hum(S, 'sine', 4500, 0.5), chirp = gain(0.5), crk = gain(0);
  lfo(S, 31, 0.5, trill.gain); lfo(S, 1.7, 0.5, chirp.gain);            // crickets: fast trill in slow chirps
  chain(trill, chirp, crk, level);
  amb = { S, level, lp, road, crk, lvl: -1, fc: -1, ck: -1 };
}
function applyAmbient() {
  if (!amb) buildAmb();
  const { outdoor, open, night } = ambState;
  const lvl = ambMuted ? 0 : 0.05 + 0.95 * Math.max(outdoor, open * 0.55);
  const fc = 260 * Math.pow(12, Math.max(outdoor, open));               // 260 Hz shut in .. ~3 kHz outside
  const ck = night > 0.6 ? 0.006 : 0;
  if (Math.abs(lvl - amb.lvl) > 0.004 || Math.abs(fc - amb.fc) > 5 || ck !== amb.ck) {  // only on change
    const t = ctx.currentTime;
    amb.level.gain.setTargetAtTime(amb.lvl = lvl, t, 0.5);              // settles in ~1.5 s
    amb.lp.frequency.setTargetAtTime(amb.fc = fc, t, 0.5);
    amb.crk.gain.setTargetAtTime(amb.ck = ck, t, 0.5);
  }
  armTimers();
}
function roadEvent() {
  const v = { in: amb.road, end: 0, last: null }, t = ctx.currentTime + 0.05, pick = Math.random();
  if (pick < 0.3) {                     // a car or bike engine passing: a low drone that swells, rises a little, then falls away
    const len = rnd(3.5, 6), f = rnd(62, 96), bike = Math.random() < 0.45;
    tone(v, 1, t, { type: 'sawtooth', f: f * (bike ? 1.9 : 1), f2: f * (bike ? 1.5 : 0.8), a: len * 0.45, d: len * 0.55, g: rnd(0.035, 0.055), lp: bike ? 900 : 480 });
    tone(v, 1, t, { type: 'square', f: f * (bike ? 3.8 : 2), f2: f * (bike ? 3.0 : 1.6), a: len * 0.45, d: len * 0.55, g: 0.008, lp: 1200 });
    burst(v, 1, t, { f: rnd(380, 520), f2: 300, q: 0.7, a: len * 0.45, d: len * 0.55, g: rnd(0.035, 0.05) });
    return;
  }
  if (pick < 0.55) {                    // a car horn: two notes together, one or two presses
    const f = rnd(400, 470), n = Math.random() < 0.4 ? 2 : 1, hold = rnd(0.18, 0.5);
    for (let i = 0; i < n; i++) for (const m of [1, 1.25]) tone(v, 1, t + i * (hold + 0.16), { type: 'sawtooth', f: f * m, a: 0.012, hold, d: 0.09, g: rnd(0.022, 0.034), lp: 2400 });
    return;
  }
  if (pick < 0.72) {                    // a scooter's beep-beep
    const f = rnd(720, 860), n = 2 + (Math.random() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) tone(v, 1, t + i * 0.17, { type: 'square', f, a: 0.006, hold: 0.07, d: 0.04, g: 0.016, lp: 2600 });
    return;
  }
  if (Math.random() < 0.8) {            // distant vehicle pass
    const len = rnd(3, 5.5), f = rnd(320, 520);
    burst(v, 1, t, { f, f2: f * 0.7, q: 0.7, a: len * 0.45, d: len * 0.55, g: rnd(0.04, 0.07) });
    burst(v, 1, t, { f: f * 2.6, q: 0.6, a: len * 0.5, d: len * 0.4, g: 0.012 });
  } else {                              // far-off two-tone horn
    const f = rnd(390, 450), hold = rnd(0.15, 0.4);
    for (const m of [1, 1.26]) tone(v, 1, t, { type: 'sawtooth', f: f * m, a: 0.02, hold, d: 0.15, g: 0.008, lp: 1500 });
  }
}
function birdEvent() {
  if (ambState.night >= 0.3) return;    // daytime only
  const v = { in: amb.level, end: 0, last: null }, f0 = rnd(2400, 3500);
  let t = ctx.currentTime + 0.05;
  for (let i = 0, n = 2 + Math.floor(Math.random() * 4); i < n; i++) {
    const f = f0 * rnd(0.9, 1.12), f2 = Math.min(4000, Math.max(2000, f * rnd(0.72, 1.35)));
    tone(v, 1, t, { f, f2, a: 0.012, d: rnd(0.05, 0.1), g: rnd(0.01, 0.018) });
    t += rnd(0.11, 0.22);
  }
}
// Random events only run while audible: context running, page visible, sound enabled.
const ambLive = () => ctx && amb && !ambMuted && SFX.enabled && ctx.state === 'running' && visible();
function arm(key, min, max, fn) {
  timers[key] = setTimeout(safe(() => {
    timers[key] = 0;
    if (!ambLive()) return;             // chain ends here; armTimers() restarts it later
    fn();
    arm(key, min, max, fn);
  }), rnd(min, max) * 1000);
}
function armTimers() {
  if (!ambLive()) return;
  if (!timers.road) arm('road', 3.5, 11, roadEvent);
  if (!timers.bird) arm('bird', 4, 12, birdEvent);
}
function clearTimers() { for (const k in timers) { clearTimeout(timers[k]); timers[k] = 0; } }

// ---------------------------------------------------------------- public API
export const SFX = {
  enabled: true,

  // Call from a click / keydown. Creates the context once, resumes it afterwards.
  unlock: safe(() => {
    if (!AC) return;
    if (!ctx) {
      ctx = new AC({ latencyHint: 'interactive' });
      try { build(); } catch (e) { quiet(ctx.close()); ctx = null; AC = null; return; }
    }
    if (SFX.enabled && ctx.state !== 'running' && visible()) wake();
  }),

  setEnabled: safe((on) => {
    SFX.enabled = !!on;
    if (!ctx) return;
    clearTimeout(suspendTimer);
    bus.gain.setTargetAtTime(on ? volume : 0, ctx.currentTime, 0.05);
    if (on) { if (visible()) wake(); armTimers(); }
    else { clearTimers(); suspendTimer = setTimeout(safe(() => quiet(ctx.suspend())), 350); } // idle = no CPU
  }),

  setVolume: safe((v) => {
    volume = clamp01(v);
    if (ctx && SFX.enabled) bus.gain.setTargetAtTime(volume, ctx.currentTime, 0.05);
  }),

  setSpatial: safe((on) => {
    spatial = !!on;
    if (!ctx) return;
    const t = ctx.currentTime;
    for (const L of loops.values()) if (L.pos) {
      L.pos.gain.setTargetAtTime(spatial ? 1 : 0, t, 0.1);
      L.flat.gain.setTargetAtTime(spatial ? 0 : 0.6, t, 0.1);
    }
  }),

  // Per rendered frame: camera -> AudioListener, and keep positioned loops on their objects.
  listener: safe((camera) => {
    if (!ctx || !spatial || !camera || ctx.state !== 'running') return;
    const m = camera.matrixWorld, l = ctx.listener;
    _v.setFromMatrixPosition(m);
    _f.setFromMatrixColumn(m, 2).negate().normalize();
    _u.setFromMatrixColumn(m, 1).normalize();
    if (l.positionX) {
      l.positionX.value = _v.x; l.positionY.value = _v.y; l.positionZ.value = _v.z;
      l.forwardX.value = _f.x; l.forwardY.value = _f.y; l.forwardZ.value = _f.z;
      l.upX.value = _u.x; l.upY.value = _u.y; l.upZ.value = _u.z;
    } else {
      l.setPosition(_v.x, _v.y, _v.z);
      l.setOrientation(_f.x, _f.y, _f.z, _u.x, _u.y, _u.z);
    }
    for (const L of loops.values()) if (L.panner) place(L.panner, L.obj, false);
  }),

  one: safe((name, obj = null, opts = {}) => {
    const recipe = Object.prototype.hasOwnProperty.call(ONE, name) ? ONE[name] : null;
    if (!recipe || !live()) return;
    const now = ctx.currentTime;
    if (now - (lastPlay[name] ?? -1) < 0.025) return;
    lastPlay[name] = now;
    const [pv, lv] = VARY[name] || [0.03, 0.08];
    let k = (opts.rate ?? 1) * (1 + rnd(-pv, pv));
    const lvl = (opts.gain ?? 1) * (1 + rnd(-lv, lv)) * (obj && !spatial ? 0.6 : 1);
    const v = { in: gain(lvl), end: 0, last: null }, nodes = [v.in];
    let tail = v.in;
    if (name.startsWith('step')) {      // alternate feet: slight pan and pitch offset
      stepSide = -stepSide; k *= 1 + 0.015 * stepSide;
      if (ctx.createStereoPanner) {
        const sp = ctx.createStereoPanner(); sp.pan.value = 0.12 * stepSide;
        tail = chain(tail, sp); nodes.push(sp);
      }
    }
    if (obj && spatial) { const p = panner(obj); tail = chain(tail, p); nodes.push(p); }
    tail.connect(bus);
    const t = now + 0.003;
    recipe((dt, o) => burst(v, k, t + dt, o), (dt, o) => tone(v, k, t + dt, o));
    if (v.last) v.last.onended = () => nodes.forEach((n) => { try { n.disconnect(); } catch (e) { /* gone */ } });
  }),

  loop: safe((id, name, on, obj = null, g = 1) => {
    const cur = loops.get(id);
    if (!on) { if (cur) { stopLoop(cur); loops.delete(id); } return; }
    if (cur || !Object.prototype.hasOwnProperty.call(LOOPS, name)) return;
    const L = { name, obj, gain: g };
    loops.set(id, L);                   // remembered even before unlock(); built once the context exists
    if (ctx) startLoop(L);
  }),

  // Film soundtrack: play logged cues through the same recipes into an offline buffer (no speakers involved).
  // events: [{ t, kind, gain }] for one-shots, [{ t, loop: id, name, on, gain }] for sustained sounds.
  renderOffline: async (events, seconds, sampleRate = 48000) => {
    const keep = { ctx, bus, noiseBuf, spatial };
    const off = new OfflineAudioContext(2, Math.ceil(seconds * sampleRate), sampleRate);
    ctx = off; spatial = false;
    try {
      noiseBuf = ctx.createBuffer(1, sampleRate * 2, sampleRate);
      const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      bus = gain(0.8);
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -10; comp.knee.value = 8; comp.ratio.value = 8; comp.attack.value = 0.003; comp.release.value = 0.25;
      chain(bus, comp, gain(0.6), ctx.destination);
      const open = new Map();
      for (const e of events) {
        if (e.kind && Object.prototype.hasOwnProperty.call(ONE, e.kind)) {
          const v = { in: gain(e.gain ?? 1), end: 0, last: null }; v.in.connect(bus); const t = Math.max(0, e.t) + 0.003;
          ONE[e.kind]((dt, o) => burst(v, 1, t + dt, o), (dt, o) => tone(v, 1, t + dt, o));
        } else if (e.loop && e.on) {
          if (open.has(e.loop) || !Object.prototype.hasOwnProperty.call(LOOPS, e.name)) continue;
          const L = { S: [], g: gain(0) }; LOOPS[e.name](L.S, L.g); L.g.connect(bus);
          L.g.gain.setValueAtTime(0, 0); L.g.gain.setTargetAtTime(e.gain ?? 1, Math.max(0, e.t), 0.08); open.set(e.loop, L);
        } else if (e.loop) {
          const L = open.get(e.loop); if (!L) continue;
          L.g.gain.setTargetAtTime(0, e.t, 0.1); for (const src of L.S) { try { src.stop(e.t + 0.8); } catch (x) { /* already stopped */ } } open.delete(e.loop);
        }
      }
      return await off.startRendering();
    } finally { ctx = keep.ctx; bus = keep.bus; noiseBuf = keep.noiseBuf; spatial = keep.spatial; }
  },

  // outdoor ambience on or off, leaving every other sound alone
  setAmbience: safe((on) => { ambMuted = !on; if (ctx && ambWanted) applyAmbient(); if (on) armTimers(); else clearTimers(); }),

  ambient: safe((state) => {
    for (const k in ambState) if (state && state[k] != null) ambState[k] = clamp01(state[k]);
    ambWanted = true;
    if (ctx) applyAmbient();
  }),

  stopAll: safe(() => {
    clearTimers(); ambWanted = false;
    for (const L of loops.values()) stopLoop(L);
    loops.clear();
    if (ctx && amb) {
      const t = ctx.currentTime;
      amb.level.gain.setTargetAtTime(0, t, 0.12);
      release(amb.S, t + 0.8, [amb.road, amb.lp, amb.level, amb.crk]);
      amb = null;
    }
  }),
};
