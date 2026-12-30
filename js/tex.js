// Procedural textures and the material library. Everything is drawn on canvases: no image files.
import * as THREE from 'three';
import { rng } from './core.js';

function cv(w, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })];
}
// world-tiled texture: one repeat spans `size` metres (batched geometry carries uv in metres)
function T(c, size = 1, sizeY = size, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1 / size, 1 / sizeY);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; return t;
}
// object-local texture: uv runs 0..1 over each face
function L(c, rx = 1, ry = rx, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8; return t;
}
function grain(x, w, h, amt, r) {
  const id = x.getImageData(0, 0, w, h), d = id.data;
  for (let i = 0; i < d.length; i += 4) { const n = (r() - 0.5) * amt; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  x.putImageData(id, 0, 0);
}
function clouds(x, w, h, colors, n, r, a = 0.08, rad = 0.35) {
  for (let i = 0; i < n; i++) {
    const cx = r() * w, cy = r() * h, R = (0.1 + r() * rad) * w;
    const g = x.createRadialGradient(cx, cy, 0, cx, cy, R);
    const col = colors[(r() * colors.length) | 0];
    g.addColorStop(0, col); g.addColorStop(1, 'rgba(0,0,0,0)');
    x.globalAlpha = a * (0.5 + r()); x.fillStyle = g; x.fillRect(cx - R, cy - R, R * 2, R * 2);
  }
  x.globalAlpha = 1;
}

/* ---------- painters ---------- */
function woodCanvas(base, hi, lo, seed, horiz = false, size = 512) {
  const [c, x] = cv(size), r = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  if (horiz) { x.translate(size, 0); x.rotate(Math.PI / 2); }
  for (let i = 0; i < 1100; i++) {
    const px = r() * size; let y = -10, dx = 0;
    x.strokeStyle = r() < 0.5 ? hi : lo; x.globalAlpha = 0.03 + r() * 0.1; x.lineWidth = 0.5 + r() * 2.4;
    x.beginPath(); x.moveTo(px, y);
    while (y < size + 10) { y += 30 + r() * 70; dx += (r() - 0.5) * 6; x.lineTo(px + dx, y); }
    x.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const cx = r() * size, cy = r() * size; x.strokeStyle = lo; x.globalAlpha = 0.06;
    for (let k = 1; k < 7; k++) { x.lineWidth = 1 + r(); x.beginPath(); x.ellipse(cx, cy, k * 5 + r() * 3, k * 40 + r() * 20, 0, 0, Math.PI * 2); x.stroke(); }
  }
  x.globalAlpha = 1; x.setTransform(1, 0, 0, 1, 0, 0);
  grain(x, size, size, 10, r);
  return c;
}
function plankCanvas(seed) {
  const S = 1024, rows = 8, ph = S / rows, [c, x] = cv(S), r = rng(seed);
  const src = woodCanvas('#b68f62', '#d2ae82', '#8a6642', seed + 1, true, 1024);
  for (let i = 0; i < rows; i++) {
    let px = -r() * 400;
    while (px < S) {
      const len = 380 + r() * 420;
      x.save(); x.beginPath(); x.rect(px, i * ph, len, ph); x.clip();
      x.drawImage(src, px - r() * 200, i * ph - r() * 600);
      x.globalAlpha = 0.16 * r(); x.fillStyle = r() < 0.5 ? '#5d4027' : '#f1d9b4'; x.fillRect(px, i * ph, len, ph);
      x.restore(); x.globalAlpha = 1;
      x.fillStyle = 'rgba(60,40,24,0.55)'; x.fillRect(px + len - 1.5, i * ph, 2, ph);
      px += len;
    }
    x.fillStyle = 'rgba(60,40,24,0.5)'; x.fillRect(0, i * ph - 1, S, 2);
  }
  return c;
}
function marbleCanvas(base, veins, seed, size = 1024) {
  const [c, x] = cv(size), r = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  clouds(x, size, size, ['#ffffff', veins[0]], 28, r, 0.07, 0.4);
  x.filter = 'blur(1.2px)';
  for (let i = 0; i < 16; i++) {
    let px = r() * size, py = r() * size, ang = r() * Math.PI * 2;
    x.strokeStyle = veins[(r() * veins.length) | 0]; x.globalAlpha = 0.12 + r() * 0.3; x.lineWidth = 0.6 + r() * 3;
    x.beginPath(); x.moveTo(px, py);
    for (let k = 0; k < 40; k++) { ang += (r() - 0.5) * 0.7; px += Math.cos(ang) * 30; py += Math.sin(ang) * 30; x.lineTo(px, py); }
    x.stroke();
  }
  x.filter = 'none'; x.globalAlpha = 1;
  grain(x, size, size, 5, r);
  return c;
}
function tileCanvas({ size = 1024, nx = 2, ny = 2, base, tones, grout = '#cfc8bc', gw = 3, seed = 1, cloud = 0.06, offset = false }) {
  const [c, x] = cv(size), r = rng(seed), tw = size / nx, th = size / ny;
  x.fillStyle = grout; x.fillRect(0, 0, size, size);
  for (let j = 0; j < ny; j++) for (let i = -1; i < nx; i++) {
    const ox = i * tw + (offset && j % 2 ? tw / 2 : 0);
    x.save(); x.beginPath(); x.rect(ox + gw / 2, j * th + gw / 2, tw - gw, th - gw); x.clip();
    x.fillStyle = base; x.fillRect(ox, j * th, tw, th);
    x.globalAlpha = 0.5 * r(); x.fillStyle = tones[(r() * tones.length) | 0]; x.fillRect(ox, j * th, tw, th); x.globalAlpha = 1;
    if (cloud) { x.translate(ox, j * th); clouds(x, tw, th, tones, 6, r, cloud, 0.6); }
    x.restore();
  }
  grain(x, size, size, 6, r);
  return c;
}
function speckleCanvas(base, specks, seed, n = 9000, size = 512) {
  const [c, x] = cv(size), r = rng(seed);
  x.fillStyle = base; x.fillRect(0, 0, size, size);
  for (let i = 0; i < n; i++) {
    x.fillStyle = specks[(r() * specks.length) | 0]; x.globalAlpha = 0.15 + r() * 0.6;
    const s = 0.5 + r() * 2.2; x.fillRect(r() * size, r() * size, s, s);
  }
  x.globalAlpha = 1; return c;
}
function weaveCanvas(seed, size = 128, step = 4) {
  const [c, x] = cv(size), r = rng(seed);
  x.fillStyle = '#d9d9d9'; x.fillRect(0, 0, size, size);
  for (let j = 0; j < size; j += step) for (let i = 0; i < size; i += step) {
    const v = ((i / step + j / step) % 2 ? 196 : 232) + (r() - 0.5) * 26;
    x.fillStyle = `rgb(${v},${v},${v})`; x.fillRect(i, j, step, step);
  }
  return c;
}
function boucleCanvas(seed, size = 256) {
  const [c, x] = cv(size), r = rng(seed);
  x.fillStyle = '#cfcfcf'; x.fillRect(0, 0, size, size);
  for (let i = 0; i < 5200; i++) {
    const v = 150 + r() * 105; x.fillStyle = `rgb(${v},${v},${v})`; x.globalAlpha = 0.6;
    x.beginPath(); x.arc(r() * size, r() * size, 1 + r() * 2.2, 0, 7); x.fill();
  }
  x.globalAlpha = 1; return c;
}
function noiseCanvas(seed, size = 256, amt = 60) {
  const [c, x] = cv(size), r = rng(seed);
  x.fillStyle = '#808080'; x.fillRect(0, 0, size, size);
  clouds(x, size, size, ['#a0a0a0', '#606060'], 40, r, 0.25, 0.2);
  grain(x, size, size, amt, r); return c;
}
function facadeCanvas(seed) {
  const S = 512, [c, x] = cv(S), r = rng(seed);
  x.fillStyle = '#96514b'; x.fillRect(0, 0, S, S);
  clouds(x, S, S, ['#a85d55', '#84433f', '#9c5650'], 40, r, 0.12, 0.3);
  x.fillStyle = 'rgba(52,22,20,0.4)';
  x.fillRect(0, 0, 3, S); x.fillRect(S / 2, 0, 2, S); x.fillRect(0, 0, S, 2);
  grain(x, S, S, 9, r); return c;
}
function paverCanvas(seed) {
  const S = 512, [c, x] = cv(S), r = rng(seed), bw = 64, bh = 32;
  x.fillStyle = '#8f8f8b'; x.fillRect(0, 0, S, S);
  for (let j = 0; j < S / bh; j++) for (let i = -1; i < S / bw; i++) {
    const v = 168 + r() * 34; x.fillStyle = `rgb(${v},${v - 2},${v - 7})`;
    x.fillRect(i * bw + (j % 2 ? bw / 2 : 0) + 1, j * bh + 1, bw - 2, bh - 2);
  }
  grain(x, S, S, 14, r); return c;
}
function grassCanvas(seed) {
  const S = 512, [c, x] = cv(S), r = rng(seed);
  x.fillStyle = '#4f7d3a'; x.fillRect(0, 0, S, S);
  clouds(x, S, S, ['#6b9a48', '#3d6a2f', '#7fa957'], 60, r, 0.2, 0.2);
  for (let i = 0; i < 9000; i++) {
    x.strokeStyle = r() < 0.5 ? '#86b25c' : '#34602a'; x.globalAlpha = 0.25; x.lineWidth = 1;
    const px = r() * S, py = r() * S; x.beginPath(); x.moveTo(px, py); x.lineTo(px + (r() - 0.5) * 4, py - 2 - r() * 5); x.stroke();
  }
  x.globalAlpha = 1; return c;
}
function rugCanvas(seed) {
  const W = 1024, H = 768, [c, x] = cv(W, H), r = rng(seed);
  x.fillStyle = '#e6dece'; x.fillRect(0, 0, W, H);
  clouds(x, W, H, ['#f3ecdf', '#d6ccb9'], 30, r, 0.2, 0.3);
  const cols = ['#b8644f', '#7d8f78', '#3c3f45', '#c9a36a'];
  for (let i = 0; i < 9; i++) {
    x.fillStyle = cols[i % cols.length]; x.globalAlpha = 0.5 + r() * 0.35;
    const px = 80 + r() * (W - 300), py = 60 + r() * (H - 260), w = 90 + r() * 220, h = 70 + r() * 180;
    x.beginPath();
    if (r() < 0.5) x.ellipse(px + w / 2, py + h / 2, w / 2, h / 2, r() * 3, 0, Math.PI * (1 + r())); else x.roundRect(px, py, w, h, 40 * r());
    x.fill();
  }
  x.globalAlpha = 0.8; x.strokeStyle = '#3c3f45'; x.lineWidth = 3;
  for (let i = 0; i < 5; i++) { x.beginPath(); x.moveTo(r() * W, r() * H); x.bezierCurveTo(r() * W, r() * H, r() * W, r() * H, r() * W, r() * H); x.stroke(); }
  x.globalAlpha = 1; x.strokeStyle = '#cfc4ae'; x.lineWidth = 22; x.strokeRect(11, 11, W - 22, H - 22);
  grain(x, W, H, 22, r); return c;
}
function artCanvas(kind, seed) {
  const W = kind === 3 ? 1024 : 512, H = 640, [c, x] = cv(W, H), r = rng(seed);
  x.fillStyle = '#efe8dc'; x.fillRect(0, 0, W, H);
  if (kind === 0) {           // stacked arches
    const cols = ['#b5614c', '#d9a27a', '#7f9079', '#33454d'];
    for (let i = 0; i < 4; i++) { x.fillStyle = cols[i]; x.beginPath(); x.arc(W / 2, H * 0.78, 210 - i * 48, Math.PI, 0); x.lineTo(W / 2 + 210 - i * 48, H * 0.86); x.lineTo(W / 2 - 210 + i * 48, H * 0.86); x.fill(); }
    x.fillStyle = '#d9a441'; x.beginPath(); x.arc(W * 0.72, H * 0.2, 46, 0, 7); x.fill();
  } else if (kind === 1) {    // horizon and sun
    x.fillStyle = '#d98f5c'; x.beginPath(); x.arc(W / 2, H * 0.42, 120, 0, 7); x.fill();
    const cols = ['#33454d', '#5d7a78', '#9ab0a2'];
    for (let i = 0; i < 3; i++) {
      x.fillStyle = cols[i]; x.beginPath(); x.moveTo(0, H);
      for (let px = 0; px <= W; px += 16) x.lineTo(px, H * (0.56 + i * 0.12) + Math.sin(px * 0.012 + i * 2) * 26 + Math.sin(px * 0.03 + i) * 9);
      x.lineTo(W, H); x.fill();
    }
  } else if (kind === 2) {    // colour fields with line work
    const cols = ['#7f9079', '#c8b79b', '#b5614c', '#2f3a40', '#e2c58b'];
    for (let i = 0; i < 6; i++) { x.fillStyle = cols[(r() * cols.length) | 0]; x.globalAlpha = 0.85; x.fillRect(40 + r() * 280, 40 + r() * 380, 90 + r() * 180, 90 + r() * 200); }
    x.globalAlpha = 1; x.strokeStyle = '#1f2529'; x.lineWidth = 3;
    x.beginPath(); x.arc(W * 0.4, H * 0.45, 150, 0.4, 4.2); x.stroke();
    x.beginPath(); x.moveTo(60, H * 0.8); x.lineTo(W - 60, H * 0.3); x.stroke();
  } else if (kind === 3) {    // wide layered wash, like a coastline at dusk, with fine gold lines
    const bands = ['#e9dcc6', '#d9b48f', '#c58a6a', '#8fa39a', '#4f6a6c', '#2f4448'];
    bands.forEach((col, i) => {
      x.fillStyle = col; x.beginPath(); x.moveTo(0, H);
      const y0 = H * (0.12 + i * 0.15);
      for (let px = 0; px <= W; px += 12) x.lineTo(px, y0 + Math.sin(px * 0.006 + i * 1.7) * 34 + Math.sin(px * 0.021 + i * 3.1) * 12 + (r() - 0.5) * 5);
      x.lineTo(W, H); x.fill();
    });
    clouds(x, W, H, ['#fff4e2', '#3a4a4c'], 30, r, 0.09, 0.3);
    x.strokeStyle = '#c9a24a'; x.lineWidth = 2; x.globalAlpha = 0.9;
    for (let i = 0; i < 3; i++) { x.beginPath(); for (let px = 0; px <= W; px += 10) { const y = H * (0.3 + i * 0.17) + Math.sin(px * 0.007 + i * 2.2) * 40; px ? x.lineTo(px, y) : x.moveTo(px, y); } x.stroke(); }
    x.globalAlpha = 1; x.fillStyle = '#c9a24a'; x.beginPath(); x.arc(W * 0.76, H * 0.2, 34, 0, 7); x.fill();
  } else if (kind === 4) {    // botanical line drawing
    x.strokeStyle = '#2f4a3a'; x.lineWidth = 3; x.lineCap = 'round';
    const leaf = (cx, cy, len, ang) => { x.save(); x.translate(cx, cy); x.rotate(ang); x.beginPath(); x.moveTo(0, 0); x.quadraticCurveTo(len * 0.36, -len * 0.5, 0, -len); x.quadraticCurveTo(-len * 0.36, -len * 0.5, 0, 0); x.moveTo(0, 0); x.lineTo(0, -len); for (let k = 1; k < 6; k++) { x.moveTo(0, -len * k / 6.5); x.lineTo(len * 0.2 * Math.sin(k * 0.55), -len * (k / 6.5 + 0.1)); x.moveTo(0, -len * k / 6.5); x.lineTo(-len * 0.2 * Math.sin(k * 0.55), -len * (k / 6.5 + 0.1)); } x.stroke(); x.restore(); };
    x.beginPath(); x.moveTo(W * 0.5, H * 0.95); x.quadraticCurveTo(W * 0.46, H * 0.6, W * 0.52, H * 0.3); x.stroke();
    leaf(W * 0.5, H * 0.72, 190, -0.9); leaf(W * 0.5, H * 0.62, 210, 0.8); leaf(W * 0.5, H * 0.5, 180, -0.5); leaf(W * 0.51, H * 0.42, 170, 0.45); leaf(W * 0.52, H * 0.32, 150, 0);
    x.fillStyle = 'rgba(125,147,122,0.28)'; x.beginPath(); x.arc(W * 0.6, H * 0.36, 120, 0, 7); x.fill();
  } else if (kind === 5) {    // geometric, in the flat's palette
    const cols = ['#c99a3f', '#b5614c', '#35565c', '#2f3338', '#8fa08a'];
    x.fillStyle = cols[2]; x.fillRect(W * 0.12, H * 0.1, W * 0.34, H * 0.36);
    x.fillStyle = cols[0]; x.beginPath(); x.arc(W * 0.62, H * 0.3, W * 0.22, 0, 7); x.fill();
    x.fillStyle = cols[1]; x.beginPath(); x.arc(W * 0.36, H * 0.68, W * 0.24, Math.PI, 0); x.fill();
    x.fillStyle = cols[4]; x.fillRect(W * 0.52, H * 0.56, W * 0.34, H * 0.3);
    x.fillStyle = cols[3]; x.fillRect(W * 0.12, H * 0.7, W * 0.48, 10); x.fillRect(W * 0.7, H * 0.1, 10, H * 0.4);
    x.strokeStyle = cols[3]; x.lineWidth = 3; x.beginPath(); x.arc(W * 0.62, H * 0.3, W * 0.3, 0.3, 2.4); x.stroke();
  } else {                    // lotus rings: an Indian motif drawn as modern line work
    x.translate(W / 2, H * 0.52); x.lineWidth = 2.5;
    for (let ring = 0; ring < 4; ring++) {
      const n = 8 + ring * 4, R = 46 + ring * 48; x.strokeStyle = ring % 2 ? '#c9a24a' : '#b5614c';
      for (let i = 0; i < n; i++) { x.save(); x.rotate(i * Math.PI * 2 / n + ring * 0.2); x.beginPath(); x.moveTo(0, -R * 0.55); x.quadraticCurveTo(R * 0.24, -R * 0.85, 0, -R * 1.12); x.quadraticCurveTo(-R * 0.24, -R * 0.85, 0, -R * 0.55); x.stroke(); x.restore(); }
    }
    x.fillStyle = '#c9a24a'; x.beginPath(); x.arc(0, 0, 14, 0, 7); x.fill(); x.setTransform(1, 0, 0, 1, 0, 0);
  }
  grain(x, W, H, 16, r); return c;
}
function cityWindowsCanvas(seed, lit) {
  const S = 256, [c, x] = cv(S), r = rng(seed);
  x.fillStyle = lit ? '#000000' : '#b9b2a8'; x.fillRect(0, 0, S, S);
  for (let j = 0; j < 10; j++) for (let i = 0; i < 8; i++) {
    const on = r() < 0.3;
    x.fillStyle = lit ? (on ? (r() < 0.75 ? '#ffd39a' : '#cfe4ff') : '#05070a') : '#56616b';
    x.fillRect(i * 32 + 8, j * 25.6 + 8, 16, 10);
  }
  if (!lit) { x.fillStyle = 'rgba(0,0,0,0.08)'; for (let j = 0; j < 10; j++) x.fillRect(0, j * 25.6, S, 2); }
  return c;
}
function jaliCanvas() {
  const S = 256, [c, x] = cv(S);
  x.fillStyle = '#8a4741'; x.fillRect(0, 0, S, S);
  x.fillStyle = '#2a1414';
  for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
    const ox = i * 64, oy = j * 64;
    x.fillRect(ox + 10, oy + 10, 18, 18); x.fillRect(ox + 36, oy + 10, 18, 18);
    x.fillRect(ox + 10, oy + 36, 18, 18); x.fillRect(ox + 36, oy + 36, 18, 18);
  }
  return c;
}
export function signTexture(text, { w = 1024, h = 160, fg = '#ffe2a6', bg = null, font = '700 96px "Barlow Condensed", Arial Narrow, sans-serif', spacing = 12 } = {}) {
  const [c, x] = cv(w, h);
  if (bg) { x.fillStyle = bg; x.fillRect(0, 0, w, h); }
  x.fillStyle = fg; x.font = font; x.textBaseline = 'middle'; x.textAlign = 'center';
  try { x.letterSpacing = spacing + 'px'; } catch (e) { /* older engines */ }
  x.fillText(text, w / 2, h / 2 + 4);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

/* ---------- TV: a slow animated landscape drawn each frame while the set is on ---------- */
// A looping 20-second advert for KeshavBits in the brand's own black and gold, built round its logo (a pencil drawing
// a line, the wordmark, "Keep Growing"). Drawn frame by frame; time is in tenths of a second.
const LOGO = new Image(); LOGO.src = './assets/brand/keshavbits.png';
function adFrame(x, W, H, time) {
  const s = (time / 10) % 20, PI = Math.PI, F = '"Barlow Condensed", "Arial Narrow", Arial, sans-serif', SERIF = 'Georgia, "Times New Roman", serif';
  const ease = t => (t < 0 ? 0 : t > 1 ? 1 : 1 - Math.pow(1 - t, 3)), io = t => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  const gold = (x0, x1) => { const g = x.createLinearGradient(x0, 0, x1, 0); g.addColorStop(0, '#8a6a1e'); g.addColorStop(0.3, '#e9c763'); g.addColorStop(0.5, '#fff2b0'); g.addColorStop(0.7, '#d4a437'); g.addColorStop(1, '#8a6a1e'); return g; };
  // stage: near-black with a warm vignette and slow gold dust
  x.globalAlpha = 1; x.fillStyle = '#060606'; x.fillRect(0, 0, W, H);
  const vg = x.createRadialGradient(W / 2, H * 0.5, 20, W / 2, H * 0.5, W * 0.62); vg.addColorStop(0, 'rgba(120,88,24,0.34)'); vg.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = vg; x.fillRect(0, 0, W, H);
  for (let i = 0; i < 90; i++) { const px = ((i * 97) % 100) / 100 * W + Math.sin(s * 0.4 + i) * 12, py = ((((i * 53) % 100) / 100 - s * (0.012 + (i % 7) * 0.004)) % 1 + 1) % 1 * H, r = 0.8 + (i % 4) * 0.6; x.fillStyle = `rgba(233,199,99,${0.1 + ((i * 7) % 10) / 28 * (0.6 + 0.4 * Math.sin(s * 2 + i))})`; x.beginPath(); x.arc(px, py, r, 0, 6.3); x.fill(); }
  // the logo disc, with its dotted ring redrawn so it can turn
  const logo = (cx, cy, R, k, spin) => {
    if (k <= 0) return; x.save(); x.translate(cx, cy); x.globalAlpha = Math.min(1, k * 1.4);
    const sc = 0.7 + 0.3 * ease(k); x.scale(sc, sc);
    if (LOGO.complete && LOGO.naturalWidth) { x.save(); x.beginPath(); x.arc(0, 0, R * 0.985, 0, 6.3); x.clip(); x.drawImage(LOGO, -R, -R, R * 2, R * 2); x.restore(); }
    else { x.fillStyle = '#0d0d0d'; x.beginPath(); x.arc(0, 0, R, 0, 6.3); x.fill(); x.fillStyle = gold(-R * 0.6, R * 0.6); x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${R * 0.34}px ${F}`; x.fillText('KeshavBits', 0, R * 0.1); }
    x.rotate(spin); const n = 72; for (let i = 0; i < n; i++) { const a = i / n * 6.2832, rr = R * 1.07; x.fillStyle = `rgba(233,199,99,${0.35 + 0.65 * Math.abs(Math.sin(a * 2 + spin * 3))})`; x.beginPath(); x.arc(Math.cos(a) * rr, Math.sin(a) * rr, R * 0.012 + (i % 3 === 0 ? R * 0.008 : 0), 0, 6.3); x.fill(); }
    x.strokeStyle = gold(-R, R); x.lineWidth = 2; x.globalAlpha *= 0.7; x.beginPath(); x.arc(0, 0, R * 1.15, -spin * 2, -spin * 2 + PI * 1.3 * ease(k)); x.stroke();
    x.restore(); x.globalAlpha = 1;
  };
  // a pencil line that draws itself: the flourish from the logo, then a rising curve
  const stroke = (pts, k, w) => { if (k <= 0) return; x.strokeStyle = gold(0, W); x.lineWidth = w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); const n = Math.max(2, Math.floor(pts.length * Math.min(1, k))); for (let i = 0; i < n; i++) (i ? x.lineTo(pts[i][0], pts[i][1]) : x.moveTo(pts[i][0], pts[i][1])); x.stroke(); return pts[n - 1]; };
  const pencil = (px, py, ang, sz) => { x.save(); x.translate(px, py); x.rotate(ang); x.fillStyle = gold(0, sz); x.beginPath(); x.moveTo(0, 0); x.lineTo(sz * 0.2, -sz * 0.07); x.lineTo(sz, -sz * 0.07); x.lineTo(sz, sz * 0.07); x.lineTo(sz * 0.2, sz * 0.07); x.closePath(); x.fill(); x.fillStyle = '#060606'; x.beginPath(); x.moveTo(0, 0); x.lineTo(sz * 0.07, -sz * 0.025); x.lineTo(sz * 0.07, sz * 0.025); x.closePath(); x.fill(); x.fillStyle = '#fff2b0'; x.fillRect(sz * 0.86, -sz * 0.07, sz * 0.04, sz * 0.14); x.restore(); };
  const shimmer = (text, cx, cy, size, k, font = F, weight = 700) => {       // gold lettering with a highlight sweeping across
    if (k <= 0) return; x.font = `${weight} ${size}px ${font}`; x.textAlign = 'center'; x.textBaseline = 'middle'; const w = x.measureText(text).width, x0 = cx - w / 2;
    x.globalAlpha = ease(k); x.fillStyle = gold(x0, x0 + w); x.fillText(text, cx, cy + (1 - ease(k)) * size * 0.25);
    const sw = (s * 0.35 % 1) * (w + 200) - 100, hg = x.createLinearGradient(x0 + sw - 50, 0, x0 + sw + 50, 0); hg.addColorStop(0, 'rgba(255,255,255,0)'); hg.addColorStop(0.5, 'rgba(255,255,255,0.85)'); hg.addColorStop(1, 'rgba(255,255,255,0)');
    x.globalCompositeOperation = 'source-atop'; x.fillStyle = hg; x.globalAlpha = 0.55 * ease(k); x.fillText(text, cx, cy); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1;
  };
  const fade = (a, b, len = 0.5) => io((s - a) / len) * (1 - io((s - (b - len)) / len));     // in at a, out by b
  if (s < 5.2) {                                           // 1 · the pencil draws its flourish, and the mark arrives
    const k = s / 5.2, al = fade(0, 5.2); x.globalAlpha = al;
    const pts = []; for (let i = 0; i <= 120; i++) { const t = i / 120; pts.push([W * (0.12 + 0.76 * t), H * (0.62 + 0.16 * Math.sin(t * PI * 3.2) * (1 - t) - 0.18 * t)]); }
    const tip = stroke(pts, io(k * 1.9), 3); if (tip && k < 0.56) pencil(tip[0], tip[1], -0.75, H * 0.2);
    x.globalAlpha = 1; logo(W / 2, H * 0.47, H * 0.3, (s - 2.2) / 1.6 * al, s * 0.25);
  } else if (s < 10.4) {                                   // 2 · the name, in gold, and what it stands for
    const k = s - 5.2, al = fade(5.2, 10.4); x.globalAlpha = al;
    logo(W * 0.19, H * 0.46, H * 0.2, al, s * 0.25);
    x.save(); x.globalAlpha = al; shimmer('KeshavBits', W * 0.62, H * 0.4, H * 0.24, k / 1.1 * al);
    x.fillStyle = gold(W * 0.4, W * 0.84); x.globalAlpha = al; x.fillRect(W * 0.62 - W * 0.21 * ease((k - 0.7) / 1.0), H * 0.555, W * 0.42 * ease((k - 0.7) / 1.0), 2.5);
    x.globalAlpha = ease((k - 1.3) / 0.9) * al; x.fillStyle = '#e9d9a8'; x.font = `400 ${H * 0.062}px ${SERIF}`; x.textAlign = 'center'; x.fillText('K E E P   G R O W I N G', W * 0.62, H * 0.65); x.restore(); x.globalAlpha = 1;
  } else if (s < 15.6) {                                   // 3 · growth: the same pencil line climbing through its milestones
    const k = (s - 10.4) / 5.2, al = fade(10.4, 15.6); x.globalAlpha = al;
    for (let i = 0; i < 5; i++) { x.strokeStyle = 'rgba(233,199,99,0.12)'; x.lineWidth = 1; x.beginPath(); x.moveTo(W * 0.1, H * (0.3 + i * 0.12)); x.lineTo(W * 0.9, H * (0.3 + i * 0.12)); x.stroke(); }
    const pts = []; for (let i = 0; i <= 140; i++) { const t = i / 140; pts.push([W * (0.1 + 0.8 * t), H * (0.8 - 0.52 * Math.pow(t, 1.7) - 0.035 * Math.sin(t * 22) * (1 - t * 0.6))]); }
    const d = io(k * 1.25), tip = stroke(pts, d, 4);
    for (const m of [0.25, 0.5, 0.75, 1]) if (d >= m) { const p = pts[Math.round(m * 140)], pu = ease((d - m) * 8); x.fillStyle = '#060606'; x.strokeStyle = gold(p[0] - 10, p[0] + 10); x.lineWidth = 3; x.beginPath(); x.arc(p[0], p[1], 7 * pu, 0, 6.3); x.fill(); x.stroke(); }
    if (tip && d < 1) pencil(tip[0], tip[1], -0.95, H * 0.17);
    x.globalAlpha = al; shimmer('KEEP GROWING', W / 2, H * 0.16, H * 0.11, (s - 10.8) / 0.9 * al, SERIF, 400); x.globalAlpha = 1;
  } else {                                                 // 4 · sign-off
    const k = s - 15.6, al = fade(15.6, 20, 0.6); x.globalAlpha = al;
    logo(W / 2, H * 0.4, H * 0.27, al, s * 0.25);
    x.globalAlpha = al; shimmer('keshavbits.tech', W / 2, H * 0.84, H * 0.085, (k - 0.5) / 0.9 * al); x.globalAlpha = 1;
  }
  x.globalAlpha = 1; x.globalCompositeOperation = 'source-over';
  x.textAlign = 'right'; x.textBaseline = 'middle'; x.fillStyle = 'rgba(233,199,99,0.45)'; x.font = `600 ${H * 0.04}px ${F}`; x.fillText('AD', W - 14, 16); x.textAlign = 'center';
  x.fillStyle = 'rgba(233,199,99,0.14)'; x.fillRect(0, H - 3, W, 3); x.fillStyle = gold(0, W); x.fillRect(0, H - 3, W * (s / 20), 3);
}
export function makeTV(kind) {
  if (kind === 'ad') {
    const [c, x] = cv(768, 432), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter;      // re-uploaded every frame: no mip chain to rebuild
    const draw = time => { adFrame(x, 768, 432, time); t.needsUpdate = true; };
    draw(75); LOGO.addEventListener('load', () => draw(75)); return { texture: t, draw };
  }
  const [c, x] = cv(384, 216);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  const draw = time => {
    const W = 384, H = 216, g = x.createLinearGradient(0, 0, 0, H);
    const k = 0.5 + 0.5 * Math.sin(time * 0.08);
    g.addColorStop(0, `hsl(${215 - k * 20},60%,${30 + k * 12}%)`); g.addColorStop(0.62, `hsl(${28 + k * 14},85%,66%)`); g.addColorStop(1, '#f6c98a');
    x.fillStyle = g; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,240,200,0.95)'; x.beginPath(); x.arc(W * 0.66, H * 0.58, 26, 0, 7); x.fill();
    const cols = ['#5b4a63', '#3a3550', '#1d1d30'];
    for (let i = 0; i < 3; i++) {
      x.fillStyle = cols[i]; x.beginPath(); x.moveTo(0, H);
      for (let px = 0; px <= W; px += 8) x.lineTo(px, H * (0.64 + i * 0.1) + Math.sin(px * 0.02 + time * (0.05 + i * 0.04) + i * 3) * 14 + Math.sin(px * 0.05 + i) * 5);
      x.lineTo(W, H); x.fill();
    }
    x.fillStyle = 'rgba(255,255,255,0.9)'; x.font = '600 11px Arial'; x.fillText('NOW PLAYING', 14, H - 26);
    x.font = '400 10px Arial'; x.fillStyle = 'rgba(255,255,255,0.7)'; x.fillText('Coastlines of Gujarat · Episode 3', 14, H - 12);
    x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(14, H - 6, W - 28, 2);
    x.fillStyle = '#ffb347'; x.fillRect(14, H - 6, (W - 28) * ((time * 0.01) % 1), 2);
    t.needsUpdate = true;
  };
  draw(0);
  return { texture: t, draw };
}

/* ---------- material library ---------- */
export function makeMaterials() {
  const S = (o, interior = true) => new THREE.MeshStandardMaterial({ envMapIntensity: interior ? 0.09 : 1, ...o });
  const M = {};
  const plaster = T(noiseCanvas(11), 0.9, 0.9, false);
  const paint = (color, extra = {}) => S({ color, roughness: 0.93, bumpMap: plaster, bumpScale: 0.1, ...extra });

  // walls and ceilings
  M.paint = paint('#efe8dc');
  M.paintCeil = paint('#f6f2ea', { bumpScale: 0.1 });
  M.accentW = paint('#aab7a2');          // sage, bedroom 3
  M.accentSE = paint('#84776c');         // warm taupe, master headboard wall
  M.accentNE = paint('#d4b6a2');         // soft clay, bedroom 2
  M.core = paint('#c9c6c0');
  M.cut = S({ color: '#35363a', roughness: 0.9 });
  M.skirt = S({ color: '#e9e4db', roughness: 0.6 });

  // exterior
  M.ext = S({ map: T(facadeCanvas(5), 2.4), roughness: 0.9 }, false);
  M.extGrey = S({ color: '#8d9198', roughness: 0.85 }, false);
  M.slabGrey = S({ color: '#aeb4ba', roughness: 0.8 }, false);
  M.jali = S({ map: T(jaliCanvas(), 0.9), roughness: 0.85 }, false);
  M.concrete = S({ color: '#b9b7b2', roughness: 0.95, bumpMap: plaster, bumpScale: 0.4 }, false);

  // floors
  M.tile = S({ map: T(tileCanvas({ base: '#e2d9ca', tones: ['#ece4d6', '#d3c8b6', '#dcd2c2'], grout: '#b9ae9c', seed: 3 }), 1.2192), roughness: 0.34, metalness: 0.0, envMapIntensity: 0.13 });
  M.woodFloor = S({ map: T(plankCanvas(8), 1.6), roughness: 0.55, envMapIntensity: 0.1 });
  M.bathFloor = S({ map: T(tileCanvas({ base: '#5d5f60', tones: ['#6a6c6d', '#525455', '#636566'], grout: '#3e4041', gw: 3, seed: 4, cloud: 0.14 }), 1.2192), roughness: 0.78 });       // 2 ft matt charcoal, anti-skid
  M.bathWall = S({ map: T(tileCanvas({ nx: 2, ny: 1, base: '#d9d3c7', tones: ['#e4ded2', '#cdc6b8', '#d3ccbf'], grout: '#b9b2a4', gw: 2, seed: 6, cloud: 0.12 }), 1.2, 1.2), roughness: 0.36 });   // 600 x 1200 mm stone-look, laid full height
  M.bathDark = S({ map: T(tileCanvas({ size: 512, nx: 1, ny: 4, base: '#3f5257', tones: ['#4a6066', '#36474c'], grout: '#2b383c', gw: 2, seed: 7, cloud: 0.1 }), 0.3, 0.6), roughness: 0.18 });
  M.washTile = S({ map: T(tileCanvas({ size: 512, base: '#b9b4aa', tones: ['#c4bfb4', '#ada89d'], grout: '#928d83', seed: 9 }), 0.6096), roughness: 0.75 });
  M.deck = S({ map: T(woodCanvas('#8d6a4b', '#a9845f', '#5d432e', 21, true), 0.9), roughness: 0.7 });
  M.backsplash = S({ map: T(tileCanvas({ size: 512, nx: 4, ny: 8, base: '#f1efe9', tones: ['#ffffff', '#e4e1d9'], grout: '#cfcbc1', gw: 2, seed: 12, offset: true }), 0.6), roughness: 0.15 });
  M.corridor = S({ map: T(tileCanvas({ base: '#b9b0a2', tones: ['#c6bdaf', '#a9a091'], grout: '#8c8478', seed: 13 }), 1.2192), roughness: 0.35 });

  // stone and wood
  const marbleC = marbleCanvas('#f1eee9', ['#a8a39c', '#c6c0b6', '#8a8680'], 15);
  M.marble = S({ map: T(marbleC, 1.6), roughness: 0.18 });
  M.marbleL = S({ map: L(marbleC, 1), roughness: 0.18 });
  const graniteC = speckleCanvas('#26272a', ['#4a4c52', '#15161a', '#6c6f76'], 17);
  M.granite = S({ map: L(graniteC, 2), roughness: 0.22 });
  M.graniteW = S({ map: T(graniteC, 0.5), roughness: 0.22 });
  const walnutC = woodCanvas('#6a4a36', '#8a6549', '#3f2a1e', 19);
  const oakC = woodCanvas('#c7a67b', '#dcc29b', '#9a7a52', 23);
  const darkC = woodCanvas('#3a2c25', '#50403a', '#1f1612', 29);
  M.walnut = S({ map: L(walnutC, 1), roughness: 0.5 });
  M.walnutW = S({ map: T(walnutC, 1.1), roughness: 0.5 });
  M.oak = S({ map: L(oakC, 1), roughness: 0.55 });
  M.oakW = S({ map: T(oakC, 1.1), roughness: 0.55 });
  M.darkWood = S({ map: L(darkC, 1), roughness: 0.45 });
  M.fluted = S({ map: T(woodCanvas('#7a563e', '#94694b', '#4a3122', 31), 0.12, 1.4), roughness: 0.5 });
  M.whiteLam = S({ color: '#f4f2ee', roughness: 0.45 });
  M.sageLam = S({ color: '#7f8f7c', roughness: 0.5 });
  M.charLam = S({ color: '#34383c', roughness: 0.5 });
  M.sandLam = S({ color: '#d8cdbb', roughness: 0.5 });

  // textiles
  const weave = weaveCanvas(2), boucle = boucleCanvas(3);
  const fab = (color, rep = 6, src = weave, extra = {}) => S({ color, map: L(src, rep), bumpMap: L(src, rep, rep, false), bumpScale: 0.22, roughness: 0.97, ...extra });
  M.sofa = fab('#cfc5b6', 5, boucle);
  M.sofaDark = fab('#8f8577', 5, boucle);
  M.cushTerra = fab('#b5644f', 4);
  M.cushTeal = fab('#35565c', 4);
  M.cushMustard = fab('#c99a3f', 4);
  M.cushSage = fab('#8fa08a', 4);
  M.cushCream = fab('#efe8da', 4, boucle);
  M.linen = fab('#f4f1ea', 8);
  M.beddingGrey = fab('#9ea3a3', 8);
  M.beddingBlue = fab('#6f8794', 8);
  M.beddingSand = fab('#cdbfa8', 8);
  M.throwTerra = fab('#a85a47', 8);
  M.curtain = fab('#e9e2d4', 10, weave, { side: THREE.DoubleSide });
  M.curtainDark = fab('#566a6e', 10, weave, { side: THREE.DoubleSide });
  M.curtainSand = fab('#c7b79d', 10, weave, { side: THREE.DoubleSide });
  M.rug = S({ map: L(rugCanvas(41), 1), roughness: 1 });
  M.rugPlain = fab('#d8d0c2', 10, boucle);
  M.rugSage = fab('#9fae9a', 10, boucle);
  M.leather = S({ color: '#8a5a3c', roughness: 0.55 });
  M.towel = fab('#e9e6df', 6, boucle);
  M.towelTeal = fab('#4d7278', 6, boucle);

  // metal, glass, ceramic
  M.brass = S({ color: '#c9a05a', metalness: 1, roughness: 0.3, envMapIntensity: 1 });
  M.black = S({ color: '#1c1d1f', metalness: 0.6, roughness: 0.45, envMapIntensity: 0.7 });
  M.blackMatte = S({ color: '#202123', roughness: 0.7 });
  M.steel = S({ color: '#c8cbce', metalness: 1, roughness: 0.32, envMapIntensity: 1 });
  M.chrome = S({ color: '#e8eaec', metalness: 1, roughness: 0.08, envMapIntensity: 1.2 });
  M.alu = S({ color: '#3b3d41', metalness: 0.8, roughness: 0.45, envMapIntensity: 0.8 });
  M.rail = S({ color: '#c3c6ca', metalness: 1, roughness: 0.34 }, false); M.rail.userData.outdoor = true;      // balcony handrails: reflect the sky, not the room
  M.glass = new THREE.MeshPhysicalMaterial({ color: '#cfe3ea', roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.3, depthWrite: false, side: THREE.DoubleSide });
  M.glassRail = new THREE.MeshPhysicalMaterial({ color: '#b9d6de', roughness: 0.05, transparent: true, opacity: 0.22, envMapIntensity: 1.2, depthWrite: false, side: THREE.DoubleSide });
  M.glassFrost = S({ color: '#e8f0f2', roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
  M.glassCab = S({ color: '#d7e3e4', roughness: 0.08, transparent: true, opacity: 0.25, depthWrite: false });
  M.mirror = S({ color: '#f2f5f6', metalness: 1, roughness: 0.04, envMapIntensity: 1.6 });
  M.screen = S({ color: '#07080a', roughness: 0.12, metalness: 0.3, envMapIntensity: 0.9 });
  M.ceramic = S({ color: '#fbfbf9', roughness: 0.12, envMapIntensity: 0.7 });
  M.plastic = S({ color: '#f0f0ee', roughness: 0.4 });
  M.rubber = S({ color: '#2a2b2d', roughness: 0.9 });
  M.water = S({ color: '#bfe1ea', roughness: 0.05, transparent: true, opacity: 0.55, depthWrite: false });

  // plants and pots
  M.leaf = S({ color: '#3f6f3a', roughness: 0.75, side: THREE.DoubleSide });
  M.leafLight = S({ color: '#6c9a4a', roughness: 0.75, side: THREE.DoubleSide });
  M.leafDark = S({ color: '#2c5230', roughness: 0.7, side: THREE.DoubleSide });
  M.flower = S({ color: '#e7a7b4', roughness: 0.8 });
  M.flowerY = S({ color: '#f0c24f', roughness: 0.8 });
  M.soil = S({ color: '#4a3a2c', roughness: 1 });
  M.potTerra = S({ color: '#b46a4d', roughness: 0.85 });
  M.potWhite = S({ color: '#ece8e0', roughness: 0.6 });
  M.potChar = S({ color: '#3a3c40', roughness: 0.7 });
  M.trunk = S({ color: '#6d5642', roughness: 1 }, false);
  M.rattan = S({ color: '#c9a878', roughness: 0.8, map: L(weave, 4) });

  // decor colours
  M.book1 = S({ color: '#8c3f33', roughness: 0.8 }); M.book2 = S({ color: '#2f4a55', roughness: 0.8 });
  M.book3 = S({ color: '#d9c7a3', roughness: 0.8 }); M.book4 = S({ color: '#55624f', roughness: 0.8 });
  M.paper = S({ color: '#f6f4ee', roughness: 0.9 });
  M.art = [0, 1, 2, 3, 4, 5, 6].map(k => S({ map: L(artCanvas(k, 50 + k), 1), roughness: 0.9 }));
  M.fruitO = S({ color: '#e8862e', roughness: 0.6 }); M.fruitR = S({ color: '#b63a2c', roughness: 0.5 }); M.fruitG = S({ color: '#8fae3c', roughness: 0.6 });
  M.clothA = fab('#c9d3d8', 6); M.clothB = fab('#33465a', 6); M.clothC = fab('#b5644f', 6); M.clothD = fab('#e9e3d6', 6); M.clothE = fab('#6d7f68', 6);

  // site
  M.asphalt = S({ map: T(speckleCanvas('#57534e', ['#6c6862', '#45413d', '#7d7972'], 61, 14000), 3), roughness: 0.95, envMapIntensity: 0.3 }, false);
  M.paver = S({ map: T(paverCanvas(63), 2.4), roughness: 0.9 }, false);
  M.grass = S({ map: T(grassCanvas(65), 5), roughness: 1 }, false);
  M.earth = S({ map: T(speckleCanvas('#a39474', ['#8d7f62', '#b9aa88', '#7c7458'], 67, 9000), 12), roughness: 1 }, false);
  { // open land is never one colour: tint it with broad patches of scrub, dry grass and bare soil (one tile is about 1.4 km)
    const [mc, mx] = cv(1024, 1024), q = rng(91), cols = ['#5f8a4a', '#86a85c', '#b39f7c', '#7a6b52', '#c8b88f', '#567a45', '#a39b6c', '#6f7f52', '#93a865', '#bfae86'];
    mx.fillStyle = '#979079'; mx.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 420; i++) {
      const px = q() * 1024, py = q() * 1024, rr = 26 + q() * q() * 190, col = cols[(q() * cols.length) | 0], g = mx.createRadialGradient(px, py, 0, px, py, rr);
      g.addColorStop(0, col); g.addColorStop(0.6, col + 'aa'); g.addColorStop(1, col + '00'); mx.globalAlpha = 0.45 + q() * 0.5; mx.fillStyle = g;
      for (const ox of [-1024, 0, 1024]) for (const oy of [-1024, 0, 1024]) { mx.setTransform(1, 0, 0, 1, ox, oy); mx.fillRect(px - rr, py - rr, rr * 2, rr * 2); }
    }
    mx.setTransform(1, 0, 0, 1, 0, 0); mx.globalAlpha = 0.16; mx.strokeStyle = '#5f5a48'; mx.lineWidth = 1.2;
    for (let i = 0; i < 70; i++) { const px = q() * 1024, py = q() * 1024, w = 30 + q() * 120, h = 30 + q() * 120; mx.strokeRect(px, py, w, h); }      // field boundaries and tracks
    mx.globalAlpha = 1;
    const macro = new THREE.CanvasTexture(mc); macro.wrapS = macro.wrapT = THREE.RepeatWrapping; macro.colorSpace = THREE.SRGBColorSpace; macro.anisotropy = 8;
    M.earth.onBeforeCompile = sh => {
      sh.uniforms.uMacro = { value: macro };
      sh.vertexShader = 'varying vec2 vEarthW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vEarthW = (modelMatrix * vec4(transformed, 1.0)).xz;');
      sh.fragmentShader = 'uniform sampler2D uMacro; varying vec2 vEarthW;\n' + sh.fragmentShader.replace('#include <map_fragment>', '#include <map_fragment>\n  diffuseColor.rgb *= texture2D(uMacro, vEarthW / 1400.0).rgb * 3.3;');
    };
  }
  M.footpath = S({ color: '#b3b1ab', roughness: 0.9 }, false);
  M.roadLine = S({ color: '#e8e6df', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }, false);
  M.roadLineY = S({ color: '#e3b53c', roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }, false);
  M.treeA = S({ color: '#3f6b36', roughness: 0.95 }, false);
  M.treeB = S({ color: '#55813f', roughness: 0.95 }, false);
  M.treeC = S({ color: '#2f5a33', roughness: 0.95 }, false);
  M.palm = S({ color: '#4c7a3a', roughness: 0.9, side: THREE.DoubleSide }, false);
  M.white = S({ color: '#f1efe9', roughness: 0.7 }, false);
  M.saffron = S({ color: '#e8702a', roughness: 0.7, side: THREE.DoubleSide }, false);
  M.playRed = S({ color: '#c8402f', roughness: 0.5 }, false);
  M.playYellow = S({ color: '#e9b72c', roughness: 0.5 }, false);
  M.playBlue = S({ color: '#3d7fb8', roughness: 0.7 }, false);
  M.epdm = S({ color: '#d7c9a4', roughness: 0.95 }, false);
  M.shopGlass = S({ color: '#27323a', roughness: 0.08, metalness: 0.4, emissive: '#ffd9a0', emissiveIntensity: 0 }, false);
  M.towerGlass = S({ color: '#33424c', roughness: 0.06, metalness: 0.5, envMapIntensity: 1.2 }, false);
  M.towerGlassLit = S({ color: '#33424c', roughness: 0.06, metalness: 0.5, envMapIntensity: 1.2, emissive: '#ffcf8f', emissiveIntensity: 0 }, false);
  M.towerRail = S({ color: '#a9c6d1', roughness: 0.08, metalness: 0.2, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }, false);
  M.cityA = S({ map: L(cityWindowsCanvas(71, false), 1), emissiveMap: L(cityWindowsCanvas(71, true), 1), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.9 }, false);
  M.cityB = S({ color: '#d9cdbb', map: L(cityWindowsCanvas(73, false), 1), emissiveMap: L(cityWindowsCanvas(73, true), 1), emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.9 }, false);
  M.solar = S({ color: '#1b2a4a', roughness: 0.2, metalness: 0.6 }, false);
  M.carPaint = ['#b9bcc2', '#f1f1ee', '#2a3140', '#8d1f1f', '#3f5d7a', '#1c1c1e'].map(c => S({ color: c, roughness: 0.3, metalness: 0.5 }, false));
  M.lampGlow = new THREE.MeshBasicMaterial({ color: '#000000' });       // street lamps, recoloured at night
  M.headlight = new THREE.MeshBasicMaterial({ color: '#000000' });
  M.taillight = new THREE.MeshBasicMaterial({ color: '#300000' });

  // helpers for devices that glow
  M.emissive = (color = '#fff1d6') => new THREE.MeshStandardMaterial({ color: '#f5f3ee', emissive: color, emissiveIntensity: 0, roughness: 0.5 });
  M.S = S; M.L = L; M.T = T; M.fab = fab;
  M.canvases = { walnutC, oakC, weave, boucle };
  return M;
}
