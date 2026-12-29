// Swaps some hand-built pieces for scanned-quality CC0 models once they have downloaded.
// The flat group is in feet, the models in metres, so each is scaled by 1 / 0.3048.
import * as THREE from 'three';
import { FT, IA } from './core.js';
import { loadModel } from './assets.js';

const named = n => IA.list.filter(o => o.userData.ia && o.userData.ia.name === n);
function swap(group, model, { scale = 1, y = 0, ry = 0, name } = {}) {
  for (const c of [...group.children]) { group.remove(c); c.traverse(o => { if (o.geometry) o.geometry.dispose(); }); }
  const h = new THREE.Group(); h.add(model); h.scale.setScalar(scale / FT); h.position.y = y; h.rotation.y = ry; group.add(h);
  if (name) group.userData.ia.name = name;
}

export async function dress(flat) {
  const [chair, table, side, plantA, plantB, arm, vase] = await Promise.all([
    'dining_chair/dining_chair_02_1k.gltf', 'coffee_table/modern_coffee_table_01_1k.gltf', 'side_table/side_table_01_1k.gltf',
    'plant_a/potted_plant_02_1k.gltf', 'plant_b/potted_plant_04_1k.gltf', 'armchair/modern_arm_chair_01_1k.gltf', 'vase/ceramic_vase_01_1k.gltf',
  ].map(p => loadModel('models/' + p)));

  if (plantA) {                                     // the leaf cards need their cut-out map
    const alpha = await new Promise(res => new THREE.TextureLoader().load('./assets/models/plant_a/textures/potted_plant_02_leaves_alpha_1k.jpg', t => res(t), undefined, () => res(null)));
    plantA.traverse(o => {
      if (o.isMesh && /leaves/i.test(o.name + (o.material ? o.material.name : ''))) {
        if (alpha) { alpha.flipY = false; alpha.colorSpace = THREE.NoColorSpace; o.material.alphaMap = alpha; }
        o.material.alphaTest = 0.5; o.material.transparent = false; o.material.side = THREE.DoubleSide; o.material.needsUpdate = true;
      }
    });
  }
  if (chair) for (const g of named('Dining chair')) swap(g, chair.clone(true));
  if (table) for (const g of named('Oval coffee table')) {
    swap(g, table.clone(true), { name: 'Coffee table' });                       // 2 ft x 4 ft, long side across the sofa front
    if (vase) { const v = new THREE.Group(); v.add(vase.clone(true)); v.scale.setScalar(0.75 / FT); v.position.set(0.2, 1.28, 1.2); g.add(v); }
    for (const p of named('Table plant')) if (Math.abs(p.position.x - 16.3) < 0.1 && Math.abs(p.position.z - 19.2) < 0.1) { p.position.y = 1.28; p.position.x = 17.3; }
  }
  if (side) for (const g of named('Bedside table')) swap(g, side.clone(true), { scale: 0.89 });
  // floor plants at the model's real size (about 3 ft tall), turned so the foliage leans into the room
  if (plantA) for (const [n, sc] of [['Fiddle-leaf fig', 1.0], ['Areca palm', 0.92], ['Snake plant', 0.8]]) for (const g of named(n)) {
    g.scale.setScalar(1); swap(g, plantA.clone(true), { scale: sc, ry: g.position.x < 35 ? Math.PI : 0, name: 'Potted plant' });
  }
  if (plantB) for (const g of named('Table plant')) swap(g, plantB.clone(true), { scale: 1.05 });
  if (arm) for (const g of named('Accent chair')) swap(g, arm.clone(true), { name: 'Armchair' });
  IA.dirty = true;
}
