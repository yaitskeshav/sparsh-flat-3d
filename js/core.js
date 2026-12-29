// Shared helpers: units, geometry batching, mesh shortcuts, tweens, interaction registry.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const FT = 0.3048;                 // the prospectus is dimensioned in feet
export const ft = v => v * FT;
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Batch: static geometry merged per material ---------- */
export class Batch {
  constructor(s = 1) { this.m = new Map(); this.s = s; }   // s scales uv (e.g. feet to metres)
  acc(mat) {
    let a = this.m.get(mat);
    if (!a) { a = { p: [], n: [], u: [], i: [] }; this.m.set(mat, a); }
    return a;
  }
  // one quad; uv taken from position so textures tile continuously in metres
  face(mat, v, nx, ny, nz, ax) {
    const a = this.acc(mat), b = a.p.length / 3, s = this.s;
    for (let k = 0; k < 4; k++) {
      const x = v[k * 3], y = v[k * 3 + 1], z = v[k * 3 + 2];
      a.p.push(x, y, z); a.n.push(nx, ny, nz);
      if (ax === 0) a.u.push(z * s, y * s); else if (ax === 1) a.u.push(x * s, z * s); else a.u.push(x * s, y * s);
    }
    a.i.push(b, b + 1, b + 2, b, b + 2, b + 3);
  }
  // axis-aligned box in metres. mat: Material, or {px,nx,py,ny,pz,nz,all} (null skips a face)
  box(mat, x0, x1, y0, y1, z0, z1) {
    if (x0 > x1) [x0, x1] = [x1, x0];
    if (y0 > y1) [y0, y1] = [y1, y0];
    if (z0 > z1) [z0, z1] = [z1, z0];
    const g = k => (mat && mat.isMaterial) ? mat : (mat[k] !== undefined ? mat[k] : mat.all);
    let m;
    if ((m = g('px'))) this.face(m, [x1, y0, z1, x1, y0, z0, x1, y1, z0, x1, y1, z1], 1, 0, 0, 0);
    if ((m = g('nx'))) this.face(m, [x0, y0, z0, x0, y0, z1, x0, y1, z1, x0, y1, z0], -1, 0, 0, 0);
    if ((m = g('py'))) this.face(m, [x0, y1, z1, x1, y1, z1, x1, y1, z0, x0, y1, z0], 0, 1, 0, 1);
    if ((m = g('ny'))) this.face(m, [x0, y0, z0, x1, y0, z0, x1, y0, z1, x0, y0, z1], 0, -1, 0, 1);
    if ((m = g('pz'))) this.face(m, [x0, y0, z1, x1, y0, z1, x1, y1, z1, x0, y1, z1], 0, 0, 1, 2);
    if ((m = g('nz'))) this.face(m, [x1, y0, z0, x0, y0, z0, x0, y1, z0, x1, y1, z0], 0, 0, -1, 2);
  }
  // append any geometry, transformed
  geo(mat, g, mx) {
    const a = this.acc(mat), b = a.p.length / 3;
    const pos = g.attributes.position, nor = g.attributes.normal, uv = g.attributes.uv;
    const nm = new THREE.Matrix3().getNormalMatrix(mx), v = new THREE.Vector3();
    const flip = mx.determinant() < 0;
    for (let k = 0; k < pos.count; k++) {
      v.fromBufferAttribute(pos, k).applyMatrix4(mx); a.p.push(v.x, v.y, v.z);
      if (nor) { v.fromBufferAttribute(nor, k).applyMatrix3(nm).normalize(); a.n.push(v.x, v.y, v.z); } else a.n.push(0, 1, 0);
      if (uv) a.u.push(uv.getX(k), uv.getY(k)); else a.u.push(0, 0);
    }
    const idx = [];
    if (g.index) for (let k = 0; k < g.index.count; k++) idx.push(g.index.getX(k));
    else for (let k = 0; k < pos.count; k++) idx.push(k);
    for (let k = 0; k < idx.length; k += 3) {
      if (flip) a.i.push(b + idx[k], b + idx[k + 2], b + idx[k + 1]);
      else a.i.push(b + idx[k], b + idx[k + 1], b + idx[k + 2]);
    }
  }
  geometryFor(mat) {
    const a = this.m.get(mat);
    if (!a || !a.p.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(a.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(a.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(a.u, 2));
    g.setIndex(a.i);
    return g;
  }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const mat of this.m.keys()) {
      const g = this.geometryFor(mat);
      if (!g) continue;
      const mesh = new THREE.Mesh(g, mat);
      mesh.castShadow = cast && !mat.transparent; mesh.receiveShadow = receive;
      parent.add(mesh); out.push(mesh);
    }
    this.m.clear();
    return out;
  }
}

