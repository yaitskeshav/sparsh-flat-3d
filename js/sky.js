// Sun position for Dindoli, Surat, plus the sky dome and the outdoor light rig that follow it.
import * as THREE from 'three';
import { clamp, lerp, smooth } from './core.js';

export const PLACE = { lat: 21.146, lon: 72.88, tz: 5.5, name: 'Dindoli, Surat' };
const RAD = Math.PI / 180;

export const dayOfYear = (month, day) => [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334][month] + day;

// NOAA solar position approximation. hour is local clock time (IST). Returns degrees; azimuth clockwise from north.
export function sunAt(doy, hour) {
  const g = 2 * Math.PI / 365 * (doy - 1 + (hour - 12) / 24);
  const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
  const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
  const tst = hour * 60 + eq + 4 * PLACE.lon - 60 * PLACE.tz;
  const ha = (tst / 4 - 180) * RAD, lat = PLACE.lat * RAD;
  const cosZ = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
  const el = 90 - Math.acos(clamp(cosZ, -1, 1)) / RAD;
  const az = (Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) / RAD + 180 + 360) % 360;
  return { el, az };
}
export function sunTimes(doy) {
  let rise = null, set = null, noon = 12, best = -99;
  for (let m = 0; m < 1440; m++) {
    const h = m / 60, e = sunAt(doy, h).el, e2 = sunAt(doy, h + 1 / 60).el;
    if (e < -0.83 && e2 >= -0.83) rise = h; if (e >= -0.83 && e2 < -0.83) set = h;
    if (e > best) { best = e; noon = h; }
  }
  return { rise, set, noon, max: best };
}
// world direction toward the sun: +x east, -z north
export const sunDir = (el, az, out = new THREE.Vector3()) => out.set(Math.sin(az * RAD) * Math.cos(el * RAD), Math.sin(el * RAD), -Math.cos(az * RAD) * Math.cos(el * RAD));
export const compass = az => ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'][Math.round(az / 22.5) % 16];
export const fmtTime = h => { h = ((h % 24) + 24) % 24; let H = Math.floor(h), m = Math.round((h - H) * 60); if (m === 60) { m = 0; H = (H + 1) % 24; } return `${String(H).padStart(2, '0')}:${String(m).padStart(2, '0')}`; };

// sky colours keyed on solar elevation (degrees)
const KEYS = [
  [-18, '#02040a', '#070b18', '#000000'], [-9, '#081029', '#1d2747', '#2a1f33'], [-4, '#16285a', '#a8644f', '#ff7a3d'],
  [0, '#2a4f8f', '#eb9a63', '#ff9a52'], [5, '#3870b4', '#f1c296', '#ffc487'], [14, '#3b7dc8', '#cbdded', '#fff0d2'],
  [40, '#2f73c5', '#bad5ec', '#ffffff'], [90, '#2a6cc0', '#b4d1ea', '#ffffff'],
].map(k => [k[0], new THREE.Color(k[1]), new THREE.Color(k[2]), new THREE.Color(k[3])]);
function skyColors(el, zen, hor, glow) {
  let i = 0; while (i < KEYS.length - 2 && el > KEYS[i + 1][0]) i++;
  const a = KEYS[i], b = KEYS[i + 1], t = clamp((el - a[0]) / (b[0] - a[0]), 0, 1);
  zen.copy(a[1]).lerp(b[1], t); hor.copy(a[2]).lerp(b[2], t); glow.copy(a[3]).lerp(b[3], t);
}

