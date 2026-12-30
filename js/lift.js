// A lift you walk into. The same cabin is built at each served landing; riding swaps you between them while the
// doors are shut, so the trip reads as one continuous ride. Dimensions in feet, cabin origin = front plane, door centre.
import * as THREE from 'three';
import { Batch, FT, interactive, tween, cancelTween, clamp, lerp, smooth } from './core.js';

export const CAB = { depth: 6.45, half: 3.0, door: 1.65, doorH: 7, inner: 2.85, ceil: 8 };
const FLOORS = ['G', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'];

let MATS = null, DISPLAY = null;
function materials() {
  if (MATS) return MATS;
  const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  // brushed stainless: fine vertical grain
  const [bc, bx] = cv(256, 256); bx.fillStyle = '#b9bcc0'; bx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 900; i++) { const v = 150 + Math.random() * 80 | 0; bx.fillStyle = `rgba(${v},${v},${v + 3},0.22)`; bx.fillRect(Math.random() * 256, 0, 1, 256); }
  const brushed = new THREE.CanvasTexture(bc); brushed.wrapS = brushed.wrapT = THREE.RepeatWrapping; brushed.repeat.set(1.4, 1); brushed.colorSpace = THREE.SRGBColorSpace;
  // dark speckled stone floor
  const [fc, fx] = cv(256, 256); fx.fillStyle = '#2b2d31'; fx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 2600; i++) { const v = 30 + Math.random() * 120 | 0; fx.fillStyle = `rgba(${v},${v},${v},${0.15 + Math.random() * 0.5})`; fx.fillRect(Math.random() * 256, Math.random() * 256, 1 + Math.random() * 1.6, 1 + Math.random() * 1.6); }
  const stone = new THREE.CanvasTexture(fc); stone.wrapS = stone.wrapT = THREE.RepeatWrapping; stone.repeat.set(1.6, 1.6); stone.colorSpace = THREE.SRGBColorSpace;
  // button legends
  const [lc, lx] = cv(512, 512); lx.textAlign = 'center'; lx.textBaseline = 'middle'; lx.fillStyle = '#f4f4f0';
  const legends = [...FLOORS, '◀▶', '▶◀'];
  legends.forEach((s, i) => { lx.font = `600 ${s.length > 1 ? 58 : 72}px "Barlow Condensed", Arial, sans-serif`; lx.fillText(s, (i % 4) * 128 + 64, Math.floor(i / 4) * 128 + 68); });
  const legend = new THREE.CanvasTexture(lc); legend.colorSpace = THREE.SRGBColorSpace; legend.anisotropy = 4;
  const S = o => new THREE.MeshStandardMaterial(o);
  MATS = {
    steel: S({ map: brushed, color: '#d4d7da', metalness: 1, roughness: 0.4, envMapIntensity: 0.6 }),
    door: S({ map: brushed, color: '#c6c9cd', metalness: 1, roughness: 0.34, envMapIntensity: 0.7 }),
    mirror: S({ color: '#eef2f3', metalness: 1, roughness: 0.03, envMapIntensity: 1.1 }),
    floor: S({ map: stone, roughness: 0.28, metalness: 0.05, envMapIntensity: 0.3 }),
    ceil: S({ color: '#e7e6e2', roughness: 0.85, envMapIntensity: 0.1 }),
    dark: S({ color: '#17181b', roughness: 0.5, metalness: 0.4, envMapIntensity: 0.3 }),
    glass: S({ color: '#0b0c0f', roughness: 0.12, metalness: 0.7, envMapIntensity: 0.6 }),
    rail: S({ color: '#e3e5e7', metalness: 1, roughness: 0.18, envMapIntensity: 0.9 }),
    lamp: new THREE.MeshBasicMaterial({ color: new THREE.Color(2.3, 2.3, 2.2) }),
    legend, legends,
  };
  return MATS;
}
// one position display shared by every landing and both cabins: there is only one lift car
function display() {
  if (DISPLAY) return DISPLAY;
  const c = document.createElement('canvas'); c.width = 256; c.height = 128;
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  const set = (label, dir) => {
    const x = c.getContext('2d'); x.fillStyle = '#060607'; x.fillRect(0, 0, 256, 128);
    x.fillStyle = '#ffb13d'; x.shadowColor = '#ff8a1e'; x.shadowBlur = 14; x.textAlign = 'center'; x.textBaseline = 'middle';
    x.font = '700 92px "Barlow Condensed", Arial, sans-serif'; x.fillText(label, dir ? 160 : 128, 68);
    if (dir) { x.beginPath(); const u = dir > 0; x.moveTo(64, u ? 28 : 100); x.lineTo(96, u ? 78 : 50); x.lineTo(76, u ? 78 : 50); x.lineTo(76, u ? 100 : 28); x.lineTo(52, u ? 100 : 28); x.lineTo(52, u ? 78 : 50); x.lineTo(32, u ? 78 : 50); x.closePath(); x.fill(); }
    tex.needsUpdate = true;
  };
  set('G', 0);
  return (DISPLAY = { mat, set });
}

