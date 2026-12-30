// Film director. Loaded only with ?film in the address. It steps the app on a fixed clock (so playback is perfectly
// even however long a frame takes to draw), flies the camera along smooth paths, fires cues, draws titles, markers
// and captions over each frame, and hands the frames to the hardware video encoder.
// Shots live in js/shots.js; this file is the machinery.
import { buildShots } from './shots.js';

export function attach(app, env) {
  const { THREE, FT, IA, S, F } = env;
  const { film, st, camera, renderer, walk, setDev, DEV, setMode, applyTime, slider, site, SFX } = app;
  const V = (a, frame) => (frame === 'S' ? S(a[0], a[1], a[2]) : F(a[0], a[1], a[2]));
  const GOLD = '#d9b45f', INK = '#f5f0e6';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v)), smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

  /* ---------- camera paths: cubic Hermite through timed keys, at rest at both ends and at every hold ---------- */
  // key: [time, position, look-at, fov?]; coordinates are feet in the scene's frame ('F' flat, 'S' site)
  function makePath(keys, frame) {
    const K = keys.map(k => ({ t: k[0], p: V(k[1], frame), l: V(k[2], frame), f: k[3] }));
    let f = K[0].f ?? 55; for (const k of K) { if (k.f == null) k.f = f; else f = k.f; }
    // Tangents are finite differences, capped by the shorter neighbouring step so a big move in the next segment cannot
    // make the camera (or its gaze) swing wide in this one.
    const zero = new THREE.Vector3(), tan = (get, i) => {
      const a = K[i - 1], b = K[i], c = K[i + 1]; if (!a || !c) return zero;
      const d0 = get(b).distanceTo(get(a)), d1 = get(c).distanceTo(get(b)); if (d0 < 1e-4 || d1 < 1e-4) return zero;
      const m = get(c).clone().sub(get(a)).divideScalar(c.t - a.t), cap = 2.2 * Math.min(d0 / (b.t - a.t), d1 / (c.t - b.t)), len = m.length();
      return len > cap ? m.multiplyScalar(cap / len) : m;
    };
    const mp = K.map((_, i) => tan(k => k.p, i)), ml = K.map((_, i) => tan(k => k.l, i));
    const mf = K.map((_, i) => { const a = K[i - 1], c = K[i + 1]; return !a || !c || a.f === K[i].f || c.f === K[i].f ? 0 : (c.f - a.f) / (c.t - a.t); });
    const P = new THREE.Vector3(), L = new THREE.Vector3();
    const herm = (out, p0, m0, p1, m1, s, h) => {
      const s2 = s * s, s3 = s2 * s, a = 2 * s3 - 3 * s2 + 1, b = (s3 - 2 * s2 + s) * h, c = -2 * s3 + 3 * s2, d = (s3 - s2) * h;
      return out.set(a * p0.x + b * m0.x + c * p1.x + d * m1.x, a * p0.y + b * m0.y + c * p1.y + d * m1.y, a * p0.z + b * m0.z + c * p1.z + d * m1.z);
    };
    return t => {
      t = clamp(t, K[0].t, K[K.length - 1].t);
      let i = 0; while (i < K.length - 2 && t > K[i + 1].t) i++;
      const a = K[i], b = K[i + 1], h = b.t - a.t || 1, s = (t - a.t) / h, s2 = s * s, s3 = s2 * s;
      herm(P, a.p, mp[i], b.p, mp[i + 1], s, h); herm(L, a.l, ml[i], b.l, ml[i + 1], s, h);
      const fov = (2 * s3 - 3 * s2 + 1) * a.f + (s3 - 2 * s2 + s) * h * mf[i] + (-2 * s3 + 3 * s2) * b.f + (s3 - s2) * h * mf[i + 1];
      return { p: P, l: L, fov };
    };
  }

  /* ---------- helpers the shots use in their cues ---------- */
  const find = name => IA.list.find(o => o.userData.ia && (typeof o.userData.ia.name === 'string' ? o.userData.ia.name : '') === name);
  const DOORNAME = { main: 'Main door', bedW: 'Bedroom 3 door', toiC: 'Common toilet door', bedNE: 'Bedroom 2 door', bedSE: 'Master bedroom door', toiN: 'Attached toilet door', toiS: 'Master toilet door', balcony: 'Balcony door', wash: 'Wash area door' };
  const H = {
    dev: (id, on = true) => { if (DEV[id]) setDev(id, on); else console.warn('film: no device', id); },
    devs: (ids, on = true) => ids.forEach(id => H.dev(id, on)),
    click: name => { const o = find(name); if (o && o.userData.ia.click) o.userData.ia.click(); else console.warn('film: nothing to click called', name); },
    hour: h => { st.hour = h; slider.value = h; applyTime(); },
    door: (id, open = true, instant = false) => { const d = app.DOORS[id]; if (!d) return console.warn('film: no door', id); if (d.open !== open) d.set(open, instant); },
    // click the thing of that name nearest to a point on the floor plan (several rooms have a 'Rain shower')
    near: (name, x, z) => { const c = new THREE.Box3(), v = new THREE.Vector3(), p = F(x, 0, z); let best = null, bd = 1e9; for (const o of IA.list) { const ia = o.userData.ia; if (!ia || ia.name !== name || !ia.click) continue; c.setFromObject(o).getCenter(v); const d = Math.hypot(v.x - p.x, v.z - p.z); if (d < bd) { bd = d; best = o; } } if (best) best.userData.ia.click(); else console.warn('film: nothing near called', name); },
    auto: on => { st.auto = on; st.phase = null; if (on) applyTime(); },
    win: (id, open = 1) => { const w = app.WINS[id]; if (w && w.set) w.set(open > 0.5, false); },
    lift: () => film.lift, say: () => {},
    allOff: () => { for (const id in DEV) if (DEV[id].on) setDev(id, false, true); },
    find, app, env,
  };

  /* ---------- overlay: everything drawn on top of the picture, designed on a 1920 x 1080 grid ---------- */
  const pr = new THREE.Vector3();
  function project(world, W, Hh) {
    pr.copy(world).project(camera);
    if (pr.z > 1 || pr.z < -1) return null;
    return [(pr.x * 0.5 + 0.5) * 1920, (-pr.y * 0.5 + 0.5) * 1080];
  }
  const track = (x, text, px, y, c) => { let cx = px; for (const ch of text) { c.fillText(ch, cx, y); cx += c.measureText(ch).width + x; } return cx - px; };
  const trackW = (x, text, c) => { let w = 0; for (const ch of text) w += c.measureText(ch).width + x; return w; };
  function drawMarkers(c, list, t) {
    list.forEach((m, i) => {
      const a = smooth(m.at, m.at + 0.6, t) * (1 - smooth((m.until ?? 1e9) - 0.5, m.until ?? 1e9, t)); if (a <= 0.01) return;
      const p = project(V(m.p, m.frame || 'S')); if (!p || p[0] < 40 || p[0] > 1880 || p[1] < 60 || p[1] > 1060) return;
      const rise = (m.rise ?? 96) * (0.55 + 0.45 * smooth(m.at, m.at + 0.9, t)), x = p[0], y = p[1], ty = y - rise;
      c.globalAlpha = a;
      c.strokeStyle = GOLD; c.lineWidth = 2; c.beginPath(); c.moveTo(x, y - 7); c.lineTo(x, ty + 8); c.stroke();
      c.fillStyle = GOLD; c.beginPath(); c.arc(x, y, 5, 0, 6.3); c.fill(); c.globalAlpha = a * 0.45; c.beginPath(); c.arc(x, y, 11, 0, 6.3); c.stroke(); c.globalAlpha = a;
      c.font = '600 27px "Barlow Condensed", sans-serif'; const name = m.label.toUpperCase(), w1 = trackW(1.6, name, c);
      c.font = '500 19px Barlow, sans-serif'; const w2 = m.sub ? c.measureText(m.sub).width : 0;
      const w = Math.max(w1, w2) + 34, h = m.sub ? 66 : 44, left = m.side === 'left' ? x - w + 14 : x - 14;
      c.fillStyle = 'rgba(12,12,14,0.62)'; c.beginPath(); c.roundRect(left, ty - h + 8, w, h, 6); c.fill();
      c.fillStyle = GOLD; c.fillRect(left, ty - h + 8, 3, h);
      c.fillStyle = INK; c.font = '600 27px "Barlow Condensed", sans-serif'; c.textBaseline = 'alphabetic'; track(1.6, name, left + 18, ty - h + 38, c);
      if (m.sub) { c.fillStyle = 'rgba(245,240,230,0.78)'; c.font = '500 19px Barlow, sans-serif'; c.fillText(m.sub, left + 18, ty - h + 61); }
      c.globalAlpha = 1;
    });
  }
  function drawCaption(c, cap, t) {
    const a = smooth(cap.at, cap.at + 0.7, t) * (1 - smooth(cap.at + (cap.hold ?? 4.2), cap.at + (cap.hold ?? 4.2) + 0.7, t)); if (a <= 0.01) return;
    const x = 96 - 18 * (1 - smooth(cap.at, cap.at + 0.9, t)), y = 948;
    c.globalAlpha = a; c.fillStyle = 'rgba(0,0,0,0.28)'; c.shadowColor = 'rgba(0,0,0,0.6)'; c.shadowBlur = 18;
    c.fillStyle = GOLD; c.fillRect(x, y - 52, 4, cap.sub ? 78 : 52);
    c.fillStyle = INK; c.font = '600 50px "Barlow Condensed", sans-serif'; track(2.4, cap.title.toUpperCase(), x + 22, y - 10, c);
    if (cap.sub) { c.fillStyle = 'rgba(245,240,230,0.86)'; c.font = '500 23px Barlow, sans-serif'; c.fillText(cap.sub, x + 23, y + 22); }
    c.shadowBlur = 0; c.globalAlpha = 1;
  }
  const PART = h => (h < 5.5 ? 'Before dawn' : h < 7.6 ? 'Sunrise' : h < 11.5 ? 'Morning' : h < 15.5 ? 'Afternoon' : h < 17.6 ? 'Golden hour' : h < 18.7 ? 'Sunset' : h < 19.6 ? 'Dusk' : 'Night');
  function drawClock(c, h, a, range) {
    if (a <= 0.01) return;
    const H12 = Math.floor(h) % 24, M = Math.floor((h - Math.floor(h)) * 60 / 5) * 5, txt = `${String(H12).padStart(2, '0')}:${String(M).padStart(2, '0')}`;
    c.globalAlpha = a; c.shadowColor = 'rgba(0,0,0,0.65)'; c.shadowBlur = 20; c.textAlign = 'right';
    c.fillStyle = INK; c.font = '600 84px "Barlow Condensed", sans-serif'; c.fillText(txt, 1824, 150);
    c.fillStyle = GOLD; c.font = '600 25px "Barlow Condensed", sans-serif'; c.fillText(PART(h).toUpperCase().split('').join('\u200A'), 1824, 186);
    c.textAlign = 'left'; c.shadowBlur = 0;
    if (range) { const k = clamp((h - range[0]) / (range[1] - range[0]), 0, 1); c.fillStyle = 'rgba(245,240,230,0.28)'; c.fillRect(1584, 206, 240, 3); c.fillStyle = GOLD; c.fillRect(1584, 206, 240 * k, 3); c.beginPath(); c.arc(1584 + 240 * k, 207.5, 6, 0, 6.3); c.fill(); }
    c.globalAlpha = 1;
  }

  /* ---------- running a list of scenes ---------- */
  const realSFX = { renderOffline: SFX.renderOffline };
  const realNow = performance.now.bind(performance), realTimeout = window.setTimeout.bind(window), realClear = window.clearTimeout.bind(window);
  let vms = 0, timers = [], tid = 1, sfxLog = [], patched = false;
  function patch() {
    if (patched) return; patched = true; vms = realNow();
    performance.now = () => vms;
    window.setTimeout = (fn, ms = 0, ...a) => { const id = 1e9 + tid++; timers.push({ id, at: vms + ms, fn: () => fn(...a) }); return id; };
    window.clearTimeout = id => { if (id >= 1e9) timers = timers.filter(x => x.id !== id); else realClear(id); };
    // sound: nothing plays while filming; every cue is logged with its film time and rendered into the soundtrack afterwards
    SFX.setEnabled(false);
    const log = e => sfxLog.push({ t: +status.time.toFixed(4), ...e });
    SFX.one = (kind, obj, vol) => log({ kind, vol: typeof vol === 'number' ? vol : 1 });
    SFX.loop = (kind, key, on, obj, vol) => log({ loop: kind, key, on: !!on, vol: typeof vol === 'number' ? vol : 1 });
    SFX.ambient = () => {}; SFX.listener = () => {}; SFX.setAmbience = () => {}; SFX.setSpatial = () => {}; SFX.unlock = () => {};
  }
  function unpatch() { if (!patched) return; patched = false; performance.now = realNow; window.setTimeout = realTimeout; window.clearTimeout = realClear; }
  const tickTimers = () => { const due = timers.filter(x => x.at <= vms); if (due.length) { timers = timers.filter(x => x.at > vms); for (const d of due) { try { d.fn(); } catch (e) { console.warn(e); } } } };
  const yieldTask = () => new Promise(r => { const ch = new MessageChannel(); ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
  const sleep = ms => new Promise(r => realTimeout(r, ms));

  // Lamps that are switched off still cost shading time on every pixel; drop them from the frame (5x faster indoors).
  const lamps = []; app.flat.traverse(o => { if ((o.isPointLight || o.isSpotLight) && !o.userData.always) lamps.push(o); });
  const cullUnlit = () => { for (const l of lamps) l.visible = l.intensity > 1e-4; };
  // Each output frame is the average of several renders taken across a half-frame shutter, each nudged by a fraction of
  // a pixel. That gives natural motion blur and removes the shimmer of fine patterns, thin lines and cut-out lattices.
  const JIT = { 1: [[0, 0]], 2: [[-0.25, -0.25], [0.25, 0.25]], 4: [[-0.375, -0.125], [0.125, -0.375], [0.375, 0.125], [-0.125, 0.375]], 6: [[-0.42, -0.08], [-0.08, -0.42], [0.25, -0.25], [0.42, 0.08], [0.08, 0.42], [-0.25, 0.25]] };
  const status = { state: 'idle', frame: 0, total: 0, time: 0, scene: '', fps: 0, eta: 0, bytes: 0, error: null, log: [] };
  const SHOTS = buildShots({ H, app, env, V, S, F, THREE });
  let comp = null, cx = null;

  function enter(sc, W, Hh) {
    status.scene = sc.id;
    if (sc.mode && sc.mode !== 'card') {
      st.path = false; st.labels = false;
      setMode(sc.mode, { instant: true, ...(sc.spot ? { spot: sc.spot } : {}) });
      site.userData.marker.visible = false;
      for (let i = 0; i < 3; i++) film.step(0.02, null, false);
      app.orbit.enabled = false; walk.busy = false; walk.glide = null;
      camera.near = sc.near ?? (sc.mode === 'walk' ? 0.1 : 1.5); camera.far = sc.far ?? (sc.mode === 'walk' ? 3200 : 9000);
      if (typeof sc.detail === 'boolean') site.userData.setDetail(sc.detail);
    }
    if (typeof sc.hour === 'number') H.hour(sc.hour);
    if (sc.setup) sc.setup(H);
    sc._path = sc.keys ? makePath(sc.keys, sc.frame || 'F') : null;
    sc._segs = sc.segs ? sc.segs.map(g => ({ ...g, path: g.keys ? makePath(g.keys, g.frame || sc.frame || 'F') : null })) : null;
    sc._cues = (sc.cues || []).map(c => ({ t: c[0], fn: c[1], done: false })).sort((a, b) => a.t - b.t);
    sc._hour = null;
    film.frameShadows(); film.zoneLight(); film.probe(); IA.dirty = true;
    // settle: let instant state changes finish before the first frame is taken
    for (let i = 0; i < (sc.settle ?? 20); i++) { vms += 50; film.step(0.05, null, false); }
  }
  const look = new THREE.Vector3();
  let nudge = 0;
  function frameOf(sc, t, dt, draw, jit, W, Hh) {
    for (const c of sc._cues) if (!c.done && t >= c.t) { c.done = true; try { c.fn(H, t); } catch (e) { status.log.push(`${sc.id}@${c.t}: ${e.message}`); } }
    if (typeof sc.hour === 'function') { const h = sc.hour(t); if (sc._hour === null || Math.abs(h - sc._hour) > 1e-4) { sc._hour = h; H.hour(h); } }
    if (sc.fog != null && app.scene.fog) app.scene.fog.density = sc.fog;
    let pose = null, path = sc._path;
    if (sc._segs) { let g = sc._segs[0]; for (const q of sc._segs) if (t >= q.from) g = q; path = g.path;
      if (g.free) {                                            // the app places the camera (a lift ride); only the gaze is directed
        const L = g.look; let i = 0; while (i < L.length - 2 && t > L[i + 1][0]) i++;
        const a = L[i], b = L[Math.min(i + 1, L.length - 1)], k = smooth(a[0], b[0], t);
        walk.yaw = (a[1] + (b[1] - a[1]) * k) * Math.PI / 180; walk.pitch = a[2] + (b[2] - a[2]) * k;
        pose = cam => { if (Math.abs(cam.fov - (g.fov || 62)) > 1e-4) { cam.fov = g.fov || 62; cam.updateProjectionMatrix(); } };
      }
    }
    if (sc.cam) pose = cam => sc.cam(t, cam, H);
    else if (path && !pose) {
      const k = path(t);
      if (st.mode === 'walk') { walk.pos.x = k.p.x; walk.pos.z = k.p.z; walk.yaw = Math.atan2(k.l.x - k.p.x, -(k.l.z - k.p.z)); }
      pose = cam => { const q = path(t); cam.position.copy(q.p); look.copy(q.l); cam.lookAt(look); if (Math.abs(cam.fov - q.fov) > 1e-4) { cam.fov = q.fov; cam.updateProjectionMatrix(); } };
    }
    if (sc.mode === 'card') return;
    cullUnlit();
    const base = pose; film.step(dt, cam => { if (base) base(cam); if (nudge) cam.position.x += nudge; if (jit) cam.setViewOffset(W, Hh, jit[0], jit[1], W, Hh); }, draw);
  }
  function overlay(sc, t, W, Hh) {
    const c = cx; c.setTransform(W / 1920, 0, 0, W / 1920, 0, 0);
    if (sc.mode === 'card') { c.fillStyle = '#060607'; c.fillRect(0, 0, 1920, 1080); }
    if (sc.draw) sc.draw(c, t, { GOLD, INK, smooth, clamp, track, trackW, project: w => project(w) });
    if (sc.markers) drawMarkers(c, sc.markers, t);
    if (sc.caption) for (const cap of [].concat(sc.caption)) drawCaption(c, cap, t);
    if (sc.clock) { const a = smooth(sc.clock.at, sc.clock.at + 0.6, t) * (1 - smooth(sc.clock.until - 0.6, sc.clock.until, t)); drawClock(c, st.hour, a, sc.clock.range); }
    const fi = sc.fadeIn ?? 0, fo = sc.fadeOut ?? 0, black = Math.max(fi ? 1 - smooth(0, fi, t) : 0, fo ? smooth(sc.dur - fo, sc.dur, t) : 0);
    if (black > 0.003) { c.globalAlpha = black; c.fillStyle = '#000'; c.fillRect(0, 0, 1920, 1080); c.globalAlpha = 1; }
    c.setTransform(1, 0, 0, 1, 0, 0);
  }
  function compose(sc, t, W, Hh) {
    if (sc.mode !== 'card') cx.drawImage(renderer.domElement, 0, 0, W, Hh);
    overlay(sc, t, W, Hh);
  }
  const accumulate = (j, W, Hh) => { cx.globalAlpha = 1 / (j + 1); cx.drawImage(renderer.domElement, 0, 0, W, Hh); cx.globalAlpha = 1; };
  async function prepare(W, Hh, quality = 'best') {
    await document.fonts.load('600 40px "Barlow Condensed"'); await document.fonts.load('500 20px Barlow');
    document.querySelector('#loading')?.remove();
    try { app.setPower(quality); } catch (e) { /* preset name differs: keep the current one */ }
    await site.userData.natureReady; await site.userData.loadVehicles(); site.userData.setDetail(false); await sleep(400);
    patch(); film.begin(W, Hh, 4096); film.setBare(true); st.labels = false; document.body.classList.add('filming');
    comp = document.createElement('canvas'); comp.width = W; comp.height = Hh; cx = comp.getContext('2d', { alpha: false });
  }
  const pick = ids => (ids && ids.length ? ids.map(id => { const s = SHOTS.find(x => x.id === id); if (!s) throw new Error('no scene ' + id); return s; }) : SHOTS);

  // Record scenes to film/<name>.h264 (raw H.264; the sound cues go to film/<name>.events.json).
  async function run({ scenes, name = 'film', w = 3840, h = 2160, fps = 60, bitrate = 80e6, from = 0, to = 1e9, codec = 'avc1.640034', ss = 4, shutter = 0.5 } = {}) {
    if (status.state === 'running') throw new Error('already running');
    Object.assign(status, { state: 'running', frame: 0, error: null, bytes: 0, log: [], name });
    try {
      const list = pick(scenes); await prepare(w, h);
      const post = (op, body, n = name + '.h264') => fetch(`/__film/${op}?name=${encodeURIComponent(n)}`, { method: 'POST', body }).then(r => { if (!r.ok) throw new Error('upload failed ' + r.status); });
      await post('reset', '');
      let pending = [], encErr = null;
      const enc = new VideoEncoder({ output: ch => { const b = new Uint8Array(ch.byteLength); ch.copyTo(b); pending.push(b); status.bytes += b.length; }, error: e => { encErr = e; } });
      enc.configure({ codec, width: w, height: h, framerate: fps, bitrate, bitrateMode: 'variable', hardwareAcceleration: 'prefer-hardware', latencyMode: 'quality', avc: { format: 'annexb' } });
      const flush = async () => { if (!pending.length) return; const blob = new Blob(pending); pending = []; await post('append', blob); };
      const total = list.reduce((a, s) => a + Math.round(s.dur * fps), 0); status.total = total;
      const t0 = realNow(); let n = 0, base = 0; sfxLog = []; const marks = [];
      for (const sc of list) {
        const frames = Math.round(sc.dur * fps); status.time = base / fps; enter(sc, w, h); marks.push({ id: sc.id, at: base / fps, dur: sc.dur });
        for (let i = 0; i < frames; i++, n++) {
          const t = i / fps, g = (base + i) / fps; status.time = g;
          const inRange = g >= from && g < to, K = inRange && sc.mode !== 'card' ? ss : 1, sub = shutter / (fps * K), jit = JIT[K] || JIT[1];
          for (let j = 0; j < K; j++) {
            const dj = j ? sub : 1 / fps - (K - 1) * sub; vms += dj * 1000; tickTimers();
            frameOf(sc, t + j * sub, dj, inRange, jit[j], w, h);
            if (inRange && sc.mode !== 'card') accumulate(j, w, h);
          }
          if (inRange) {
            overlay(sc, t, w, h);
            const vf = new VideoFrame(comp, { timestamp: Math.round(n * 1e6 / fps), duration: Math.round(1e6 / fps) });
            enc.encode(vf, { keyFrame: n % (fps * 2) === 0 }); vf.close();
            while (enc.encodeQueueSize > 6) await sleep(2);
            if (encErr) throw encErr;
          }
          status.frame = n + 1; const el = (realNow() - t0) / 1000; status.fps = +(status.frame / el).toFixed(2); status.eta = Math.round((total - status.frame) / Math.max(0.01, status.frame / el));
          if (n % 30 === 29) await flush();
          await yieldTask();
          if (status.state === 'stopping' || g >= to) break;
        }
        base += frames; if (status.state === 'stopping' || base / fps >= to) break;
      }
      await enc.flush(); await flush(); enc.close(); camera.clearViewOffset();
      await post('reset', '', name + '.events.json'); await post('append', JSON.stringify({ fps, w, h, scenes: marks, events: sfxLog, frames: status.frame }), name + '.events.json');
      status.state = 'done'; status.seconds = Math.round((realNow() - t0) / 1000);
    } catch (e) { status.state = 'error'; status.error = String(e && e.stack || e); }
    unpatch();
    return status;
  }

  // Contact sheet: draw chosen moments of one scene small and tile them on the page, to check framing before recording.
  async function stills(id, times, { w = 960, h = 540, cols = 3, save = null } = {}) {
    const sc = pick([id])[0]; await prepare(w, h, 'best'); enter(sc, w, h);
    const fps = 30, last = Math.max(...times), want = new Set(times.map(t => Math.round(t * fps)));
    let wrap = document.querySelector('#sheet'); if (wrap) wrap.remove();
    wrap = document.createElement('div'); wrap.id = 'sheet'; wrap.style.cssText = `position:fixed;inset:0;z-index:999;background:#111;display:grid;grid-template-columns:repeat(${cols},1fr);gap:4px;padding:4px;align-content:start`;
    document.body.appendChild(wrap);
    for (let i = 0; i <= Math.round(last * fps); i++) {
      const t = i / fps, hit = want.has(i); status.time = t; vms += 1000 / fps; tickTimers();
      if (hit) { film.probe(); for (let k = 0; k < 3; k++) frameOf(sc, t, 0, true); }
      frameOf(sc, t, 1 / fps, hit);
      if (hit) {
        compose(sc, t, w, h);
        if (save) { const blob = await new Promise(r => comp.toBlob(r, 'image/jpeg', 0.9)); await fetch(`/__film/reset?name=${save}_${String(Math.round(t * 10)).padStart(4, '0')}.jpg`, { method: 'POST', body: blob }); }
        const im = new Image(); im.src = comp.toDataURL('image/jpeg', 0.86); im.style.cssText = 'width:100%;display:block'; im.title = t.toFixed(1);
        const box = document.createElement('div'); box.style.cssText = 'position:relative'; box.appendChild(im);
        const tag = document.createElement('span'); tag.textContent = t.toFixed(1) + 's'; tag.style.cssText = 'position:absolute;left:6px;top:4px;font:600 13px sans-serif;color:#fff;background:#000a;padding:1px 5px;border-radius:3px'; box.appendChild(tag); wrap.appendChild(box);
      }
      if (i % 20 === 0) await yieldTask();
    }
    unpatch();
    return { scene: id, dur: sc.dur, log: status.log };
  }

  // Walk a scene's path without drawing and list where it passes through walls, furniture or parked vehicles.
  async function validate(id, step = 0.1) {
    const sc = pick([id])[0]; await prepare(640, 360); enter(sc, 640, 360); const bad = []; let run = null;
    for (let i = 0; i <= Math.round(sc.dur / step); i++) {
      const t = i * step; status.time = t; vms += step * 1000; tickTimers(); frameOf(sc, t, step, false);
      const g = walk.zone === 'ground', x = walk.pos.x / FT - (g ? 0 : env.FLAT_ORIGIN.x), z = walk.pos.z / FT - (g ? 0 : env.FLAT_ORIGIN.z);
      if (st.mode === 'walk' && app.blocked(walk.pos.x, walk.pos.z)) { if (!run) { run = { from: +t.toFixed(1), at: [+x.toFixed(1), +z.toFixed(1)], zone: walk.zone }; bad.push(run); } run.to = +t.toFixed(1); run.end = [+x.toFixed(1), +z.toFixed(1)]; } else run = null;
    }
    unpatch(); return { scene: id, blocked: bad, log: status.log };
  }
  // Render the kept sound cues of a recording to film/<name>.sfx.wav (48 kHz stereo, 16-bit).
  async function sfx(name = 'film', keepOne, keepLoop) {
    const meta = await (await fetch(`/film/${name}.events.json?${Date.now()}`)).json(), fps = meta.fps, dur = meta.frames / fps + 1;
    const ev = [], seen = {};
    for (const e of meta.events) {
      if (e.kind) { if (keepOne[e.kind] != null) { ev.push({ t: e.t, kind: e.kind, gain: keepOne[e.kind] }); seen[e.kind] = (seen[e.kind] || 0) + 1; } else seen['-' + e.kind] = (seen['-' + e.kind] || 0) + 1; }
      else if (e.loop) { if (keepLoop[e.key] != null) { ev.push({ t: e.t, loop: e.loop, name: e.key, on: e.on, gain: keepLoop[e.key] * (e.vol || 1) }); seen[e.key] = (seen[e.key] || 0) + 1; } else seen['-' + e.key] = (seen['-' + e.key] || 0) + 1; }
    }
    const buf = await realSFX.renderOffline(ev, dur), n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1), out = new DataView(new ArrayBuffer(44 + n * 4));
    const w = (o, str) => { for (let i = 0; i < str.length; i++) out.setUint8(o + i, str.charCodeAt(i)); };
    w(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); w(8, 'WAVEfmt '); out.setUint32(16, 16, true); out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, buf.sampleRate, true); out.setUint32(28, buf.sampleRate * 4, true); out.setUint16(32, 4, true); out.setUint16(34, 16, true); w(36, 'data'); out.setUint32(40, n * 4, true);
    let peak = 0; for (let i = 0; i < n; i++) { const l = Math.max(-1, Math.min(1, L[i])), r = Math.max(-1, Math.min(1, R[i])); peak = Math.max(peak, Math.abs(l), Math.abs(r)); out.setInt16(44 + i * 4, l * 32767, true); out.setInt16(46 + i * 4, r * 32767, true); }
    await fetch(`/__film/reset?name=${name}.sfx.wav`, { method: 'POST', body: out.buffer });
    return { seconds: +dur.toFixed(1), events: ev.length, peak: +peak.toFixed(3), seen };
  }
  // Surfaces that share a plane flicker on screen as the camera moves. Find them: draw the same instant twice with the
  // camera moved by a hair (far too little to shift any edge) and list the places where the picture still changes.
  async function scan(ids, step = 1.5, thr = 46) {
    const W = 1920, Hh = 1080; await prepare(W, Hh); const found = [];
    const grab = () => { cx.drawImage(renderer.domElement, 0, 0, W, Hh); return cx.getImageData(0, 0, W, Hh).data; };
    for (const sc of pick(ids)) {
      enter(sc, W, Hh); if (sc.mode === 'card') continue;
      const fps = 30, every = Math.round(step * fps);
      for (let i = 0; i <= Math.round(sc.dur * fps); i++) {
        const t = i / fps; status.time = t; vms += 1000 / fps; tickTimers(); frameOf(sc, t, 1 / fps, false);
        if (i % every !== every - 1) continue;
        for (let k = 0; k < 3; k++) frameOf(sc, t, 0, true);                       // let reflections settle first
        const A = grab().slice(); nudge = 0.00003; frameOf(sc, t, 0, true); nudge = 0; const B = grab().slice(); frameOf(sc, t, 0, true); const A2 = grab();
        let n = 0, sx = 0, sy = 0, x0 = W, x1 = 0, y0 = Hh, y1 = 0; const hit = [];
        for (let p = 0, q = 0; p < A.length; p += 4, q++) {
          const d = Math.max(Math.abs(A[p] - B[p]), Math.abs(A[p + 1] - B[p + 1]), Math.abs(A[p + 2] - B[p + 2])); if (d <= thr) continue;
          const same = Math.max(Math.abs(A[p] - A2[p]), Math.abs(A[p + 1] - A2[p + 1]), Math.abs(A[p + 2] - A2[p + 2])); if (same > 10) continue;      // changes by itself (water, flame, screen): not a fight
          const x = q % W, y = (q / W) | 0; n++; sx += x; sy += y; hit.push(q); if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
        }
        if (n > 150) {
          found.push({ scene: sc.id, t: +t.toFixed(1), n, at: [Math.round(sx / n), Math.round(sy / n)], box: [x0, y0, x1, y1] });
          const im = cx.getImageData(0, 0, W, Hh), D = im.data; for (const q of hit) for (const o of [0, 1, -1, W, -W]) { const p = (q + o) * 4; if (p >= 0 && p < D.length) { D[p] = 255; D[p + 1] = 0; D[p + 2] = 255; } }
          cx.putImageData(im, 0, 0); cx.strokeStyle = '#0f0'; cx.lineWidth = 3; cx.strokeRect(x0 - 12, y0 - 12, x1 - x0 + 24, y1 - y0 + 24);
          const blob = await new Promise(r => comp.toBlob(r, 'image/jpeg', 0.8)); await fetch(`/__film/reset?name=scan_${sc.id}_${String(Math.round(t * 10)).padStart(4, '0')}.jpg`, { method: 'POST', body: blob });
        }
        if (i % 60 === 0) await yieldTask();
      }
    }
    unpatch(); found.sort((a, b) => b.n - a.n); return found;
  }
  window.__film = { run, stills, validate, sfx, scan, status, sleep, SHOTS, H, stop: () => { if (status.state === 'running') status.state = 'stopping'; }, list: () => SHOTS.map(s => ({ id: s.id, dur: s.dur })), total: () => SHOTS.reduce((a, s) => a + s.dur, 0) };
  document.documentElement.dataset.film = 'ready';
}