export function makeSky(scene, renderer) {
  const U = { uSun: { value: new THREE.Vector3(0, 1, 0) }, uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uGlow: { value: new THREE.Color() }, uNight: { value: 0 }, uSunVis: { value: 1 }, uCloud: { value: 0.42 }, uDrift: { value: 0 }, uCloudCol: { value: new THREE.Color('#ffffff') }, uCloudShade: { value: new THREE.Color('#8f9aa8') } };
  const mat = new THREE.ShaderMaterial({
    uniforms: U, side: THREE.BackSide, depthWrite: false, fog: false,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; vec4 p = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * p; gl_Position.z = gl_Position.w; }',
    fragmentShader: `
      varying vec3 vDir; uniform vec3 uSun, uZen, uHor, uGlow, uCloudCol, uCloudShade; uniform float uNight, uSunVis, uCloud, uDrift;
      float hash(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1, 0)), f.x), mix(h2(i + vec2(0, 1)), h2(i + vec2(1, 1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0.5, s = 0.0; for (int i = 0; i < 5; i++){ s += a * vnoise(p); p = p * 2.03 + vec2(17.0, 9.0); a *= 0.5; } return s; }
      void main(){
        vec3 d = normalize(vDir);
        vec3 col = mix(uHor, uZen, pow(max(d.y, 0.0), 0.42));
        col = mix(col, uHor * 0.55, smoothstep(0.0, -0.3, d.y));
        float sd = max(dot(d, uSun), 0.0);
        col += uGlow * (pow(sd, 6.0) * 0.28 + pow(sd, 48.0) * 0.5) * uSunVis;
        col += vec3(1.0, 0.93, 0.8) * smoothstep(0.99955, 0.9998, sd) * 30.0 * uSunVis;
        // a layer of broken cloud, lit from the sun side and thinning toward the horizon
        if (d.y > 0.02) {
          vec2 cp = d.xz / (d.y + 0.12) * 1.25 + vec2(uDrift, uDrift * 0.4);
          float n = fbm(cp), cov = smoothstep(1.0 - uCloud, 1.0 - uCloud + 0.28, n + 0.18 * fbm(cp * 3.1));
          float lit = 0.55 + 0.45 * fbm(cp + normalize(uSun.xz + 1e-4) * 0.35) + 0.35 * pow(sd, 4.0);
          vec3 cc = mix(uCloudShade, uCloudCol, clamp(lit, 0.0, 1.0)) + uGlow * pow(sd, 10.0) * 0.5 * uSunVis;
          col = mix(col, cc, cov * smoothstep(0.02, 0.22, d.y) * 0.92);
        }
        vec3 g = floor(d * 260.0); float s = hash(g);
        col += vec3(0.85, 0.9, 1.0) * step(0.9982, s) * uNight * smoothstep(0.02, 0.35, d.y) * (0.5 + 0.5 * fract(s * 91.0));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 20), mat);
  dome.scale.setScalar(2400); dome.frustumCulled = false; dome.renderOrder = -10; dome.userData.noPick = true;
  scene.add(dome);

  // image-based light from the same sky
  // (the sun disc is left out here: the directional light already accounts for it)
  const envMat = mat.clone(); envMat.uniforms = { ...U, uSunVis: { value: 0 } };
  const pm = new THREE.PMREMGenerator(renderer), envScene = new THREE.Scene(), envDome = new THREE.Mesh(dome.geometry, envMat);
  envDome.scale.setScalar(50); envScene.add(envDome);
  let envRT = null;

  const sun = new THREE.DirectionalLight('#ffffff', 5);
  sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); sun.shadow.autoUpdate = false;
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight('#bcd6f0', '#8a7f72', 1);
  scene.add(hemi);
  scene.fog = new THREE.FogExp2('#b4d1ea', 0.00042);

  const amb = new THREE.AmbientLight('#ffe8d0', 0); scene.add(amb);
  const S = { el: 45, az: 180, dir: new THREE.Vector3(), day: 1, night: 0, dusk: 0, sun, hemi, amb, dome, moon: false, hemiK: 1, ambK: 0, nightAmb: 0, rain: 0, cloudBase: 0.42 };
  const zen = U.uZen.value, hor = U.uHor.value, glow = U.uGlow.value, cA = new THREE.Color('#ff8d4a'), cB = new THREE.Color('#ffd9ad'), cC = new THREE.Color('#fff6e8'), moonC = new THREE.Color('#8ea6dc'), nightC = new THREE.Color('#33416e'), grey = new THREE.Color();
  let envKey = '';

  S.relight = () => { hemi.intensity = lerp(0.42, 1.2, S.glowK || 0) * S.hemiK; amb.intensity = (0.03 + (S.glowK || 0)) * S.ambK + S.night * S.nightAmb; };
  S.set = (el, az) => {
    S.el = el; S.az = az; sunDir(el, az, S.dir);
    skyColors(el, zen, hor, glow);
    if (S.rain > 0) { const lum = 0.12 + 0.88 * smooth(-8, 10, el); zen.lerp(grey.set('#5f6a73').multiplyScalar(lum), S.rain * 0.9); hor.lerp(grey.set('#8d959b').multiplyScalar(lum), S.rain * 0.9); glow.multiplyScalar(1 - S.rain); }
    U.uCloud.value = lerp(S.cloudBase, 1.0, S.rain); scene.fog.density = lerp(0.00042, 0.0017, S.rain);
    S.day = smooth(-4, 10, el); S.night = 1 - smooth(-12, -2, el); S.dusk = smooth(-8, 1, el) * (1 - smooth(4, 16, el));
    U.uNight.value = S.night * (1 - S.rain); U.uSunVis.value = smooth(-3, 0.5, el) * (1 - S.rain);
    U.uSun.value.copy(S.dir);
    U.uCloudCol.value.copy(hor).lerp(cC, 0.75 * S.day).multiplyScalar(0.25 + 1.05 * smooth(-8, 12, el)); U.uCloudShade.value.copy(zen).lerp(hor, 0.6).multiplyScalar(0.45 + 0.4 * S.day);
    S.moon = el < -1.5;
    if (!S.moon) {
      sun.color.copy(cA).lerp(cB, smooth(1, 12, el)).lerp(cC, smooth(12, 40, el));
      sun.intensity = 10 * smooth(-1.5, 8, el) * (0.6 + 0.4 * smooth(6, 45, el));
      sun.intensity *= 1 - 0.9 * S.rain;
      S.lightDir = S.dir;
    } else {
      sun.color.copy(moonC); sun.intensity = 0.75 * smooth(-2, -9, el);
      S.lightDir = S.moonDir || (S.moonDir = sunDir(52, 205));
    }
    S.glowK = smooth(-11, 5, el);                 // how much sky light is left: twilight stays bright after sunset
    hemi.color.copy(zen).lerp(hor, 0.55).lerp(nightC, S.night * 0.9); hemi.groundColor.set('#8a7f72').multiplyScalar(0.3 + 0.7 * S.glowK);
    S.relight();
    scene.fog.color.copy(hor).lerp(zen, 0.25);
    scene.environmentIntensity = lerp(0.1, 1.0, S.day);
    // rebuild the environment map only when the sky has changed visibly
    U.uCloudCol.value.multiplyScalar(1 - 0.45 * S.rain); U.uCloudShade.value.multiplyScalar(1 - 0.3 * S.rain);
    const key = Math.round(el * 1.5) + ':' + Math.round(az / 6) + ':' + S.rain.toFixed(1);
    if (key !== envKey) {
      envKey = key;
      const rt = pm.fromScene(envScene, 0, 0.1, 100);
      scene.environment = rt.texture; if (envRT) envRT.dispose(); envRT = rt;
    }
  };
  // frame the sun's shadow camera on a region: centre (world metres), half-size, depth
  S.setCloud = (cover, drift) => { S.cloudBase = cover; U.uCloud.value = cover; if (drift !== undefined) U.uDrift.value = drift; envKey = ''; };
  S.frame = (center, half, depth, bias = -0.0004, normalBias = 0.03) => {
    const c = sun.shadow.camera;
    c.left = -half; c.right = half; c.top = half; c.bottom = -half; c.near = 1; c.far = depth * 2; c.updateProjectionMatrix();
    sun.target.position.copy(center); sun.position.copy(center).addScaledVector(S.lightDir, depth);
    sun.target.updateMatrixWorld(); sun.shadow.bias = bias; sun.shadow.normalBias = normalBias;
    sun.shadow.needsUpdate = true;
  };
  return S;
}

// Typical monthly conditions for Surat. Temperatures and rainfall are rounded climate normals;
// wind is the usual prevailing direction (sea breeze from the Arabian Sea for most of the year).
export const CLOUD = [0.3, 0.3, 0.32, 0.36, 0.45, 0.72, 0.86, 0.82, 0.66, 0.42, 0.32, 0.3];
export const CLIMATE = [
  { m: 'January', hi: 31, lo: 15, rain: 0, wind: 'NE', kmh: 9, from: 45 },
  { m: 'February', hi: 32, lo: 17, rain: 0, wind: 'N to NW', kmh: 10, from: 340 },
  { m: 'March', hi: 35, lo: 21, rain: 0, wind: 'W', kmh: 11, from: 270 },
  { m: 'April', hi: 37, lo: 24, rain: 0, wind: 'WSW', kmh: 13, from: 250 },
  { m: 'May', hi: 36, lo: 27, rain: 4, wind: 'SW', kmh: 16, from: 235 },
  { m: 'June', hi: 34, lo: 27, rain: 245, wind: 'SW', kmh: 20, from: 230 },
  { m: 'July', hi: 31, lo: 26, rain: 465, wind: 'SW', kmh: 20, from: 235 },
  { m: 'August', hi: 31, lo: 26, rain: 285, wind: 'WSW', kmh: 17, from: 245 },
  { m: 'September', hi: 32, lo: 25, rain: 150, wind: 'W', kmh: 12, from: 265 },
  { m: 'October', hi: 35, lo: 23, rain: 40, wind: 'Variable', kmh: 9, from: 300 },
  { m: 'November', hi: 34, lo: 20, rain: 7, wind: 'NE', kmh: 9, from: 50 },
  { m: 'December', hi: 32, lo: 17, rain: 1, wind: 'NE', kmh: 9, from: 45 },
];