// Build one cabin. parent is in feet; (x0, y0, zc) = front plane, floor level, door centre. reveal = depth of the landing wall.
export function buildCabin(parent, { x0, y0, zc, reveal = 0.1, onButton, onDoor }) {
  const m = materials(), D = display(), g = new THREE.Group(); g.position.set(x0, y0, zc); parent.add(g);
  const b = new Batch(FT), { depth, half, door, doorH, inner, ceil } = CAB, back = depth - 0.15;
  b.box(m.floor, 0.1, back, -0.05, 0.04, -inner, inner);
  b.box(m.steel, -reveal - 0.02, 0.24, -0.02, 0.045, -door, door);                                   // sill
  b.box(m.steel, back, depth, 0, ceil, -half, half);                                                 // back wall
  b.box(m.steel, 0.1, depth, 0, ceil, -half, -inner); b.box(m.steel, 0.1, depth, 0, ceil, inner, half);
  b.box(m.steel, 0.1, 0.22, 0, ceil, -inner, -door); b.box(m.steel, 0.1, 0.22, 0, ceil, door, inner); b.box(m.steel, 0.1, 0.22, doorH, ceil, -door, door);
  b.box(m.ceil, 0.1, back, ceil, ceil + 0.15, -inner, inner);
  for (const z of [-1.4, 1.4]) b.box({ ny: m.lamp, all: m.ceil }, 1.1, back - 1.0, ceil - 0.04, ceil, z - 0.55, z + 0.55);   // lit ceiling panels
  b.box(m.mirror, back - 0.03, back, 3.3, 7.3, -2.3, 2.3);                                           // mirror on the back wall
  b.box(m.dark, 0.22, back, 0.04, 0.38, -inner, -inner + 0.03); b.box(m.dark, 0.22, back, 0.04, 0.38, inner - 0.03, inner); b.box(m.dark, back - 0.03, back, 0.04, 0.38, -inner, inner);   // kick plates
  for (const x of [2.25, 4.3]) for (const z of [-inner, inner - 0.012]) b.box(m.dark, x, x + 0.03, 0.38, ceil, z, z + 0.012);   // panel joints
  // landing-side reveal
  b.box(m.steel, -reveal - 0.02, 0.02, 0, doorH, -door - 0.1, -door); b.box(m.steel, -reveal - 0.02, 0.02, 0, doorH, door, door + 0.1); b.box(m.steel, -reveal - 0.02, 0.02, doorH, doorH + 0.1, -door - 0.1, door + 0.1);
  // handrails on three sides
  const I = new THREE.Matrix4(), rail = (len, x, z, alongX) => { const c = new THREE.CylinderGeometry(0.065, 0.065, len, 10); c.rotateZ(Math.PI / 2); if (!alongX) c.rotateY(Math.PI / 2); c.translate(x, 3.05, z); b.geo(m.rail, c, I); };
  rail(4.3, 3.9, -inner + 0.22, true); rail(4.3, 3.9, inner - 0.22, true); rail(4.6, back - 0.25, 0, false);
  for (const [x, z] of [[2.0, -inner + 0.11], [5.6, -inner + 0.11], [2.0, inner - 0.11], [5.6, inner - 0.11]]) b.box(m.rail, x, x + 0.08, 3.0, 3.1, z - 0.11, z + 0.11);
  // car operating panel on the left wall as you walk in
  const px0 = 0.75, px1 = 1.85, pz = -inner;
  b.box(m.glass, px0, px1, 2.7, 6.45, pz, pz + 0.05);
  for (const mesh of b.build(g)) { mesh.castShadow = false; }
  const plane = (w, h, mat, x, y, z, ry) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat); p.position.set(x, y, z); p.rotation.y = ry; g.add(p); return p; };
  plane(0.8, 0.4, D.mat, (px0 + px1) / 2, 6.1, pz + 0.056, 0);                                        // floor display inside
  plane(0.9, 0.45, D.mat, -reveal - 0.03, doorH + 0.55, 0, -Math.PI / 2);                             // and over the landing door
  const lit = new Map(), cap = new THREE.CylinderGeometry(0.1, 0.1, 0.035, 20); cap.rotateX(Math.PI / 2);
  const ring = new THREE.CylinderGeometry(0.125, 0.125, 0.02, 24); ring.rotateX(Math.PI / 2);
  const button = (label, x, y, name, hint) => {
    const bg = new THREE.Group(); bg.position.set(x, y, pz + 0.05); g.add(bg);
    const rm = new THREE.MeshBasicMaterial({ color: '#3b3e44' }), i = m.legends.indexOf(label), u0 = (i % 4) / 4, v0 = 1 - Math.floor(i / 4) / 4 - 0.25;
    bg.add(new THREE.Mesh(ring, rm)); const c = new THREE.Mesh(cap, m.rail); c.position.z = 0.02; bg.add(c);
    const pg = new THREE.PlaneGeometry(0.15, 0.15), uv = pg.attributes.uv; for (let k = 0; k < 4; k++) uv.setXY(k, u0 + uv.getX(k) * 0.25, v0 + uv.getY(k) * 0.25);
    const lp = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: m.legend, transparent: true, color: '#1c1d20' })); lp.position.z = 0.04; lp.renderOrder = 3; bg.add(lp);
    lit.set(label, rm); bg.userData.keep = true;
    interactive(bg, { name, hint, noCard: true, click: () => onButton(label) });
  };
  FLOORS.forEach((f, i) => button(f, px0 + 0.32 + (i % 2) * 0.46, 3.72 + Math.floor(i / 2) * 0.3,
    f === 'G' ? 'Lift button · Ground floor' : `Lift button · Floor ${f}`, f === 'G' || f === '11' ? 'Press to ride' : 'This model serves the ground floor and the 11th'));
  button('◀▶', px0 + 0.32, 3.2, 'Lift button · Open doors', 'Opens the doors'); button('▶◀', px0 + 0.78, 3.2, 'Lift button · Close doors', 'Closes the doors');
  // centre-opening doors
  const dg = new THREE.BoxGeometry(0.08, doorH, door), leaves = [-1, 1].map(s => { const d = new THREE.Mesh(dg, m.door); d.position.set(0.06, doorH / 2, s * door / 2); d.userData.keep = true; d.userData.s = s; g.add(d); return d; });
  const dz = new THREE.Group(); g.add(dz);
  interactive(dz, { name: 'Lift doors', hint: 'Click to open or close', noCard: true, click: () => onDoor() }); for (const d of leaves) dz.add(d);
  const lamp = new THREE.PointLight('#f3f5ff', 2.6, 4.2, 2); lamp.position.set(3.2, ceil - 0.9, 0); lamp.userData.always = true; g.add(lamp);
  return {
    group: g, k: 0,
    setDoors(k) { this.k = k; for (const d of leaves) d.position.z = d.userData.s * (door / 2 + k * (door - 0.06)); },
    light(label, on) { const rm = lit.get(label); if (rm) rm.color.set(on ? '#ffb347' : '#3b3e44'); },
  };
}

