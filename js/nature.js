// Planting built from photographs (Poly Haven, CC0): real leaves and fronds on modelled branches, palms with
// individual leaflets, scanned shrubs, and grass tufts on the lawns. Geometry is light: a tree is about 1,500 triangles.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { rng, FT } from './core.js';

const BASE = './assets/', UP = new THREE.Vector3(0, 1, 0), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const image = src => new Promise(res => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = BASE + src; });

// A cut-out texture from an RGBA picture. Transparent pixels take the leaf colour so mip-maps do not fringe dark,
// and alpha is strengthened so foliage keeps its density at a distance.
function cutout(source, fill, w = source.width, h = source.height) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(source, 0, 0, w, h);
  const p = x.getImageData(0, 0, w, h).data;
  for (let i = 0; i < p.length; i += 4) {
    const a = p[i + 3];
    if (a < 20) { p[i] = fill[0]; p[i + 1] = fill[1]; p[i + 2] = fill[2]; }
    else if (a < 200) { const k = a / 200; p[i] = p[i] * k + fill[0] * (1 - k); p[i + 1] = p[i + 1] * k + fill[1] * (1 - k); p[i + 2] = p[i + 2] * k + fill[2] * (1 - k); }
    p[i + 3] = Math.min(255, a * 1.5);
  }
  const t = new THREE.DataTexture(new Uint8Array(p.buffer), w, h, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;                                   // row 0 is the top of the picture: v runs downward
}
// Sprays of leaves: single leaf photographs arranged along a twig, four different sprays to a sheet.
function sprays(img) {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d'), r = rng(77);
  const L = [[10, 18, 140, 495], [160, 15, 192, 400], [364, 28, 134, 345], [524, 38, 142, 335], [704, 18, 138, 410], [10, 588, 180, 436], [214, 588, 150, 436], [428, 612, 150, 412]];
  for (let cell = 0; cell < 4; cell++) {
    const ox = (cell % 2) * 512, oy = (cell >> 1) * 512, n = 15 + cell * 2;
    x.strokeStyle = '#5b4a33'; x.lineWidth = 5; x.lineCap = 'round'; x.beginPath(); x.moveTo(ox + 256, oy + 508); x.quadraticCurveTo(ox + 246 + cell * 6, oy + 330, ox + 256, oy + 170); x.stroke();
    for (let k = 0; k < n; k++) {
      const t = k / (n - 1), top = t > 0.86, side = k % 2 ? 1 : -1, l = L[(r() * L.length) | 0];
      const len = (150 + r() * 70) * (top ? 0.9 : 1), wd = len * l[2] / l[3], ang = top ? (r() - 0.5) * 0.5 : side * (0.5 + r() * 0.75);
      x.save(); x.translate(ox + 256 + Math.sin(t * 5) * 8, oy + 486 - t * 318); x.rotate(ang);
      x.drawImage(img, l[0], l[1], l[2], l[3], -wd / 2, -len, wd, len); x.restore();
    }
  }
  return c;
}

