// The society: plot, three towers, shops, gates, amenities, roads and surroundings.
// Coordinates in FEET measured off the prospectus layout plan (north is up on that sheet):
//   x east, z south, origin at the plot's north-west corner. The group is scaled to metres.
import * as THREE from 'three';
import { FT, Batch, box, rbox, cyl, sph, lathe, grp, bake, rng, lerp } from './core.js';
import { signTexture } from './tex.js';
import { SURROUND, buildNeighbourhood, buildFlyover } from './surround.js';
import { SURVEY, P } from './survey.js';
import { buildGround } from './ground.js';
import { buildNature } from './nature.js';
import { carFleet, coveredCars } from './cars.js';
import { parkVehicles, movingFleet } from './vehicles.js';
import { buildTemple } from './temple.js';

export const GF_H = 13, FLOOR_H = 10, FLOORS = 14, MY_FLOOR = 11;
export const ROOF_Y = GF_H + FLOORS * FLOOR_H;
export const TOWER = { C: { x: 62.9, z: 48.15 }, B: { x: 80.75, z: 153.05 }, A: { x: 62.9, z: 258.05 } };
export const GAP = 2.65;                                   // half the slot between the north and south flats
export const floorY = n => GF_H + (n - 1) * FLOOR_H;
// where flat C-1103's own origin sits, in site feet
export const FLAT_ORIGIN = { x: TOWER.C.x, y: floorY(MY_FLOOR), z: TOWER.C.z + GAP };

