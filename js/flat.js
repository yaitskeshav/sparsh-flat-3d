// Flat C-1103: the shell (slabs, walls, doors, windows, planters, ceilings, light fittings).
// All coordinates are FEET, taken from the prospectus unit plan for Buildings A & C, unit 03:
//   x runs east, z runs south, y is up. Origin = north-west corner of the unit's bounding box.
// The group is scaled by 0.3048 so the rest of the scene stays in metres.
import * as THREE from 'three';
import { signTexture } from './tex.js';
import { FT, Batch, box, rbox, cyl, sph, grp, bake, tween, cancelTween, lerp, interactive, collider, IA, BUS, rng } from './core.js';
import { buildCabin } from './lift.js';
export const LIFT_GATE = { blocked: () => true };

export const CEIL = 9.5, FLOOR_H = 10, DOOR_H = 7, WIN_H = 7.5;

/* ---------- rooms (dimensions exactly as printed in the prospectus) ---------- */
export const ROOMS = [
  { id: 'living', name: 'Living Room', dim: `10'0" × 20'6"`, r: [10.82, 4.44, 20.82, 24.95], view: [15.8, 8.6, 180], face: 'South', note: 'Full-height sliding glass onto a 2 ft standing balcony. Looks across the 30 ft approach road to Tower B.' },
  { id: 'kitchen', name: 'Kitchen & Dining', dim: `8'10" × 16'0"`, r: [20.82, 4.74, 29.63, 20.77], view: [21.6, 14.6, 75], face: 'Open to living', note: 'Open plan with an L-shaped granite platform. A service window and doorway lead to the wash area on the south.' },
  { id: 'bedSE', name: 'Master Bedroom', dim: `12'0" × 10'0"`, r: [30.05, 10.77, 42.05, 20.77], view: [31.6, 19.6, 50], face: 'East', note: 'Morning sun through the east glazing. Attached toilet, wardrobe niche and the corner balcony.' },
  { id: 'bedNE', name: 'Bedroom 2', dim: `12'0" × 10'0"`, r: [30.05, 0.38, 42.05, 10.38], view: [31.4, 9.0, 55], face: 'East', note: 'East glazing onto a 2 ft standing balcony over the 45 m road, wardrobe niche and an attached toilet.' },
  { id: 'bedW', name: 'Bedroom 3', dim: `10'0" × 12'0"`, r: [0.4, 12.82, 10.4, 24.95], view: [9.2, 14.4, 215], face: 'South', note: 'South glazing onto a 2 ft standing balcony, built-in wardrobe niche. Uses the common toilet across the passage.' },
  { id: 'toiS', name: 'Master Toilet', dim: `7'6" × 3'9"`, r: [30.05, 21.2, 37.56, 24.95], view: [36.6, 22.1, 262], face: 'Duct vent', note: 'Attached to the master bedroom. Ventilates into the service duct.' },
  { id: 'toiN', name: 'Attached Toilet', dim: `6'10" × 4'0"`, r: [22.87, 0.38, 29.63, 4.36], view: [28.8, 3.3, 285], face: 'North vent', note: 'Attached to Bedroom 2. High vent window on the north wall.' },
  { id: 'toiC', name: 'Common Toilet', dim: `6'8" × 4'0"`, r: [0.4, 8.46, 7.05, 12.49], view: [6.3, 11.6, 285], face: 'Duct vent', note: 'The prospectus draws an Indian pan here; it is shown with a wall-hung WC to match the other two. Wash basin sits outside in the passage.' },
  { id: 'wash', name: 'Wash Area', dim: `8'5" × 4'0"`, r: [21.2, 21.2, 29.63, 25.1], view: [22.4, 22.7, 100], face: 'South, open', note: 'Semi-open utility balcony for the washing machine and drying.' },
  { id: 'balcony', name: 'Balcony', dim: `4'7" × 4'0"`, r: [37.95, 21.2, 42.45, 25.3], view: [39.2, 22.3, 135], face: 'South-east corner', note: 'Corner balcony, continuous with the 2 ft ledges on its east and south sides (marked F.B. on the plan).' },
  { id: 'foyer', name: 'Foyer', dim: 'Entrance', r: [7.54, 4.44, 10.82, 8.08], view: [8.2, 6.3, 95], face: 'Opens west to lift lobby', note: 'Main door opens from the lift passage.' },
];
export const roomAt = (x, z) => ROOMS.find(r => x >= r.r[0] && x <= r.r[2] && z >= r.r[1] && z <= r.r[3]);

/* ---------- devices: anything that can be switched ---------- */
export const DEV = {};
export const devListeners = new Set();
export const ANIM = [];                 // per-frame callbacks (dt, t) => boolean (true while animating)
export function device(id, name, room, kind = 'light') {
  return DEV[id] || (DEV[id] = { id, name, room, kind, on: false, k: 0, fx: [], tw: null });
}
export function setDev(id, on, instant = false) {
  const d = DEV[id]; if (!d) return;
  on = !!on; if (d.on === on) return;
  d.on = on; cancelTween(d.tw);
  const k0 = d.k, k1 = on ? 1 : 0;
  const apply = k => { d.k = k; for (const f of d.fx) f(k); IA.dirty = true; };
  if (instant) apply(k1); else d.tw = tween({ dur: 0.4, update: t => apply(lerp(k0, k1, t)) });
  for (const cb of devListeners) cb(d);
}
export const toggleDev = id => setDev(id, !DEV[id].on);

export const WINS = {};                 // sliding windows by id: { open: 0..1 }
export const DOORS = {};

