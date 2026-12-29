// Cars with real proportions. The body is a smooth skin lofted through curved cross-sections along spline profiles,
// so it has a rounded nose and tail, tumblehome, a raked screen and open wheel arches. On top of that: tinted glass
// with blacked-out pillars, lamp units, grille, shut lines, handles, mirrors, plates, and tyres on spoked alloys.
// Feet; the nose points toward +z. No free scanned car models exist at the source used for the other assets,
// so these are modelled here.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { smooth, FT } from './core.js';

const PI = Math.PI;
// monotone cubic through [z, value] pairs: smooth, and never overshoots a control point
function spline(pts) {
  const n = pts.length, x = pts.map(p => p[0]), y = pts.map(p => p[1]), d = [], m = new Array(n);
  for (let i = 0; i < n - 1; i++) d[i] = (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
  m[0] = d[0]; m[n - 1] = d[n - 2];
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2;
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue; }
    const a = m[i] / d[i], b = m[i + 1] / d[i], s = a * a + b * b; if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i]; }
  }
  return z => {
    if (z <= x[0]) return y[0]; if (z >= x[n - 1]) return y[n - 1];
    let i = 0; while (z > x[i + 1]) i++;
    const h = x[i + 1] - x[i], t = (z - x[i]) / h, t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * y[i + 1] + (t3 - t2) * h * m[i + 1];
  };
}
const SUB = 3, SPANS = 8, HALF = SPANS * SUB + 1, K = HALF * 2 - 2;      // points round one cross-section
// Catmull-Rom through the half-section's control points, mirrored through the centre line at both ends
function section(c) {
  const p = [[-c[1][0], c[1][1]], ...c, [-c[c.length - 2][0], c[c.length - 2][1]]], out = [];
  for (let i = 1; i < p.length - 2; i++) for (let j = 0; j < SUB; j++) {
    const t = j / SUB, t2 = t * t, t3 = t2 * t, f = k => 0.5 * (2 * p[i][k] + (-p[i - 1][k] + p[i + 1][k]) * t + (2 * p[i - 1][k] - 5 * p[i][k] + 4 * p[i + 1][k] - p[i + 2][k]) * t2 + (-p[i - 1][k] + 3 * p[i][k] - 3 * p[i + 1][k] + p[i + 2][k]) * t3);
    out.push([f(0), f(1)]);
  }
  out.push(c[c.length - 1].slice()); out[0][0] = 0; out[out.length - 1][0] = 0;
  return [...out, ...out.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
}
const spanOf = k => Math.floor((k < HALF - 1 ? k : K - 1 - k) / SUB);     // which panel of the section a segment belongs to

function body(s) {
  const h = s.L / 2, W = s.W / 2, top = spline(s.top), belt = spline(s.belt), roofW = spline(s.roofW), arch = s.R + 0.2;
  const wide = spline([[-h, 0.68 * W], [-h + 0.1, 0.82 * W], [-h + 0.35, 0.925 * W], [-h + 0.95, 0.985 * W], [-h + 1.8, W], [h - 2.0, W], [h - 0.95, 0.975 * W], [h - 0.35, 0.9 * W], [h - 0.1, 0.76 * W], [h, 0.64 * W]]);
  const under = z => { let y = s.clear + 0.42 * smooth(h - 0.95, h, Math.abs(z)); for (const ax of [-s.axle, s.axle]) { const d = Math.abs(z - ax); if (d < arch) y = Math.max(y, s.R + Math.sqrt(arch * arch - d * d) * 0.97); } return y; };
  const ring = z => {
    const yb = under(z), yl = Math.max(belt(z), yb + 0.75), yt = Math.max(top(z), yl + 0.05), w = wide(z), wt = Math.min(roofW(z), w * 0.97), cabin = yt - yl > 0.5;
    return section([[0, yb], [w * 0.84, yb], [w * 0.965, yb + 0.12], [w * 0.985, yb + 0.42], [w, Math.max(yb + 0.74 * (yl - yb), Math.min(yb + 0.7, yl - 0.1))], [w * 0.955, yl],
      cabin ? [wt, yt - 0.2] : [w * 0.93, yt - 0.05], cabin ? [wt * 0.86, yt - 0.02] : [w * 0.8, yt], [0, yt + 0.07]]);
  };
  const zs = new Set([-h, h]);
  for (let z = -h; z <= h + 1e-6; z += 0.3) zs.add(Math.min(h, z));
  for (const ax of [-s.axle, s.axle]) for (const d of [-1, -0.97, -0.9, -0.78, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.78, 0.9, 0.97, 1]) zs.add(ax + d * arch);
  for (const e of [-1, 1]) for (const d of [0.06, 0.14, 0.26, 0.42, 0.6]) zs.add(e * (h - d));
  for (const z of [...s.screen, ...s.rear]) zs.add(z);
  const Z = [...zs].sort((a, b) => a - b).filter((z, i, a) => !i || z - a[i - 1] > 0.035), P = [], paint = [], glass = [], clad = [];
  Z.forEach(z => { for (const [x, y] of ring(z)) P.push(x, y, z); });
  for (let i = 0; i < Z.length - 1; i++) {
    const zm = (Z[i] + Z[i + 1]) / 2, zone = zm > s.screen[0] && zm < s.screen[1] ? 'end' : zm > s.rear[0] && zm < s.rear[1] ? 'end' : zm >= s.rear[1] && zm <= s.screen[0] ? 'side' : null;
    for (let k = 0; k < K; k++) {
      const a = i * K + k, b = i * K + (k + 1) % K, c = (i + 1) * K + (k + 1) % K, d = (i + 1) * K + k, sp = spanOf(k);
      const g = (zone === 'side' && sp === 5) || (zone === 'end' && sp === 7);       // side glass runs unbroken (black pillars); the screens sit between body-colour pillars
      (g ? glass : sp === 1 || (s.clad && sp === 2) ? clad : paint).push(a, b, c, a, c, d);
    }
  }
  for (const [i, front] of [[0, false], [Z.length - 1, true]]) {                     // close the nose and tail
    const c = P.length / 3; let cy = 0; for (let k = 0; k < K; k++) cy += P[(i * K + k) * 3 + 1]; P.push(0, cy / K, Z[i]);
    for (let k = 0; k < K; k++) { const a = i * K + k, b = i * K + (k + 1) % K; if (front) paint.push(c, a, b); else paint.push(c, b, a); }
  }
  const make = ix => { if (!ix.length) return null; const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(ix); g.computeVertexNormals(); const n = g.toNonIndexed(); n.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(n.attributes.position.count * 2), 2)); return n; };
  // a thin dark strip following the body side at z: a door shut line
  const shut = z => { const a = ring(z - 0.013), b = ring(z + 0.013), pos = []; for (const side of [0, 1]) for (let k = 2 * SUB; k < 5 * SUB; k++) { const k0 = side ? K - k : k, k1 = side ? K - k - 1 : k + 1, q = (r, kk, zz) => [r[kk][0] * 1.004, r[kk][1], zz]; const A = q(a, k0, z - 0.013), B = q(a, k1, z - 0.013), C = q(b, k1, z + 0.013), D = q(b, k0, z + 0.013); const o = side ? [A, C, B, A, D, C] : [A, B, C, A, C, D]; for (const v of o) pos.push(...v); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 3 * 2), 2)); return g; };
  // where the skin is at a given half-width, measured back from the nose or forward from the tail
  const noseZ = x => { for (let z = h; z > h - 2; z -= 0.01) if (wide(z) * 0.985 >= x) return z; return h - 2; };
  const tailZ = x => { for (let z = -h; z < -h + 2; z += 0.01) if (wide(z) * 0.985 >= x) return z; return -h + 2; };
  return { paint: make(paint), glass: make(glass), clad: make(clad), wide, belt, top, under, shut, noseZ, tailZ, W, h };
}

