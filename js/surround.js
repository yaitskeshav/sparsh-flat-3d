// The world outside the plot: neighbouring buildings, the flyover under construction, trees and far-field massing.
// Coordinates in site feet (x east, z south, origin at the plot's north-west corner). Positions of named
// neighbours and the flyover come from a survey of Google Maps imagery (see SURVEY below); the rest is fill.
import * as THREE from 'three';
import { Batch, rng, lerp } from './core.js';
import { SURVEY } from './survey.js';

const r = rng(2024);
const M2F = 3.28084;

/* ---------- trees ---------- */
const trees = [];
for (const a of SURVEY.treeAreas) {
  if (a.grid) { for (let x = a.rect[0] + 12; x < a.rect[2]; x += a.grid) for (let z = a.rect[1] + 12; z < a.rect[3]; z += a.grid) trees.push([x + r() * 5, z + r() * 5, 0.42 + r() * 0.16]); continue; }
  for (let i = 0; i < a.n; i++) {
    const x = lerp(a.rect[0], a.rect[2], r()), z = lerp(a.rect[1], a.rect[3], r());
    if (SURVEY.blocked(x, z, 12)) continue;
    trees.push([x, z, 0.6 + r() * 0.8]);
  }
}
export const SURROUND = { trees };

/* ---------- facade texture: one bay by one storey, repeated over each building ---------- */
function facade(seed, lit) {
  const W = 256, H = 192, c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d'), q = rng(seed);
  x.fillStyle = lit ? '#000' : '#ffffff'; x.fillRect(0, 0, W, H);
  if (!lit) {                                   // slab band, balcony upstand, weather streaks
    x.fillStyle = 'rgba(0,0,0,0.10)'; x.fillRect(0, 0, W, 10);
    x.fillStyle = 'rgba(0,0,0,0.05)'; for (let i = 0; i < 30; i++) x.fillRect(q() * W, 10, 1 + q() * 2, 30 + q() * 90);
    x.fillStyle = 'rgba(0,0,0,0.16)'; x.fillRect(132, 118, 112, 64);       // balcony recess
    x.fillStyle = 'rgba(255,255,255,0.5)'; x.fillRect(132, 150, 112, 5);
    x.fillStyle = '#d9dcdc'; x.fillRect(96, 132, 22, 16);                   // AC outdoor unit
  }
  const win = (wx, wy, ww, wh, on) => {
    x.fillStyle = lit ? (on ? (q() < 0.8 ? '#ffd9a3' : '#d8e8ff') : '#020304') : '#2c3a44'; x.fillRect(wx, wy, ww, wh);
    if (!lit) { x.fillStyle = 'rgba(255,255,255,0.22)'; x.fillRect(wx, wy, ww, wh * 0.4); x.strokeStyle = '#8b8f92'; x.lineWidth = 2; x.strokeRect(wx, wy, ww, wh); x.beginPath(); x.moveTo(wx + ww / 2, wy); x.lineTo(wx + ww / 2, wy + wh); x.stroke(); }
  };
  win(22, 60, 62, 78, q() < 0.4); win(146, 66, 84, 84, q() < 0.35);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
  if (!lit) t.colorSpace = THREE.SRGBColorSpace; else t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
// a unit box whose roof and base sample one plain wall texel, so only the four sides carry windows
function sideBox() {
  const g = new THREE.BoxGeometry(1, 1, 1); g.translate(0, 0.5, 0);
  const uv = g.attributes.uv; for (let i = 8; i < 16; i++) uv.setXY(i, 0.01, 0.99);
  return g;
}

export function buildNeighbourhood(site, M) {
  const dummy = new THREE.Object3D(), col = new THREE.Color(), geo = sideBox(), plain = new THREE.BoxGeometry(1, 1, 1); plain.translate(0, 0.5, 0);
  // named and surveyed buildings first, then fill the mapped built-up areas at their typical heights
  const list = SURVEY.buildings.map(b => ({ ...b }));
  const hits = (x, z, w, d, pad, set) => set.some(b => Math.abs(b.x - x) < (b.w + w) / 2 + pad && Math.abs(b.z - z) < (b.d + d) / 2 + pad);
  const inRect = (q, x, z) => x > q[0] && x < q[2] && z > q[1] && z < q[3];
  const open = [SURVEY.garden, ...SURVEY.fields.map(f => f[0])];                         // land that stays unbuilt
  // 1. scattered clusters of taller blocks
  for (const a of SURVEY.fill.filter(f => f.size[0] >= 40)) {
    for (let i = 0; i < a.n; i++) {
      const w = a.size[0] + r() * (a.size[1] - a.size[0]), d = a.size[0] + r() * (a.size[1] - a.size[0]);
      const x = lerp(a.rect[0], a.rect[2], r()), z = lerp(a.rect[1], a.rect[3], r());
      if (SURVEY.blocked(x, z, Math.max(w, d) / 2 + 6)) continue;
      if (hits(x, z, w, d, 14, list)) continue;
      list.push({ x, z, w, d, floors: Math.round(lerp(a.floors[0], a.floors[1], r() * r())), color: a.colors[(r() * a.colors.length) | 0], rot: a.rot || 0 });
    }
  }
  // 2. low-rise areas: streets on a grid, each block two back-to-back terraces of row houses (how these societies are built)
  const solid = list.slice(), lanes = [], blocks = [], LANE = 20;
  for (const a of SURVEY.fill.filter(f => f.size[0] < 40)) {
    const [x0, z0, x1, z1] = a.rect, alongX = r() < 0.5, depth = lerp(a.size[0], a.size[1], 0.55) + 4, bd = depth * 2 + 5;
    const U0 = alongX ? x0 : z0, U1 = alongX ? x1 : z1, W0 = alongX ? z0 : x0, W1 = alongX ? z1 : x1;
    for (let w = W0 + 6; w + bd < W1; w += bd + LANE) {
      for (let u = U0 + 6; u + 60 < U1;) {
        const len = Math.min(U1 - u, 170 + Math.round(r() * 5) * 33), cu = u + len / 2, cw = w + bd / 2;
        const bx = alongX ? cu : cw, bz = alongX ? cw : cu, bw = alongX ? len : bd, bdz = alongX ? bd : len;
        u += len + LANE;
        let ok = true; for (const fx of [-0.5, 0, 0.5]) for (const fz of [-0.5, 0, 0.5]) { const px = bx + fx * (bw + LANE), pz = bz + fz * (bdz + LANE); if (SURVEY.blocked(px, pz, 14) || open.some(q => inRect(q, px, pz))) ok = false; }
        if (!ok || hits(bx, bz, bw, bdz, 4, solid) || r() < 0.06) continue;
        lanes.push([bx, bz, bw + LANE, bdz + LANE]); blocks.push([bx, bz, bw, bdz]);
        for (const row of [0, 1]) {
          for (let h = 3; h + 40 < len;) {
            const bays = 3 + Math.floor(r() * 6), tl = Math.min(bays * 11, len - h - 3); if (tl < 30) break;
            const gap = r() < 0.16;                         // an empty plot now and then
            if (!gap) {
              const tu = u - LANE - len + h + tl / 2, tw = w + (row ? depth + 5 + depth / 2 - 1 : depth / 2 + 1), td = depth - 3 - r() * 4;
              list.push({ x: alongX ? tu : tw, z: alongX ? tw : tu, w: alongX ? tl : td, d: alongX ? td : tl, floors: Math.round(lerp(a.floors[0], a.floors[1], r())), color: a.colors[(r() * a.colors.length) | 0], bays: Math.round(tl / 11) });
            }
            h += tl + (r() < 0.3 ? 6 + r() * 10 : 0.8);
          }
        }
      }
    }
  }
  // street surface under each block, and the block's own ground a little above it
  {
    const lm = new THREE.MeshStandardMaterial({ color: '#56524c', roughness: 0.95 }), bm = new THREE.MeshStandardMaterial({ color: '#b3a78f', roughness: 1 });
    const li = new THREE.InstancedMesh(plain, lm, lanes.length), bi = new THREE.InstancedMesh(plain, bm, blocks.length);
    lanes.forEach((q, i) => { dummy.position.set(q[0], -0.5, q[1]); dummy.rotation.set(0, 0, 0); dummy.scale.set(q[2], 0.9, q[3]); dummy.updateMatrix(); li.setMatrixAt(i, dummy.matrix); });
    blocks.forEach((q, i) => { dummy.position.set(q[0], -0.5, q[1]); dummy.rotation.set(0, 0, 0); dummy.scale.set(q[2], 1.5, q[3]); dummy.updateMatrix(); bi.setMatrixAt(i, dummy.matrix); bi.setColorAt(i, col.setHSL(0.1, 0.16, 0.6 + r() * 0.1)); });
    li.receiveShadow = bi.receiveShadow = true; li.userData.noPick = bi.userData.noPick = true; site.add(li, bi);
  }
  // group by storey count so each group's texture repeats once per floor
  const groups = new Map();
  for (const b of list) { const k = Math.max(1, Math.min(16, b.floors)) + (b.bays ? b.bays / 100 : 0); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(b); }
  const day = facade(5, false), night = facade(5, true), mats = [];
  const roofs = [], tanks = [];
  for (const [key, bs] of groups) {
    const floors = Math.floor(key), map = day.clone(), em = night.clone();
    const mat = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.92 });
    mat.userData.floors = floors; mats.push(mat);
    // bays: one per ~11 ft of frontage; the same repeat serves all buildings in the group, close enough at this distance
    const avg = bs.reduce((s, b) => s + (b.w + b.d) / 2, 0) / bs.length;
    for (const t of [map, em]) { t.repeat.set(bs[0].bays || Math.max(2, Math.round(avg / 11)), floors); t.needsUpdate = true; }
    const im = new THREE.InstancedMesh(geo, mat, bs.length);
    bs.forEach((b, i) => {
      const h = b.floors * 10 + 3;
      dummy.position.set(b.x, 0, b.z); dummy.rotation.set(0, (b.rot || 0) * Math.PI / 180, 0); dummy.scale.set(b.w, h, b.d); dummy.updateMatrix();
      im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, col.set(b.color || '#e6dccb'));
      roofs.push([b, h]); if (b.floors > 2) tanks.push([b, h]);
    });
    im.castShadow = true; im.receiveShadow = true; site.add(im);
  }
  // parapets and roof-top water tanks / stair heads give the skyline its texture
  const rm = new THREE.MeshStandardMaterial({ color: '#b9b3a8', roughness: 0.95 }), tm = new THREE.MeshStandardMaterial({ color: '#d8d8d4', roughness: 0.8 });
  const ri = new THREE.InstancedMesh(plain, rm, roofs.length), ti = new THREE.InstancedMesh(plain, tm, tanks.length * 2);
  roofs.forEach(([b, h], i) => { dummy.position.set(b.x, h, b.z); dummy.rotation.set(0, (b.rot || 0) * Math.PI / 180, 0); dummy.scale.set(b.w + 1.2, 3, b.d + 1.2); dummy.updateMatrix(); ri.setMatrixAt(i, dummy.matrix); ri.setColorAt(i, col.set(b.color || '#e6dccb').multiplyScalar(0.92)); });
  tanks.forEach(([b, h], i) => {
    const a = (b.rot || 0) * Math.PI / 180;
    dummy.rotation.set(0, a, 0);
    dummy.position.set(b.x + Math.cos(a) * b.w * 0.22, h + 3, b.z - Math.sin(a) * b.w * 0.22); dummy.scale.set(Math.min(14, b.w * 0.3), 9, Math.min(12, b.d * 0.3)); dummy.updateMatrix(); ti.setMatrixAt(i * 2, dummy.matrix);
    dummy.position.set(b.x - Math.cos(a) * b.w * 0.25, h + 3, b.z + Math.sin(a) * b.w * 0.1); dummy.scale.set(7, 6, 7); dummy.updateMatrix(); ti.setMatrixAt(i * 2 + 1, dummy.matrix);
  });
  ri.castShadow = ti.castShadow = true; ri.receiveShadow = true; site.add(ri, ti);
  return { mats, named: SURVEY.buildings.filter(b => b.name) };
}

