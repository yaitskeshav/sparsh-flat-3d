// Cross-ventilation streamlines. Paths are laid through the real openings of the flat (feet, flat-local).
// A path flows freely only when the windows and doors along it are open; otherwise it thins to a trickle.
import * as THREE from 'three';
import { rng } from './core.js';
import { WINS, DOORS } from './flat.js';

const win = id => () => (WINS[id] ? WINS[id].open : 0);
const door = id => () => (DOORS[id] ? DOORS[id].k : 0);

// each path is written for a south-west / west breeze: in through the south face, out through the east face
const PATHS = [
  { name: 'Living room to Bedroom 2', need: [win('living'), door('bedNE'), win('bedNE')],
    pts: [[15.6, 4, 30], [15.6, 4, 24.6], [16.0, 4.6, 18.5], [17.6, 4.8, 12.2], [22, 4.8, 9.4], [27.4, 4.8, 8.9], [30.6, 4.8, 8.9], [35, 5, 6.6], [40, 4.6, 3.5], [43.6, 4.2, 3.2], [49, 4.2, 3.0]] },
  { name: 'Living room to Master Bedroom', need: [win('living'), door('bedSE'), win('bedSE')],
    pts: [[18.2, 4, 30], [18.2, 4, 24.6], [19.0, 4.6, 18], [22.5, 4.8, 14.6], [27.0, 4.8, 12.6], [30.6, 4.8, 12.3], [34, 5.2, 15.8], [39, 4.8, 18.2], [43.6, 4.2, 18.1], [49, 4.2, 18.3]] },
  { name: 'Bedroom 3 through the passage', need: [win('bedW'), door('bedW'), win('living')],
    pts: [[3.1, 4, 30], [3.1, 4, 24.6], [5.4, 5.2, 18.5], [8.6, 4.8, 14.6], [8.9, 4.8, 12.6], [9.6, 4.8, 10.4], [12.8, 4.8, 9.4], [15.5, 4.8, 12], [15.8, 4.6, 19], [16.2, 4, 24.6], [16.6, 4, 30]], loop: true },
  { name: 'Wash area through the kitchen', need: [door('wash'), door('bedSE'), win('bedSE')],
    pts: [[25.4, 5, 30], [25.2, 5, 23.6], [22.5, 5, 21.9], [22.4, 5, 18.2], [24.2, 5, 14.4], [27.2, 5, 12.9], [30.6, 4.8, 12.5], [35, 5.2, 17.6], [40, 4.6, 18.8], [43.6, 4.2, 18.8], [49, 4.2, 19.2]] },
  { name: 'Balcony to master bedroom', need: [door('balcony'), win('bedSE')],
    pts: [[40.4, 4.5, 30], [40.2, 4.5, 24], [39.4, 4.5, 21.4], [39.0, 4.8, 19.2], [40.6, 4.6, 18.4], [43.6, 4.2, 17.6], [49, 4.2, 17.0]] },
];

