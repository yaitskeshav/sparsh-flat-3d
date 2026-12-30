// The shot list for the walkthrough film. Times are seconds from the start of each scene; positions are feet:
// frame 'S' is the site (x east, y up, z south, origin at the plot's north-west corner), frame 'F' is the flat
// (same axes, origin at its north-west corner, y = 0 at the floor; standing eye height is 5.3).
export function buildShots({ H, app, env, V, S, F, THREE }) {
  const { surveyPt, TOWER, ROOMS } = env, P = (E, N, y = 8) => { const [x, z] = surveyPt(E, N); return [x, y, z]; };
  const eye = 5.3, gEye = 5.6, T = TOWER.C;
  const room = id => ROOMS.find(r => r.id === id), cap = (id, at = 1.2, title) => ({ at, title: title || room(id).name, sub: room(id).dim });
  const LIVING = ['living.cove', 'living.main', 'tv.back', 'floorlamp', 'cornerlamp', 'foyer'], KITCHEN = ['kitchen.main', 'kitchen.under', 'dining', 'crockery'];
  const evening = h => { h.devs([...LIVING, ...KITCHEN, 'mandir', 'mandir.diya', 'tv', 'balcony', 'lobby']); };
  const logo = new Image(); logo.src = './assets/brand/keshavbits-large.png';
  const shots = [];
  const add = s => shots.push({ fadeIn: 0.45, fadeOut: 0.45, ...s });

  /* ---------- 1. title ---------- */
  add({
    id: 'intro', dur: 9, mode: 'card', fadeIn: 0.8, fadeOut: 0.9,
    draw(c, t, { GOLD, INK, smooth, track, trackW }) {
      const g = c.createRadialGradient(960, 520, 40, 960, 520, 900); g.addColorStop(0, '#15130f'); g.addColorStop(1, '#050505'); c.fillStyle = g; c.fillRect(0, 0, 1920, 1080);
      for (let i = 0; i < 70; i++) { const a = i * 2.399, r = 180 + (i * 53) % 760, x = 960 + Math.cos(a + t * 0.02) * r * 1.2, y = 540 + Math.sin(a + t * 0.02) * r * 0.62; c.globalAlpha = 0.12 + 0.3 * Math.abs(Math.sin(t * 0.7 + i)); c.fillStyle = GOLD; c.beginPath(); c.arc(x, y, 1.2 + (i % 3) * 0.6, 0, 6.3); c.fill(); }
      c.globalAlpha = 1; c.textBaseline = 'alphabetic';
      const k1 = smooth(0.6, 1.8, t), k2 = smooth(1.6, 3.0, t), k3 = smooth(2.8, 4.0, t), k4 = smooth(3.6, 4.8, t);
      c.font = '600 30px "Barlow Condensed", sans-serif'; const a = 'SHREE KRISHNA SPARSH II', wa = trackW(9, a, c); c.globalAlpha = k1; c.fillStyle = GOLD; track(9, a, 960 - wa / 2, 392 + 14 * (1 - k1), c);
      c.globalAlpha = k2; c.fillStyle = GOLD; c.fillRect(960 - 170 * k2, 428, 340 * k2, 2);
      c.globalAlpha = k2; c.fillStyle = INK; c.font = '700 150px "Kohinoor Devanagari", "Devanagari Sangam MN", "Noto Sans Devanagari", sans-serif'; c.textAlign = 'center'; c.fillText('झा निवास', 960, 590 + 18 * (1 - k2));
      c.globalAlpha = k3; c.font = '600 54px "Barlow Condensed", sans-serif'; c.textAlign = 'left'; const b = 'C · 1103', wb = trackW(12, b, c); c.fillStyle = INK; track(12, b, 960 - wb / 2, 690 + 12 * (1 - k3), c);
      c.globalAlpha = k4 * 0.85; c.font = '500 25px Barlow, sans-serif'; const d = 'A WALKTHROUGH  ·  DINDOLI, SURAT', wd = trackW(5, d, c); c.fillStyle = 'rgba(245,240,230,0.9)'; track(5, d, 960 - wd / 2, 760, c);
      c.globalAlpha = 1;
    },
  });

  /* ---------- 2. the neighbourhood from the air ---------- */
  add({
    id: 'area', dur: 32, mode: 'society', frame: 'S', hour: 15.9, fog: 0.00036, fadeIn: 1.2, fadeOut: 0.5, near: 30, far: 12000, detail: false,
    keys: [
      [0, [-3500, 760, 1500], [-2300, 0, 380], 38],
      [10, [-2150, 600, 1300], [-900, 20, 300]],
      [20, [-950, 480, 1500], [60, 60, 1000]],
      [32, [-560, 330, 640], [68, 80, 150], 42],
    ],
    markers: [
      { at: 1.0, until: 10.5, p: P(-820, -230), label: 'Dindoli Talav', sub: 'Lake garden · 0.85 km' },
      { at: 2.4, until: 12, p: P(-710, 90), label: 'Dindoli Flower Garden', sub: '0.7 km', rise: 150 },
      { at: 12.5, until: 21.5, p: P(50, -1546, 30), label: 'DMart', sub: 'Dindoli · 1.5 km', rise: 120 },
      { at: 14, until: 22.5, p: P(-45, -260, 130), label: 'Shree Hari Luxuria', rise: 70 },
      { at: 22.5, until: 31.4, p: [209, 34, 420], label: 'Railway flyover', sub: 'Royal Star Road', rise: 110 },
      { at: 23.5, until: 31.4, p: P(-63, 55, 135), label: 'Sparsh · Phase 1', rise: 70, side: 'left' },
      { at: 24.5, until: 31.4, p: [68, 158, 150], label: 'Shree Krishna Sparsh II', sub: 'Towers A · B · C', rise: 130 },
    ],
  });

  /* ---------- 3. circling the society ---------- */
  {
    const C = [68, 150], keys = [], R0 = 430, n = 13;
    for (let i = 0; i < n; i++) { const k = i / (n - 1), a = (200 + 330 * k) * Math.PI / 180, R = R0 - 150 * k, h = 300 - 150 * k; keys.push([k * 36, [C[0] + Math.sin(a) * R, h, C[1] - Math.cos(a) * R * 1.12], [C[0], 78 - 30 * k, C[1]], i ? undefined : 40]); }
    add({
      id: 'orbit', dur: 36, mode: 'society', frame: 'S', hour: 16.0, fog: 0.00036, near: 8, far: 12000, detail: false, keys,
      markers: [
        { at: 1.5, until: 12, p: [T.x, 158, T.z], label: 'Tower C', rise: 60 }, { at: 2.0, until: 12, p: [TOWER.B.x, 158, TOWER.B.z], label: 'Tower B', rise: 60 }, { at: 2.5, until: 12, p: [TOWER.A.x, 158, TOWER.A.z], label: 'Tower A', rise: 60 },
        { at: 13, until: 24, p: [16, 44, 107], label: 'Temple', rise: 70 }, { at: 14, until: 24, p: [18, 6, 125], label: 'Play area', rise: 50, side: 'left' }, { at: 15, until: 24, p: [16, 30, 186], label: 'Club house · Gym', rise: 70 },
        { at: 25, until: 35.2, p: [130, 12, 215], label: 'Entry gate', rise: 80 }, { at: 26, until: 35.2, p: [130, 12, 91], label: 'Exit gate', rise: 80 },
      ],
    });
  }

  /* ---------- 4. on foot: gate, club house, lawn, play area, temple ---------- */
  add({
    id: 'ground', dur: 52, mode: 'walk', frame: 'S', hour: 15.8, fadeOut: 0, spot: { x: 128, z: 215, yaw: 270 }, detail: true, near: 0.15,
    keys: [
      [0, [133, gEye, 215], [110, 7, 215], 60],
      [7, [98, gEye, 211.5], [60, 9, 208]],
      [14, [58, gEye, 208], [28, 16, 190]],
      [20, [47, gEye, 194], [30, 20, 184]],
      [26, [44, gEye, 160], [18, 3, 146]],
      [32, [44, gEye, 132], [22, 4, 125]],
      [38, [44, gEye, 114], [18, 12, 107]],
      [43, [36, gEye, 107], [10, 11, 107]],
      [52, [67.5, gEye, 98], [T.x, 7, T.z + 27]],
    ],
    caption: [{ at: 1.0, title: 'Entry gate', sub: 'Royal Star Road' }, { at: 15, title: 'Club house · Gym' }, { at: 27, title: 'Lawn and play area' }, { at: 38.5, title: 'Temple' }],
  });

  /* ---------- 5. Tower C lobby, the lift, the 11th-floor lobby and the door of C-1103 ---------- */
  {
    const lx = T.x + 7.5, lz = T.z + 3.0, cx = 10.1, cz = 0.35;          // lift front plane and door centre on the ground; standing spot in the cabin upstairs
    add({
      id: 'lift', dur: 64, mode: 'walk', frame: 'S', hour: 15.8, fadeIn: 0, fadeOut: 0, spot: { x: 67.5, z: 98, yaw: 0 }, detail: true, near: 0.1,
      setup: h => { h.allOff(); h.devs(['lobby', 'tv']); h.door('main', false, true); },
      segs: [
        { from: 0, frame: 'S', keys: [
          [0, [67.5, gEye, 98], [T.x, 7, T.z + 27], 60],
          [3, [65.6, gEye, 88], [T.x, 6.5, T.z + 20]],
          [6.5, [T.x, gEye + 0.05, T.z + 30], [T.x, 6, T.z + 8]],
          [11, [T.x, 5.9, T.z + 16], [T.x - 5, 5, T.z + 2]],
          [15, [T.x + 1.5, 5.9, T.z + 6.2], [lx + 2, 5.4, lz]],
          [18, [T.x + 2.4, 5.9, lz], [lx + 3, 5.6, lz]],
          [21.5, [T.x + 2.4, 5.9, lz], [lx + 3, 5.6, lz]],
          [25, [lx + 2.6, 5.9, lz], [lx + 6, 5.4, lz]],
        ] },
        { from: 25, free: true, fov: 62, look: [[25, 90, -0.02], [28.5, 262, 0.0], [31, 270, 0.16], [36.5, 270, 0.16], [38.5, 270, 0.0]] },
        { from: 38.5, frame: 'F', keys: [
          [38.5, [cx, eye, cz], [0, eye, cz], 62],
          [40, [cx, eye, cz], [0, eye, cz]],
          [44, [4.2, eye, cz], [-6, 4.6, -3]],
          [49, [1.6, eye, 1.2], [-6, 4.4, -6]],
          [54, [1.0, eye, 3.4], [7.3, 4.9, 6.3]],
          [59, [2.4, eye, 5.5], [6.6, 5.2, 7.9]],
          [64, [2.7, eye, 5.9], [7.2, 5.0, 6.9], 60],
        ] },
      ],
      cues: [
        [15.5, h => h.lift().call('G')], [27.6, h => h.lift().press('11')],
      ],
      caption: [{ at: 7, title: 'Tower C', sub: 'Entrance lobby' }, { at: 41.5, title: '11th floor', sub: 'Lift lobby and staircase' }, { at: 58.5, title: 'C · 1103', sub: 'झा निवास' }],
    });
  }

  /* ================= inside the flat: evening, lights off, television on ================= */
  const ROOMLIGHTS = { bedSE: ['bedSE.main', 'bedSE.cove', 'bedSE.lamps'], bedNE: ['bedNE.main', 'bedNE.cove', 'bedNE.lamps'], bedW: ['bedW.main', 'bedW.cove', 'bedW.lamps'] };
  const TVC = [16.75, 4.54, 4.72];                                        // centre of the television screen
  const NIGHT = 19.4;
  const day = h => { h.allOff(); h.devs(['tv', 'lobby']); };                 // daylight scenes: lamps off, the sun does the work

  /* ---------- 6. doorbell, the door opens, a dark hall lit by the television, lights on ---------- */
  add({
    id: 'arrive', dur: 35, mode: 'walk', frame: 'F', hour: NIGHT, fadeIn: 0,
    setup: h => { h.allOff(); h.devs(['lobby', 'tv']); h.door('main', false, true); },
    keys: [
      [0, [2.7, eye, 5.9], [7.2, 5.0, 6.9], 60],
      [3.2, [3.3, eye, 5.6], [7.0, 4.7, 5.2]],
      [6.5, [3.6, eye, 6.2], [9.5, 4.8, 6.4]],
      [10.5, [8.7, eye, 6.1], [14, 4.6, 7.4]],
      [15, [12.6, eye, 8.2], [16.6, 4.3, 5.0]],
      [19, [14.3, eye, 11.6], TVC],
      [24, [15.2, eye, 12.4], [16.9, 3.6, 20]],
      [29.5, [17.9, eye, 12.6], [13.6, 2.6, 20.6]],
      [35, [16.8, eye, 14.6], [12, 4.8, 14.3], 58],
    ],
    cues: [
      [1.4, h => h.click('Video doorbell')], [4.6, h => h.door('main', true)],
      [18.6, h => h.dev('living.cove')], [19.7, h => h.devs(['living.main', 'foyer'])], [20.8, h => h.devs(['tv.back', 'floorlamp', 'cornerlamp'])], [22.0, h => h.devs(KITCHEN)], [23.0, h => h.dev('balcony')],
      [13, h => h.door('main', false)],
    ],
    caption: [cap('living', 20.4)],
  });

  /* ---------- 7. the mandir ---------- */
  add({
    id: 'mandir', dur: 22, mode: 'walk', frame: 'F', hour: NIGHT, fadeIn: 0,
    setup: h => { evening(h); h.devs(['mandir', 'mandir.diya'], false); },
    keys: [
      [0, [16.8, eye, 14.6], [12, 4.8, 14.3], 58],
      [5, [15.4, 5.0, 14.3], [11.6, 4.7, 14.3], 50],
      [9.5, [14.7, 4.3, 14.8], [11.6, 3.5, 14.2], 44],
      [13, [14.7, 5.7, 13.9], [11.9, 7.5, 14.3], 46],
      [17.5, [15.6, 5.2, 14.4], [11.8, 4.6, 14.3], 52],
      [22, [15.4, 4.6, 14.7], [11.6, 2.2, 14.6], 52],
    ],
    cues: [
      [1.0, h => h.dev('mandir')], [2.6, h => h.dev('mandir.diya')], [11.6, h => h.near('Mandir bell', 11.9, 14.3)], [12.6, h => h.near('Mandir bell', 11.9, 13.4)],
      [14.0, h => h.click('Mandir gates')], [16.4, h => h.click('Mandir gates')],
      [18.6, h => h.click('Mandir drawer · incense and matchbox')], [21.2, h => h.click('Mandir drawer · incense and matchbox')],
    ],
    caption: [{ at: 1.2, title: 'Mandir', sub: 'Backlit onyx, brass jali and walnut gates' }],
  });

  /* ---------- 8. sofa, television wall, fan and AC, curtains, out to the balcony ---------- */
  add({
    id: 'living', dur: 23, mode: 'walk', frame: 'F', hour: NIGHT,
    setup: h => { evening(h); h.win('living', 0); },
    keys: [
      [0, [15.4, 4.9, 14.6], [12.4, 3.4, 15.5], 56],
      [4.5, [18.2, eye, 13.2], [14.0, 2.4, 21.4], 62],
      [9, [19.4, eye, 11.6], [14.6, 6.4, 18.5]],
      [13.5, [18.0, eye, 12.6], [16.7, 4.3, 4.7]],
      [18, [17.7, eye, 9.5], [15.6, 4.4, 24.6]],
      [23, [17.4, eye, 10.6], [15.4, 4.2, 24.6]],
    ],
    cues: [[3.0, h => h.dev('living.fan')], [6.5, h => h.dev('living.ac')], [17.4, h => h.click('Living room curtains')], [20.6, h => h.click('Living room curtains')]],
    caption: [{ at: 4.5, title: 'Sofa and television wall', sub: 'Corner sofa by the balcony slider' }],
  });
  /* ---------- 9. the hall from morning to evening ---------- */
  add({
    id: 'hallLapse', dur: 18, mode: 'walk', frame: 'F', fadeIn: 0.7, fadeOut: 0.7,
    hour: t => 6.3 + 13.3 * Math.min(1, Math.max(0, (t - 1.2) / 15.4)),
    setup: h => { h.allOff(); h.devs(['living.fan', 'living.ac'], false); h.win('living', 0); h.auto(true); },
    keys: [[0, [17.9, 5.2, 9.4], [15.2, 3.5, 23], 62], [18, [17.5, 5.2, 10.6], [15.0, 3.5, 23]]],
    cues: [[17.6, h => h.auto(false)]],
    clock: { at: 0.6, until: 17.4, range: [6.3, 19.6] },
    caption: [{ at: 0.8, title: 'Daylight in the hall', sub: 'South-facing glass · morning to evening', hold: 5 }],
  });

  /* ---------- 10. divider curtain, dining table, crockery unit ---------- */
  add({
    id: 'dining', dur: 22, mode: 'walk', frame: 'F', hour: NIGHT,
    setup: h => { h.auto(false); evening(h); },
    keys: [
      [0, [18.6, eye, 12.2], [23.2, 3.6, 13.5], 62],
      [5, [16.6, eye, 15.0], [21, 4.4, 16.0]],
      [10, [21.6, eye, 7.7], [24.4, 3.0, 11.8]],
      [15.5, [22.9, eye, 7.7], [23.9, 5.4, 5.6]],
      [22, [24.5, eye, 7.7], [24.1, 3.4, 5.6]],
    ],
    cues: [
      [1.6, h => h.click('Kitchen divider curtain')], [6.2, h => h.click('Kitchen divider curtain')], [9.0, h => h.dev('dining.fan')],
      [14.2, h => h.click('Display cabinet · glass door 2')], [16.4, h => h.click('Crockery unit · glasses drawer')], [18.0, h => h.click('Crockery unit · table linen drawer')],
      [20.2, h => { h.click('Crockery unit · glasses drawer'); h.click('Crockery unit · table linen drawer'); }], [21.0, h => h.click('Display cabinet · glass door 2')],
    ],
    caption: [{ at: 2.2, title: 'Kitchen divider', sub: 'Slides across to screen the kitchen from the sofa' }, cap('kitchen', 10.4)],
  });

  /* ---------- 11. the cooking side: hob, sink, drawers, oven, dishwasher ---------- */
  add({
    id: 'kitchen1', dur: 25, mode: 'walk', frame: 'F', hour: NIGHT,
    setup: h => { evening(h); h.dev('dining.fan'); },
    keys: [
      [0, [19.4, eye, 11.6], [24, 3.6, 15.5], 62],
      [4, [20.2, eye, 14.8], [26.5, 3.4, 17.6]],
      [8, [23.4, eye, 15.8], [26.0, 3.0, 19.9]],
      [13, [25.2, eye, 16.3], [28.7, 3.0, 17.4]],
      [18, [25.4, eye, 16.6], [28.2, 4.2, 14.9]],
      [25, [25.0, 5.0, 16.4], [24.8, 1.6, 19.6]],
    ],
    cues: [
      [6.4, h => h.click('Four-burner glass hob')], [11.6, h => h.click('Four-burner glass hob')],
      [10.6, h => h.click('Pull-out kitchen tap')], [15.0, h => h.click('Pull-out kitchen tap')],
      [13.2, h => h.click('Cutlery drawer')], [16.6, h => h.click('Cutlery drawer')],
      [16.2, h => h.click('Built-in oven')], [17.4, h => h.click('Wall cupboard · plates')], [20.6, h => { h.click('Built-in oven'); h.click('Wall cupboard · plates'); }],
      [20.8, h => h.click('Built-in dishwasher')], [24.4, h => h.click('Built-in dishwasher')],
    ],
    caption: [{ at: 4.4, title: 'Kitchen', sub: 'Hob, sink, drawers, built-in oven and dishwasher' }],
  });

  /* ---------- 12. master bedroom ---------- */
  add({
    id: 'master', dur: 44, mode: 'walk', frame: 'F', hour: NIGHT,
    setup: h => { evening(h); h.devs(ROOMLIGHTS.bedSE, false); h.door('bedSE', false, true); },
    keys: [
      [0, [27.0, eye, 9.8], [29.8, 4.2, 12.3], 60],
      [4, [28.6, eye, 12.2], [34, 4, 13.4]],
      [8.5, [31.6, eye, 13.6], [37.3, 2.8, 14.2]],
      [13, [32.4, eye, 16.6], [38.6, 3.4, 12.6]],
      [18.5, [36.6, eye, 18.5], [42.2, 4.2, 12.9]],
      [24, [35.2, eye, 18.6], [30.8, 4.0, 16.3]],
      [29, [34.9, eye, 18.3], [32, 3.3, 20.2]],
      [35.5, [34.7, 5.5, 18.2], [32, 4.2, 20.2]],
      [40, [35.4, eye, 18.3], [41.7, 4.6, 17.6]],
      [44, [38.2, eye, 19.0], [39.3, 4.2, 21.2]],
    ],
    cues: [
      [0.8, h => h.door('bedSE', true)], [4.6, h => h.dev('bedSE.cove')], [5.5, h => h.dev('bedSE.main')], [6.4, h => h.dev('bedSE.lamps')], [9, h => h.dev('bedSE.fan')], [10, h => h.dev('bedSE.ac')],
      [15.6, h => h.click('Master wardrobe · left door')], [17.2, h => h.click('Master wardrobe · right door')], [21.0, h => { h.click('Master wardrobe · left door'); h.click('Master wardrobe · right door'); }],
      [25.5, h => h.devs(['workstation', 'bedSE.desk'])], [29.6, h => h.click('Motorised sit-stand desk')], [34.6, h => h.click('Motorised sit-stand desk')],
      [37.4, h => h.click('Master bedroom curtains')], [40.6, h => h.click('Master bedroom curtains')],
    ],
    caption: [cap('bedSE', 4.6), { at: 26, title: 'Work corner', sub: 'Motorised sit-stand desk' }],
  });

  /* ---------- 13. the corner balcony, then its view from morning to evening ---------- */
  add({
    id: 'mbalcony', dur: 9, mode: 'walk', frame: 'F', hour: NIGHT, fadeIn: 0, near: 0.3,
    setup: h => { evening(h); h.devs(ROOMLIGHTS.bedSE); h.devs(['bedSE.fan', 'bedSE.ac', 'workstation', 'bedSE.desk']); h.door('bedSE', true, true); },
    keys: [
      [0, [38.2, eye, 19.0], [39.3, 4.2, 21.2], 60],
      [4, [39.3, eye, 20.3], [40.4, 4.2, 24]],
      [9, [39.7, eye, 22.8], [75, 0, 45], 62],
    ],
    cues: [[0.4, h => h.door('balcony', true)]],
    caption: [cap('balcony', 4.4, 'Corner balcony')],
  });
  add({
    id: 'mbalconyLapse', dur: 19, mode: 'walk', frame: 'F', fadeIn: 0.7, fadeOut: 0.7, near: 0.3,
    hour: t => 6.3 + 13.3 * Math.min(1, Math.max(0, (t - 1.2) / 16.4)),
    setup: h => { h.allOff(); h.door('balcony', true, true); h.auto(true); },
    keys: [[0, [39.8, eye, 22.9], [90, 8, 26], 64], [9, [39.9, eye, 23.1], [80, 4, 52]], [19, [39.9, eye, 23.2], [56, 2, 80]]],
    cues: [[18.6, h => h.auto(false)]],
    clock: { at: 0.6, until: 18.4, range: [6.3, 19.6] },
    caption: [{ at: 0.8, title: 'From the corner balcony', sub: 'East and south · morning to evening', hold: 5 }],
  });

  /* ---------- 14. master washroom ---------- */
  add({
    id: 'masterBath', dur: 18, mode: 'walk', frame: 'F', hour: NIGHT,
    setup: h => { h.auto(false); evening(h); h.devs(ROOMLIGHTS.bedSE); h.door('bedSE', true, true); h.door('toiS', false, true); },
    keys: [
      [0, [38.0, eye, 19.0], [36.3, 4, 21.2], 62],
      [4, [36.5, eye, 20.2], [35.4, 4, 23.6], 66],
      [8.5, [36.5, eye, 22.3], [31.4, 4.7, 23.4], 68],
      [13.5, [36.3, eye, 22.6], [36.9, 4.1, 24.6], 64],
      [18, [36.4, eye, 21.9], [33.2, 4.4, 23.6], 66],
    ],
    cues: [
      [0.4, h => h.door('toiS', true)], [1.4, h => h.dev('toiS')], [3.4, h => h.dev('exh.toiS')], [6.4, h => h.near('Rain shower', 34, 23.9)], [11.4, h => h.near('Rain shower', 34, 23.9)],
      [8.8, h => { h.click('Master toilet cupboard · door 1'); h.click('Master toilet cupboard · door 2'); }], [16.4, h => { h.click('Master toilet cupboard · door 1'); h.click('Master toilet cupboard · door 2'); }],
    ],
    caption: [cap('toiS', 4.4, 'Master washroom')],
  });

  /* ---------- 15. bedroom 2 and its washroom ---------- */
  add({
    id: 'bed2', dur: 30, mode: 'walk', frame: 'F', hour: 8.7,
    setup: h => { day(h); h.devs(ROOMLIGHTS.bedNE, false); h.door('bedNE', false, true); h.devs(['toiS', 'exh.toiS'], false); },
    keys: [
      [0, [27.2, eye, 10.8], [29.8, 4.2, 8.9], 60],
      [4, [28.8, eye, 9.0], [34, 4, 5.6]],
      [8.5, [31.7, eye, 8.7], [36.6, 2.8, 4.0]],
      [13.5, [33.2, eye, 7.9], [37.7, 4.6, 10.3]],
      [19, [33.6, eye, 8.7], [42.1, 4.2, 8.3]],
      [24.5, [35.6, eye, 8.5], [41.7, 4.6, 3.2]],
      [30, [32.6, eye, 7.9], [29.8, 4.2, 3.0]],
    ],
    cues: [
      [0.6, h => h.door('bedNE', true)], [4.4, h => h.dev('bedNE.cove')], [5.2, h => h.dev('bedNE.main')], [6.0, h => h.dev('bedNE.lamps')], [7, h => h.dev('bedNE.fan')], [8, h => h.dev('bedNE.ac')], [10, h => h.dev('tv2')],
      [16.4, h => h.click('Bedroom 2 wardrobe · left door')], [17.8, h => h.click('Bedroom 2 wardrobe · right door')], [21.4, h => { h.click('Bedroom 2 wardrobe · left door'); h.click('Bedroom 2 wardrobe · right door'); }],
      [22.6, h => h.click('Bedroom 2 curtains')], [25.8, h => h.click('Bedroom 2 curtains')],
    ],
    caption: [cap('bedNE', 4.6), { at: 0.6, title: 'Next morning', sub: 'East light in Bedroom 2', hold: 3.2 }],
  });
  add({
    id: 'bed2Bath', dur: 14, mode: 'walk', frame: 'F', hour: 8.8, fadeIn: 0,
    setup: h => { day(h); h.devs(ROOMLIGHTS.bedNE); h.door('bedNE', true, true); h.door('toiN', false, true); },
    keys: [
      [0, [32.6, eye, 7.9], [29.8, 4.2, 3.0], 60],
      [4, [31.3, eye, 3.3], [26, 4.2, 2.3], 66],
      [8.5, [29.1, eye, 3.0], [24.4, 4.7, 1.4], 68],
      [14, [29.2, eye, 3.1], [28.9, 3.9, 0.9], 64],
    ],
    cues: [
      [0.4, h => h.door('toiN', true)], [1.4, h => h.dev('toiN')], [3.4, h => h.dev('exh.toiN')], [6.0, h => h.near('Rain shower', 26.7, 1.5)], [10.4, h => h.near('Rain shower', 26.7, 1.5)],
      [8.4, h => h.click('Attached toilet cupboard · door')], [12.6, h => h.click('Attached toilet cupboard · door')],
    ],
    caption: [cap('toiN', 4.4, 'Attached washroom')],
  });

  /* ---------- 16. back to the kitchen: fridge and tall units; then the wash area ---------- */
  add({
    id: 'kitchen2', dur: 15, mode: 'walk', frame: 'F', hour: 10.0,
    setup: h => { day(h); h.devs(['toiN', 'exh.toiN', 'kitchen.under']);h.devs(['toiN', 'exh.toiN'], false); },
    keys: [
      [0, [26.4, eye, 10.4], [28.3, 3.6, 5.9], 60],
      [5, [27.1, eye, 8.8], [28.3, 3.4, 5.8]],
      [8, [26.9, eye, 9.6], [31, 4.6, 10.4]],
      [11, [26.9, eye, 10.6], [28.2, 4.6, 14.7]],
      [15, [26.9, eye, 11.4], [28.3, 3.2, 15.5]],
    ],
    cues: [[2.6, h => h.click('French-door refrigerator')], [7.6, h => h.click('French-door refrigerator')], [10.4, h => h.click('Built-in microwave')], [13.6, h => h.click('Built-in microwave')]],
    caption: [{ at: 1.2, title: 'Refrigerator and tall units' }],
  });
  add({
    id: 'wash', dur: 16, mode: 'walk', frame: 'F', hour: 10.2,
    setup: h => { day(h); h.dev('kitchen.under'); h.door('wash', false, true); },
    keys: [
      [0, [22.4, eye, 17.4], [22.4, 4, 21.2], 62],
      [4, [22.4, eye, 20.2], [25.4, 3.4, 23.2], 66],
      [8.5, [22.9, eye, 22.7], [28.5, 2.4, 22.5]],
      [12.5, [23.0, eye, 22.2], [26.6, 3.6, 24.0]],
      [16, [22.8, eye, 22.0], [27.6, 3.0, 22.7]],
    ],
    cues: [[0.5, h => h.door('wash', true)], [1.2, h => h.dev('wash')], [6.6, h => h.click('Front-load washing machine')], [14.6, h => h.click('Front-load washing machine')]],
    caption: [cap('wash', 4.2)],
  });

  /* ---------- 17. through the hall to the basin and the common washroom ---------- */
  add({
    id: 'passage', dur: 12, mode: 'walk', frame: 'F', hour: 11.0,
    setup: h => { day(h); h.door('wash', false, true); h.devs(['living.cove', 'tv.back']); },
    keys: [
      [0, [19.2, eye, 10.4], [14, 4.2, 17], 62],
      [5, [13.2, eye, 9.8], [9.4, 4.0, 9.6]],
      [9, [10.4, eye, 10.7], [8.5, 3.8, 9.0]],
      [12, [9.6, eye, 10.9], [7.3, 4.2, 11.2]],
    ],
    caption: [{ at: 5.4, title: 'Common wash basin' }],
  });
  add({
    id: 'commonBath', dur: 13, mode: 'walk', frame: 'F', hour: 11.0, fadeIn: 0,
    setup: h => { day(h); h.devs(['living.cove', 'tv.back']); h.door('toiC', false, true); },
    keys: [
      [0, [9.6, eye, 10.9], [7.3, 4.2, 11.2], 62],
      [4, [8.3, eye, 11.2], [4, 4, 10.4], 66],
      [8.5, [6.3, eye, 10.7], [2.2, 2.6, 10.3], 70],
      [13, [6.2, eye, 9.6], [4.8, 5.2, 12.4], 68],
    ],
    cues: [
      [0.4, h => h.door('toiC', true)], [1.4, h => h.dev('toiC')], [3.2, h => h.dev('exh.toiC')], [6.0, h => h.near('Rain shower', 5, 9.5)], [9.6, h => h.near('Rain shower', 5, 9.5)],
      [9.4, h => h.click('Common toilet cupboard · door')], [12.4, h => h.click('Common toilet cupboard · door')],
    ],
    caption: [cap('toiC', 4.2, 'Common washroom')],
  });

  /* ---------- 18. bedroom 3 and its balcony ---------- */
  add({
    id: 'bed3', dur: 30, mode: 'walk', frame: 'F', hour: 16.3,
    setup: h => { day(h); h.door('toiC', false, true); h.devs(ROOMLIGHTS.bedW, false); h.door('bedW', false, true); h.win('bedW', 0); },
    keys: [
      [0, [9.5, eye, 10.4], [8.9, 4.2, 12.7], 60],
      [4, [8.9, eye, 12.0], [6, 3.6, 18]],
      [8.5, [8.8, eye, 14.8], [3.9, 2.6, 19.8]],
      [13.5, [8.0, eye, 16.2], [2.9, 3.8, 13.7]],
      [19, [8.7, eye, 20.4], [8.3, 4.2, 25.2]],
      [24, [8.2, eye, 23.4], [3.1, 4.6, 25.0]],
      [30, [3.7, eye, 25.9], [6, 0, 60]],
    ],
    cues: [
      [0.5, h => h.door('bedW', true)], [4.4, h => h.dev('bedW.cove')], [5.2, h => h.dev('bedW.main')], [6.0, h => h.dev('bedW.lamps')], [7, h => h.dev('bedW.fan')], [8, h => h.dev('bedW.ac')], [11, h => h.dev('bedW.desk')],
      [16.4, h => h.click('Bedroom 3 wardrobe · left door')], [17.8, h => h.click('Bedroom 3 wardrobe · right door')], [21.2, h => { h.click('Bedroom 3 wardrobe · left door'); h.click('Bedroom 3 wardrobe · right door'); }],
      [21.6, h => h.click('Bedroom 3 curtains')], [23.8, h => h.click('Bedroom 3 curtains')], [24.6, h => h.win('bedW', 1)],
    ],
    caption: [cap('bedW', 4.6)],
  });

  /* ---------- 19. the whole flat lit, then the towers at night ---------- */
  const ALLON = h => { evening(h); h.devs([...ROOMLIGHTS.bedSE, ...ROOMLIGHTS.bedNE, ...ROOMLIGHTS.bedW, 'toiN', 'toiS', 'toiC', 'wash', 'bedSE.desk', 'workstation', 'bedW.desk', 'tv2']); };
  {
    const c = [22, 13.4], keys = [];
    for (let i = 0; i < 7; i++) { const k = i / 6, a = (150 - 130 * k) * Math.PI / 180, R = 44 + 10 * k; keys.push([k * 16, [c[0] + Math.sin(a) * R, 46 + 12 * k, c[1] - Math.cos(a) * R], [c[0], 1.5, c[1]], i ? undefined : 44]); }
    add({ id: 'finale', dur: 16, mode: 'doll', frame: 'F', hour: 19.6, near: 0.5, far: 6000, setup: ALLON, keys, caption: [{ at: 1.0, title: 'C · 1103', sub: '3 BHK · 1,739 sq ft saleable · 11th floor, Tower C', hold: 6 }] });
  }
  add({
    id: 'finale2', dur: 12, mode: 'society', frame: 'S', hour: 19.6, near: 4, far: 12000, detail: false, fog: 0.0003, setup: ALLON,
    keys: [[0, [190, 132, 150], [104, 117, 70], 38], [12, [360, 230, 360], [68, 78, 150], 42]],
  });

  /* ---------- 20. into the television, and out on the logo ---------- */
  add({
    id: 'outro', dur: 18, mode: 'walk', frame: 'F', hour: 19.6, fadeOut: 1.6,
    setup: h => { h.allOff(); h.devs(['living.cove', 'tv.back', 'tv', 'mandir', 'mandir.diya', 'cornerlamp']); app.DEV.tv.tOff = ((6.2 - (app.film.t + 1.0)) % 20 + 20) % 20; },
    keys: [
      [0, [16.75, 5.3, 16.2], TVC, 60],
      [5, [16.75, 5.05, 12.6], TVC, 46],
      [10, [16.75, 4.78, 9.7], [16.75, 4.66, 4.72], 27],
      [13.5, [16.75, 4.72, 9.0], [16.75, 4.725, 4.72], 18.5],
      [18, [16.75, 4.72, 8.9], [16.75, 4.725, 4.72], 18.2],
    ],
    draw(c, t, { smooth }) {
      const a = smooth(12.4, 13.9, t); if (a <= 0) return;
      c.globalAlpha = a; c.fillStyle = '#050505'; c.fillRect(0, 0, 1920, 1080);
      if (logo.complete && logo.naturalWidth) { const s = 940 * (0.97 + 0.03 * smooth(12.4, 17, t)); c.drawImage(logo, 960 - s / 2, 540 - s / 2, s, s); }
      c.globalAlpha = 1;
    },
  });
  return shots;
}
