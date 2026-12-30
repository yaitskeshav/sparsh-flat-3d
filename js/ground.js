// Ground level: Tower C's entrance foyer and lift passage, plus what a person on foot can and cannot walk through.
// Lobby geometry is in tower coordinates (feet, origin at the tower centre); colliders and spots are in site feet.
import * as THREE from 'three';
import { Batch, box, rbox, cyl, sph, grp, bake, interactive, BUS, clamp } from './core.js';
import { signTexture } from './tex.js';
import { buildCabin } from './lift.js';

export function buildGround(site, M, towerG, TOWER, parked = []) {
  const g = grp(towerG), b = new Batch(0.3048), FH = 0.3, CH = 11.6, T = TOWER.C;
  const wall = M.paint, stone = M.marble;
  // floor and ceiling of the passage (in front of the lifts) and the foyer to its south
  b.box({ py: M.tile, all: M.slabGrey }, -7.54, 7.54, 0, FH, -10.7, 10.7); b.box({ py: M.tile, all: M.slabGrey }, -10.2, 10.2, 0, FH, 10.7, 27.2);
  b.box({ ny: M.paintCeil, all: null }, -7.54, 7.54, CH, CH + 0.1, -10.7, 10.7); b.box({ ny: M.paintCeil, all: null }, -10.2, 10.2, CH, CH + 0.1, 10.7, 27.2);
  for (let i = 0; i < 12; i++) b.box(M.walnutW, -4.5, 4.5, CH - 0.28, CH, 12.0 + i * 1.2, 12.3 + i * 1.2);            // slatted timber ceiling over the foyer
  // walls: the shop block closes the east side; these close the rest
  b.box(wall, -7.9, -7.54, FH, CH, -10.7, -6.95); b.box(wall, -7.9, -7.54, FH, CH, 6.95, 10.7); b.box(wall, -7.54, 7.54, FH, CH, -10.7, -10.4);
  b.box(stone, -7.54, -7.44, FH, CH, -6.95, 6.95);                                                                            // stone cladding on the stair enclosure
  b.box(wall, -10.56, -10.2, FH, CH, 10.7, 27.2); b.box(wall, -10.2, -7.54, FH, CH, 10.7, 11.06);
  b.box(stone, 7.44, 7.54, FH, CH, -10.4, 1.25); b.box(stone, 7.44, 7.54, FH, CH, 4.75, 10.7); b.box(stone, 7.44, 7.54, FH + 7.1, CH, 1.25, 4.75); b.box(wall, 7.54, 10.2, FH, CH, 10.7, 10.9); b.box(M.walnutW, 10.14, 10.2, FH, CH, 10.7, 27.2);
  // glazed entrance front with an open doorway in the middle, and two steps down to the approach road
  for (const [x0, x1] of [[-10.2, -3.2], [3.2, 10.2]]) { b.box(M.alu, x0, x1, FH, FH + 0.3, 27.05, 27.3); b.box(M.alu, x0, x1, 9.2, 9.5, 27.05, 27.3); }
  for (const x of [-10.2, -6.7, -3.3, 3.2, 6.6, 10.0]) b.box(M.alu, x, x + 0.2, FH, 9.5, 27.05, 27.3);
  b.box(M.ext, -10.56, 10.56, 9.5, CH + 0.9, 27.0, 27.6);
  b.box(M.footpath, -5, 5, 0, 0.15, 27.3, 29.4);
  b.build(g);
  for (const [x0, x1] of [[-10.0, -3.3], [3.4, 10.0]]) { const gl = box(g, M.glass, x1 - x0, 8.6, 0.04, (x0 + x1) / 2, FH + 0.3, 27.18); gl.castShadow = false; gl.renderOrder = 3; gl.userData.keep = true; }
  // automatic sliding glass doors across the entrance: they part as someone walks up, and slide back behind the fixed panes
  const frontDoor = { k: 0, leaves: [] };
  for (const sx of [-1, 1]) {
    const lf = grp(g, sx * 1.6, FH, 27.08); lf.userData.keep = true;
    const gl = box(lf, M.glass, 3.12, 8.72, 0.05, 0, 0.12, 0); gl.castShadow = false; gl.renderOrder = 3;
    for (const y of [0.04, 8.8]) box(lf, M.alu, 3.2, 0.12, 0.09, 0, y, 0); for (const x of [-1.56, 1.56]) box(lf, M.alu, 0.08, 8.88, 0.09, x, 0.04, 0);
    rbox(lf, M.steel, 0.07, 1.5, 0.16, -sx * 1.3, 3.5, 0, 0.02, 1);
    frontDoor.leaves.push([lf, sx]);
  }
  frontDoor.tick = (dt, near) => {
    const to = near ? 1 : 0, d = to - frontDoor.k; if (Math.abs(d) < 1e-4) return false;
    frontDoor.k += Math.sign(d) * Math.min(Math.abs(d), dt / 1.1); const e = frontDoor.k * frontDoor.k * (3 - 2 * frontDoor.k);
    for (const [lf, sx] of frontDoor.leaves) lf.position.x = sx * (1.6 + 3.1 * e);
    return true;
  };
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.5), new THREE.MeshBasicMaterial({ map: signTexture('TOWER C', { h: 170, spacing: 22 }), transparent: true })); sign.position.set(0, 10.6, 27.62); g.add(sign);
  // reception desk, waiting bench, planters, letter boxes
  const f = grp(g);
  rbox(f, M.walnut, 1.8, 3.4, 6.4, -8.6, FH, 17.6, 0.05, 1); box(f, stone, 2.1, 0.12, 6.7, -8.55, FH + 3.4, 17.6); box(f, M.brass, 0.04, 0.5, 4.0, -7.68, FH + 2.2, 17.6);
  rbox(f, M.sofa, 2.4, 0.6, 7.0, 8.8, FH + 0.5, 19.0, 0.12); rbox(f, M.sofa, 0.5, 1.5, 7.0, 9.75, FH + 0.9, 19.0, 0.14); for (const z of [16.2, 21.8]) box(f, M.black, 2.2, 0.5, 0.1, 8.8, FH, z);
  for (const [x, z] of [[-9.2, 25.5], [9.2, 25.5], [-6.6, -9.6]]) { cyl(f, M.potChar, 0.75, 0.6, 1.5, x, FH, z, 18); for (let i = 0; i < 6; i++) sph(f, i % 2 ? M.leaf : M.leafDark, 0.7, x + Math.cos(i * 1.05) * 0.5, FH + 2.2 + (i % 3) * 0.7, z + Math.sin(i * 1.05) * 0.5, 1, 1.2, 1, 8); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 7; j++) box(f, M.steel, 0.04, 0.5, 0.62, -10.18, FH + 3.2 + i * 0.6, 12.6 + j * 0.7);
  bake(f); interactive(f, { name: 'Tower C entrance foyer', hint: 'Reception, waiting bench and letter boxes (proposed fit-out)' });
  // lifts: same shafts as upstairs
  const lg = grp(g), glowM = new THREE.MeshBasicMaterial({ color: '#ffb061' });
  for (const z of [-3.25, 3.0]) {
    if (z < 0) { box(lg, M.steel, 0.06, 7, 1.65, 7.45, FH, z - 0.84); box(lg, M.steel, 0.06, 7, 1.65, 7.45, FH, z + 0.84); }
    box(lg, M.black, 0.1, 7.34, 0.2, 7.42, FH, z - 1.86); box(lg, M.black, 0.1, 7.34, 0.2, 7.42, FH, z + 1.86); box(lg, M.black, 0.1, 0.3, 3.92, 7.42, FH + 7.04, z);      // proud of the cabin's own steel reveal, never in its planes
    if (z < 0) { const ind = box(lg, glowM, 0.04, 0.22, 0.6, 7.42, FH + 7.55, z); ind.castShadow = false; ind.userData.keep = true; }
  }
  box(lg, M.steel, 0.05, 0.7, 0.35, 7.44, FH + 3.6, -0.12);
  bake(lg); interactive(lg, { name: 'Lift call button', hint: 'Click to call the lift', noCard: true, click: () => BUS.emit('lift', { call: 'G' }) });
  const gate = { blocked: () => true };
  const cabin = buildCabin(g, { x0: 7.5, y0: FH, zc: 3.0, reveal: 0.08, onButton: f => BUS.emit('lift', { press: f }), onDoor: () => BUS.emit('lift', { call: 'G' }) });
  // the lobby is lit round the clock
  const strip = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.2, 1.7) });
  for (const [x, z, w, d] of [[0, 0, 0.3, 18], [0, 19, 0.3, 13], [-6, 19, 0.3, 13], [6, 19, 0.3, 13]]) { const m = box(g, strip, w, 0.05, d, x, CH - 0.33 * (z ? 1 : 0.1), z); m.castShadow = false; }
  for (const [x, z] of [[0, 0], [0, 19]]) { const p = new THREE.PointLight('#fff0dc', 7, 14, 2); p.position.set(x, 9.5, z); g.add(p); }

  /* ---------- where feet cannot go (site feet) ---------- */
  const col = [], add = (x0, z0, x1, z1) => col.push({ x0: Math.min(x0, x1), y0: Math.min(z0, z1), x1: Math.max(x0, x1), y1: Math.max(z0, z1) });
  const tw = (C, x0, z0, x1, z1) => add(C.x + x0, C.z + z0, C.x + x1, C.z + z1);
  // Tower C: shop block, stair enclosure, lobby walls and furniture
  tw(T, 13.8, -27.2, 46.6, 29); tw(T, 7.3, -27.2, 13.8, 0.15); tw(T, 10.2, 5.85, 13.8, 29); tw(T, 7.3, 5.85, 10.2, 10.7); tw(T, 7.3, 0.15, 7.72, 1.35); tw(T, 7.3, 4.65, 7.72, 5.85);
  col.push({ x0: T.x + 7.3, y0: T.z + 1.35, x1: T.x + 7.72, y1: T.z + 4.65, on: () => gate.blocked() });   // the lift doors tw(T, 2, -27.2, 7.54, -10.7); tw(T, -22.1, -6.95, -7.54, 6.95);
  tw(T, -7.9, -10.7, -7.54, -6.95); tw(T, -7.9, 6.95, -7.54, 10.7); tw(T, -7.54, -11.06, 7.54, -10.7); tw(T, -10.56, 10.7, -10.2, 27.3); tw(T, -10.2, 10.7, -7.54, 11.06);
  tw(T, -10.2, 27.0, -3.2, 27.4); tw(T, 3.2, 27.0, 10.2, 27.4); tw(T, -9.6, 14.3, -7.5, 20.9); tw(T, 7.6, 15.4, 10.2, 22.6);
  for (const x of [-42, -30, -18, -6]) for (const z of [-27.5, -14, 0, 14, 27.5]) { if (x === -6 && z > -5) continue; tw(T, x - 0.9, z - 0.9, x + 0.9, z + 0.9); }
  // Towers A and B: shops, foyers and columns
  const A = TOWER.A, B = TOWER.B;
  tw(A, 2, -27.2, 46.6, 31.4); tw(A, -22, -8, 2, 8); tw(A, -30, 8, 2, 31.4);
  for (const x of [-42, -30, -18, -6]) for (const z of [-27.5, -14, 0, 14, 27.5]) tw(A, x - 0.9, z - 0.9, x + 0.9, z + 0.9);
  tw(B, 3, -46.6, 30.2, 48); tw(B, -14, -10, 3, 10);
  for (const x of [-22, -10]) for (const z of [-44, -30, -16, 0, 16, 30, 44]) tw(B, x - 0.9, z - 0.9, x + 0.9, z + 0.9);
  // amenities, ramps, gates
  add(0.6, 161.2, 30.8, 214.6); add(6.2, 102.6, 15, 105.5); add(6.2, 108.5, 15, 111.4); add(6.2, 105.5, 10.6, 108.5); for (const [x, z] of [[17.6, 102.4], [27, 102.4], [17.6, 111.6], [27, 111.6]]) add(x - 0.5, z - 0.5, x + 0.5, z + 0.5); add(23.5, 122.5, 28.5, 135.5); add(6.5, 123, 15.5, 127); add(5.4, 18, 17.6, 76); add(5.4, 228, 17.6, 286);
  for (const zc of [91.3, 214.9]) { add(108.5, zc - 13.2, 112.7, zc - 10.2); add(108.5, zc + 10.2, 112.7, zc + 13.2); add(113.5, zc - 19.4, 119.4, zc - 13.2); }
  for (const [x, z, hx, hz] of parked) add(x - hx, z - hz, x + hx, z + hz);
  // the temple platform is climbed by its east stair only
  add(3.0, 99.4, 29.1, 100.1); add(3.0, 113.9, 29.1, 114.6); add(3.0, 99.4, 3.7, 114.6); add(28.4, 99.4, 29.1, 103.9); add(28.4, 110.1, 29.1, 114.6); add(28.3, 103.3, 31.6, 103.9); add(28.3, 110.1, 31.6, 110.7);

  const S = (name, x, z, yaw) => ({ name, x, z, yaw });
  return {
    group: g, colliders: col, bounds: [1.5, 1.5, 133.5, 298.5], cabin, gate, tower: { x: T.x, z: T.z },
    // what is underfoot, in feet above the road: lobby tile, the raised garden, the temple platform
    heightAt(x, z) {
      if (x > 3.8 && x < 28.3 && z > 100.2 && z < 113.8) return 2.4;
      if (x > 28.3 && x < 31.3 && z > 104 && z < 110) return 0.9 + 1.5 * clamp((31.3 - x) / 3, 0, 1);
      if (x > 1 && x < 36 && z > 96.5 && z < 161) return 0.9;
      const tx = x - T.x, tz = z - T.z; if (tx > -10.5 && tx < 14 && tz > -11 && tz < 27.3) return FH;
      return 0.25;
    },
    grassAt(x, z) { return x > 1 && x < 36 && z > 96.5 && z < 161 && !(x > 3 && x < 31.3 && z > 99.4 && z < 114.6) && !(x > 2.5 && x < 34.5 && z > 117.5 && z < 133); },
    spots: [S('Entry gate', 104, 214.9, 270), S('Tower C entrance', T.x, T.z + 36, 0), S('Lift lobby', T.x - 1, T.z + 4, 80), S('Parking', T.x - 30, T.z + 21, 300), S('Temple', 45, 107, 270), S('Play area', 43, 125, 270), S('Lawn', 43, 147, 270), S('Club house and gym', 52, 180, 262)],
    frontDoor, doorAt: { x: T.x, z: T.z + 27.1 },
    liftGround: { x: T.x + 3.5, z: T.z + 3.0, yaw: 270 },      // where you stand after riding down
    liftFlat: { x: -3.4, z: -3.0, yaw: 110 },                    // flat-local feet, in the 11th-floor lobby facing the main door
  };
}