const T = (g, x, y, z, ry = 0, rx = 0) => { if (rx) g.rotateX(rx); if (ry) g.rotateY(ry); g.translate(x, y, z); return g; };
const bx = (w, hh, d, x, y, z, ry = 0, rx = 0) => T(new THREE.BoxGeometry(w, hh, d), x, y, z, ry, rx);
const blob = (sx, sy, sz, x, y, z, ry = 0) => { const g = new THREE.SphereGeometry(1, 14, 10); g.scale(sx, sy, sz); return T(g, x, y, z, ry); };
const strip = g => { const o = g.index ? g.toNonIndexed() : g; for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal' && k !== 'uv') o.deleteAttribute(k); return o; };
const join = list => mergeGeometries(list.filter(Boolean).map(strip));

function wheel(R, x, z, out, trim, alloy, dark) {
  // tyre: a rounded shoulder profile turned about the axle
  const prof = [[R - 0.4, -0.3], [R - 0.3, -0.36], [R - 0.1, -0.37], [R - 0.015, -0.3], [R, -0.18], [R, 0.18], [R - 0.015, 0.3], [R - 0.1, 0.37], [R - 0.3, 0.36], [R - 0.4, 0.3]];
  const tyre = new THREE.LatheGeometry(prof.map(p => new THREE.Vector2(p[0], p[1])), 28); tyre.rotateZ(PI / 2); trim.push(T(tyre, x, R, z));
  const rr = R - 0.4, face = x + out * 0.24;
  const barrel = new THREE.CylinderGeometry(rr, rr, 0.62, 24, 1, true); barrel.rotateZ(PI / 2); dark.push(T(barrel, x, R, z));
  const lip = new THREE.TorusGeometry(rr - 0.03, 0.04, 6, 28); lip.rotateY(PI / 2); alloy.push(T(lip, face + out * 0.05, R, z));
  const disc = new THREE.CylinderGeometry(rr * 0.72, rr * 0.72, 0.05, 20); disc.rotateZ(PI / 2); dark.push(T(disc, x + out * 0.06, R, z));          // brake disc behind the spokes
  const hub = new THREE.CylinderGeometry(0.17, 0.2, 0.16, 12); hub.rotateZ(PI / 2); alloy.push(T(hub, face + out * 0.02, R, z));
  for (let k = 0; k < 5; k++) for (const o of [-0.09, 0.09]) {                                                                                  // five split spokes
    const sp = new THREE.BoxGeometry(0.08, rr - 0.12, 0.075); sp.translate(0, (rr - 0.12) / 2 + 0.1, o * 1.0); sp.rotateX(k * 2 * PI / 5 + o * 0.9); alloy.push(T(sp, face, R, z));
  }
}

function car(s) {
  const B = body(s), { wide, belt, top, W, h } = B, paint = [B.paint], trim = [B.clad], gloss = [], alloy = [], dark = [], head = [], tail = [], red = [], plate = [];
  const track = W - 0.44;
  for (const z of [-s.axle, s.axle]) {
    dark.push(bx(s.W - 1.3, s.R + 0.95, (s.R + 0.15) * 2, 0, (s.R + 0.95) / 2 + 0.4, z));                 // wheel housings
    for (const x of [-track, track]) wheel(s.R, x, z, Math.sign(x), trim, alloy, dark);
  }
  // nose
  const xl = 0.68 * W, zl = B.noseZ(xl), yb = belt(zl) - 0.2;
  for (const e of [-1, 1]) {
    alloy.push(blob(0.6, 0.22, 0.34, e * xl, yb, zl - 0.16, e * 0.55));                                     // headlamp housing
    head.push(blob(0.42, 0.13, 0.2, e * (xl - 0.05), yb + 0.01, zl - 0.0, e * 0.55), bx(0.7, 0.04, 0.05, e * (xl + 0.02), yb - 0.25, zl - 0.0, e * 0.55));   // lens and running-light strip
    dark.push(blob(0.2, 0.13, 0.1, e * 0.62 * W, s.clear + 0.72, B.noseZ(0.62 * W) - 0.03, e * 0.5));       // fog-lamp pockets
  }
  const zg = B.noseZ(0.42 * W);
  dark.push(bx(0.86 * W, 0.4, 0.14, 0, yb - 0.02, zg - 0.03), bx(1.2 * W, 0.36, 0.12, 0, s.clear + 0.74, h - 0.03));    // grille and lower intake
  for (const dy of [0.13, 0.04, -0.05, -0.14]) alloy.push(bx(0.82 * W, 0.022, 0.03, 0, yb - 0.02 + dy, zg + 0.045));
  alloy.push(T(new THREE.CylinderGeometry(0.12, 0.12, 0.03, 14), 0, yb + 0.33, zg + 0.0, 0, PI / 2));     // badge
  plate.push(bx(1.55, 0.36, 0.03, 0, s.clear + 1.16, h + 0.035));
  // tail
  const xt = 0.72 * W, zt = B.tailZ(xt), yt = belt(zt) - 0.2;
  for (const e of [-1, 1]) { red.push(blob(0.56, 0.27, 0.3, e * xt, yt, zt + 0.15, -e * 0.55)); tail.push(bx(0.62, 0.06, 0.06, e * (xt - 0.02), yt, zt - 0.06, -e * 0.55)); }
  dark.push(bx(1.8, 0.5, 0.05, 0, yt - 0.62, -h - 0.01)); plate.push(bx(1.55, 0.36, 0.03, 0, yt - 0.62, -h - 0.04));
  alloy.push(bx(1.7, 0.05, 0.05, 0, yt - 0.3, -h - 0.02), T(new THREE.CylinderGeometry(0.09, 0.09, 0.4, 10), 0.55 * W, s.clear + 0.18, -h + 0.15, 0, PI / 2));   // chrome strip, exhaust
  trim.push(bx(1.25 * W, 0.3, 0.1, 0, s.clear + 0.62, -h + 0.02));
  red.push(bx(1.1, 0.05, 0.05, 0, top(s.rear[1] - 0.12) - 0.06, s.rear[1] - 0.16));                         // high-level brake lamp
  // sides: mirrors, shut lines, handles
  const zm = s.screen[0] + 0.25, wm = wide(zm);
  for (const e of [-1, 1]) {
    paint.push(blob(0.2, 0.14, 0.3, e * (wm + 0.17), belt(zm) + 0.2, zm, 0)); gloss.push(bx(0.18, 0.06, 0.12, e * (wm - 0.02), belt(zm) + 0.12, zm));
    for (const z of s.handles) alloy.push(bx(0.045, 0.06, 0.44, e * wide(z) * 0.992, belt(z) - 0.3, z));
    gloss.push(bx(0.03, 0.035, 0.7, e * 0.36 * W, top(s.screen[1] + 0.1) + 0.05, s.screen[1] + 0.12, e * 1.25));   // wipers
  }
  for (const z of s.doors) trim.push(B.shut(z));
  paint.push(T(new THREE.ConeGeometry(0.11, 0.42, 4), 0, top(s.rear[1] + 0.9) + 0.14, s.rear[1] + 0.9, 0, -0.9));       // roof antenna fin
  if (s.rails) for (const e of [-1, 1]) alloy.push(bx(0.08, 0.08, s.rails[1] - s.rails[0], e * (W * 0.72), s.H + 0.07, (s.rails[0] + s.rails[1]) / 2));
  return { L: s.L, W: s.W, parts: { paint: join(paint), glass: B.glass, trim: join([...trim, ...gloss]), dark: join(dark), alloy: join(alloy), head: join(head), tail: join(tail), red: join(red), plate: join(plate) } };
}

const SPECS = [
  // compact hatchback, about 3.85 m
  { L: 12.6, W: 5.7, H: 4.97, axle: 4.0, R: 1.0, clear: 0.6, screen: [1.2, 3.3], rear: [-5.95, -4.8], doors: [2.25, -0.75, -3.05], handles: [-0.15, -2.55],
    top: [[-6.3, 3.2], [-6.15, 3.45], [-5.95, 3.62], [-4.8, 4.86], [-3, 4.96], [0, 4.97], [1.2, 4.86], [3.3, 3.5], [4.6, 3.3], [5.7, 3.04], [6.15, 2.92], [6.3, 2.72]],
    belt: [[-6.3, 3.05], [-6.0, 3.34], [-4.8, 3.45], [1.5, 3.3], [3.3, 3.26], [4.6, 3.12], [5.7, 2.9], [6.3, 2.62]], roofW: [[-6.3, 2.0], [-4.8, 2.15], [1.2, 2.2], [3.3, 2.5], [6.3, 2.3]] },
  // saloon, about 4.45 m
  { L: 14.6, W: 5.75, H: 4.82, axle: 4.35, R: 1.02, clear: 0.58, screen: [1.4, 3.7], rear: [-4.9, -2.9], doors: [2.55, -0.4, -2.8], handles: [0.2, -2.3],
    top: [[-7.3, 3.25], [-7.15, 3.5], [-6.6, 3.62], [-4.9, 3.72], [-2.9, 4.72], [-1, 4.82], [1.4, 4.72], [3.7, 3.46], [5.2, 3.28], [6.6, 3.02], [7.15, 2.9], [7.3, 2.7]],
    belt: [[-7.3, 3.1], [-7.0, 3.36], [-4.9, 3.5], [1.8, 3.28], [3.7, 3.22], [5.2, 3.1], [6.6, 2.88], [7.3, 2.6]], roofW: [[-7.3, 2.2], [-4.9, 2.5], [-2.9, 2.2], [1.4, 2.22], [3.7, 2.52], [7.3, 2.3]] },
  // compact SUV, about 4.3 m, with black lower cladding and roof rails
  { L: 14.1, W: 5.9, H: 5.42, axle: 4.25, R: 1.14, clear: 0.78, clad: true, rails: [-4.6, 0.9], screen: [1.8, 3.7], rear: [-6.65, -5.6], doors: [2.6, -0.5, -3.35], handles: [0.1, -2.9],
    top: [[-7.05, 3.55], [-6.9, 3.82], [-6.65, 4.0], [-5.6, 5.28], [-3, 5.42], [0, 5.42], [1.8, 5.3], [3.7, 4.0], [5.2, 3.82], [6.4, 3.56], [6.9, 3.42], [7.05, 3.2]],
    belt: [[-7.05, 3.4], [-6.8, 3.68], [-5.6, 3.9], [2.0, 3.72], [3.7, 3.7], [5.2, 3.58], [6.4, 3.36], [7.05, 3.08]], roofW: [[-7.05, 2.1], [-5.6, 2.3], [1.8, 2.36], [3.7, 2.6], [7.05, 2.3]] },
];
// a Gujarat number plate (GJ-05 is Surat); the numbers are made up
function plateTexture(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 64; const x = c.getContext('2d');
  x.fillStyle = '#f4f3ee'; x.fillRect(0, 0, 256, 64); x.strokeStyle = '#16171a'; x.lineWidth = 3; x.strokeRect(3, 3, 250, 58);
  x.fillStyle = '#1c3f94'; x.fillRect(6, 6, 22, 52); x.fillStyle = '#16171a'; x.font = '700 36px "Barlow Condensed", Arial, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, 142, 34);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

// A fleet of n cars spread over the three body styles. Returns set(i, matrix), tint(i, colour), commit(), and each car's size.
export function carFleet(site, M, n, styleOf = i => i % 3) {
  const styles = SPECS.map(car), S = o => new THREE.MeshStandardMaterial(o);
  const mats = {
    paint: new THREE.MeshPhysicalMaterial({ color: '#c6c6c6', metalness: 0.55, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.05, envMapIntensity: 1.15 }),      // metallic base under a clear coat
    glass: S({ color: '#56636b', metalness: 1, roughness: 0.09, envMapIntensity: 1.1 }),      // tinted glass: mostly a reflection of the sky
    trim: S({ color: '#17181a', roughness: 0.7, metalness: 0.1, envMapIntensity: 0.5 }), dark: S({ color: '#0b0b0c', roughness: 0.9, envMapIntensity: 0.15 }),
    alloy: S({ color: '#cfd2d6', metalness: 1, roughness: 0.24, envMapIntensity: 1 }), red: S({ color: '#7c0d10', roughness: 0.18, metalness: 0.2, envMapIntensity: 1 }),
    head: M.headlight, tail: M.taillight,
  };
  const plates = ['GJ 05 KR 4821', 'GJ 05 PM 7306', 'GJ 05 RT 1594'].map(t => S({ map: plateTexture(t), roughness: 0.55 }));
  const slot = [], count = [0, 0, 0];
  for (let i = 0; i < n; i++) { const s = styleOf(i) % 3; slot.push([s, count[s]++]); }
  const meshes = styles.map((st, s) => count[s] ? Object.entries(st.parts).filter(([, g]) => g).map(([k, g]) => {
    const im = new THREE.InstancedMesh(g, k === 'plate' ? plates[s] : mats[k], count[s]);
    im.castShadow = k === 'paint' || k === 'trim' || k === 'glass'; im.receiveShadow = k === 'paint'; im.frustumCulled = false; im.userData.part = k; im.layers.set(1); im.userData.noPick = im.userData.noAO = true; site.add(im); return im;
  }) : []);
  return {
    size: i => styles[slot[i][0]],
    set(i, mx) { const [s, k] = slot[i]; for (const im of meshes[s]) im.setMatrixAt(k, mx); },
    tint(i, c) { const [s, k] = slot[i]; meshes[s].find(m => m.userData.part === 'paint').setColorAt(k, c); },
    commit() { for (const ms of meshes) for (const im of ms) { im.instanceMatrix.needsUpdate = true; if (im.instanceColor) im.instanceColor.needsUpdate = true; } },
    moved() { for (const ms of meshes) for (const im of ms) im.instanceMatrix.needsUpdate = true; },
    show(on) { for (const ms of meshes) for (const im of ms) im.visible = on; },
  };
}

// Scanned cars under dust covers (Poly Haven, CC0), a common sight in a society car park. list: [x, z, heading] in site feet.
export function coveredCars(site, list) {
  return new Promise(res => new GLTFLoader().load('./assets/models/covered_car/covered_car.gltf', g => {
    for (const [x, z, ry] of list) {
      const c = g.scene.clone(true); c.scale.setScalar(1 / FT); c.position.set(x, 0.25, z); c.rotation.y = ry;
      c.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.material.envMapIntensity = 0.6; o.layers.set(1); o.userData.noPick = o.userData.noAO = true; } }); site.add(c);
    }
    res();
  }, undefined, () => res()));
}
