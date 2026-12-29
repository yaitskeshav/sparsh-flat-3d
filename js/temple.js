// The society temple, in white marble: stepped platform, pillared mandap, sanctum with a curved (nagara) shikhara,
// amalaka, brass kalash and saffron flag. Site feet; the entrance faces east toward the driveway. Proposed design:
// the prospectus only marks the temple's position.
import * as THREE from 'three';
import { Batch, FT } from './core.js';

export function buildTemple(site, M) {
  const g = new THREE.Group(); site.add(g);
  const W = M.mandir = new THREE.MeshStandardMaterial({ color: '#f4f0e7', roughness: 0.42, envMapIntensity: 0.8 });
  const G = M.brass, b = new Batch(FT), CZ = 107, PI = Math.PI;
  const put = (mat, geo, x, y, z, ry = 0, sx = 1, sy = sx, sz = sx) => b.geo(mat, geo, new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz)));
  const lathe = (pts, seg, flat) => { let geo = new THREE.LatheGeometry(pts.map(p => new THREE.Vector2(p[0], p[1])), seg); if (flat) { geo = geo.toNonIndexed(); geo.computeVertexNormals(); } return geo; };

  // platform in three steps, and the stair on the east
  b.box(W, 3.0, 29.1, 0.3, 1.4, 99.4, 114.6); b.box(W, 3.4, 28.7, 1.4, 1.9, 99.8, 114.2); b.box(W, 3.8, 28.3, 1.9, 2.4, 100.2, 113.8);
  b.box(W, 28.3, 31.3, 0.3, 1.4, 104, 110); b.box(W, 28.3, 30.3, 1.4, 1.9, 104, 110); b.box(W, 28.3, 29.3, 1.9, 2.4, 104, 110);
  for (const z of [103.3, 110]) { b.box(W, 28.3, 31.5, 0.3, 1.9, z, z + 0.7); b.box(W, 28.3, 29.6, 1.9, 2.9, z, z + 0.7); b.box(W, 31.0, 31.7, 1.9, 2.3, z - 0.1, z + 0.8); }

  // sanctum: hollow, with the doorway on the east
  const x0 = 6.6, x1 = 14.6, z0 = 103, z1 = 111, top = 11.4;
  b.box(W, x0, x0 + 0.6, 2.4, top, z0, z1); b.box(W, x0, x1, 2.4, top, z0, z0 + 0.6); b.box(W, x0, x1, 2.4, top, z1 - 0.6, z1);
  b.box(W, x1 - 0.6, x1, 2.4, top, z0, 105.6); b.box(W, x1 - 0.6, x1, 2.4, top, 108.4, z1); b.box(W, x1 - 0.6, x1, 8.8, top, 105.6, 108.4);
  b.box(W, x0 - 0.25, x0, 2.4, 3.1, z0 - 0.25, z1 + 0.25); b.box(W, x0, x1 + 0.25, 2.4, 3.1, z0 - 0.25, z0); b.box(W, x0, x1 + 0.25, 2.4, 3.1, z1, z1 + 0.25);       // base moulding
  b.box(W, x1, x1 + 0.25, 2.4, 3.1, z0, 105.3); b.box(W, x1, x1 + 0.25, 2.4, 3.1, 108.7, z1);
  for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) b.box(W, x - 0.42, x + 0.42, 3.1, 10.7, z - 0.42, z + 0.42);                                      // corner pilasters
  for (const y of [5.2, 7.6]) { b.box(W, x0 - 0.08, x0, y, y + 0.22, z0, z1); b.box(W, x0, x1, y, y + 0.22, z0 - 0.08, z0); b.box(W, x0, x1, y, y + 0.22, z1, z1 + 0.08); }   // string courses
  b.box(W, x0 - 0.2, x1 + 0.2, 10.7, top, z0 - 0.2, z1 + 0.2); b.box(W, x0 - 0.45, x1 + 0.45, top, top + 0.5, z0 - 0.45, z1 + 0.45);                              // cornice
  b.box(G, x1, x1 + 0.1, 2.4, 8.8, 105.32, 105.6); b.box(G, x1, x1 + 0.1, 2.4, 8.8, 108.4, 108.68); b.box(G, x1, x1 + 0.1, 8.8, 9.12, 105.32, 108.68);          // brass door frame
  // inside: a pedestal with a purna kalash (brass pot, mango leaves, coconut) before a saffron cloth
  b.box(W, 8.0, 10.4, 2.4, 3.5, 105.8, 108.2); b.box(W, 8.25, 10.15, 3.5, 3.7, 106.05, 107.95);
  b.box(M.saffron, x0 + 0.62, x0 + 0.68, 3.2, 8.6, 105.0, 109.0);
  put(G, lathe([[0, 0], [0.34, 0], [0.56, 0.3], [0.6, 0.55], [0.46, 0.82], [0.3, 0.95], [0.36, 1.08], [0, 1.08]], 16), 9.2, 3.7, CZ);
  const leaf = new THREE.ConeGeometry(0.12, 0.55, 5); for (let i = 0; i < 6; i++) { const a = i * PI / 3; put(M.palm, leaf, 9.2 + Math.cos(a) * 0.3, 4.95, CZ + Math.sin(a) * 0.3, 0, 1, 1, 0.35); }
  put(M.trunk, new THREE.SphereGeometry(0.3, 12, 10), 9.2, 5.05, CZ, 0, 1, 1.15, 1);
  const flame = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.9, 0.6) });
  for (const z of [106.2, 107.8]) { put(G, lathe([[0, 0], [0.16, 0], [0.05, 0.12], [0.05, 0.5], [0.2, 0.62], [0.22, 0.7], [0, 0.7]], 10), 10.6, 2.4, z); put(flame, new THREE.SphereGeometry(0.07, 8, 6), 10.6, 3.2, z, 0, 1, 1.7, 1); }

  // shikhara: square in plan, curving in to the neck, with a projecting band on each face and horizontal courses
  const sw = [[4.0, 0], [3.96, 0.7], [3.82, 1.9], [3.56, 3.3], [3.2, 4.9], [2.75, 6.5], [2.2, 8.1], [1.65, 9.5], [1.2, 10.6], [0.95, 11.3]], base = top + 0.5;
  const tower = lathe(sw.map(([w, y]) => [w * Math.SQRT2, y]), 4, true), bhadra = lathe(sw.map(([w, y]) => [w * 1.1, y]), 4, true);
  put(W, tower, 10.6, base, CZ, PI / 4); put(W, bhadra, 10.6, base, CZ, 0);
  const wAt = y => { for (let i = 1; i < sw.length; i++) if (y <= sw[i][1]) { const [a, ya] = sw[i - 1], [c, yc] = sw[i]; return a + (c - a) * (y - ya) / (yc - ya); } return 0.95; };
  for (let y = 1.3; y < 10.5; y += 1.5) { const w = wAt(y) + 0.14; b.box(W, 10.6 - w, 10.6 + w, base + y, base + y + 0.14, CZ - w, CZ + w); }
  put(W, new THREE.CylinderGeometry(0.85, 0.95, 0.6, 16), 10.6, base + 11.6, CZ);
  const am = new THREE.TorusGeometry(1.0, 0.52, 10, 20); am.rotateX(PI / 2); put(W, am, 10.6, base + 12.3, CZ, 0, 1, 0.8, 1);                                      // amalaka
  put(G, lathe([[0, 0], [0.5, 0], [0.64, 0.4], [0.42, 0.8], [0.18, 1.1], [0.32, 1.4], [0.1, 1.8], [0, 2.3]], 16), 10.6, base + 12.75, CZ);                           // kalash
  put(M.steel, new THREE.CylinderGeometry(0.05, 0.05, 5, 6), 10.6, base + 17, CZ);
  for (const [x, z] of [[x0 + 0.3, z0 + 0.3], [x1 - 0.3, z0 + 0.3], [x0 + 0.3, z1 - 0.3], [x1 - 0.3, z1 - 0.3]]) { put(W, tower, x, base, z, PI / 4, 0.2, 0.3, 0.2); put(G, new THREE.SphereGeometry(0.22, 10, 8), x, base + 3.6, z); }

  // mandap: four turned columns, beams, a deep chajja and a stepped roof with its own small kalash
  const colProfile = [[0.62, 0], [0.62, 0.5], [0.5, 0.62], [0.42, 0.8], [0.42, 2.2], [0.5, 2.32], [0.5, 2.5], [0.38, 2.62], [0.36, 5.6], [0.46, 5.75], [0.46, 5.95], [0.36, 6.05], [0.5, 6.5], [0.68, 6.75], [0.68, 7.0]], col = lathe(colProfile, 14);
  for (const [x, z] of [[17.6, 102.4], [27, 102.4], [17.6, 111.6], [27, 111.6]]) { b.box(W, x - 0.72, x + 0.72, 2.4, 2.7, z - 0.72, z + 0.72); put(W, col, x, 2.7, z); b.box(W, x - 0.8, x + 0.8, 9.7, 10.0, z - 0.8, z + 0.8); }
  b.box(W, 17.0, 27.6, 10.0, 10.7, 101.8, 103.0); b.box(W, 17.0, 27.6, 10.0, 10.7, 111.0, 112.2); b.box(W, 17.0, 18.2, 10.0, 10.7, 103.0, 111.0); b.box(W, 26.4, 27.6, 10.0, 10.7, 103.0, 111.0);
  b.box(W, 16.0, 28.6, 10.7, 11.0, 100.8, 113.2); b.box(W, 14.6, 16.0, 10.7, 11.0, 104.4, 109.6);
  for (let k = 0; k < 5; k++) { const hf = 5.3 - k * 1.0; b.box(W, 22.3 - hf, 22.3 + hf, 11.0 + k * 0.6, 11.6 + k * 0.6, CZ - hf * 0.98, CZ + hf * 0.98); }
  put(W, new THREE.SphereGeometry(1.25, 18, 12), 22.3, 14.0, CZ, 0, 1, 0.85, 1);
  put(G, lathe([[0, 0], [0.5, 0], [0.64, 0.4], [0.42, 0.8], [0.18, 1.1], [0.32, 1.4], [0.1, 1.8], [0, 2.3]], 14), 22.3, 14.95, CZ, 0, 0.6);
  // the bell
  put(M.steel, new THREE.CylinderGeometry(0.03, 0.03, 1.0, 6), 22.3, 9.5, CZ); put(G, lathe([[0, 0.9], [0.16, 0.86], [0.26, 0.6], [0.36, 0.25], [0.46, 0.08], [0.48, 0], [0, 0]], 14), 22.3, 8.1, CZ);
  for (const m of b.build(g)) { m.castShadow = true; m.receiveShadow = true; }
  // the flag
  const fl = new THREE.Mesh(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 0, 0), new THREE.Vector3(2.8, -0.75, 0), new THREE.Vector3(0, -1.5, 0)]), M.saffron); fl.geometry.computeVertexNormals(); fl.position.set(10.66, base + 19.4, CZ); g.add(fl);
  return g;
}
