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

const f32 = (a, n) => { const out = new Float32Array(a.count * n); for (let i = 0; i < a.count; i++) { out[i * n] = a.getX(i); out[i * n + 1] = a.getY(i); if (n > 2) out[i * n + 2] = a.getZ(i); } return new THREE.BufferAttribute(out, n); };
const CACHE = {};
const load = (key, cfg) => CACHE[key] || (CACHE[key] = build(key, cfg));      // each file is read and flattened once, then shared
async function build(key, cfg) {
  const g = await new Promise(res => new GLTFLoader().load(`./assets/vehicles/${key}.glb`, res, undefined, () => res(null)));
  if (!g) return null;
  g.scene.updateMatrixWorld(true);
  const groups = new Map(), found = [];
  g.scene.traverse(o => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    const src = o.geometry, geo = new THREE.BufferGeometry();
    geo.setAttribute('position', f32(src.attributes.position, 3));
    if (src.attributes.normal) geo.setAttribute('normal', f32(src.attributes.normal, 3));
    geo.setAttribute('uv', src.attributes.uv ? f32(src.attributes.uv, 2) : new THREE.BufferAttribute(new Float32Array(src.attributes.position.count * 2), 2));
    if (src.index) geo.setIndex(Array.from(src.index.array));
    if (!src.attributes.normal) geo.computeVertexNormals();
    geo.applyMatrix4(o.matrixWorld);
    let flat = geo.index ? geo.toNonIndexed() : geo;
    if (o.matrixWorld.determinant() < 0) { const p = flat.attributes; for (const k of ['position', 'normal', 'uv']) { const a = p[k], n = a.itemSize, arr = a.array; for (let t = 0; t < a.count; t += 3) for (let c = 0; c < n; c++) { const i1 = (t + 1) * n + c, i2 = (t + 2) * n + c, v = arr[i1]; arr[i1] = arr[i2]; arr[i2] = v; } } }
    const mat = Array.isArray(o.material) ? o.material[0] : o.material;
    flat.computeBoundingBox(); found.push({ mat, flat, size: flat.boundingBox.getSize(new THREE.Vector3()) });
  });
  // Some models ship inside a studio set: a floor, a fake shadow card or a backdrop of a few big polygons.
  // Drop flat cards as wide as everything else, then any very simple mesh that dwarfs the rest of the model.
  const dim = f => Math.max(f.size.x, f.size.y, f.size.z), thin = f => Math.min(f.size.x, f.size.y, f.size.z);
  let keep = found.filter((f, i, all) => !(all.length > 1 && thin(f) < 0.03 * dim(f) && dim(f) > 0.45 * Math.max(...all.map(dim))));
  for (let guard = 0; guard < 6 && keep.length > 1; guard++) {
    const big = keep.reduce((a, f) => (dim(f) > dim(a) ? f : a)), rest = keep.filter(f => f !== big), bb = new THREE.Box3();
    for (const f of rest) bb.union(f.flat.boundingBox);
    const rs = bb.getSize(new THREE.Vector3());
    if (big.flat.attributes.position.count / 3 < 200 && Math.max(rs.x, rs.y, rs.z) < 0.6 * dim(big)) keep = rest; else break;
  }
  for (const f of keep) { if (!groups.has(f.mat)) groups.set(f.mat, []); groups.get(f.mat).push(f.flat); }
  const parts = [...groups].map(([mat, list]) => [mat, list.length > 1 ? mergeGeometries(list) : list[0]]).filter(p => p[1]);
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
  (window.__veh || (window.__veh = {}))[key] = { w: +(s2.x * k).toFixed(2), l: +(cfg.len / FT).toFixed(2), h: +(s2.y * k).toFixed(2), turn, parts: parts.length };
  return { parts, width: s2.x * k, length: cfg.len / FT, height: s2.y * k };
}

// spots: { key: [[x, y, z, heading, tint?], ...] } in site feet. Resolves when every model is in the scene.
export function parkVehicles(site, spots) {
  const dummy = new THREE.Object3D(), col = new THREE.Color();
  return Promise.all(Object.entries(spots).map(async ([key, list]) => {
    const cfg = MODELS[key]; if (!cfg || !list.length) return;
    const model = await load(key, cfg); if (!model) return;
    for (const [mat, geo] of model.parts) {
      const paint = cfg.paint && cfg.paint.includes(mat.name) && list.some(p => p[4]), im = new THREE.InstancedMesh(geo, mat, list.length);
      if (paint) mat.color.set('#ffffff');
      list.forEach(([x, y, z, ry, tint], i) => {
        dummy.position.set(x, y, z); dummy.rotation.set(0, ry, 0); dummy.updateMatrix(); im.setMatrixAt(i, dummy.matrix);
        if (paint) im.setColorAt(i, col.set(tint || '#8a8e93'));
      });
      im.castShadow = !mat.transparent; im.receiveShadow = !mat.transparent; im.userData.noPick = true; if (mat.transparent) { im.userData.noAO = true; im.renderOrder = 3; }
      site.add(im);
    }
  }));
}

// Moving traffic drawn with the same real models. plan: [key, ...] one entry per car; tints: body colours for models that take them.
// Resolves to { set(i, matrix), moved(), show(on) }.
export async function movingFleet(site, plan, tints = {}) {
  const keys = [...new Set(plan)], col = new THREE.Color(), sets = {}, slot = [], count = {};
  for (const k of plan) { count[k] = (count[k] || 0) + 1; slot.push([k, count[k] - 1]); }
  await Promise.all(keys.map(async key => {
    const cfg = MODELS[key], model = cfg && await load(key, cfg); if (!model) return;
    sets[key] = model.parts.map(([src, geo]) => {
      const mat = src.clone(), paint = cfg.paint && cfg.paint.includes(src.name) && tints[key], im = new THREE.InstancedMesh(geo, mat, count[key]);
      if (paint) { mat.color.set('#ffffff'); for (let i = 0; i < count[key]; i++) im.setColorAt(i, col.set(tints[key][i % tints[key].length])); }
      im.castShadow = false; im.receiveShadow = false; im.frustumCulled = false; im.visible = false; im.userData.noPick = true; im.userData.noAO = true; if (mat.transparent) im.renderOrder = 3;
      site.add(im); return im;
    });
  }));
  // a soft contact shadow under each moving car (the sun's shadow map is only redrawn when the scene changes)
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 8, 64, 64, 62);
  gr.addColorStop(0, 'rgba(0,0,0,0.62)'); gr.addColorStop(0.6, 'rgba(0,0,0,0.42)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
  const sg = new THREE.PlaneGeometry(8.2, 17.5); sg.rotateX(-Math.PI / 2); sg.translate(0, 0.05, 0);
  const shade = new THREE.InstancedMesh(sg, new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false }), plan.length);
  shade.frustumCulled = false; shade.visible = false; shade.renderOrder = 2; shade.userData.noPick = shade.userData.noAO = true; site.add(shade);
  return {
    ready: keys.every(k => sets[k]),
    set(i, mx) { const [k, n] = slot[i], ms = sets[k]; if (ms) for (const im of ms) im.setMatrixAt(n, mx); shade.setMatrixAt(i, mx); },
    moved() { for (const k in sets) for (const im of sets[k]) im.instanceMatrix.needsUpdate = true; shade.instanceMatrix.needsUpdate = true; },
    show(on) { for (const k in sets) for (const im of sets[k]) im.visible = on; shade.visible = on; },
  };
}
