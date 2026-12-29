// Rain: streaks that fall around the camera but never inside the buildings.
import * as THREE from 'three';
import { rng } from './core.js';

export function buildRain(scene, dry) {            // dry: array of [x0, z0, x1, z1] world-metre rectangles kept free of rain
  const N = 3200, pos = new Float32Array(N * 6), alpha = new Float32Array(N * 2), geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uColor: { value: new THREE.Color('#c9d6e2') }, uK: { value: 0 } },
    vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; uniform float uK; varying float vA; void main(){ gl_FragColor = vec4(uColor, vA * uK); }',
  });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.visible = false; lines.userData.noPick = true; scene.add(lines);
  const r = rng(31), drops = []; for (let i = 0; i < N; i++) drops.push([r(), r(), r(), 0.7 + r() * 0.6]);
  const mod = (a, n) => ((a % n) + n) % n;
  const api = { k: 0, lines };
  // R: half-width of the rain box (metres), Hh: half-height, len: streak length
  api.tick = (dt, t, cam, R = 26, Hh = 16, len = 0.7) => {
    lines.visible = api.k > 0.01; if (!lines.visible) return false;
    mat.uniforms.uK.value = api.k;
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z, fall = 11 * (len / 0.7 > 2 ? 2.4 : 1);
    for (let i = 0; i < N; i++) {
      const d = drops[i], x = cx + mod(d[0] * 2 * R - cx, 2 * R) - R, z = cz + mod(d[2] * 2 * R - cz, 2 * R) - R;
      const y = cy + Hh - mod(d[1] * 2 * Hh + t * fall * d[3], 2 * Hh), o = i * 6;
      let a = 0.34;
      for (const q of dry) if (x > q[0] && x < q[2] && z > q[1] && z < q[3] && y < q[4]) { a = 0; break; }
      pos[o] = x; pos[o + 1] = y; pos[o + 2] = z; pos[o + 3] = x + len * 0.12; pos[o + 4] = y - len; pos[o + 5] = z + len * 0.05;
      alpha[i * 2] = a; alpha[i * 2 + 1] = a * 0.2;
    }
    geo.attributes.position.needsUpdate = true; geo.attributes.alpha.needsUpdate = true;
    return true;
  };
  return api;
}
