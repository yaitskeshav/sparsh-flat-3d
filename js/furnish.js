// Furniture, appliances, decor and switches for flat C-1103. Coordinates in feet (see flat.js).
// Pieces drawn in the prospectus (beds, sofas, TV unit, kitchen platform, fridge, WCs, basins,
// washing machine, balcony chair) sit where the plan shows them; the rest is a proposed interior.
import * as THREE from 'three';
import { FT, Batch, box, rbox, cyl, sph, lathe, grp, bake, tween, lerp, interactive, collider, IA, BUS, rng } from './core.js';
import { CEIL, DEV, device, setDev, toggleDev, devListeners, ANIM } from './flat.js';
import { makeTV } from './tex.js';

export const CURTAINS = {};
export const CLOCK = { set: () => {} };
export const ACS = [];                  // split AC units, for the cool-air streams

export function furnish(flat, M) {
  const U = flat.userData, ceil = U.ceil, H = CEIL, r = rng(4321), PI = Math.PI;
  const I = (g, name, hint, click) => interactive(g, { name, hint, click });
  const foot = (x, z, ry, w, d) => { if (Math.abs(Math.sin(ry)) > 0.5) [w, d] = [d, w]; collider(x - w / 2, z - d / 2, x + w / 2, z + d / 2); };
  const legs4 = (g, mat, w, d, h, rr = 0.06, inset = 0.2) => { for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, mat, rr, rr * 0.8, h, sx * (w / 2 - inset), 0, sz * (d / 2 - inset), 10); };
  const shadeMat = (dev, peak = 1.8) => { const m = M.S({ color: '#f3e7d2', emissive: '#ffcf8f', emissiveIntensity: 0, side: THREE.DoubleSide, roughness: 0.9 }); U.light(dev, k => { m.emissiveIntensity = peak * k; }); return m; };
  const toggler = id => () => toggleDev(id);
  const onoff = id => () => DEV[id].on ? 'Click to switch off' : 'Click to switch on';
  // A switched-on screen is drawn by a separate unlit layer just in front of the dark glass. The glass alone would mirror
  // the lamp that stands in for the screen's own glow, leaving a white hot-spot in the middle of the picture.
  const picture = (glass, tex, dev, gain = 1.35) => {
    const m = new THREE.MeshBasicMaterial({ map: tex, color: 0x000000 }), on = new THREE.Mesh(glass.geometry, m);
    on.position.copy(glass.position); on.rotation.copy(glass.rotation); on.translateZ(0.004); on.visible = false; on.userData.keep = true; glass.parent.add(on);
    dev.fx.push(k => { on.visible = k > 0.02; m.color.setScalar(gain * k); });
  };
  const ftin = v => { const t = Math.round(v * 12); return `${Math.floor(t / 12)}'${t % 12}"`; };
  // click handler that eases something between shut (0) and open (1)
  const opener = (st, apply, obj, dur = 0.55, ev = 'wardrobe') => () => { st.open = !st.open; const k0 = st.k, k1 = st.open ? 1 : 0; tween({ dur, update: tt => { st.k = lerp(k0, k1, tt); apply(st.k); IA.dirty = true; } }); BUS.emit(ev, { obj, open: st.open }); };
  // a drawer: front on local z = 0 facing +z, box behind it, pulling out along +z. fill(group, inner width, inner depth) puts things inside
  function mkDrawer(x, y, z, ry, w, h, depth, name, fill, front, { travel = 1.25, pull = M.brass, liner = null } = {}) {
    const root = grp(flat, x, y, z, ry), s = grp(root), Wm = M.whiteLam; root.userData.keep = true;
    box(s, front, w - 0.03, h, 0.06, 0, 0, -0.03); if (pull) box(s, pull, Math.min(0.9, w * 0.5), 0.03, 0.035, 0, h - 0.14, 0.015);
    const bh = Math.max(0.2, h - 0.3);
    box(s, liner || Wm, w - 0.2, 0.04, depth, 0, 0.06, -0.06 - depth / 2); box(s, Wm, w - 0.2, bh, 0.04, 0, 0.06, -0.08 - depth);
    for (const sx of [-1, 1]) box(s, Wm, 0.04, bh, depth, sx * (w / 2 - 0.12), 0.06, -0.06 - depth / 2);
    if (fill) fill(grp(s, 0, 0.1, -0.06 - depth / 2), w - 0.3, depth - 0.1);
    const st = { open: false, k: 0 };
    interactive(root, { name, hint: () => st.open ? 'Click to push shut' : 'Click to pull open', click: opener(st, k => { s.position.z = travel * k; }, root) });
    return root;
  }
  // a hinged door: closed, the leaf lies in the local xy-plane facing +z. hinge 'l' or 'r' as you face it, or 'b' for a drop-down flap
  function mkDoor(x, y, z, ry, w, h, mat, name, { hinge = 'l', t = 0.06, ang = 1.7, deco, hint, dur = 0.6 } = {}) {
    const base = grp(flat, x, y, z, ry), s = hinge === 'r' ? -1 : 1, piv = grp(base, hinge === 'b' ? 0 : -s * w / 2, 0, 0); base.userData.keep = true;
    const leaf = box(piv, mat, w - 0.02, h, t, hinge === 'b' ? 0 : s * w / 2, 0, -t / 2); if (mat.transparent) leaf.castShadow = false;
    if (deco) deco(piv, hinge === 'b' ? 0 : s * w / 2);
    const st = { open: false, k: 0 };
    interactive(base, { name, hint: () => st.open ? 'Click to close' : (hint || 'Click to open'), click: opener(st, k => { if (hinge === 'b') piv.rotation.x = 1.5 * k; else piv.rotation.y = -s * ang * k; }, base, dur) });
    return base;
  }
  const stack = (c, mat, n, r, x, z) => { for (let i = 0; i < n; i++) cyl(c, mat, r, r * 0.6, 0.05, x, i * 0.048, z, 20); };
  const tumblers = (c, n, x, z, dx) => { for (let i = 0; i < n; i++) cyl(c, M.glassCab, 0.1, 0.08, 0.32, x + i * dx, 0, z, 10); };

  for (const [r, n] of [['toiN', 'Attached toilet exhaust fan'], ['toiS', 'Master toilet exhaust fan'], ['toiC', 'Common toilet exhaust fan']]) device('exh.' + r, n, r, 'exhaust');

  /* ---------- generic pieces ---------- */
  function sofa(x, z, ry, w, d, name, cush) {
    const g = grp(flat, x, 0, z, ry), m = M.sofa, n = 3, sw = (w - 1.0) / n;
    legs4(g, M.oak, w, d, 0.4, 0.07, 0.25);
    rbox(g, m, w, 0.6, d, 0, 0.38, 0, 0.12);
    for (const s of [-1, 1]) rbox(g, m, 0.5, 1.35, d, s * (w / 2 - 0.25), 0.4, 0, 0.16);
    rbox(g, m, w - 0.9, 1.75, 0.55, 0, 0.8, -d / 2 + 0.28, 0.18);
    for (let i = 0; i < n; i++) {
      const cx = -w / 2 + 0.5 + sw * (i + 0.5);
      rbox(g, m, sw - 0.05, 0.45, d - 0.8, cx, 0.95, 0.3, 0.14);
      rbox(g, m, sw - 0.1, 1.15, 0.5, cx, 1.4, -d / 2 + 0.78, 0.2).rotation.x = -0.16;
    }
    for (const [cx, mat, rot] of cush) rbox(g, mat, 1.25, 1.25, 0.42, cx, 1.42, -d / 2 + 1.2, 0.2).rotation.set(-0.3, rot || 0, 0.06);
    bake(g); I(g, name, 'Moved off the prospectus position so the way to the balcony stays clear'); foot(x, z, ry, w, d);
  }
  // L-shaped sofa built in place (feet): main run along the south facing the TV, chaise return along the west wall
  function sofaL() {
    const g = grp(flat), m = M.sofa, X0 = 10.95, X1 = 17.4, ZB = 24.3, ZF = 21.3, ZN = 18.2, XF = 13.95, bk = 0.75, sy = 0.95, sh = 0.5;
    const cush = (x0, x1, z0, z1, y, h, rad = 0.13) => rbox(g, m, x1 - x0 - 0.04, h, z1 - z0 - 0.04, (x0 + x1) / 2, y, (z0 + z1) / 2, rad, 4);
    // slim black legs and a low plinth
    for (const [x, z] of [[X0 + 0.3, ZN + 0.3], [XF - 0.3, ZN + 0.3], [X0 + 0.3, ZB - 0.3], [X1 - 0.3, ZB - 0.3], [X1 - 0.3, ZF + 0.3], [XF - 0.3, ZF + 0.3]]) cyl(g, M.black, 0.05, 0.04, 0.45, x, 0, z, 10);
    rbox(g, m, X1 - X0, 0.5, ZB - ZF, (X0 + X1) / 2, 0.45, (ZF + ZB) / 2, 0.08, 3); rbox(g, m, XF - X0, 0.5, ZF - ZN + 0.2, (X0 + XF) / 2, 0.45, (ZN + ZF) / 2 + 0.1, 0.08, 3);
    // back frames and the one arm, at the east end
    rbox(g, m, X1 - X0, 1.55, bk - 0.25, (X0 + X1) / 2, sy, ZB - (bk - 0.25) / 2, 0.14, 4); rbox(g, m, bk - 0.25, 1.55, ZB - ZN, X0 + (bk - 0.25) / 2, sy, (ZN + ZB) / 2, 0.14, 4);
    rbox(g, m, 0.55, 1.1, ZB - ZF - 0.05, X1 - 0.275, sy, (ZF + ZB) / 2, 0.18, 4);
    // seat cushions: chaise, corner, two seats
    cush(X0 + bk - 0.2, XF, ZN, ZF, sy, sh); cush(X0 + bk - 0.2, XF, ZF, ZB - bk + 0.2, sy, sh);
    const sw = (X1 - 0.55 - XF) / 2; for (let i = 0; i < 2; i++) cush(XF + i * sw, XF + (i + 1) * sw, ZF, ZB - bk + 0.2, sy, sh);
    // back cushions, leaning a little
    for (let i = 0; i < 3; i++) { const x0 = [X0 + bk - 0.1, XF, XF + sw][i], x1 = [XF, XF + sw, X1 - 0.55][i]; rbox(g, m, x1 - x0 - 0.06, 1.2, 0.5, (x0 + x1) / 2, sy + sh - 0.05, ZB - bk + 0.05, 0.2, 4).rotation.x = 0.14; }
    for (let i = 0; i < 2; i++) { const z0 = ZN + 0.05 + i * (ZF - ZN) / 2; rbox(g, m, 0.5, 1.2, (ZF - ZN) / 2 - 0.06, X0 + bk - 0.05, sy + sh - 0.05, z0 + (ZF - ZN) / 4, 0.2, 4).rotation.z = -0.14; }
    // loose cushions and a throw over the chaise
    for (const [x, z, mat, ry, big] of [[14.7, 23.2, M.cushTerra, 0.25, 1], [16.25, 23.25, M.cushTeal, -0.2, 1], [12.45, 22.9, M.cushCream, 0.8, 1.1], [11.95, 19.0, M.cushMustard, 1.45, 0.95], [13.1, 23.3, M.cushSage, 0.4, 0.85]])
      rbox(g, mat, 1.2 * big, 1.2 * big, 0.38, x, sy + sh + 0.02, z, 0.18, 4).rotation.set(-0.32, ry, 0.05, 'YXZ');
    rbox(g, M.throwTerra, 1.7, 0.06, 2.1, 12.9, sy + sh + 0.005, 19.4, 0.03, 2).rotation.y = 0.12; rbox(g, M.throwTerra, 1.7, 0.75, 0.06, 12.92, sy - 0.2, 18.17, 0.03, 2).rotation.y = 0.12;
    bake(g); I(g, 'L-shaped sofa', 'Corner sofa with a chaise, its back to the balcony slider; walk past its east arm to reach the balcony');
    collider(X0 - 0.05, ZF - 0.05, X1 + 0.05, ZB + 0.05); collider(X0 - 0.05, ZN - 0.05, XF + 0.05, ZF);
  }


  /* ---------- master bedroom work corner: motorised sit-stand desk, monitor, laptop, ergonomic chair ---------- */
  function workCorner() {
    const cx = 32.0, TW = 3.6, TD = 1.6, cz = 20.7 - TD / 2, SIT = 2.38, STAND = 3.72,           // kept short and shallow so the way past the bed to the balcony stays open
     wood = M.walnut, blk = M.blackMatte, alu = M.S({ color: '#c9ccd0', metalness: 0.9, roughness: 0.32, envMapIntensity: 0.9 });
    const dl = device('bedSE.desk', 'Desk lights', 'bedSE'), gm = U.glow(dl, '#ffe2b8', 5); U.point(dl, cx, 4.5, cz - 0.3, 9, 3.0, '#ffe6c4');
    const scr = device('workstation', 'Monitor and laptop', 'bedSE', 'screen');
    // wallpaper shared by both screens: a soft dune gradient with a dock
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 288; const x = cv.getContext('2d'), gr = x.createLinearGradient(0, 0, 512, 288);
    gr.addColorStop(0, '#1b2a55'); gr.addColorStop(0.45, '#7b4a8c'); gr.addColorStop(0.75, '#e2876a'); gr.addColorStop(1, '#f7c98b'); x.fillStyle = gr; x.fillRect(0, 0, 512, 288);
    for (let i = 0; i < 4; i++) { x.fillStyle = `rgba(${20 + i * 14},${18 + i * 10},${48 + i * 12},${0.34 + i * 0.1})`; x.beginPath(); x.moveTo(0, 288); for (let px = 0; px <= 512; px += 16) x.lineTo(px, 210 - i * 26 + Math.sin(px * 0.012 + i * 1.7) * (26 - i * 4) + i * 34); x.lineTo(512, 288); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,0.22)'; x.beginPath(); x.roundRect(156, 258, 200, 22, 8); x.fill(); for (let i = 0; i < 8; i++) { x.fillStyle = ['#5ac8fa', '#ffcc00', '#ff5e57', '#34c759', '#af52de', '#ff9f0a', '#e5e5ea', '#0a84ff'][i]; x.beginPath(); x.roundRect(164 + i * 23.5, 261, 16, 16, 4); x.fill(); }
    x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(0, 0, 512, 10); x.fillStyle = 'rgba(20,20,30,0.75)'; x.font = '600 8px sans-serif'; x.fillText('Finder   File   Edit   View   Go   Window   Help', 16, 8);
    const wall = new THREE.CanvasTexture(cv); wall.colorSpace = THREE.SRGBColorSpace; wall.anisotropy = 4;
    const sm = new THREE.MeshStandardMaterial({ color: '#06070a', roughness: 0.16, metalness: 0.3, envMapIntensity: 0.6, emissive: '#ffffff', emissiveMap: wall, emissiveIntensity: 0 });
    const screenL = U.point(scr, cx, 4.0, cz - 0.6, 6, 1.6, '#c8b4ff');

    // fixed base: two T-feet and the outer stage of each lifting column
    const base = grp(flat);
    for (const sx of [-1, 1]) { rbox(base, blk, 0.26, 0.09, 1.5, cx + sx * 1.35, 0, cz, 0.03, 2); box(base, blk, 0.27, 1.72, 0.2, cx + sx * 1.35, 0.09, cz); }
    bake(base);
    // everything that rides up and down with the top
    const rise = grp(flat, cx, SIT, cz); rise.userData.keep = true;
    for (const sx of [-1, 1]) { box(rise, alu, 0.2, 2.1, 0.14, sx * 1.35, -2.18, 0); box(rise, blk, 0.3, 0.07, 1.3, sx * 1.35, -0.15, 0); }
    box(rise, blk, 2.7, 0.07, 0.14, 0, -0.15, 0.3); box(rise, blk, 2.4, 0.18, 0.32, 0, -0.35, 0.56);                                        // crossbar and cable tray
    rbox(rise, wood, TW, 0.1, TD, 0, -0.1, 0, 0.035, 3);
    const pad = grp(rise, 1.2, -0.19, -TD / 2 + 0.06); box(pad, blk, 0.6, 0.09, 0.14, 0, 0, 0); box(pad, new THREE.MeshBasicMaterial({ color: '#7fe3ff' }), 0.18, 0.045, 0.01, -0.16, 0.022, -0.072); for (let i = 0; i < 3; i++) box(pad, M.steel, 0.07, 0.045, 0.01, 0.02 + i * 0.1, 0.022, -0.072);
    const strip = box(rise, gm, TW - 0.5, 0.025, 0.03, 0, -0.13, TD / 2 - 0.05); strip.castShadow = false;                                // glow along the back edge
    box(rise, M.S({ color: '#2b2e33', roughness: 0.95 }), 2.5, 0.012, 0.84, 0.1, 0, -0.34).castShadow = false;                            // felt desk mat
    // 27-inch monitor on a slim stand, screen toward the chair (north)
    const mon = grp(rise, 0.25, 0, 0.36); box(mon, alu, 0.75, 0.03, 0.55, 0, 0, 0.08); cyl(mon, alu, 0.05, 0.05, 0.85, 0, 0.03, 0.14, 12);
    rbox(mon, blk, 2.02, 1.18, 0.07, 0, 0.55, 0.02, 0.02, 2); const ms = new THREE.Mesh(new THREE.PlaneGeometry(1.96, 1.1), sm); ms.position.set(0, 1.14, -0.016); ms.rotation.y = PI; mon.add(ms); picture(ms, wall, scr, 1.2);
    cyl(mon, blk, 0.035, 0.035, 1.5, 0, 0, 0, 10).rotation.z = PI / 2; mon.children[mon.children.length - 1].position.set(0, 1.78, -0.06); box(mon, gm, 1.4, 0.012, 0.03, 0, 1.745, -0.07).castShadow = false;   // monitor light bar
    interactive(mon, { name: '27-inch monitor', hint: () => scr.on ? 'On · click to sleep' : 'Click to wake the screens', click: toggler('workstation') });
    // laptop on a stand, lid open, angled toward the chair
    const lap = grp(rise, -1.2, 0, 0.3, -0.42); for (const sx of [-1, 1]) { box(lap, alu, 0.05, 0.03, 0.7, sx * 0.38, 0, 0); const leg = box(lap, alu, 0.05, 0.42, 0.04, sx * 0.38, 0, 0.3); leg.rotation.x = -0.25; }
    const deck = grp(lap, 0, 0.36, 0.02); deck.rotation.x = 0.2; rbox(deck, alu, 1.02, 0.045, 0.72, 0, 0, 0, 0.015, 2); box(deck, M.S({ color: '#17181b', roughness: 0.7 }), 0.9, 0.006, 0.36, 0, 0.045, 0.08); box(deck, M.S({ color: '#b9bcc0', roughness: 0.4, metalness: 0.6 }), 0.36, 0.004, 0.22, 0, 0.046, -0.22);
    const lid = grp(deck, 0, 0.045, 0.36); lid.rotation.x = -0.3; rbox(lid, alu, 1.02, 0.7, 0.025, 0, 0, 0, 0.012, 2); const ls = new THREE.Mesh(new THREE.PlaneGeometry(0.95, 0.6), sm); ls.position.set(0, 0.36, -0.014); ls.rotation.y = PI; lid.add(ls); picture(ls, wall, scr, 1.2);
    interactive(lap, { name: 'MacBook on a stand', hint: () => scr.on ? 'On · click to sleep' : 'Click to wake the screens', click: toggler('workstation') });
    // keyboard, mouse, mug, notebook, small plant
    rbox(rise, alu, 0.95, 0.03, 0.36, 0.1, 0.012, -0.42, 0.012, 2); box(rise, M.S({ color: '#f2f2f0', roughness: 0.5 }), 0.86, 0.008, 0.28, 0.1, 0.042, -0.42);
    const mouse = sph(rise, M.S({ color: '#f4f4f2', roughness: 0.35 }), 0.11, 0.95, 0.03, -0.42, 0.8, 0.42, 1.3, 14);
    cyl(rise, M.ceramic, 0.12, 0.1, 0.3, 1.45, 0, -0.2, 16); rbox(rise, M.cushTerra, 0.5, 0.05, 0.62, -0.78, 0, -0.5, 0.01, 1).rotation.y = 0.2; cyl(rise, blk, 0.012, 0.012, 0.45, -0.78, 0.06, -0.5, 6).rotation.x = PI / 2;
    cyl(rise, M.potWhite, 0.16, 0.12, 0.26, 1.5, 0, 0.55, 14); for (let i = 0; i < 7; i++) { const lf = sph(rise, i % 2 ? M.leaf : M.leafDark, 0.09, 1.5 + Math.cos(i * 0.9) * 0.1, 0.3 + (i % 3) * 0.07, 0.55 + Math.sin(i * 0.9) * 0.1, 1, 1.7, 1, 8); lf.rotation.z = Math.cos(i) * 0.5; }
    const hs = grp(rise, -1.5, 0, -0.55); cyl(hs, blk, 0.2, 0.22, 0.03, 0, 0, 0, 16); cyl(hs, blk, 0.025, 0.025, 0.85, 0, 0.03, 0, 8);                      // headphone stand
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.035, 8, 20, PI), blk); band.position.set(0, 0.86, 0); hs.add(band); for (const sx of [-1, 1]) { const cup = cyl(hs, blk, 0.16, 0.16, 0.1, 0, 0, 0, 16); cup.rotation.z = PI / 2; cup.position.set(sx * 0.3, 0.78, 0); }
    const st = { open: false, k: 0 }, lift = opener(st, k => { rise.position.y = lerp(SIT, STAND, k); }, rise, 2.6, 'motor');
    interactive(rise, { name: 'Motorised sit-stand desk', hint: () => st.open ? `Standing height ${ftin(STAND)} · click to lower` : `Sitting height ${ftin(SIT)} · click to raise`, click: () => { lift(); setTimeout(() => BUS.emit('motor', { obj: rise, open: false, done: true }), 2700); } });
    collider(cx - TW / 2 - 0.05, cz - TD / 2 - 0.05, cx + TW / 2 + 0.05, 20.77);
    // on the wall: an oak shelf with a glow under it, books, a plant and two prints
    const w = grp(flat); rbox(w, M.oak, 3.6, 0.1, 0.68, cx, 5.55, 20.42, 0.03, 1); booksUp(w, cx - 1.5, 5.65, 20.42, 7); cyl(w, M.potTerra, 0.2, 0.15, 0.3, cx + 1.3, 5.65, 20.42, 14); for (let i = 0; i < 8; i++) sph(w, i % 2 ? M.leaf : M.leafDark, 0.13, cx + 1.3 + Math.cos(i * 0.8) * 0.16, 6.0 + (i % 3) * 0.12, 20.42 + Math.sin(i * 0.8) * 0.12, 1, 1.5, 1, 8);
    rbox(w, blk, 0.5, 0.62, 0.42, cx + 0.45, 5.65, 20.45, 0.06, 2); cyl(w, M.S({ color: '#3a3d42', roughness: 0.6 }), 0.17, 0.17, 0.02, cx + 0.45, 5.86, 20.23, 20).rotation.x = PI / 2;                      // small speaker
    bake(w); I(w, 'Desk shelf');
    const ss = box(flat, gm, 3.3, 0.025, 0.03, cx, 5.52, 20.2); ss.castShadow = false;
    frame(cx - 0.95, 4.35, 20.74, PI, 1.1, 1.5, M.art[4], 'Framed print', M.oak); frame(30.1, 4.4, 19.6, PI / 2, 1.2, 1.6, M.art[5], 'Framed print', M.black);
    // ergonomic task chair: five-star base on castors, gas lift, mesh seat and back, lumbar pad, headrest, arms
    const c = grp(flat, cx - 0.3, 0, 18.55, 0.14),                                                     // tucked in to the desk, clear of the walkway
      mesh = M.S({ color: '#202327', roughness: 0.92 }), shell = M.S({ color: '#111214', roughness: 0.55, metalness: 0.2 });
    for (let i = 0; i < 5; i++) { const a = i * 1.2566 + 0.3, lg = box(c, shell, 1.05, 0.08, 0.13, Math.cos(a) * 0.52, 0.2, Math.sin(a) * 0.52); lg.rotation.y = -a; lg.rotation.z = 0; sph(c, shell, 0.1, Math.cos(a) * 1.02, 0.1, Math.sin(a) * 1.02, 1, 1, 1, 10); }
    cyl(c, alu, 0.07, 0.07, 1.0, 0, 0.26, 0, 12); cyl(c, shell, 0.11, 0.11, 0.35, 0, 0.26, 0, 12); box(c, shell, 0.7, 0.14, 0.8, 0, 1.24, 0);
    rbox(c, mesh, 1.55, 0.2, 1.5, 0, 1.38, 0.05, 0.09, 3);
    box(c, shell, 0.16, 1.5, 0.1, 0, 1.3, -0.78).rotation.x = -0.1;                                                                              // spine
    for (let i = 0; i < 5; i++) { const a = (i - 2) * 0.2, pnl = rbox(c, mesh, 0.36, 1.85, 0.06, Math.sin(a) * 1.7, 1.75, -0.95 + (1 - Math.cos(a)) * 1.7, 0.03, 2); pnl.rotation.set(-0.12, -a, 0, 'YXZ'); }
    rbox(c, M.S({ color: '#33373d', roughness: 0.9 }), 1.2, 0.5, 0.1, 0, 2.1, -0.84, 0.05, 2).rotation.x = -0.1; rbox(c, mesh, 0.95, 0.46, 0.14, 0, 3.72, -1.08, 0.07, 2).rotation.x = -0.05; box(c, shell, 0.1, 0.3, 0.07, 0, 3.5, -1.08);
    for (const sx of [-1, 1]) { box(c, shell, 0.08, 0.75, 0.1, sx * 0.86, 1.4, 0); rbox(c, shell, 0.24, 0.07, 0.95, sx * 0.86, 2.15, 0.08, 0.03, 2); }
    bake(c); I(c, 'Ergonomic task chair', 'Mesh back with lumbar support, headrest and adjustable arms');
  }

  /* ---------- AC outdoor units, each where its pipe run is short and it can be reached for service ---------- */
  function outdoorUnits() {
    const body = M.S({ color: '#e2e2dc', roughness: 0.55, metalness: 0.1, envMapIntensity: 0.8 }), dark = M.S({ color: '#16171a', roughness: 0.8 }), lag = M.S({ color: '#efefec', roughness: 0.8 });
    const unit = (x, y, z, ry, dev, room, where, bracket) => {
      const g = grp(flat, x, y, z, ry), W = 2.75, Hh = 1.85, Dp = 0.95, fx = -0.42, fy = 0.12 + Hh / 2, fz = Dp / 2;     // fan side faces local +z, wall behind
      for (const sx of [-1, 1]) box(g, M.steel, 0.14, 0.12, Dp + 0.2, sx * 0.95, 0, 0);
      rbox(g, body, W, Hh, Dp, 0, 0.12, 0, 0.04, 2); box(g, body, W + 0.05, 0.04, Dp + 0.05, 0, 0.12 + Hh, 0);
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.8, 0.02, 36), dark); disc.rotation.x = PI / 2; disc.position.set(fx, fy, fz + 0.002); g.add(disc);
      for (let i = 1; i <= 5; i++) { const rg = new THREE.Mesh(new THREE.TorusGeometry(0.15 * i, 0.011, 5, 40), body); rg.position.set(fx, fy, fz + 0.045); g.add(rg); }
      for (let i = 0; i < 8; i++) { const sp = box(g, body, 1.55, 0.018, 0.018, 0, 0, 0); sp.position.set(fx, fy, fz + 0.045); sp.rotation.z = i * PI / 8; }
      for (let i = 0; i < 9; i++) box(g, dark, 0.5, 0.02, 0.01, 0.98, 0.42 + i * 0.15, fz + 0.004);                                          // louvres beside the fan
      box(g, M.steel, 0.3, 0.16, 0.012, 1.0, 0.2, fz + 0.004); box(g, body, 0.08, 0.6, 0.5, W / 2 + 0.04, 0.3, -0.1);                       // rating plate, valve cover
      for (const [r, dy] of [[0.05, 0.62], [0.035, 0.48]]) { const tube = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(W / 2 + 0.06, dy, -0.1), new THREE.Vector3(W / 2 + 0.26, dy + 0.1, -0.2), new THREE.Vector3(W / 2 + 0.26, dy + 0.5, -Dp / 2 - 0.18)]), 12, r, 8), lag); g.add(tube); }
      if (bracket) for (const sx of [-1, 1]) { box(g, M.steel, 0.1, 0.1, Dp + 0.5, sx * 0.95, -0.1, -0.2); const br = box(g, M.steel, 0.08, 1.2, 0.08, sx * 0.95, -1.0, -0.5); br.rotation.x = -0.75; }
      const fan = grp(g, fx, fy, fz + 0.02); fan.userData.keep = true; cyl(fan, body, 0.14, 0.14, 0.04, 0, 0, 0, 12).rotation.x = PI / 2; for (let i = 0; i < 3; i++) { const bl = box(fan, M.S({ color: '#c9c9c3', roughness: 0.6 }), 0.62, 0.26, 0.012, 0, 0, 0); bl.position.set(Math.cos(i * 2.094) * 0.4, Math.sin(i * 2.094) * 0.4 - 0.13, 0); bl.rotation.z = i * 2.094; }
      const d = DEV[dev]; ANIM.push(dt => { if (!d.on) return false; fan.rotation.z -= dt * 14; return true; });
      bake(g); interactive(g, { name: `Outdoor unit · ${room} AC`, hint: () => (d.on ? 'Running · ' : '') + where });
    };
    // living room: hung outside the wash-area parapet, with the pipe trunk running along the wash-area wall
    unit(22.9, 0.55, 25.92, 0, 'living.ac', 'living room', 'Bracketed outside the wash-area parapet, reached by leaning over it', true);
    const tr = grp(flat); box(tr, M.plastic, 0.22, 0.2, 2.05, 21.31, 7.8, 23.88); box(tr, M.plastic, 0.22, 5.6, 0.2, 21.31, 2.2, 24.8); box(tr, M.plastic, 0.3, 0.2, 0.2, 21.45, 2.2, 24.95); bake(tr); I(tr, 'AC pipe trunking', 'Refrigerant and drain pipes from the living room AC to its outdoor unit');
    // master bedroom: on a grating in the screened service ledge behind the master toilet
    const led = grp(flat); box(led, dark, 7.3, 0.06, 1.5, 33.8, -0.06, 26.1); for (let i = 0; i < 12; i++) box(led, M.steel, 0.03, 0.02, 1.5, 30.4 + i * 0.62, 0.0, 26.1); bake(led); I(led, 'Service ledge', 'Grated ledge behind the jali screen, outside the master toilet');
    unit(32.4, 0.02, 25.95, 0, 'bedSE.ac', 'master bedroom', 'On the screened service ledge outside the master toilet', false);
    // bedroom 3: hung over its window head, under the slab above
    unit(2.1, 7.6, 25.95, 0, 'bedW.ac', 'bedroom 3', 'Bracketed above the window head, under the balcony slab above', true);
    // bedroom 2: on the north wall in the open duct between the two wings
    unit(32.0, 5.6, -0.62, PI, 'bedNE.ac', 'bedroom 2', 'Bracketed in the duct between the wings, behind the indoor unit', true);
  }

  /* ---------- outside the main door, in the lift lobby: name plate, door surround, toran, bench, planter ---------- */
  function entrance() {
    const g = grp(flat), X = 7.14, lob = DEV.lobby, gm = U.glow(lob, '#ffd9a0', 4.5), HI = '"Noto Sans Devanagari", "Kohinoor Devanagari", "Devanagari Sangam MN", "Nirmala UI", "Mangal", sans-serif';
    // fluted walnut portal round the door, with a brass line and a wash of light under the head
    for (const [z0, z1] of [[4.32, 4.7], [7.85, 8.08]]) { box(g, M.walnut, 0.14, 7.0, z1 - z0, X - 0.07, 0, (z0 + z1) / 2); for (let z = z0 + 0.05; z < z1 - 0.02; z += 0.1) cyl(g, M.walnut, 0.04, 0.04, 7.0, X - 0.14, 0, z, 8); }
    box(g, M.walnut, 0.14, 0.75, 3.76, X - 0.07, 7.0, 6.2); box(g, M.brass, 0.15, 0.03, 3.16, X - 0.075, 6.985, 6.275);
    const wash = box(flat, gm, 0.05, 0.03, 3.0, X - 0.16, 7.02, 6.275); wash.castShadow = false;
    // name plate: brass Devanagari lettering on dark walnut, lit from behind
    const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 420; const x = cv.getContext('2d'), wd = x.createLinearGradient(0, 0, 1024, 420);
    wd.addColorStop(0, '#3a2a20'); wd.addColorStop(0.5, '#4a3628'); wd.addColorStop(1, '#33241b'); x.fillStyle = wd; x.fillRect(0, 0, 1024, 420);
    for (let i = 0; i < 70; i++) { x.strokeStyle = `rgba(${20 + (i * 37) % 40},${12 + (i * 17) % 24},8,0.25)`; x.lineWidth = 1 + (i % 3); x.beginPath(); const yy = (i * 53) % 420; x.moveTo(0, yy); x.bezierCurveTo(340, yy + 8 - (i % 5) * 4, 680, yy - 10 + (i % 7) * 3, 1024, yy + 4); x.stroke(); }
    const br = x.createLinearGradient(0, 110, 0, 320); br.addColorStop(0, '#f3d9a0'); br.addColorStop(0.5, '#d1a65a'); br.addColorStop(1, '#a87a38');
    x.strokeStyle = br; x.lineWidth = 5; x.strokeRect(26, 26, 972, 368); x.lineWidth = 1.5; x.strokeRect(40, 40, 944, 340);
    x.fillStyle = br; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = 8; x.shadowOffsetY = 4; x.font = `600 190px ${HI}`; x.fillText('झा निवास', 512, 200);
    x.shadowColor = 'transparent'; x.fillRect(402, 330, 220, 3); x.beginPath(); x.arc(512, 331.5, 9, 0, 7); x.fill();
    const nt = new THREE.CanvasTexture(cv); nt.colorSpace = THREE.SRGBColorSpace; nt.anisotropy = 8;
    const PX = 5.3, PZ = 8.08;                                    // on the wall to the right of the door, the one backing the common washroom
    box(g, M.black, 2.36, 1.0, 0.05, PX, 5.5, PZ - 0.045); const halo = box(flat, gm, 2.3, 0.94, 0.03, PX, 5.53, PZ - 0.03); halo.castShadow = false;
    const np = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.9), new THREE.MeshStandardMaterial({ map: nt, roughness: 0.45, metalness: 0.15, envMapIntensity: 0.4 })); np.position.set(PX, 6.0, PZ - 0.085); np.rotation.y = PI; np.userData.keep = true;
    const npg = grp(flat); npg.add(np); I(npg, 'Name plate · झा निवास', 'Jha Niwaas, in brass lettering on walnut');
    // video doorbell on the left pier
    { const db = grp(flat), ledM = new THREE.MeshBasicMaterial({ color: '#7fe3ff' }); db.userData.keep = true;
      box(db, M.black, 0.05, 0.62, 0.24, X - 0.165, 4.2, 4.5); cyl(db, M.screen, 0.06, 0.06, 0.02, X - 0.2, 4.62, 4.5, 14).rotation.z = PI / 2; cyl(db, M.steel, 0.05, 0.05, 0.02, X - 0.2, 4.4, 4.5, 14).rotation.z = PI / 2;
      const led = box(db, ledM, 0.012, 0.03, 0.12, X - 0.195, 4.28, 4.5); led.castShadow = false;
      interactive(db, { name: 'Video doorbell', hint: 'Click to ring', noCard: true, click: () => { BUS.emit('chime', { kind: 'doorbell', obj: db }); tween({ dur: 1.6, update: t => { ledM.color.set(Math.sin(t * 25) > 0 ? '#ffffff' : '#7fe3ff'); }, done: () => ledM.color.set('#7fe3ff') }); } }); }
    // toran over the door: marigolds on a string with mango leaves
    const mar = [M.S({ color: '#f08a1c', roughness: 0.8 }), M.S({ color: '#f6c02a', roughness: 0.8 })], lf = M.S({ color: '#3f7a35', roughness: 0.7, side: THREE.DoubleSide });
    for (let i = 0; i <= 26; i++) { const t = i / 26, z = 4.78 + t * 3.0, y = 6.92 - Math.sin(t * PI) * 0.26; sph(g, mar[i % 2], 0.075, X - 0.2, y, z, 1, 0.85, 1, 8);
      if (i % 3 === 1) { const leaf = box(g, lf, 0.012, 0.34, 0.13, X - 0.2, y - 0.4, z); leaf.rotation.x = (i % 2 ? 0.12 : -0.12); sph(g, mar[(i + 1) % 2], 0.06, X - 0.2, y - 0.46, z, 1, 0.85, 1, 8); } }
    // a shoe bench against the facing wall, a print and two wall lights over it
    const bx0 = 1.7, bz = 6.2; rbox(g, M.walnut, 1.15, 1.35, 3.1, bx0 + 0.6, 0.22, bz, 0.03, 1); for (const z of [bz - 1.3, bz + 1.3]) for (const dx of [0.2, 1.0]) cyl(g, M.black, 0.04, 0.03, 0.22, bx0 + dx, 0, z, 8);
    box(g, M.darkWood, 0.012, 1.25, 0.012, bx0 + 1.18, 0.27, bz); for (const z of [bz - 0.25, bz + 0.25]) box(g, M.brass, 0.03, 0.4, 0.03, bx0 + 1.19, 0.75, z);
    rbox(g, M.cushSage, 1.1, 0.22, 3.0, bx0 + 0.6, 1.57, bz, 0.08, 3); rbox(g, M.cushTerra, 0.9, 0.8, 0.3, bx0 + 0.3, 1.78, bz - 1.0, 0.12, 3).rotation.z = 0.2;
    for (const [z, mat] of [[bz + 1.95, M.black], [bz + 2.3, M.S({ color: '#8a5a3a', roughness: 0.7 })]]) for (const dx of [0, 0.36]) rbox(g, mat, 0.3, 0.2, 0.8, 5.2 + dx, 0, z - 0.6, 0.08, 2).rotation.y = 0.05 * (dx ? 1 : -1);          // two pairs of footwear by the door
    for (const z of [bz - 1.25, bz + 1.25]) { cyl(g, M.brass, 0.05, 0.05, 0.5, bx0 + 0.1, 5.3, z, 10); const sh = box(flat, gm, 0.1, 0.7, 0.16, bx0 + 0.12, 5.2, z); sh.castShadow = false; }
    bake(g); I(g, 'Entrance', 'Walnut door surround, marigold toran, video doorbell and a shoe bench');
    frame(bx0 + 0.04, 5.6, bz, PI / 2, 1.7, 2.2, M.art[6], 'Lotus line print', M.oak);
    collider(bx0, bz - 1.6, bx0 + 1.2, bz + 1.6);
    plant(6.45, 3.3, 'snake', 0.8, M.potChar);
    // coir doormat with a welcome in Hindi
    const mc = document.createElement('canvas'); mc.width = 512; mc.height = 320; const m2 = mc.getContext('2d'); m2.fillStyle = '#b08a55'; m2.fillRect(0, 0, 512, 320);
    for (let i = 0; i < 5200; i++) { const v = 120 + (i * 7919) % 90; m2.fillStyle = `rgba(${v},${v * 0.76 | 0},${v * 0.44 | 0},0.55)`; m2.fillRect((i * 131) % 512, (i * 977) % 320, 2, 1 + (i % 3)); }
    m2.strokeStyle = '#3b2a1c'; m2.lineWidth = 10; m2.strokeRect(16, 16, 480, 288); m2.fillStyle = '#2f2118'; m2.textAlign = 'center'; m2.textBaseline = 'middle'; m2.font = `700 110px ${HI}`; m2.fillText('स्वागतम्', 256, 165);
    const mt = new THREE.CanvasTexture(mc); mt.colorSpace = THREE.SRGBColorSpace; mt.anisotropy = 8;
    const mg = new THREE.PlaneGeometry(2.7, 1.7); mg.rotateX(-PI / 2); mg.rotateY(-PI / 2); const mat = new THREE.Mesh(mg, new THREE.MeshStandardMaterial({ map: mt, roughness: 1 })); mat.position.set(6.0, 0.062, 6.28); mat.receiveShadow = true; mat.userData.keep = true;
    const mtg = grp(flat); mtg.add(mat); I(mtg, 'Coir doormat', 'स्वागतम् · welcome');
  }

  /* ---------- a curtain on a ceiling track that screens the kitchen from the sofa ---------- */
  function divider() {
    const X = 21.0, z0 = 13.5, z1 = 18.9, L = z1 - z0, hh = 8.7, g = grp(flat), st = { open: true, k: 1 };
    const cloth = M.S({ color: '#d6cfc0', roughness: 0.95, side: THREE.DoubleSide, envMapIntensity: 0.1 });
    box(g, M.black, 0.09, 0.06, L + 0.3, X, 8.9, (z0 + z1) / 2); for (const z of [z0 + 0.4, (z0 + z1) / 2, z1 - 0.4]) box(g, M.black, 0.03, 0.54, 0.03, X, 8.96, z);                 // slim track hung from the ceiling
    const geo = new THREE.PlaneGeometry(L + 0.1, hh, 64, 1), pos = geo.attributes.position; for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 8.5) * 0.12);
    geo.translate((L + 0.1) / 2, hh / 2, 0); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, cloth); m.castShadow = true; m.receiveShadow = true; const pg = grp(g, X, 0.14, z1 + 0.02, PI / 2); pg.userData.keep = true; pg.add(m);
    { const g2 = geo.clone(), ix = g2.index.array, nn = g2.attributes.normal.array; for (let i = 0; i < ix.length; i += 3) { const v = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = v; } for (let i = 0; i < nn.length; i++) nn[i] = -nn[i];
      const back = new THREE.Mesh(g2, cloth); back.receiveShadow = true; pg.add(back); }                // a second skin facing the other way, so the cloth is solid from the sofa side too     // stacks against the wall end, draws north
    const apply = k => { st.k = k; pg.scale.x = lerp(1, 0.13, k); IA.dirty = true; }; apply(1);
    interactive(g, { name: 'Kitchen divider curtain', hint: () => st.open ? 'Click to draw it across and screen the kitchen from the sofa' : 'Click to slide it back', click: () => { st.open = !st.open; const k0 = st.k, k1 = st.open ? 1 : 0; tween({ dur: 1.4, update: t => apply(lerp(k0, k1, t)) }); BUS.emit('curtain', { obj: g }); } });
  }

  /* ---------- a full-height home mandir on the living room's west wall, facing east ---------- */
  function mandir() {
    const X0 = 10.84, ZC = 14.26, g = grp(flat, X0, 0, ZC, PI / 2), W = 1.4, lacq = M.S({ color: '#f1ede4', roughness: 0.3, envMapIntensity: 0.3 });   // local +z comes out of the wall
    const lit = device('mandir', 'Mandir lights', 'living'), gm = U.glow(lit, '#ffd9a0', 5), dy = device('mandir.diya', 'Mandir diyas', 'living');
    U.point(lit, X0 + 1.0, 6.4, ZC, 11, 3.4, '#ffdcae'); const dl = U.point(dy, X0 + 1.05, 3.6, ZC, 3.2, 2.6, '#ff9a3c');
    const b = new Batch(FT), wx = lx => lx, B = (mat, x0, x1, y0, y1, z0, z1) => b.box(mat, x0, x1, y0, y1, z0, z1);
    // walnut frame, floor to canopy, and the canopy itself
    for (const sx of [-1, 1]) { B(M.walnut, sx * W - (sx > 0 ? 0.13 : 0), sx * W + (sx > 0 ? 0 : 0.13), 0, 8.7, 0, 1.0); }
    B(M.walnut, -W, W, 8.28, 8.7, 0, 1.25); B(M.brass, -W, W, 8.25, 8.28, 1.22, 1.25);
    // floating base in lacquer on a dark plinth, marble top
    B(M.blackMatte, -W + 0.2, W - 0.2, 0, 0.25, 0.05, 1.1); B(lacq, -W + 0.13, W - 0.13, 0.25, 0.31, 0, 1.3); B(lacq, -W + 0.13, W - 0.13, 2.54, 2.6, 0, 1.3); B(lacq, -W + 0.13, W - 0.13, 0.31, 2.54, 0, 0.06);
    for (const x of [-W + 0.13, -0.03, W - 0.19]) B(lacq, x, x + 0.06, 0.31, 2.54, 0.06, 1.3);
    B(M.marble, -W + 0.05, W - 0.05, 2.6, 2.7, 0, 1.36);
    // two marble steps for the idols
    B(M.marble, -0.98, 0.98, 2.7, 3.0, 0.22, 1.08); B(M.marble, -0.62, 0.62, 3.0, 3.3, 0.26, 0.86); B(M.brass, -0.98, 0.98, 2.98, 3.0, 1.08, 1.085);
    b.build(g);
    // the back: a backlit onyx panel with a brass jali and Om at its heart
    const cv = document.createElement('canvas'); cv.width = 512; cv.height = 1024; const x = cv.getContext('2d'), og = x.createRadialGradient(256, 430, 30, 256, 430, 620);
    og.addColorStop(0, '#fff3d6'); og.addColorStop(0.45, '#f2d9a8'); og.addColorStop(1, '#c9a46a'); x.fillStyle = og; x.fillRect(0, 0, 512, 1024);
    for (let i = 0; i < 26; i++) { x.strokeStyle = `rgba(150,110,60,${0.05 + (i % 5) * 0.02})`; x.lineWidth = 1 + (i % 4); x.beginPath(); const yy = i * 41; x.moveTo(0, yy); x.bezierCurveTo(170, yy + 40 - (i % 3) * 30, 340, yy - 50 + (i % 5) * 16, 512, yy + 20); x.stroke(); }
    x.strokeStyle = 'rgba(120,84,40,0.85)'; x.lineWidth = 3;                                                     // jali: interlaced circles, left clear round the centre
    for (let r = 0; r < 26; r++) for (let c = 0; c < 13; c++) { const cx = c * 42.7, cy = r * 42.7; if (Math.hypot(cx - 256, cy - 430) < 190) continue; x.beginPath(); x.arc(cx, cy, 30, 0, 6.3); x.stroke(); }
    x.save(); x.translate(256, 430); for (let i = 0; i < 48; i++) { x.rotate(6.2832 / 48); x.strokeStyle = 'rgba(176,128,52,0.9)'; x.lineWidth = i % 2 ? 2 : 4; x.beginPath(); x.moveTo(118, 0); x.lineTo(i % 2 ? 150 : 172, 0); x.stroke(); } x.restore();
    x.strokeStyle = '#a87a32'; x.lineWidth = 6; x.beginPath(); x.arc(256, 430, 112, 0, 6.3); x.stroke();
    x.fillStyle = '#8a5a1c'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = '700 150px "Noto Sans Devanagari", "Kohinoor Devanagari", "Devanagari Sangam MN", "Nirmala UI", "Mangal", sans-serif'; x.fillText('ॐ', 256, 432);
    const jt = new THREE.CanvasTexture(cv); jt.colorSpace = THREE.SRGBColorSpace; jt.anisotropy = 8;
    const jm = new THREE.MeshStandardMaterial({ map: jt, emissive: '#ffffff', emissiveMap: jt, emissiveIntensity: 0.12, roughness: 0.4 }); U.light(lit, k => { jm.emissiveIntensity = 0.12 + 1.15 * k; });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(2 * W - 0.26, 5.55), jm); back.position.set(0, 5.48, 0.04); back.userData.keep = true; g.add(back);
    // light: vertical profiles inside the frame, three spots in the canopy, a line under the base
    for (const sx of [-1, 1]) { const s = box(g, gm, 0.04, 5.4, 0.04, sx * (W - 0.17), 2.8, 0.95); s.castShadow = false; s.userData.keep = true; }
    for (const lx of [-0.8, 0, 0.8]) { const sp = cyl(g, gm, 0.1, 0.1, 0.02, lx, 8.26, 0.7, 16); sp.castShadow = false; sp.userData.keep = true; }
    const ug = box(g, gm, 2.3, 0.02, 0.04, 0, 0.27, 1.05); ug.castShadow = false; ug.userData.keep = true;
    // three brass murtis in a simple, stylised form: lotus base, seated figure, crown
    const murti = (lx, y, lz, s) => { lathe(g, M.brass, [[0, 0], [0.36, 0], [0.4, 0.06], [0.3, 0.14], [0.34, 0.2], [0.26, 0.3], [0.3, 0.52], [0.2, 0.8], [0.1, 0.86], [0.15, 0.95], [0.17, 1.08], [0.12, 1.2], [0.14, 1.26], [0.05, 1.42], [0, 1.46]].map(p => [p[0] * s, p[1] * s]), lx, y, lz, 20);
      const gar = new THREE.Mesh(new THREE.TorusGeometry(0.22 * s, 0.035 * s, 6, 18), M.S({ color: '#f08a1c', roughness: 0.8 })); gar.rotation.x = PI / 2 - 0.5; gar.position.set(lx, y + 0.7 * s, lz + 0.06 * s); g.add(gar); };
    murti(0, 3.3, 0.55, 1.0); murti(-0.78, 3.0, 0.62, 0.62); murti(0.78, 3.0, 0.62, 0.62);
    // pooja thali, kumkum and haldi, incense, flowers
    cyl(g, M.brass, 0.3, 0.26, 0.03, 0, 2.7, 1.12, 22); for (let i = 0; i < 7; i++) sph(g, M.S({ color: i % 2 ? '#f6c02a' : '#d9412b', roughness: 0.8 }), 0.045, Math.cos(i) * 0.16, 2.76, 1.12 + Math.sin(i) * 0.16, 1, 0.7, 1, 8);
    for (const [lx, col] of [[-0.42, '#c81e1e'], [0.42, '#e8b21c']]) { cyl(g, M.brass, 0.08, 0.06, 0.07, lx, 2.7, 1.2, 12); cyl(g, M.S({ color: col, roughness: 0.9 }), 0.065, 0.065, 0.02, lx, 2.76, 1.2, 12); }
    cyl(g, M.brass, 0.07, 0.09, 0.05, -1.0, 2.7, 1.15, 10); for (const d of [-0.03, 0.03]) { const st = cyl(g, M.S({ color: '#5a3d2a', roughness: 0.9 }), 0.008, 0.008, 0.7, -1.0 + d, 2.74, 1.15, 5); st.rotation.z = d * 4; }
    // marigold garland under the canopy
    const mar = [M.S({ color: '#f08a1c', roughness: 0.8 }), M.S({ color: '#f6c02a', roughness: 0.8 })];
    for (let i = 0; i <= 28; i++) { const t = i / 28; sph(g, mar[i % 2], 0.07, -W + 0.2 + t * (2 * W - 0.4), 8.12 - Math.sin(t * PI) * 0.5, 1.12, 1, 0.85, 1, 8); }
    bake(g);
    // diyas: click to light; the flames waver
    const flameM = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.0, 0.6), transparent: true, opacity: 0 }), flames = [];
    const dg = grp(g); dg.userData.keep = true;
    for (const lx of [-0.42, 0.42]) { lathe(dg, M.brass, [[0, 0], [0.12, 0], [0.05, 0.05], [0.05, 0.22], [0.16, 0.3], [0.19, 0.36], [0.17, 0.38], [0, 0.34]], lx, 3.0, 0.98, 14); const fl = sph(dg, flameM, 0.045, lx, 3.44, 0.98, 1, 2.2, 1, 10); fl.castShadow = false; flames.push(fl); }
    let dlBase = 0; dy.fx.push(k => { flameM.opacity = k; dlBase = dl.intensity; });
    ANIM.push((dt, t) => { if (!dy.on) return false; for (let i = 0; i < flames.length; i++) { const w = 1 + 0.18 * Math.sin(t * 11 + i * 2) + 0.08 * Math.sin(t * 23 + i); flames[i].scale.set(1, 2.2 * w, 1); } dl.intensity = dlBase * (0.85 + 0.2 * Math.abs(Math.sin(t * 9)) + 0.06 * Math.sin(t * 31)); return true; });
    interactive(dg, { name: 'Brass diyas', hint: () => dy.on ? 'Lit · click to put them out' : 'Click to light the diyas', click: toggler('mandir.diya') });
    // bells under the canopy: click to ring
    for (const lx of [-0.85, 0, 0.85]) { const bg = grp(g, lx, 8.25, 1.05); bg.userData.keep = true; cyl(bg, M.brass, 0.008, 0.008, 0.5, 0, -0.5, 0, 5); lathe(bg, M.brass, [[0, 0.32], [0.06, 0.3], [0.1, 0.2], [0.14, 0.06], [0.17, 0.02], [0.18, 0], [0, 0]], 0, -0.82, 0, 14); sph(bg, M.brass, 0.03, 0, -0.84, 0, 1, 1, 1, 8);
      interactive(bg, { name: 'Mandir bell', hint: 'Click to ring', noCard: true, click: () => { BUS.emit('chime', { kind: 'bell', obj: bg }); tween({ dur: 1.8, update: t => { bg.rotation.x = Math.sin(t * 22) * 0.35 * (1 - t); } }); } }); }
    interactive(g, { name: 'Mandir', hint: () => lit.on ? 'Lit · click to switch the lights off' : 'Click to switch the lights on', click: toggler('mandir') });
    { // gates: two walnut jali doors with brass bosses, hinged on the frame; open during pooja, closed otherwise
      const gc = document.createElement('canvas'); gc.width = 256; gc.height = 1024; const q = gc.getContext('2d');
      q.clearRect(0, 0, 256, 1024); q.strokeStyle = '#4a3222'; q.lineCap = 'round';
      q.save(); q.beginPath(); q.rect(20, 20, 216, 984); q.clip(); q.lineWidth = 9;                                  // lattice of crossing diagonals
      for (let i = -24; i < 24; i++) { q.beginPath(); q.moveTo(i * 54, 0); q.lineTo(i * 54 + 1024, 1024); q.stroke(); q.beginPath(); q.moveTo(i * 54 + 1024, 0); q.lineTo(i * 54, 1024); q.stroke(); }
      q.restore();
      q.fillStyle = '#4a3222'; q.fillRect(0, 0, 256, 26); q.fillRect(0, 998, 256, 26); q.fillRect(0, 0, 26, 1024); q.fillRect(230, 0, 26, 1024); q.fillRect(0, 300, 256, 22); q.fillRect(0, 700, 256, 22);      // stiles and rails
      for (let i = 0; i < 40; i++) { q.fillStyle = `rgba(${90 + (i * 13) % 40},${60 + (i * 7) % 30},40,0.25)`; q.fillRect(0, (i * 67) % 1024, 256, 2); }                                         // grain on the solid parts only
      q.globalCompositeOperation = 'destination-in'; q.globalCompositeOperation = 'source-over';
      for (const cy of [162, 510, 860]) { q.fillStyle = '#4a3222'; q.beginPath(); q.arc(128, cy, 62, 0, 6.3); q.fill(); const bg = q.createRadialGradient(118, cy - 10, 4, 128, cy, 50); bg.addColorStop(0, '#f6dc98'); bg.addColorStop(1, '#a87a32'); q.fillStyle = bg; q.beginPath(); q.arc(128, cy, 46, 0, 6.3); q.fill();
        q.strokeStyle = '#7a5520'; q.lineWidth = 3; for (let k = 0; k < 8; k++) { q.beginPath(); q.ellipse(128 + Math.cos(k * 0.785) * 20, cy + Math.sin(k * 0.785) * 20, 16, 7, k * 0.785, 0, 6.3); q.stroke(); } q.strokeStyle = '#4a3222'; }
      const gt = new THREE.CanvasTexture(gc); gt.colorSpace = THREE.SRGBColorSpace; gt.anisotropy = 8;
      const gmat = new THREE.MeshStandardMaterial({ map: gt, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.6, envMapIntensity: 0.3 });
      const gates = grp(g), st = { open: true, k: 1 }, leaves = [], GW = 1.27, GH = 4.56, GY = 2.74;
      for (const sx of [-1, 1]) { const piv = grp(gates, sx * GW, GY, 1.03); piv.userData.keep = true; const lf = new THREE.Mesh(new THREE.PlaneGeometry(GW - 0.02, GH), gmat); lf.position.set(-sx * GW / 2, GH / 2, 0); lf.castShadow = true; piv.add(lf);
        cyl(piv, M.brass, 0.03, 0.03, 0.05, -sx * (GW - 0.12), GH * 0.48, 0.03, 10).rotation.x = PI / 2; leaves.push([piv, sx]); }
      const swing = k => { for (const [piv, sx] of leaves) piv.rotation.y = sx * 1.62 * k; }; swing(1);
      interactive(gates, { name: 'Mandir gates', hint: () => st.open ? 'Open · click to close the gates' : 'Closed · click to open the gates', click: opener(st, swing, gates, 1.1) });
    }
    // pooja drawers in the base
    const pooja = (c, w, d) => { for (let i = 0; i < 5; i++) rbox(c, [M.cushTerra, M.cushMustard, M.paper][i % 3], 0.5, 0.07, 0.16, -0.2 * w, i * 0.075, 0.2, 0.02, 1); cyl(c, M.brass, 0.14, 0.1, 0.12, 0.25 * w, 0, 0.25, 14); cyl(c, M.brass, 0.1, 0.1, 0.3, 0.25 * w, 0, -0.3, 12); for (let i = 0; i < 6; i++) cyl(c, M.oak, 0.02, 0.02, 0.5, -0.3 * w + i * 0.06, 0.02, -0.3, 5).rotation.x = PI / 2; };
    for (const [sx, nm] of [[-1, 'incense and matchbox'], [1, 'diyas, wicks and cloth']]) { mkDrawer(X0 + 1.3, 1.44, ZC - sx * 0.655, PI / 2, 1.2, 1.08, 1.1, `Mandir drawer · ${nm}`, pooja, lacq, { travel: 0.95 }); mkDrawer(X0 + 1.3, 0.33, ZC - sx * 0.655, PI / 2, 1.2, 1.08, 1.1, `Mandir drawer · ${sx < 0 ? 'pooja books' : 'spare thalis'}`, pooja, lacq, { travel: 0.95 }); }
    // an aasan to sit on
    const as = grp(flat, X0 + 2.5, 0, ZC); rbox(as, M.S({ color: '#b6452c', roughness: 0.95 }), 1.5, 0.05, 2.0, 0, 0.012, 0, 0.02, 1).castShadow = false; rbox(as, M.S({ color: '#e2b04a', roughness: 0.9 }), 1.3, 0.052, 1.8, 0, 0.013, 0, 0.02, 1).castShadow = false; I(as, 'Aasan', 'A mat to sit on for pooja');
    collider(10.82, ZC - W - 0.05, X0 + 1.4, ZC + W + 0.05);
  }

  /* ---------- bathroom storage: a wall cupboard for towels and napkins, and an open shelf for brushes and bottles ---------- */
  // both face local +z from the wall at (x, z); ry turns them to the wall they hang on
  function bathCupboard(x, y, z, ry, w, h, dev, name) {
    const g = grp(flat, x, y, z, ry), Wm = M.whiteLam, d = 0.52, gm = U.glow(dev, '#fff0d8', 4), cs = Math.cos(ry), sn = Math.sin(ry), at = (lx, lz) => [x + lx * cs + lz * sn, z - lx * sn + lz * cs];
    box(g, Wm, w, 0.05, d, 0, 0, d / 2); box(g, Wm, w, 0.05, d, 0, h - 0.05, d / 2); box(g, Wm, w, h, 0.04, 0, 0, 0.02); for (const sx of [-1, 1]) box(g, M.walnut, 0.05, h, d, sx * (w / 2 - 0.025), 0, d / 2); box(g, Wm, w - 0.1, 0.035, d - 0.08, 0, h * 0.5, d / 2);
    for (let i = 0; i < 4; i++) { const t = cyl(g, [M.towel, M.towelTeal, M.cushCream, M.towel][i], 0.14, 0.14, d - 0.14, 0, 0, 0, 14); t.rotation.x = PI / 2; t.position.set(-w / 2 + 0.28 + (i % 3) * 0.3, 0.2 + (i > 2 ? 0.27 : 0), d / 2); }   // rolled towels
    for (let i = 0; i < 6; i++) rbox(g, [M.towel, M.cushCream, M.towelTeal][i % 3], w * 0.36, 0.07, d - 0.16, (i % 2 ? 0.22 : -0.22) * w, h * 0.5 + 0.04 + Math.floor(i / 2) * 0.075, d / 2, 0.02, 1);                               // folded napkins
    bake(g); I(g, name, 'Towels below, napkins above');
    const strip = box(g, gm, w - 0.1, 0.02, 0.04, 0, -0.03, d - 0.08); strip.castShadow = false; strip.userData.keep = true;                                             // light washing down the wall
    const n = w > 1.5 ? 2 : 1;
    for (let i = 0; i < n; i++) { const dw = w / n, [dx, dz] = at(-w / 2 + dw * (i + 0.5), d); mkDoor(dx, y - 0.012, dz, ry, dw + 0.024, h + 0.024, Wm, `${name} · door${n > 1 ? ' ' + (i + 1) : ''}`, { hinge: n > 1 && i ? 'r' : 'l', t: 0.05, deco: (piv, cx) => { box(piv, M.brass, 0.03, 0.34, 0.03, cx + (n > 1 && i ? -1 : 1) * (dw / 2 - 0.1), h * 0.3, 0.015); } }); }
  }
  function bathShelf(x, y, z, ry, dev, name = 'Toiletries shelf') {
    const g = grp(flat, x, y, z, ry), w = 1.15, h = 0.98, d = 0.36, gm = U.glow(dev, '#fff0d8', 4);
    box(g, M.walnut, w, 0.045, d, 0, 0, d / 2); box(g, M.walnut, w, 0.045, d, 0, h - 0.045, d / 2); for (const sx of [-1, 1]) box(g, M.walnut, 0.045, h, d, sx * (w / 2 - 0.022), 0, d / 2); box(g, M.whiteLam, w - 0.08, h - 0.08, 0.02, 0, 0.04, 0.012); box(g, M.walnut, w - 0.09, 0.03, d - 0.04, 0, h * 0.5, d / 2);
    // lower: tumbler with brushes, toothpaste, a lidded box; upper: shampoo, conditioner, handwash, cotton jar
    cyl(g, M.ceramic, 0.09, 0.08, 0.22, -0.36, 0.045, d / 2, 12); for (const [dx, col] of [[-0.03, '#2f7fd1'], [0.03, '#e2567a']]) { const br = cyl(g, M.S({ color: col, roughness: 0.5 }), 0.012, 0.012, 0.42, -0.36 + dx, 0.07, d / 2, 6); br.rotation.z = -dx * 5; }
    rbox(g, M.S({ color: '#f4f4f0', roughness: 0.4 }), 0.1, 0.1, 0.34, -0.08, 0.045, d / 2, 0.03, 2); rbox(g, M.oak, 0.34, 0.2, 0.24, 0.3, 0.045, d / 2, 0.02, 1); box(g, M.walnut, 0.36, 0.03, 0.26, 0.3, 0.245, d / 2);
    for (const [lx, col, hh] of [[-0.38, '#2c5d57', 0.34], [-0.14, '#e9dcc0', 0.3], [0.1, '#b6452c', 0.26]]) { cyl(g, M.S({ color: col, roughness: 0.35 }), 0.075, 0.075, hh, lx, h * 0.5 + 0.03, d / 2, 14); cyl(g, M.black, 0.02, 0.02, 0.08, lx, h * 0.5 + 0.03 + hh, d / 2, 8); box(g, M.black, 0.1, 0.02, 0.03, lx + 0.03, h * 0.5 + 0.1 + hh, d / 2); }
    cyl(g, M.glassCab, 0.1, 0.1, 0.24, 0.38, h * 0.5 + 0.03, d / 2, 14); cyl(g, M.S({ color: '#fbfaf6', roughness: 1 }), 0.085, 0.085, 0.16, 0.38, h * 0.5 + 0.04, d / 2, 12); cyl(g, M.steel, 0.105, 0.105, 0.03, 0.38, h * 0.5 + 0.27, d / 2, 14);
    bake(g); I(g, name, 'Brushes, toothpaste, shampoo, conditioner and handwash');
    for (const yy of [h - 0.07, h * 0.5 - 0.02]) { const st = box(g, gm, w - 0.12, 0.015, 0.03, 0, yy, 0.05); st.castShadow = false; st.userData.keep = true; }
  }
  function bed(x, z, ry, w, L, name, { frame = M.walnut, head = M.sofaDark, duvet = M.beddingGrey, throwM = M.throwTerra, cush = [] } = {}) {
    const g = grp(flat, x, 0, z, ry);                     // head toward local -z
    legs4(g, M.black, w, L, 0.35, 0.07, 0.3);
    rbox(g, frame, w + 0.1, 0.75, L + 0.08, 0, 0.3, 0, 0.05);
    rbox(g, M.linen, w, 0.8, L, 0, 1.0, 0, 0.14);
    const hw = w + 0.1, n = 6;
    for (let i = 0; i < n; i++) rbox(g, head, hw / n - 0.03, 3.5, 0.2, -hw / 2 + hw / n * (i + 0.5), 0.4, -L / 2 - 0.14, 0.07);
    for (const s of [-1, 1]) rbox(g, M.linen, w / 2 - 0.3, 1.25, 0.45, s * w / 4, 1.85, -L / 2 + 0.55, 0.2).rotation.x = -0.35;
    for (const [cx, mat, sz] of cush) rbox(g, mat, sz || 1.2, (sz || 1.2) * 0.85, 0.4, cx, 1.9, -L / 2 + 1.15, 0.18).rotation.x = -0.5;
    rbox(g, duvet, w + 0.08, 0.32, L * 0.64, 0, 1.72, L * 0.18, 0.14);
    rbox(g, M.linen, w + 0.08, 0.1, 0.9, 0, 2.0, L * 0.18 - L * 0.32 + 0.4, 0.05);
    rbox(g, throwM, w + 0.1, 0.1, 1.4, 0, 2.03, L / 2 - 1.3, 0.05);
    bake(g); I(g, name, 'Mattress size; the frame and headboard add about 3 inches'); g.userData.ia.dim = `${ftin(w)} × ${ftin(L)}`; g.userData.ia.dimCap = 'Mattress · width × length'; foot(x, z + 0, ry, w + 0.1, L + 0.04);
  }
  function nightstand(x, z, ry, mat = M.walnut) {
    const g = grp(flat, x, 0, z, ry);
    legs4(g, M.black, 1.3, 1.3, 0.45, 0.04, 0.12);
    rbox(g, mat, 1.35, 1.15, 1.35, 0, 0.45, 0, 0.04);
    box(g, M.black, 0.5, 0.04, 0.04, 0, 1.25, 0.69); box(g, M.darkWood, 1.25, 0.02, 0.02, 0, 1.02, 0.69);
    bake(g); I(g, 'Bedside table'); foot(x, z, ry, 1.35, 1.35);
  }
  function lamp(x, y, z, id, name, kind = 'table', ry = 0) {
    const d = DEV[id], g = grp(flat, x, y, z, ry), sm = shadeMat(d);
    if (kind === 'table') {
      lathe(g, M.ceramic, [[0, 0], [0.26, 0], [0.3, 0.08], [0.2, 0.3], [0.26, 0.62], [0.12, 0.86], [0.05, 0.9], [0, 0.9]], 0, 0, 0, 20);
      cyl(g, M.brass, 0.03, 0.03, 0.4, 0, 0.9, 0, 8);
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.5, 0.62, 24, 1, true), sm); s.position.y = 1.5; s.userData.keep = true; g.add(s);
    } else if (kind === 'desk') {
      cyl(g, M.black, 0.3, 0.32, 0.06, 0, 0, 0, 20);
      const a = cyl(g, M.black, 0.03, 0.03, 1.5, 0.15, 0, 0, 8); a.rotation.z = -0.2;
      const hd = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.42, 20, 1, true), M.black); hd.position.set(0.58, 1.5, 0); hd.rotation.z = -0.5; g.add(hd);
      const bl = sph(g, sm, 0.11, 0.6, 1.45, 0, 1, 1, 1, 10); bl.userData.keep = true; bl.castShadow = false;
    } else if (kind === 'floor') {
      cyl(g, M.black, 0.6, 0.62, 0.08, 0, 0, 0, 24);
      const curve = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0.05, 3.5, 0.05), new THREE.Vector3(0.6, 5.6, 0.4), new THREE.Vector3(1.6, 6.1, 1.0), new THREE.Vector3(2.2, 5.7, 1.35)]);
      const t = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.045, 8), M.brass); t.castShadow = true; g.add(t);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.62, 24, 12, 0, PI * 2, 0, PI / 2), sm); s.position.set(2.2, 5.15, 1.35); s.userData.keep = true; g.add(s);
    }
    bake(g); I(g, name, onoff(id), toggler(id));
  }
  function plant(x, z, kind, s = 1, pot = M.potWhite, y = 0, name) {
    const g = grp(flat, x, y, z); g.scale.setScalar(s);
    const pr = kind === 'small' ? 0.22 : 0.52, ph = kind === 'small' ? 0.32 : 0.95;
    cyl(g, pot, pr, pr * 0.78, ph, 0, 0, 0, 20); cyl(g, M.soil, pr * 0.92, pr * 0.92, 0.03, 0, ph - 0.04, 0, 16);
    if (kind === 'fiddle') {
      const tr = cyl(g, M.trunk, 0.045, 0.06, 3.4, 0, ph, 0, 8); tr.rotation.z = 0.04;
      for (let i = 0; i < 16; i++) { const a = i * 2.4, hh = ph + 1.2 + i * 0.2; const lf = sph(g, i % 3 ? M.leaf : M.leafDark, 0.42, Math.cos(a) * 0.45, hh, Math.sin(a) * 0.45, 1.05, 0.07, 0.68, 10); lf.rotation.set(0.5 * Math.sin(a), -a, 0.55); }
    } else if (kind === 'snake') {
      for (let i = 0; i < 11; i++) { const bl = box(g, i % 2 ? M.leafDark : M.leaf, 0.2, 1.5 + r() * 1.3, 0.03, (r() - 0.5) * 0.5, ph - 0.1, (r() - 0.5) * 0.5); bl.rotation.set((r() - 0.5) * 0.3, r() * PI, (r() - 0.5) * 0.3); }
    } else if (kind === 'monstera') {
      for (let i = 0; i < 9; i++) { const a = i * 0.7 + r(), len = 1.2 + r() * 1.3, tilt = 0.35 + r() * 0.5; const st = cyl(g, M.leaf, 0.022, 0.022, len, 0, ph, 0, 6); st.rotation.set(0, 0, 0); st.position.set(Math.cos(a) * Math.sin(tilt) * len / 2, ph + Math.cos(tilt) * len / 2, Math.sin(a) * Math.sin(tilt) * len / 2); st.rotation.z = -tilt * Math.cos(a); st.rotation.x = tilt * Math.sin(a); const lf = sph(g, i % 2 ? M.leaf : M.leafDark, 0.5, Math.cos(a) * Math.sin(tilt) * len, ph + Math.cos(tilt) * len, Math.sin(a) * Math.sin(tilt) * len, 1, 0.06, 0.85, 10); lf.rotation.set(0.4 * Math.sin(a), -a, 0.5); }
    } else if (kind === 'areca') {
      for (let i = 0; i < 10; i++) { const a = i * 0.63 + r() * 0.3, fr = grp(g, 0, ph, 0, -a); fr.rotation.z = -(0.25 + r() * 0.5); cyl(fr, M.leafLight, 0.02, 0.03, 3.4, 0, 0, 0, 6); for (let k = 0; k < 9; k++) for (const sd of [-1, 1]) { const lf = box(fr, k % 2 ? M.leaf : M.leafLight, 0.75, 0.015, 0.09, sd * 0.36, 1.2 + k * 0.25, 0); lf.rotation.z = sd * 0.75; } }
    } else { for (let i = 0; i < 7; i++) sph(g, i % 2 ? M.leaf : M.leafLight, 0.14 + r() * 0.08, (r() - 0.5) * 0.25, ph + 0.1 + r() * 0.22, (r() - 0.5) * 0.25, 1, 1, 1, 8); }
    if (!y && kind !== 'small') collider(x - 0.55, z - 0.55, x + 0.55, z + 0.55);
    bake(g); I(g, name || ({ fiddle: 'Fiddle-leaf fig', snake: 'Snake plant', monstera: 'Monstera', areca: 'Areca palm', small: 'Table plant' })[kind]);
    return g;
  }
  const books = (g, x, y, z, n, ry = 0) => { let yy = y; const mats = [M.book1, M.book2, M.book3, M.book4]; for (let i = 0; i < n; i++) { const hh = 0.08 + r() * 0.06; const m = box(g, mats[(r() * 4) | 0], 0.75 - r() * 0.15, hh, 0.55 - r() * 0.1, x, yy, z); m.rotation.y = ry + (r() - 0.5) * 0.3; yy += hh; } return yy; };
  const booksUp = (g, x, y, z, n, along = 'x') => { const mats = [M.book1, M.book2, M.book3, M.book4, M.paper]; let p = 0; for (let i = 0; i < n; i++) { const t = 0.07 + r() * 0.07, hh = 0.6 + r() * 0.25; if (along === 'x') box(g, mats[(r() * 5) | 0], t, hh, 0.5, x + p, y, z); else box(g, mats[(r() * 5) | 0], 0.5, hh, t, x, y, z + p); p += t + 0.005; } };
  const vase = (g, x, y, z, mat = M.ceramic, s = 1, stems = true) => {
    const v = lathe(g, mat, [[0, 0], [0.18, 0], [0.26, 0.2], [0.24, 0.5], [0.12, 0.75], [0.1, 0.95], [0.13, 1.0]].map(p => [p[0] * s, p[1] * s]), x, y, z, 18);
    if (stems) for (let i = 0; i < 5; i++) { const a = r() * 6.3, st = cyl(g, M.rattan, 0.012, 0.012, 1.5 * s, x, y + 0.9 * s, z, 5); st.rotation.set(Math.cos(a) * 0.25, 0, Math.sin(a) * 0.25); sph(g, M.rattan, 0.07 * s, x - Math.sin(a) * 0.3 * s, y + 2.35 * s, z + Math.cos(a) * 0.3 * s, 1, 3.2, 1, 6); }
    return v;
  };
  function frame(x, y, z, ry, w, h, art, name = 'Wall art', fm = M.black) {
    const g = grp(flat, x, y, z, ry);                   // hangs on a wall, front toward local +z
    box(g, fm, w, h, 0.09, 0, -h / 2, 0.045); const a = box(g, art, w - 0.16, h - 0.16, 0.02, 0, -h / 2 + 0.08, 0.1); a.castShadow = false;
    bake(g); I(g, name);
  }
  // flush glass touch plate: one square key per circuit, each with a slim indicator bar
  const plateM = M.S({ color: '#17191c', roughness: 0.12, metalness: 0.3, envMapIntensity: 0.9 }), keyM = M.S({ color: '#24272b', roughness: 0.25, metalness: 0.2 });
  function switchPanel(x, y, z, ry, ids) {
    const g = grp(flat, x, y, z, ry), n = ids.length, w = 0.3 * n + 0.14;
    const pl = rbox(g, plateM, w, 0.5, 0.035, 0, -0.25, 0.018, 0.012, 2); pl.userData.keep = true; pl.castShadow = false;
    const rim = box(g, M.brass, w + 0.03, 0.53, 0.012, 0, -0.265, 0.006); rim.userData.keep = true; rim.castShadow = false;
    ids.forEach((id, i) => {
      const d = DEV[id], rg = grp(g, -w / 2 + 0.07 + 0.3 * (i + 0.5), 0, 0.037);
      const key = rbox(rg, keyM, 0.24, 0.36, 0.008, 0, -0.18, 0, 0.003, 1); key.castShadow = false;
      const lm = new THREE.MeshBasicMaterial({ color: '#4a3b22' }), led = box(rg, lm, 0.14, 0.022, 0.006, 0, -0.13, 0.006); led.castShadow = false;
      const sync = () => { lm.color.set(d.on ? '#ffd27a' : '#4a3b22'); };
      sync(); devListeners.add(e => { if (e === d) sync(); });
      interactive(rg, { name: `Switch · ${d.name}`, hint: onoff(id), click: toggler(id) });
    });
  }
  function fan(x, z, id, name, room, drop = 0.9, sc = 1) {
    const d = device(id, name, room, 'fan'), g = grp(ceil, x, H, z); d.obj = g;
    cyl(g, M.whiteLam, 0.22, 0.22, 0.12, 0, -0.12, 0, 16); cyl(g, M.whiteLam, 0.04, 0.04, drop, 0, -drop, 0, 8);
    const rot = grp(g, 0, -drop - 0.24 * sc, 0); rot.userData.keep = true; rot.scale.setScalar(sc);
    cyl(rot, M.whiteLam, 0.36, 0.3, 0.24, 0, 0, 0, 20);
    for (let i = 0; i < 3; i++) { const bl = grp(rot, 0, 0.1, 0, i * 2.0944); const m = rbox(bl, M.oak, 2.1, 0.035, 0.42, 1.3, 0, 0, 0.015, 1); m.rotation.x = 0.12; m.castShadow = false; }
    let sp = 0;
    ANIM.push(dt => { sp += ((d.on ? 1 : 0) - sp) * Math.min(1, dt * 1.3); if (sp > 0.003) { rot.rotation.y -= sp * dt * 15; return true; } return false; });
    interactive(g, { name, hint: () => d.on ? 'Click to stop' : 'Click to run', click: toggler(id) });
  }
  function ac(x, y, z, ry, id, name, room) {
    const d = device(id, name, room, 'ac'), g = grp(flat, x, y, z, ry); d.obj = g; ACS.push({ id, g });
    rbox(g, M.plastic, 2.9, 0.95, 0.72, 0, 0, 0.36, 0.12);
    box(g, M.blackMatte, 2.5, 0.02, 0.5, 0, 0.955, 0.36);
    const flap = grp(g, 0, 0.05, 0.6); flap.userData.keep = true; box(flap, M.plastic, 2.6, 0.03, 0.3, 0, -0.015, 0.1);
    const lm = new THREE.MeshBasicMaterial({ color: '#23262a' }); const led = box(g, lm, 0.3, 0.05, 0.02, 1.0, 0.42, 0.725); led.userData.keep = true; led.castShadow = false;
    d.fx.push(k => { flap.rotation.x = 0.85 * k; lm.color.set(k > 0.5 ? '#7fe3ff' : '#23262a'); });
    bake(g); interactive(g, { name, hint: () => d.on ? 'Cooling · click to switch off' : 'Click to switch on', click: toggler(id) });
  }
  function curtain(id, name, axis, c, s0, s1, mat) {
    const st = { open: true, k: 1 }, g = grp(flat), L = s1 - s0, hh = 8.3, pw = L / 2 + 0.25;
    CURTAINS[id] = st;
    if (axis === 'x') box(g, M.black, L + 0.7, 0.07, 0.07, (s0 + s1) / 2, 8.45, c); else box(g, M.black, 0.07, 0.07, L + 0.7, c, 8.45, (s0 + s1) / 2);
    const panels = [];
    for (const side of [0, 1]) {
      const geo = new THREE.PlaneGeometry(pw, hh, 48, 1), pos = geo.attributes.position;
      for (let i = 0; i < pos.count; i++) pos.setZ(i, Math.sin(pos.getX(i) * 9.5) * 0.11);
      geo.translate(pw / 2, hh / 2, 0); geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true;
      const pg = grp(g); pg.userData.keep = true; pg.add(m);
      if (axis === 'x') { pg.position.set(side ? s1 + 0.15 : s0 - 0.15, 0.12, c); pg.rotation.y = side ? PI : 0; }
      else { pg.position.set(c, 0.12, side ? s1 + 0.15 : s0 - 0.15); pg.rotation.y = side ? PI / 2 : -PI / 2; }
      panels.push(pg);
    }
    const apply = k => { st.k = k; for (const p of panels) p.scale.x = lerp(1, 0.2, k); IA.dirty = true; };
    apply(1);
    st.set = (o, instant) => { st.open = o; const k0 = st.k, k1 = o ? 1 : 0; if (instant) apply(k1); else { tween({ dur: 1.2, update: t => apply(lerp(k0, k1, t)) }); BUS.emit('curtain', { obj: g }); } for (const cb of devListeners) cb(null); };
    interactive(g, { name, hint: () => st.open ? 'Click to draw the curtains' : 'Click to open the curtains', click: () => st.set(!st.open) });
  }
  function wardrobe(px, pz, ry, w, d, name, doorMat) {
    const g = grp(flat, px, 0, pz, ry), hh = 7.9, t = 0.08, b = new Batch(FT), C = M.oakW;   // front on local z=0, body behind
    b.box(C, -w / 2, w / 2, 0, 0.3, -d, -0.14);
    b.box(C, -w / 2, -w / 2 + t, 0.3, hh, -d, -0.14); b.box(C, w / 2 - t, w / 2, 0.3, hh, -d, -0.14);
    b.box(C, -w / 2, w / 2, hh - t, hh, -d, -0.14); b.box(C, -w / 2, w / 2, 0.3, hh, -d, -d + 0.05);
    for (const y of [1.7, 6.3]) b.box(C, -w / 2 + t, w / 2 - t, y, y + 0.06, -d + 0.05, -0.2);
    b.box(doorMat, -w / 2, w / 2, hh, H, -0.2, -0.12);      // loft shutter up to the ceiling
    for (let i = 0; i < 2; i++) b.box(M.sandLam, -w / 2 + t + 0.03, w / 2 - t - 0.03, 0.36 + i * 0.66, 0.96 + i * 0.66, -0.3, -0.24);
    b.build(g);
    const rod = cyl(g, M.steel, 0.04, 0.04, w - 0.25, 0, 0, 0, 8); rod.rotation.z = PI / 2; rod.position.set(0, 5.95, -d / 2);
    const cl = [M.clothA, M.clothB, M.clothC, M.clothD, M.clothE], n = Math.floor((w - 0.6) / 0.3);
    for (let i = 0; i < n; i++) rbox(g, cl[(r() * 5) | 0], 0.17, 2.3 + r() * 1.3, 1.25, -w / 2 + 0.45 + i * 0.3, 0, 0, 0.05).position.set(-w / 2 + 0.45 + i * 0.3, 5.75 - (2.3 + (i % 3) * 0.5) / 2, -d / 2);
    for (let k = 0; k < 3; k++) for (let j = 0; j < 4; j++) rbox(g, cl[(r() * 5) | 0], 0.95, 0.13, 1.1, -w / 2 + 0.75 + k * 1.15, 6.37 + j * 0.135, -d / 2, 0.04);
    bake(g);
    const doors = [];
    for (let i = 0; i < 2; i++) {
      const pg = grp(g, -w / 4 + i * w / 2, 0.05, i ? -0.03 : -0.1); pg.userData.keep = true;
      box(pg, doorMat, w / 2 + 0.05, hh - 0.1, 0.05, 0, 0, 0);
      box(pg, M.black, 0.035, 1.7, 0.03, (i ? -1 : 1) * (w / 4 - 0.14), 2.9, 0.04);
      doors.push(pg);
    }
    const x0 = doors[0].position.x, x1 = doors[1].position.x, kk = [0, 0], want = [0, 0];
    const place = () => { doors[0].position.x = lerp(x0, x1, kk[0] * 0.96); doors[1].position.x = lerp(x1, x0, kk[1] * 0.96); IA.dirty = true; };
    const slideDoor = i => { want[i] = want[i] ? 0 : 1; if (want[i]) want[1 - i] = 0; const from = [...kk]; tween({ dur: 0.9, update: tt => { kk[0] = lerp(from[0], want[0], tt); kk[1] = lerp(from[1], want[1], tt); place(); } }); BUS.emit('wardrobe', { obj: g }); };
    doors.forEach((pg, i) => interactive(pg, { name: `${name} · ${i ? 'right' : 'left'} door`, hint: () => want[i] ? 'Click to slide shut' : 'Click to slide open', click: () => slideDoor(i) }));
    interactive(g, { name, hint: 'Click either door to slide it across the other' });
  }

  /* =====================================================================
     LIVING ROOM
     ===================================================================== */
  { // TV wall on the north side, as drawn in the prospectus
    const g = grp(flat), b = new Batch(FT), zw = 4.44, stone = M.S({ color: '#2b2d31', roughness: 0.5, metalness: 0.05, envMapIntensity: 0.3 }), lacq = M.S({ color: '#ebe6dd', roughness: 0.32, envMapIntensity: 0.3 });
    // left: full-height fluted oak
    b.box(M.oakW, 10.95, 13.3, 0, H - 0.46, zw, zw + 0.06);
    { const fl = new THREE.CylinderGeometry(0.058, 0.058, H - 0.46, 10, 1, true, -PI / 2, PI); fl.rotateY(PI); for (let i = 0; i < 19; i++) b.geo(M.oakW, fl, new THREE.Matrix4().makeTranslation(11.02 + i * 0.123, (H - 0.46) / 2, zw + 0.06)); }
    // the screen wall: one dark stone slab standing off the wall, with fine brass inlays
    b.box(stone, 13.5, 20.5, 0.95, 8.35, zw + 0.04, zw + 0.14);
    b.box(M.brass, 13.5, 20.5, 6.62, 6.64, zw + 0.14, zw + 0.146); b.box(M.brass, 19.62, 19.64, 0.95, 8.35, zw + 0.14, zw + 0.146);
    // a long, low floating console: lacquer drawers, a walnut top that wraps down one end, an open walnut niche
    b.box(lacq, 14.6, 20.45, 1.1, 2.02, zw + 0.14, zw + 1.42); b.box(M.walnutW, 12.3, 20.5, 2.02, 2.09, zw + 0.1, zw + 1.46); b.box(M.walnutW, 20.45, 20.5, 1.1, 2.02, zw + 0.1, zw + 1.46);
    b.box(M.walnutW, 12.3, 14.6, 1.1, 1.16, zw + 0.1, zw + 1.46); b.box(M.walnutW, 12.3, 12.36, 1.16, 2.02, zw + 0.1, zw + 1.46); b.box(M.walnutW, 14.54, 14.6, 1.16, 2.02, zw + 0.1, zw + 1.46); b.box(M.walnutW, 12.36, 14.54, 1.16, 2.02, zw + 0.1, zw + 0.16);
    b.build(g);
    for (const x of [16.55, 18.5]) box(g, M.blackMatte, 0.02, 0.88, 0.02, x, 1.12, zw + 1.42); box(g, M.blackMatte, 5.83, 0.02, 0.02, 17.52, 1.94, zw + 1.42);       // shadow gaps between push-open fronts
    box(g, M.black, 3.4, 0.2, 0.3, 16.75, 2.09, zw + 0.75); box(g, M.S({ color: '#3a3d42', roughness: 0.7 }), 3.3, 0.14, 0.01, 16.75, 2.12, zw + 0.9);                // soundbar
    books(g, 13.0, 1.16, zw + 0.75, 4, 0.2); rbox(g, M.blackMatte, 0.55, 0.62, 0.5, 14.0, 1.16, zw + 0.7, 0.06, 2); cyl(g, M.S({ color: '#3a3d42', roughness: 0.6 }), 0.18, 0.18, 0.02, 14.0, 1.4, zw + 0.96, 20).rotation.x = PI / 2;
    const vg = grp(g, 13.0, 2.09, zw + 0.8); vase(vg, 0, 0, 0, M.potTerra, 1.15);
    lathe(g, M.ceramic, [[0, 0], [0.22, 0], [0.34, 0.2], [0.3, 0.5], [0.14, 0.72], [0.1, 0.95], [0.16, 1.0], [0, 1.0]], 13.75, 2.09, zw + 0.7, 20);
    books(g, 19.55, 2.09, zw + 0.75, 3, 0.3); sph(g, M.brass, 0.17, 19.55, 2.45, zw + 0.75, 1, 1, 1, 14); cyl(g, M.ceramic, 0.34, 0.2, 0.23, 18.98, 2.09, zw + 0.86, 22);      // clear of the soundbar: sharing its top plane made the two surfaces fight
    bake(g); I(g, 'TV wall and console', 'Fluted oak, a dark stone screen wall with brass inlay and a light halo, and a floating console');
    collider(12.25, 4.44, 20.55, 5.95);

    const d = device('tv', 'Television', 'living', 'tv'), tv = makeTV('ad');
    const tg = grp(flat, 16.75, 3.15, 4.62); d.obj = tg;
    rbox(tg, M.black, 4.85, 2.78, 0.1, 0, 0, 0.05, 0.03, 2);
    const scrM = new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.14, metalness: 0.3, envMapIntensity: 0.8, emissive: '#ffffff', emissiveMap: tv.texture, emissiveIntensity: 0 });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(4.72, 2.65), scrM); scr.position.set(0, 1.39, 0.105); tg.add(scr);
    const tvLight = U.point(d, 16.75, 4.4, 7.2, 14, 5, '#a9c4ff');
    const back = device('tv.back', 'TV backlight', 'living'), bm = U.glow(back, '#ffb873', 4);
    for (const [w, hh, x, y] of [[0.05, 7.4, 13.46, 0.95], [0.05, 7.4, 20.54, 0.95], [7.1, 0.05, 17.0, 8.37], [8.1, 0.03, 16.4, 1.06]]) { const bl = box(flat, bm, w, hh, 0.04, x, y, y < 1.1 ? 5.6 : 4.5); bl.castShadow = false; }   // halo round the stone, glow under the console
    U.point(back, 16.75, 4.6, 5.0, 5, 3, '#ffb873'); U.point(back, 16.4, 0.7, 5.5, 3, 2.4, '#ffb873');
    picture(scr, tv.texture, d);
    ANIM.push((dt, t) => { if (!d.on) return false; tv.draw((t + (d.tOff || 0)) * 10); tvLight.intensity = 3 * d.k * (0.8 + 0.2 * Math.sin(t * 1.3) * Math.sin(t * 0.37)); return true; });
    interactive(tg, { name: '65-inch television', hint: () => d.on ? 'Playing the KeshavBits advert · click to switch off' : 'Click to switch on', click: toggler('tv') });
  }
  // an L-shaped sofa in the south-west corner, its back close to the balcony slider; the east end of the slider opens, and a 3 ft 5 in walkway leads to it
  sofaL();
  { // rug, coffee table, accent chair, corner table
    const rg = grp(flat, 15.7, 0, 19.3); rbox(rg, M.rug, 7.0, 0.05, 8.0, 0, 0.012, 0, 0.02, 1).castShadow = false; I(rg, 'Hand-tufted rug');
    const g = grp(flat, 16.3, 0, 19.2, PI / 2);
    const top = cyl(g, M.walnut, 1, 1, 0.12, 0, 1.2, 0, 40); top.scale.set(1.0, 1, 1.9);
    const sh = cyl(g, M.walnut, 1, 1, 0.07, 0, 0.45, 0, 40); sh.scale.set(0.8, 1, 1.5);
    for (const [lx, lz] of [[-0.55, -1.1], [0.55, -1.1], [-0.55, 1.1], [0.55, 1.1]]) cyl(g, M.walnut, 0.07, 0.05, 1.2, lx, 0, lz, 10);
    books(g, 0.2, 1.32, 0.7, 3, 0.4); box(g, M.brass, 0.5, 0.03, 0.5, -0.2, 1.32, -0.6); cyl(g, M.ceramic, 0.14, 0.11, 0.2, -0.2, 1.35, -0.6, 14);
    plant(16.3, 19.2, 'small', 1, M.potChar, 1.32);
    bake(g); I(g, 'Oval coffee table'); collider(14.3, 18.2, 18.3, 20.2);
    const c = grp(flat, 12.3, 0, 17.25); cyl(c, M.oak, 0.85, 0.85, 0.08, 0, 1.62, 0, 28); cyl(c, M.black, 0.06, 0.06, 1.62, 0, 0, 0, 10); cyl(c, M.black, 0.55, 0.6, 0.05, 0, 0, 0, 24);
    books(c, -0.2, 1.7, 0.25, 2); bake(c); I(c, 'Side table'); collider(11.45, 16.4, 13.15, 18.1);
  }
  device('cornerlamp', 'Side table lamp', 'living'); U.point(DEV.cornerlamp, 12.5, 3.3, 17.4, 9, 3.2);
  lamp(12.3, 1.7, 17.25, 'cornerlamp', 'Table lamp');
  device('floorlamp', 'Arc floor lamp', 'living'); U.point(DEV.floorlamp, 18.0, 4.7, 19.4, 14, 3.6);
  lamp(20.2, 0, 19.7, 'floorlamp', 'Arc floor lamp', 'floor', 3.05);

  { // art wall: a moulded panel with one large canvas and a picture light
    const g = grp(flat), X = 10.82, T = 0.045;
    const trim = (z0, z1, y0, y1) => { box(g, M.paint, T, 0.12, z1 - z0, X + T / 2, y0, (z0 + z1) / 2); box(g, M.paint, T, 0.12, z1 - z0, X + T / 2, y1 - 0.12, (z0 + z1) / 2); box(g, M.paint, T, y1 - y0, 0.12, X + T / 2, y0, z0 + 0.06); box(g, M.paint, T, y1 - y0, 0.12, X + T / 2, y0, z1 - 0.06); };
    trim(15.9, 20.6, 1.1, 8.3);
    box(g, M.brass, 0.5, 0.06, 0.06, X + 0.25, 7.55, 17.9); box(g, M.brass, 0.1, 0.1, 3.0, X + 0.52, 7.5, 17.9);
    bake(g); I(g, 'Wall moulding and picture light');
    const pm = U.glow(DEV['living.cove'], '#ffe0b0', 4), pl = box(flat, pm, 0.06, 0.03, 2.8, X + 0.52, 7.47, 17.9); pl.castShadow = false;
  }
  frame(10.87, 7.3, 17.9, PI / 2, 4.4, 2.9, M.art[3], 'Large abstract canvas', M.oak);
  { // wall clock that follows the simulated time
    const g = grp(flat, 20.81, 6.1, 22.86, -PI / 2);
    const f = cyl(g, M.black, 0.62, 0.62, 0.07, 0, 0, 0, 36); f.rotation.x = PI / 2; f.position.set(0, 0, 0.035);
    const fc = cyl(g, M.paper, 0.56, 0.56, 0.02, 0, 0, 0, 36); fc.rotation.x = PI / 2; fc.position.set(0, 0, 0.075);
    for (let i = 0; i < 12; i++) { const a = i * PI / 6, m = box(g, M.black, 0.025, i % 3 ? 0.07 : 0.12, 0.01, 0, 0, 0); m.position.set(Math.sin(a) * 0.47, Math.cos(a) * 0.47, 0.09); m.rotation.z = -a; }
    bake(g);
    const hh = grp(g, 0, 0, 0.1), mh = grp(g, 0, 0, 0.11); hh.userData.keep = mh.userData.keep = true;
    box(hh, M.black, 0.045, 0.3, 0.012, 0, 0, 0); box(mh, M.black, 0.03, 0.44, 0.012, 0, 0, 0);
    CLOCK.set = h => { hh.rotation.z = -(h % 12) / 12 * PI * 2; mh.rotation.z = -(h % 1) * PI * 2; };
    I(g, 'Wall clock', 'Shows the time set on the sun slider');
  }
  fan(15.8, 15.6, 'living.fan', 'Living room fan', 'living');
  ac(20.8, 7.55, 22.86, -PI / 2, 'living.ac', 'Living room AC', 'living');       // on the wall shared with the wash area: the pipes go straight through to the outdoor unit
  curtain('living', 'Living room curtains', 'x', 24.6, 10.95, 20.7, M.curtain);

  /* =====================================================================
     DINING (proposed: the prospectus leaves this zone open)
     ===================================================================== */
  {
    const g = grp(flat, 23.6, 0, 11.3);
    rbox(g, M.oak, 2.8, 0.14, 4.6, 0, 2.32, 0, 0.04, 2);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const l = box(g, M.black, 0.12, 2.32, 0.12, sx * 1.1, 0, sz * 1.95); l.rotation.z = sx * -0.06; }
    box(g, M.linen, 1.0, 0.012, 4.0, 0, 2.462, 0).castShadow = false;
    vase(g, 0, 2.47, -0.4, M.potChar, 0.9); cyl(g, M.oak, 0.5, 0.42, 0.14, 0, 2.47, 0.9, 24);
    sph(g, M.fruitO, 0.13, -0.12, 2.68, 0.9); sph(g, M.fruitR, 0.12, 0.14, 2.67, 0.95); sph(g, M.fruitG, 0.12, 0.02, 2.67, 0.72); sph(g, M.fruitO, 0.13, 0.05, 2.76, 0.93);
    bake(g); I(g, 'Dining table for four', 'Proposed placement between the kitchen and living zones'); collider(22.2, 9.0, 25.0, 13.6);
    const chair = (x, z, ry) => {
      const c = grp(flat, x, 0, z, ry);
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(c, M.oak, 0.05, 0.04, 1.4, sx * 0.62, 0, sz * 0.6, 8);
      rbox(c, M.sofaDark, 1.5, 0.22, 1.45, 0, 1.38, 0, 0.08); rbox(c, M.sofaDark, 1.5, 1.35, 0.2, 0, 1.6, -0.68, 0.09).rotation.x = -0.12;
      for (const sx of [-1, 1]) cyl(c, M.oak, 0.045, 0.045, 1.5, sx * 0.66, 1.4, -0.72, 8).rotation.x = -0.12;
      bake(c); I(c, 'Dining chair');
    };
    chair(21.5, 10.15, PI / 2); chair(21.5, 12.45, PI / 2); chair(25.7, 10.15, -PI / 2); chair(25.7, 12.45, -PI / 2);
    const d = device('dining', 'Dining pendant', 'kitchen'), sm = U.glow(d, '#ffe2b8', 6);
    const pg = grp(ceil, 23.6, 0, 11.3);
    for (let i = 0; i < 9; i++) box(pg, M.oakW, 3.4, 0.22, 0.26, 0, H - 0.25, -2.4 + i * 0.6).castShadow = false;       // oak slat ceiling feature
    box(pg, M.blackMatte, 3.5, 0.04, 5.3, 0, H - 0.05, 0).castShadow = false;
    for (const z of [-1.7, 1.7]) cyl(pg, M.black, 0.012, 0.012, H - 0.25 - 5.72, 0, 5.72, z, 6);
    rbox(pg, M.black, 0.16, 0.14, 4.2, 0, 5.58, 0, 0.03, 1); const strip = box(pg, sm, 0.1, 0.02, 4.0, 0, 5.565, 0); strip.castShadow = false;
    U.spot(d, 23.6, 11.3, 95, { h: 5.4, angle: 1.0, dist: 5 });
    interactive(pg, { name: 'Linear dining pendant', hint: onoff('dining'), click: toggler('dining') });
    fan(23.6, 8.15, 'dining.fan', 'Dining fan', 'kitchen', 1.5, 0.52);          // a small 2 ft fan at the head of the table, clear of the pendant
  }

  /* =====================================================================
     KITCHEN
     ===================================================================== */
  {
    const g = grp(flat), b = new Batch(FT), ch = 2.85, lo = M.sageLam, up = M.whiteLam, top = M.marble;
    // L-shaped platform exactly where the plan draws it; quartz top and splashback, handleless fronts
    b.box(M.blackMatte, 27.9, 29.63, 0, 0.33, 13.77, 20.77); b.box(M.blackMatte, 23.69, 27.9, 0, 0.33, 19.05, 20.77);
    { const t = 0.06, Wm = M.whiteLam;                                                                 // tall unit: drawer, oven, microwave, top cupboard
      b.box(lo, 27.78, 29.63, 0.33, 7.3, 13.77, 13.77 + t); b.box(lo, 27.78, 29.63, 0.33, 7.3, 15.6 - t, 15.6); b.box(lo, 29.5, 29.63, 0.33, 7.3, 13.77, 15.6); b.box(lo, 27.78, 29.63, 7.24, 7.3, 13.77, 15.6);
      b.box(Wm, 27.8, 29.5, 0.33, 0.39, 13.83, 15.54); b.box(lo, 27.78, 29.5, 1.98, 2.06, 13.83, 15.54); b.box(lo, 27.78, 29.5, 4.06, 4.42, 13.83, 15.54); b.box(lo, 27.78, 29.5, 5.66, 5.72, 13.83, 15.54);
      b.box(M.blackMatte, 27.9, 29.5, 2.06, 2.1, 13.85, 15.52); b.box(M.blackMatte, 29.44, 29.5, 2.1, 4.06, 13.85, 15.52); for (const z of [13.83, 15.5]) b.box(M.blackMatte, 27.9, 29.5, 2.1, 4.06, z, z + 0.04);   // oven cavity
      for (const y of [2.7, 3.35]) for (let k = 0; k < 9; k++) b.box(M.steel, 27.95, 29.4, y, y + 0.012, 13.92 + k * 0.19, 13.935 + k * 0.19);
      b.box(Wm, 27.9, 29.5, 4.42, 4.46, 13.85, 15.52); b.box(Wm, 29.44, 29.5, 4.46, 5.66, 13.85, 15.52); for (const z of [13.83, 15.5]) b.box(Wm, 27.9, 29.5, 4.46, 5.66, z, z + 0.04);                                  // microwave cavity
      b.box(Wm, 27.85, 29.5, 6.45, 6.49, 13.83, 15.54); }                                                  // tall unit: oven and microwave
    // base units: the corner is solid; the sink unit, two drawer stacks and the dishwasher bay are open carcasses with working fronts
    b.box(lo, 27.78, 29.63, 0.33, ch - 0.1, 19.5, 20.77); b.box(lo, 27.0, 27.78, 0.33, ch - 0.1, 18.93, 20.77);
    { const Wm = M.whiteLam, t = 0.06;
      b.box(Wm, 27.78, 29.63, 0.33, 0.39, 15.6, 19.5); b.box(Wm, 29.5, 29.63, 0.39, ch - 0.1, 15.6, 19.5);                       // east run: floor and back
      for (const z of [15.6, 18.2 - t / 2, 19.5 - t]) b.box(Wm, 27.8, 29.5, 0.39, ch - 0.1, z, z + t);
      b.box(lo, 27.74, 27.78, 2.52, ch - 0.1, 15.6, 19.5);                                                                          // rail behind the grip strip
      b.box(Wm, 25.7, 27.0, 0.33, 0.39, 18.93, 20.77); b.box(Wm, 25.7, 27.0, 0.39, ch - 0.1, 20.64, 20.77);                       // south run drawers
      for (const x of [25.7, 27.0 - t]) b.box(Wm, x, x + t, 0.39, ch - 0.1, 18.95, 20.64);
      b.box(lo, 23.69, 27.0, 2.52, ch - 0.1, 18.93, 18.97);
      b.box(lo, 23.69, 23.75, 0.33, ch - 0.1, 18.93, 20.77);                                                                        // dishwasher bay, lined in steel
      b.box(M.steel, 23.75, 25.7, 0.33, 0.42, 18.95, 20.77); b.box(M.steel, 23.75, 25.7, 0.42, 2.52, 20.66, 20.77); b.box(M.steel, 23.75, 23.8, 0.42, 2.52, 18.97, 20.66); b.box(M.steel, 25.64, 25.7, 0.42, 2.52, 18.97, 20.66); b.box(M.steel, 23.75, 25.7, 2.46, 2.52, 18.97, 20.66);
      // the basin: an undermount composite bowl let into the worktop
      b.box(M.blackMatte, 27.98, 29.2, 2.08, 2.12, 16.25, 18.15); b.box(M.blackMatte, 27.98, 28.02, 2.12, ch - 0.02, 16.25, 18.15); b.box(M.blackMatte, 29.16, 29.2, 2.12, ch - 0.02, 16.25, 18.15);
      b.box(M.blackMatte, 28.02, 29.16, 2.12, ch - 0.02, 16.25, 16.29); b.box(M.blackMatte, 28.02, 29.16, 2.12, ch - 0.02, 18.11, 18.15); }
    b.box(top, 27.7, 29.63, ch - 0.1, ch, 15.6, 16.25); b.box(top, 27.7, 29.63, ch - 0.1, ch, 18.15, 20.77); b.box(top, 27.7, 27.98, ch - 0.1, ch, 16.25, 18.15); b.box(top, 29.2, 29.63, ch - 0.1, ch, 16.25, 18.15); b.box(top, 23.64, 27.7, ch - 0.1, ch, 18.85, 20.77);
    b.box(top, 29.56, 29.63, ch, 4.75, 15.6, 20.77); b.box(top, 23.64, 29.63, ch, 3.6, 20.7, 20.77); b.box(top, 23.64, 27.0, 3.6, 4.75, 20.7, 20.77);
    for (const [x0, x1, z0, z1, west] of [[28.5, 29.63, 15.6, 17.2, 1], [28.5, 29.63, 18.9, 20.77, 1], [23.69, 24.8, 19.67, 20.77, 0]]) {      // wall cupboards: carcass, a shelf, crockery
      const t = 0.05; b.box(up, x0, x1, 4.75, 4.75 + t, z0, z1); b.box(up, x0, x1, 7.3 - t, 7.3, z0, z1);
      if (west) { b.box(up, x1 - t, x1, 4.75, 7.3, z0, z1); b.box(up, x0, x1, 4.75, 7.3, z0, z0 + t); b.box(up, x0, x1, 4.75, 7.3, z1 - t, z1); }          // open toward the room on the west
      else { b.box(up, x0, x0 + t, 4.75, 7.3, z0, z1); b.box(up, x1 - t, x1, 4.75, 7.3, z0, z1); b.box(up, x0, x1, 4.75, 7.3, z1 - t, z1); }             // open toward the north
      b.box(up, x0 + 0.08, x1 - t, 6.0, 6.04, z0 + t, z1 - t);
    }
    b.box(M.oakW, 29.5, 29.63, 4.75, 7.3, 17.2, 18.9); b.box(M.oakW, 28.5, 29.63, 7.22, 7.3, 17.2, 18.9); b.box(M.oakW, 28.5, 29.63, 4.75, 4.83, 17.2, 18.9); b.box(M.oakW, 28.55, 29.5, 5.95, 6.02, 17.2, 18.9);   // open oak shelves
    b.build(g);
    // door seams, recessed grip rail, fronts of the built-in appliances
    box(g, M.black, 0.02, 0.1, 5.17, 27.775, ch - 0.26, 18.18); box(g, M.black, 4.0, 0.1, 0.02, 25.7, ch - 0.26, 18.925);
    box(g, M.blackMatte, 0.012, ch - 0.7, 0.012, 27.775, 0.35, 19.5);
    box(g, M.blackMatte, 0.012, ch - 0.7, 0.012, 27.0, 0.35, 18.925);



    { const dm = new THREE.MeshBasicMaterial({ color: '#7fe3ff' }); for (const y of [4.2]) { const dsp = box(g, dm, 0.02, 0.07, 0.42, 27.772, y, 14.68); dsp.castShadow = false; } }      // clock on the panel between oven and microwave

    // undermount composite sink with grooved drainer
    cyl(g, M.steel, 0.11, 0.11, 0.02, 28.59, 2.12, 17.2, 16); cyl(g, M.black, 0.06, 0.06, 0.025, 28.59, 2.12, 17.2, 10);          // waste
    for (let i = 0; i < 6; i++) box(g, M.blackMatte, 1.0, 0.012, 0.03, 28.72, ch + 0.004, 18.4 + i * 0.13);
    const tapG = grp(g, 29.3, ch, 17.2); tapG.userData.keep = true;
    cyl(tapG, M.black, 0.06, 0.07, 0.25, 0, 0, 0, 12);
    const neck = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.2, 0), new THREE.Vector3(0, 1.25, 0), new THREE.Vector3(-0.22, 1.5, 0), new THREE.Vector3(-0.52, 1.42, 0), new THREE.Vector3(-0.58, 1.1, 0)]), 24, 0.04, 8), M.black); neck.castShadow = true; tapG.add(neck);
    const lever = grp(tapG, 0, 0.3, 0.05); lever.userData.keep = true; box(lever, M.black, 0.05, 0.05, 0.32, 0, 0, 0.16);
    // hob and a slim angled-glass chimney
    box(g, M.screen, 2.3, 0.04, 1.5, 25.95, ch, 19.85); for (let i = 0; i < 4; i++) cyl(g, M.steel, 0.06, 0.06, 0.05, 25.3 + i * 0.44, ch + 0.04, 19.25, 10);
    const hood = box(g, M.screen, 2.5, 1.5, 0.08, 25.95, 5.25, 20.25); hood.rotation.x = 0.5; box(g, M.steel, 2.5, 0.5, 0.6, 25.95, 6.35, 20.4); box(g, M.steel, 0.85, H - 6.85, 0.6, 25.95, 6.85, 20.42);
    // on the counter and shelves
    rbox(g, M.steel, 0.5, 0.72, 0.4, 28.9, ch, 20.2, 0.08); cyl(g, M.steel, 0.22, 0.26, 0.68, 28.2, ch, 20.25, 16); cyl(g, M.black, 0.09, 0.09, 0.06, 28.2, ch + 0.68, 20.25, 10);   // toaster, kettle
    rbox(g, M.blackMatte, 0.7, 1.1, 0.8, 29.1, ch, 16.0, 0.06); box(g, M.steel, 0.4, 0.06, 0.4, 28.95, ch + 0.42, 16.0);                                                   // coffee machine
    cyl(g, M.plastic, 0.28, 0.32, 0.5, 24.2, ch, 20.2, 16); cyl(g, M.glassCab, 0.2, 0.24, 0.7, 24.2, ch + 0.5, 20.2, 14);                                               // mixer grinder
    for (let i = 0; i < 3; i++) { cyl(g, M.glassCab, 0.13, 0.13, 0.42, 27.25 + i * 0.34, ch, 20.4, 12); cyl(g, M.oak, 0.14, 0.14, 0.05, 27.25 + i * 0.34, ch + 0.42, 20.4, 12); }
    box(g, M.oak, 1.2, 0.07, 0.85, 28.6, ch, 19.2).rotation.y = 0.1; cyl(g, M.oak, 0.34, 0.26, 0.2, 28.75, ch, 15.9 + 3.0, 16);
    for (const [fx, fz, fm] of [[28.66, 18.86, M.fruitO], [28.85, 18.95, M.fruitR], [28.74, 19.02, M.fruitG]]) sph(g, fm, 0.12, fx, ch + 0.26, fz);
    box(g, M.steel, 0.03, 0.03, 3.4, 29.5, 4.05, 18.0); for (let i = 0; i < 5; i++) cyl(g, i % 2 ? M.steel : M.black, 0.018, 0.018, 0.75, 29.47, 3.28, 16.9 + i * 0.5, 5);   // utensil rail
    for (let i = 0; i < 4; i++) cyl(g, M.ceramic, 0.16, 0.12, 0.22, 29.05, 4.83, 17.45 + i * 0.36, 12);
    for (let i = 0; i < 3; i++) cyl(g, [M.cushMustard, M.cushTerra, M.cushSage][i], 0.14, 0.14, 0.4, 29.05, 6.02, 17.5 + i * 0.5, 12);
    rbox(g, M.plastic, 0.42, 1.25, 0.8, 29.36, 3.25, 20.15, 0.06); box(g, M.water, 0.03, 0.5, 0.56, 29.14, 3.85, 20.15).castShadow = false;                              // water purifier
    bake(g); I(g, 'Kitchen platform', 'L-shaped quartz platform with a tall oven unit, handleless cabinets and an undermount sink');
    collider(27.7, 13.72, 29.63, 20.77); collider(23.64, 18.85, 27.7, 20.77);

    const hd = device('hob', 'Gas hob', 'kitchen', 'hob'), fm = new THREE.MeshBasicMaterial({ color: '#4f8dff', transparent: true, opacity: 0 });
    const hg = grp(flat, 25.95, ch + 0.04, 19.85); hd.obj = hg;
    for (const [bx, bz] of [[-0.6, -0.3], [0.6, -0.3], [-0.6, 0.4], [0.6, 0.4]]) {
      cyl(hg, M.black, 0.26, 0.26, 0.05, bx, 0, bz, 16); cyl(hg, M.steel, 0.12, 0.12, 0.07, bx, 0, bz, 12);
      const fl = new THREE.Mesh(new THREE.TorusGeometry(0.16, 0.035, 6, 20), fm); fl.rotation.x = PI / 2; fl.position.set(bx, 0.1, bz); hg.add(fl);
    }
    hd.fx.push(k => { fm.opacity = k; });
    interactive(hg, { name: 'Four-burner glass hob', hint: () => hd.on ? 'Lit · click to turn off' : 'Click to light the burners', click: toggler('hob') });
    const cd = device('kitchen.under', 'Cabinet and plinth lights', 'kitchen'), um = U.glow(cd, '#ffe3b5', 6);
    for (const [bx, by, bz, w, dd] of [[28.95, 4.72, 16.4, 0.08, 1.5], [28.95, 4.72, 19.8, 0.08, 1.7], [24.25, 4.72, 20.1, 1.0, 0.08], [25.95, 5.6, 20.05, 1.8, 0.12], [27.86, 0.2, 17.27, 0.04, 6.9], [25.8, 0.2, 19.01, 4.1, 0.04], [29.4, 7.18, 18.05, 0.05, 1.6]]) { const st = box(flat, um, w, 0.03, dd, bx, by, bz); st.castShadow = false; }
    U.point(cd, 28.4, 4.4, 17.6, 13, 3); U.point(cd, 25.95, 5.2, 19.6, 10, 2.6);

    const wd = device('tap', 'Kitchen tap', 'kitchen', 'tap'), wm = M.water.clone(); wm.opacity = 0; wd.obj = tapG;
    const ws = cyl(flat, wm, 0.02, 0.03, 1.82, 28.72, 2.13, 17.2, 8); ws.castShadow = false;
    const pm = M.water.clone(); pm.opacity = 0; const pool = cyl(flat, pm, 1, 1, 0.012, 28.59, 2.122, 17.2, 28); pool.scale.set(0.54, 1, 0.88); pool.castShadow = false;
    const rm = new THREE.MeshBasicMaterial({ color: '#dff3ff', transparent: true, opacity: 0, depthWrite: false }), ring = new THREE.Mesh(new THREE.TorusGeometry(0.12, 0.012, 5, 24), rm); ring.rotation.x = PI / 2; ring.position.set(28.72, 2.14, 17.2); flat.add(ring);
    wd.fx.push(k => { pm.opacity = 0.45 * k; lever.rotation.x = -0.55 * k; if (k < 0.02) rm.opacity = 0; });
    ANIM.push((dt, t) => { if (!wd.on) return false; const u = (t * 1.8) % 1; ring.scale.setScalar(1 + u * 2.6); rm.opacity = 0.5 * (1 - u) * wd.k; ws.scale.x = ws.scale.z = 0.92 + 0.12 * Math.sin(t * 31); return true; });
    wd.fx.push(k => { wm.opacity = 0.6 * k; });
    interactive(tapG, { name: 'Pull-out kitchen tap', hint: () => wd.on ? 'Running · click to close' : 'Click to run water', click: toggler('tap') });
    { const bg = grp(flat); const hit = box(bg, new THREE.MeshBasicMaterial({ visible: false }), 1.14, 0.5, 1.82, 28.59, 2.13, 17.2); hit.castShadow = false; interactive(bg, { name: 'Undermount sink', hint: () => wd.on ? 'Water running · click to turn it off' : 'Click to run the tap', click: toggler('tap') }); }

    { // tall unit fronts and the wall cupboard doors
      const zc = 14.685, W = 1.71, glassHandle = (y, h) => (piv, cx) => { box(piv, M.steel, 1.3, 0.05, 0.07, cx, y, 0.03); };
      mkDrawer(27.78, 0.4, zc, -PI / 2, W, 1.56, 1.5, 'Tall unit drawer', (c, w, d) => { cyl(c, M.steel, 0.46, 0.46, 0.55, -0.2 * w, 0, 0.25, 22); cyl(c, M.steel, 0.36, 0.34, 0.4, 0.22 * w, 0, -0.35, 20); box(c, M.oak, 0.9, 0.06, 0.55, 0.1 * w, 0, 0.4); }, lo, { pull: null });
      mkDoor(27.78, 2.08, zc, -PI / 2, W, 1.96, M.screen, 'Built-in oven', { hinge: 'b', t: 0.07, deco: glassHandle(1.72), hint: 'Click to open the door' });
      mkDoor(27.78, 4.44, zc, -PI / 2, W, 1.2, M.screen, 'Built-in microwave', { hinge: 'l', t: 0.07, deco: (piv, cx) => { box(piv, M.steel, 0.05, 0.9, 0.07, cx + 0.72, 0.15, 0.03); }, ang: 1.6 });
      mkDoor(27.78, 5.74, zc, -PI / 2, W, 1.48, lo, 'Tall unit cupboard', { hinge: 'r' });
      const inT = grp(flat); cyl(inT, M.glassCab, 0.5, 0.5, 0.03, 28.65, 4.5, zc, 28); cyl(inT, M.ceramic, 0.28, 0.2, 0.22, 28.65, 4.53, zc, 18);                                // turntable and a bowl
      for (let k = 0; k < 4; k++) { cyl(inT, M.glassCab, 0.16, 0.16, 0.55, 28.3 + (k % 2) * 0.5, 5.72, 14.15 + (k >> 1) * 1.0, 12); cyl(inT, [M.cushMustard, M.oak, M.cushTerra, M.cushSage][k], 0.15, 0.15, 0.38, 28.3 + (k % 2) * 0.5, 5.73, 14.15 + (k >> 1) * 1.0, 10); }
      for (let k = 0; k < 3; k++) rbox(inT, [M.cushSage, M.paper, M.cushMustard][k], 0.5, 0.62, 0.3, 28.6, 6.5, 14.2 + k * 0.48, 0.03, 1);
      rbox(inT, M.blackMatte, 1.3, 0.1, 1.2, 28.7, 2.72, zc, 0.03, 1);                                                                                                           // baking tray on the oven shelf
      bake(inT);
      const inW = grp(flat);
      stack(inW, M.ceramic, 7, 0.36, 29.05, 16.0); stack(inW, M.ceramic, 5, 0.28, 29.05, 16.75); for (const m of inW.children) m.position.y += 4.8;
      const up2 = grp(flat); for (let k = 0; k < 4; k++) cyl(up2, M.glassCab, 0.1, 0.08, 0.32, 29.0, 6.04, 15.85 + k * 0.33, 10); for (let k = 0; k < 5; k++) cyl(up2, M.ceramic, 0.14, 0.11, 0.24, 29.0, 4.8, 19.15 + k * 0.33, 12);
      for (let k = 0; k < 4; k++) { cyl(up2, M.glassCab, 0.15, 0.15, 0.5, 29.0, 6.04, 19.2 + k * 0.4, 12); cyl(up2, [M.oak, M.cushTerra, M.cushMustard, M.paper][k], 0.14, 0.14, 0.36, 29.0, 6.05, 19.2 + k * 0.4, 10); }
      for (let k = 0; k < 3; k++) { cyl(up2, M.steel, 0.17, 0.17, 0.42, 24.0 + k * 0.3, 4.8, 20.3, 12); cyl(up2, M.ceramic, 0.13, 0.1, 0.2, 24.0 + k * 0.3, 6.04, 20.3, 12); }
      bake(inW); bake(up2);
      mkDoor(28.5, 4.76, 16.4, -PI / 2, 1.6, 2.53, up, 'Wall cupboard · plates', { hinge: 'l' });
      mkDoor(28.5, 4.76, 19.37, -PI / 2, 0.935, 2.53, up, 'Wall cupboard · cups', { hinge: 'l' }); mkDoor(28.5, 4.76, 20.3, -PI / 2, 0.935, 2.53, up, 'Wall cupboard · jars', { hinge: 'r' });
      mkDoor(24.245, 4.76, 19.67, PI, 1.11, 2.53, up, 'Wall cupboard · tins', { hinge: 'r' });
    }
    /* ----- working fronts: drawers, the under-sink doors and the dishwasher ----- */
    const Wm = M.whiteLam, opened = (st, apply, obj, dur = 0.55) => () => { st.open = !st.open; const k0 = st.k, k1 = st.open ? 1 : 0; tween({ dur, update: tt => { st.k = lerp(k0, k1, tt); apply(st.k); IA.dirty = true; } }); BUS.emit('wardrobe', { obj }); };
    // a drawer: front on local z = 0, box behind it, sliding out along local +z. fill(box group, inner width, inner depth) adds what is inside
    const drawer = (x, y, z, ry, w, h, depth, name, fill) => {
      const root = grp(flat, x, y, z, ry), s = grp(root); root.userData.keep = true;
      box(s, lo, w - 0.03, h, 0.06, 0, 0, -0.03); const bh = Math.max(0.22, h - 0.3);
      box(s, Wm, w - 0.2, 0.04, depth, 0, 0.06, -0.06 - depth / 2); box(s, Wm, w - 0.2, bh, 0.04, 0, 0.06, -0.08 - depth);
      for (const sx of [-1, 1]) { box(s, M.steel, 0.04, bh, depth, sx * (w / 2 - 0.12), 0.06, -0.06 - depth / 2); box(s, M.steel, 0.03, 0.05, depth, sx * (w / 2 - 0.07), 0.12, -0.06 - depth / 2); }
      const inside = grp(s, 0, 0.1, -0.06 - depth / 2); fill(inside, w - 0.3, depth - 0.1);
      const st = { open: false, k: 0 };
      interactive(root, { name, hint: () => st.open ? 'Click to push shut' : 'Click to pull open', click: opened(st, k => { s.position.z = 1.32 * k; }, root) });
    };
    const cutlery = (c, w, d) => { for (const fx of [-0.3, 0, 0.3]) box(c, M.oak, 0.02, 0.12, d - 0.1, fx * w, 0, 0); box(c, M.oak, w, 0.12, 0.02, 0, 0, -d * 0.2); for (let i = 0; i < 12; i++) box(c, M.steel, 0.035, 0.02, 0.55 + (i % 3) * 0.06, (-0.45 + (i % 4) * 0.3) * w + (i % 2) * 0.03, 0.01 + (i % 3) * 0.012, 0.25 + (i > 7 ? -0.75 : 0)); };
    const crockery = (c, w, d) => { for (const [fx, fz, n, rr] of [[-0.25, 0.3, 6, 0.36], [0.25, 0.3, 5, 0.3], [-0.25, -0.35, 4, 0.3], [0.25, -0.35, 6, 0.24]]) for (let i = 0; i < n; i++) cyl(c, M.ceramic, rr, rr * 0.55, 0.05, fx * w, i * 0.045, fz * d * 0.9, 20); };
    const pots = (c, w, d) => { cyl(c, M.steel, 0.42, 0.42, 0.5, -0.12 * w, 0, 0.3, 22); cyl(c, M.black, 0.44, 0.44, 0.03, -0.12 * w, 0.5, 0.3, 22); cyl(c, M.steel, 0.36, 0.34, 0.36, 0.14 * w, 0, -0.45, 20); cyl(c, M.blackMatte, 0.48, 0.4, 0.14, 0.1 * w, 0.37, -0.45, 22); box(c, M.black, 0.08, 0.04, 0.7, 0.1 * w + 0.5, 0.45, -0.45); };
    const jars = (c, w, d) => { for (let i = 0; i < 8; i++) { const jx = (-0.36 + (i % 4) * 0.24) * w, jz = i < 4 ? 0.3 : -0.3; cyl(c, M.glassCab, 0.13, 0.13, 0.4, jx, 0, jz, 12); cyl(c, [M.cushMustard, M.cushTerra, M.oak, M.cushSage][i % 4], 0.12, 0.12, 0.26, jx, 0.01, jz, 10); cyl(c, M.steel, 0.135, 0.135, 0.04, jx, 0.4, jz, 12); } };
    for (const [y, h, name, fill] of [[2.0, 0.5, 'Cutlery drawer', cutlery], [1.2, 0.77, 'Crockery drawer', crockery], [0.4, 0.77, 'Pots and pans drawer', pots]]) drawer(27.78, y, 18.85, -PI / 2, 1.24, h, 1.5, name, fill);
    for (const [y, h, name, fill] of [[2.0, 0.5, 'Spice and ladle drawer', jars], [1.2, 0.77, 'Kadhai and pan drawer', pots], [0.4, 0.77, 'Storage jar drawer', jars]]) drawer(26.35, y, 18.93, PI, 1.24, h, 1.55, name, fill);
    { // under-sink doors: both swing open to show the trap, the bin and the cleaning shelf
      const und = grp(flat), st = { open: false, k: 0 }, leaves = [];
      for (const [hz, dir] of [[15.63, 1], [18.17, -1]]) { const hg = grp(flat, 27.75, 0.4, hz); hg.userData.keep = true; box(hg, lo, 0.06, 2.1, 1.25, 0, 0, dir * 0.635); box(hg, Wm, 0.012, 2.04, 1.19, 0.036, 0.03, dir * 0.635); leaves.push([hg, dir]); und.add(hg); }
      const pipe = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(28.59, 2.08, 17.2), new THREE.Vector3(28.59, 1.5, 17.2), new THREE.Vector3(28.62, 1.22, 17.2), new THREE.Vector3(28.85, 1.18, 17.2), new THREE.Vector3(28.95, 1.42, 17.2), new THREE.Vector3(29.2, 1.5, 17.2), new THREE.Vector3(29.5, 1.5, 17.2)]), 28, 0.07, 10), M.whiteLam); flat.add(pipe);
      const inner = grp(flat); rbox(inner, M.plastic, 0.85, 1.2, 0.8, 28.5, 0.4, 16.15, 0.08); box(inner, M.blackMatte, 0.88, 0.05, 0.83, 28.5, 1.6, 16.15);                      // pedal bin
      for (const [bx, bz, mat, hh] of [[28.3, 17.95, M.cushTeal, 0.75], [28.62, 18.0, M.cushMustard, 0.6], [28.95, 17.95, M.whiteLam, 0.85], [29.2, 17.55, M.cushTerra, 0.55]]) { cyl(inner, mat, 0.13, 0.14, hh, bx, 0.4, bz, 12); cyl(inner, M.black, 0.05, 0.05, 0.12, bx, 0.4 + hh, bz, 8); }
      bake(inner);
      interactive(und, { name: 'Under-sink cabinet', hint: () => st.open ? 'Click to close the doors' : 'Click to open the doors', click: opened(st, k => { for (const [hg, dir] of leaves) hg.rotation.y = -dir * 1.75 * k; }, und, 0.7) });
    }
    { // dishwasher: the door folds down and the lower rack rolls out
      const dw = grp(flat), st = { open: false, k: 0 }, door = grp(dw, 24.72, 0.42, 18.93), rack = grp(dw, 24.72, 0.62, 19.82); door.userData.keep = rack.userData.keep = true;
      box(door, M.steel, 1.9, 2.08, 0.07, 0, 0, -0.035); box(door, Wm, 1.78, 1.9, 0.03, 0, 0.09, 0.02); box(door, M.black, 1.5, 0.05, 0.06, 0, 1.96, -0.08); box(door, M.black, 1.9, 0.18, 0.012, 0, 1.9, -0.072);
      const wire = (gp, w, d) => { for (let i = 0; i <= 8; i++) box(gp, M.steel, 0.015, 0.015, d, -w / 2 + i * w / 8, 0, 0); for (let i = 0; i <= 6; i++) box(gp, M.steel, w, 0.015, 0.015, 0, 0, -d / 2 + i * d / 6); for (const sx of [-1, 1]) box(gp, M.steel, 0.015, 0.3, d, sx * w / 2, 0, 0); box(gp, M.steel, w, 0.3, 0.015, 0, 0, -d / 2); box(gp, M.steel, w, 0.3, 0.015, 0, 0, d / 2); };
      wire(rack, 1.7, 1.5); for (let i = 0; i < 9; i++) { const pl = cyl(rack, M.ceramic, 0.4, 0.4, 0.03, -0.62 + (i % 5) * 0.31, 0.42, i < 5 ? 0.3 : -0.35, 20); pl.rotation.x = PI / 2 - 0.18; }
      const up = grp(dw, 24.72, 1.62, 19.82); wire(up, 1.7, 1.5); for (let i = 0; i < 8; i++) cyl(up, i % 2 ? M.glassCab : M.ceramic, 0.13, 0.11, 0.3, -0.6 + (i % 4) * 0.4, 0.02, i < 4 ? 0.35 : -0.35, 12);
      interactive(dw, { name: 'Built-in dishwasher', hint: () => st.open ? 'Click to close' : 'Click to open the door', click: opened(st, k => { door.rotation.x = -1.5 * k; rack.position.z = 19.82 - 1.45 * Math.max(0, k * 1.6 - 0.6); }, dw, 0.9) });
    }
  }
  switchPanel(21.22, 4.3, 19.85, PI / 2, ['kitchen.main', 'kitchen.under', 'dining', 'dining.fan']);
  divider();
  { // crockery and display unit on the north wall (drawn on the plan beside the fridge)
    const g = grp(flat), b = new Batch(FT), z0 = 4.74;
    b.box(M.walnutW, 20.9, 26.95, 0.3, 0.36, z0, z0 + 1.6); b.box(M.walnutW, 20.9, 26.95, 2.84, 2.9, z0, z0 + 1.6); b.box(M.walnutW, 20.9, 26.95, 0.36, 2.84, z0, z0 + 0.06); for (let i = 0; i <= 4; i++) { const x = i === 4 ? 26.89 : 20.9 + i * 1.5125 - (i ? 0.03 : 0); b.box(M.walnutW, x, x + 0.06, 0.36, 2.84, z0 + 0.06, z0 + 1.6); } b.box(M.walnutW, 20.96, 26.89, 2.06, 2.1, z0 + 0.06, z0 + 1.58); b.box(M.blackMatte, 20.95, 26.9, 0, 0.3, z0, z0 + 1.45);
    b.box(M.marble, 20.86, 26.99, 2.9, 3.0, z0, z0 + 1.66); b.box(M.marble, 20.9, 26.95, 3.0, 4.5, z0, z0 + 0.06);
    b.box(M.walnutW, 20.9, 26.95, 4.5, 7.6, z0, z0 + 0.08); b.box(M.walnutW, 20.9, 26.95, 7.5, 7.6, z0, z0 + 1.1); b.box(M.walnutW, 20.9, 26.95, 4.5, 4.58, z0, z0 + 1.1);
    for (const x of [20.9, 22.89, 24.9, 26.87]) b.box(M.walnutW, x, x + 0.08, 4.5, 7.6, z0, z0 + 1.1);
    for (const y of [5.5, 6.5]) b.box(M.glassCab, 20.98, 26.87, y, y + 0.03, z0 + 0.1, z0 + 1.0);
    b.build(g);


    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) { const bx = 21.4 + k * 2.0, by = [4.6, 5.55, 6.55][j]; for (let i = 0; i < 3; i++) { if ((i + j + k) % 2) cyl(g, M.ceramic, 0.2, 0.12, 0.16, bx + i * 0.5, by, z0 + 0.55, 12); else cyl(g, M.glassCab, 0.09, 0.07, 0.34, bx + i * 0.5, by, z0 + 0.55, 10); } }
    vase(g, 21.6, 3.0, z0 + 0.8, M.potTerra, 1.0, true); cyl(g, M.brass, 0.3, 0.2, 0.2, 23.3, 3.0, z0 + 0.8, 18); books(g, 24.6, 3.0, z0 + 0.8, 3, 0.2);
    lathe(g, M.brass, [[0, 0], [0.16, 0], [0.2, 0.25], [0.08, 0.55], [0.1, 0.7], [0, 0.72]], 26.1, 3.0, z0 + 0.8, 14);
    bake(g);
    const d = device('crockery', 'Display unit lights', 'kitchen'), gm = U.glow(d, '#ffd9a0', 5);
    for (const y of [7.46, 4.46]) { const s = box(flat, gm, 5.9, 0.03, 0.06, 23.93, y, z0 + 0.5); s.castShadow = false; }
    U.point(d, 23.9, 4.0, z0 + 1.6, 9, 3);
    interactive(g, { name: 'Crockery and display unit', hint: onoff('crockery'), click: toggler('crockery') }); collider(20.86, z0, 26.99, z0 + 1.66);
    { const knob = (piv, cx) => { cyl(piv, M.brass, 0.035, 0.035, 0.05, cx * 1.82, 1.3, 0.0, 10).rotation.x = PI / 2; };
      for (let k = 0; k < 3; k++) mkDoor(21.93 + k * 2.0, 4.6, z0 + 1.12, 0, 1.95, 2.88, M.glassCab, `Display cabinet · glass door ${k + 1}`, { hinge: k === 2 ? 'r' : 'l', t: 0.03, ang: 1.9, deco: knob });
      const plates = (c, w, d) => { stack(c, M.ceramic, 8, 0.42, -0.24 * w, 0.2); stack(c, M.ceramic, 6, 0.34, 0.24 * w, 0.25); stack(c, M.ceramic, 6, 0.26, 0.2 * w, -0.4); stack(c, M.ceramic, 5, 0.3, -0.22 * w, -0.45); };
      const linen = (c, w, d) => { for (let i = 0; i < 4; i++) rbox(c, [M.cushCream, M.cushSage, M.cushTerra, M.linen][i], w * 0.42, 0.1, d * 0.4, (i % 2 ? 0.24 : -0.24) * w, 0.02 + Math.floor(i / 2) * 0.11, 0.2, 0.03, 1); for (let i = 0; i < 6; i++) box(c, M.steel, 0.03, 0.02, 0.55, -0.4 * w + i * 0.16 * w, 0.01, -0.4); };
      const glasses = (c, w, d) => { for (let i = 0; i < 10; i++) cyl(c, M.glassCab, 0.11, 0.08, 0.34, (-0.4 + (i % 5) * 0.2) * w, 0, i < 5 ? 0.3 : -0.3, 10); };
      const serve = (c, w, d) => { cyl(c, M.steel, 0.4, 0.3, 0.3, -0.22 * w, 0, 0.2, 20); cyl(c, M.ceramic, 0.38, 0.26, 0.26, 0.22 * w, 0, 0.25, 20); cyl(c, M.brass, 0.3, 0.3, 0.05, 0.2 * w, 0, -0.4, 18); cyl(c, M.ceramic, 0.3, 0.2, 0.22, -0.22 * w, 0, -0.4, 18); };
      const felt = M.S({ color: '#4a4038', roughness: 0.95 });                                   // dark felt liners, so white china shows
      for (let i = 0; i < 4; i++) { const cx = 20.9 + (i + 0.5) * 1.5125;
        mkDrawer(cx, 2.12, z0 + 1.6, 0, 1.47, 0.7, 1.3, `Crockery unit · ${['cutlery and napkins', 'glasses', 'table linen', 'serving spoons'][i]} drawer`, [linen, glasses, linen, linen][i], M.walnutW, { travel: 1.1, liner: felt });
        mkDrawer(cx, 0.38, z0 + 1.6, 0, 1.47, 1.66, 1.3, `Crockery unit · ${['dinner plates', 'serving bowls', 'tea set', 'platters'][i]} drawer`, [plates, serve, plates, serve][i], M.walnutW, { travel: 1.1, liner: felt }); }
    }
  }
  { // refrigerator
    const g = grp(flat, 28.3, 0, 5.9);
    box(g, M.steel, 2.25, 5.9, 0.1, 0, 0.08, -1.02); for (const sx of [-1, 1]) box(g, M.steel, 0.1, 5.9, 1.9, sx * 1.075, 0.08, -0.12);
    box(g, M.steel, 2.25, 0.12, 1.9, 0, 5.86, -0.12); box(g, M.steel, 2.25, 0.2, 1.9, 0, 0.08, -0.12);
    const liner = M.whiteLam.clone(); liner.side = THREE.BackSide; const lb = box(g, liner, 1.98, 5.5, 1.7, 0, 0.32, -0.08);        // clear of the steel shell on every side lb.castShadow = false; lb.userData.keep = true;
    const d = device('fridge', 'Refrigerator', 'kitchen', 'fridge'), im = U.glow(d, '#eaf4ff', 3.5);
    for (const y of [1.6, 2.6, 4.3, 5.1]) box(g, M.glassCab, 1.95, 0.04, 1.4, 0, y, -0.1).castShadow = false;
    const il = box(g, im, 1.6, 0.05, 0.3, 0, 5.72, 0.3); il.castShadow = false;
    for (let i = 0; i < 4; i++) cyl(g, [M.fruitG, M.plastic, M.fruitO, M.glassCab][i], 0.11, 0.11, 0.55, -0.7 + i * 0.42, 2.64, 0.1, 10);
    for (let i = 0; i < 3; i++) rbox(g, [M.cushMustard, M.clothA, M.fruitR][i], 0.5, 0.32, 0.6, -0.6 + i * 0.62, 1.64, 0.05, 0.05, 1);
    for (let i = 0; i < 5; i++) sph(g, i % 2 ? M.fruitO : M.fruitG, 0.13, -0.6 + i * 0.3, 4.47, 0.1 + (i % 2) * 0.2);
    bake(g);
    const doors = [];
    for (const [sx, y0, hh] of [[-1, 2.35, 3.6], [1, 2.35, 3.6]]) {
      const piv = grp(g, sx * 1.14, y0, 0.84); piv.userData.keep = true;
      rbox(piv, M.steel, 1.125, hh, 0.16, -sx * 0.5625, 0, 0.08, 0.04, 1); box(piv, M.black, 0.05, 2.0, 0.08, -sx * 1.0, 0.7, 0.2);
      doors.push([piv, sx]);
    }
    const fz = grp(g, 0, 0.3, 0.84); fz.userData.keep = true; rbox(fz, M.steel, 2.22, 1.98, 0.16, 0, 0, 0.08, 0.04, 1); box(fz, M.black, 1.5, 0.05, 0.08, 0, 1.7, 0.2);
    d.fx.push(k => { for (const [p, sx] of doors) p.rotation.y = -sx * 1.9 * k; fz.position.z = 0.84 + 1.1 * k * 0.0; });
    U.point(d, 28.3, 4.0, 7.2, 6, 2.5, '#eaf4ff');
    interactive(g, { name: 'French-door refrigerator', hint: () => d.on ? 'Click to close' : 'Click to open', click: toggler('fridge') }); collider(27.15, 4.74, 29.45, 6.95);
  }

  /* =====================================================================
     FOYER and wash-basin passage
     ===================================================================== */
  {
    const g = grp(flat);
    rbox(g, M.walnut, 2.3, 0.14, 0.85, 9.4, 2.5, 7.62, 0.03, 1); for (const x of [8.4, 10.4]) box(g, M.black, 0.06, 2.5, 0.7, x, 0, 7.62);
    box(g, M.walnut, 2.0, 0.08, 0.75, 9.4, 0.7, 7.62);
    cyl(g, M.brass, 0.3, 0.2, 0.1, 8.9, 2.64, 7.6, 18); vase(g, 10.0, 2.64, 7.65, M.ceramic, 0.8);
    rbox(g, M.rattan, 0.9, 0.45, 0.6, 8.9, 0.78, 7.62, 0.1); rbox(g, M.rattan, 0.9, 0.45, 0.6, 9.95, 0.78, 7.62, 0.1);
    const mr = cyl(g, M.mirror, 1.05, 1.05, 0.04, 0, 0, 0, 40); mr.rotation.x = PI / 2; mr.position.set(9.4, 5.1, 8.04);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.07, 0.035, 8, 48), M.brass); rim.position.set(9.4, 5.1, 8.03); g.add(rim);
    bake(g); I(g, 'Foyer console and mirror'); collider(8.3, 7.2, 10.5, 8.08);
    // basin counter outside the common toilet, as drawn on the plan
    const v = grp(flat);
    const b = new Batch(FT); b.box(M.walnutW, 7.5, 9.7, 1.5, 2.6, 8.46, 9.85); b.box(M.graniteW, 7.46, 9.74, 2.6, 2.72, 8.46, 9.92); b.build(v);
    const bowl = lathe(v, M.ceramic, [[0, 0.02], [0.3, 0.02], [0.62, 0.3], [0.66, 0.36], [0.6, 0.36], [0.28, 0.1], [0, 0.1]], 8.6, 2.72, 9.2, 28);
    cyl(v, M.chrome, 0.035, 0.045, 0.75, 8.6, 2.72, 8.72, 8); const s2 = cyl(v, M.chrome, 0.03, 0.03, 0.42, 8.6, 3.42, 8.9, 8); s2.rotation.x = PI / 2;
    box(v, M.mirror, 1.9, 2.6, 0.04, 8.6, 3.5, 8.48);
    cyl(v, M.ceramic, 0.1, 0.1, 0.3, 9.45, 2.72, 8.8, 10); rbox(v, M.towel, 0.5, 0.7, 0.12, 7.56, 3.3, 9.3, 0.05, 1);
    bake(v); I(v, 'Wash basin', 'Common basin outside the toilet, as on the plan'); collider(7.46, 8.46, 9.74, 9.92);
    const fm = U.glow(DEV.foyer, '#fff0d8', 4); const ml = box(flat, fm, 2.0, 0.06, 0.04, 8.6, 6.14, 8.5); ml.castShadow = false;
  }
  switchPanel(7.95, 4.3, 8.06, PI, ['foyer', 'living.main']);
  switchPanel(10.84, 4.3, 16.5, PI / 2, ['living.main', 'living.cove', 'living.fan', 'living.ac']);
  mandir();

  /* =====================================================================
     MASTER BEDROOM (south-east)
     ===================================================================== */
  bed(37.3, 14.17, 0, 6, 6, 'King bed',  { frame: M.walnut, head: M.sofaDark, duvet: M.beddingSand, throwM: M.cushTeal, cush: [[-1.2, M.cushTerra, 1.2], [1.2, M.cushTerra, 1.2], [0, M.cushCream, 1.0]] });
  nightstand(33.62, 11.55, 0); nightstand(40.98, 11.55, 0);
  device('bedSE.lamps', 'Master bedside lamps', 'bedSE'); U.point(DEV['bedSE.lamps'], 37.3, 3.6, 11.9, 13, 3.6);
  lamp(33.62, 1.6, 11.5, 'bedSE.lamps', 'Bedside lamp'); lamp(40.98, 1.6, 11.5, 'bedSE.lamps', 'Bedside lamp');
  { const rg = grp(flat, 37.6, 0, 15.9); rbox(rg, M.rugPlain, 7.2, 0.05, 5.0, 0, 0.012, 0, 0.02, 1).castShadow = false; I(rg, 'Wool rug'); }
  { // a compact dresser with a round mirror on the west wall
    const g = grp(flat), zc = 16.2;
    rbox(g, M.walnut, 1.2, 2.2, 2.2, 30.7, 0.45, zc, 0.04, 1); for (const z of [zc - 0.9, zc + 0.9]) for (const x of [30.3, 31.1]) cyl(g, M.black, 0.04, 0.03, 0.45, x, 0, z, 8);
    for (const z of [zc - 0.6, zc + 0.6]) for (const y of [1.0, 1.75]) box(g, M.brass, 0.03, 0.03, 0.4, 31.31, y + 0.3, z);
    box(g, M.darkWood, 0.012, 2.1, 0.012, 31.305, 0.5, zc); box(g, M.darkWood, 0.012, 0.012, 2.1, 31.305, 1.55, zc);
    const mr = cyl(g, M.mirror, 0.95, 0.95, 0.04, 0, 0, 0, 44); mr.rotation.z = PI / 2; mr.position.set(30.1, 5.0, zc);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.97, 0.04, 8, 48), M.brass); rim.rotation.y = PI / 2; rim.position.set(30.11, 5.0, zc); g.add(rim);
    vase(g, 30.7, 2.65, zc - 0.8, M.ceramic, 0.7); books(g, 30.7, 2.65, zc + 0.75, 3, 1.5); cyl(g, M.brass, 0.2, 0.2, 0.03, 30.7, 2.65, zc, 16);
    cyl(g, M.glassCab, 0.07, 0.07, 0.3, 30.65, 2.68, zc - 0.05, 8); cyl(g, M.glassCab, 0.06, 0.06, 0.22, 30.8, 2.68, zc + 0.1, 8);
    bake(g); I(g, 'Dresser and mirror'); collider(30.05, 15.05, 31.35, 17.35);
  }
  workCorner();
  plant(40.6, 19.3, 'areca', 0.62, M.potWhite);
  wardrobe(42.07, 12.86, -PI / 2, 4.1, 2.0, 'Master wardrobe', M.sandLam);
  fan(36.4, 15.9, 'bedSE.fan', 'Master bedroom fan', 'bedSE');
  ac(32.0, 7.55, 20.75, PI, 'bedSE.ac', 'Master bedroom AC', 'bedSE');           // south wall: its pipes cross the toilet ceiling to the screened service ledge
  curtain('bedSE', 'Master bedroom curtains', 'y', 41.7, 15.35, 20.72, M.curtainSand);
  switchPanel(30.07, 4.3, 14.5, PI / 2, ['bedSE.main', 'bedSE.cove', 'bedSE.lamps', 'bedSE.fan']);
  switchPanel(34.55, 4.3, 20.75, PI, ['toiS', 'exh.toiS']); switchPanel(41.4, 4.3, 20.75, PI, ['balcony']);
  frame(35.9, 7.9, 10.79, 0, 2.0, 2.6, M.art[6], 'Lotus line print', M.oak); frame(38.7, 7.9, 10.79, 0, 2.0, 2.6, M.art[5], 'Geometric print', M.oak);

  /* =====================================================================
     BEDROOM 2 (north-east)
     ===================================================================== */
  bed(36.6, 4.03, 0, 5, 6.5, 'Queen bed', { frame: M.oak, head: M.sofa, duvet: M.beddingGrey, throwM: M.throwTerra, cush: [[-0.9, M.cushSage, 1.1], [0.9, M.cushSage, 1.1]] });
  nightstand(33.3, 1.2, 0, M.oak); nightstand(39.9, 1.2, 0, M.oak);
  device('bedNE.lamps', 'Bedroom 2 bedside lamps', 'bedNE'); U.point(DEV['bedNE.lamps'], 36.6, 3.6, 1.5, 13, 3.6);
  lamp(33.3, 1.6, 1.15, 'bedNE.lamps', 'Bedside lamp'); lamp(39.9, 1.6, 1.15, 'bedNE.lamps', 'Bedside lamp');
  { const rg = grp(flat, 36.6, 0, 6.2); rbox(rg, M.rugPlain, 7.4, 0.05, 4.6, 0, 0.012, 0, 0.02, 1).castShadow = false; I(rg, 'Wool rug'); }
  { // wall-mounted TV and shelf on the south wall
    const g = grp(flat);
    rbox(g, M.oak, 4.4, 0.12, 0.8, 37.4, 2.2, 9.97, 0.03, 1); books(g, 35.9, 2.32, 9.95, 3, 0.2); plant(38.9, 9.95, 'small', 1, M.potTerra, 2.32);
    bake(g); I(g, 'Floating shelf');
    const d = device('tv2', 'Bedroom 2 television', 'bedNE', 'tv'), tv = makeTV(), tg = grp(flat, 37.4, 3.7, 10.36, PI); d.obj = tg;
    rbox(tg, M.black, 3.3, 1.92, 0.09, 0, 0, 0.045, 0.03, 2);
    const sm = new THREE.MeshStandardMaterial({ color: '#07080a', roughness: 0.14, metalness: 0.3, emissive: '#ffffff', emissiveMap: tv.texture, emissiveIntensity: 0 });
    const scr = new THREE.Mesh(new THREE.PlaneGeometry(3.18, 1.8), sm); scr.position.set(0, 0.96, 0.095); tg.add(scr);
    const tl = U.point(d, 37.4, 4.4, 8.2, 9, 4, '#a9c4ff');
    picture(scr, tv.texture, d);
    ANIM.push((dt, t) => { if (!d.on) return false; tv.draw(t * 10 + 40); tl.intensity = 2 * d.k * (0.8 + 0.2 * Math.sin(t * 1.1)); return true; });
    interactive(tg, { name: '43-inch television', hint: onoff('tv2'), click: toggler('tv2') });
  }
  wardrobe(42.07, 8.33, -PI / 2, 4.0, 2.0, 'Bedroom 2 wardrobe', M.whiteLam);
  fan(36.3, 5.4, 'bedNE.fan', 'Bedroom 2 fan', 'bedNE');
  ac(32.0, 7.55, 0.4, 0, 'bedNE.ac', 'Bedroom 2 AC', 'bedNE');                   // on the outside (north) wall, back to back with its outdoor unit in the duct
  curtain('bedNE', 'Bedroom 2 curtains', 'y', 41.7, 0.45, 5.9, M.curtainDark);
  switchPanel(30.07, 4.3, 6.55, PI / 2, ['bedNE.main', 'bedNE.cove', 'bedNE.lamps', 'bedNE.fan']); switchPanel(30.07, 4.3, 4.75, PI / 2, ['toiN', 'exh.toiN']);
  { // painted arch behind the bed, with two botanical prints
    const g = grp(flat, 36.6, 0, 0.392), am = M.S({ color: '#c29a85', roughness: 0.95 });
    const arc = new THREE.Mesh(new THREE.CircleGeometry(3.5, 40, 0, PI), am); arc.position.y = 4.6; const leg = new THREE.Mesh(new THREE.PlaneGeometry(7.0, 4.26), am); leg.position.y = 2.47; g.add(arc, leg); arc.receiveShadow = leg.receiveShadow = true;
    bake(g); I(g, 'Painted arch'); }
  frame(35.4, 7.2, 0.41, 0, 1.6, 2.1, M.art[4], 'Botanical print', M.oak); frame(37.8, 7.2, 0.41, 0, 1.6, 2.1, M.art[2], 'Abstract print', M.oak);
  plant(30.72, 5.9, 'snake', 0.68, M.potTerra);        // against the wall between the two doors, clear of the way to the washroom

  /* =====================================================================
     BEDROOM 3 (west): study and guest room
     ===================================================================== */
  bed(4.0, 19.8, PI / 2, 5, 6.5, 'Queen bed', { frame: M.oak, head: M.sofa, duvet: M.beddingBlue, throwM: M.cushMustard, cush: [[-0.9, M.cushCream, 1.1], [0.9, M.cushMustard, 1.0]] });
  nightstand(1.15, 23.5, PI / 2, M.oak);
  device('bedW.lamps', 'Bedroom 3 bedside lamp', 'bedW'); U.point(DEV['bedW.lamps'], 1.6, 3.4, 23.3, 11, 3.4);
  lamp(1.15, 1.6, 23.5, 'bedW.lamps', 'Bedside lamp');
  { // study desk on the north wall
    const g = grp(flat);
    rbox(g, M.oak, 4.6, 0.12, 1.8, 2.9, 2.33, 13.75, 0.03, 1); for (const x of [0.75, 5.05]) box(g, M.black, 0.07, 2.33, 1.5, x, 0, 13.75);
    rbox(g, M.oak, 1.3, 1.5, 1.6, 4.3, 0.8, 13.75, 0.03, 1); box(g, M.black, 0.5, 0.03, 0.03, 4.3, 1.9, 14.56); box(g, M.black, 0.5, 0.03, 0.03, 4.3, 1.2, 14.56);
    // laptop
    box(g, M.steel, 1.05, 0.04, 0.72, 2.8, 2.45, 13.85); const sc = box(g, M.screen, 1.05, 0.7, 0.03, 2.8, 2.47, 13.46); sc.rotation.x = -0.25;
    books(g, 4.5, 2.45, 13.5, 4, 0.3); cyl(g, M.ceramic, 0.13, 0.11, 0.3, 1.9, 2.45, 13.4, 12);
    for (let i = 0; i < 4; i++) cyl(g, [M.book1, M.book2, M.fruitG, M.black][i], 0.012, 0.012, 0.55, 1.9 + (i - 1.5) * 0.04, 2.5, 13.4, 5).rotation.z = (i - 1.5) * 0.12;
    // floating shelves
    for (const y of [4.7, 5.95]) rbox(g, M.oak, 4.3, 0.1, 0.72, 2.9, y, 13.2, 0.03, 1);
    booksUp(g, 1.0, 4.8, 13.2, 9); booksUp(g, 3.2, 6.05, 13.2, 7); sph(g, M.cushMustard, 0.25, 4.5, 6.3, 13.2);
    bake(g); I(g, 'Study desk and shelves'); collider(0.6, 12.82, 5.2, 14.7);
    plant(4.6, 13.2, 'small', 1, M.potWhite, 4.8); plant(1.3, 13.2, 'small', 0.9, M.potTerra, 6.05);
    const c = grp(flat, 2.9, 0, 15.45, PI);
    cyl(c, M.black, 0.05, 0.05, 1.3, 0, 0.12, 0, 8); for (let i = 0; i < 5; i++) { const a = i * 1.2566, l = box(c, M.black, 0.9, 0.06, 0.08, Math.cos(a) * 0.45, 0.06, Math.sin(a) * 0.45); l.rotation.y = -a; }
    rbox(c, M.cushTeal, 1.5, 0.25, 1.5, 0, 1.4, 0, 0.1); rbox(c, M.cushTeal, 1.45, 1.6, 0.2, 0, 1.75, -0.72, 0.09).rotation.x = -0.1;
    bake(c); I(c, 'Desk chair');
  }
  device('bedW.desk', 'Desk lamp', 'bedW'); U.point(DEV['bedW.desk'], 1.9, 3.7, 13.9, 9, 2.4);
  lamp(1.15, 2.45, 13.95, 'bedW.desk', 'Desk lamp', 'desk');
  { const rg = grp(flat, 8.9, 0, 18.4); const m = cyl(rg, M.rugSage, 1.2, 1.2, 0.05, 0, 0.012, 0, 40); m.castShadow = false; I(rg, 'Round rug');
    // painted mountain mural behind the bed
    const g = grp(flat, 0.415, 0, 0, PI / 2), tri = (pts, col) => { const sh = new THREE.Shape(); pts.forEach(([a, bb], i) => (i ? sh.lineTo(a, bb) : sh.moveTo(a, bb))); const m = new THREE.Mesh(new THREE.ShapeGeometry(sh), M.S({ color: col, roughness: 0.95 })); m.receiveShadow = true; g.add(m); return m; };
    tri([[-24.9, 0.34], [-21.2, 6.6], [-17.2, 0.34]], '#7f937a').position.z = 0.004; tri([[-22.6, 0.34], [-18.6, 5.2], [-14.8, 0.34]], '#c9a45a').position.z = 0.008; tri([[-19.4, 0.34], [-16.2, 4.0], [-13.0, 0.34]], '#5f7a6c').position.z = 0.012;
    bake(g); I(g, 'Painted mountain mural'); }
  wardrobe(8.3, 24.97, PI, 4.15, 1.9, 'Bedroom 3 wardrobe', M.whiteLam);
  fan(5.4, 19.6, 'bedW.fan', 'Bedroom 3 fan', 'bedW');
  ac(10.38, 7.55, 21.5, -PI / 2, 'bedW.ac', 'Bedroom 3 AC', 'bedW');             // beside the wardrobe: a short run over its loft to the outside wall
  outdoorUnits();                                                                 // after every indoor unit exists
  entrance();
  curtain('bedW', 'Bedroom 3 curtains', 'x', 24.6, 0.5, 5.72, M.curtainDark);
  switchPanel(6.7, 4.3, 12.84, 0, ['bedW.main', 'bedW.cove', 'bedW.lamps', 'bedW.fan']);
  frame(10.38, 6.6, 17.2, -PI / 2, 2.2, 2.8, M.art[5], 'Geometric print', M.oak);

  /* =====================================================================
     BATHROOMS: stone-look wall tile with a finger-tile feature wall, matt black fittings, backlit mirrors, exhaust fans
     ===================================================================== */
  const fit = M.black;
  function wc(x, z, ry, hw = 1.7) {
    const g = grp(flat, x, 0, z, ry), b = new Batch(FT);                      // back against local -z, bowl toward +z
    b.box({ all: M.bathWall, py: M.marble }, -hw, hw, 0, 3.7, 0, 0.62); b.build(g);   // tiled ledge hiding the cistern
    rbox(g, fit, 0.74, 0.48, 0.04, 0, 2.7, 0.64, 0.03, 1); for (const sx of [-0.17, 0.17]) rbox(g, M.steel, 0.27, 0.32, 0.03, sx, 2.78, 0.665, 0.03, 1);   // dual flush plate
    rbox(g, M.ceramic, 0.95, 0.82, 0.55, 0, 0.62, 0.88, 0.12, 3);
    lathe(g, M.ceramic, [[0, 0], [0.36, 0], [0.5, 0.22], [0.58, 0.6], [0.6, 0.9], [0.52, 0.92], [0.42, 0.42], [0, 0.36]], 0, 0.55, 1.45, 28).scale.set(1, 1, 1.3);
    cyl(g, M.ceramic, 0.6, 0.6, 0.06, 0, 1.47, 1.45, 28).scale.set(1, 1, 1.3);
    box(g, fit, 0.1, 0.34, 0.08, 1.1, 2.0, 0.66); rbox(g, M.steel, 0.09, 0.42, 0.14, 1.1, 2.05, 0.76, 0.03, 1);                  // jet spray on its holder
    const hose = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(1.1, 2.05, 0.8), new THREE.Vector3(1.25, 1.2, 0.95), new THREE.Vector3(1.18, 0.7, 0.75), new THREE.Vector3(1.12, 0.9, 0.64)]), 16, 0.022, 6), M.steel); g.add(hose);
    box(g, fit, 0.5, 0.04, 0.04, -1.0, 2.35, 0.78); const roll = cyl(g, M.paper, 0.17, 0.17, 0.38, 0, 0, 0, 16); roll.rotation.z = PI / 2; roll.position.set(-1.0, 2.18, 0.8);
    cyl(g, fit, 0.13, 0.11, 0.52, 1.15, 0, 1.0, 14); cyl(g, M.steel, 0.02, 0.02, 0.85, 1.15, 0.5, 1.0, 6);                          // brush
    bake(g); I(g, 'Wall-hung WC', 'Concealed cistern, soft-close seat and jet spray'); foot(x, z, ry, 3.4, 2.6);
  }
  function shower(x, y, z, ry, id, name, room, shelf = -0.85) {
    const d = device(id, name, room, 'shower'), g = grp(flat, x, y, z, ry); d.obj = g;   // on a wall, facing local +z; y = rain-head height
    box(g, fit, 0.07, 0.07, 1.5, 0, 0, 0.75); rbox(g, fit, 1.05, 0.06, 1.05, 0, -0.1, 1.32, 0.02, 1);                              // arm and square rain head
    rbox(g, fit, 0.5, 0.95, 0.06, 0, -3.75, 0.03, 0.03, 1); for (const dy of [-3.6, -3.15]) rbox(g, M.steel, 0.2, 0.2, 0.13, 0, dy, 0.09, 0.06, 2);   // thermostatic mixer
    box(g, fit, 0.05, 2.4, 0.05, 0.95, -3.5, 0.16); rbox(g, fit, 0.13, 0.5, 0.09, 0.95, -1.75, 0.22, 0.03, 1);                    // hand shower on a slide rail
    const hs = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0.95, -1.7, 0.22), new THREE.Vector3(0.75, -3.6, 0.3), new THREE.Vector3(0.3, -3.5, 0.12), new THREE.Vector3(0.12, -3.2, 0.06)]), 16, 0.02, 6), M.steel); g.add(hs);
    box(g, M.marble, 0.9, 0.07, 0.42, shelf, -3.5, 0.21);                                                                         // stone shelf with bottles
    for (let i = 0; i < 3; i++) cyl(g, [M.cushTeal, M.ceramic, M.cushMustard][i], 0.09, 0.09, 0.42 - i * 0.07, shelf - 0.26 + i * 0.26, -3.43, 0.22, 10);
    box(g, M.steel, 2.3, 0.02, 0.24, 0, -y + 0.03, 0.42);                                                                          // linear drain
    bake(g);
    const gm = U.glow(DEV[room], '#fff0d8', 3.5), led = box(g, gm, 0.85, 0.03, 0.04, shelf, -3.55, 0.4); led.castShadow = false; led.userData.keep = true;
    const wm = M.water.clone(); wm.opacity = 0;
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.85, y - 0.2, 20, 6, true), wm); cone.position.set(0, -(y - 0.2) / 2 - 0.1, 1.32); cone.userData.keep = true; cone.castShadow = false; g.add(cone);
    d.fx.push(k => { wm.opacity = 0.35 * k; });
    interactive(g, { name, hint: () => d.on ? 'Running · click to stop' : 'Click to run the shower', click: toggler(id) });
  }
  // fixed clear-glass shower screen in a black channel, braced to the wall
  function screen(x0, z0, x1, z1) {
    const g = grp(flat), along = Math.abs(z1 - z0) > Math.abs(x1 - x0), len = along ? Math.abs(z1 - z0) : Math.abs(x1 - x0), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
    const gl = along ? box(g, M.glass, 0.04, 6.6, len, cx, 0.08, cz) : box(g, M.glass, len, 6.6, 0.04, cx, 0.08, cz); gl.castShadow = false; gl.renderOrder = 3; gl.userData.keep = true;
    if (along) { box(g, fit, 0.1, 0.08, len, cx, 0, cz); box(g, fit, 0.06, 0.06, len, cx, 6.68, cz); } else { box(g, fit, len, 0.08, 0.1, cx, 0, cz); box(g, fit, len, 0.06, 0.06, cx, 6.68, cz); }
    bake(g); I(g, 'Shower screen', 'Fixed clear glass in a matt black channel');
  }
  function vanity(x0, z0, x1, z1, mirrorAt, dev, name) {
    const g = grp(flat), b = new Batch(FT), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, [mx, mz, mry] = mirrorAt;
    b.box(M.walnutW, x0 + 0.04, x1 - 0.04, 1.5, 2.55, z0 + 0.04, z1 - 0.04); b.box(M.marble, x0, x1, 2.55, 2.67, z0, z1); b.build(g);   // floating drawer unit, stone top
    lathe(g, M.ceramic, [[0, 0.02], [0.25, 0.02], [0.5, 0.28], [0.54, 0.33], [0.48, 0.33], [0.24, 0.1], [0, 0.1]], cx, 2.67, cz, 28);
    const sp = grp(g, mx, 3.35, mz, mry); box(sp, fit, 0.06, 0.06, 0.62, 0, 0, 0.31); box(sp, fit, 0.06, 0.12, 0.06, 0, -0.12, 0.6); rbox(sp, fit, 0.12, 0.2, 0.08, 0.3, -0.06, 0.04, 0.03, 1);   // wall-mounted spout and lever
    const m = grp(g, mx, 5.0, mz, mry), md = cyl(m, M.mirror, 0.92, 0.92, 0.03, 0, 0, 0, 44); md.rotation.x = PI / 2; md.position.set(0, 0, 0.075);
    cyl(g, fit, 0.07, 0.07, 0.34, x0 + 0.25, 2.67, z0 + 0.25, 10); cyl(g, fit, 0.02, 0.02, 0.12, x0 + 0.25, 3.01, z0 + 0.25, 6);                                       // soap dispenser
    rbox(g, M.towelTeal, 0.5, 0.18, 0.36, x1 - 0.36, 2.67, z1 - 0.3, 0.05, 1);
    bake(g); I(g, name, 'Floating vanity with counter basin, wall mixer and backlit mirror'); collider(x0, z0, x1, z1);
    const gm = U.glow(dev, '#fff0d8', 3.5);
    const halo = grp(flat, mx, 5.0, mz, mry), hd = cyl(halo, gm, 1.0, 1.0, 0.03, 0, 0, 0, 44); hd.rotation.x = PI / 2; hd.position.set(0, 0, 0.04); hd.castShadow = false;
    const under = box(flat, gm, x1 - x0 - 0.3, 0.03, z1 - z0 - 0.3, cx, 1.46, cz); under.castShadow = false;
  }
  function ladder(x, z, ry) {                                                    // towel ladder on a wall, facing local +z
    const g = grp(flat, x, 0, z, ry);
    for (const sx of [-0.75, 0.75]) box(g, fit, 0.06, 3.4, 0.06, sx, 2.2, 0.16);
    for (let i = 0; i < 6; i++) box(g, fit, 1.5, 0.05, 0.05, 0, 2.4 + i * 0.6, 0.16);
    rbox(g, M.towel, 1.2, 1.1, 0.1, 0, 3.55, 0.2, 0.04, 1); rbox(g, M.towelTeal, 1.2, 0.7, 0.1, 0, 2.45, 0.2, 0.04, 1);
    bake(g); I(g, 'Towel ladder');
  }
  function exhaust(x, y, z, ry, id) {                                            // wall exhaust fan, faces local +z
    const d = DEV[id], g = grp(flat, x, y, z, ry); d.obj = g;
    rbox(g, M.plastic, 1.05, 1.05, 0.2, 0, -0.525, 0.1, 0.08, 2);
    for (const rr of [0.44, 0.3, 0.16]) { const t = new THREE.Mesh(new THREE.TorusGeometry(rr, 0.018, 6, 28), M.plastic); t.position.set(0, 0, 0.21); g.add(t); }
    box(g, M.plastic, 0.9, 0.03, 0.03, 0, -0.015, 0.21); box(g, M.plastic, 0.03, 0.9, 0.03, 0, -0.45, 0.21);
    const back = cyl(g, M.blackMatte, 0.45, 0.45, 0.02, 0, 0, 0, 24); back.rotation.x = PI / 2; back.position.set(0, 0, 0.12);
    bake(g);
    const rot = grp(g, 0, 0, 0.16); rot.userData.keep = true;
    for (let i = 0; i < 5; i++) { const bl = grp(rot); bl.rotation.z = i * 1.2566; const m = box(bl, M.steel, 0.34, 0.15, 0.015, 0.22, -0.075, 0); m.rotation.x = 0.5; m.castShadow = false; }
    cyl(rot, M.plastic, 0.07, 0.07, 0.06, 0, 0, 0, 12).rotation.x = PI / 2;
    const lm = new THREE.MeshBasicMaterial({ color: '#23262a' }), led = box(g, lm, 0.06, 0.06, 0.02, 0.42, -0.98, 0.2); led.userData.keep = true; led.castShadow = false;
    let sp = 0;
    d.fx.push(k => { lm.color.set(k > 0.5 ? '#7fe3ff' : '#23262a'); });
    ANIM.push(dt => { sp += ((d.on ? 1 : 0) - sp) * Math.min(1, dt * 2); if (sp > 0.003) { rot.rotation.z -= sp * dt * 30; return true; } return false; });
    interactive(g, { name: d.name, hint: () => d.on ? 'Running · click to stop' : 'Click to run', click: toggler(id) });
  }
  const geyser = (x, y, z, ry) => { const g = grp(flat, x, y, z, ry); rbox(g, M.plastic, 1.5, 0.95, 0.5, 0, -0.5, 0.25, 0.12, 3); box(g, M.steel, 0.5, 0.04, 0.02, 0, -0.3, 0.51); bake(g); I(g, 'Instant water heater'); };
  const mat = (x, z, w, d) => { const g = grp(flat, x, 0, z); rbox(g, M.towel, w, 0.05, d, 0, 0.03, 0, 0.02, 1).castShadow = false; I(g, 'Bath mat'); };

  // attached toilet, Bedroom 2: feature wall on the north, WC, walk-in shower, vanity by the door
  wc(24.2, 0.38, 0, 1.33); exhaust(26.1, 7.05, 0.22, 0, 'exh.toiN');
  shower(26.75, 7.0, 0.38, 0, 'shower.toiN', 'Rain shower', 'toiN'); screen(27.85, 0.38, 27.85, 2.75);
  vanity(27.95, 0.42, 29.6, 1.8, [28.78, 0.4, 0], DEV.toiN, 'Vanity basin'); ladder(24.9, 4.36, PI); geyser(23.6, 8.3, 4.34, PI); mat(28.7, 2.7, 1.6, 1.0);
  // master toilet: feature wall on the south
  wc(30.05, 23.1, PI / 2); exhaust(31.9, 7.05, 25.1, PI, 'exh.toiS');
  shower(33.9, 7.0, 24.95, PI, 'shower.toiS', 'Rain shower', 'toiS'); screen(35.3, 22.75, 35.3, 24.95); screen(32.35, 23.4, 32.35, 24.95);
  vanity(35.7, 23.75, 37.52, 24.92, [36.6, 24.93, PI], DEV.toiS, 'Vanity basin'); ladder(33.1, 21.2, 0); geyser(31.1, 8.3, 21.22, 0); mat(36.3, 22.9, 1.0, 1.5);
  // common toilet: drawn with an Indian pan in the prospectus, fitted here with a wall-hung WC to match the others
  { // Indian pan, as the prospectus draws it, on a raised tiled platform with a wall flush valve and jet spray
    const g = grp(flat, 2.15, 0, 10.5), b = new Batch(FT);
    b.box({ all: M.bathWall, py: M.bathFloor }, -1.7, 1.75, 0.02, 0.3, -1.45, 1.45); b.build(g);
    rbox(g, M.ceramic, 2.05, 0.1, 1.35, 0, 0.3, 0, 0.05, 1);
    const pan = cyl(g, M.blackMatte, 0.34, 0.28, 0.05, 0.12, 0.36, 0, 24); pan.scale.set(1.75, 1, 0.8);
    for (const sz of [-1, 1]) { rbox(g, M.ceramic, 1.25, 0.05, 0.3, -0.05, 0.4, sz * 0.5, 0.02, 1); for (let i = 0; i < 5; i++) box(g, M.plastic, 0.02, 0.012, 0.26, -0.55 + i * 0.25, 0.45, sz * 0.5); }
    rbox(g, M.steel, 0.3, 0.3, 0.05, -1.72, 2.9, 0.0, 0.03, 1).position.x = -1.73; cyl(g, M.steel, 0.07, 0.07, 0.06, -1.7, 3.02, 0, 12).rotation.z = PI / 2;      // flush valve on the wall
    box(g, M.black, 0.08, 0.34, 0.1, -1.7, 1.7, 0.9); rbox(g, M.steel, 0.14, 0.42, 0.09, -1.62, 1.75, 0.9, 0.03, 1);
    bake(g); I(g, 'Indian-style WC', 'As drawn in the prospectus for the common toilet'); collider(0.4, 9.05, 3.9, 11.95);
  }
  exhaust(2.1, 7.05, 8.3, 0, 'exh.toiC');
  shower(5.1, 7.0, 8.46, 0, 'shower.toiC', 'Rain shower', 'toiC'); screen(3.75, 8.46, 3.75, 10.5);
  ladder(2.7, 12.49, PI); geyser(6.2, 8.3, 12.47, PI); mat(5.1, 11.0, 1.6, 1.0);
  switchPanel(7.46, 4.3, 9.45, PI / 2, ['toiC', 'exh.toiC']);
  // storage in each bathroom: a cupboard over the WC (or on a free wall) and an open shelf near the basin, each with its own light strip
  bathCupboard(24.2, 4.3, 0.4, 0, 1.5, 1.6, DEV.toiN, 'Attached toilet cupboard'); bathShelf(29.61, 4.25, 1.15, -PI / 2, DEV.toiN);
  bathCupboard(30.07, 4.6, 23.1, PI / 2, 1.6, 1.9, DEV.toiS, 'Master toilet cupboard'); bathShelf(37.54, 4.25, 24.3, -PI / 2, DEV.toiS);
  bathCupboard(4.9, 4.4, 12.47, PI, 1.5, 1.8, DEV.toiC, 'Common toilet cupboard'); bathShelf(7.03, 4.25, 9.25, -PI / 2, DEV.toiC);

  /* =====================================================================
     WASH AREA and BALCONY
     ===================================================================== */
  {
    const d = device('washer', 'Washing machine', 'wash', 'washer'), g = grp(flat, 28.5, 0, 22.35, 0); d.obj = g;
    rbox(g, M.plastic, 2.0, 2.8, 2.0, 0, 0.05, 0, 0.06, 2); box(g, M.blackMatte, 1.8, 0.35, 0.02, 0, 2.4, 1.005);
    const lm = new THREE.MeshBasicMaterial({ color: '#23262a' }); const led = box(g, lm, 0.5, 0.12, 0.02, 0.5, 2.5, 1.015); led.userData.keep = true; led.castShadow = false;
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.1, 10, 32), M.steel); ring.position.set(0, 1.25, 1.02); g.add(ring);
    bake(g);
    const drum = grp(g, 0, 1.25, 1.0); drum.userData.keep = true;
    const gl = cyl(drum, M.glassCab, 0.58, 0.58, 0.04, 0, 0, 0, 24); gl.rotation.x = PI / 2; gl.position.set(0, 0, 0.02); gl.castShadow = false;
    for (let i = 0; i < 3; i++) { const a = i * 2.094; rbox(drum, [M.clothA, M.clothC, M.clothD][i], 0.4, 0.3, 0.05, Math.cos(a) * 0.25, Math.sin(a) * 0.25 - 0.15, -0.03, 0.08, 1); }
    d.fx.push(k => { lm.color.set(k > 0.5 ? '#7fe3ff' : '#23262a'); });
    ANIM.push(dt => { if (d.k < 0.01) return false; drum.rotation.z -= dt * 7 * d.k; return true; });
    interactive(g, { name: 'Front-load washing machine', hint: () => d.on ? 'Spinning · click to stop' : 'Click to start a cycle', click: toggler('washer') }); collider(27.45, 21.3, 29.6, 23.4);
    const s = grp(flat), b = new Batch(FT);
    b.box(M.whiteLam, 23.95, 26.0, 1.2, 2.6, 21.22, 22.75); b.box(M.graniteW, 23.9, 26.05, 2.6, 2.72, 21.2, 22.82); b.build(s);
    box(s, M.steel, 1.5, 0.03, 1.1, 24.95, 2.72, 22.0); box(s, M.black, 1.3, 0.4, 0.9, 24.95, 2.3, 22.0).castShadow = false;
    cyl(s, M.chrome, 0.03, 0.04, 0.8, 24.95, 2.72, 21.4, 8);
    rbox(s, M.rattan, 1.3, 1.5, 1.1, 26.75, 0, 21.95, 0.2, 3); rbox(s, M.clothD, 1.0, 0.25, 0.8, 26.75, 1.42, 21.95, 0.1, 2);
    // ceiling drying rack with a few clothes
    for (const z of [23.6, 24.3]) { const rd = cyl(s, M.steel, 0.03, 0.03, 6.6, 0, 0, 0, 6); rd.rotation.z = PI / 2; rd.position.set(24.8, 7.8, z); }
    const cl = [M.clothA, M.clothB, M.clothC, M.clothD, M.clothE, M.towelTeal];
    for (let i = 0; i < 6; i++) box(s, cl[i], 0.85, 1.5 + (i % 3) * 0.5, 0.04, 22.1 + i * 1.05, 7.75 - (1.5 + (i % 3) * 0.5), i % 2 ? 23.6 : 24.3);
    cyl(s, M.playBlue, 0.42, 0.36, 0.8, 21.75, 0, 24.5, 16);
    bake(s); I(s, 'Utility sink, laundry basket and drying rack'); collider(23.9, 21.2, 26.05, 22.82);
  }
  switchPanel(24.4, 4.3, 21.22, 0, ['wash']);
  {
    const g = grp(flat, 40.55, 0, 23.55, -0.7);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) cyl(g, M.black, 0.045, 0.04, 1.1, sx * 0.85, 0, sz * 0.8, 8);
    rbox(g, M.rattan, 1.95, 0.25, 1.85, 0, 1.05, 0, 0.1); rbox(g, M.rattan, 1.95, 1.5, 0.22, 0, 1.2, -0.85, 0.1).rotation.x = -0.2;
    for (const sx of [-1, 1]) rbox(g, M.rattan, 0.2, 0.75, 1.8, sx * 0.9, 1.1, 0, 0.08);
    rbox(g, M.cushCream, 1.55, 0.3, 1.5, 0, 1.3, 0.05, 0.12); rbox(g, M.cushTerra, 1.1, 0.95, 0.35, 0, 1.6, -0.6, 0.15).rotation.x = -0.3;
    bake(g); I(g, 'Balcony lounge chair', 'A chair is drawn here on the plan');
    const t = grp(flat, 38.75, 0, 24.5); cyl(t, M.oak, 0.5, 0.5, 0.07, 0, 1.4, 0, 22); cyl(t, M.black, 0.04, 0.04, 1.4, 0, 0, 0, 8); cyl(t, M.black, 0.32, 0.34, 0.04, 0, 0, 0, 18);
    cyl(t, M.ceramic, 0.12, 0.1, 0.25, 0.1, 1.47, 0, 12); bake(t); I(t, 'Side table');
    plant(43.2, 26.0, 'snake', 0.7, M.potTerra);
  }

  // the proposed "evening" picture: what comes on automatically at dusk
  return {
    evening: ['mandir', 'mandir.diya', 'bedSE.desk', 'workstation', 'bedSE.cove', 'bedNE.cove', 'living.main', 'living.cove', 'dining', 'kitchen.main', 'kitchen.under', 'crockery', 'foyer', 'tv.back', 'cornerlamp', 'floorlamp', 'bedSE.lamps', 'bedNE.lamps', 'bedW.desk', 'balcony', 'lobby'],
    night: ['living.cove', 'tv.back', 'cornerlamp', 'bedSE.lamps', 'bedNE.lamps', 'bedW.lamps', 'kitchen.under', 'lobby', 'balcony'],
  };
}
