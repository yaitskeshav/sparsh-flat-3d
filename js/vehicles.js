// Real vehicle models by Sketchfab artists (CC BY 4.0, credited below and in the page). Each model is flattened to
// one mesh per material, turned so its length runs along z, scaled to the real vehicle's length and stood on the
// ground, then drawn once per parked position with instancing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FT } from './core.js';

export const CREDITS = [
  ['Honda City 2017', 'dewa', '75671276d4da476294202a5dc050a99e'], ['2013 Suzuki WagonR', 'BHP3D', '71112627f42342099ff95b59e7532663'],
  ['Swift 2024', '@ShreyanshChaurasia_12', '07cf082bab4d430a8a764a23590e35fa'], ['2023 Hyundai Creta', '007', '995cd59ae58b4527b079dc4bf8a36049'],
  ['Activa scooty 3d model fts', 'Sunny khude 3d model', 'de84863d474d4276ae52ff9ab72337bb'], ['Indian Scooter 3d model low poly', 'Shiveloper', '0162842f5bda4ef3b30972fd634c10bb'],
  ['Yamaha Motorcycle Fz 16', 'Javier.Herrera', 'c522b1bae9c2425db12d435ecb5e8783'], ['Bicycle - Flying Pigeon (Game Ready)', 'karthikrav1997', '77ee88b9a92c48469cf0fca3ee485c78'],
].map(([title, author, id]) => ({ title, author, url: 'https://sketchfab.com/models/' + id }));

// len = real overall length in metres; paint = materials that take a body colour; flip = model's nose points the other way
export const MODELS = {
  city: { len: 4.44, paint: ['Body'] }, wagonr: { len: 3.6, paint: ['primary'], flip: true }, swift: { len: 3.86 }, creta: { len: 4.3, paint: ['carpaint'] },
  activa: { len: 1.83 }, scooter: { len: 1.77 }, fz16: { len: 1.97 }, cycle: { len: 1.85, cutout: true },
};