/* ---------- a broadleaf tree: trunk, three orders of branches, leaf cards ---------- */
// kind: { cards: [{ u0, v0, u1, v1, len, wid, along }], n, droop }  along = 'v' (stem at the bottom) or 'u' / '-u' (stem at a side)
function tree(seed, o) {
  const r = rng(seed), H = o.H * (0.9 + r() * 0.25), R = o.R, wood = [], limbs = [];
  const limb = (a, b, r0, r1, lvl, seg = 6) => {
    const len = a.distanceTo(b);
    // distant trees keep the trunk and main boughs only: their twigs are thinner than a pixel, and were two thirds of
    // every triangle the page drew. The twigs still exist as lines for the foliage to hang on.
    if (o.lite && lvl >= 2) { limbs.push({ a, b, lvl, len }); return; }
    if (o.lite) seg = lvl ? 3 : 5;
    const g = new THREE.CylinderGeometry(r1, r0, 1, seg, 1, true);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()), V(1, len, 1)));
    const uv = g.attributes.uv, ku = Math.max(1, Math.round(r0 * 4)); for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * ku, uv.getY(i) * len / 3.5);
    wood.push(g); limbs.push({ a, b, lvl, len });
  };
  const top = V((r() - 0.5) * 1.2, H, (r() - 0.5) * 1.2), flare = V(0, 0.9, 0);
  limb(V(0, -0.6, 0), flare, 0.78 * o.girth, 0.58 * o.girth, 0, 9); limb(flare, top, 0.58 * o.girth, 0.4 * o.girth, 0, 8);
  const dirOf = (az, el) => V(Math.cos(az) * Math.cos(el), Math.sin(el), Math.sin(az) * Math.cos(el));
  const np = 5 + (r() * 2 | 0), a0 = r() * 6.28;
  for (let i = 0; i <= np; i++) {
    const leader = i === np, s = top.clone().lerp(flare, leader ? 0 : 0.32 * r()), az = a0 + i * 6.283 / np + (r() - 0.5) * 0.5;
    const d1 = leader ? dirOf(az, 1.25) : dirOf(az, 0.42 + r() * 0.5), l1 = R * (leader ? 0.75 : 0.72 + r() * 0.3), e1 = s.clone().addScaledVector(d1, l1);
    e1.y += l1 * 0.12; limb(s, e1, 0.26 * o.girth, 0.12 * o.girth, 1);
    for (let j = 0; j < 3; j++) {
      const t = [0.42, 0.72, 1][j], s2 = s.clone().lerp(e1, t), az2 = az + (j === 2 ? (r() - 0.5) * 0.5 : (j ? 1 : -1) * (0.6 + r() * 0.6));
      const d2 = dirOf(az2, 0.15 + r() * 0.65), l2 = l1 * (0.42 + r() * 0.2), e2 = s2.clone().addScaledVector(d2, l2); limb(s2, e2, 0.1 * o.girth, 0.045, 2, 5);
      for (let k = 0; k < 2; k++) { const s3 = s2.clone().lerp(e2, 0.5 + 0.5 * k), d3 = dirOf(az2 + (r() - 0.5) * 2.2, (r() - 0.3) * 0.9); limb(s3, s3.clone().addScaledVector(d3, l2 * (0.5 + r() * 0.3)), 0.045, 0.02, 3, 4); }
    }
  }
  // foliage
  const C = V(top.x, H + R * 0.38, top.z), P = [], N = [], U = [], COL = [], IDX = [], outer = limbs.filter(l => l.lvl >= 2), tot = outer.reduce((s, l) => s + l.len, 0);
  const pick = () => { let t = r() * tot; for (const l of outer) { t -= l.len; if (t <= 0) return l; } return outer[outer.length - 1]; };
  const d = V(), side = V(), n = V(), mid = V(), q = new THREE.Quaternion(), col = new THREE.Color();
  for (let i = 0; i < o.kind.n; i++) {
    const l = pick(), t = 0.2 + r() * 0.8, p = l.a.clone().lerp(l.b, t), card = o.kind.cards[(r() * o.kind.cards.length) | 0], sc = o.size * (0.8 + r() * 0.45);
    const out = p.clone().sub(C).normalize();
    d.copy(l.b).sub(l.a).normalize().multiplyScalar(0.45).addScaledVector(out, 0.7).add(V(r() - 0.5, r() - 0.5 - o.kind.droop, r() - 0.5).multiplyScalar(0.9)).normalize();
    side.crossVectors(d, UP); if (side.lengthSq() < 1e-4) side.set(1, 0, 0); side.normalize().applyQuaternion(q.setFromAxisAngle(d, (r() - 0.5) * 2.4));
    const len = card.len * sc, hw = card.wid * sc / 2, b = P.length / 3;
    mid.copy(p).addScaledVector(d, len * 0.5); n.copy(mid).sub(C).normalize().multiplyScalar(0.75).add(V(0, 0.45, 0)).normalize();
    const depth = Math.min(1, mid.distanceTo(C) / (R * 1.05)), lit = (0.5 + 0.5 * depth * depth) * (0.8 + 0.2 * (n.y * 0.5 + 0.5)) * (0.88 + r() * 0.24);
    col.setRGB(lit * (0.94 + r() * 0.1), lit, lit * (0.86 + r() * 0.12));
    const corners = [[0, -1], [0, 1], [1, 1], [1, -1]];
    for (const [s, w] of corners) {
      P.push(p.x + d.x * len * s + side.x * hw * w, p.y + d.y * len * s + side.y * hw * w, p.z + d.z * len * s + side.z * hw * w); N.push(n.x, n.y, n.z); COL.push(col.r, col.g, col.b);
      const k = (w + 1) / 2;
      if (card.along === 'v') U.push(lerpN(card.u0, card.u1, k), lerpN(card.v1, card.v0, s));
      else U.push(card.along === 'u' ? lerpN(card.u0, card.u1, s) : lerpN(card.u1, card.u0, s), lerpN(card.v0, card.v1, k));
    }
    IDX.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  const leaves = new THREE.BufferGeometry();
  leaves.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); leaves.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3));
  leaves.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); leaves.setAttribute('color', new THREE.Float32BufferAttribute(COL, 3)); leaves.setIndex(IDX);
  return { wood: mergeGeometries(wood), leaves };
}
const lerpN = (a, b, t) => a + (b - a) * t;