export function buildSite(M) {
  const site = new THREE.Group(); site.name = 'site'; site.scale.setScalar(FT);
  const r = rng(99), PI = Math.PI, glow = [];
  const dummy = new THREE.Object3D();

  /* ---------- window instancing (some lit at night) ---------- */
  const plane = new THREE.PlaneGeometry(1, 1);
  const makeWins = (list, parent, litShare = 0.32) => {
    const sets = [[], []];
    for (const w of list) sets[r() < litShare ? 0 : 1].push(w);
    sets.forEach((s, k) => {
      if (!s.length) return;
      const im = new THREE.InstancedMesh(plane, k ? M.towerGlass : M.towerGlassLit, s.length);
      s.forEach((w, i) => {
        dummy.position.set(w[0], w[1], w[2]); dummy.rotation.set(0, [PI / 2, -PI / 2, 0, PI][w[5]], 0); dummy.scale.set(w[3], w[4], 1);
        dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
      });
      im.instanceMatrix.needsUpdate = true; parent.add(im);
    });
  };
  const instFloors = (batch, parent, floors, ox, oz) => {
    for (const mat of [...batch.m.keys()]) {
      const g = batch.geometryFor(mat); if (!g) continue;
      const im = new THREE.InstancedMesh(g, mat, floors.length);
      floors.forEach((n, i) => { dummy.position.set(ox, floorY(n), oz); dummy.rotation.set(0, 0, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
      im.castShadow = !mat.transparent; im.receiveShadow = true; parent.add(im);
    }
  };

  /* ---------- Towers A and C: four mirrored copies of the unit plan ---------- */
  // one unit's exterior, from the same measurements as the detailed flat
  function unitExterior(b, sx, sz, wins, y0, { cap = false, carve = false } = {}) {
    const E = cap ? { all: M.ext, py: M.cut } : M.ext;
    const u = (mat, x0, x1, h0, h1, z0, z1) => b.box(mat, sx * x0, sx * x1, h0, h1, sz * (z0 + GAP), sz * (z1 + GAP));
    const west = sx < 0;                                  // the west units give up a strip to the stair well opposite the lifts
    if (carve) { if (west) { u(E, 22.1, 42.45, -0.5, 9.5, 0, 20.95); u(E, 7.54, 22.1, -0.5, 9.5, 4.3, 20.95); } else u(E, 7.54, 42.45, -0.5, 9.5, 0, 20.95); u(E, 0, 7.54, -0.5, 9.5, 8.46, 20.95); }
    else if (west) { u(E, 22.1, 42.45, -0.5, 9.5, 0, 20.95); u(E, 0, 22.1, -0.5, 9.5, 4.3, 20.95); u(E, 0, 7.54, -0.5, 9.5, 0, 4.3); }
    else u(E, 0, 42.45, -0.5, 9.5, 0, 20.95);
    u(E, 0, 21.2, -0.5, 9.5, 20.95, 25.3); u(E, 29.63, 37.95, -0.5, 9.5, 20.95, 25.3);
    u(E, 42.45, 44.4, -0.5, 9.5, 5.9, 15.33); u(E, 5.82, 10.82, -0.5, 9.5, 25.3, 27.2);
    for (const [x0, x1] of [[0, 0.4], [20.82, 21.2], [29.63, 30.05], [37.56, 37.95]]) u(M.ext, x0, x1, -0.5, 9.5, 25.3, 27.2);
    u(M.jali, 30.05, 37.56, -0.5, 9.5, 26.9, 27.05);
    u(M.ext, 21.2, 29.63, 0, 3.3, 25.05, 25.3);
    // slabs and planter kerbs
    for (const [x0, x1, z0, z1] of [[42.45, 44.4, 0, 5.9], [42.45, 44.4, 15.33, 27.2], [37.95, 42.45, 21.2, 27.2], [10.82, 20.82, 25.3, 27.2], [0.4, 5.82, 25.3, 27.2], [21.2, 29.63, 20.95, 25.3]]) u(M.slabGrey, x0, x1, -0.5, 0, z0, z1);
    for (const [x0, x1, z0, z1] of [[44.12, 44.4, 0, 5.9], [44.12, 44.4, 15.33, 27.2], [37.95, 44.12, 26.92, 27.2], [10.82, 20.82, 26.92, 27.2], [0.4, 5.82, 26.92, 27.2]]) u(M.slabGrey, x0, x1, 0, 0.3, z0, z1);
    for (const [x0, x1, z0, z1] of [[44.26, 44.3, 0, 5.9], [44.26, 44.3, 15.33, 27.2], [37.95, 44.3, 27.06, 27.1], [10.82, 20.82, 27.06, 27.1], [0.4, 5.82, 27.06, 27.1]]) { u(M.towerRail, x0, x1, 0.3, 3.6, z0, z1); u(M.steel, x0 - 0.05, x1 + 0.05, 3.6, 3.74, z0 - 0.05, z1 + 0.05); }
    // AC outdoor units where each flat would keep them: outside the wash area, on the screened service ledge, over the bedroom 3 window, in the duct
    const OD = M.odu || (M.odu = new THREE.MeshStandardMaterial({ color: '#deded8', roughness: 0.6 }));
    u(OD, 21.55, 24.3, 0.65, 2.5, 25.45, 26.4); u(OD, 31.05, 33.8, 0.15, 2.0, 25.5, 26.45); u(M.slabGrey, 30.05, 37.56, -0.12, 0, 25.3, 26.9); u(OD, 0.75, 3.5, 7.7, 9.45, 25.5, 26.45); u(OD, 30.6, 33.35, 5.7, 7.55, -1.1, -0.15);
    // glazing
    const eDir = sx > 0 ? 0 : 1, sDir = sz > 0 ? 2 : 3;
    for (const [z0, z1] of [[0.5, 5.85], [15.4, 20.7]]) wins.push([sx * 42.5, y0 + 3.75, sz * ((z0 + z1) / 2 + GAP), z1 - z0, 7.5, eDir]);
    for (const [x0, x1] of [[0.5, 5.72], [10.92, 20.72]]) wins.push([sx * (x0 + x1) / 2, y0 + 3.75, sz * (25.35 + GAP), x1 - x0, 7.5, sDir]);
    wins.push([sx * 39.3, y0 + 3.5, sz * (21.25 + GAP), 2.5, 7, sDir]);
  }
  // one storey of the dog-leg stair, in tower coordinates: up the south flight to a half landing, back along the north flight
  const stairs = b => {
    const tread = { py: M.corridor, all: M.concrete };
    b.box(tread, -9.6, -7.54, -0.5, 0, -6.95, 6.95);
    for (let i = 0; i < 10; i++) {
      const x1 = -9.6 - i * 0.92, y = (i + 1) * 0.5;
      b.box(tread, x1 - 0.92, x1, y - 0.8, y, 0.45, 6.95); b.box(M.steel, x1 - 0.5, x1 - 0.42, y, y + 2.9, 0.5, 0.58); b.box(M.steel, x1 - 0.92, x1, y + 2.9, y + 3.02, 0.46, 0.62);
      const x0 = -18.8 + i * 0.92, y2 = 5 + (i + 1) * 0.5;
      b.box(tread, x0, x0 + 0.92, y2 - 0.8, y2, -6.95, -0.45); b.box(M.steel, x0 + 0.42, x0 + 0.5, y2, y2 + 2.9, -0.58, -0.5); b.box(M.steel, x0, x0 + 0.92, y2 + 2.9, y2 + 3.02, -0.62, -0.46);
    }
    b.box(tread, -22.1, -18.8, 4.5, 5, -6.95, 6.95); b.box(M.steel, -18.86, -18.78, 5, 8.0, -0.6, 0.6); b.box(M.steel, -9.66, -9.58, 0, 3.0, -0.6, 0.6);
    b.box(M.ext, -22.5, -22.1, -0.5, 9.5, -GAP, GAP);
  };
  function towerAC(key, southShops) {
    const T = TOWER[key], g = grp(site, T.x, 0, T.z), lower = grp(g), mid = grp(g), upper = grp(g);
    const quads = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
    const typ = new Batch(FT), tw = [];
    for (const [sx, sz] of quads) unitExterior(typ, sx, sz, tw, 0);
    typ.box(M.ext, -7.54, 22.1, -0.5, 9.5, -GAP, GAP); stairs(typ);
    const all = Array.from({ length: FLOORS }, (_, i) => i + 1);
    const lowFloors = key === 'C' ? all.filter(n => n < MY_FLOOR) : all, upFloors = key === 'C' ? all.filter(n => n > MY_FLOOR) : [];
    instFloors(typ, lower, lowFloors, 0, 0);
    if (upFloors.length) instFloors(typ, upper, upFloors, 0, 0);
    const wl = [], wu = [];
    for (const n of lowFloors) for (const w of tw) wl.push([w[0], w[1] + floorY(n), w[2], w[3], w[4], w[5]]);
    for (const n of upFloors) for (const w of tw) wu.push([w[0], w[1] + floorY(n), w[2], w[3], w[4], w[5]]);
    makeWins(wl, lower); if (wu.length) makeWins(wu, upper);
    if (key === 'C') {                                     // floor 11: the other three flats; unit 03 is the detailed model
      const b = new Batch(FT), wm = [], y = floorY(MY_FLOOR);
      const shifted = new Batch(FT);
      for (const [sx, sz] of quads.slice(1)) unitExterior(shifted, sx, sz, wm, y, { cap: true, carve: true });
      stairs(shifted);
      for (const mat of [...shifted.m.keys()]) { const geo = shifted.geometryFor(mat); geo.translate(0, y, 0); const m = new THREE.Mesh(geo, mat); m.castShadow = !mat.transparent; m.receiveShadow = true; mid.add(m); }
      makeWins(wm, mid);
    }
    // ground floor: shops on the road side, stilt parking and entrance foyer behind
    const gb = new Batch(FT);
    if (key === 'C') {                                     // shops wrap round an entrance foyer and lift passage (see ground.js)
      gb.box(M.extGrey, 13.95, 42.4, 0, GF_H - 0.5, -27.2, 27.2); gb.box(M.extGrey, 10.2, 13.95, 0, GF_H - 0.5, -27.2, 0); gb.box(M.extGrey, 10.2, 13.95, 0, GF_H - 0.5, 6, 27.2);
      gb.box(M.extGrey, 7.54, 10.2, 0, GF_H - 0.5, -27.2, 0); gb.box(M.extGrey, 7.54, 10.2, 0, GF_H - 0.5, 6, 10.7); gb.box(M.extGrey, 7.54, 13.95, 8.45, GF_H - 0.5, 0, 6);   // the open bay is the lift shaft
      gb.box(M.extGrey, 2, 7.54, 0, GF_H - 0.5, -27.2, -10.7);
      gb.box(M.extGrey, -22.1, -7.54, 0, GF_H - 0.5, -6.95, 6.95);
    } else gb.box(M.extGrey, 2, 42.4, 0, GF_H - 0.5, -27.2, 27.2);
    gb.box(M.slabGrey, -44.4, 44.4, GF_H - 1.32, GF_H - 0.7, -29.85, 29.85);      // soffit sits clear below the first-floor slab: two faces in one plane flicker
    gb.box(M.paver, 42.4, 46.6, 0, 1.2, -29, 29);
    for (const x of [-42, -30, -18, -6]) for (const z of [-27.5, -14, 0, 14, 27.5]) { if (key === 'C' && x === -6 && z > -5) continue; gb.box(M.ext, x - 0.8, x + 0.8, 0, GF_H - 0.5, z - 0.8, z + 0.8); }
    if (key !== 'C') gb.box(M.extGrey, -22, 2, 0, GF_H - 0.5, -8, 8);
    for (const z of [-27.2, -13.6, 0, 13.6, 27.2]) gb.box(M.ext, 42.3, 43.0, 0, GF_H - 0.5, z - 0.6, z + 0.6);
    gb.box(M.charLam, 42.4, 42.8, 9.6, 12.4, -27.2, 27.2);
    if (southShops) { gb.box(M.paver, -32, 46.6, 0, 1.2, 27.2, 31.4); gb.box(M.charLam, -30, 42.4, 9.6, 12.4, 27.2, 27.6); for (const x of [-30, -15, 0, 15, 30]) gb.box(M.ext, x - 0.6, x + 0.6, 0, GF_H - 0.5, 27.1, 27.8); gb.box(M.extGrey, -30, 2, 0, GF_H - 0.5, 8, 27.2); }
    gb.build(g);
    const names = southShops ? ['BAKERY', 'PHARMACY', 'OPTICS', 'TAILOR'] : ['CAFETERIA', 'GROCER', 'SALON', 'BOOKS'];
    names.forEach((nm, i) => {
      const z = -20.4 + i * 13.6;
      const gl = box(g, M.shopGlass, 0.1, 8.4, 12.2, 42.45, 1.2, z); gl.castShadow = false;
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(11, 2), new THREE.MeshBasicMaterial({ map: signTexture(nm, { h: 186 }), transparent: true })); sg.position.set(42.85, 11, z); sg.rotation.y = PI / 2; g.add(sg); glow.push(sg.material);
    });
    if (southShops) ['STATIONERY', 'DAIRY', 'MOBILES', 'SWEETS'].forEach((nm, i) => {
      const x = -22.5 + i * 15;
      const gl = box(g, M.shopGlass, 13.4, 8.4, 0.1, x, 1.2, 27.25); gl.castShadow = false;
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(11, 2), new THREE.MeshBasicMaterial({ map: signTexture(nm, { h: 186 }), transparent: true })); sg.position.set(x, 11, 27.65); g.add(sg); glow.push(sg.material);
    });
    roof(key === 'C' ? upper : g, [[-44.4, -29.85, 44.4, -GAP], [-44.4, GAP, 44.4, 29.85]], [[-22.1, -GAP, 22.1, GAP]], [-10, -9, 16, 9]);
    return { g, lower, mid, upper };
  }
  function roof(parent, bars, fills, machine) {
    const b = new Batch(FT), y = ROOF_Y;
    for (const [x0, z0, x1, z1] of [...bars, ...fills]) b.box({ py: M.concrete, all: M.ext, ny: null }, x0, x1, y - 0.5, y, z0, z1);
    for (const [x0, z0, x1, z1] of bars) {
      b.box(M.ext, x0, x1, y, y + 3.6, z0, z0 + 0.6); b.box(M.ext, x0, x1, y, y + 3.6, z1 - 0.6, z1);
      b.box(M.ext, x0, x0 + 0.6, y, y + 3.6, z0, z1); b.box(M.ext, x1 - 0.6, x1, y, y + 3.6, z0, z1);
      // solar array ("solar for all towers" in the amenity list)
      const cx0 = x0 + 6, cx1 = x1 - 6, n = Math.floor((cx1 - cx0) / 7);
      for (let i = 0; i < n; i++) for (const zz of [lerp(z0, z1, 0.3), lerp(z0, z1, 0.68)]) {
        const px = cx0 + i * 7 + 3;
        if (px > machine[0] - 4 && px < machine[2] + 4) continue;
        b.box(M.steel, px - 2.8, px + 2.8, y, y + 1.2, zz - 0.1, zz + 0.1);
        const geo = new THREE.BoxGeometry(5.8, 0.12, 4.4); geo.rotateX(0.35); geo.translate(px, y + 2.0, zz); b.geo(M.solar, geo, new THREE.Matrix4());
      }
    }
    b.box(M.extGrey, machine[0], machine[2], y, y + 11, machine[1], machine[3]);
    b.box(M.concrete, machine[0] + 3, machine[0] + 13, y + 11, y + 17, machine[1] + 2, machine[3] - 2);
    b.build(parent);
  }

  /* ---------- Tower B: its own, narrower plan (1,633 sq ft units) ---------- */
  function towerB() {
    const T = TOWER.B, g = grp(site, T.x, 0, T.z), typ = new Batch(FT), tw = [];
    typ.box(M.ext, -24.2, -3, -0.5, 9.5, -46.6, 46.6); typ.box(M.ext, 3, 24.2, -0.5, 9.5, -46.6, 46.6); typ.box(M.extGrey, -3, 3, -0.5, 9.5, -33, 33);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
      const u = (mat, x0, x1, h0, h1, z0, z1) => typ.box(mat, sx * x0, sx * x1, h0, h1, sz * z0, sz * z1);
      const eDir = sx > 0 ? 0 : 1, sDir = sz > 0 ? 2 : 3;
      // road-facing side
      for (const [z0, z1, kind] of [[42, 46.6, 'g'], [30.5, 41.5, 'g'], [26, 30.5, 'p'], [9, 26, 'g'], [5, 9, 'k'], [0, 5, 'p']]) {
        if (kind === 'p') u(M.ext, 24.2, 26.15, -0.5, 9.5, z0, z1);
        else if (kind === 'k') u(M.extGrey, 24.2, 24.5, -0.5, 9.5, z0, z1);
        else { u(M.slabGrey, 24.2, 26.15, -0.5, 0, z0, z1); u(M.slabGrey, 25.87, 26.15, 0, 0.3, z0, z1); u(M.towerRail, 26.0, 26.04, 0.3, 3.6, z0, z1); u(M.steel, 25.95, 26.09, 3.6, 3.74, z0, z1); tw.push([sx * 24.26, 3.75, sz * (z0 + z1) / 2, z1 - z0 - 0.8, 7.5, eDir]); }
      }
      // end elevation
      for (const [x0, x1, kind] of [[5, 15.5, 'g'], [15.5, 19.7, 'p'], [19.7, 24.2, 'g']]) {
        if (kind === 'p') u(M.ext, x0, x1, -0.5, 9.5, 46.6, 48.55);
        else { u(M.slabGrey, x0, x1, -0.5, 0, 46.6, 48.55); u(M.slabGrey, x0, x1, 0, 0.3, 48.27, 48.55); u(M.towerRail, x0, x1, 0.3, 3.6, 48.4, 48.44); u(M.steel, x0, x1, 3.6, 3.74, 48.35, 48.49); tw.push([sx * (x0 + x1) / 2, 3.75, sz * 46.66, x1 - x0 - 0.8, 7.5, sDir]); }
      }
    }
    const all = Array.from({ length: FLOORS }, (_, i) => i + 1);
    instFloors(typ, g, all, 0, 0);
    const wl = []; for (const n of all) for (const w of tw) wl.push([w[0], w[1] + floorY(n), w[2], w[3], w[4], w[5]]);
    makeWins(wl, g);
    const gb = new Batch(FT);
    gb.box(M.extGrey, 3, 24.2, 0, GF_H - 0.5, -46.6, 46.6); gb.box(M.slabGrey, -26.15, 26.15, GF_H - 0.5, GF_H, -48.55, 48.55);
    gb.box(M.paver, 24.2, 30.2, 0, 1.2, -48, 48); gb.box(M.charLam, 24.2, 24.6, 9.6, 12.4, -46.6, 46.6);
    for (const x of [-22, -10]) for (const z of [-44, -30, -16, 0, 16, 30, 44]) gb.box(M.ext, x - 0.8, x + 0.8, 0, GF_H - 0.5, z - 0.8, z + 0.8);
    gb.box(M.extGrey, -14, 3, 0, GF_H - 0.5, -10, 10);
    for (let i = 0; i <= 8; i++) gb.box(M.ext, 24.1, 24.8, 0, GF_H - 0.5, -46.6 + i * 11.65 - 0.5, -46.6 + i * 11.65 + 0.5);
    gb.build(g);
    ['JEWELLER', 'FASHION', 'MART', 'CAFE', 'STUDIO', 'KIDS', 'SPORTS', 'HOME'].forEach((nm, i) => {
      const z = -40.8 + i * 11.65;
      const gl = box(g, M.shopGlass, 0.1, 8.4, 10.4, 24.25, 1.2, z); gl.castShadow = false;
      const sg = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.8), new THREE.MeshBasicMaterial({ map: signTexture(nm, { h: 200 }), transparent: true })); sg.position.set(24.65, 11, z); sg.rotation.y = PI / 2; g.add(sg); glow.push(sg.material);
    });
    roof(g, [[-26.15, -48.55, 26.15, 48.55]], [], [-9, -12, 9, 12]);
    return g;
  }

  const tC = towerAC('C', false), tA = towerAC('A', true), tB = towerB();

  /* ---------- ground, plot and roads (road layout as surveyed) ---------- */
  const FLY = SURVEY.flyover, worksHalf = FLY.rowOffset + FLY.capW / 2 + 6;
  {
    const b = new Batch(FT), fp = { py: M.footpath, all: M.footpath }, road = { py: M.asphalt, all: null };
    b.box({ py: M.earth, all: null }, -42000, 42000, -1, -0.05, -42000, 42000);        // far past the haze, so the land has no visible edge from the air
    b.box({ py: M.paver, all: M.footpath }, 0, 135.3, -0.5, 0.25, 0, 300);
    b.box(road, 135.3, 282.9, -0.5, 0.06, -20000, 20000);                        // main road, 45 m right of way, bears 351 degrees
    b.box(road, -20000, 135.3, -0.5, 0.04, 300, 378.7);                         // Flower Garden Road, 24 m: ends here in a T-junction
    b.box({ py: M.grass, all: M.footpath }, -4200, 92, 0, 0.8, 336.6, 341.8); b.box(M.treeC, -4200, 90, 0.8, 3.4, 337.4, 341);   // its hedged median
    b.box(fp, 282.9, 294, 0, 0.5, -4200, 4200); b.box(fp, -4200, 124, 0, 0.5, 378.7, 388); b.box(fp, 124, 135.3, 0, 0.5, 378.7, 4200);
    b.box(fp, 124, 135.3, 0, 0.5, -4200, -27); b.box(fp, -4200, 0, 0, 0.5, 290, 300);
    b.box(road, -1500, 135.3, -0.5, 0.03, -27, -1.2);                           // lane between the plot and the row houses to the north
    b.box(road, 294, 1380, -0.5, 0.03, P(0, 19)[1], P(0, 13)[1]); b.box(road, 294, 1500, -0.5, 0.03, P(0, -97)[1], P(0, -104)[1]);   // lanes running east
    b.box(road, -1700, 135.3, -0.5, 0.03, P(0, 259)[1], P(0, 251)[1]);          // Royal Star Road's west leg, just south of the railway
    b.box(road, P(-275, 0)[0] - 21, P(-275, 0)[0] + 21, -0.5, 0.03, 388, 2600);  // road south past Bilipatra Bunglows
    // the flyover works: a fenced, unpaved strip down the middle of the main road
    b.box({ py: M.grass, all: M.footpath }, FLY.x - 3.5, FLY.x + 3.5, 0, 0.9, FLY.rampSouth[1] + 40, 4200);
    // lane lines on the two service carriageways, the cross road's edge lines, and a crossing at the junction
    for (let z = -4190; z < 4190; z += 40) for (const x of [(135.3 + FLY.x - worksHalf) / 2, (282.9 + FLY.x + worksHalf) / 2]) b.box({ py: M.roadLine, all: null }, x - 0.25, x + 0.25, 0.06, 0.09, z, z + 14);
    for (let x = -4190; x < 120; x += 40) for (const z of [319, 359.5]) b.box({ py: M.roadLine, all: null }, x, x + 14, 0.04, 0.07, z - 0.25, z + 0.25);
    for (let i = 0; i < 8; i++) b.box({ py: M.roadLine, all: null }, 112, 122, 0.04, 0.08, 304 + i * 9.2, 309 + i * 9.2);
    // compound wall on the west and north, kerb planting strip, basement ramps west of towers A and C
    b.box(M.concrete, -0.8, 0, 0, 6.5, -0.8, 300); b.box(M.concrete, 0, 110, 0, 6.5, -0.8, 0);
    b.box({ py: M.grass, all: M.footpath }, 0.2, 3.2, 0, 0.9, 2, 94); b.box({ py: M.grass, all: M.footpath }, 0.2, 3.2, 0, 0.9, 212, 298); b.box({ py: M.grass, all: M.footpath }, 4, 106, 0, 0.9, 0.2, 3.2);
    for (const z0 of [18, 228]) { b.box({ py: M.asphalt, all: M.concrete }, 6, 17, 0.25, 0.3, z0, z0 + 58); b.box(M.concrete, 5.4, 6, 0, 3.2, z0, z0 + 58); b.box(M.concrete, 17, 17.6, 0, 3.2, z0, z0 + 58); }
    // farmland east of the main road (crop and ploughed plots), the lake and the flower garden to the west
    const crop = new THREE.MeshStandardMaterial({ color: '#6f9148', roughness: 1 }), plough = new THREE.MeshStandardMaterial({ color: '#8c7455', roughness: 1 });
    for (const [q, k] of SURVEY.fields) { b.box({ py: k ? plough : crop, all: null }, q[0], q[2], 0, 0.45 + (k ? 0 : 0.77), q[1], q[3]); if (!k) b.box({ all: crop, py: null, ny: null }, q[0], q[2], 0, 1.22, q[1], q[3]); }
    const lk = SURVEY.lake, gd = SURVEY.garden, water = new THREE.MeshStandardMaterial({ color: '#3c6c80', roughness: 0.12, metalness: 0.3 });
    b.box({ py: water, all: null }, lk[0], lk[2], 0, 0.05, lk[1], lk[3]); b.box({ py: M.grass, all: null }, lk[0] - 60, lk[2] + 60, 0, 0.02, lk[1] - 60, lk[3] + 60);
    b.box({ py: M.grass, all: null }, gd[0], gd[2], 0, 0.04, gd[1], gd[3]);
    b.build(site, { cast: false });
    // the railway north of the plot: a low embankment on a 096-degree bearing, four tracks and overhead masts
    const rail = new THREE.Group(); rail.position.set(135.3, 0, SURVEY.railZ(135.3)); rail.rotation.y = -15 * PI / 180; site.add(rail);
    const rb = new Batch(FT), ballast = new THREE.MeshStandardMaterial({ color: '#77716a', roughness: 1 });
    rb.box({ all: M.earth, py: ballast }, -4200, 4200, 0, 5, -110, 110);
    for (const tz of [-70, -44, 44, 70]) for (const dz of [-2.4, 2.4]) rb.box(M.black, -4200, 4200, 5, 5.5, tz + dz - 0.2, tz + dz + 0.2);
    for (let x = -4100; x < 4200; x += 180) for (const tz of [-92, 92]) { rb.box(M.steel, x - 0.4, x + 0.4, 5, 28, tz - 0.4, tz + 0.4); rb.box(M.steel, x - 0.2, x + 0.2, 26, 26.5, Math.min(tz, tz - Math.sign(tz) * 60), Math.max(tz, tz - Math.sign(tz) * 60)); }
    rb.box(M.white, -4200, 4200, 5, 8.5, 108, 110); rb.box(M.white, -4200, 4200, 5, 8.5, -110, -108);
    rb.build(rail, { cast: false });
  }

  /* ---------- gates ---------- */
  function gate(zc, label) {
    const g = grp(site, 110.5, 0, zc), b = new Batch(FT);
    b.box(M.ext, -2, 2, 0, 22, -13.2, -10.2); b.box(M.ext, -2, 2, 0, 22, 10.2, 13.2); b.box(M.ext, -2.2, 2.2, 18, 22.5, -13.2, 13.2);
    b.box(M.jali, 1.2, 2.3, 4, 18, 10.3, 13.1);
    b.box(M.extGrey, 3, 8.5, 0, 9, -19, -13.6); b.box(M.slabGrey, 2.6, 8.9, 9, 9.5, -19.4, -13.2);
    b.box(M.alu, -0.2, 0.2, 0.3, 6, -1, 10);                                             // sliding gate, half open
    b.build(g);
    const sm = new THREE.MeshBasicMaterial({ map: signTexture('SPARSH II', { h: 200, spacing: 26 }), transparent: true });
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(17, 3.3), sm); sg.position.set(2.25, 24.2, 0); sg.rotation.y = PI / 2; g.add(sg); glow.push(sm);
    const st = box(g, M.emissive('#ffe2a6'), 0.08, 0.12, 20, 2.24, 18.1, 0); st.castShadow = false; glow.push(st.material);
    const cab = box(g, M.shopGlass, 0.1, 4, 3.6, 8.55, 3.6, -16.3); cab.castShadow = false;
    // patterned forecourt like the render
    for (let i = 0; i < 4; i++) { const s = 22 - i * 5.4; const m = box(g, i % 2 ? M.footpath : M.charLam, s, 0.06, s, 13, 0.25 + i * 0.06, 0); m.castShadow = false; }
    return label;
  }
  gate(91.3, 'Exit gate'); gate(214.9, 'Entry gate');

  /* ---------- amenities on the west side ---------- */
  {
    const g = grp(site), b = new Batch(FT);
    b.box({ py: M.grass, all: M.footpath }, 1, 36, 0.25, 0.9, 96.5, 161);
    b.box({ py: M.epdm, all: null }, 2.5, 34.5, 0.9, 0.95, 117.5, 133);
    b.box({ py: M.playBlue, all: null }, 6, 16, 0.95, 0.97, 120, 130); b.box({ py: M.saffron, all: null }, 20, 31, 0.95, 0.97, 121, 129);
    // temple: plinth, sanctum and mandap
    buildTemple(site, M);
    // clubhouse: banquet hall below, indoor games and gym above
    b.box(M.concrete, 1, 29, 0.25, 1.6, 162.2, 209.9); b.box(M.concrete, 2.5, 6, 1.6, 13.5, 163, 208); b.box(M.shopGlass, 6, 28.2, 1.6, 13.5, 163.4, 163.6);
    b.box(M.shopGlass, 28.2, 28.4, 1.6, 13.5, 163.4, 208); b.box(M.shopGlass, 6, 28.2, 1.6, 13.5, 207.8, 208);
    b.box(M.ext, 0.6, 30.4, 13.5, 27, 161.2, 210.4); b.box(M.concrete, 0.2, 30.8, 27, 28.2, 160.8, 210.8);
    b.box({ py: M.grass, all: null }, 1, 30, 28.2, 28.4, 161.6, 210);
    b.box(M.shopGlass, 30.4, 30.55, 16.5, 24, 170, 198); b.box(M.jali, 30.4, 30.6, 15.5, 25, 163.5, 168.5);
    for (let i = 0; i < 9; i++) b.box(M.slabGrey, 30.4, 30.7, 15, 25.5, 200.2 + i * 0.9, 200.6 + i * 0.9);
    // outside stair on the south
    for (let i = 0; i < 12; i++) b.box(M.concrete, 6 + i * 1.6, 7.6 + i * 1.6, 0.25, 1.6 + i * 1.0, 210.4, 214.4);
    // lawn benches
    for (const [x, z, w, d] of [[8, 137, 6, 1.6], [28, 137, 6, 1.6], [8, 158, 6, 1.6], [28, 158, 6, 1.6], [3.2, 147, 1.6, 6], [33.5, 147, 1.6, 6]]) { b.box(M.oakW, x - w / 2, x + w / 2, 2.2, 2.45, z - d / 2, z + d / 2); b.box(M.concrete, x - w / 2 + 0.3, x - w / 2 + 0.9, 0.9, 2.2, z - d / 2 + 0.2, z + d / 2 - 0.2); b.box(M.concrete, x + w / 2 - 0.9, x + w / 2 - 0.3, 0.9, 2.2, z - d / 2 + 0.2, z + d / 2 - 0.2); }
    b.build(g);
    const bar = cyl(g, M.playRed, 0.14, 0.14, 8.6, 0, 0, 0, 6); bar.rotation.z = PI / 2; bar.position.set(11, 9.1, 125);
    for (const x of [9, 13]) { for (const dx of [-0.6, 0.6]) cyl(g, M.steel, 0.03, 0.03, 6, x + dx, 3, 125, 4); box(g, M.playBlue, 1.5, 0.12, 0.7, x, 2.95, 125); }
    { // play equipment: A-frame legs for the swings, a slide with a ladder, a see-saw and two spring riders
      const strut = (mat, r, a, c) => { const A = new THREE.Vector3(...a), C = new THREE.Vector3(...c), d = C.clone().sub(A), m = cyl(g, mat, r, r, d.length(), 0, 0, 0, 8); m.position.copy(A).add(C).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return m; };
      for (const x of [6.8, 15.2]) for (const dz of [-2.6, 2.6]) strut(M.playRed, 0.13, [x, 0.97, 125 + dz], [x, 9.1, 125]);
      // slide: a deck on four posts, ladder on the west, chute running east
      const sx = 22.4, sz = 124.6, top = 5.2;
      for (const [dx, dz] of [[-1.3, -1.2], [1.3, -1.2], [-1.3, 1.2], [1.3, 1.2]]) cyl(g, M.playBlue, 0.12, 0.12, top + 2.6, sx + dx, 0.97, sz + dz, 8);
      box(g, M.playYellow, 2.8, 0.14, 2.6, sx, top, sz);
      for (const dz of [-1.2, 1.2]) { box(g, M.playRed, 2.6, 0.1, 0.1, sx, top + 2.4, sz + dz); box(g, M.playRed, 2.6, 0.1, 0.1, sx, top + 1.3, sz + dz); }
      for (const [dx, dz, ry] of [[-0.75, 0, 0.32], [0.75, 0, -0.32]]) { const r = box(g, M.playRed, 1.9, 0.12, 2.9, sx + dx, top + 2.9, sz); r.rotation.z = ry; }
      for (const dz of [-0.75, 0.75]) strut(M.steel, 0.06, [sx - 3.3, 0.97, sz + dz], [sx - 1.4, top + 0.1, sz + dz]);
      for (let i = 1; i < 6; i++) { const k = i / 6.4; box(g, M.steel, 0.1, 0.07, 1.5, sx - 3.3 + 1.9 * k, 0.97 + (top - 0.87) * k, sz); }
      const run = 7.4, drop = top - 1.5, len = Math.hypot(run, drop), ang = Math.atan2(drop, run);
      const chute = box(g, M.playYellow, len, 0.1, 1.7, 0, 0, 0); chute.position.set(sx + 1.4 + run / 2, 1.55 + drop / 2, sz); chute.rotation.z = -ang;
      for (const dz of [-0.88, 0.88]) { const lip = box(g, M.playRed, len, 0.42, 0.1, 0, 0, 0); lip.position.set(sx + 1.4 + run / 2, 1.8 + drop / 2, sz + dz); lip.rotation.z = -ang; }
      box(g, M.playYellow, 1.6, 0.1, 1.7, sx + 1.4 + run + 0.75, 1.47, sz); for (const dz of [-0.7, 0.7]) cyl(g, M.playBlue, 0.08, 0.08, 0.55, sx + 1.4 + run + 1.2, 0.97, sz + dz, 6);
      // see-saw
      const wx = 25.5, wz = 127.6; cyl(g, M.playBlue, 0.22, 0.3, 1.5, wx, 0.97, wz, 10);
      const beam = box(g, M.playRed, 9.4, 0.16, 0.6, 0, 0, 0); beam.position.set(wx, 2.6, wz); beam.rotation.z = 0.15;
      for (const s of [-1, 1]) { const st = box(g, M.playYellow, 1.2, 0.1, 0.9, 0, 0, 0); st.position.set(wx + s * 4.0, 2.72 + s * 0.6, wz); st.rotation.z = 0.15; cyl(g, M.steel, 0.04, 0.04, 0.7, wx + s * 3.3, 2.75 + s * 0.5, wz, 6); }
      // spring riders
      for (const [x, z, m] of [[21.6, 122.0, M.playRed], [24.6, 122.0, M.playBlue]]) { cyl(g, M.steel, 0.16, 0.2, 1.1, x, 0.97, z, 8); rbox(g, m, 2.0, 0.9, 0.7, x, 2.05, z, 0.25, 2); sph(g, m, 0.42, x + 0.95, 2.9, z); cyl(g, M.steel, 0.04, 0.04, 1.0, 0, 0, 0, 6).position.set(x + 0.3, 3.1, z); }
    }
    const cm = new THREE.MeshBasicMaterial({ map: signTexture('CLUB HOUSE', { h: 190 }), transparent: true });
    const cs = new THREE.Mesh(new THREE.PlaneGeometry(12, 2.2), cm); cs.position.set(30.75, 25.6, 184); cs.rotation.y = PI / 2; g.add(cs); glow.push(cm);
    bake(g);
  }

  /* ---------- planting: trees, palms, shrubs and lawn grass (see nature.js) ---------- */
  let nature;
  {
    const spots = [];
    for (let z = 6; z < 296; z += 15) if (z < 96 || z > 212) spots.push([1.7, z, 0.6 + r() * 0.3]);
    for (let x = 8; x < 104; x += 14) spots.push([x, 1.7, 0.6 + r() * 0.3]);
    for (const [x, z] of [[18.5, 147.5], [33, 100], [2.5, 116], [33.5, 134]]) spots.push([x, z, 0.75]);
    for (const [x, z, sc] of SURROUND.trees) spots.push([x, z, sc]);
    const palms = [[112, 71, 1], [112, 111, 1], [112, 195, 1], [112, 235, 0.9], [34, 97.5, 0.8], [3, 134, 0.85], [34.5, 160, 0.8], [116, 296, 1], [20, 296, 0.9], [60, 296, 0.95]];
    const shrubs = [], sh = (x, y, z, k = 3) => shrubs.push([x, y, z, k]);
    for (let x = 4.6; x < 28; x += 2.2) { sh(x, 0.9, 98.6); sh(x, 0.9, 115.6); }                    // round the temple platform
    for (let z = 100.5; z < 114; z += 2.3) sh(2.2, 0.9, z);
    for (let z = 164.5; z < 208; z += 2.7) sh(32.2, 0.25, z, 3.4);                                 // along the club house front
    for (const dx of [-14.2, -12.2, 12.2, 14.2]) sh(TOWER.C.x + dx, 0.25, TOWER.C.z + 28.4, 3.6);   // either side of the Tower C entrance
    const lawns = [[1.5, 133.2, 35.5, 160.6, 0.9], [1.5, 96.7, 35.5, 99.3, 0.9], [1.5, 114.8, 35.5, 117.4, 0.9], [0.3, 2, 3.1, 94, 0.9], [0.3, 212, 3.1, 298, 0.9]];
    nature = buildNature(site, M, { trees: spots, palms, shrubs, lawns });
  }

  /* ---------- neighbourhood and the flyover works, from the survey ---------- */
  const hood = buildNeighbourhood(site, M), fly = buildFlyover(site, M);

  /* ---------- street lamps and traffic ---------- */
  const poolTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), g = x.createRadialGradient(64, 64, 0, 64, 64, 64); g.addColorStop(0, 'rgba(255,190,120,1)'); g.addColorStop(0.5, 'rgba(255,170,100,0.35)'); g.addColorStop(1, 'rgba(255,160,90,0)'); x.fillStyle = g; x.fillRect(0, 0, 128, 128); return new THREE.CanvasTexture(c); })();
  const lampPools = new THREE.MeshBasicMaterial({ map: poolTex, color: '#ffffff', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false });
  {
    // single-arm lamps on the west kerb of the main road (the median is a building site), double-arm ones on the cross road's median
    const I = new THREE.Matrix4(), pb = new Batch(), hb = new Batch();
    const pole = new THREE.CylinderGeometry(0.25, 0.38, 30, 6); pole.translate(0, 15, 0); pb.geo(M.alu, pole, I);
    const arm = new THREE.BoxGeometry(9, 0.3, 0.3); arm.translate(4.5, 30, 0); pb.geo(M.alu, arm, I);
    const hd = new THREE.BoxGeometry(3, 0.28, 1.1); hd.translate(8, 29.75, 0); hb.geo(M.lampGlow, hd, I);
    const posts = [];
    for (let z = -2600; z < 2600; z += 120) if (z < 280 || z > 400) posts.push([137, z, 0], [281, z + 60, PI]);
    for (let x = -2500; x < 80; x += 130) posts.push([x, 339.2, PI / 2], [x, 339.2, -PI / 2]);
    const pool = new THREE.PlaneGeometry(96, 96); pool.rotateX(-PI / 2);
    const im1 = new THREE.InstancedMesh(pb.geometryFor(M.alu), M.alu, posts.length), im2 = new THREE.InstancedMesh(hb.geometryFor(M.lampGlow), M.lampGlow, posts.length), im3 = new THREE.InstancedMesh(pool, lampPools, posts.length);
    posts.forEach(([x, z, ry], i) => {
      dummy.position.set(x, 0.4, z); dummy.rotation.set(0, ry, 0); dummy.scale.set(1, 1, 1); dummy.updateMatrix(); im1.setMatrixAt(i, dummy.matrix); im2.setMatrixAt(i, dummy.matrix);
      dummy.position.set(x + Math.cos(ry) * 12, 0.16, z - Math.sin(ry) * 12); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); im3.setMatrixAt(i, dummy.matrix);
    });
    im3.renderOrder = 2; site.add(im1, im2, im3);
  }
  const cars = [];
  let fleet, covers, realVehicles, traffic = null, parkedReal = null, loading = null, detail = false;
  {
    // traffic keeps left: northbound on the plot-side service lane, southbound on the far one; the cross road stops at the junction
    const GROUND = 14, DECK = 6, N = GROUND + DECK, parked = [], laneW = [147, 160], laneE = [258, 271];
    for (let i = 0; i < 9; i++) parked.push([122 + (i % 2) * 2, 30 + i * 29 + (i > 2 ? 14 : 0) + (i > 5 ? 14 : 0), PI / 2 + 0.5]);
    for (const [x, z] of [[58, 91], [30, 216], [70, 216]]) parked.push([x, z, PI / 2]);
    // stilt parking under Towers A and C: nose-in along the west side, two cars to a bay
    for (const key of ['C', 'A']) [-23.7, -17.8, -10.0, 4.0, 10.0, 17.8, 23.7].forEach((z, k) => { if ((k * 5 + (key === 'A' ? 2 : 0)) % 7 < 5) parked.push([TOWER[key].x - 37.3, TOWER[key].z + z, k % 2 ? PI / 2 : -PI / 2]); });
    const total = N + parked.length;                  // light stand-ins for every car; the real models replace them when you are on foot (vehicles.js)
    fleet = carFleet(site, M, total, i => (i * 7 + 3) % 5);
    const cols = ['#b4b4b0', '#bcbcb8', '#9a9ea3', '#70757c', '#3a3f47', '#741a1d', '#2c4666', '#1b1c1e', '#9a9486', '#b0b0ac'], c = new THREE.Color();
    for (let i = 0; i < total; i++) fleet.tint(i, c.set(cols[(r() * cols.length) | 0]));
    for (let i = 0; i < GROUND; i++) {
      const ns = i < 9, dir = i % 2 ? 1 : -1;
      cars.push(ns ? { ns, x: (dir < 0 ? laneW : laneE)[i % 4 < 2 ? 0 : 1], p: -1400 + r() * 3000, v: (30 + r() * 22) * dir, ry: dir > 0 ? 0 : PI, lo: -1700, hi: 1900 }
        : { ns, z: dir > 0 ? 328 : 350, p: -1500 + r() * 1500, v: (26 + r() * 16) * dir, ry: dir > 0 ? PI / 2 : -PI / 2, lo: -1700, hi: 108 });
    }
    for (let i = 0; i < DECK; i++) {                 // on the flyover: west deck northbound, east deck southbound
      const dir = i % 2 ? 1 : -1;
      cars.push({ ns: true, deck: true, x: fly.lanes[dir < 0 ? 0 : 1] + (i % 4 < 2 ? -5 : 5), p: fly.ends[0] + r() * (fly.ends[1] - fly.ends[0]), v: (44 + r() * 20) * dir, ry: dir > 0 ? 0 : PI, lo: fly.ends[0], hi: fly.ends[1] });
    }
    dummy.scale.set(1, 1, 1);
    for (let i = 0; i < N; i++) { dummy.position.set(0, -60, 0); dummy.rotation.set(0, 0, 0); dummy.updateMatrix(); fleet.set(i, dummy.matrix); }
    parked.forEach(([x, z, ry], k) => { dummy.position.set(x, 0.25, z); dummy.rotation.set(0, ry, 0); dummy.updateMatrix(); fleet.set(N + k, dummy.matrix); });
    fleet.commit(); cars.N = N;
    // footprints, for anyone walking round them
    const under = [[TOWER.C.x - 37.3, TOWER.C.z - 17.8, PI / 2], [TOWER.C.x - 37.3, TOWER.C.z + 10.0, -PI / 2], [TOWER.A.x - 37.3, TOWER.A.z + 17.8, PI / 2]];
    covers = coveredCars(site, under);
    cars.parked = parked.map(([x, z, ry]) => { const cs = Math.abs(Math.cos(ry)), sn = Math.abs(Math.sin(ry)); return [x, z, (5.8 * cs + 14 * sn) / 2, (14 * cs + 5.8 * sn) / 2]; });
    for (const [x, z] of under) cars.parked.push([x, z, 7.3, 3.0]);
    // real cars in the parked positions
    const mix = ['city', 'wagonr', 'swift', 'city', 'city', 'creta', 'city', 'wagonr', 'swift', 'city', 'city'], spots = { city: [], wagonr: [], swift: [], creta: [], activa: [], scooter: [], fz16: [], cycle: [] };
    const tints = { city: ['#8d9196', '#e6e6e2', '#2a2d33', '#6e1418', '#b9b5a8', '#3a4a5e'], wagonr: ['#e8e8e4', '#a7abb0', '#b4a98f', '#35506e', '#7b7f85', '#6a1c22'], creta: ['#e9e9e6', '#111214', '#8c0d0d'] };
    const zoneOf = (x, z) => (x > 100 ? 'E' : z < 130 ? 'C' : z > 180 ? 'A' : 'E');          // under Tower C, under Tower A, or out in the open
    parked.forEach(([x, z, ry], k) => { const key = mix[k % mix.length], t = tints[key]; spots[key].push([x, 0.25, z, ry, t && t[(k * 3 + (k >> 2)) % t.length], zoneOf(x, z)]); });
    // two-wheelers: rows beside the stair core under Towers C and A, one row at the north end, a few by the Tower C entrance
    const two = ['activa', 'fz16', 'activa', 'scooter', 'activa', 'activa', 'scooter', 'activa', 'activa', 'fz16', 'activa', 'scooter'];
    let n2 = 0; const bike = (x, z, ry) => { spots[two[n2++ % two.length]].push([x, 0.25, z, ry + (r() - 0.5) * 0.12, null, zoneOf(x, z)]); cars.parked.push([x, z, 1.1, 1.1]); };
    for (const [key, core, south] of [['C', 6.95, true], ['A', 8, false]]) {
      const T = TOWER[key];
      for (const dx of [-20.6, -15.6, -13.2, -10.8]) { bike(T.x + dx, T.z - core - 3.5, PI); if (south) bike(T.x + dx, T.z + core + 3.5, 0); }
      for (const dx of [-16.6, -14.2, -11.8, -9.4]) bike(T.x + dx, T.z - 20.8, 0);
      for (const dx of [-3.4, -1.2]) { spots.cycle.push([T.x + dx, 0.25, T.z - 21, 0.08, null, key]); cars.parked.push([T.x + dx, T.z - 21, 0.9, 1.1]); }
    }
    for (const dx of [-18.8, -16.4, 16.6]) bike(TOWER.C.x + dx, TOWER.C.z + 31.4, PI);
    spots.cycle.push([31.6, 0.25, 214.6, PI / 2, null, 'E']);                               // one left by the club house stair
    // The real models (31 MB, about two million triangles) are fetched the first time you walk the grounds, never before.
    realVehicles = () => loading || (loading = (async () => {
      parkedReal = await parkVehicles(site, spots);
      const drive = []; for (let i = 0; i < N; i++) drive.push(['city', 'swift', 'city'][i % 3]);
      const t = await movingFleet(site, drive, { city: tints.city }); if (t.ready) traffic = t;
      site.userData.setDetail(detail); if (site.userData.onVehicles) site.userData.onVehicles();
    })());
  }

  /* ---------- flat marker for the overview ---------- */
  const marker = new THREE.Group();
  {
    const geo = new THREE.BoxGeometry(45.4, 10.2, 28.4); geo.translate(22.2, 4.9, 13.6);
    const fill = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    const edge = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ color: '#ffd27a' }));
    marker.add(fill, edge); marker.position.set(FLAT_ORIGIN.x, FLAT_ORIGIN.y, FLAT_ORIGIN.z); marker.userData = { fill };
    fill.userData.noPick = edge.userData.noPick = true; fill.renderOrder = 4;
    site.add(marker);
  }

  site.userData = {
    towerC: tC, marker, named: hood.named, fly, ground: buildGround(site, M, tC.g, TOWER, cars.parked), natureReady: Promise.all([nature.ready, covers]), eye: [70, 150],
    // k: 0 by day, 1 at night
    // close views (on foot, or the society and tower overviews) get the real traffic models; from inside the flat the light stand-ins do
    // on foot the real vehicle models are shown; every other view uses the light stand-ins, which look the same from a distance
    loadVehicles: () => realVehicles(),                     // resolves once the real vehicle models are in the scene
    setDetail(on) {
      detail = on; if (on) realVehicles();
      const real = on && !!parkedReal;
      if (parkedReal) parkedReal.show(real); if (traffic) traffic.show(real); fleet.show(!real);
    },
    // called while walking: the cars under a tower are only worth drawing when you are near that tower
    cullVehicles() { const z = site.userData.eye[1]; if (parkedReal) parkedReal.cull(zone => zone === 'C' ? z < TOWER.C.z + 110 : zone === 'A' ? z > TOWER.A.z - 110 : true); },
    setWet(k) { M.asphalt.roughness = lerp(1, 0.32, k); M.asphalt.color.setScalar(lerp(1, 0.55, k)); M.paver.roughness = lerp(1, 0.45, k); M.paver.color.setScalar(lerp(1, 0.7, k)); M.footpath.roughness = lerp(0.9, 0.5, k); },
    setNight(k) {
      M.towerGlassLit.emissiveIntensity = 1.7 * k; M.shopGlass.emissiveIntensity = 1.3 * k;
      for (const m of hood.mats) m.emissiveIntensity = 0.75 * k;
      M.lampGlow.color.setRGB(2.4 * k, 1.9 * k, 1.2 * k); lampPools.opacity = 0.16 * k;
      M.headlight.color.setRGB(0.8 + 2.6 * k, 0.82 + 2.4 * k, 0.84 + 1.8 * k); M.taillight.color.setRGB(0.42 + 2.2 * k, 0.02, 0.02);
      for (const m of glow) { if (m.isMeshBasicMaterial) m.color.setScalar(0.55 + 1.6 * k); else m.emissiveIntensity = 0.4 + 4 * k; }
    },
    tick(dt) {
      const real = traffic && detail, eye = site.userData.eye; if (real) traffic.begin();
      for (let i = 0; i < cars.N; i++) {
        const c = cars[i]; c.p += c.v * dt; if (c.p > c.hi) c.p = c.lo; if (c.p < c.lo) c.p = c.hi;
        if (c.ns) dummy.position.set(c.x, c.deck ? fly.deckTop(c.p) + 0.12 : 0.06, c.p); else dummy.position.set(c.p, 0.05, c.z);
        dummy.rotation.set(0, c.ry, 0); dummy.scale.setScalar(c.deck && !fly.finished ? 0.0001 : 1); dummy.updateMatrix();
        if (real) traffic.set(i, dummy.matrix, Math.hypot(dummy.position.x - eye[0], dummy.position.z - eye[1]) < 700); else fleet.set(i, dummy.matrix);
      }
      if (real) traffic.end(); else fleet.moved();
    },
  };
  return site;
}