// The controller. cabins = { G, 11 }; host supplies where the walker is and how to move them.
//   host.local() → { lvl, x, dz } in cabin coordinates for the level the walker is on (lvl null if not walking)
//   host.swap(lvl) moves the walker to the same spot in the other cabin; host.say(html); host.sfx; host.shake(amp); host.relight()
export function liftSystem(cabins, host) {
  const D = display(), st = { car: 'G', moving: false, openedAt: 0, tw: null, riding: false };
  const here = () => host.local(), cab = l => cabins[l];
  const inCabin = (p, pad = 0) => p.lvl && p.x > 0.2 - pad && p.x < CAB.depth - 0.2 && Math.abs(p.dz) < CAB.inner;
  const inDoorway = p => p.lvl && p.x > -1.1 && p.x < 1.0 && Math.abs(p.dz) < CAB.door + 0.3;
  const label = l => (l === 'G' ? 'G' : '11'), idx = l => (l === 'G' ? 0 : 11);
  function slide(lvl, to, done) {
    const c = cab(lvl), from = c.k; if (Math.abs(from - to) < 0.01) { if (done) done(); return; }
    // already sliding this door the same way: keep that motion going (restarting it every tick stalls it) and just queue the callback
    if (st.busy && st.busyLvl === lvl && st.busyTo === to) { if (done) { const prev = st.cb; st.cb = () => { if (prev) prev(); done(); }; } return; }
    cancelTween(st.tw); host.sfx.one(to > from ? 'slideOpen' : 'slideClose');
    st.busy = true; st.busyLvl = lvl; st.busyTo = to; st.cb = done || null;
    if (to > 0.5) st.openedAt = performance.now();   // the hold-open time counts from the moment the doors start to part
    st.tw = tween({ dur: 1.25 * Math.abs(to - from), update: t => { c.setDoors(lerp(from, to, t)); host.relight(); }, done: () => { st.busy = false; if (to > 0.5) st.openedAt = performance.now(); const cb = st.cb; st.cb = null; if (cb) cb(); } });
  }
  function open() { if (!st.moving) slide(st.car, 1); }
  function close(done) {
    if (inDoorway(here()) && here().lvl === st.car) { host.say('Step clear of the doors.'); return; }
    slide(st.car, 0, done);
  }
  function run(target) {
    if (st.moving || target === st.car) return;
    const p = here(), rider = p.lvl === st.car && inCabin(p), from = idx(st.car), to = idx(target), dir = Math.sign(to - from), dur = rider ? 6.2 : 2.6;
    st.moving = true; st.riding = rider; let swapped = false, shown = -1;
    host.sfx.loop('lift', 'lift', true, null, rider ? 1 : 0.35);
    if (rider) host.say(`Going ${dir > 0 ? 'up to the 11th floor' : 'down to the ground floor'}.`);
    tween({ dur, e: t => t, update: t => {
      const s = smooth(0.04, 0.96, t), f = Math.round(lerp(from, to, s));
      if (f !== shown) { shown = f; D.set(FLOORS[f], dir); if (rider && f !== from && f !== to) host.sfx.one('liftPass'); }
      if (rider) {
        const a = smooth(0, 0.07, t) * (1 - smooth(0.07, 0.2, t)), z = smooth(0.8, 0.93, t) * (1 - smooth(0.93, 1, t));   // you sink as it pulls away, lift as it stops
        host.shake(0.0012 + 0.003 * Math.sin(Math.PI * t), dir * 0.035 * (z - a));
        if (!swapped && t >= 0.5) { swapped = true; host.swap(target); }
      }
    }, done: () => {
      st.car = target; st.moving = false; st.riding = false; host.shake(0, 0); host.sfx.loop('lift', 'lift', false); host.sfx.one('liftDing');
      D.set(label(target), 0); for (const l of ['G', '11']) for (const f of FLOORS) cab(l).light(f, false);
      slide(target, 1); if (rider) host.say(target === 'G' ? 'Ground floor. Step out into the lobby.' : '11th floor. Your flat, C-1103, is ahead on the right.');
    } });
  }
  return {
    st, cabins,
    doorK: l => cab(l).k,
    // a landing call button or a click on the landing doors
    call(lvl) {
      if (st.moving) return;
      if (st.car === lvl) { if (cab(lvl).k > 0.5 && !inCabin(here())) close(); else { open(); host.say('Walk in and press <b>' + (lvl === 'G' ? '11' : 'G') + '</b> on the panel to your left.'); } }
      else { host.say('The lift is on its way.'); slide(st.car, 0, () => run(lvl)); }
    },
    press(f) {
      const p = here(); if (st.moving) return;
      if (f === '◀▶') { open(); return; }
      if (f === '▶◀') { close(); return; }
      const lvl = f === 'G' ? 'G' : f === '11' ? '11' : null;
      host.sfx.one('liftBtn');
      if (!lvl) { cab(st.car).light(f, true); setTimeout(() => { cab(st.car).light(f, false); host.kick(); }, 700); host.say('Only the ground floor and the 11th are modelled, so this lift stops at <b>G</b> and <b>11</b>.'); return; }
      if (lvl === st.car) { open(); return; }
      for (const l of ['G', '11']) cab(l).light(f, true);
      close(() => run(lvl));
      if (p.lvl === st.car && inDoorway(p) && !inCabin(p, -0.6)) for (const l of ['G', '11']) cab(l).light(f, false);
    },
    // how enclosed the walker is, 0 (outside) to 1 (inside with the doors shut); used to dim daylight in the ground-floor cabin
    enclosed() { const p = here(); if (!p.lvl || !inCabin(p, 0.4)) return 0; return smooth(0.1, 2.2, p.x) * (1 - 0.55 * cab(p.lvl).k); },
    tick() {
      if (st.moving) return true;
      const c = cab(st.car);
      if (c.k > 0.99 && performance.now() - st.openedAt > 9000) { const p = here(); if (!(p.lvl === st.car && (inCabin(p, 0.5) || inDoorway(p)))) slide(st.car, 0); }
      return false;
    },
    blocked: lvl => cab(lvl).k < 0.85,
  };
}