/* ---------- a royal palm: ringed trunk, green crownshaft, arching fronds of separate leaflets ---------- */
function palm(seed) {
  const r = rng(seed), trunk = [], P = [], N = [], C = [], I = [], col = new THREE.Color(), Ht = 21 + r() * 3, bend = (r() - 0.5) * 1.6;
  const axis = t => V(bend * t * t, Ht * t, bend * 0.4 * t * t);
  for (let i = 0; i < 9; i++) {
    const a = axis(i / 9), b = axis((i + 1) / 9), r0 = 0.62 - 0.2 * (i / 9) + (i === 0 ? 0.16 : 0), r1 = 0.62 - 0.2 * ((i + 1) / 9), g = new THREE.CylinderGeometry(r1, r0, 1, 10, 1, true);
    g.applyMatrix4(new THREE.Matrix4().compose(a.clone().lerp(b, 0.5), new THREE.Quaternion().setFromUnitVectors(UP, b.clone().sub(a).normalize()), V(1, a.distanceTo(b), 1)));
    const uv = g.attributes.uv; for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2, (i + uv.getY(k)) * 0.8); trunk.push(g);
  }
  const head = axis(1), quad = (a, b, c, d, n, c0, c1) => { const k = P.length / 3; for (const [p, cc] of [[a, c0], [b, c0], [c, c1], [d, c1]]) { P.push(p.x, p.y, p.z); N.push(n.x, n.y, n.z); C.push(cc.r, cc.g, cc.b); } I.push(k, k + 1, k + 2, k, k + 2, k + 3); };
  // crownshaft: the smooth green sheath below the fronds
  const sh = new THREE.CylinderGeometry(0.4, 0.52, 3.4, 10, 1, true), sp = sh.attributes.position, sn = sh.attributes.normal, shaftC = new THREE.Color('#6f8f4a'), base = P.length / 3;
  for (let k = 0; k < sp.count; k++) { P.push(head.x + sp.getX(k), head.y + 1.7 + sp.getY(k), head.z + sp.getZ(k)); N.push(sn.getX(k), sn.getY(k), sn.getZ(k)); C.push(shaftC.r, shaftC.g, shaftC.b); }
  for (let k = 0; k < sh.index.count; k++) I.push(base + sh.index.getX(k));
  const crown = head.clone().add(V(0, 3.3, 0)), nf = 15, tan = V(), sideV = V(), nrm = V(), dn = V(0, -1, 0);
  for (let f = 0; f < nf; f++) {
    const az = f * 2.399 + r() * 0.3, el = 1.15 - 1.5 * (f / (nf - 1)) + (r() - 0.5) * 0.2, L = 9.5 + r() * 2.5, dh = V(Math.cos(az), 0, Math.sin(az)), droop = 0.55 + 0.5 * (f / nf);
    const at = s => crown.clone().addScaledVector(dh, L * s * Math.cos(el) * (1 - 0.12 * s)).add(V(0, L * (Math.sin(el) * s - droop * s * s * 0.55), 0));
    const dark = new THREE.Color().setHSL(0.27 + r() * 0.03, 0.5, 0.2 + r() * 0.05), light = new THREE.Color().setHSL(0.24, 0.5, 0.32 + r() * 0.06), rib = new THREE.Color('#8a9a55');
    const M = 26;
    for (let k = 0; k < M; k++) {
      const s0 = 0.1 + 0.9 * k / M, s1 = 0.1 + 0.9 * (k + 1) / M, a = at(s0), b = at(s1);
      tan.copy(b).sub(a).normalize(); sideV.crossVectors(tan, UP).normalize(); nrm.crossVectors(sideV, tan).normalize();
      quad(a.clone().addScaledVector(sideV, -0.07), a.clone().addScaledVector(sideV, 0.07), b.clone().addScaledVector(sideV, 0.06), b.clone().addScaledVector(sideV, -0.06), nrm, rib, rib);       // the rib
      const ll = 2.6 * Math.pow(Math.sin(Math.PI * (0.06 + 0.9 * s0)), 0.7) * (0.85 + r() * 0.3);
      for (const w of [-1, 1]) {
        const dir = V().copy(sideV).multiplyScalar(w * 0.86).addScaledVector(tan, 0.38).addScaledVector(dn, 0.22 + 0.5 * s0 + r() * 0.15).normalize(), tip = a.clone().addScaledVector(dir, ll);
        const n2 = V().crossVectors(dir, tan).multiplyScalar(w).normalize(); if (n2.y < 0) n2.negate(); n2.lerp(nrm, 0.35).normalize();
        quad(a.clone().addScaledVector(tan, -0.1), a.clone().addScaledVector(tan, 0.1), tip.clone().addScaledVector(tan, 0.035), tip.clone().addScaledVector(tan, -0.035), n2, col.copy(dark).lerp(light, r() * 0.5).clone(), light);
      }
    }
  }
  const fronds = new THREE.BufferGeometry();
  fronds.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); fronds.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); fronds.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); fronds.setIndex(I);
  return { trunk: mergeGeometries(trunk), fronds };
}

