// App: renderer, views, walking, picking, time of day, lighting scenes and the HUD.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutlinePass } from 'three/addons/postprocessing/OutlinePass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RectAreaLightUniformsLib } from 'three/addons/lights/RectAreaLightUniformsLib.js';
import { FT, clamp, lerp, smooth, tween, cancelTween, tickTweens, IA, BUS } from './core.js';
import { SFX } from './sound.js';
import { makeMaterials } from './tex.js';
import { buildFlat, ROOMS, roomAt, DEV, setDev, devListeners, ANIM, WINS, DOORS, WIN_H, LIFT_GATE } from './flat.js';
import { liftSystem } from './lift.js';
import { CREDITS } from './vehicles.js';
import { furnish, CURTAINS, CLOCK, ACS } from './furnish.js';
import { buildSite, FLAT_ORIGIN, TOWER, ROOF_Y } from './site.js';
import { makeSky, sunAt, sunTimes, dayOfYear, compass, fmtTime, CLIMATE, CLOUD } from './sky.js';
import { buildAir, buildAcBreeze } from './air.js';
import { buildRain } from './weather.js';
import { applyTextures } from './assets.js';
import { dress } from './dress.js';
import { TRUE_NORTH_OFFSET as NORTH, P as surveyPt, SURVEY } from './survey.js';

// three.js works out the full surface response for every lamp at every pixel, including lamps whose light is exactly
// zero there (out of range, outside a spot's cone, or switched off). With 36 lamps on, that made an evening frame take
// 150 ms. Skipping the lamps that contribute nothing leaves the picture identical and does the work only where light falls.
{
  const direct = 'RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const area = 'RE_Direct_RectArea( rectAreaLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );';
  const src = THREE.ShaderChunk.lights_fragment_begin;
  if (src.includes(direct) && THREE.ShaderChunk.lights_pars_begin.includes('light.visible')) {
    THREE.ShaderChunk.lights_fragment_begin = src.split(direct).join(`if ( directLight.visible ) { ${direct} }`).split(area).join(`if ( rectAreaLight.color != vec3( 0.0 ) ) { ${area} }`);
  }
}

const $ = s => document.querySelector(s);
const pause = () => new Promise(r => setTimeout(r, 20));
const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
const MODES = { society: 'society', tower: 'tower', doll: 'dollhouse', plan: 'floor-plan', walk: 'walk' };