/* ---------- the railway overbridge on the main road ----------
   Two variants share the surveyed pier lines: `done` (finished: twin two-lane decks, ramps, barriers, lamps) and
   `works` (as surveyed in 2026: piers and caps only, hoarding, scaffold, crane). Deck width and height are assumed:
   a 30 ft deck on each pier row, riding 5.8 ft above the cap tops, at a constant grade on the ramps. */
export function buildFlyover(site, M) {
  const F = SURVEY.flyover, g = new THREE.Group(), works = new THREE.Group(), done = new THREE.Group(); site.add(g); g.add(works, done);
  const bc = new Batch(0.3048), bw = new Batch(0.3048), bd = new Batch(0.3048);
  const conc = M.concrete, rust = new THREE.MeshStandardMaterial({ color: '#8a4a2c', roughness: 0.9, metalness: 0.3 });
  const sheetA = new THREE.MeshStandardMaterial({ color: '#b98a2e', roughness: 0.75, metalness: 0.25 }), sheetB = new THREE.MeshStandardMaterial({ color: '#9a6f2a', roughness: 0.8, metalness: 0.25 });
  const red = new THREE.MeshStandardMaterial({ color: '#b3312a', roughness: 0.6, metalness: 0.3 });
  const I = new THREE.Matrix4(), half = F.rowOffset + F.capW / 2 + 6, DW = 30, RISE = 5.8;
  const [r0, r1] = F.rampSouth, zN = F.zNorth, TOP = F.height + RISE;
  // deck surface height along the road, and the cap-top height under it
  const deckTop = z => TOP * Math.max(0, Math.min(1, (r1 - z) / (r1 - r0), (z - zN) / 420));
  const capTop = z => deckTop(z) - RISE;
  const nearCrossing = (z, pad) => F.crossings.some(c => Math.abs(z - c) < pad);
  const overRail = z => Math.abs(z - SURVEY.railZ(F.x)) < 70;
  // a box whose bottom and top follow height functions along z (for sloping decks and ramp walls)
  const prism = (batch, mat, x0, x1, za, zb, bot, top) => {
    const geo = new THREE.BoxGeometry(x1 - x0, 1, zb - za), pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) { const z = (za + zb) / 2 + pos.getZ(i); pos.setXYZ(i, (x0 + x1) / 2 + pos.getX(i), pos.getY(i) > 0 ? top(z) : bot(z), z); }
    batch.geo(mat, geo, I);
  };
  const pierZ = []; for (let z = zN + 60; z < r1; z += F.span) pierZ.push(z);
  const pier = (batch, x, z, h, withCap) => {
    batch.box(conc, x - 7, x + 7, 0, 1.4, z - 7, z + 7);
    const col = new THREE.CylinderGeometry(F.colR, F.colR, h - 5.5, 20); col.translate(x, 1.4 + (h - 5.5) / 2, z); batch.geo(conc, col, I);
    if (!withCap) return;
    const cap = new THREE.CylinderGeometry(1, 0.52, 5.2, 4, 1); cap.rotateY(Math.PI / 4); cap.scale(F.capW / 1.414, 1, 8.6 / 1.414); cap.translate(x, h - 2.6, z); batch.geo(conc, cap, I);
    for (let k = 0; k < 4; k++) batch.box(conc, x - F.capW / 2 + 3 + k * (F.capW - 6) / 3 - 1, x - F.capW / 2 + 3 + k * (F.capW - 6) / 3 + 1, h, h + 0.7, z - 1.5, z + 1.5);
  };
  for (const z of pierZ) {
    const h = capTop(z); if (h < 9 || overRail(z)) continue;
    const gap = nearCrossing(z, 26), scaf = Math.abs(z - F.scaffold) < F.span / 2;
    for (const sx of [-1, 1]) {
      const x = F.x + sx * F.rowOffset;
      if (gap) { pier(bd, x, z, h, true); continue; }             // piers in the junction gaps exist only once it is finished
      if (scaf && sx < 0) {                                         // the one pier still being poured in the survey
        pier(bc, x, z, h, false); pier(bd, x, z, h, true);
        for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; bw.box(rust, x + Math.cos(a) * 2.8 - 0.06, x + Math.cos(a) * 2.8 + 0.06, h - 4.5, h + 2, z + Math.sin(a) * 2.8 - 0.06, z + Math.sin(a) * 2.8 + 0.06); }
        for (const ax of [-15, -7.5, 0, 7.5, 15]) for (const az of [-5.5, 5.5]) bw.box(M.steel, x + ax - 0.1, x + ax + 0.1, 0, h + 3, z + az - 0.1, z + az + 0.1);
        for (let y = 6; y < h + 3; y += 6.5) { bw.box(M.steel, x - 15, x + 15, y, y + 0.15, z - 5.6, z - 5.4); bw.box(M.steel, x - 15, x + 15, y, y + 0.15, z + 5.4, z + 5.6); bw.box(M.oakW, x - 15, x + 15, y + 0.15, y + 0.3, z - 5.4, z - 3.4); }
        bw.box(M.treeB, x - 15.2, x - 15.1, h * 0.35, h + 3, z - 5.6, z + 5.6);
      } else pier(bc, x, z, h, true);
    }
  }

  /* ----- finished: decks, ramps, barriers, markings, lamps, and a tidy median underneath ----- */
  const bounds = [zN, ...pierZ, r1];
  for (let i = 0; i < bounds.length - 1; i++) {
    const za = bounds[i], zb = bounds[i + 1], mid = (za + zb) / 2, solid = capTop(mid) < 9;
    for (const sx of [-1, 1]) {
      const x = F.x + sx * F.rowOffset, T = deckTop;
      if (solid) {                                                  // approach ramp on filled retaining walls
        prism(bd, conc, x - DW / 2, x + DW / 2, za, zb, () => 0, z => Math.max(0.05, T(z) - 0.9));
      } else {
        for (const gx of [-10.5, -3.5, 3.5, 10.5]) prism(bd, conc, x + gx - 0.9, x + gx + 0.9, za, zb, z => T(z) - 5.1, z => T(z) - 0.9);   // girders
      }
      prism(bd, conc, x - DW / 2, x + DW / 2, za, zb, z => T(z) - 0.9, z => T(z));                                    // deck slab
      prism(bd, M.asphalt, x - DW / 2 + 1.3, x + DW / 2 - 1.3, za, zb, z => T(z), z => T(z) + 0.08);                    // wearing course
      for (const e of [-1, 1]) prism(bd, conc, x + e * (DW / 2 - 0.6) - 0.6, x + e * (DW / 2 - 0.6) + 0.6, za, zb, z => T(z), z => T(z) + 3.2);   // crash barriers
      for (const e of [-1, 1]) prism(bd, M.roadLine, x + e * (DW / 2 - 2.0) - 0.2, x + e * (DW / 2 - 2.0) + 0.2, za, zb, z => T(z) + 0.08, z => T(z) + 0.12);
      for (let z = za + 6; z < zb - 14; z += 40) prism(bd, M.roadLine, x - 0.25, x + 0.25, z, z + 14, zz => T(zz) + 0.08, zz => T(zz) + 0.12);
    }
    // a lamp on the outer barrier of each deck at every second pier
    if (i % 2 === 0 && deckTop(za) > 6) for (const sx of [-1, 1]) {
      const x = F.x + sx * (F.rowOffset + DW / 2 - 0.6), y = deckTop(za) + 3.2;
      bd.box(M.alu, x - 0.25, x + 0.25, y, y + 24, za - 0.25, za + 0.25); bd.box(M.alu, Math.min(x, x - sx * 9), Math.max(x, x - sx * 9), y + 24, y + 24.3, za - 0.15, za + 0.15);
      bd.box(M.lampGlow, Math.min(x - sx * 6, x - sx * 9.2), Math.max(x - sx * 6, x - sx * 9.2), y + 23.7, y + 23.95, za - 0.55, za + 0.55);
    }
  }
  // median under the flyover: kerbed paving with planted beds between the piers, open at the junction and the cut-through
  for (let z = zN; z < r1 + 30; z += 41) {
    if (nearCrossing(z + 20, 60)) continue;
    bd.box({ py: M.paver, all: M.footpath }, F.x - half + 4, F.x + half - 4, 0.06, 0.55, z, z + 41);
    if (deckTop(z + 20) > 14 && ((z / 41) | 0) % 2) bd.box({ py: M.grass, all: M.footpath }, F.x - 5, F.x + 5, 0.55, 0.95, z + 6, z + 35);
  }

  /* ----- as surveyed: bare earth strip, hoarding, crane, rebar and pipes ----- */
  bw.box({ py: M.earth, all: null }, F.x - half, F.x + half, 0.06, 0.12, zN, r1 + 30);
  for (const sx of [-1, 1]) for (let i = 0; i < 10; i++) {                 // south approach, part-filled
    const za = lerp(r0, r1, i / 10), zb = lerp(r0, r1, (i + 1) / 10), h = Math.max(1.5, capTop(za) * 0.9 + 1.5), x = F.x + sx * F.rowOffset;
    bw.box(conc, x - 12, x + 12, 0, h, za, zb - 0.6);
  }
  for (let z = zN; z < r1 + 30; z += 8) for (const sx of [-1, 1]) {
    if (nearCrossing(z, 46)) continue;
    bw.box(((z / 8) | 0) % 2 ? sheetA : sheetB, F.x + sx * half - 0.12, F.x + sx * half + 0.12, 0, 8, z, z + 7.8);
  }
  const [kx, kz] = F.crane;
  bw.box(M.blackMatte, kx - 8, kx - 4.5, 0, 3.2, kz - 12, kz + 12); bw.box(M.blackMatte, kx + 4.5, kx + 8, 0, 3.2, kz - 12, kz + 12);
  bw.box(red, kx - 6.5, kx + 6.5, 3.2, 11, kz - 9, kz + 10); bw.box(M.towerGlass, kx - 6, kx - 1.5, 6.5, 11.2, kz + 7, kz + 10.1);
  for (const dx of [-1.6, 1.6]) for (const dy of [-1.6, 1.6]) { const ch = new THREE.BoxGeometry(0.5, 0.5, 150); ch.translate(dx, dy, 75); ch.rotateX(-1.12); ch.translate(kx, 10, kz + 4); bw.geo(red, ch, I); }
  for (let k = 0; k < 18; k++) { const br = new THREE.BoxGeometry(3.4, 0.3, 0.3); br.translate(0, (k % 2 ? 1.6 : -1.6), 4 + k * 8); br.rotateX(-1.12); br.translate(kx, 10, kz + 4); bw.geo(red, br, I); }
  const tipY = 10 + Math.sin(1.12) * 150, tipZ = kz + 4 + Math.cos(1.12) * 150;
  bw.box(M.black, kx - 0.12, kx + 0.12, tipY - 70, tipY, tipZ - 0.12, tipZ + 0.12); bw.box(red, kx - 1.5, kx + 1.5, tipY - 74, tipY - 70, tipZ - 1.5, tipZ + 1.5);
  const [px, pz] = F.pipes, pipeM = new THREE.MeshStandardMaterial({ color: '#a9a7a1', roughness: 0.95, side: THREE.DoubleSide });
  for (let i = 0; i < 4; i++) { const pipe = new THREE.CylinderGeometry(3.3, 3.3, 8, 18, 1, true); pipe.rotateZ(Math.PI / 2); pipe.translate(px + (i % 2) * 9, 3.3, pz + ((i / 2) | 0) * 7.2); bw.geo(pipeM, pipe, I); }
  for (let i = 0; i < 3; i++) bw.box(rust, F.x - 16 + i * 2.2, F.x - 14.6 + i * 2.2, 0.3, 1.2, 150, 190);

  bc.build(g); bw.build(works); bd.build(done);
  const api = { group: g, works, done, deckTop, finished: true, lanes: [F.x - F.rowOffset, F.x + F.rowOffset], ends: [zN + 40, r1 - 40] };
  api.set = finished => { api.finished = finished; done.visible = finished; works.visible = !finished; };
  api.set(true);
  return api;
}
