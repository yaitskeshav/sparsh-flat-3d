// Photographic materials and furniture models (CC0, from Poly Haven), loaded after the first frame.
// The scene is fully usable with the drawn textures; these replace them as each file arrives.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = './assets/';
const loader = new THREE.TextureLoader();
const cache = new Map();

function image(path) {
  if (!cache.has(path)) cache.set(path, new Promise(res => loader.load(BASE + path, t => res(t), undefined, () => res(null))));
  return cache.get(path);
}
// one texture set → maps with their own tiling. size = metres per repeat (world-uv geometry); rep = repeats per face (object uv).
async function maps(set, { size, sizeY, rep, repY, rot = 0, rough } = {}) {
  const [d, n, r] = await Promise.all(['diff', 'nor', 'rough'].map(k => k === 'rough' && rough === false ? null : image(`tex/${set}/${k}.jpg`)));
  const make = (src, srgb) => {
    if (!src) return null;
    const t = src.clone(); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.rotation = rot;
    if (size) t.repeat.set(1 / size, 1 / (sizeY || size)); else t.repeat.set(rep || 1, repY || rep || 1);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace; t.needsUpdate = true; return t;
  };
  return { map: make(d, true), nor: make(n, false), rough: make(r, false) };
}
async function apply(mat, set, o = {}) {
  if (!mat) return;
  const t = await maps(set, o);
  if (!t.nor && !t.map) return;                       // files missing: keep the drawn material
  if (o.map !== false && t.map) mat.map = t.map;
  if (t.nor) { mat.normalMap = t.nor; mat.normalScale.set(o.ns ?? 1, o.ns ?? 1); mat.bumpMap = null; }
  if (t.rough && o.rough !== false) { mat.roughnessMap = t.rough; mat.roughness = o.r ?? 1; } else if (o.r !== undefined) mat.roughness = o.r;
  if (o.color) mat.color.set(o.color);
  mat.needsUpdate = true;
}

// Large-format floor tile: the stone photograph cut into 2 ft tiles with a fine joint between them.
async function tileFloor(mat) {
  const src = await image('tex/floor_tile/diff.jpg');
  if (!src) return;
  const img = src.image, S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const x = c.getContext('2d'), n = 2, tw = S / n;
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    x.save(); x.beginPath(); x.rect(i * tw, j * tw, tw, tw); x.clip();
    x.translate(i * tw + tw / 2, j * tw + tw / 2); x.rotate(((i + 2 * j) % 4) * Math.PI / 2);
    const k = 0.55 + 0.12 * ((i * 3 + j) % 3), w = img.width * k;
    x.drawImage(img, (img.width - w) * ((i * 7 + j * 3) % 5) / 5, (img.height - w) * ((i + j * 5) % 4) / 4, w, w, -tw / 2, -tw / 2, tw, tw);
    x.restore();
  }
  x.strokeStyle = 'rgba(120,110,96,0.55)'; x.lineWidth = 2;
  for (let i = 0; i <= n; i++) { x.beginPath(); x.moveTo(i * tw, 0); x.lineTo(i * tw, S); x.moveTo(0, i * tw); x.lineTo(S, i * tw); x.stroke(); }
  x.fillStyle = 'rgba(238,232,222,0.5)'; x.fillRect(0, 0, S, S);          // lift the stone toward ivory vitrified tile
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / 1.2192, 1 / 1.2192); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  mat.map = t; mat.color.set('#f1ebe0'); mat.roughness = 0.2; mat.needsUpdate = true;
}