// Merge the static meshes below `group` per material. Subtrees flagged userData.keep stay live.
export function bake(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const bc = new Batch(), bn = new Batch(), rm = [];
  const visit = o => {
    if (o !== group && (o.userData.keep || o.userData.ia)) return;
    if (o.isMesh && !o.isInstancedMesh && !o.children.length && !Array.isArray(o.material) && !o.userData.keep) {
      const mx = new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld);
      (o.castShadow ? bc : bn).geo(o.material, o.geometry, mx);
      rm.push(o);
    }
    for (const c of [...o.children]) visit(c);
  };
  visit(group);
  for (const o of rm) { o.parent.remove(o); o.geometry.dispose(); }
  bc.build(group, { cast: true });
  bn.build(group, { cast: false });
  return group;
}

/* ---------- mesh shortcuts (y is the base of the shape, metres) ---------- */
export function box(parent, mat, w, h, d, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
}
export function rbox(parent, mat, w, h, d, x = 0, y = 0, z = 0, r = 0.03, seg = 3) {
  r = Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3);
  const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, seg, r), mat);
  m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
}
export function cyl(parent, mat, rt, rb, h, x = 0, y = 0, z = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat);
  m.position.set(x, y + h / 2, z); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
}
export function sph(parent, mat, r, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1, seg = 16) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(r, seg, Math.max(8, seg * 0.75 | 0)), mat);
  m.position.set(x, y, z); m.scale.set(sx, sy, sz); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
}
export function lathe(parent, mat, pts, x = 0, y = 0, z = 0, seg = 24) {
  const m = new THREE.Mesh(new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg), mat);
  m.position.set(x, y, z); m.castShadow = m.receiveShadow = true;
  parent.add(m); return m;
}
export function grp(parent, x = 0, y = 0, z = 0, ry = 0) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry;
  if (parent) parent.add(g); return g;
}

/* ---------- tweens ---------- */
const tweens = new Set();
export const ease = t => t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
export function tween({ dur = 0.6, update, done, e = ease }) {
  const t = { t: 0, dur, update, done, e };
  tweens.add(t); return t;
}
export function cancelTween(t) { if (t) tweens.delete(t); }
export function tickTweens(dt) {
  for (const t of tweens) {
    t.t += dt / t.dur;
    const k = Math.min(1, t.t);
    t.update(t.e(k));
    if (k >= 1) { tweens.delete(t); if (t.done) t.done(); }
  }
  return tweens.size > 0;
}

/* ---------- interaction registry ---------- */
export const IA = { list: [], colliders: [], dirty: true };
// def: { name, hint (string | () => string), click(), info }
export function interactive(obj, def) { obj.userData.ia = def; IA.list.push(obj); return obj; }
// rectangle (feet, flat-local) that blocks walking; `on` may be a function returning whether it blocks now
export function collider(x0, y0, x1, y1, on) { IA.colliders.push({ x0: Math.min(x0, x1), y0: Math.min(y0, y1), x1: Math.max(x0, x1), y1: Math.max(y0, y1), on }); }

/* ---------- tiny event bus: moving parts announce themselves (used for sound) ---------- */
export const BUS = { fns: [], on(f) { this.fns.push(f); }, emit(type, data) { for (const f of this.fns) f(type, data); } };