export function buildAir(flat) {
  const g = new THREE.Group(); g.name = 'air'; g.visible = false; flat.add(g);
  const r = rng(555), PER = 80, SEG = 6, paths = [];
  const total = PATHS.length * PER;
  const pos = new Float32Array(total * SEG * 2 * 3), alpha = new Float32Array(total * SEG * 2);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color('#27b6f2') } },
    vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * 1.6, vA); }',
  });
  const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.userData.noPick = true; g.add(lines);
  // soft heads
  const hp = new Float32Array(total * 3), ha = new Float32Array(total), hgeo = new THREE.BufferGeometry();
  hgeo.setAttribute('position', new THREE.BufferAttribute(hp, 3)); hgeo.setAttribute('alpha', new THREE.BufferAttribute(ha, 1));
  const hm = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uColor: mat.uniforms.uColor, uSize: { value: 46 } },
    vertexShader: 'attribute float alpha; varying float vA; uniform float uSize; void main(){ vA = alpha; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = uSize / max(1.0, -mv.z); gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.1, d) * vA; gl_FragColor = vec4(mix(uColor * 1.6, vec3(1.6), smoothstep(0.25, 0.0, d)), a); }',
  });
  const heads = new THREE.Points(hgeo, hm); heads.frustumCulled = false; heads.userData.noPick = true; g.add(heads);

  PATHS.forEach((P, pi) => {
    const curve = new THREE.CatmullRomCurve3(P.pts.map(p => new THREE.Vector3(p[0], p[1], p[2])), false, 'catmullrom', 0.4);
    const N = 240, samples = curve.getSpacedPoints(N), len = curve.getLength();
    const parts = [];
    for (let i = 0; i < PER; i++) parts.push({ u: r(), off: new THREE.Vector3((r() - 0.5) * 1.6, (r() - 0.5) * 3.2, (r() - 0.5) * 1.6), sp: 0.75 + r() * 0.5, ph: r() * 6.3 });
    paths.push({ P, samples, N, len, parts, k: 0, base: pi * PER });
  });
  const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
  const at = (pa, u, out) => { const f = Math.min(0.9999, Math.max(0, u)) * pa.N, i = f | 0; return out.copy(pa.samples[i]).lerp(pa.samples[i + 1], f - i); };

  const api = { group: g, strength: [], reversed: false, speed: 1 };
  // speed in km/h sets the pace; reversed flips the flow for the winter north-easterly
  api.tick = (dt, t) => {
    if (!g.visible) return;
    paths.forEach((pa, pi) => {
      let open = 1; for (const f of pa.P.need) open = Math.min(open, f());
      pa.k += (open - pa.k) * Math.min(1, dt * 2);
      api.strength[pi] = pa.k;
      const flow = 0.12 + 0.88 * pa.k, v = (4.5 * api.speed * (0.35 + 0.65 * pa.k)) / pa.len * (api.reversed ? -1 : 1);
      pa.parts.forEach((p, i) => {
        p.u += v * p.sp * dt; if (p.u > 1) p.u -= 1; if (p.u < 0) p.u += 1;
        const idx = pa.base + i, vis = i / PER < flow ? 1 : 0, fade = Math.sin(Math.PI * p.u) * vis;
        const wob = Math.sin(t * 1.3 + p.ph) * 0.25;
        for (let s = 0; s < SEG; s++) {
          const u0 = p.u - (api.reversed ? -1 : 1) * s * 0.014, u1 = p.u - (api.reversed ? -1 : 1) * (s + 1) * 0.014, o = (idx * SEG + s) * 6, ao = (idx * SEG + s) * 2;
          at(pa, u0, tmp).addScaledVector(p.off, 0.5 + wob * 0.3); at(pa, u1, tmp2).addScaledVector(p.off, 0.5 + wob * 0.3);
          pos[o] = tmp.x; pos[o + 1] = tmp.y; pos[o + 2] = tmp.z; pos[o + 3] = tmp2.x; pos[o + 4] = tmp2.y; pos[o + 5] = tmp2.z;
          alpha[ao] = fade * (1 - s / SEG); alpha[ao + 1] = fade * (1 - (s + 1) / SEG);
        }
        at(pa, p.u, tmp).addScaledVector(p.off, 0.5 + wob * 0.3);
        hp[idx * 3] = tmp.x; hp[idx * 3 + 1] = tmp.y; hp[idx * 3 + 2] = tmp.z; ha[idx] = fade * 0.9;
      });
    });
    geo.attributes.position.needsUpdate = true; geo.attributes.alpha.needsUpdate = true;
    hgeo.attributes.position.needsUpdate = true; hgeo.attributes.alpha.needsUpdate = true;
  };
  api.paths = PATHS;
  return api;
}

// Each split AC that is switched on blows a visible stream of cool air: out of the louvre, forward and down into the room.
export function buildAcBreeze(acs, DEV) {
  const PER = 36, SEG = 4, mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, uniforms: { uColor: { value: new THREE.Color('#bfe9ff') } },
    vertexShader: 'attribute float alpha; varying float vA; void main(){ vA = alpha; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ gl_FragColor = vec4(uColor * 1.5, vA); }',
  });
  const r = rng(808), units = [];
  for (const { id, g } of acs) {
    const pos = new Float32Array(PER * SEG * 6), alpha = new Float32Array(PER * SEG * 2), geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
    const lines = new THREE.LineSegments(geo, mat); lines.frustumCulled = false; lines.visible = false; lines.userData.noPick = true; lines.userData.keep = true; g.add(lines);
    const parts = []; for (let i = 0; i < PER; i++) parts.push({ u: r(), x0: (r() - 0.5) * 2.3, sx: (r() - 0.5) * 1.6, sp: 0.7 + r() * 0.6, drop: 3.0 + r() * 1.2 });
    units.push({ d: DEV[id], geo, pos, alpha, lines, parts });
  }
  const at = (p, u, o, out) => { out[o] = p.x0 + p.sx * u; out[o + 1] = 0.05 - 0.45 * u - p.drop * u * u; out[o + 2] = 0.72 + 5.6 * u; };
  return dt => {
    let any = false;
    for (const U of units) {
      const k = U.d ? U.d.k : 0; U.lines.visible = k > 0.01; if (k <= 0.01) continue; any = true;
      U.parts.forEach((p, i) => {
        p.u += dt * 0.42 * p.sp; if (p.u > 1) p.u -= 1;
        const fade = Math.sin(Math.PI * p.u) * k;
        for (let sg = 0; sg < SEG; sg++) {
          const o = (i * SEG + sg) * 6, ao = (i * SEG + sg) * 2;
          at(p, Math.max(0, p.u - sg * 0.022), o, U.pos); at(p, Math.max(0, p.u - (sg + 1) * 0.022), o + 3, U.pos);
          U.alpha[ao] = fade * (1 - sg / SEG) * 0.8; U.alpha[ao + 1] = fade * (1 - (sg + 1) / SEG) * 0.8;
        }
      });
      U.geo.attributes.position.needsUpdate = true; U.geo.attributes.alpha.needsUpdate = true;
    }
    return any;
  };
}