/* ---------- build everything; textures arrive a moment later ---------- */
// trees: [x, z, scale] in site feet. palms: [x, z, scale]. shrubs: [x, y, z, scale]. lawns: [x0, z0, x1, z1, y].
export function buildNature(site, M, { trees, palms, shrubs, lawns, focus = [70, 150], reach = 520 }) {
  const dummy = new THREE.Object3D(), r = rng(9917), out = [], c = new THREE.Color();
  // both sides of a leaf card are shaded by the crown's own rounded normal, so a tree reads as a volume, not as flat cards
  const noFlip = m => { m.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('normal *= faceDirection;', '')); }; return m; };
  const leafA = noFlip(new THREE.MeshStandardMaterial({ alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.62, envMapIntensity: 0.5 }));
  const leafB = noFlip(new THREE.MeshStandardMaterial({ alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, roughness: 0.7, envMapIntensity: 0.45 }));
  const frondM = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, envMapIntensity: 0.55 });
  const tuftM = noFlip(new THREE.MeshStandardMaterial({ alphaTest: 0.3, side: THREE.DoubleSide, vertexColors: true, roughness: 0.9, envMapIntensity: 0.3, color: '#b9cf8a' }));
  const shrubM = new THREE.MeshStandardMaterial({ alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.65, envMapIntensity: 0.45 });
  const spray = (i, len, wid) => ({ u0: (i % 2) * 0.5, u1: (i % 2) * 0.5 + 0.5, v0: (i >> 1) * 0.5, v1: (i >> 1) * 0.5 + 0.5, len, wid, along: 'v' });
  const A = { cards: [0, 1, 2, 3].map(i => spray(i, 2.7, 2.7)), n: 620, droop: 0.2 };
  const B = { cards: [{ u0: 0.16, u1: 1, v0: 0.02, v1: 0.485, len: 3.7, wid: 2.05, along: 'u' }, { u0: 0.265, u1: 1, v0: 0.598, v1: 0.992, len: 3.4, wid: 1.8, along: '-u' }, { u0: 0, u1: 0.425, v0: 0.325, v1: 0.69, len: 2.4, wid: 2.05, along: 'u' }], n: 720, droop: 0.3 };
  const far = k => ({ ...k, n: 130 });
  const kinds = [
    { o: { kind: A, H: 8.5, R: 9.5, girth: 1.1, size: 1 }, mat: leafA }, { o: { kind: B, H: 9.5, R: 10.5, girth: 1.0, size: 1 }, mat: leafB },
    { o: { kind: A, H: 10.5, R: 8.2, girth: 0.9, size: 0.95 }, mat: leafA }, { o: { kind: B, H: 7.5, R: 9, girth: 0.85, size: 0.95 }, mat: leafB },
    { o: { kind: far(A), H: 9, R: 9, girth: 1, size: 2.1, lite: true }, mat: leafA, far: true }, { o: { kind: far(B), H: 9, R: 9.5, girth: 1, size: 1.9, lite: true }, mat: leafB, far: true },
  ];
  const lists = kinds.map(() => []);
  trees.forEach((t, i) => { const near = Math.hypot(t[0] - focus[0], t[1] - focus[1]) < reach, k = near ? (i * 7 + (i >> 2)) % 4 : 4 + (i % 2); lists[k].push(t); });
  kinds.forEach((k, ki) => {
    const list = lists[ki]; if (!list.length) return;
    const t = tree(31 + ki * 17, k.o);
    const placed = list.map(([x, z, sc]) => {
      const s = sc * 1.25; dummy.position.set(x, 0, z); dummy.rotation.set(0, r() * 6.3, 0); dummy.scale.set(s * (0.92 + r() * 0.2), s * (0.9 + r() * 0.28), s * (0.92 + r() * 0.2)); dummy.updateMatrix();
      return { m: dummy.matrix.clone(), c: new THREE.Color().setHSL(0.24 + r() * 0.05, 0.25 + r() * 0.2, 0.82 + r() * 0.16), x, z };
    });
    // The distant trees are split into eight wedges around the society, so the wedges you are not facing are skipped
    // whole; as one batch, every tree was drawn in every frame, even from inside the flat.
    const groups = k.far ? [0, 1, 2, 3, 4, 5, 6, 7].map(w => placed.filter(q => (Math.floor((Math.atan2(q.z - focus[1], q.x - focus[0]) + Math.PI) / (Math.PI / 4)) & 7) === w)) : [placed];
    for (const g of groups) {
      if (!g.length) continue;
      const wood = new THREE.InstancedMesh(t.wood, M.trunk, g.length), leaves = new THREE.InstancedMesh(t.leaves, k.mat, g.length);
      g.forEach((q, i) => { wood.setMatrixAt(i, q.m); leaves.setMatrixAt(i, q.m); leaves.setColorAt(i, q.c); });
      wood.castShadow = leaves.castShadow = true; wood.receiveShadow = leaves.receiveShadow = !k.far; leaves.visible = false; leaves.userData.noAO = true;
      for (const o of [wood, leaves]) { o.layers.set(1); o.userData.noPick = true; o.computeBoundingSphere(); }   // layer 1: drawn, but skipped by picking rays and the reflection probe
      site.add(wood, leaves); out.push(leaves);
    }
  });
  // palms
  M.palmTrunk = new THREE.MeshStandardMaterial({ color: '#a39a8c', roughness: 0.95, envMapIntensity: 0.4 });
  for (let v = 0; v < 2; v++) {
    const list = palms.filter((p, i) => i % 2 === v); if (!list.length) continue;
    const p = palm(5 + v * 9), tr = new THREE.InstancedMesh(p.trunk, M.palmTrunk, list.length), fr = new THREE.InstancedMesh(p.fronds, frondM, list.length);
    list.forEach(([x, z, s], i) => { dummy.position.set(x, 0, z); dummy.rotation.set(0, r() * 6.3, 0); dummy.scale.setScalar(s); dummy.updateMatrix(); tr.setMatrixAt(i, dummy.matrix); fr.setMatrixAt(i, dummy.matrix); });
    tr.castShadow = fr.castShadow = true; tr.receiveShadow = true; fr.userData.noAO = true; for (const o of [tr, fr]) { o.layers.set(1); o.userData.noPick = true; } site.add(tr, fr);
  }
  const ready = (async () => {
    const [li, fi, ti, si] = await Promise.all([image('tex/leaves/rgba.png'), image('tex/fronds/rgba.png'), image('tex/tufts/rgba.png'), image('models/shrub/rgba.png')]);
    if (li) { leafA.map = cutout(sprays(li), [74, 96, 44]); leafA.needsUpdate = true; }
    if (fi) { leafB.map = cutout(fi, [88, 102, 52]); leafB.needsUpdate = true; }
    for (const m of out) m.visible = !!(m.material.map);
    // grass tufts: one patch of tufts, repeated over the lawns
    if (ti && lawns.length) {
      tuftM.map = cutout(ti, [70, 92, 40]);
      const T = [[45, 405, 150, 170, 0.85, 0.42], [285, 405, 175, 170, 0.9, 0.42], [550, 398, 180, 178, 0.95, 0.46], [790, 398, 175, 180, 0.9, 0.46], [235, 640, 170, 375, 0.42, 0.7], [430, 640, 200, 375, 0.46, 0.7]];
      const P = [], N = [], U = [], C = [], I = [], rr = rng(404);
      for (let i = 0; i < 30; i++) {
        const t = T[i % 9 < 7 ? (rr() * 4) | 0 : 4 + ((rr() * 2) | 0)], px = (rr() - 0.5) * 3.4, pz = (rr() - 0.5) * 3.4, s = 0.8 + rr() * 0.6, a0 = rr() * 3.14, g = 0.75 + rr() * 0.3;
        for (let k = 0; k < 2; k++) {
          const a = a0 + k * 1.6, dx = Math.cos(a) * t[4] * s / 2, dz = Math.sin(a) * t[4] * s / 2, h = t[5] * s, b = P.length / 3;
          P.push(px - dx, 0, pz - dz, px + dx, 0, pz + dz, px + dx, h, pz + dz, px - dx, h, pz - dz); for (let j = 0; j < 4; j++) N.push(0, 1, 0);
          U.push(t[0] / 1024, (t[1] + t[3]) / 1024, (t[0] + t[2]) / 1024, (t[1] + t[3]) / 1024, (t[0] + t[2]) / 1024, t[1] / 1024, t[0] / 1024, t[1] / 1024);
          C.push(g * 0.55, g * 0.6, g * 0.5, g * 0.55, g * 0.6, g * 0.5, g, g, g * 0.9, g, g, g * 0.9); I.push(b, b + 1, b + 2, b, b + 2, b + 3);
        }
      }
      const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); pg.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); pg.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); pg.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); pg.setIndex(I);
      const at = []; for (const [x0, z0, x1, z1, y] of lawns) for (let x = x0 + 1.6; x < x1 - 0.6; x += 3.1) for (let z = z0 + 1.6; z < z1 - 0.6; z += 3.1) at.push([x + (rr() - 0.5), y, z + (rr() - 0.5)]);
      const im = new THREE.InstancedMesh(pg, tuftM, at.length);
      at.forEach(([x, y, z], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, rr() * 6.3, 0); dummy.scale.setScalar(0.9 + rr() * 0.3); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); });
      im.receiveShadow = true; im.userData.noAO = true; im.userData.noPick = true; im.layers.set(1); site.add(im);
    }
    // scanned shrubs
    if (si && shrubs.length) {
      shrubM.map = cutout(si, [96, 120, 40]);
      const g = await new Promise(res => new GLTFLoader().load(BASE + 'models/shrub/shrub.gltf', res, undefined, () => res(null)));
      const geos = []; if (g) g.scene.traverse(o => { if (o.isMesh) geos.push(o.geometry); });
      geos.forEach((geo, v) => {
        const list = shrubs.filter((s, i) => i % geos.length === v); if (!list.length) return;
        const im = new THREE.InstancedMesh(geo, shrubM, list.length);
        list.forEach(([x, y, z, s], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, r() * 6.3, 0); dummy.scale.setScalar(s / FT * (0.85 + r() * 0.35)); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); im.setColorAt(i, c.setHSL(0.25, 0.1, 0.8 + r() * 0.2)); });
        im.castShadow = im.receiveShadow = true; im.userData.noAO = true; im.userData.noPick = true; im.layers.set(1); site.add(im);
      });
    }
  })();
  return { ready };
}
