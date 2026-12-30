// What stands around the plot, read off Google Maps satellite and Street View imagery (Street View: January 2026;
// satellite: 2026). Offsets were taken in metres east/north of the plot's south-east corner, against the map's
// scale bar: good to about 3 m beside the plot and 10 m further out. Storey counts marked est. are estimates.
// The plot's long axis bears 351 degrees, not due north, so everything is turned into the plan's own frame here.
const M2F = 3.28084, SE = [135.3, 300], C9 = Math.cos(9 * Math.PI / 180), S9 = Math.sin(9 * Math.PI / 180);
export const TRUE_NORTH_OFFSET = 9;            // degrees: add to a true bearing to get a bearing in the plan's frame
export const P = (E, N) => [SE[0] + (E * C9 + N * S9) * M2F, SE[1] - (-E * S9 + N * C9) * M2F];
const B = (E, N, w, d, floors, color, name) => { const [x, z] = P(E, N); return { x, z, w: w * M2F, d: d * M2F, floors, color, name }; };
const R = (E0, N0, E1, N1) => { const a = P(E0, N0), b = P(E1, N1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };

const RAW = '#a7aaa3', NET = '#8fa48c', CREAM = '#e4dccb', OFFW = '#ece8de', BEIGE = '#dccfb6', GREY = '#b9bbb8', SHED = '#8f9aa3';
const buildings = [
  // Shree Krishna Sparsh phase 1, directly west: five blocks, about 12-13 slabs up, bare concrete under green net
  B(-63, 55, 22, 42, 13, NET, 'Shree Krishna Sparsh · phase 1'), B(-59, 12, 26, 31, 13, RAW), B(-104, 59, 19, 26, 12, NET), B(-100, 28, 15, 22, 12, RAW), B(-91, 2, 24, 16, 12, OFFW),
  B(-143, 25, 20, 55, 1, SHED),                                                        // labour sheds west of phase 1
  // Utsav Residency, directly south across Flower Garden Road: G+4 blocks round a green court, shops at the corner
  B(-55, -45, 30, 12, 5, CREAM, 'Utsav Residency'), B(-17, -45, 30, 12, 5, CREAM), B(-71, -74, 12, 36, 5, OFFW), B(1, -76, 12, 40, 5, CREAM),
  B(-53, -106, 30, 12, 5, OFFW), B(-17, -106, 30, 12, 5, CREAM), B(-36, -76, 22, 12, 5, CREAM),
  B(-100, -70, 16, 40, 4, CREAM), B(-118, -98, 14, 22, 3, OFFW),
  B(-8, -125, 25, 14, 1, SHED), B(-8, -145, 25, 14, 1, SHED),                          // two sheds on the main road
  // Shree Hari Luxuria: finished 12-13 storey slabs, beige with white bands
  B(-40, -233, 35, 22, 13, BEIGE, 'Shree Hari Luxuria'), B(-76, -238, 20, 44, 13, BEIGE), B(-65, -288, 35, 22, 13, BEIGE), B(-28, -286, 20, 44, 12, BEIGE),
  B(50, -1546, 72, 52, 2, '#eeeae0', 'DMart · Dindoli'),                               // big-box store 1.5 km south, off Dindoli-Kharvasa Road
  // east side of the main road: a shed and a strip of small shops
  B(52, 23, 13, 13, 1, SHED), B(55, 36, 8, 9, 1, OFFW), B(55, 47, 8, 9, 1, CREAM), B(55, 58, 8, 9, 1, GREY), B(55, 69, 8, 9, 1, OFFW),
];
// built-up areas to fill with typical houses: [rect, count, size range m, floors range, colours]
const F = (rect, n, size, floors, colors) => ({ rect, n, size: [size[0] * M2F, size[1] * M2F], floors, colors });
const fill = [
  F(R(-128, 96, -14, 156), 46, [6, 10], [2, 3], [OFFW, GREY, '#e9e2d6']),               // row houses directly north
  F(R(56, 22, 156, 190), 90, [6, 9], [2, 2], [OFFW, '#dfe0de', '#efece4']),             // row houses north-east, over the road
  F(R(-262, -255, -98, -125), 110, [6, 10], [2, 3], [CREAM, OFFW]),                     // Bilipatra Bunglows
  F(R(50, -370, 127, -296), 36, [6, 9], [2, 3], [OFFW, CREAM]),                         // row houses south-east
  F(R(288, -62, 328, 82), 26, [6, 9], [2, 2], [GREY, RAW]),                             // rows under construction, east
  // further out, by compass side: what the area is like rather than plot-by-plot
  F(R(-900, 380, 520, 1350), 620, [7, 12], [2, 3], [GREY, OFFW, '#d9d3c7', '#cfcac0']), // north of the railway: dense low rows
  F(R(-1350, -620, -360, 250), 420, [7, 12], [2, 3], [OFFW, CREAM, GREY]),              // west: Dindoli
  F(R(-1250, -560, -420, 200), 26, [18, 30], [6, 12], [OFFW, CREAM]),                   //   with scattered white/cream clusters
  F(R(-900, -1350, 30, -340), 460, [7, 12], [2, 3], [CREAM, OFFW, GREY]),               // south
  F(R(-820, -1250, -20, -420), 34, [18, 32], [10, 13], [BEIGE, CREAM]),                 //   with 10-13 storey beige clusters
  F(R(520, -1000, 1300, -520), 60, [7, 11], [1, 2], [OFFW, GREY]),                      // Deladva side, south-east
];
const T = (rect, n, grid) => ({ rect, n, grid });
const treeAreas = [
  T(R(-340, 0, -160, 110), 90), T(R(-330, 120, -140, 270), 40),                         // scrub and farm edges west / north-west
  T(R(170, 140, 310, 235), 70),                                                          // wooded farmstead north-east
  T(R(48, -328, 300, -112), 0, 30),                                                      // orchard grid south-east (30 ft spacing)
  T(R(-770, 30, -650, 150), 120),                                                        // Dindoli Flower Garden
  T(R(-1300, -1300, 500, 1300), 1500),                                                    // street and garden trees in the built-up areas
  T(R(300, -500, 1300, 300), 110),                                                       // field-edge trees in the farmland east
];
const [fx] = P(0, 0), cx = 209;
const lake = R(-955, -310, -685, -150), garden = R(-770, 30, -650, 150);
const railZ = x => P(0, 310)[1] + (x - 135.3) * Math.tan(15 * Math.PI / 180);          // the tracks bear 096 degrees
export const SURVEY = {
  buildings, fill, treeAreas, lake, garden, railZ,
  fields: [[R(46, -108, 150, 14), 0], [R(150, -108, 290, -40), 1], [R(150, -40, 290, 14), 0], [R(300, -300, 520, -80), 1], [R(330, 100, 600, 330), 0], [R(-300, 160, -30, 268), 1], [R(600, -300, 900, 200), 0]],
  // true where nothing should be scattered: the plot, the roads, the railway and the lake
  blocked(x, z, pad = 0) {
    if (x > -10 - pad && x < 300 + pad && z > -3700 && z < 3700 && (x > 128 - pad || (z > -30 - pad && z < 392 + pad))) return true;
    if (z > 292 - pad && z < 394 + pad && x < 140) return true;
    if (Math.abs(z - railZ(x)) < 150 + pad) return true;
    if (x > lake[0] - pad && x < lake[2] + pad && z > lake[1] - pad && z < lake[3] + pad) return true;
    return false;
  },
  // railway overbridge in the median of the main road: twin rows of round piers with hammerhead caps, no deck yet
  flyover: {
    x: cx, rowOffset: 20.5, colR: 3.3, capW: 28, height: 26, span: 82,
    zNorth: P(0, 850)[1], zSouth: P(0, -250)[1], rampSouth: [P(0, -120)[1], P(0, -250)[1]],
    scaffold: 36, crane: [cx - 2, -150], crossings: [339, 113], pipes: [236, 352],
  },
};