async function start() {
  const canvas = $('#stage');
  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }); }
  catch (e) { $('#loadMsg').textContent = 'This browser could not start WebGL, which the 3D model needs. Try a current version of Chrome, Edge, Safari or Firefox.'; return; }
  // power presets: how sharp, how much post-processing, and how long things keep moving after you stop
  const POWER = {
    battery: { dpr: 1, px: 1.6e6, fx: false, idle: 2500, shadow: 2048, note: 'Lowest GPU use: standard resolution, no soft-shadow pass, and the scene sleeps 2 seconds after you stop.' },
    balanced: { dpr: 1.5, px: 3.0e6, fx: true, idle: 8000, shadow: 4096, note: 'Full effects while you interact. The scene sleeps 8 seconds after you stop, so an open tab costs almost nothing.' },
    best: { dpr: 2, px: 6.0e6, fx: true, idle: Infinity, shadow: 4096, note: 'Sharpest picture, and traffic, fans and screens never pause. Uses the most power.' },
  };
  // never shade more pixels than the preset allows, however large or dense the display is
  const fitDpr = P => Math.max(0.6, Math.min(devicePixelRatio || 1, P.dpr, Math.sqrt(P.px / Math.max(1, innerWidth * innerHeight))));
  renderer.setPixelRatio(fitDpr(POWER.balanced));
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  RectAreaLightUniformsLib.init();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, 1, 1, 7000);
  camera.layers.enable(1);                             // layer 1 = heavy outdoor detail (vehicles, foliage): seen by this camera, not by picking rays or the reflection probe

  /* ---------- build the world ---------- */
  const M = makeMaterials();
  await pause();
  const site = buildSite(M); scene.add(site);
  $('#loadMsg').textContent = 'Raising the walls of the flat…'; await pause();
  const flat = buildFlat(M);
  flat.position.set(FLAT_ORIGIN.x * FT, FLAT_ORIGIN.y * FT, FLAT_ORIGIN.z * FT); scene.add(flat);
  $('#loadMsg').textContent = 'Moving the furniture in…'; await pause();
  const built = flat.children.length;
  const scenes = furnish(flat, M);
  // Furniture and fittings go into one group, so the far overview can skip all of them at once: from across the society
  // the flat is a few dozen pixels wide, yet every cushion and tap was drawn, twice a frame. Lamps stay outside the
  // group: hiding a lamp would change the lamp count every shader is built for.
  const detail = new THREE.Group(); detail.name = 'furnishings';
  for (const o of flat.children.slice(built)) {
    let lamp = false; o.traverse(c => { if (c.isLight) lamp = true; });
    if (!lamp && (o.isMesh || o.isGroup)) detail.add(o);
  }
  flat.add(detail);
  const air = buildAir(flat); ANIM.push(buildAcBreeze(ACS, DEV));
  const GR = site.userData.ground, roofM = (ROOF_Y + 6) * FT;
  const rain = buildRain(scene, [[18.5, 18.3, 107.3, 78.0], [54.6, 104.5, 106.9, 201.6], [18.5, 228.2, 107.3, 287.9]].map(q => [q[0] * FT, q[1] * FT, q[2] * FT, q[3] * FT, roofM]));
  const sky = makeSky(scene, renderer);
  scene.updateMatrixWorld(true);
  const F = (x, y, z) => new THREE.Vector3(FLAT_ORIGIN.x + x, FLAT_ORIGIN.y + y, FLAT_ORIGIN.z + z).multiplyScalar(FT);   // flat feet to world metres
  const S = (x, y, z) => new THREE.Vector3(x, y, z).multiplyScalar(FT);                                                    // site feet to world metres

  // daylight entering through the glazing: soft area lights that follow the sky
  const fills = [
    { cur: 'living', p: [15.8, 3.9, 24.7], to: [15.8, 3.2, 14], w: 9.6, n: [0, 0, 1] },
    { cur: 'bedW', p: [3.1, 3.9, 24.7], to: [3.1, 3.2, 18], w: 5.2, n: [0, 0, 1] },
    { cur: 'bedNE', p: [41.8, 3.9, 3.15], to: [36, 3.2, 3.15], w: 5.3, n: [1, 0, 0] },
    { cur: 'bedSE', p: [41.8, 3.9, 18.05], to: [36, 3.2, 18.05], w: 5.3, n: [1, 0, 0] },
  ];
  for (const f of fills) {
    f.light = new THREE.RectAreaLight('#dfeaf5', 0, f.w * FT, 7.2 * FT);
    f.light.position.set(...f.p); flat.add(f.light); flat.updateMatrixWorld(true); f.light.lookAt(F(...f.to));
  }

  /* ---------- state ---------- */
  const st = { mode: 'society', hour: 16.5, month: 11, day: 29, today: true, auto: true, phase: null, play: false, labels: true, path: true, fx: true, air: false, power: 'balanced', sound: true, bare: false, flyWorks: false, rain: false, rainK: 0, hl: true, amb: true, tips: true };
  const flatCenter = F(22, 0, 13.6), siteCenter = S(68, 70, 150);
  const VIEWS = {
    society: { target: siteCenter, off: [128, 78, 124], fov: 42, near: 2, min: 30, max: 620 },
    tower: { target: F(26, -4, 12), off: [50, 9, 9], fov: 40, near: 1, min: 14, max: 320 },
    doll: { target: F(22, 1, 13.4), off: [1.5, 18.5, 12.5], fov: 42, near: 0.3, min: 3.5, max: 70 },
    plan: { target: F(20.5, 0, 12.2), off: [0, 44, 0.03], fov: 21, near: 0.5, min: 8, max: 90 },
  };
  const orbit = new OrbitControls(camera, canvas);
  orbit.enableDamping = true; orbit.dampingFactor = 0.09; orbit.maxPolarAngle = Math.PI * 0.497; orbit.screenSpacePanning = true; orbit.zoomSpeed = 0.9;
  const walk = { pos: F(15.8, 5.3, 8.6), yaw: Math.PI, pitch: -0.06, vel: new THREE.Vector3(), keys: new Set(), glide: null, zone: 'flat', gy: 0.3, shake: 0, lurch: 0 };
  const EYE = FLAT_ORIGIN.y * FT + 1.62, eyeY = () => walk.zone === 'ground' ? (walk.gy + 5.3) * FT : EYE;
  let lift = null;
  const FILM = { on: false };          // true while the film director is stepping the app
  const onGround = () => st.mode === 'walk' && walk.zone === 'ground';

  /* ---------- post-processing ---------- */
  let composer, gtao, outline, bloom;
  const aoHide = [];
  scene.traverse(o => { if (o.isMesh && ((o.material && o.material.transparent) || o.userData.noPick || o.userData.noAO || o.material?.colorWrite === false)) aoHide.push(o); });
  try {
    const size = new THREE.Vector2(innerWidth, innerHeight);
    composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 }));
    composer.addPass(new RenderPass(scene, camera));
    gtao = new GTAOPass(scene, camera, size.x, size.y);
    gtao.updateGtaoMaterial({ radius: 0.34, distanceExponent: 1.3, thickness: 0.5, scale: 1.25, samples: 16 }); gtao.blendIntensity = 1;
    gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
    // Contact shading is soft by nature, so it is worked out at half resolution and stretched over the picture.
    // At full size this one pass cost as much as drawing the whole scene (13 of 28 ms a frame at 3265 x 1837).
    const aoSize = gtao.setSize.bind(gtao);
    gtao.setSize = (w, h) => aoSize(Math.max(2, Math.ceil(w / 2)), Math.max(2, Math.ceil(h / 2)));
    if (typeof gtao.overrideVisibility === 'function') {
      const base = gtao.overrideVisibility.bind(gtao);
      gtao.overrideVisibility = function () { base(); for (const o of aoHide) o.visible = false; };
    }
    composer.addPass(gtao);
    outline = new OutlinePass(size, scene, camera);
    outline.edgeStrength = 3.2; outline.edgeGlow = 0.5; outline.edgeThickness = 1.6; outline.visibleEdgeColor.set('#ffd27a'); outline.hiddenEdgeColor.set('#b38a3e');
    composer.addPass(outline);
    bloom = new UnrealBloomPass(size, 0.2, 0.6, 1.25);
    composer.addPass(bloom);
    composer.addPass(new OutputPass());
  } catch (e) { console.warn('Post-processing unavailable', e); composer = null; st.fx = false; }

  /* ---------- sun path ---------- */
  const pathG = new THREE.Group(); pathG.userData.noPick = true; scene.add(pathG);
  const pathLine = new THREE.Line(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: '#ffcc66', transparent: true, opacity: 0.5 }));
  const sunBall = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(6, 4.4, 2) }));
  const hourDots = new THREE.Points(new THREE.BufferGeometry(), new THREE.PointsMaterial({ color: '#ffe2a6', size: 5, sizeAttenuation: false }));
  pathG.add(pathLine, sunBall, hourDots);
  const doy = () => dayOfYear(st.month, st.day);
  function rebuildPath() {
    const flatMode = st.mode === 'doll' || st.mode === 'plan', c = flatMode ? flatCenter : S(68, 0, 150), R = flatMode ? 26 : 175;
    const pts = [], dots = [], d = doy(), v = new THREE.Vector3();
    for (let h = 4; h <= 20.01; h += 1 / 6) {
      const s = sunAt(d, h); if (s.el < -0.5) continue; s.az += NORTH;
      v.set(Math.sin(s.az * Math.PI / 180) * Math.cos(s.el * Math.PI / 180), Math.sin(s.el * Math.PI / 180), -Math.cos(s.az * Math.PI / 180) * Math.cos(s.el * Math.PI / 180)).multiplyScalar(R).add(c);
      pts.push(v.clone()); if (Math.abs(h - Math.round(h)) < 0.01) dots.push(v.clone());
    }
    pathLine.geometry.setFromPoints(pts); hourDots.geometry.setFromPoints(dots);
    sunBall.scale.setScalar(flatMode ? 0.55 : 3.6); pathG.userData.c = c; pathG.userData.R = R;
  }

  /* ---------- labels ---------- */
  const labelBox = $('#labels'), labels = [];
  function label(cls, html, pos, modes, click) {
    const el = document.createElement(click ? 'button' : 'div'); el.className = 'lb ' + cls; el.innerHTML = html; labelBox.appendChild(el);
    if (click) el.addEventListener('click', click);
    labels.push({ el, pos, modes, cls }); return el;
  }
  for (const r of ROOMS) if (r.id !== 'foyer') label('room', `<b>${r.name}</b><span>${r.dim}</span>`, F((r.r[0] + r.r[2]) / 2, 1.2, (r.r[1] + r.r[3]) / 2), ['doll', 'plan']);
  for (const k of ['A', 'B', 'C']) label('site', 'Tower ' + k, S(TOWER[k].x - (k === 'B' ? 0 : 20), ROOF_Y + 24, TOWER[k].z), ['society']);
  label('site', 'Temple', S(10, 50, 107), ['society']); label('site', 'Play area', S(30, 16, 125), ['society']); label('site', 'Lawn', S(8, 4, 147), ['society']);
  label('site', 'Club house', S(15, 40, 186), ['society']); label('site', 'Exit gate', S(112, 34, 91), ['society']); label('site', 'Entry gate', S(112, 34, 215), ['society']);
  label('site', 'Royal Star Rd · 45 m', S(265, 6, -120), ['society']); label('site', 'Flower Garden Rd · 24 m', S(-90, 6, 340), ['society']);
  const flyLabel = label('site', 'Flyover', S(SURVEY.flyover.x, 62, 150), ['society']); label('site', 'Railway', S(135, 20, SURVEY.railZ(135.3)), ['society']);
  for (const b of site.userData.named) label('site', b.name, S(b.x, b.floors * 10 + 22, b.z), ['society']);
  label('site', 'Row houses', S(surveyPt(-70, 125)[0], 40, surveyPt(-70, 125)[1]), ['society']); label('site', 'Row houses', S(surveyPt(105, 105)[0], 36, surveyPt(105, 105)[1]), ['society']);
  label('site', 'Farmland', S(surveyPt(170, -45)[0], 10, surveyPt(170, -45)[1]), ['society']);
  label('home', 'C-1103 · Step inside', F(22, 16, 13.6), ['society', 'tower'], () => setMode('doll'));
  const v3 = new THREE.Vector3();
  function updateLabels() {
    const w = innerWidth, h = innerHeight;
    for (const L of labels) {
      const on = L.modes.includes(st.mode) && (st.labels || L.cls === 'home');
      if (!on) { if (L.shown !== false) { L.el.style.display = 'none'; L.shown = false; } continue; }
      v3.copy(L.pos).project(camera);
      if (v3.z > 1 || v3.x < -1.15 || v3.x > 1.15 || v3.y < -1.15 || v3.y > 1.15) { if (L.shown !== false) { L.el.style.display = 'none'; L.shown = false; } continue; }
      if (L.shown !== true) { L.el.style.display = ''; L.shown = true; }
      L.el.style.transform = `translate(-50%,-50%) translate(${((v3.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-v3.y * 0.5 + 0.5) * h).toFixed(1)}px)`;
    }
  }

  /* ---------- views ---------- */
  let camTween = null;
  const hints = {
    society: '<b>Drag</b> to orbit, <b>scroll</b> to zoom, <b>right-drag</b> to pan. Click the glowing flat to go inside.',
    tower: 'Your flat is the lit corner on the 11th floor. <b>Click it</b> to lift the roof off.',
    doll: '<b>Click a room</b> for its size. <b>Click</b> doors, switches, lamps, fans, TV, fridge, curtains and windows to use them.',
    plan: 'Plan view, north up. Dimensions are the ones printed in the prospectus.',
    walk: '<b>Drag</b> to look around. <b>W A S D</b> or arrow keys to walk, <b>Shift</b> to hurry. <b>Double-click</b> the floor to go there. <b>Click</b> anything for its size. To use the lift, click its doors, walk in and press <b>G</b> or <b>11</b> on the panel.',
  };
  function setMode(mode, opts = {}) {
    const prev = st.mode; st.mode = mode;
    walk.zone = mode === 'walk' && opts.spot ? 'ground' : 'flat';
    document.querySelectorAll('.modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === 'grounds' ? onGround() : b.dataset.mode === mode && !onGround()));
    document.body.classList.toggle('walk', mode === 'walk');
    const open = mode === 'doll' || mode === 'plan';
    flat.userData.ceil.visible = !open; site.userData.towerC.upper.visible = !open;
    site.userData.marker.visible = mode === 'society' || mode === 'tower';
    $('#rooms').hidden = !(open || mode === 'walk');
    $('#hint').innerHTML = hints[mode]; tip.style.display = 'none'; setHover(null);
    camera.far = mode === 'walk' ? 3200 : 7000; SFX.setSpatial(mode === 'walk'); touch(); soundscape();
    $('#card').hidden = true;
    site.userData.setDetail(onGround());
    zoneLight();
    pathG.visible = st.path && mode !== 'walk'; rebuildPath(); applyTime();
    if (gtao) gtao.updateGtaoMaterial({ radius: mode === 'society' ? 2.2 : mode === 'tower' ? 1.2 : 0.34 });
    try { history.replaceState(null, '', '#' + MODES[mode]); } catch (e) { /* sandboxed frames may refuse */ }
    cancelTween(camTween); walk.busy = false;
    const dur = still || opts.instant ? 0.01 : 1.5;
    if (mode === 'walk') {
      orbit.enabled = false;
      const r = opts.room || ROOMS[0], sp = opts.spot;
      if (sp) walk.gy = GR.heightAt(sp.x, sp.z);
      const to = sp ? S(sp.x, 0, sp.z) : F(r.view[0], 0, r.view[1]); to.y = eyeY();
      const p0 = camera.position.clone(), q0 = camera.quaternion.clone(), yaw = (sp ? sp.yaw : r.view[2]) * Math.PI / 180;
      const q1 = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.06, -yaw, 0, 'YXZ')), f0 = camera.fov;
      walk.pos.copy(to); walk.yaw = yaw; walk.pitch = -0.06; walk.glide = null; walk.busy = true;
      camera.near = 0.12; camTween = tween({ dur, update: t => { camera.position.lerpVectors(p0, to, t); camera.quaternion.slerpQuaternions(q0, q1, t); camera.fov = lerp(f0, 66, t); camera.updateProjectionMatrix(); }, done: () => { walk.busy = false; } });
    } else {
      const V = VIEWS[mode], tgt = V.target.clone(), pos = tgt.clone().add(new THREE.Vector3(...V.off));
      const p0 = camera.position.clone(), t0 = prev === 'walk' ? camera.position.clone().add(camera.getWorldDirection(new THREE.Vector3()).multiplyScalar(4)) : orbit.target.clone(), f0 = camera.fov;
      orbit.enabled = false; orbit.minDistance = 0.1; orbit.maxDistance = 9999; camera.near = V.near;
      camTween = tween({ dur, update: t => { camera.position.lerpVectors(p0, pos, t); orbit.target.lerpVectors(t0, tgt, t); camera.fov = lerp(f0, V.fov, t); camera.updateProjectionMatrix(); camera.lookAt(orbit.target); },
        done: () => { orbit.enabled = true; orbit.minDistance = V.min; orbit.maxDistance = V.max; orbit.update(); } });
    }
  }
  // indoor views lean on the room probe; outdoors (overview or on foot at ground level) the sky does the work
  function zoneLight() {
    const open = st.mode === 'doll' || st.mode === 'plan';
    const k = st.mode === 'walk' ? (walk.zone === 'flat' ? 1 : lift ? lift.enclosed() : 0) : 0;      // 1 = indoors; the ground-floor lift cabin counts once you are inside it
    sky.hemiK = lerp(open ? 0.1 : 1, 0.05, k); sky.ambK = lerp(open ? 0.16 : 0, 0.1, k); sky.nightAmb = lerp(open ? 0.012 : onGround() ? 0.2 : 0.07, 0.012, k);      // on foot at night, spill from lamps and windows keeps the grounds readable
  }
  let encWas = 0;
  const relight = () => { zoneLight(); sky.relight(); kick(2); };
  const shadowAt = new THREE.Vector3();
  function frameShadows() {
    if (onGround()) { shadowAt.copy(walk.pos); sky.frame(new THREE.Vector3(walk.pos.x, 8, walk.pos.z), 62, 300, -0.0006, 0.08); }
    else if (st.mode === 'society' || st.mode === 'tower') sky.frame(S(68, 40, 150), 105, 330, -0.0008, 0.12);
    else sky.frame(F(20, 3, 10), 12.5, 150, -0.0004, 0.035);
  }

  /* ---------- time, sun and lighting scenes ---------- */
  const slider = $('#time'), sunWins = [
    { room: 'Living Room', c: [15.8, 4, 25.6], n: [0, 0, 1], depth: 20.5 }, { room: 'Bedroom 3', c: [3.1, 4, 25.6], n: [0, 0, 1], depth: 12 },
    { room: 'Bedroom 2', c: [42.8, 4, 3.1], n: [1, 0, 0], depth: 12 }, { room: 'Master Bedroom', c: [42.8, 4, 18], n: [1, 0, 0], depth: 12 },
  ];
  const FILL = 3.0, ray = new THREE.Raycaster(), white = new THREE.Color('#fff7ee');
  let analyseTimer = 0, probeDirty = true;
  function setFills() {
    for (const f of fills) {
      const c = CURTAINS[f.cur], open = c ? 0.15 + 0.85 * c.k : 1, k = f.sunK || 0;
      f.light.intensity = sky.day * FILL * open * (1 + 1.5 * k) * (sky.sun.intensity > 0.5 && !sky.moon ? 1 : 0.8);
      f.light.color.copy(sky.hemi.color).lerp(white, 0.9).lerp(sky.sun.color, 0.45 * k);
    }
  }
  function analyse() {
    const out = $('#sunRooms');
    if (st.rain) { out.innerHTML = 'Overcast and raining. No direct sun; rooms are lit by a grey sky.'; for (const f of fills) f.sunK = 0; setFills(); probeDirty = true; return; }
    if (sky.el < 0.8) { out.innerHTML = sky.el > -6 ? 'Twilight. The sun is just below the horizon.' : 'The sun is down. Artificial lighting only.'; for (const f of fills) f.sunK = 0; setFills(); probeDirty = true; return; }
    const lit = [], shaded = [];
    sunWins.forEach((w, i) => { fills[i].sunK = 0; });
    for (const w of sunWins) {
      const facing = w.n[0] * sky.dir.x + w.n[2] * sky.dir.z;
      if (facing < 0.06) continue;
      ray.set(F(...w.c), sky.dir); ray.far = 900;
      const hit = ray.intersectObject(site, true).find(h => !h.object.userData.noPick && h.object.visible);
      if (hit) { shaded.push(w.room); continue; }
      const reach = Math.min(w.depth, WIN_H * facing / Math.max(0.05, sky.dir.y));
      lit.push(`<b>${w.room}</b> (about ${Math.round(reach)} ft deep)`); fills[sunWins.indexOf(w)].sunK = Math.min(1, reach / 9) * facing;
    }
    let s = lit.length ? 'Direct sun now in ' + lit.join(' and ') + '.' : 'No direct sun inside right now. Rooms are lit by the sky.';
    if (shaded.length) s += ` ${shaded.join(' and ')} would get sun but ${shaded.length > 1 ? 'are' : 'is'} shaded by ${sky.az > 115 && sky.az < 245 ? 'Tower B across the approach road' : 'a neighbouring building'}.`;
    out.innerHTML = s; setFills(); probeDirty = true; kick(2);
  }
  function applyScene(list) { for (const id in DEV) if (DEV[id].kind === 'light') setDev(id, list.includes(id)); }
  function autoLights() {
    if (!st.auto) return;
    const p = sky.el > 3.5 ? 'day' : (st.hour >= 22.75 || st.hour < 5.5 ? 'night' : 'evening');
    if (p === st.phase) return; st.phase = p;
    applyScene(p === 'day' ? [] : p === 'evening' ? scenes.evening : scenes.night);
    setDev('tv', p === 'evening');
  }
  function applyTime() {
    const s = sunAt(doy(), st.hour);
    sky.set(s.el, s.az + NORTH); frameShadows(); kick(2);          // the plan's north is 9 degrees west of true north
    const dusk = 1 - smooth(-5, 5, s.el);
    site.userData.setNight(dusk);
    renderer.toneMappingExposure = lerp(0.95, 1.08, sky.night);
    if (bloom) { bloom.strength = lerp(0.05, 0.2, 1 - smooth(-4, 8, s.el)); bloom.enabled = bloom.strength > 0.07; }
    setFills();
    const sp = pathG.userData; if (sp.c) { sunBall.position.copy(sp.c).addScaledVector(sky.dir, sp.R); sunBall.visible = s.el > -0.5; pathLine.material.opacity = 0.12 + 0.4 * sky.day; }
    CLOCK.set(st.hour);
    $('#clock').textContent = fmtTime(st.hour);
    $('#alt').textContent = s.el > 0 ? `${s.el.toFixed(0)}° above horizon` : `${Math.abs(s.el).toFixed(0)}° below horizon`;
    $('#azi').textContent = `${s.az.toFixed(0)}° · ${compass(s.az)}`;
    $('#sunLine').innerHTML = s.el > 14 ? 'Daylight' : s.el > 3 ? 'Golden hour' : s.el > -6 ? 'Twilight' : 'Night';
    autoLights();
    clearTimeout(analyseTimer); analyseTimer = setTimeout(analyse, 140);
    document.querySelectorAll('#presets [data-t]').forEach(b => b.setAttribute('aria-pressed', Math.abs(+b.dataset.t - st.hour) < 0.05));
  }
  function applyDate() {
    const d = doy(), t = sunTimes(d), cl = CLIMATE[st.month];
    $('#riseSet').textContent = `${fmtTime(t.rise)} · ${fmtTime(t.set)}`;
    $('#dateLabel').textContent = st.today ? 'Today, 29 Dec' : `21 ${cl.m.slice(0, 3)}`;
    const a = (t.rise / 24 * 100).toFixed(1), b = (t.set / 24 * 100).toFixed(1);
    slider.style.setProperty('--track', `linear-gradient(90deg,#101a33 0%,#1d2b55 ${a - 5}%,#e08a4f ${a}%,#8ec3ee ${+a + 7}%,#b9dcf5 50%,#8ec3ee ${b - 7}%,#e3824a ${b}%,#1d2b55 ${+b + 5}%,#101a33 100%)`);
    $('#climMonth').textContent = cl.m;
    $('#wind').textContent = `${cl.wind} · about ${cl.kmh} km/h`;
    $('#temp').textContent = `${cl.hi}°C · ${cl.lo}°C`;
    $('#rain').textContent = cl.rain ? `${cl.rain} mm in the month` : 'Dry';
    $('#windArrow').setAttribute('transform', `rotate(${cl.from})`);
    air.reversed = cl.from > 300 || cl.from < 140; air.speed = cl.kmh / 12;
    sky.setCloud(CLOUD[st.month]);
    rebuildPath(); applyTime(); airNote();
  }
  function airNote() {
    const cl = CLIMATE[st.month], rev = air.reversed;
    const flowing = air.strength.filter(k => k > 0.6).length;
    $('#airNote').innerHTML = (rev
      ? `In ${cl.m} the light north-easterly meets the <b>east bedrooms</b> first and leaves through the south glazing.`
      : `The ${cl.wind} sea breeze meets the <b>south glazing</b> first and leaves through the east bedrooms.`)
      + (st.air ? ` <b>${flowing} of ${air.paths.length}</b> air paths are flowing freely. Open windows and room doors to free the rest.` : ' Switch the streamlines on to see the paths.');
  }

  /* ---------- picking ---------- */
  const pointer = new THREE.Vector2(), tip = $('#tip'), pk = new THREE.Raycaster();
  let hover = null, pmoved = false, px = 0, py = 0;
  const usable = o => { for (let p = o; p; p = p.parent) { if (!p.visible || p.userData.noPick) return false; } return true; };
  const iaOf = o => { for (let p = o; p; p = p.parent) if (p.userData.ia) return p; return null; };
  function pickAt(x, y, withSite) {
    pointer.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); pk.setFromCamera(pointer, camera);
    pk.far = st.mode === 'walk' ? 40 : 2000;
    const hits = pk.intersectObjects(onGround() ? [GR.group] : withSite ? [flat, site] : [flat], true);
    for (const h of hits) if (usable(h.object) && !(h.object.isLine || h.object.isPoints)) return h;
    return null;
  }
  function overMarker(x, y) {
    pointer.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); pk.setFromCamera(pointer, camera); pk.far = 3000;
    return pk.intersectObject(site.userData.marker.userData.fill, false).length > 0;
  }
  function setHover(root) {
    if (hover === root) return; hover = root;
    if (outline) outline.selectedObjects = root ? [root] : [];
  }
  function refreshHover() {
    if (!pmoved) return; pmoved = false;
    if (st.mode === 'society' || st.mode === 'tower') {
      const on = overMarker(px, py); setHover(null); canvas.style.cursor = on ? 'pointer' : '';
      tip.style.display = on ? 'block' : 'none';
      if (on) { tip.firstChild.textContent = 'Flat C-1103'; tip.lastChild.textContent = 'Click to step inside'; tip.style.left = px + 'px'; tip.style.top = py + 'px'; }
      return;
    }
    const h = pickAt(px, py), root = h && iaOf(h.object);
    if (!st.hl) { setHover(null); tip.style.display = 'none'; canvas.style.cursor = root && root.userData.ia.click ? 'pointer' : ''; return; }   // roam mode: things still work when clicked, they just do not light up
    setHover(root);
    if (root) {
      const ia = root.userData.ia;
      tip.firstChild.textContent = ia.name; tip.lastChild.textContent = typeof ia.hint === 'function' ? ia.hint() : (ia.hint || '');
      tip.style.left = Math.min(px, innerWidth - 270) + 'px'; tip.style.top = Math.min(py, innerHeight - 70) + 'px'; tip.style.display = 'block';
      canvas.style.cursor = ia.click ? 'pointer' : '';
    } else { tip.style.display = 'none'; canvas.style.cursor = ''; }
  }
  // sizes in feet and inches, the way the prospectus writes them
  const fi = v => { const t = Math.round(v * 12); return `${Math.floor(t / 12)}'${t % 12}"`; };
  const box3 = new THREE.Box3(), size3 = new THREE.Vector3();
  function card(cap, name, dim, note, roomId) {
    $('#cardCap').textContent = cap; $('#cardName').textContent = name; $('#cardDim').textContent = dim; $('#cardNote').textContent = note || '';
    $('#card').hidden = false; $('#card').dataset.room = roomId || ''; $('#cardGo').hidden = !roomId;
  }
  function showItem(root) {
    box3.setFromObject(root).getSize(size3).divideScalar(FT);
    const ia = root.userData.ia, hint = typeof ia.hint === 'function' ? ia.hint() : (ia.hint || '');
    if (ia.dim) card(ia.dimCap || 'Size', ia.name, ia.dim, hint);
    else card('Size · east–west × north–south × height', ia.name, `${fi(size3.x)} × ${fi(size3.z)} × ${fi(size3.y)}`, hint);
  }
  function showWall(lp) {
    for (const w of flat.userData.walls) {
      const along = w.a === 'x' ? lp.x : lp.z, across = w.a === 'x' ? lp.z : lp.x;
      if (along < w.s0 - 0.05 || along > w.s1 + 0.05 || across < w.c0 - 0.12 || across > w.c1 + 0.12) continue;
      const r = roomAt(lp.x + (w.a === 'y' ? (across > (w.c0 + w.c1) / 2 ? 0.6 : -0.6) : 0), lp.z + (w.a === 'x' ? (across > (w.c0 + w.c1) / 2 ? 0.6 : -0.6) : 0));
      card('Wall · length × height', (r ? r.name + ' wall' : 'Wall') + (w.a === 'x' ? ' (runs east–west)' : ' (runs north–south)'), `${fi(w.s1 - w.s0)} × ${fi(9.5)}`, `About ${Math.round((w.c1 - w.c0) * 12)} in thick. Length is this wall segment as built in the model; the 9'6" clear height is assumed, not printed in the prospectus.`);
      return true;
    }
    return false;
  }
  function showRoom(r) {
    $('#cardCap').textContent = 'Facing: ' + r.face; $('#cardName').textContent = r.name;
    const a = (r.r[2] - r.r[0]) * (r.r[3] - r.r[1]);
    $('#cardDim').textContent = r.dim.includes('×') ? `${r.dim} · ${Math.round(a)} sq ft` : `${Math.round(a)} sq ft`;
    $('#cardNote').textContent = r.note + ' Clear height 9\'6" (assumed).'; $('#card').hidden = false; $('#card').dataset.room = r.id; $('#cardGo').hidden = false;
  }
  function click(x, y, dbl) {
    if (st.mode === 'society' || st.mode === 'tower') { if (overMarker(x, y)) setMode('doll'); return; }
    if (onGround()) {
      const h = pickAt(x, y), root = h && iaOf(h.object);
      if (root && !dbl) { if (root.userData.ia.click) root.userData.ia.click(); if (!root.userData.ia.noCard) showItem(root); return; }
      if (dbl) { pointer.set(x / innerWidth * 2 - 1, -(y / innerHeight) * 2 + 1); pk.setFromCamera(pointer, camera); pk.far = 60; const g = pk.intersectObject(site, true).find(q => q.face && q.face.normal.y > 0.7 && q.point.y < 1.2); if (g) walk.glide = new THREE.Vector3(g.point.x, eyeY(), g.point.z); }
      return;
    }
    const h = pickAt(x, y); if (!h) return;
    const root = iaOf(h.object);
    const lp = flat.worldToLocal(h.point.clone());
    if (root && !dbl) { if (root.userData.ia.click) root.userData.ia.click(); if (!root.userData.ia.noCard) showItem(root); pmoved = true; return; }
    if (st.mode === 'walk' && dbl) { if (lp.y < 1) walk.glide = new THREE.Vector3(h.point.x, eyeY(), h.point.z); return; }
    if (dbl) return;
    const up = h.face ? h.face.normal.y : 0, r = roomAt(lp.x, lp.z);
    if (up > 0.7 && lp.y < 1 && r) showRoom(r); else if (!showWall(lp) && r) showRoom(r);
  }
  // rendering is on demand: `kick` owes a few frames, `touch` also restarts the idle timer
  let wake = 4, lastInput = performance.now();
  let ema = 0, stepAt = 0, upAt = 0, upWait = 4000, upTrial = false, lowPr = 0, heavyPrev = false, skipAdapt = 0, emaN = 0, trial = null, hold = 20000, holdUntil = 0;     // frame-rate controller, see adapt()
  function kick(n = 2) { wake = Math.max(wake, n); }
  function touch() { lastInput = performance.now(); kick(3); }
  addEventListener('pointerdown', () => { touch(); SFX.unlock(); }, true);
  addEventListener('keydown', () => { touch(); SFX.unlock(); }, true);
  addEventListener('wheel', touch, { capture: true, passive: true });
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId }; if (st.mode === 'walk') canvas.setPointerCapture(e.pointerId); });
  canvas.addEventListener('pointermove', e => {
    px = e.clientX; py = e.clientY; pmoved = true; kick(1); if (down) touch();
    if (st.mode === 'walk' && down && !walk.busy) {
      walk.yaw -= e.movementX * 0.0032; walk.pitch = clamp(walk.pitch - e.movementY * 0.0032, -1.3, 1.3);
    }
  });
  canvas.addEventListener('pointerup', e => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 6 && performance.now() - down.t < 500) click(e.clientX, e.clientY, false);
    down = null;
  });
  canvas.addEventListener('dblclick', e => click(e.clientX, e.clientY, true));
  canvas.addEventListener('pointerleave', () => { tip.style.display = 'none'; setHover(null); });
  canvas.addEventListener('wheel', e => { if (st.mode !== 'walk') return; e.preventDefault(); const d = clamp(e.deltaY, -120, 120) / 120 * 0.4; tryMove(Math.sin(walk.yaw) * d, -Math.cos(walk.yaw) * d); kick(2); }, { passive: false });
  addEventListener('keydown', e => { if (e.target.closest('input,select,button')) return; walk.keys.add(e.code); if (st.mode === 'walk' && e.code.startsWith('Arrow')) e.preventDefault(); });
  addEventListener('keyup', e => walk.keys.delete(e.code));
  addEventListener('blur', () => walk.keys.clear());

  /* ---------- walking ---------- */
  const R_BODY = 0.65;       // feet: about a shoulder's half-width
  function blocked(wx, wz) {
    if (walk.zone === 'ground') {
      const x = wx / FT, z = wz / FT, B = GR.bounds, R = 0.9;
      if (x < B[0] || x > B[2] || z < B[1] || z > B[3]) return true;
      for (const c of GR.colliders) {
        if (x < c.x0 - R || x > c.x1 + R || z < c.y0 - R || z > c.y1 + R) continue;
        if (c.on && !c.on()) continue;
        const dx = x - clamp(x, c.x0, c.x1), dz = z - clamp(z, c.y0, c.y1);
        if (dx * dx + dz * dz < R * R) return true;
      }
      return false;
    }
    const x = wx / FT - FLAT_ORIGIN.x, z = wz / FT - FLAT_ORIGIN.z;
    if (x < -7.1 || x > 44.3 || z < -13.3 || z > 27.1) return true;
    for (const c of IA.colliders) {
      if (x < c.x0 - R_BODY || x > c.x1 + R_BODY || z < c.y0 - R_BODY || z > c.y1 + R_BODY) continue;
      if (c.on && !c.on()) continue;
      const dx = x - clamp(x, c.x0, c.x1), dz = z - clamp(z, c.y0, c.y1);
      if (dx * dx + dz * dz < R_BODY * R_BODY) return true;
    }
    return false;
  }
  function tryMove(dx, dz) {
    const p = walk.pos; let moved = false;
    if (!blocked(p.x + dx, p.z + dz)) { p.x += dx; p.z += dz; moved = true; }
    else if (!blocked(p.x + dx, p.z)) { p.x += dx; moved = true; }
    else if (!blocked(p.x, p.z + dz)) { p.z += dz; moved = true; }
    return moved;
  }
  let stride = 0, lastX = 0, lastZ = 0, lastYaw = 0, lastPitch = 0;
  function updateWalk(dt) {
    if (walk.busy) return true;
    const k = walk.keys, f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0), s = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0);
    const turn = (k.has('ArrowRight') || k.has('KeyE') ? 1 : 0) - (k.has('ArrowLeft') || k.has('KeyQ') ? 1 : 0);
    walk.yaw += turn * dt * 1.7;
    const sp = (k.has('ShiftLeft') || k.has('ShiftRight') ? 3.2 : 1.7) * dt, sy = Math.sin(walk.yaw), cy = Math.cos(walk.yaw);
    if (f || s) { walk.glide = null; const n = Math.hypot(f, s); tryMove((sy * f + cy * s) / n * sp, (-cy * f + sy * s) / n * sp); }
    if (walk.glide) {
      const dx = walk.glide.x - walk.pos.x, dz = walk.glide.z - walk.pos.z, d = Math.hypot(dx, dz), step = Math.min(d, 2.4 * dt);
      if (d < 0.05 || !tryMove(dx / d * step, dz / d * step)) walk.glide = null;
    }
    let settling = false;
    if (walk.zone === 'ground') {                         // step up onto the lawn and the temple platform, and dim the daylight inside the lift
      const h = GR.heightAt(walk.pos.x / FT, walk.pos.z / FT), d = h - walk.gy; settling = Math.abs(d) > 0.004; walk.gy = settling ? walk.gy + d * Math.min(1, dt * 9) : h;
      const e = lift.enclosed(); if (Math.abs(e - encWas) > 0.01) { encWas = e; relight(); }
    }
    walk.pos.y = eyeY() + walk.lurch + (walk.shake ? Math.sin(performance.now() * 0.05) * walk.shake : 0);
    camera.position.copy(walk.pos); camera.rotation.set(walk.pitch, -walk.yaw, 0, 'YXZ');
    if (walk.zone === 'ground' && Math.hypot(walk.pos.x - shadowAt.x, walk.pos.z - shadowAt.z) > 22) frameShadows();
    site.userData.eye[0] = walk.pos.x / FT; site.userData.eye[1] = walk.pos.z / FT; if (walk.zone === 'ground') site.userData.cullVehicles();
    const moved = Math.hypot(walk.pos.x - lastX, walk.pos.z - lastZ), turned = Math.abs(walk.yaw - lastYaw) + Math.abs(walk.pitch - lastPitch) > 1e-5;
    if (moved > 1e-4 && moved < 1) {          // a footstep every stride, on whatever floor is underfoot
      stride += moved;
      if (stride > 0.68) {
        stride = 0;
        const x = walk.pos.x / FT - FLAT_ORIGIN.x, z = walk.pos.z / FT - FLAT_ORIGIN.z, r = roomAt(x, z);
        SFX.one(walk.zone === 'ground' ? (GR.grassAt(walk.pos.x / FT, walk.pos.z / FT) ? 'stepGrass' : 'stepTile') : z > 25.3 || x > 42.45 || (r && r.id === 'balcony') ? 'stepDeck' : r && r.id.startsWith('bed') ? 'stepWood' : 'stepTile');
      }
    }
    lastX = walk.pos.x; lastZ = walk.pos.z; lastYaw = walk.yaw; lastPitch = walk.pitch;
    if (moved > 1e-4 || k.size) lastInput = performance.now();
    return moved > 1e-5 || turned || settling || walk.shake > 0;
  }
  function gotoSpot(sp) { if (!onGround()) { setMode('walk', { spot: sp }); return; } gotoRoom(null, sp); }
  function gotoRoom(r, sp) {
    if (st.mode !== 'walk' || (!sp && walk.zone !== 'flat')) { setMode('walk', { room: r }); return; }
    const to = sp ? S(sp.x, 0, sp.z) : F(r.view[0], 0, r.view[1]); to.y = eyeY();
    const p0 = walk.pos.clone(), y0 = walk.yaw; let y1 = (sp ? sp.yaw : r.view[2]) * Math.PI / 180;
    while (y1 - y0 > Math.PI) y1 -= Math.PI * 2; while (y1 - y0 < -Math.PI) y1 += Math.PI * 2;
    walk.glide = null; cancelTween(camTween); walk.busy = false; camera.fov = 66; camera.near = 0.12; camera.updateProjectionMatrix();
    camTween = tween({ dur: still ? 0.01 : 1.1, update: t => { walk.pos.lerpVectors(p0, to, t); walk.yaw = lerp(y0, y1, t); walk.pitch = lerp(walk.pitch, -0.06, t); } });
  }

  let tipT = 0;
  const setTips = on => { st.tips = on; $('#hintBox').hidden = !on; $('#helpBtn').setAttribute('aria-pressed', on); };
  $('#hintClose').addEventListener('click', () => setTips(false)); $('#helpBtn').addEventListener('click', () => setTips(!st.tips));

  /* ---------- the lift: call it, walk in, press a floor, walk out ---------- */
  const CAB_X = 7.5, liftLocal = () => {
    if (st.mode !== 'walk') return { lvl: null, x: 0, dz: 0 };
    return walk.zone === 'ground' ? { lvl: 'G', x: walk.pos.x / FT - GR.tower.x - CAB_X, dz: walk.pos.z / FT - GR.tower.z - 3.0 }
      : { lvl: '11', x: walk.pos.x / FT - FLAT_ORIGIN.x - CAB_X, dz: walk.pos.z / FT - FLAT_ORIGIN.z - 0.35 };
  };
  lift = liftSystem({ G: GR.cabin, 11: flat.userData.cabin }, {
    local: liftLocal, sfx: SFX, relight, kick: () => kick(2),
    say: html => { $('#hint').innerHTML = html; if (!st.tips) { $('#hintBox').hidden = false; clearTimeout(tipT); tipT = setTimeout(() => { if (!st.tips) $('#hintBox').hidden = true; }, 5000); } },
    shake(a, o) { walk.shake = a; walk.lurch = o; },
    // same spot, same heading, other cabin: with the doors shut the two are indistinguishable
    swap(lvl) {
      const p = liftLocal(); walk.glide = null;
      if (lvl === 'G') { walk.zone = 'ground'; walk.gy = 0.3; walk.pos.x = (GR.tower.x + CAB_X + p.x) * FT; walk.pos.z = (GR.tower.z + 3.0 + p.dz) * FT; }
      else { walk.zone = 'flat'; walk.pos.x = (FLAT_ORIGIN.x + CAB_X + p.x) * FT; walk.pos.z = (FLAT_ORIGIN.z + 0.35 + p.dz) * FT; }
      document.querySelectorAll('.modes button').forEach(b => b.setAttribute('aria-pressed', b.dataset.mode === 'grounds' ? onGround() : b.dataset.mode === 'walk' && !onGround()));
      encWas = lift.enclosed(); relight(); frameShadows(); soundscape(); probeDirty = true; IA.dirty = true; site.userData.setDetail(onGround());
    },
  });
  LIFT_GATE.blocked = () => lift.blocked('11'); GR.gate.blocked = () => lift.blocked('G');
  ANIM.push(() => lift.tick());
  ANIM.push(dt => GR.frontDoor.tick(dt, GR.frontDoor.hold || (onGround() && Math.hypot(walk.pos.x / FT - GR.doorAt.x, walk.pos.z / FT - GR.doorAt.z) < 12)));
  BUS.on((type, e) => { if (type !== 'lift') return; lastInput = performance.now(); if (e.call) lift.call(e.call); else if (e.press) lift.press(e.press); kick(4); });

  /* ---------- HUD wiring ---------- */
  {   // credits: the vehicle models are CC BY 4.0 and must name their authors; everything else downloaded is CC0
    const el = $('#creditList');
    el.innerHTML = '<span>Vehicle models, each licensed <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>, resized and with textures compressed:</span>'
      + CREDITS.map(c => `<span><a href="${c.url}" target="_blank" rel="noopener">${c.title}</a> by ${c.author}</span>`).join('')
      + '<span>Textures, plants and the covered car: <a href="https://polyhaven.com" target="_blank" rel="noopener">Poly Haven</a> (CC0).</span>';
  }
  document.querySelectorAll('.modes button').forEach(b => b.addEventListener('click', () => b.dataset.mode === 'grounds' ? setMode('walk', { spot: GR.spots[0] }) : setMode(b.dataset.mode)));
  const roomsNav = $('#rooms');
  for (const r of ROOMS) {
    const b = document.createElement('button'); b.textContent = r.name; roomsNav.appendChild(b);
    b.addEventListener('click', () => {
      if (st.mode === 'walk') gotoRoom(r);
      else { showRoom(r); const c = F((r.r[0] + r.r[2]) / 2, 0.5, (r.r[1] + r.r[3]) / 2), t0 = orbit.target.clone(), d = camera.position.clone().sub(orbit.target); cancelTween(camTween); camTween = tween({ dur: still ? 0.01 : 0.8, update: t => { orbit.target.lerpVectors(t0, c, t); camera.position.copy(orbit.target).add(d); } }); }
    });
  }
  { const b = document.createElement('button'); b.textContent = '11th-floor lobby'; roomsNav.appendChild(b); b.addEventListener('click', () => gotoRoom({ view: [GR.liftFlat.x, GR.liftFlat.z, GR.liftFlat.yaw] })); }
  const sep = document.createElement('span'); sep.className = 'sep'; sep.textContent = 'Ground'; roomsNav.appendChild(sep);
  for (const sp of GR.spots) { const b = document.createElement('button'); b.textContent = sp.name; roomsNav.appendChild(b); b.addEventListener('click', () => gotoSpot(sp)); }
  $('#cardClose').addEventListener('click', () => { $('#card').hidden = true; });
  $('#cardGo').addEventListener('click', () => { const r = ROOMS.find(q => q.id === $('#card').dataset.room); if (r) gotoRoom(r); });
  slider.addEventListener('input', () => { st.hour = +slider.value; setPlay(false); applyTime(); });
  document.querySelectorAll('#presets [data-t]').forEach(b => b.addEventListener('click', () => {
    setPlay(false); const h0 = st.hour, h1 = +b.dataset.t;
    tween({ dur: still ? 0.01 : 1.6, update: t => { st.hour = lerp(h0, h1, t); slider.value = st.hour; applyTime(); } });
  }));
  function setPlay(on) { st.play = on; $('#play').setAttribute('aria-pressed', on); $('#play').textContent = on ? 'Pause' : 'Play day'; }
  $('#play').addEventListener('click', () => setPlay(!st.play));
  const monthSel = $('#month');
  monthSel.innerHTML = '<option value="today">Today · 29 December</option>' + CLIMATE.map((c, i) => `<option value="${i}">21 ${c.m}${i === 5 ? ' · longest day' : i === 11 ? ' · shortest day' : ''}</option>`).join('');
  monthSel.addEventListener('change', () => { if (monthSel.value === 'today') { st.month = 11; st.day = 29; st.today = true; } else { st.month = +monthSel.value; st.day = 21; st.today = false; } applyDate(); });

  const toggle = (id, key, fn) => { const b = $(id); b.addEventListener('click', () => { st[key] = !st[key]; b.setAttribute('aria-pressed', st[key]); fn && fn(st[key]); }); };
  toggle('#auto', 'auto', on => { if (on) { st.phase = null; autoLights(); } });
  toggle('#air', 'air', on => { air.group.visible = on; airNote(); });
  toggle('#rainBtn', 'rain', on => {
    const k0 = st.rainK, k1 = on ? 1 : 0;
    tween({ dur: still ? 0.01 : 2.2, update: t => { st.rainK = lerp(k0, k1, t); sky.rain = st.rainK; rain.k = st.rainK; site.userData.setWet(st.rainK); applyTime(); } });
    soundscape();
  });
  toggle('#labelsBtn', 'labels');
  toggle('#ambBtn', 'amb', on => SFX.setAmbience(on));
  toggle('#hlBtn', 'hl', on => { if (!on) { setHover(null); tip.style.display = 'none'; } kick(2); });
  toggle('#flyBtn', 'flyWorks', on => { site.userData.fly.set(!on); flyLabel.textContent = on ? 'Flyover under construction' : 'Flyover'; IA.dirty = true; touch(); });
  toggle('#pathBtn', 'path', on => { pathG.visible = on && st.mode !== 'walk'; });
  function setPower(p) {
    const P = POWER[p]; st.power = p;
    // Battery saver draws straight to the screen and the other presets through the effects pipeline; each path needs its
    // own build of every shader. Switching at once built them all in one frame (a freeze of a second or two), so the
    // switch now waits for the background build.
    const fx = P.fx && !!composer;
    if (fx === st.fx || !warmHook) { st.fx = fx; fxWant = null; if (warmHook) warmHook(400); } else { fxWant = fx; warmHook(0); }
    document.querySelectorAll('#power [data-p]').forEach(b => b.setAttribute('aria-pressed', b.dataset.p === p));
    $('#powerNote').textContent = P.note;
    renderer.setPixelRatio(fitDpr(P)); lowPr = 0; ema = 0; emaN = 0; upWait = 4000; trial = null; hold = 20000; holdUntil = 0;
    const sh = sky.sun.shadow; if (sh.mapSize.x !== P.shadow) { sh.mapSize.set(P.shadow, P.shadow); if (sh.map) { sh.map.dispose(); sh.map = null; } sh.needsUpdate = true; }
    resize(); touch();
  }
  document.querySelectorAll('#power [data-p]').forEach(b => b.addEventListener('click', () => setPower(b.dataset.p)));
  // full screen, hide every panel, sound
  const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
  async function toggleFs() {
    try {
      if (fsOn()) await (document.exitFullscreen || document.webkitExitFullscreen).call(document);
      else { const el = document.documentElement; await (el.requestFullscreen || el.webkitRequestFullscreen).call(el); }
    } catch (e) { $('#hint').innerHTML = 'Full screen is blocked in this frame. Open the page in its own browser tab or window and try again.'; }
  }
  const fsSync = () => { $('#fsBtn').setAttribute('aria-pressed', fsOn()); touch(); };
  addEventListener('fullscreenchange', fsSync); addEventListener('webkitfullscreenchange', fsSync);
  $('#fsBtn').addEventListener('click', toggleFs);
  function setBare(on) { st.bare = on; document.body.classList.toggle('bare', on); $('#showBtn').hidden = !on; tip.style.display = 'none'; }
  $('#hideBtn').addEventListener('click', () => setBare(true)); $('#showBtn').addEventListener('click', () => setBare(false));
  function setSound(on) { st.sound = on; SFX.unlock(); SFX.setEnabled(on); $('#soundBtn').setAttribute('aria-pressed', on); if (on) soundscape(); }
  $('#soundBtn').addEventListener('click', () => setSound(!st.sound));
  $('#vol').addEventListener('input', () => SFX.setVolume(+$('#vol').value));
  addEventListener('keydown', e => {
    if (e.target.closest('input,select,textarea') || e.metaKey || e.ctrlKey || e.altKey) return;
    if (e.code === 'KeyF') toggleFs(); else if (e.code === 'KeyH') setBare(!st.bare); else if (e.code === 'KeyM') setSound(!st.sound);
    else if (e.code === 'Escape' && st.bare) setBare(false);
  });
  $('#sceneEvening').addEventListener('click', () => applyScene(scenes.evening));
  $('#sceneAll').addEventListener('click', () => applyScene(Object.keys(DEV)));
  $('#sceneOff').addEventListener('click', () => { for (const id in DEV) setDev(id, false); });
  const openSet = on => { for (const id of ['living', 'bedW', 'bedNE', 'bedSE', 'kitchen']) WINS[id].set(on); for (const id of ['bedNE', 'bedSE', 'bedW', 'balcony', 'wash']) DOORS[id].set(on); };
  $('#openAll').addEventListener('click', () => openSet(true)); $('#closeAll').addEventListener('click', () => openSet(false));
  const setPanel = open => { $('#panel').classList.toggle('closed', !open); $('#panelToggle').setAttribute('aria-pressed', open); };
  $('#panelToggle').addEventListener('click', () => setPanel($('#panel').classList.contains('closed')));
  setPanel(innerWidth > 1100);

  // one row per switchable thing, grouped by room
  const swBox = $('#switches'), swBtns = {}, kinds = { light: '', fan: '', ac: '', tv: '', fridge: ' door', hob: '', tap: '', shower: '', washer: '' };
  const roomName = id => (ROOMS.find(r => r.id === id) || { name: id === 'lobby' ? 'Lift lobby' : id }).name;
  const byRoom = {}; for (const id in DEV) (byRoom[DEV[id].room] = byRoom[DEV[id].room] || []).push(DEV[id]);
  for (const rid of [...ROOMS.map(r => r.id), 'lobby']) {
    if (!byRoom[rid]) continue;
    const h = document.createElement('h3'); h.textContent = roomName(rid); swBox.appendChild(h);
    for (const d of byRoom[rid]) {
      const b = document.createElement('button'); b.className = 'sw'; b.innerHTML = `<span>${d.name}${kinds[d.kind] || ''}</span><i></i>`; b.setAttribute('aria-pressed', d.on);
      b.addEventListener('click', () => setDev(d.id, !d.on)); swBox.appendChild(b); swBtns[d.id] = b;
    }
  }
  const countLights = () => { const n = Object.values(DEV).filter(d => d.kind === 'light' && d.on).length; $('#lightCount').textContent = n ? `${n} on` : 'all off'; };
  devListeners.add(d => { if (d && swBtns[d.id]) swBtns[d.id].setAttribute('aria-pressed', d.on); countLights(); touch(); });
  // sounds: one click per batch of switches, a looped sound for anything that keeps running
  let lastClick = 0;
  const LOOPS = { exhaust: 'fan', fan: 'fan', ac: 'ac', tv: 'tv', hob: 'hob', tap: 'water', shower: 'shower', washer: 'washer', fridge: 'fridgeHum' };
  const ONCE = { ac: 'beep', washer: 'beep', hob: 'igniter' };
  devListeners.add(d => {
    if (!d) { soundscape(); return; }
    const now = performance.now(), o = d.obj || null;
    if (d.kind === 'tv') SFX.one(d.on ? 'tvOn' : 'tvOff', o);
    else if (d.kind === 'fridge') SFX.one(d.on ? 'fridgeOpen' : 'fridgeClose', o);
    else if (ONCE[d.kind] && d.on) SFX.one(ONCE[d.kind], o);
    else if (now - lastClick > 90 && (d.kind === 'light' || d.kind === 'fan' || d.kind === 'exhaust' || !d.on)) { lastClick = now; SFX.one(d.on ? 'switchOn' : 'switchOff', o); }
    if (LOOPS[d.kind]) SFX.loop(d.id, LOOPS[d.kind], d.on, o, d.kind === 'fridge' || d.kind === 'exhaust' ? 0.5 : d.kind === 'tv' ? 2.6 : 1);
  });
  const lastBus = {};
  BUS.on((type, e) => {
    touch(); const now = performance.now(); if (type !== 'motor' && type !== 'chime' && now - (lastBus[type] || 0) < 120) return; lastBus[type] = now;
    if (type === 'door') SFX.one(e.open ? 'doorOpen' : 'doorClose', e.obj);
    else if (type === 'slide') SFX.one(e.open ? 'slideOpen' : 'slideClose', e.obj);
    else if (type === 'curtain') SFX.one('curtain', e.obj);
    else if (type === 'wardrobe') SFX.one('wardrobe', e.obj);
    else if (type === 'motor') SFX.loop('deskMotor', 'lift', !e.done, e.obj, 0.4);
    else if (type === 'chime') SFX.one(e.kind, e.obj);
    soundscape();
  });
  // the outdoor bed: louder outside, and inside only as far as windows are open
  function soundscape() {
    let open = 0; for (const id in WINS) open = Math.max(open, WINS[id].target || 0); if (DOORS.balcony && DOORS.balcony.open) open = Math.max(open, 0.8);
    const outdoor = st.mode === 'society' || st.mode === 'tower' ? 1 : onGround() ? 0.85 : st.mode === 'walk' ? 0 : 0.35;
    SFX.ambient({ outdoor, open, night: sky.night });
    const loud = outdoor > 0.5 || open > 0.5;
    SFX.loop('rainOut', 'rain', st.rain && loud, null, 1); SFX.loop('rainIn', 'rain', st.rain && !loud, null, 0.3);
  }

  // One reflection probe in the living room: polished tile, stone, metal and mirrors reflect the room, not just sky.
  const probeRT = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), probeCam = new THREE.CubeCamera(0.15, 600, probeRT);
  probeCam.position.copy(F(16.4, 4.3, 12.5)); scene.add(probeCam);
  const pmremIn = new THREE.PMREMGenerator(renderer); let probeEnv = null, probeAt = 0;
  // Everything indoors takes its ambient light and reflections from this probe, so walls pick up the colour of the
  // room around them (first-bounce light) and polished surfaces mirror the windows. Outdoor faces keep the sky.
  const glossK = new Map([[M.tile, 0.9], [M.marble, 0.9], [M.marbleL, 0.9], [M.granite, 0.9], [M.graniteW, 0.9], [M.screen, 1], [M.mirror, 1.3], [M.chrome, 1.2], [M.steel, 1], [M.brass, 1], [M.glassCab, 1]]);
  const outdoor = new Set([M.ext, M.extGrey, M.slabGrey, M.jali, M.deck, M.glass, M.glassRail, M.towerRail, M.concrete]);
  // The probe is refreshed only once things stop changing, and one cube face a frame. It used to be redrawn (six views
  // of the whole flat) on nearly every frame of a door swinging or a lamp fading, which took 25 to 50 ms each time and
  // was why the page dragged for a second after every click.
  let probePass = 0, probeFace = -1, dirtyAt = 0, heavy = false;
  function updateProbe(now) {
    if (st.mode === 'society' || st.mode === 'tower' || onGround()) return;
    if (probeFace < 0) {
      if (probeDirty) { probeDirty = false; probePass = 2; dirtyAt = now; }
      if (!probePass) return;
      // wait for the change to settle; if it runs on (the day playing through), refresh every second and a half anyway
      if ((now - dirtyAt < 220 && now - probeAt < 1500) || now - probeAt < 150) return;
      probePass--; probeFace = 0;
    }
    heavy = true;
    if (probeCam.coordinateSystem !== renderer.coordinateSystem) { probeCam.coordinateSystem = renderer.coordinateSystem; probeCam.updateCoordinateSystem(); }
    const ceil = flat.userData.ceil, up = site.userData.towerC.upper, c0 = ceil.visible, u0 = up.visible, a0 = air.group.visible, p0 = pathG.visible;
    ceil.visible = true; up.visible = true; air.group.visible = false; pathG.visible = false;
    const prev = renderer.getRenderTarget();
    renderer.setRenderTarget(probeRT, probeFace, 0); renderer.render(scene, probeCam.children[probeFace]); renderer.setRenderTarget(prev);
    ceil.visible = c0; up.visible = u0; air.group.visible = a0; pathG.visible = p0;
    if (++probeFace < 6) return;
    probeFace = -1; probeAt = now;
    const rt = pmremIn.fromCubemap(probeRT.texture);
    flat.traverse(o => {
      const m = o.material;
      if (!o.isMesh || !m || !m.isMeshStandardMaterial || outdoor.has(m) || m.userData.outdoor) return;
      m.envMap = rt.texture; m.envMapIntensity = glossK.get(m) || 0.72;
    });
    if (!probeEnv && warmHook) warmHook(600);           // the first reflection map changes every interior shader
    if (probeEnv) probeEnv.dispose();
    probeEnv = rt; kick(2);
  }
  // A lamp that is off casts no shadow, so its shadow map is left alone until it is switched on (six maps were being
  // redrawn on every frame of every animation, lit or not).
  function refreshShadows() {
    sky.sun.shadow.needsUpdate = true; heavy = true;
    for (const s of flat.userData.shadowSpots) if (s.visible && s.intensity > 0.001) s.shadow.needsUpdate = true;
  }
  const flatMid = flat.localToWorld(new THREE.Vector3(22, 5, 13.6));
  const homeLights = []; flat.traverse(o => { if ((o.isPointLight || o.isSpotLight) && !o.userData.always) homeLights.push(o); });
  let lightsLive = true, warmHook = null, warmDue = false, warmGen = 0, wantAt = 0, fxWant = null;
  function cullLights() {
    detail.visible = camera.position.distanceToSquared(flatMid) < 120 * 120;       // metres: closer than this, the furnishings are worth drawing
    let any = false; for (const id in DEV) if (DEV[id].on || DEV[id].k > 0.002) { any = true; break; }
    if (any === lightsLive) { wantAt = 0; return; }
    // The "lamps on" shaders are built in the background after the page loads and each time a texture arrives. Until
    // they are ready, switching a lamp on would build them all in one frame and freeze the page for about a second.
    // So the lamp's light waits for them (two and a half seconds at most); its glow shows at once.
    if (any && warmDue) { const now = performance.now(); if (!wantAt) { wantAt = now; warmSoon(0); } if (now - wantAt < 2500) { kick(2); return; } }
    wantAt = 0; lightsLive = any;
    for (const l of homeLights) l.visible = any;
  }

  /* ---------- resize and loop ---------- */
  function resize() {
    if (FILM.on) return;
    const w = innerWidth, h = innerHeight; renderer.setPixelRatio(Math.min(renderer.getPixelRatio(), fitDpr(POWER[st.power])));
    renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    if (composer) {
      // on a dense display two samples a pixel smooth edges as well as four do on a coarse one, for half the memory traffic
      const n = renderer.getPixelRatio() >= 1.5 ? 2 : 4;
      for (const rt of [composer.renderTarget1, composer.renderTarget2]) if (rt.samples !== n) { rt.samples = n; rt.dispose(); }
      composer.setPixelRatio(renderer.getPixelRatio()); composer.setSize(w, h);
    }
    kick(3);
  }
  addEventListener('resize', resize); resize();

  const fromHash = Object.keys(MODES).find(k => MODES[k] === location.hash.slice(1));
  camera.position.copy(siteCenter).add(new THREE.Vector3(170, 120, 190)); orbit.target.copy(siteCenter);
  applyDate(); countLights();
  setMode(fromHash || 'society', { instant: !!fromHash });
  addEventListener('hashchange', () => { const k = Object.keys(MODES).find(q => MODES[q] === location.hash.slice(1)); if (k && k !== st.mode) setMode(k); });

  const rose = $('#rose'), dirEls = [...document.querySelectorAll('#compass .dir')], dir = new THREE.Vector3(), clock = new THREE.Clock();
  let t = 0, airT = 0, lastDraw = 0, sndT = 0;
  // Hold a steady 60 frames a second by trading sharpness for it. While frames are drawn back to back and they run
  // long, the picture is drawn a little coarser; when there is headroom it is sharpened again. (Before, the resolution
  // only ever stepped down, and only after frames had run over 50 ms for seconds.)
  // Changing resolution rebuilds the drawing buffers, which itself costs a long frame (20 to 60 ms), so steps are rare
  // and deliberate:
  // - frames that also redrew shadows or reflections are not counted, since resolution is not what made them slow;
  // - a browser may cap a page at 30 frames a second (low power mode, a background or embedded page), so every step
  //   down is a trial: if two steps bring no faster frames, the resolution goes back and is left alone for a while.
  const topPr = () => fitDpr(POWER[st.power]);
  const setPr = pr => { renderer.setPixelRatio(pr); resize(); skipAdapt = 3; ema = 0; emaN = 0; };
  function adapt(raw, now) {
    const busy = heavy || heavyPrev; heavyPrev = heavy; heavy = false;
    if (skipAdapt > 0) { skipAdapt--; return; }         // frames drawn only because the resolution just changed
    if (busy || raw > 0.25) return;                     // extra work, or a stall (tab switch, shader build): says nothing about the drawing rate
    const top = topPr(), floor = Math.max(0.6, top * 0.55), pr = renderer.getPixelRatio();
    const ms = raw * 1000; ema = ema ? ema + (ms - ema) * 0.1 : ms;
    if (++emaN < 30 || now - stepAt < 1000) return;     // decide on a steady reading, never on one long frame
    if (trial && ema < trial.ema * 0.85) trial = null;                              // the last step down bought time: keep it
    if (trial && trial.steps >= 2) {                                                // two steps and no faster: resolution is not what holds the rate back
      lowPr = trial.pr >= top - 0.02 ? 0 : trial.pr; setPr(trial.pr); trial = null;
      holdUntil = now + hold; hold = Math.min(120000, hold * 2); stepAt = now; return;
    }
    if (ema > 19.5 && now > holdUntil) {
      if (pr > floor + 0.01) {
        if (upTrial && now - upAt < 6000) upWait = Math.min(60000, upWait * 2);     // the last step up did not hold: wait longer before trying again
        upTrial = false;
        if (trial) trial.steps++; else trial = { pr, ema, steps: 1 };
        lowPr = Math.max(floor, pr * (ema > 28 ? 0.76 : 0.88)); setPr(lowPr);
      } else { trial = null; if (st.fx && ema > 30) st.fx = false; }                // already at the coarsest picture: drop the soft-shadow pass
      stepAt = now;
    } else if (lowPr && !trial && ema < 17.3 && now - stepAt > upWait) {
      const next = pr * 1.12; lowPr = next >= top - 0.02 ? 0 : next;
      setPr(lowPr || top); stepAt = upAt = now; upTrial = true;
    }
  }
  orbit.addEventListener('change', () => { kick(2); });
  orbit.addEventListener('start', touch); orbit.addEventListener('end', touch);
  function frame(now) {
    requestAnimationFrame(frame);
    if (FILM.on) return;                               // the director steps the app itself, one fixed frame at a time
    if (document.visibilityState === 'hidden') { clock.getDelta(); return; }
    const raw = clock.getDelta(), dt = Math.min(0.05, raw);
    const tweening = tickTweens(dt);
    // "active" = you did something recently; ambient motion only runs then (or always, on Best quality)
    const active = now - lastInput < POWER[st.power].idle;
    let ambient = false;
    if (st.play) { st.hour = (st.hour + dt * 0.9) % 24; slider.value = st.hour; applyTime(); lastInput = now; kick(1); }
    if (active) {
      t += dt;
      for (const f of ANIM) if (f(dt, t)) ambient = true;
      if (st.power !== 'battery') { site.userData.tick(dt); ambient = true; }
      if (st.air) { air.tick(dt, t); ambient = true; airT += dt; if (airT > 0.6) { airT = 0; airNote(); } }
      if (rain.k > 0.01) { const far = st.mode === 'society' || st.mode === 'tower'; if (rain.tick(dt, t, camera, far ? 150 : 28, far ? 90 : 17, far ? 3.2 : 0.75)) ambient = true; } else rain.lines.visible = false;
    }
    if (st.mode === 'walk') { if (updateWalk(dt)) kick(2); } else if (orbit.enabled) orbit.update();
    if (tweening || IA.dirty) kick(2);
    if (now - lastDraw > 2000) kick(1);                 // a slow heartbeat, so a frame drawn mid-load can never linger
    cullLights(); updateProbe(now);
    // ambient motion alone is drawn at about 30 frames a second; nothing to show means nothing is drawn
    if (wake <= 0 && !(ambient && now - lastDraw > 30)) return;
    const continuous = wake > 0; wake = Math.max(0, wake - 1); lastDraw = now;
    if (continuous) adapt(raw, now);
    sky.dome.position.copy(camera.position);
    site.userData.marker.userData.fill.material.opacity = 0.16 + 0.1 * Math.sin(t * 2.4);
    if (IA.dirty) {
      IA.dirty = false; refreshShadows();
      setFills(); probeDirty = true;
    }
    if (sky.sun.shadow.needsUpdate) renderer.shadowMap.needsUpdate = true;
    camera.getWorldDirection(dir); const roseA = -Math.atan2(dir.x, -dir.z) * 180 / Math.PI + NORTH; rose.setAttribute('transform', `rotate(${roseA.toFixed(1)})`);
    for (const el of dirEls) { const a = (roseA + +el.dataset.a) * Math.PI / 180; el.setAttribute('x', (Math.sin(a) * 33).toFixed(1)); el.setAttribute('y', (-Math.cos(a) * 33 + 4.2).toFixed(1)); }
    refreshHover(); updateLabels(); SFX.listener(camera);
    if (st.fx && composer) composer.render(dt); else renderer.render(scene, camera);
  }
  // Every material needs two shader builds: home lights counted, and not. Building one on demand freezes the page for
  // seconds (the first light or screen you switch on; the first look out from a balcony). So build both ahead of time,
  // and again whenever textures, models or the room reflections arrive and change what the shaders must contain.
  let warmT = 0, warmBusy = false;
  async function warm() {
    if (warmBusy) { warmSoon(); return; } warmBusy = true; const gen = warmGen;
    try {
      // Shaders differ by where they draw: the effects pipeline draws into an off-screen target (no tone mapping there),
      // so the warm-up must be done with that same target bound or it builds variants that are never used.
      const fxOn = fxWant === null ? st.fx : fxWant;      // a quality preset that changes the drawing path waits here for its shaders
      const jobs = [], prev = renderer.getRenderTarget(), target = fxOn && composer ? composer.readBuffer : null;
      renderer.setRenderTarget(target); detail.visible = true;   // the furnishings are hidden in the far overview, and hidden things are skipped
      for (const state of [!lightsLive, lightsLive]) { for (const l of homeLights) l.visible = state; jobs.push(renderer.compileAsync ? renderer.compileAsync(scene, camera) : (renderer.compile(scene, camera), null)); }
      renderer.setRenderTarget(prev);
      for (const l of homeLights) l.visible = lightsLive;
      await Promise.all(jobs);
      // Then draw two real frames with the home lights counted (they are at zero brightness, so the picture is the same).
      // The shadow pass and the ambient-shading pass build their own shaders per light state, and the shadow pass reads
      // the light counts of the frame before it, so it takes two frames for every variant to exist. Paying for them
      // here means the first lamp or TV you switch on has nothing left to build.
      if (fxWant === fxOn) { st.fx = fxOn; fxWant = null; }
      for (const l of homeLights) l.visible = true; detail.visible = true;
      for (let i = 0; i < 2; i++) {
        for (const sp of flat.userData.shadowSpots) sp.shadow.needsUpdate = true; sky.sun.shadow.needsUpdate = true; renderer.shadowMap.needsUpdate = true;
        if (st.fx && composer) composer.render(0.016); else renderer.render(scene, camera);
      }
      for (const l of homeLights) l.visible = lightsLive; IA.dirty = true;
    } catch (e) { /* only a warm-up */ }
    for (const l of homeLights) l.visible = lightsLive;
    if (fxWant !== null && gen === warmGen) { st.fx = fxWant; fxWant = null; }
    warmBusy = false; if (gen === warmGen) warmDue = false; kick(2);
  }
  /* ---------- film mode: a director (js/director.js, loaded with ?film) steps the app on a fixed clock ---------- */
  const film = {
    begin(w, h, shadow = 4096) {
      FILM.on = true; st.auto = false; st.play = false; st.hl = false; setHover(null); orbit.enabled = false; cancelTween(camTween); walk.busy = false; walk.glide = null;
      renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      if (composer) { composer.setPixelRatio(1); composer.setSize(w, h); }
      const sh = sky.sun.shadow; if (sh.mapSize.x !== shadow) { sh.mapSize.set(shadow, shadow); if (sh.map) { sh.map.dispose(); sh.map = null; } } sh.needsUpdate = true; IA.dirty = true;
    },
    // one frame: advance everything by dt seconds, let the director place the camera, draw
    step(dt, pose, draw = true) {
      const now = performance.now();
      tickTweens(dt); t += dt;
      for (const f of ANIM) f(dt, t);
      site.userData.tick(dt);
      if (st.air) air.tick(dt, t);
      if (rain.k > 0.01) { const far = st.mode === 'society' || st.mode === 'tower'; rain.tick(dt, t, camera, far ? 150 : 28, far ? 90 : 17, far ? 3.2 : 0.75); } else rain.lines.visible = false;
      if (st.mode === 'walk') updateWalk(dt);
      if (pose) pose(camera);
      camera.updateMatrixWorld();
      cullLights(); if (draw) updateProbe(now);
      sky.dome.position.copy(camera.position);
      if (IA.dirty) { IA.dirty = false; refreshShadows(); setFills(); probeDirty = true; }
      if (sky.sun.shadow.needsUpdate) renderer.shadowMap.needsUpdate = true;
      if (!draw) return;
      if (st.fx && composer) composer.render(dt); else renderer.render(scene, camera);
    },
    frameShadows, zoneLight, relight, onGround, setBare, gotoRoom, get lift() { return lift; }, get composer() { return composer; }, get t() { return t; },
    probe() { probeDirty = true; }, FILM,
  };
  if (new URLSearchParams(location.search).has('film')) import('./director.js').then(m => m.attach(window.__app, { THREE, FT, FLAT_ORIGIN, ROOMS, GR, IA, BUS, S, F, TOWER, ROOF_Y, SURVEY, surveyPt }));
  function warmSoon(ms = 900) { warmDue = true; warmGen++; clearTimeout(warmT); warmT = setTimeout(warm, ms); }
  warmHook = warmSoon;
  try { if (composer) renderer.setRenderTarget(composer.readBuffer); detail.visible = true; for (const l of homeLights) l.visible = false; renderer.compile(scene, camera); for (const l of homeLights) l.visible = true; renderer.compile(scene, camera); renderer.setRenderTarget(null); } catch (e) { renderer.setRenderTarget(null); }
  setPower('balanced'); SFX.setVolume(+$('#vol').value);
  frame(performance.now());
  // photographic materials and scanned furniture arrive after the first frame and replace the drawn stand-ins
  applyTextures(M, () => { probeDirty = true; IA.dirty = true; kick(30); warmSoon(); });
  const adoptHeavy = () => { scene.traverse(o => { if (o.userData.noAO && !aoHide.includes(o)) aoHide.push(o); }); IA.dirty = true; kick(30); warmSoon(300); };
  site.userData.natureReady.then(adoptHeavy); site.userData.onVehicles = adoptHeavy;
  dress(flat).then(() => { probeDirty = true; kick(30); warmSoon(); }).catch(e => console.warn('models', e));
  await pause();
  $('#loading').classList.add('done'); setTimeout(() => $('#loading')?.remove(), 900);
  window.__app = { fx: { get composer() { return composer; }, get gtao() { return gtao; }, get bloom() { return bloom; }, get outline() { return outline; }, adapt, probeNow: () => { probeDirty = true; probeAt = -1e9; updateProbe(performance.now()); } }, film, orbit, blocked, settle: () => { for (let i = 0; i < 80; i++) tickTweens(0.05); kick(4); }, SFX, setPower, kick, touch, st, setMode, scene, camera, renderer, flat, site, sky, DEV, setDev, applyTime, slider, walk, WINS, DOORS, air };
}
start().catch(e => { console.error(e); const m = document.querySelector('#loadMsg'); if (m) m.textContent = 'The model could not be built: ' + e.message; });