export function buildFlat(M) {
  const flat = new THREE.Group(); flat.name = 'flat'; flat.scale.setScalar(FT);
  const ceil = new THREE.Group(); ceil.name = 'ceiling'; flat.add(ceil);
  const b = new Batch(FT), bc = new Batch(FT), H = CEIL;
  const shadowSpots = [];

  /* ----- slabs ----- */
  const slabRects = [[22.1, 0, 44.4, 25.3], [7.14, 3.67, 22.1, 25.3], [0, 8.08, 7.14, 25.3], [0, 25.3, 21.2, 27.2], [37.95, 25.3, 44.4, 27.2]];
  for (const [x0, z0, x1, z1] of slabRects) {
    b.box({ py: M.tile, all: M.slabGrey, ny: M.paintCeil }, x0, x1, -0.5, 0, z0, z1);
    bc.box({ ny: M.paintCeil, all: null }, x0, x1, H - 0.03, H + 0.05, z0, z1);
  }
  // invisible caster: keeps the sun out when the ceiling is lifted for the dollhouse view
  const proxyMat = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
  for (const [x0, z0, x1, z1] of [[-7.6, -13.8, 44.4, 27.2]]) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.3, z1 - z0), proxyMat);
    p.position.set((x0 + x1) / 2, H + 0.2, (z0 + z1) / 2); p.castShadow = true; p.userData.noPick = true; p.renderOrder = -5;
    flat.add(p);
  }

  /* ----- floor finishes laid over the tile ----- */
  const finish = (mat, x0, z0, x1, z1) => b.box({ py: mat, all: null }, x0, x1, -0.01, 0.026, z0, z1);
  finish(M.woodFloor, 0.4, 12.82, 10.4, 24.95); finish(M.woodFloor, 6.2, 24.95, 10.4, 26.92);
  finish(M.woodFloor, 30.05, 0.38, 42.05, 10.38); finish(M.woodFloor, 42.05, 6.28, 44.1, 10.38);
  finish(M.woodFloor, 30.05, 10.77, 42.05, 20.77); finish(M.woodFloor, 42.05, 10.77, 44.1, 14.95);
  finish(M.bathFloor, 22.87, 0.38, 29.63, 4.36); finish(M.bathFloor, 30.05, 21.2, 37.56, 24.95); finish(M.bathFloor, 0.4, 8.46, 7.05, 12.49);
  finish(M.washTile, 21.2, 21.2, 29.63, 25.3); finish(M.deck, 37.95, 21.2, 42.45, 25.3);

  /* ----- walls ----- */
  const P = M.paint, X = M.ext, BW = M.bathWall, BD = M.bathDark, K = M.core;
  // [axis, c0, c1, s0, s1, material on north/west face, material on south/east face, openings, end material]
  const walls = [
    ['x', 0, 0.38, 22.1, 30.05, X, BD, [{ s0: 24.6, s1: 26.6, h0: 6.3, h1: 7.8, vent: 1 }]],
    ['x', 0, 0.38, 30.05, 42.45, X, M.accentNE],
    ['y', 22.1, 22.87, 0.38, 4.36, X, BW],
    ['x', 3.67, 4.44, 7.14, 20.82, K, P],
    ['x', 3.67, 4.74, 20.82, 22.1, X, P],
    ['x', 4.36, 4.74, 22.1, 29.63, BW, P],
    ['y', 29.63, 30.05, 0.38, 4.74, BW, P, [{ s0: 1.9, s1: 4.2, h0: 0, h1: DOOR_H, door: 'toiN' }]],
    ['y', 29.63, 30.05, 4.74, 10.38, P, P, [{ s0: 7.5, s1: 10.3, h0: 0, h1: DOOR_H, door: 'bedNE' }]],
    ['y', 29.63, 30.05, 10.38, 20.77, P, P, [{ s0: 10.85, s1: 13.72, h0: 0, h1: DOOR_H, door: 'bedSE' }]],
    ['y', 29.63, 30.05, 20.77, 25.3, M.washTile, BW],
    ['y', 29.63, 30.05, 25.3, 27.2, X, X, null, X],
    ['x', 10.38, 10.77, 30.05, 44.1, P, M.accentSE],
    ['y', 42.05, 42.45, 0.38, 6.28, P, X, [{ s0: 0.5, s1: 5.85, h0: 0, h1: WIN_H, win: 'bedNE' }]],
    ['x', 5.9, 6.28, 42.45, 44.4, X, P, null, X],
    ['y', 44.1, 44.4, 6.28, 14.95, P, X],
    ['x', 14.95, 15.33, 42.45, 44.4, P, X, null, X],
    ['y', 42.05, 42.45, 14.95, 20.77, P, X, [{ s0: 15.4, s1: 20.7, h0: 0, h1: WIN_H, win: 'bedSE' }]],
    ['x', 20.77, 21.2, 30.05, 37.95, P, BW, [{ s0: 35.1, s1: 37.5, h0: 0, h1: DOOR_H, door: 'toiS' }]],
    ['x', 20.77, 21.2, 37.95, 42.45, P, X, [{ s0: 38.05, s1: 40.55, h0: 0, h1: DOOR_H, door: 'balcony' }], X],
    ['y', 37.56, 37.95, 21.2, 25.3, BW, X],
    ['y', 37.56, 37.95, 25.3, 27.2, X, X, null, X],
    ['x', 24.95, 25.3, 30.05, 37.56, BD, X, [{ s0: 30.4, s1: 32.4, h0: 6.3, h1: 7.8, vent: 1 }]],
    ['x', 26.9, 27.05, 30.05, 37.56, M.jali, M.jali],
    ['x', 20.77, 21.2, 21.2, 29.63, P, M.washTile, [{ s0: 21.2, s1: 23.64, h0: 0, h1: DOOR_H, door: 'wash' }, { s0: 27.0, s1: 29.2, h0: 3.6, h1: 6.9, win: 'kitchen' }]],
    ['y', 20.82, 21.2, 18.9, 20.77, P, P],
    ['y', 20.82, 21.2, 20.77, 25.3, P, M.washTile],
    ['y', 20.82, 21.2, 25.3, 27.2, X, X, null, X],
    ['x', 24.95, 25.3, 10.82, 20.82, P, X, [{ s0: 10.92, s1: 20.72, h0: 0, h1: WIN_H, win: 'living' }]],
    ['y', 10.4, 10.82, 12.49, 25.3, P, P],
    ['y', 10.4, 10.82, 25.3, 27.2, P, X, null, X],
    ['x', 24.95, 25.3, 0.4, 6.2, P, X, [{ s0: 0.5, s1: 5.72, h0: 0, h1: WIN_H, win: 'bedW' }]],
    ['y', 5.82, 6.2, 25.3, 27.2, X, P, null, X],
    ['x', 26.92, 27.2, 5.82, 10.82, P, X, null, X],
    ['y', 0, 0.4, 8.08, 12.49, K, BW],
    ['y', 0, 0.4, 12.49, 25.3, K, M.accentW],
    ['y', 0, 0.4, 25.3, 27.2, X, X, null, X],
    ['x', 8.08, 8.46, 0.4, 7.05, K, BD, [{ s0: 0.6, s1: 2.6, h0: 6.3, h1: 7.8, vent: 1 }]],
    ['x', 8.08, 8.46, 7.05, 10.82, P, P],
    ['y', 7.14, 7.54, 4.44, 8.08, K, P, [{ s0: 4.7, s1: 7.85, h0: 0, h1: DOOR_H, door: 'main' }]],
    ['y', 7.05, 7.44, 8.46, 12.49, BW, P, [{ s0: 10.0, s1: 12.4, h0: 0, h1: DOOR_H, door: 'toiC' }]],
    ['x', 12.49, 12.82, 0.4, 7.44, BW, P],
    ['x', 12.49, 12.82, 7.44, 10.4, P, P, [{ s0: 7.5, s1: 10.3, h0: 0, h1: DOOR_H, door: 'bedW' }]],
    // lift lobby outside the main door
    ['x', -13.76, -13.38, -7.54, 7.54, K, K],
    ['y', -7.54, -7.14, -13.38, 8.08, K, K, [{ s0: -8.9, s1: 3.9, h0: 0, h1: 8.6, arch: 1 }]],
    ['y', 7.14, 7.54, -13.38, -8.97, K, K],
    ['x', 8.08, 8.46, -7.54, 0, K, K],
  ];
  const painted = new Set([P, M.accentNE, M.accentSE, M.accentW, K]);
  for (const [a, c0, c1, s0, s1, n, p, open, endMat] of walls) {
    const pieces = [], ops = (open || []).slice().sort((u, v) => u.s0 - v.s0);
    let s = s0;
    for (const o of ops) {
      if (o.s0 > s) pieces.push([s, o.s0, 0, H]);
      if (o.h0 > 0) pieces.push([o.s0, o.s1, 0, o.h0]);
      if (o.h1 < H) pieces.push([o.s0, o.s1, o.h1, H]);
      s = o.s1;
      // an opening blocks walking unless it is an archway; door leaves add their own collider
      if (!o.arch && !o.door) { const shut = o.win && o.h0 === 0 ? () => !(WINS[o.win] && WINS[o.win].open > 0.6) : undefined; if (a === 'x') collider(o.s0, c0, o.s1, c1, shut); else collider(c0, o.s0, c1, o.s1, shut); }
    }
    if (s < s1) pieces.push([s, s1, 0, H]);
    const e = endMat || P;
    for (const [a0, a1, h0, h1] of pieces) {
      const top = h1 >= H ? M.cut : e;
      if (a === 'x') b.box({ nz: n, pz: p, px: e, nx: e, py: top, ny: e }, a0, a1, h0, h1, c0, c1);
      else b.box({ nx: n, px: p, pz: e, nz: e, py: top, ny: e }, c0, c1, h0, h1, a0, a1);
      if (h0 === 0 && h1 > 1.5) {
        if (a === 'x') collider(a0, c0, a1, c1); else collider(c0, a0, c1, a1);
        // skirting on painted faces
        const t = 0.045, sh = 0.33;
        if (a === 'x') {
          if (painted.has(n)) b.box(M.skirt, a0, a1, 0, sh, c0 - t, c0);
          if (painted.has(p)) b.box(M.skirt, a0, a1, 0, sh, c1, c1 + t);
        } else {
          if (painted.has(n)) b.box(M.skirt, c0 - t, c0, 0, sh, a0, a1);
          if (painted.has(p)) b.box(M.skirt, c1, c1 + t, 0, sh, a0, a1);
        }
      }
    }
  }
  // lift block and shafts in the lobby
  // the second lift's shaft is open: a cabin you can walk into stands in it (see lift.js)
  { const t = { all: K, py: M.cut };
    b.box(t, 7.14, 22.1, 0, H, -8.97, -2.65); b.box(t, 7.14, 22.1, 0, H, 3.35, 3.67); b.box(t, 13.95, 22.1, 0, H, -2.65, 3.35);
    b.box(t, 7.14, 7.5, 0, H, -2.65, -1.4); b.box(t, 7.14, 7.5, 0, H, 2.1, 3.35); b.box(t, 7.14, 7.5, 7.1, H, -1.4, 2.1); b.box(t, 7.5, 13.95, 8.15, H, -2.65, 3.35); }
  b.box({ all: K, py: M.cut }, -2.3, 1.7, 0, H, 4.3, 8.08);
  b.box({ all: K, py: M.cut }, -2.3, 1.7, 0, H, -13.38, -9.6);
  collider(7.14, -8.97, 22.1, -2.5); collider(7.14, 3.2, 22.1, 3.67); collider(13.8, -2.5, 22.1, 3.2); collider(7.14, -2.5, 7.72, -1.3); collider(7.14, 2.0, 7.72, 3.2);
  collider(7.14, -1.3, 7.72, 2.0, () => LIFT_GATE.blocked());
  collider(-7.7, -8.9, -7.2, 3.9); collider(-2.3, 4.3, 1.7, 8.08); collider(-2.3, -13.38, 1.7, -9.6);
  b.box({ py: M.corridor, all: M.slabGrey }, -7.54, 7.54, -0.5, 0, -13.76, 8.08);
  bc.box({ ny: M.paintCeil, all: null }, -7.54, 7.54, H - 0.03, H + 0.05, -13.76, 8.08);
  // wash-area parapet
  b.box({ all: X, py: M.slabGrey }, 21.2, 29.63, 0, 3.3, 25.05, 25.3); collider(21.2, 25.0, 29.63, 25.3);
  b.box(M.steel, 21.2, 29.63, 3.3, 3.42, 25.1, 25.25);

  b.build(flat);
  for (const m of bc.build(ceil)) m.castShadow = true;

  /* ----- light fittings ----- */
  const LK = 0.14;                       // overall calibration of fitting brightness against the exposure
  const light = (dev, f) => dev.fx.push(f);
  const glowMats = {};
  const glow = (dev, color = '#ffe9c4', peak = 7) => {
    if (glowMats[dev.id]) return glowMats[dev.id];
    const m = M.emissive(color); light(dev, k => { m.emissiveIntensity = peak * k; });
    return (glowMats[dev.id] = m);
  };
  const downlight = (dev, x, z, parent = ceil, h = H) => {
    cyl(parent, M.whiteLam, 0.2, 0.2, 0.05, x, h - 0.08, z, 20).castShadow = false;
    cyl(parent, glow(dev), 0.14, 0.14, 0.03, x, h - 0.1, z, 16).castShadow = false;
  };
  const spot = (dev, x, z, cd, { shadow = false, angle = 1.05, color = '#ffe6c2', h = H - 0.15, dist = 7, pen = 0.7, tz = 0, tx = 0 } = {}) => {
    const s = new THREE.SpotLight(color, 0, dist, angle, pen, 2);
    s.position.set(x, h, z); s.target.position.set(x + tx, 0, z + tz); flat.add(s, s.target);
    if (shadow) {
      s.castShadow = true; s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0015; s.shadow.normalBias = 0.02;
      s.shadow.camera.near = 0.3; s.shadow.camera.far = 6; s.shadow.autoUpdate = false; shadowSpots.push(s);
    }
    light(dev, k => { s.intensity = cd * LK * k; });
    return s;
  };
  const point = (dev, x, h, z, cd, dist = 4, color = '#ffe2b8') => {
    const p = new THREE.PointLight(color, 0, dist, 2); p.position.set(x, h, z); flat.add(p);
    light(dev, k => { p.intensity = cd * LK * k; }); return p;
  };

  // living
  let d = device('living.main', 'Living downlights', 'living');
  spot(d, 15.8, 9.6, 150, { shadow: true }); spot(d, 15.8, 19.4, 150, { shadow: true });
  for (const z of [7.2, 11.6, 16.2, 20.8]) for (const x of [13.4, 18.2]) downlight(d, x, z);
  d = device('living.cove', 'Cove lighting', 'living');
  { // tray ceiling: a dropped band around the living room with an LED strip tucked behind it
    const [x0, z0, x1, z1] = [10.82, 4.44, 20.82, 24.95], w = 1.25, dr = 0.45, g = glow(d, '#ffd9a6', 3.6);
    const band = (ax0, az0, ax1, az1) => { const m = box(ceil, M.paintCeil, ax1 - ax0, dr, az1 - az0, (ax0 + ax1) / 2, H - dr, (az0 + az1) / 2); m.castShadow = false; };
    band(x0, z0, x1, z0 + w); band(x0, z1 - w, x1, z1); band(x0, z0 + w, x0 + w, z1 - w); band(x1 - w, z0 + w, x1, z1 - w);
    const strip = (ax0, az0, ax1, az1) => { const m = box(ceil, g, Math.max(0.1, ax1 - ax0), 0.1, Math.max(0.1, az1 - az0), (ax0 + ax1) / 2, H - 0.16, (az0 + az1) / 2); m.castShadow = false; };
    strip(x0 + w, z0 + w - 0.02, x1 - w, z0 + w + 0.03); strip(x0 + w, z1 - w - 0.03, x1 - w, z1 - w + 0.02);
    strip(x0 + w - 0.02, z0 + w, x0 + w + 0.03, z1 - w); strip(x1 - w - 0.03, z0 + w, x1 - w + 0.02, z1 - w);
    point(d, 15.8, H - 0.9, 10.5, 22, 5.5, '#ffd9a6'); point(d, 15.8, H - 0.9, 19.5, 22, 5.5, '#ffd9a6');
  }
  const tray = (dv, x0, z0, x1, z1, w = 1.0, dr = 0.4, cd = 20) => {
    const g = glow(dv, '#ffd9a6', 3.6);
    const band = (ax0, az0, ax1, az1) => { const m = box(ceil, M.paintCeil, ax1 - ax0, dr, az1 - az0, (ax0 + ax1) / 2, H - dr, (az0 + az1) / 2); m.castShadow = false; };
    band(x0, z0, x1, z0 + w); band(x0, z1 - w, x1, z1); band(x0, z0 + w, x0 + w, z1 - w); band(x1 - w, z0 + w, x1, z1 - w);
    const strip = (ax0, az0, ax1, az1) => { const m = box(ceil, g, Math.max(0.1, ax1 - ax0), 0.1, Math.max(0.1, az1 - az0), (ax0 + ax1) / 2, H - 0.16, (az0 + az1) / 2); m.castShadow = false; };
    strip(x0 + w, z0 + w - 0.02, x1 - w, z0 + w + 0.03); strip(x0 + w, z1 - w - 0.03, x1 - w, z1 - w + 0.02);
    strip(x0 + w - 0.02, z0 + w, x0 + w + 0.03, z1 - w); strip(x1 - w - 0.03, z0 + w, x1 - w + 0.02, z1 - w);
    point(dv, (x0 + x1) / 2, H - 0.8, (z0 + z1) / 2, cd, 4.5, '#ffd9a6');
  };
  tray(device('bedSE.cove', 'Master cove lighting', 'bedSE'), 30.05, 10.77, 42.05, 20.77);
  tray(device('bedNE.cove', 'Bedroom 2 cove lighting', 'bedNE'), 30.05, 0.38, 42.05, 10.38);
  tray(device('bedW.cove', 'Bedroom 3 cove lighting', 'bedW'), 0.4, 12.82, 10.4, 24.95);
  d = device('foyer', 'Foyer light', 'foyer');
  for (let i = 0; i < 7; i++) box(ceil, M.walnutW, 3.1, 0.2, 0.22, 9.18, H - 0.22, 4.75 + i * 0.5).castShadow = false;        // walnut slats over the entrance
  spot(d, 9.1, 6.3, 55, { angle: 0.9, dist: 5 }); downlight(d, 9.1, 6.3);
  point(d, 8.6, 6.6, 10.4, 10, 2.6);
  // kitchen
  d = device('kitchen.main', 'Kitchen downlights', 'kitchen');
  spot(d, 25.2, 12.6, 170, { shadow: true, angle: 1.1 });
  for (const [x, z] of [[27.2, 9.6], [27.2, 12.6], [23.4, 15.4]]) downlight(d, x, z);
  for (const z of [7.6, 16.9]) { const pr = box(ceil, glow(d, '#fff0d8', 6), 7.6, 0.05, 0.16, 25.2, H - 0.08, z); pr.castShadow = false; box(ceil, M.blackMatte, 7.8, 0.03, 0.3, 25.2, H - 0.05, z).castShadow = false; }   // recessed linear profiles
  // bedrooms
  d = device('bedSE.main', 'Master bedroom lights', 'bedSE');
  spot(d, 36.0, 15.9, 150, { shadow: true }); for (const [x, z] of [[32.5, 12.8], [39.6, 12.8], [32.5, 18.8], [39.6, 18.8]]) downlight(d, x, z);
  d = device('bedNE.main', 'Bedroom 2 lights', 'bedNE');
  spot(d, 36.0, 5.4, 150, { shadow: true }); for (const [x, z] of [[32.5, 2.4], [39.6, 2.4], [32.5, 8.4], [39.6, 8.4]]) downlight(d, x, z);
  d = device('bedW.main', 'Bedroom 3 lights', 'bedW');
  spot(d, 5.4, 18.9, 150, { shadow: true }); for (const [x, z] of [[2.8, 15.2], [8, 15.2], [2.8, 22.6], [8, 22.6]]) downlight(d, x, z);
  // wet areas, wash, balcony, lobby
  d = device('toiN', 'Attached toilet light', 'toiN'); point(d, 26.3, 7.6, 2.4, 26, 3.2, '#fff1dc'); downlight(d, 25.2, 2.4); downlight(d, 27.6, 2.4);
  d = device('toiS', 'Master toilet light', 'toiS'); point(d, 33.8, 7.6, 23.1, 26, 3.2, '#fff1dc'); downlight(d, 32.4, 23.1); downlight(d, 35.4, 23.1);
  d = device('toiC', 'Common toilet light', 'toiC'); point(d, 3.7, 7.6, 10.5, 26, 3.2, '#fff1dc'); downlight(d, 2.6, 10.5); downlight(d, 5, 10.5);
  d = device('wash', 'Wash area light', 'wash'); point(d, 25.4, 8, 23.1, 24, 3.6, '#fff1dc'); downlight(d, 25.4, 23.1);
  d = device('balcony', 'Balcony light', 'balcony'); point(d, 40.2, 7.6, 23.0, 20, 4, '#ffd9a6'); downlight(d, 40.2, 23.2);
  d = device('lobby', 'Lift lobby lights', 'lobby'); point(d, 0, 8, -2.6, 40, 7, '#fff1dc'); point(d, -14.5, 8.4, -2.6, 30, 6.5, '#fff1dc'); downlight(d, 0, -7); downlight(d, 0, 1.5); downlight(d, 4.5, 6.2);
  point(d, 4.6, 7.5, 6.2, 12, 3.5, '#fff1dc');

  /* ----- doors ----- */
  const doorDefs = [
    // id, name, wall axis, wall mid-line, hinge coord, free-end coord, swing side (+1 = south/east), style
    { id: 'main', name: 'Main door', a: 'y', c: 7.34, hinge: 4.7, end: 7.85, swing: 1, style: 'main' },
    { id: 'bedW', name: 'Bedroom 3 door', a: 'x', c: 12.65, hinge: 10.3, end: 7.5, swing: 1, style: 'room' },
    { id: 'toiC', name: 'Common toilet door', a: 'y', c: 7.25, hinge: 12.4, end: 10.0, swing: -1, style: 'bath' },
    { id: 'bedNE', name: 'Bedroom 2 door', a: 'y', c: 29.84, hinge: 10.3, end: 7.5, swing: 1, style: 'room' },
    { id: 'bedSE', name: 'Master bedroom door', a: 'y', c: 29.84, hinge: 10.85, end: 13.72, swing: 1, style: 'room' },
    { id: 'toiN', name: 'Attached toilet door', a: 'y', c: 29.84, hinge: 4.2, end: 1.9, swing: -1, style: 'bath' },
    { id: 'toiS', name: 'Master toilet door', a: 'x', c: 20.98, hinge: 37.5, end: 35.1, swing: 1, style: 'bath' },
    { id: 'balcony', name: 'Balcony door', a: 'x', c: 20.98, hinge: 38.05, end: 40.55, swing: 1, style: 'glass' },
    { id: 'wash', name: 'Wash area door', a: 'x', c: 20.98, hinge: 21.22, end: 23.62, swing: 1, style: 'glass' },
  ];
  for (const D of doorDefs) {
    const w = Math.abs(D.end - D.hinge), dirSign = Math.sign(D.end - D.hinge), g = grp(flat);
    const lo = Math.min(D.hinge, D.end), hi = Math.max(D.hinge, D.end), fm = D.style === 'glass' ? M.alu : M.graniteW, fw = 0.16, ft_ = 0.5;
    // frame
    const fb = new Batch(FT);
    if (D.a === 'y') { fb.box(fm, D.c - ft_ / 2, D.c + ft_ / 2, 0, DOOR_H, lo - 0.02, lo + fw); fb.box(fm, D.c - ft_ / 2, D.c + ft_ / 2, 0, DOOR_H, hi - fw, hi + 0.02); fb.box(fm, D.c - ft_ / 2, D.c + ft_ / 2, DOOR_H - fw, DOOR_H + 0.02, lo, hi); }
    else { fb.box(fm, lo - 0.02, lo + fw, 0, DOOR_H, D.c - ft_ / 2, D.c + ft_ / 2); fb.box(fm, hi - fw, hi + 0.02, 0, DOOR_H, D.c - ft_ / 2, D.c + ft_ / 2); fb.box(fm, lo, hi, DOOR_H - fw, DOOR_H + 0.02, D.c - ft_ / 2, D.c + ft_ / 2); }
    fb.build(g);
    // leaf, built along +x from the hinge
    const piv = grp(g, D.a === 'y' ? D.c : D.hinge + dirSign * fw, 0, D.a === 'y' ? D.hinge + dirSign * fw : D.c);
    piv.userData.keep = true;
    const lw = w - fw * 2 - 0.02, lh = DOOR_H - fw - 0.04, leaf = grp(piv);
    if (D.style === 'glass') {
      box(leaf, M.alu, lw, 0.22, 0.12, lw / 2, 0.03, 0); box(leaf, M.alu, lw, 0.2, 0.12, lw / 2, lh - 0.2, 0);
      box(leaf, M.alu, 0.2, lh, 0.12, 0.1, 0.03, 0); box(leaf, M.alu, 0.2, lh, 0.12, lw - 0.1, 0.03, 0);
      const gl = box(leaf, M.glass, lw - 0.4, lh - 0.42, 0.03, lw / 2, 0.25, 0); gl.castShadow = false;
      box(leaf, M.steel, 0.06, 0.8, 0.22, lw - 0.24, 3.0, 0);
    } else {
      const wood = D.style === 'main' ? M.walnut : M.oak;
      box(leaf, wood, lw, lh, 0.13, lw / 2, 0.03, 0);
      if (D.style === 'main') {
        for (let i = 1; i < 6; i++) box(leaf, M.darkWood, 0.03, lh - 0.3, 0.15, lw * i / 6, 0.18, 0);
        box(leaf, M.brass, 0.09, 2.6, 0.1, lw - 0.42, 2.4, 0.13); box(leaf, M.brass, 0.09, 2.6, 0.1, lw - 0.42, 2.4, -0.13);
        box(leaf, M.black, 0.26, 0.6, 0.16, lw - 0.42, 3.3, 0.08);   // smart lock
      } else {
        box(leaf, M.black, 0.5, 0.07, 0.3, lw - 0.42, 3.25, 0); box(leaf, M.black, 0.16, 0.16, 0.2, lw - 0.26, 3.2, 0);
        if (D.style === 'bath') box(leaf, M.whiteLam, lw - 0.5, 0.8, 0.14, lw / 2, 0.5, 0);   // louvre panel
      }
    }
    // orientation: closed = along the wall toward the free end
    const a0 = D.a === 'y' ? (dirSign > 0 ? -Math.PI / 2 : Math.PI / 2) : (dirSign > 0 ? 0 : Math.PI);
    const openAng = 1.65;
    // pick the turn direction that moves the free end to the requested side of the wall
    const perp = ang => D.a === 'y' ? Math.cos(ang) : -Math.sin(ang);    // x-component for y-walls, z-component for x-walls
    const sgn = Math.sign(perp(a0 + 0.5)) === D.swing ? 1 : -1;
    piv.rotation.y = a0;
    const st = { open: false, k: 0, def: D };
    DOORS[D.id] = st;
    const setOpen = (o, instant) => {
      st.open = o; const k0 = st.k, k1 = o ? 1 : 0;
      const ap = k => { st.k = k; piv.rotation.y = a0 + sgn * openAng * k; IA.dirty = true; };
      if (instant) ap(k1); else { tween({ dur: 0.9, update: t => ap(lerp(k0, k1, t)) }); BUS.emit('door', { open: o, obj: g }); }
    };
    st.set = setOpen;
    interactive(g, { name: D.name, hint: () => st.open ? 'Click to close' : 'Click to open', click: () => setOpen(!st.open) });
    if (D.a === 'y') collider(D.c - 0.2, lo, D.c + 0.2, hi, () => st.k < 0.6); else collider(lo, D.c - 0.2, hi, D.c + 0.2, () => st.k < 0.6);
  }

  /* ----- sliding windows ----- */
  const winDefs = [
    { id: 'living', name: 'Living room sliding door', a: 'x', c: 25.12, s0: 10.92, s1: 20.72, panels: 4, h0: 0, h1: WIN_H, ends: true },
    { id: 'bedW', name: 'Bedroom 3 sliding window', a: 'x', c: 25.12, s0: 0.5, s1: 5.72, panels: 2, h0: 0, h1: WIN_H },
    { id: 'bedNE', name: 'Bedroom 2 sliding window', a: 'y', c: 42.25, s0: 0.5, s1: 5.85, panels: 2, h0: 0, h1: WIN_H },
    { id: 'bedSE', name: 'Master bedroom sliding window', a: 'y', c: 42.25, s0: 15.4, s1: 20.7, panels: 2, h0: 0, h1: WIN_H },
    { id: 'kitchen', name: 'Kitchen service window', a: 'x', c: 20.98, s0: 27.0, s1: 29.2, panels: 2, h0: 3.6, h1: 6.9 },
  ];
  for (const Wd of winDefs) {
    const g = grp(flat, Wd.a === 'x' ? Wd.s0 : Wd.c, Wd.h0, Wd.a === 'x' ? Wd.c : Wd.s0, Wd.a === 'x' ? 0 : -Math.PI / 2);
    const L = Wd.s1 - Wd.s0, hh = Wd.h1 - Wd.h0, fr = 0.14, dp = 0.34;
    const fbx = new Batch(FT);
    fbx.box(M.alu, 0, L, 0, fr * 0.6, -dp / 2, dp / 2); fbx.box(M.alu, 0, L, hh - fr, hh, -dp / 2, dp / 2);
    fbx.box(M.alu, 0, fr, 0, hh, -dp / 2, dp / 2); fbx.box(M.alu, L - fr, L, 0, hh, -dp / 2, dp / 2);
    fbx.build(g);
    const Wi = L - fr * 2, n = Wd.panels, pw = Wi / n + 0.1, panels = [];
    for (let i = 0; i < n; i++) {
      const pg = grp(g, fr + i * (Wi - pw) / (n - 1), fr * 0.6, (i % 2 ? 1 : -1) * 0.07);
      pg.userData.keep = true;
      const ph = hh - fr * 1.6, s = 0.13;
      box(pg, M.alu, pw, s, 0.09, pw / 2, 0, 0); box(pg, M.alu, pw, s, 0.09, pw / 2, ph - s, 0);
      box(pg, M.alu, s, ph, 0.09, s / 2, 0, 0); box(pg, M.alu, s, ph, 0.09, pw - s / 2, 0, 0);
      const gl = box(pg, M.glass, pw - s * 2, ph - s * 2, 0.02, pw / 2, s, 0); gl.castShadow = false; gl.receiveShadow = false; gl.renderOrder = 3;
      box(pg, M.steel, 0.05, 0.5, 0.14, (Wd.ends ? i >= Wd.panels / 2 : i < Wd.panels / 2) ? pw - 0.07 : 0.07, ph * 0.45, 0);
      panels.push({ g: pg, x0: pg.position.x, w: pw });
    }
    const st = { open: 0, def: Wd };
    WINS[Wd.id] = st;
    if (Wd.ends) collider(Wd.s0 + fr + pw - 0.1, Wd.c - 0.2, Wd.s1 - fr - pw + 0.1, Wd.c + 0.2);      // the two middle panels are fixed glass
    const apply = k => {
      st.open = k;
      if (Wd.panels === 2) panels[0].g.position.x = panels[0].x0 + (panels[1].x0 - panels[0].x0) * k * 0.94;
      else if (Wd.ends) { panels[0].g.position.x = panels[0].x0 + (panels[1].x0 - panels[0].x0) * k * 0.94; panels[3].g.position.x = panels[3].x0 - (panels[3].x0 - panels[2].x0) * k * 0.94; }
      else { panels[1].g.position.x = panels[1].x0 - (panels[1].x0 - panels[0].x0) * k * 0.94; panels[2].g.position.x = panels[2].x0 + (panels[3].x0 - panels[2].x0) * k * 0.94; }
      IA.dirty = true;
    };
    st.set = (o, instant) => { const k0 = st.open, k1 = o ? 1 : 0; st.target = k1; if (instant) apply(k1); else { tween({ dur: 1.1, update: t => apply(lerp(k0, k1, t)) }); BUS.emit('slide', { open: !!o, obj: g }); } for (const cb of devListeners) cb(null); };
    st.target = 0;
    interactive(g, { name: Wd.name, hint: () => st.target ? 'Click to slide shut' : 'Click to slide open for cross-ventilation', click: () => st.set(!st.target) });
  }
  // toilet ventilators: glass louvres on one side, the exhaust fan fitted into the other (the fan itself is in furnish.js)
  for (const [x, z] of [[25.6, 0.19], [31.4, 25.12], [1.6, 8.27]]) {
    const g = grp(flat, x, 6.3, z);
    box(g, M.alu, 2.0, 0.08, 0.3, 0, 0, 0); box(g, M.alu, 2.0, 0.08, 0.3, 0, 1.42, 0); box(g, M.alu, 0.08, 1.5, 0.3, -0.04, 0, 0); box(g, M.alu, 0.08, 1.5, 0.3, -0.96, 0, 0);
    for (let i = 0; i < 5; i++) { const sl = box(g, M.glassFrost, 0.86, 0.3, 0.03, -0.5, 0.12 + i * 0.27, 0); sl.rotation.x = 0.6; sl.castShadow = false; }
    box(g, M.whiteLam, 1.0, 1.42, 0.06, 0.5, 0.04, -0.08);
    bake(g);
  }

  /* ----- standing balconies on the 2 ft ledges (marked "2' F.B." on the plan) ----- */
  const ledge = (x0, z0, x1, z1, rails, name) => {
    const g = grp(flat), pb = new Batch(FT), kb = 0.3, top = 3.6;
    pb.box({ py: M.deck, all: null }, x0, x1, -0.01, 0.026, z0, z1);
    for (const side of rails) {
      const along = side === 'e' || side === 'w', len = along ? z1 - z0 : x1 - x0, c = side === 'e' ? x1 - 0.14 : side === 'w' ? x0 + 0.14 : side === 's' ? z1 - 0.14 : z0 + 0.14;
      const bx = (mat, lo, hi, h0, h1, t) => along ? pb.box(mat, c - t, c + t, h0, h1, z0 + lo, z0 + hi) : pb.box(mat, x0 + lo, x0 + hi, h0, h1, c - t, c + t);
      bx(M.slabGrey, 0, len, 0, kb, 0.14);                                  // low kerb
      bx(M.rail, 0, len, top, top + 0.14, 0.09);                            // handrail
      const n = Math.max(1, Math.round(len / 4.2));
      for (let i = 0; i <= n; i++) { const p = Math.min(len - 0.06, Math.max(0.06, len * i / n)); bx(M.alu, p - 0.05, p + 0.05, kb, top, 0.05); }
      const gl = along ? box(g, M.glassRail, 0.035, top - kb - 0.1, len - 0.2, c, kb + 0.05, (z0 + z1) / 2) : box(g, M.glassRail, len - 0.2, top - kb - 0.1, 0.035, (x0 + x1) / 2, kb + 0.05, c);
      gl.castShadow = false; gl.renderOrder = 3; gl.userData.keep = true;
      if (along) collider(c - 0.15, z0, c + 0.15, z1); else collider(x0, c - 0.15, x1, c + 0.15);
    }
    pb.build(g);
    interactive(g, { name, hint: 'Standing balcony on the 2 ft ledge, glass balustrade with a steel handrail' });
  };
  ledge(42.45, 0, 44.4, 5.9, ['e', 'n'], 'Bedroom 2 balcony');
  ledge(42.45, 15.33, 44.4, 27.2, ['e', 's'], 'Master bedroom balcony');
  ledge(37.95, 25.3, 42.45, 27.2, ['s'], 'Corner balcony');
  ledge(10.82, 25.3, 20.82, 27.2, ['s'], 'Living room balcony');
  ledge(0.4, 25.3, 5.82, 27.2, ['s'], 'Bedroom 3 balcony');

  let liftCabin = null;
  /* ----- lift lobby dressing ----- */
  {
    const g = grp(flat), lg = grp(flat);
    for (const z of [-5.9, 0.35]) {                       // two lifts, steel doors facing west
      if (z < 0) { box(lg, M.steel, 0.06, 7, 1.65, 7.13, 0, z - 0.84); box(lg, M.steel, 0.06, 7, 1.65, 7.13, 0, z + 0.84); }
      box(lg, M.black, 0.1, 7.34, 0.2, 7.1, 0, z - 1.86); box(lg, M.black, 0.1, 7.34, 0.2, 7.1, 0, z + 1.86); box(lg, M.black, 0.1, 0.3, 3.92, 7.1, 7.04, z);
      if (z < 0) { const ind = box(lg, glow(DEV.lobby, '#ff8a3c', 3), 0.04, 0.22, 0.6, 7.1, 7.55, z); ind.castShadow = false; ind.userData.keep = true; }
    }
    box(lg, M.steel, 0.05, 0.7, 0.35, 7.12, 3.6, -2.8);
    bake(lg); interactive(lg, { name: 'Lift call button', hint: 'Click to call the lift', noCard: true, click: () => BUS.emit('lift', { call: '11' }) });
    liftCabin = buildCabin(flat, { x0: 7.5, y0: 0, zc: 0.35, reveal: 0.36, onButton: f => BUS.emit('lift', { press: f }), onDoor: () => BUS.emit('lift', { call: '11' }) });
    // stairwell lining on this floor (the flights themselves are built per floor with the tower)
    const sb = new Batch(FT);
    sb.box(K, -22.1, -7.54, 0, H, 4.15, 4.3); sb.box(K, -22.1, -7.54, 0, H, -9.6, -9.45); sb.box(K, -22.1, -21.95, 0, H, -9.45, 4.15);
    sb.build(g);
    // neighbours' doors
    const nd = (x, z, w, mat) => { box(g, M.graniteW, 0.1, 7.1, w + 0.3, x, 0, z); box(g, mat, 0.12, 6.9, w, x, 0, z); };
    nd(-7.12, 6.27, 3.0, M.walnut); nd(-7.12, -11.6, 3.0, M.walnut); nd(7.12, -11.6, 3.0, M.walnut);
    // name plate beside the main door
    box(g, M.black, 1.3, 0.62, 0.05, 5.3, 4.55, 8.04);                  // on the wall that backs the common washroom, under the name plate
    const pl = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.54), new THREE.MeshStandardMaterial({ map: signTexture('C · 1103', { w: 512, h: 230, fg: '#e9c98a', bg: '#1c1d1f', font: '600 120px "Barlow Condensed", Arial Narrow, sans-serif', spacing: 6 }), roughness: 0.5 }));
    pl.position.set(5.3, 4.86, 8.005); pl.rotation.y = Math.PI; pl.userData.keep = true; g.add(pl);
    // doormat
    box(g, M.rubber, 1.6, 0.05, 2.6, 6.0, 0, 6.28);
    bake(g);
  }

  flat.userData = { cabin: liftCabin, ceil, shadowSpots, glow, downlight, spot, point, light, walls: walls.map(w => ({ a: w[0], c0: w[1], c1: w[2], s0: w[3], s1: w[4] })) };
  return flat;
}