const f32 = (a, n) => {
  if (a.array instanceof Float32Array && !a.isInterleavedBufferAttribute && !a.normalized && a.itemSize === n) return new THREE.BufferAttribute(new Float32Array(a.array), n);   // plain floats: one copy
  const out = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { out[i * n] = a.getX(i); out[i * n + 1] = a.getY(i); if (n > 2) out[i * n + 2] = a.getZ(i); } return new THREE.BufferAttribute(out, n);
};
const breathe = () => new Promise(r => setTimeout(r, 0));          // hand the page back between heavy steps so it never locks up
// Heavy outdoor detail lives on layer 1: the main camera draws it, but picking rays, the sun-analysis rays and the
// room-reflection probe (all layer 0) skip it. Those were testing or redrawing millions of triangles.
export const heavy = o => { o.layers.set(1); o.userData.noPick = true; o.userData.noAO = true; return o; };
const CACHE = {};
const load = (key, cfg) => CACHE[key] || (CACHE[key] = build(key, cfg));      // each file is read and flattened once, then shared
async function build(key, cfg) {
  const g = await new Promise(res => new GLTFLoader().load(`./assets/vehicles/${key}.glb`, res, undefined, () => res(null)));
  if (!g) return null;
  await breathe();
  g.scene.updateMatrixWorld(true);
  const groups = new Map(), found = [];
  g.scene.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const src = o.geometry, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', f32(src.attributes.position, 3));
    if (src.attributes.normal) geo.setAttribute('normal', f32(src.attributes.normal, 3));
    geo.setAttribute('uv', src.attributes.uv ? f32(src.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    if (src.index) geo.setIndex(new THREE.BufferAttribute(src.index.array.slice(), 1));
    if (!src.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(o.matrixWorld);
    if (o.matrixWorld.determinant() < 0) {                         // a mirrored part: turn its triangles back to face outward
      if (geo.index) { const ix = geo.index.array; for (let t = 0; t < ix.length; t += 3) { const v = ix[t + 1]; ix[t + 1] = ix[t + 2]; ix[t + 2] = v; } }
      else for (const k of ['position', 'normal', 'uv']) { const at = geo.attributes[k], n = at.itemSize, arr = at.array; for (let t = 0; t < at.count; t += 3) for (let c = 0; c < n; c++) { const i1 = (t + 1) * n + c, i2 = (t + 2) * n + c, v = arr[i1]; arr[i1] = arr[i2]; arr[i2] = v; } }
    }
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    geo.computeBoundingBox(); found.push({ mat, flat: geo, size: geo.boundingBox.getSize(new THREE.Vector3()) });
  });
  // Some models ship inside a studio set: a floor, a fake shadow card or a backdrop of a few big polygons.
  // Drop flat cards as wide as everything else, then any very simple mesh that dwarfs the rest of the model.
  const dim = f => Math.max(f.size.x, f.size.y, f.size.z), thin = f => Math.min(f.size.x, f.size.y, f.size.z), tris = f => (f.flat.index ? f.flat.index.count : f.flat.attributes.position.count) / 3;
  let keep = found.filter((f, i, all) => !(all.length > 1 && thin(f) < 0.03 * dim(f) && dim(f) > 0.45 * Math.max(...all.map(dim))));
  for (let guard = 0; guard < 6 && keep.length > 1; guard++) {
    const big = keep.reduce((a, f) => (dim(f) > dim(a) ? f : a)), rest = keep.filter(f => f !== big), bb = new THREE.Box3();
    for (const f of rest) bb.union(f.flat.boundingBox);
    const rs = bb.getSize(new THREE.Vector3());
    if (tris(big) < 200 && Math.max(rs.x, rs.y, rs.z) < 0.6 * dim(big)) keep = rest; else break;
  }
  for (const f of keep) { if (!groups.has(f.mat)) groups.set(f.mat, []); groups.get(f.mat).push(f.flat); }
  await breathe();
  const parts = [];
  for (const [mat, list] of groups) {
    const same = list.every(q => q.index) || list.every(q => !q.index), use = same ? list : list.map(q => (q.index ? q.toNonIndexed() : q));
    const merged = use.length > 1 ? mergeGeometries(use) : use[0]; if (merged) parts.push([mat, merged]);
  }
  await breathe();
  // size, orientation, footing
  const box = new THREE.Box3(), b2 = new THREE.Box3();
  for (const [, geo] of parts) { geo.computeBoundingBox(); box.union(geo.boundingBox); }
  const size = box.getSize(new THREE.Vector3()), turn = size.x > size.z, m = new THREE.Matrix4();
  if (turn) m.makeRotationY(Math.PI / 2);
  if (cfg.flip) m.premultiply(new THREE.Matrix4().makeRotationY(Math.PI));
  for (const [, geo] of parts) { geo.applyMatrix4(m); geo.computeBoundingBox(); b2.union(geo.boundingBox); }
  const s2 = b2.getSize(new THREE.Vector3()), c = b2.getCenter(new THREE.Vector3()), k = cfg.len / FT / s2.z;
  const fit = new THREE.Matrix4().makeScale(k, k, k).multiply(new THREE.Matrix4().makeTranslation(-c.x, -b2.min.y, -c.z));
  for (const [mat, geo] of parts) {
    geo.applyMatrix4(fit); geo.computeBoundingSphere(); geo.computeBoundingBox();
    mat.aoMap = null; mat.envMapIntensity = 1;
    if (mat.transmission > 0) { mat.transmission = 0; mat.transparent = true; mat.opacity = Math.min(mat.opacity, 0.42); mat.color.set('#1c2529'); mat.roughness = 0.06; mat.metalness = 0.6; }   // glass without the costly refraction pass
    if (mat.transparent && cfg.cutout) { mat.transparent = false; mat.alphaTest = 0.5; mat.depthWrite = true; }
    else if (mat.transparent) mat.depthWrite = false;
    mat.needsUpdate = true;
  }
  await breathe();
  return { parts, width: s2.x * k, length: cfg.len / FT, height: s2.y * k };
}

// spots: { key: [[x, y, z, heading, tint, zone], ...] } in site feet. Each zone gets its own meshes, so whole groups of
// parked vehicles drop out when they are off screen or too far to matter. Resolves to { show(on), cull(test) }.
export async function parkVehicles(site, spots) {
  const dummy = new THREE.Object3D(), col = new THREE.Color(), zones = {};
  for (const [key, all] of Object.entries(spots)) {                 // one model at a time, so the page stays responsive
    const cfg = MODELS[key]; if (!cfg || !all.length) continue;
    const model = await load(key, cfg); if (!model) continue;
    for (const zone of [...new Set(all.map(p => p[5] || 'E'))]) {
      const list = all.filter(p => (p[5] || 'E') === zone);
      for (const [src, geo] of model.parts) {
        const mat = src, paint = cfg.paint && cfg.paint.includes(mat.name) && list.some(p => p[4]), im = heavy(new THREE.InstancedMesh(geo, mat, list.length));
        if (paint) mat.color.set('#ffffff');
        list.forEach(([x, y, z, ry, tint], i) => { dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix); if (paint) im.setColorAt(i, col.set(tint || '#8a8e93')); });
        im.castShadow = !mat.transparent; im.receiveShadow = false; im.visible = false; if (mat.transparent) im.renderOrder = 3;
        site.add(im); (zones[zone] || (zones[zone] = [])).push(im);
      }
    }
  }
  let on = false; const seen = {};
  return {
    show(v) { on = v; for (const z in zones) for (const im of zones[z]) im.visible = v && seen[z] !== false; },
    cull(test) { for (const z in zones) { const v = test(z); if (seen[z] !== v) { seen[z] = v; for (const im of zones[z]) im.visible = on && v; } } },
  };
}
// Moving traffic drawn with the same real models. plan: [key, ...] one entry per car; tints: body colours for models that take them.
// Each frame only the cars near the viewer are sent to the GPU. Resolves to { ready, begin(), set(i, matrix, near), end(), show(on) }.
export async function movingFleet(site, plan, tints = {}) {
  const keys = [...new Set(plan)], col = new THREE.Color(), sets = {}, nth = [], count = {}, used = {}, carCol = [];
  for (const k of plan) { count[k] = (count[k] || 0) + 1; nth.push(k); carCol.push(new THREE.Color(tints[k] ? tints[k][(count[k] - 1) % tints[k].length] : '#ffffff')); }
  for (const key of keys) {
    const cfg = MODELS[key], model = cfg && await load(key, cfg); if (!model) continue;
    sets[key] = model.parts.map(([src, geo]) => {
      const mat = src.clone(), paint = cfg.paint && cfg.paint.includes(src.name) && tints[key], im = heavy(new THREE.InstancedMesh(geo, mat, count[key]));
      if (paint) { mat.color.set('#ffffff'); im.userData.paint = true; for (let i = 0; i < count[key]; i++) im.setColorAt(i, col.set(tints[key][i % tints[key].length])); }
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.visible = false; im.count = 0; if (mat.transparent) im.renderOrder = 3;
      site.add(im); return im;
    });
  }
  // a soft contact shadow under each moving car (the sun's shadow map is only redrawn when the scene changes)
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 8, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const sg = new THREE.PlaneGeometry(8.2, 17.5); sg.rotateX(-Math.PI / 2); sg.translate(0, 0.05, 0);
  const shade = heavy(new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), plan.length));
  shade.frustumCulled = false; shade.visible = false; shade.renderOrder = 2; site.add(shade);
  let sn = 0;
  return {
    ready: keys.every(k => sets[k]),
    begin() { for (const k in sets) used[k] = 0; sn = 0; },
    set(i, mx, near) { if (!near) return; const k = nth[i], ms = sets[k]; if (!ms) return; const n = used[k]++; for (const im of ms) { im.setMatrixAt(n, mx); if (im.userData.paint) im.setColorAt(n, carCol[i]); } shade.setMatrixAt(sn++, mx); },
    end() { for (const k in sets) for (const im of sets[k]) { im.count = used[k]; im.instanceMatrix.needsUpdate = true; if (im.userData.paint) im.instanceColor.needsUpdate = true; } shade.count = sn; shade.instanceMatrix.needsUpdate = true; },
    show(on) { for (const k in sets) for (const im of sets[k]) im.visible = on; shade.visible = on; },
  };
}