export async function applyTextures(M, done) {
  const jobs = [
    tileFloor(M.tile),
    apply(M.woodFloor, 'wood_floor', { size: 2.2, r: 0.9, ns: 0.8 }),
    apply(M.deck, 'deck', { size: 1.6, r: 1 }),
    ...[M.paint, M.paintCeil, M.accentW, M.accentSE, M.accentNE, M.core].map(m => apply(m, 'plaster', { size: 1.8, map: false, ns: 0.45, r: 0.95 })),
    apply(M.walnut, 'walnut', { rep: 1, r: 0.75, color: '#b9977c' }), apply(M.walnutW, 'walnut', { size: 1.1, r: 0.75, color: '#b9977c' }),
    apply(M.darkWood, 'walnut', { rep: 1, r: 0.7, color: '#6a564a' }), apply(M.fluted, 'walnut', { size: 0.9, r: 0.75, color: '#a8876e' }),
    apply(M.oak, 'oak', { rep: 1, r: 0.8 }), apply(M.oakW, 'oak', { size: 1.1, r: 0.8 }),
    apply(M.concrete, 'concrete', { size: 2.5 }), apply(M.footpath, 'concrete', { size: 3, color: '#cfccc4' }),
    apply(M.ext, 'stucco', { size: 2.2, color: '#b8695f', ns: 0.8 }), apply(M.extGrey, 'stucco', { size: 2.2, color: '#9aa0a8', ns: 0.6 }), apply(M.slabGrey, 'stucco', { size: 2.2, color: '#c0c6cc', ns: 0.4 }),
    apply(M.asphalt, 'asphalt', { size: 4, color: '#c9c5bf' }), apply(M.paver, 'pavers', { size: 1.92, ns: 0.7, color: '#e9e4dc' }),
    apply(M.earth, 'ground', { size: 7, color: '#c9b99a' }),
    apply(M.grass, 'lawn', { size: 2.4, rough: false, r: 0.95, ns: 1, color: '#cfe0a8' }), apply(M.trunk, 'bark', { rep: 1, rough: false, r: 0.95, color: '#b7a894' }), apply(M.palmTrunk, 'palm_bark', { rep: 1, rough: false, r: 0.9, color: '#c9c0b2' }),
    apply(M.mandir, 'floor_tile', { size: 1.5, r: 0.55, color: '#f6f2ea', ns: 0.5 }),
    apply(M.bathDark, 'bath_tile', { size: 1.0, r: 0.42, color: '#3d6268' }),          // finger-tile feature wall
    apply(M.washTile, 'bath_tile', { size: 1.0, r: 0.9, color: '#c2bdb2' }),
    ...['sofa', 'sofaDark', 'cushTerra', 'cushTeal', 'cushMustard', 'cushSage', 'cushCream', 'linen', 'beddingGrey', 'beddingBlue', 'beddingSand', 'throwTerra', 'curtain', 'curtainDark', 'curtainSand', 'rugPlain', 'rugSage', 'towel', 'towelTeal']
      .map(k => apply(M[k], 'fabric', { rep: k.startsWith('curtain') ? 5 : 3, map: false, ns: k.startsWith('curtain') ? 0.5 : 0.9, r: 1 })),
  ];
  await Promise.all(jobs.map(j => j.catch(() => {})));
  if (done) done();
}

/* ---------- models ---------- */
const gltf = new GLTFLoader();
// Loads assets/models/<name>/<file> and returns its scene, or null if it is not there.
export function loadModel(path) {
  return new Promise(res => gltf.load(BASE + path, g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; if (o.material) o.material.envMapIntensity = 0.35; } });
    res(g.scene);
  }, undefined, () => res(null)));
}
// Fit a loaded model into a box: target width (x), depth (z) in the caller's units, sitting on y = 0, centred on x/z.
export function fitModel(scene, { w, d, h, keep = 'uniform' } = {}) {
  const box = new THREE.Box3().setFromObject(scene), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
  const holder = new THREE.Group(); holder.add(scene);
  scene.position.set(-c.x, -box.min.y, -c.z);
  let sx = w ? w / size.x : 1, sy = h ? h / size.y : sx, sz = d ? d / size.z : sx;
  if (keep === 'uniform') { const k = Math.min(...[w && w / size.x, d && d / size.z, h && h / size.y].filter(Boolean)); sx = sy = sz = k; }
  holder.scale.set(sx, sy, sz); holder.userData.size = size.clone().multiply(new THREE.Vector3(sx, sy, sz));
  return holder;
}
