// The war maps. Every map is built from blocks so everything can be broken.
// Maps are point-symmetric (team A's half mirrored for team B) so both sides are fair.
import { WSX, WSY, WSZ, SPAWN_A, THEMES as WTHEMES } from '../../core/worldcode.js';
import { VoxelWorld, B } from './voxel.js';

const G = 4;   // ground surface height: y 0 bedrock, 1..2 dirt, 3 top layer, people stand at y = 4

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// placement helper; with mirror = true every coordinate is turned 180° around the map centre
class Build {
  constructor(w, mirror = false, team = 'A') { this.w = w; this.m = mirror; this.team = team; }
  X(x) { return this.m ? this.w.sx - 1 - x : x; }
  Z(z) { return this.m ? this.w.sz - 1 - z : z; }
  set(x, y, z, v) { this.w.set(this.X(x), y, this.Z(z), v); }
  setRaw(x, y, z, v) { const w = this.w; if (w.inside(this.X(x), y, this.Z(z))) w.data[w.idx(this.X(x), y, this.Z(z))] = v; }
  get(x, y, z) { return this.w.get(this.X(x), y, this.Z(z)); }
  box(x0, y0, z0, x1, y1, z1, v) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) this.setRaw(x, y, z, v);
  }
  walls(x0, y0, z0, x1, y1, z1, v) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++)
      if (x === x0 || x === x1 || z === z0 || z === z1) this.setRaw(x, y, z, v);
  }
  // multi-storey building with window rows, a stair run on every floor and door holes at street level
  building(x0, z0, w, d, floors, wall, opts = {}) {
    const x1 = x0 + w - 1, z1 = z0 + d - 1, fh = 4, top = G + floors * fh;
    const floorT = opts.floor || B.CONC2, glass = opts.glass !== false;
    this.walls(x0, G, z0, x1, top, z1, wall);
    for (let f = 1; f <= floors; f++) this.box(x0, G + f * fh, z0, x1, G + f * fh, z1, f === floors ? (opts.roof || B.ROOF) : floorT);
    // windows: 2 wide, 2 tall on every floor
    for (let f = 0; f < floors; f++) {
      const y = G + f * fh + 1;
      for (let x = x0 + 2; x < x1 - 1; x += 4) for (const z of [z0, z1]) for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) this.setRaw(x + k, y + j, z, glass && f > 0 ? B.GLASS : B.AIR);
      for (let z = z0 + 2; z < z1 - 1; z += 4) for (const x of [x0, x1]) for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) this.setRaw(x, y + j, z + k, glass && f > 0 ? B.GLASS : B.AIR);
    }
    // doors on all four sides
    const mx = x0 + (w >> 1), mz = z0 + (d >> 1);
    for (let j = 0; j < 3; j++) for (let k = -1; k <= 0; k++) { this.setRaw(mx + k, G + j, z0, B.AIR); this.setRaw(mx + k, G + j, z1, B.AIR); this.setRaw(x0, G + j, mz + k, B.AIR); this.setRaw(x1, G + j, mz + k, B.AIR); }
    // stairs along the inside of the x0 wall; hole in each floor above the stairs
    for (let f = 0; f < floors; f++) {
      const by = G + f * fh;
      for (let s = 0; s < fh; s++) for (let k = 1; k <= 2; k++) this.box(x0 + 1 + s, by, z0 + k, x0 + 1 + s, by + s, z0 + k, opts.stair || B.CONC);
      for (let s = 0; s < fh + 1; s++) for (let k = 1; k <= 2; k++) this.setRaw(x0 + 1 + s, by + fh, z0 + k, B.AIR);
    }
    // roof parapet
    for (let x = x0; x <= x1; x++) for (const z of [z0, z1]) if ((x - x0) % 2 === 0) this.setRaw(x, top + 1, z, wall);
    for (let z = z0; z <= z1; z++) for (const x of [x0, x1]) if ((z - z0) % 2 === 0) this.setRaw(x, top + 1, z, wall);
  }
  container(x, y, z, len, alongX, v) {
    const [a, b] = alongX ? [len, 3] : [3, len];
    this.box(x, y, z, x + a - 1, y + 2, z + b - 1, v);
    // open end so it can be used as cover / a tunnel
    if (alongX) for (let j = 0; j < 2; j++) for (let k = 0; k < 1; k++) this.box(x + 1, y, z + 1, x + a - 2, y + 1, z + 1, B.AIR);
    else this.box(x + 1, y, z + 1, x + 1, y + 1, z + b - 2, B.AIR);
  }
  sandbags(x0, z0, len, alongX, h = 2) {
    for (let i = 0; i < len; i++) for (let j = 0; j < h; j++) this.setRaw(alongX ? x0 + i : x0, G + j, alongX ? z0 : z0 + i, B.SANDBAG);
  }
  tree(x, z, h = 5, pine = false) {
    for (let y = 0; y < h; y++) this.setRaw(x, G + y, z, B.BARK);
    const r = pine ? 2 : 2;
    for (let y = 0; y < (pine ? 5 : 3); y++) for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) {
      const rr = pine ? 2 - Math.floor(y / 2) : (y === 2 ? 1 : 2);
      if (Math.abs(dx) > rr || Math.abs(dz) > rr || (Math.abs(dx) === rr && Math.abs(dz) === rr && rr > 0)) continue;
      if (this.get(x + dx, G + h - 1 + y, z + dz) === B.AIR) this.setRaw(x + dx, G + h - 1 + y, z + dz, B.LEAF);
    }
  }
  car(x, z, alongX, color) {
    const L = 5, Wd = 3;
    const [a, b] = alongX ? [L, Wd] : [Wd, L];
    this.box(x, G, z, x + a - 1, G, z + b - 1, B.DARK);
    this.box(x, G + 1, z, x + a - 1, G + 1, z + b - 1, color);
    if (alongX) { this.box(x + 1, G + 2, z, x + 3, G + 2, z + b - 1, B.GLASS); this.box(x + 1, G + 3, z, x + 3, G + 3, z + b - 1, color); }
    else { this.box(x, G + 2, z + 1, x + a - 1, G + 2, z + 3, B.GLASS); this.box(x, G + 3, z + 1, x + a - 1, G + 3, z + 3, color); }
  }
  // round tank / tower: filled or hollow cylinder of blocks
  cyl(cx, cz, r, y0, y1, v, hollow = false) {
    for (let y = y0; y <= y1; y++) for (let z = cz - r; z <= cz + r; z++) for (let x = cx - r; x <= cx + r; x++) {
      const d = Math.hypot(x - cx, z - cz); if (d > r + 0.3 || (hollow && d < r - 0.7)) continue; this.setRaw(x, y, z, v);
    }
  }
  palm(x, z, h = 7) {
    for (let y = 0; y < h; y++) this.setRaw(x + (y > h - 3 ? 1 : 0), G + y, z, B.BARK);
    const tx = x + 1, ty = G + h;
    this.setRaw(tx, ty, z, B.LEAF);
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) for (let k = 1; k <= 3; k++) this.setRaw(tx + dx * k, ty - (k === 3 ? 1 : 0), z + dz * k, B.LEAF);
  }
  lamp(x, z) { for (let y = 0; y < 5; y++) this.setRaw(x, G + y, z, B.DARK); this.setRaw(x, G + 5, z, B.YELLOW); }
  beacon(x, z) { const v = (this.m ? 'B' : 'A') === 'A' ? B.ORANGE : B.BLUE; for (let y = 0; y < 7; y++) this.setRaw(x, G + y, z, y % 2 ? B.DARK : v); }
}

function ground(w, top = B.GRASS) {
  w.fill(0, 0, 0, w.sx - 1, 0, w.sz - 1, B.BEDROCK);
  w.fill(0, 1, 0, w.sx - 1, 2, w.sz - 1, B.DIRT);
  w.fill(0, 3, 0, w.sx - 1, 3, w.sz - 1, top);
}

// spawn spots for both teams (A = low z, B = mirrored)
function spawns(w, list) {
  const A = list.map(([x, z]) => [x + 0.5, z + 0.5]);
  const Bs = list.map(([x, z]) => [w.sx - 1 - x + 0.5, w.sz - 1 - z + 0.5]);
  return { A, B: Bs };
}

// ------------------------------------------------------------------ map 1: Dock 9
function dock() {
  const w = new VoxelWorld(112, 40, 112), R = rng(9);
  ground(w);
  const one = new Build(w);
  // roads: long road through the middle and a cross road at the centre line
  one.box(53, 3, 0, 58, 3, 111, B.ASPHALT);
  one.box(0, 3, 53, 103, 3, 58, B.ASPHALT);
  for (let z = 0; z < 112; z += 4) { one.box(55, 3, z, 56, 3, z + 1, B.LINE); }
  for (let x = 0; x < 104; x += 4) one.box(x, 3, 55, x + 1, 3, 56, B.LINE);
  // sea on the east edge with a quay wall
  one.box(104, 1, 0, 111, 3, 111, B.AIR); one.box(104, 1, 0, 111, 2, 111, B.WATER);
  one.box(102, 3, 0, 103, 4, 111, B.CONC);
  for (let z = 6; z < 112; z += 12) one.box(102, 5, z, 103, 5, z, B.DARK);       // bollards
  // dock crane (once, on the quay)
  for (const [x, z] of [[96, 46], [101, 46], [96, 65], [101, 65]]) one.box(x, G, z, x, G + 24, z, B.STEEL);
  one.box(96, G + 24, 46, 101, G + 25, 65, B.RUST);
  one.box(92, G + 26, 54, 111, G + 27, 57, B.RUST);
  one.box(108, G + 10, 55, 108, G + 25, 55, B.DARK); one.box(107, G + 8, 54, 109, G + 9, 57, B.CRATE);
  // central warehouse (the objective), symmetric around the centre
  one.walls(42, G, 47, 69, G + 9, 64, B.TEAL);
  one.box(42, G + 10, 47, 69, G + 10, 64, B.ROOF);
  for (let x = 42; x <= 69; x += 3) one.box(x, G + 11, 47, x, G + 11, 64, B.ROOF);
  for (const z of [47, 64]) one.box(52, G, z, 59, G + 5, z, B.AIR);            // big doors front/back
  for (const x of [42, 69]) one.box(x, G, 54, x, G + 3, 57, B.AIR);            // side doors
  for (const x of [42, 69]) for (let z = 49; z < 63; z += 4) one.box(x, G + 6, z, x, G + 7, z + 1, B.GLASS);
  one.box(43, G, 48, 68, G, 63, B.CONC2);                                        // floor slab
  // catwalk inside
  one.box(43, G + 5, 48, 45, G + 5, 63, B.STEEL); one.box(66, G + 5, 48, 68, G + 5, 63, B.STEEL);
  for (let s = 0; s < 5; s++) { one.box(46 + s, G, 60, 46 + s, G + s, 61, B.STEEL); one.box(65 - s, G, 50, 65 - s, G + s, 51, B.STEEL); }
  // crates inside
  for (const [x, z, h] of [[49, 51, 2], [50, 51, 1], [61, 59, 2], [62, 59, 1], [54, 57, 1], [57, 54, 1], [47, 56, 3], [64, 55, 3]])
    one.box(x, G, z, x + 1, G + h - 1, z + 1, B.CRATE);

  for (const m of [false, true]) {
    const b = new Build(w, m);
    // base: concrete pad, low walls with gaps, beacon pillars, sandbags
    b.box(42, 3, 1, 69, 3, 14, B.CONC2);
    b.walls(42, G, 1, 69, G + 1, 14, B.CONC);
    b.box(52, G, 14, 59, G + 1, 14, B.AIR); b.box(42, G, 6, 42, G + 1, 9, B.AIR); b.box(69, G, 6, 69, G + 1, 9, B.AIR);
    b.box(42, G, 1, 69, G + 1, 1, B.CONC); b.box(44, G + 2, 1, 67, G + 4, 1, B.CONC);
    b.beacon(44, 3); b.beacon(67, 3);
    b.sandbags(46, 18, 6, true); b.sandbags(60, 18, 6, true); b.sandbags(50, 22, 3, true, 1); b.sandbags(59, 22, 3, true, 1);
    // office building near the west side
    b.building(14, 24, 14, 12, 3, B.CONC, { glass: true });
    // brick depot further forward
    b.building(22, 66, 12, 10, 2, B.BRICK, { roof: B.ROOF });
    // container yard
    b.container(72, G, 20, 7, true, B.RUST); b.container(72, G + 3, 20, 7, true, B.OLIVE);
    b.container(72, G, 25, 7, true, B.TEAL); b.container(82, G, 18, 7, false, B.OLIVE);
    b.container(86, G, 18, 7, false, B.RUST); b.container(86, G + 3, 19, 6, false, B.TEAL);
    b.container(74, G, 34, 7, true, B.OLIVE); b.container(30, G, 42, 7, true, B.RUST);
    b.container(34, G, 46, 7, false, B.TEAL);
    // barriers and crates in the field
    for (const [x, z] of [[36, 30], [76, 42], [60, 36], [48, 38], [88, 38]]) b.box(x, G, z, x + 1, G + 1, z + 1, B.CRATE);
    b.sandbags(30, 34, 4, false); b.sandbags(80, 44, 5, true);
    for (const [x, z] of [[40, 44], [70, 40]]) { b.box(x, G, z, x, G, z, B.STEEL); b.box(x + 1, G, z, x + 1, G + 1, z, B.STEEL); }
    // street lamps along the road
    for (const z of [20, 32, 44]) { b.lamp(51, z); b.lamp(60, z); }
    // trees on the grass edge
    for (const [x, z] of [[4, 10], [8, 30], [5, 44], [12, 52], [34, 6], [92, 8]]) b.tree(x, z, 5);
  }
  return { w, name: 'الرصيف 9', id: 'dock', sky: 'day', spawns: spawns(w, [[48, 5], [52, 7], [56, 5], [60, 7], [64, 5], [50, 10], [62, 10]]) };
}

// ------------------------------------------------------------------ map 2: Tower Town
function towers() {
  const w = new VoxelWorld(112, 48, 112), R = rng(4);
  ground(w, B.CONC2);
  const one = new Build(w);
  // street grid
  for (const c of [18, 54, 90]) { one.box(c, 3, 0, c + 5, 3, 111, B.ASPHALT); one.box(0, 3, c, 111, 3, c + 5, B.ASPHALT); }
  for (const c of [18, 54, 90]) for (let k = 0; k < 112; k += 5) { one.box(c + 2, 3, k, c + 3, 3, k + 1, B.LINE); one.box(k, 3, c + 2, k + 1, 3, c + 3, B.LINE); }
  // central plaza with a fountain basin and planters
  one.box(42, 3, 42, 69, 3, 69, B.TILE);
  one.walls(51, G, 51, 60, G, 60, B.CONC); one.box(52, 3, 52, 59, 3, 59, B.WATER); one.box(55, G, 55, 56, G + 3, 56, B.CONC);
  for (const [x, z] of [[44, 44], [66, 44], [44, 66], [66, 66]]) { one.box(x, G, z, x + 1, G, z + 1, B.CONC); one.tree(x, z, 4); }
  for (const m of [false, true]) {
    const b = new Build(w, m);
    // spawn courtyard
    b.box(40, 3, 1, 71, 3, 12, B.TILE);
    b.walls(40, G, 1, 71, G + 1, 12, B.CONC); b.box(50, G, 12, 61, G + 1, 12, B.AIR);
    b.beacon(42, 3); b.beacon(69, 3);
    // towers
    b.building(4, 4, 12, 12, 6, B.CONC, {});
    b.building(26, 24, 12, 12, 8, B.BRICK, { stair: B.CONC });
    b.building(76, 24, 12, 12, 5, B.TEAL, { floor: B.CONC2 });
    b.building(4, 62, 12, 12, 4, B.CONC, {});
    b.building(26, 62, 12, 10, 7, B.CONC2, {});
    b.building(76, 4, 12, 12, 3, B.BRICK, {});
    // sky bridge between the two inner towers at floor 3
    b.box(38, G + 12, 28, 41, G + 12, 30, B.STEEL); b.box(38, G + 13, 28, 41, G + 13, 28, B.DARK); b.box(38, G + 13, 30, 41, G + 13, 30, B.DARK);
    // parked cars, barricades, bus stop, lamps
    b.car(19, 30, false, B.BLUE); b.car(56, 26, false, B.ORANGE); b.car(30, 55, true, B.WHITE); b.car(92, 40, false, B.RUST);
    b.sandbags(44, 18, 8, true); b.sandbags(60, 18, 8, true); b.sandbags(46, 34, 5, true, 1); b.sandbags(62, 34, 5, true, 1);
    for (const [x, z] of [[24, 46], [40, 38], [66, 30], [88, 48]]) b.box(x, G, z, x + 1, G + 1, z + 1, B.CRATE);
    for (const z of [8, 30, 46]) { b.lamp(17, z); b.lamp(53, z); b.lamp(60, z); }
    b.box(62, G, 40, 67, G + 3, 40, B.GLASS); b.box(62, G + 4, 39, 67, G + 4, 41, B.DARK);
  }
  return { w, name: 'مدينة الأبراج', id: 'towers', sky: 'dusk', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 3: Fort Valley
function valley() {
  const w = new VoxelWorld(112, 44, 112), R = rng(21);
  w.fill(0, 0, 0, w.sx - 1, 0, w.sz - 1, B.BEDROCK);
  // terrain: hills that rise toward each team side, a river through the middle (along x)
  const H = (x, z) => {
    const zz = Math.min(z, 111 - z);                 // distance from own edge (symmetric)
    const xx = z < 56 ? x : 111 - x;
    let h = 4 + Math.sin(xx * 0.09) * 2 + Math.cos(zz * 0.11 + xx * 0.03) * 2.2 + Math.max(0, 22 - zz) * 0.18;
    const river = Math.abs(z - 55.5);
    if (river < 5) h = 2; else if (river < 8) h = Math.min(h, 2 + (river - 5) * 1.2);
    return Math.max(2, Math.round(h));
  };
  for (let z = 0; z < 112; z++) for (let x = 0; x < 112; x++) {
    const h = H(x, z);
    for (let y = 1; y < h; y++) w.data[w.idx(x, y, z)] = y < h - 3 ? B.CONC2 : B.DIRT;
    w.data[w.idx(x, h - 1, z)] = h <= 3 ? B.SAND : B.GRASS;
    if (h <= 2) w.data[w.idx(x, 2, z)] = B.WATER;
  }
  const one = new Build(w);
  // two stone bridges across the river
  for (const bx of [28, 79]) {
    one.box(bx, 5, 46, bx + 4, 5, 65, B.CONC); one.box(bx, 6, 46, bx, 6, 65, B.CONC); one.box(bx + 4, 6, 46, bx + 4, 6, 65, B.CONC);
    for (const z of [50, 55, 60]) one.box(bx + 1, 1, z, bx + 3, 4, z, B.CONC2);
  }
  for (const m of [false, true]) {
    const b = new Build(w, m);
    const top = (x, z) => { let y = 43; while (y > 0 && b.get(x, y, z) === B.AIR) y--; return y + 1; };
    // fortress: walls with towers at the corners, on the hill
    const fy = top(56, 12);
    b.box(36, fy - 1, 4, 75, fy - 1, 24, B.CONC2);
    for (let y = 0; y < 5; y++) { b.walls(36, fy + y, 4, 75, fy + y, 24, B.CONC); }
    b.box(52, fy, 24, 59, fy + 3, 24, B.AIR);                          // gate
    for (const [x, z] of [[36, 4], [72, 4], [36, 21], [72, 21]]) { b.walls(x, fy, z, x + 3, fy + 9, z + 3, B.CONC2); b.box(x, fy + 9, z, x + 3, fy + 9, z + 3, B.CONC2); }
    for (let x = 36; x <= 75; x += 2) b.setRaw(x, fy + 5, 24, B.CONC);
    b.box(37, fy + 3, 5, 74, fy + 3, 6, B.WOOD);                       // rampart walkway at the back
    for (let s = 0; s < 4; s++) b.box(40 + s, fy, 7, 40 + s, fy + s, 8, B.WOOD);
    b.beacon(39, 10); b.beacon(72, 10);
    // ruined watchtowers in the field
    for (const [x, z, hh] of [[18, 34, 9], [92, 30, 7]]) { const ty = top(x, z); b.walls(x, ty, z, x + 4, ty + hh, z + 4, B.CONC2); b.box(x + 1, ty, z, x + 3, ty + 2, z, B.AIR); b.box(x, ty + hh, z, x + 4, ty + hh, z + 4, B.WOOD); for (let s = 0; s < hh - 1; s++) b.setRaw(x + 1 + (s % 3), ty + s, z + 3 - (s % 2), B.WOOD); }
    // rock outcrops and pines
    for (let i = 0; i < 9; i++) { const x = 4 + Math.floor(R() * 100), z = 26 + Math.floor(R() * 16), ty = top(x, z); b.box(x, ty, z, x + 1 + Math.floor(R() * 3), ty + Math.floor(R() * 3), z + 1 + Math.floor(R() * 2), B.CONC2); }
    for (let i = 0; i < 16; i++) { const x = 2 + Math.floor(R() * 108), z = 2 + Math.floor(R() * 40); if (x > 30 && x < 80 && z < 30) continue; const ty = top(x, z); for (let y = 0; y < 5; y++) b.setRaw(x, ty + y, z, B.BARK); for (let y = 0; y < 5; y++) { const r = 2 - (y >> 1); for (let dx = -r; dx <= r; dx++) for (let dz = -r; dz <= r; dz++) if (Math.abs(dx) + Math.abs(dz) <= r + 1) b.setRaw(x + dx, ty + 4 + y, z + dz, B.LEAF); } }
    b.sandbags(30, 44, 5, true, 1); b.sandbags(70, 42, 5, true, 1);
  }
  // spawn heights depend on terrain
  const sp = spawns(w, [[46, 10], [50, 14], [55, 10], [60, 14], [65, 10], [48, 18], [63, 18]]);
  return { w, name: 'وادي الحصن', id: 'valley', sky: 'morning', spawns: sp };
}

// ------------------------------------------------------------------ map 4: Pearl Resort (luxury hotel by the sea)
function resort() {
  const w = new VoxelWorld(112, 52, 112), R = rng(31);
  ground(w, B.SAND);
  const one = new Build(w);
  // sea on both long edges, promenade of pale tiles, lawns
  for (const x0 of [0, 104]) { one.box(x0, 1, 0, x0 + 7, 3, 111, B.AIR); one.box(x0, 1, 0, x0 + 7, 2, 111, B.WATER); }
  one.box(8, 3, 0, 103, 3, 111, B.SAND);
  one.box(18, 3, 0, 93, 3, 111, B.GRASS);
  one.box(52, 3, 0, 59, 3, 111, B.TILE); one.box(18, 3, 52, 93, 3, 59, B.TILE);
  // centre: infinity pool with a marble pavilion and a glass roof (the objective)
  one.box(40, 3, 44, 71, 3, 67, B.TILE);
  one.box(44, 1, 48, 67, 3, 63, B.AIR); one.box(44, 1, 48, 67, 2, 63, B.WATER); one.walls(43, 1, 47, 68, 3, 64, B.WHITE);
  for (const [x, z] of [[42, 46], [69, 46], [42, 65], [69, 65], [55, 46], [56, 65]]) one.box(x, G, z, x, G + 5, z, B.WHITE);
  one.box(41, G + 6, 45, 70, G + 6, 66, B.GLASS); one.walls(41, G + 6, 45, 70, G + 6, 66, B.WHITE);
  one.box(52, G, 54, 59, G, 57, B.WOOD); one.box(54, G + 1, 55, 57, G + 1, 56, B.WHITE);                  // island bar
  for (const [x, z] of [[46, 50], [64, 50], [46, 61], [64, 61]]) one.box(x, 3, z, x + 1, 3, z, B.WOOD);   // sun deck stepping stones
  for (const m of [false, true]) {
    const b = new Build(w, m);
    // grand hotel tower: white marble, glass floors, gold trim, sky lounge on the roof
    b.box(38, 3, 1, 73, 3, 16, B.TILE);
    b.building(46, 3, 20, 12, 9, B.WHITE, { floor: B.TILE, roof: B.WHITE, stair: B.WHITE });
    for (let f = 1; f <= 9; f++) b.box(46, G + f * 4, 3, 65, G + f * 4, 3, B.YELLOW);
    b.box(50, G + 37, 6, 61, G + 40, 11, B.GLASS); b.box(50, G + 41, 6, 61, G + 41, 11, B.WHITE);
    b.walls(38, G, 1, 73, G, 16, B.WHITE); b.box(52, G, 16, 59, G, 16, B.AIR);
    b.beacon(40, 3); b.beacon(71, 3);
    // canopy entrance with gold columns
    for (const x of [50, 61]) b.box(x, G, 17, x, G + 3, 17, B.YELLOW); b.box(49, G + 4, 15, 62, G + 4, 19, B.WHITE);
    // villas with wooden roofs and private plunge pools
    for (const [x, z] of [[14, 22], [82, 24]]) {
      b.building(x, z, 12, 9, 2, B.WHITE, { roof: B.WOOD, floor: B.WOOD });
      b.box(x + 2, 1, z + 10, x + 9, 3, z + 13, B.AIR); b.box(x + 2, 1, z + 10, x + 9, 2, z + 13, B.WATER);
    }
    // tennis court
    b.box(24, 3, 36, 40, 3, 44, B.TEAL); b.walls(24, 3, 36, 40, 3, 44, B.LINE); b.box(32, 3, 36, 32, 3, 44, B.LINE); b.box(32, G, 36, 32, G, 44, B.WHITE);
    for (let x = 23; x <= 41; x += 2) { b.setRaw(x, G, 35, B.STEEL); b.setRaw(x, G + 1, 35, B.STEEL); }
    // valet parking with sports cars
    b.box(76, 3, 36, 92, 3, 46, B.ASPHALT);
    b.car(77, 37, false, B.WHITE); b.car(81, 37, false, B.DARK); b.car(85, 37, false, B.ORANGE); b.car(89, 40, false, B.TEAL);
    // garden: palms, hedges, fountains, cabanas
    for (const [x, z] of [[20, 8], [30, 12], [86, 8], [94, 14], [22, 30], [96, 30], [36, 26], [76, 28], [12, 46], [98, 48]]) b.palm(x, z, 6 + Math.floor(R() * 3));
    for (let x = 20; x < 46; x += 1) if (x % 7 < 5) { b.setRaw(x, G, 32, B.LEAF); b.setRaw(x, G + 1, 32, B.LEAF); }
    for (let x = 66; x < 92; x += 1) if (x % 7 < 5) { b.setRaw(x, G, 32, B.LEAF); b.setRaw(x, G + 1, 32, B.LEAF); }
    b.cyl(56, 26, 3, G, G, B.WHITE, true); b.box(56, G, 26, 56, G + 3, 26, B.WHITE); b.box(54, 3, 24, 58, 3, 28, B.WATER);
    for (const x of [10, 96]) { b.box(x, G, 60, x + 3, G, 63, B.WOOD); b.box(x, G + 3, 60, x + 3, G + 3, 63, B.ORANGE); for (const [dx, dz] of [[0, 0], [3, 0], [0, 3], [3, 3]]) b.box(x + dx, G, 60 + dz, x + dx, G + 2, 60 + dz, B.WOOD); }
    b.sandbags(46, 30, 5, true, 1); b.sandbags(62, 30, 5, true, 1);
    for (const z of [22, 34, 46]) { b.lamp(51, z); b.lamp(60, z); }
  }
  return { w, name: 'منتجع اللؤلؤ', id: 'resort', sky: 'day', spawns: spawns(w, [[48, 19], [52, 21], [56, 19], [60, 21], [64, 19], [44, 22], [67, 22]]) };
}

// ------------------------------------------------------------------ map 5: Refinery (tanks, pipes, chimneys)
function refinery() {
  const w = new VoxelWorld(112, 50, 112), R = rng(55);
  ground(w, B.CONC2);
  const one = new Build(w);
  for (const c of [24, 54, 84]) { one.box(c, 3, 0, c + 3, 3, 111, B.ASPHALT); }
  one.box(0, 3, 54, 111, 3, 57, B.ASPHALT);
  // centre: pump station under a big chimney (the objective)
  one.walls(46, G, 48, 65, G + 5, 63, B.RUST); one.box(46, G + 6, 48, 65, G + 6, 63, B.STEEL);
  for (const z of [48, 63]) one.box(53, G, z, 58, G + 3, z, B.AIR);
  for (const x of [46, 65]) one.box(x, G, 54, x, G + 3, 57, B.AIR);
  one.cyl(55, 55, 2, G + 7, G + 30, B.BRICK, true); for (let y = G + 26; y <= G + 30; y += 2) one.cyl(55, 55, 2, y, y, B.WHITE, true);
  for (const [x, z] of [[50, 52], [60, 52], [50, 59], [60, 59]]) { one.cyl(x, z, 1, G, G + 2, B.YELLOW); }
  one.box(48, G, 55, 63, G, 56, B.STEEL);
  for (const m of [false, true]) {
    const b = new Build(w, m);
    b.box(40, 3, 1, 71, 3, 12, B.ASPHALT); b.walls(40, G, 1, 71, G + 1, 12, B.CONC); b.box(50, G, 12, 61, G + 1, 12, B.AIR);
    b.beacon(42, 3); b.beacon(69, 3);
    // storage tanks: white with a rust band, ladders, catwalk rings
    for (const [x, z, r, h] of [[12, 22, 6, 10], [12, 40, 5, 8], [98, 20, 6, 12], [94, 40, 4, 7]]) {
      b.cyl(x, z, r, G, G + h, B.WHITE, true); b.cyl(x, z, r, G + h, G + h, B.STEEL); b.cyl(x, z, r, G + 3, G + 4, B.RUST, true);
      b.box(x + r + 1, G, z, x + r + 1, G + h, z, B.STEEL); b.cyl(x, z, r + 1, G + h + 1, G + h + 1, B.STEEL, true);
      b.box(x - 1, G, z - r, x + 1, G + 2, z - r, B.AIR);                     // door you can walk into
    }
    // cooling tower
    for (let y = 0; y < 16; y++) { const r = Math.round(7 - Math.sin(y / 15 * Math.PI) * 2); b.cyl(34, 30, r, G + y, G + y, B.CONC, true); }
    b.box(33, G, 23, 35, G + 2, 23, B.AIR);
    // pipe racks crossing the field at two heights
    for (let x = 18; x <= 92; x++) { b.setRaw(x, G + 6, 28, B.STEEL); b.setRaw(x, G + 6, 29, B.RUST); if (x % 8 === 0) { b.box(x, G, 28, x, G + 5, 28, B.DARK); b.box(x, G, 29, x, G + 5, 29, B.DARK); } }
    for (let z = 14; z <= 46; z++) { b.setRaw(70, G + 4, z, B.TEAL); if (z % 8 === 0) b.box(70, G, z, 70, G + 3, z, B.DARK); }
    // process unit: a steel frame with three floors of catwalks and stairs
    for (const [x, z] of [[74, 34], [84, 34], [74, 44], [84, 44]]) b.box(x, G, z, x, G + 12, z, B.STEEL);
    for (const y of [G + 4, G + 8, G + 12]) b.box(74, y, 34, 84, y, 44, B.STEEL);
    for (const y of [G + 4, G + 8, G + 12]) for (let s = 0; s < 4; s++) b.box(75 + s, y - 4 + s + 1, 35, 75 + s, y - 4 + s + 1, 36, B.STEEL), b.box(75 + s, y, 35, 76 + s, y, 36, B.AIR);
    b.cyl(79, 39, 2, G + 1, G + 11, B.RUST);
    // trucks, barrels, crates, offices
    for (const [x, z] of [[30, 46], [44, 40], [62, 40], [88, 52]]) b.box(x, G, z, x + 1, G + 1, z + 1, B.CRATE);
    for (let i = 0; i < 14; i++) { const x = 20 + Math.floor(R() * 70), z = 14 + Math.floor(R() * 32); if (b.get(x, G, z) === B.AIR) { b.setRaw(x, G, z, i % 3 ? B.RUST : B.YELLOW); b.setRaw(x, G + 1, z, i % 3 ? B.RUST : B.YELLOW); } }
    b.container(30, G, 14, 7, true, B.OLIVE); b.container(60, G, 18, 7, false, B.RUST);
    b.building(16, 4, 10, 8, 2, B.BRICK, {});
    b.sandbags(44, 18, 6, true); b.sandbags(62, 18, 6, true);
    for (const z of [10, 26, 42]) { b.lamp(23, z); b.lamp(88, z); }
  }
  return { w, name: 'المصفاة', id: 'refinery', sky: 'dusk', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 6: Airfield (runway, hangars, control tower)
function airfield() {
  const w = new VoxelWorld(112, 48, 112), R = rng(77);
  ground(w, B.GRASS);
  const one = new Build(w);
  // runway across the middle with centre dashes and edge lines
  one.box(0, 3, 48, 111, 3, 63, B.ASPHALT);
  for (let x = 2; x < 112; x += 6) one.box(x, 3, 55, x + 2, 3, 56, B.LINE);
  one.box(0, 3, 49, 111, 3, 49, B.LINE); one.box(0, 3, 62, 111, 3, 62, B.LINE);
  for (const x of [4, 104]) for (let z = 51; z <= 60; z += 2) one.box(x, 3, z, x + 3, 3, z, B.LINE);
  // control tower in the middle (the objective): glass cab on a concrete shaft, stairs inside
  one.box(50, 3, 50, 61, 3, 61, B.CONC2);
  one.walls(53, G, 53, 58, G + 14, 58, B.CONC); for (const [x, z] of [[55, 53], [56, 58], [53, 55], [58, 56]]) one.box(x, G, z, x, G + 2, z, B.AIR);
  for (let s = 0; s < 14; s++) { const t = s % 4; const [x, z] = [[54, 54], [57, 54], [57, 57], [54, 57]][t]; one.setRaw(x, G + s, z, B.STEEL); }
  one.box(51, G + 15, 51, 60, G + 15, 60, B.CONC); one.walls(51, G + 16, 51, 60, G + 18, 60, B.GLASS); one.box(51, G + 19, 51, 60, G + 19, 60, B.DARK);
  one.box(55, G + 15, 55, 56, G + 15, 56, B.AIR);
  one.box(55, G + 20, 55, 55, G + 23, 55, B.STEEL); one.setRaw(55, G + 24, 55, B.ORANGE);
  for (const m of [false, true]) {
    const b = new Build(w, m);
    // apron
    b.box(8, 3, 8, 103, 3, 44, B.CONC2);
    b.box(40, 3, 1, 71, 3, 8, B.TILE); b.walls(40, G, 1, 71, G + 1, 8, B.CONC); b.box(50, G, 8, 61, G + 1, 8, B.AIR);
    b.beacon(42, 3); b.beacon(69, 3);
    // two hangars with stepped arched roofs and big open doors
    for (const x0 of [10, 76]) {
      const x1 = x0 + 24, z0 = 14, z1 = 32;
      b.walls(x0, G, z0, x1, G + 6, z1, B.STEEL);
      for (let k = 0; k < 6; k++) b.box(x0 + k, G + 7 + k, z0, x1 - k, G + 7 + k, z1, k === 5 ? B.ROOF : B.STEEL);
      for (let k = 0; k < 6; k++) { b.box(x0 + k + 1, G + 7, z0, x1 - k - 1, G + 6 + k, z0, B.AIR); b.box(x0 + k + 1, G + 7, z1, x1 - k - 1, G + 6 + k, z1, B.AIR); }
      b.box(x0 + 1, G, z1, x1 - 1, G + 6, z1, B.AIR);                       // big door toward the runway
      b.box(x0 + 9, G, z0, x0 + 14, G + 3, z0, B.AIR);
      // a cargo plane inside the hangar (blocks you can blow apart)
      const cx = x0 + 12;
      b.box(cx - 1, G + 1, z0 + 2, cx + 1, G + 3, z1 - 2, B.WHITE); b.box(cx - 10, G + 2, z0 + 8, cx + 10, G + 2, z0 + 11, B.WHITE);
      b.box(cx, G + 4, z0 + 2, cx, G + 6, z0 + 4, B.WHITE); b.box(cx - 3, G + 4, z0 + 2, cx + 3, G + 4, z0 + 3, B.WHITE);
      b.box(cx - 1, G + 3, z1 - 3, cx + 1, G + 3, z1 - 2, B.GLASS);
      for (const x of [cx - 6, cx + 6]) b.box(x, G + 1, z0 + 9, x, G + 1, z0 + 10, B.DARK);
      b.box(cx, G, z0 + 4, cx, G, z0 + 4, B.DARK); b.box(cx, G, z1 - 4, cx, G, z1 - 4, B.DARK);
    }
    // terminal with a glass front
    b.building(40, 14, 32, 10, 2, B.WHITE, { floor: B.TILE });
    for (let x = 41; x < 71; x++) for (let y = G + 1; y < G + 7; y++) if (x % 4) b.setRaw(x, y, 23, B.GLASS);
    // fuel trucks, baggage carts, barriers
    for (const [x, z] of [[38, 38], [70, 36]]) { b.box(x, G, z, x + 5, G, z + 2, B.DARK); b.box(x, G + 1, z, x + 1, G + 2, z + 2, B.YELLOW); b.cyl(x + 4, z + 1, 1, G + 1, G + 2, B.WHITE); }
    for (let i = 0; i < 6; i++) b.box(46 + i * 3, G, 34, 47 + i * 3, G, 35, i % 2 ? B.CRATE : B.TEAL);
    b.sandbags(46, 42, 6, true); b.sandbags(60, 42, 6, true);
    for (const x of [6, 104]) for (let z = 10; z <= 40; z += 10) b.lamp(x, z);
    for (const [x, z] of [[4, 4], [106, 6], [2, 30]]) b.tree(x, z, 5);
  }
  return { w, name: 'المطار', id: 'airfield', sky: 'morning', spawns: spawns(w, [[46, 3], [50, 5], [55, 3], [60, 5], [65, 3], [48, 6], [63, 6]]) };
}

// ------------------------------------------------------------------ map 7: Old Market (narrow alleys around a domed hall)
function souk() {
  const w = new VoxelWorld(112, 44, 112);
  ground(w, B.SAND);
  const one = new Build(w);
  // paved square and the domed hall in the middle (the objective)
  one.box(38, 3, 38, 73, 3, 73, B.TILE);
  one.cyl(56, 56, 10, G, G + 6, B.SAND, true);
  for (let k = 0; k < 7; k++) one.cyl(56, 56, 10 - k * 1.4, G + 7 + k, G + 7 + k, k === 6 ? B.TEAL : B.SAND, k < 6);
  for (const [dx, dz] of [[0, 1], [0, -1], [1, 0], [-1, 0]]) {      // four arched gates
    const x = 56 + dx * 10, z = 56 + dz * 10;
    for (let k = -2; k <= 1; k++) for (let y = 0; y < (k === -2 || k === 1 ? 3 : 4); y++) one.setRaw(dx ? x : x + k, G + y, dz ? z : z + k, B.AIR);
  }
  for (const [x, z] of [[52, 52], [59, 52], [52, 59], [59, 59]]) one.box(x, G, z, x, G + 6, z, B.WHITE);   // pillars inside
  one.cyl(56, 56, 2, G, G, B.WHITE); one.box(56, 3, 56, 56, 3, 56, B.WATER);                          // fountain
  for (const [x, z] of [[46, 40], [64, 70], [40, 64], [70, 46]]) { one.box(x, G, z, x + 1, G, z + 1, B.CRATE); }
  for (const m of [false, true]) {
    const b = new Build(w, m);
    // spawn gate: thick city wall with towers
    b.box(36, 3, 1, 75, 3, 12, B.TILE);
    b.box(30, G, 14, 81, G + 4, 15, B.SAND); b.box(50, G, 14, 61, G + 3, 15, B.AIR);
    for (const x of [30, 46, 63, 79]) b.box(x, G, 13, x + 2, G + 7, 16, B.SAND);
    for (let x = 30; x <= 81; x += 2) b.setRaw(x, G + 5, 14, B.SAND);
    b.beacon(38, 4); b.beacon(73, 4);
    // two rows of market houses with alleys between them
    const cols = [[6, B.SAND], [20, B.WHITE], [70, B.SAND], [84, B.WHITE], [98, B.SAND]];
    for (const [x, wall] of cols) {
      b.building(x, 20, 9, 8, 2, wall, { roof: B.CONC2, glass: false });
      b.building(x, 32, 9, 7, 1 + ((x >> 3) & 1), wall === B.SAND ? B.WHITE : B.SAND, { roof: B.CONC2, glass: false });
    }
    // covered market street in front of the spawn: stalls with awnings
    for (let i = 0; i < 6; i++) {
      const x = 32 + i * 8, col = [B.RUST, B.TEAL, B.OLIVE][i % 3];
      if ((x > 46 && x < 62) || x > 66) continue;
      b.box(x, G, 26, x + 3, G, 27, B.WOOD); b.box(x, G + 1, 26, x, G + 2, 26, B.WOOD); b.box(x + 3, G + 1, 26, x + 3, G + 2, 26, B.WOOD);
      b.box(x - 1, G + 3, 25, x + 4, G + 3, 28, col);
      b.box(x + 1, G + 1, 27, x + 2, G + 1, 27, B.CRATE);
    }
    // arches over the alleys toward the square
    for (const x of [31, 77]) { b.box(x - 2, G, 44, x - 2, G + 5, 44, B.SAND); b.box(x + 2, G, 44, x + 2, G + 5, 44, B.SAND); b.box(x - 2, G + 5, 44, x + 2, G + 6, 44, B.SAND); }
    // a minaret-like tower you can climb
    b.cyl(14, 46, 2, G, G + 14, B.WHITE, true); for (let s = 0; s < 14; s++) { const [x, z] = [[13, 45], [15, 45], [15, 47], [13, 47]][s % 4]; b.setRaw(x, G + s, z, B.WOOD); }
    b.box(13, G, 44, 14, G + 2, 44, B.AIR); b.cyl(14, 46, 3, G + 15, G + 15, B.WHITE); b.cyl(14, 46, 3, G + 16, G + 16, B.WHITE, true);
    b.box(14, G + 15, 46, 14, G + 15, 46, B.AIR);
    // carts, jars and low walls
    for (const [x, z] of [[40, 34], [66, 36], [24, 46], [86, 44]]) { b.box(x, G, z, x + 2, G, z + 1, B.WOOD); b.setRaw(x, G + 1, z, B.CRATE); }
    b.sandbags(44, 40, 5, true); b.sandbags(62, 40, 5, true);
    for (const [x, z] of [[4, 6], [104, 8], [26, 4], [90, 4]]) b.palm(x, z, 7);
  }
  return { w, name: 'السوق القديم', id: 'souk', sky: 'dusk', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 8: Rail Station (trains across the middle)
function station() {
  const w = new VoxelWorld(112, 44, 112);
  ground(w, B.GRASS);
  const one = new Build(w);
  // gravel bed and four tracks along x through the middle
  one.box(0, 3, 46, 111, 3, 65, B.CONC2);
  for (const z of [47, 52, 59, 64]) { one.box(0, 3, z - 1, 111, 3, z + 1, B.DARK); for (let x = 0; x < 112; x += 2) one.box(x, 3, z - 1, x, 3, z + 1, B.WOOD); }
  // central platform under a big canopy (the objective)
  one.box(36, 3, 54, 75, G, 57, B.TILE);
  for (const x of [38, 47, 56, 64, 73]) for (const z of [54, 57]) one.box(x, G + 1, z, x, G + 7, z, B.STEEL);
  one.box(34, G + 8, 51, 77, G + 8, 60, B.ROOF); one.box(34, G + 9, 55, 77, G + 9, 56, B.ROOF);
  for (const x of [46, 62]) { one.box(x, G + 1, 55, x + 3, G + 3, 56, B.WHITE); one.box(x + 1, G + 1, 55, x + 2, G + 2, 56, B.GLASS); }   // two kiosks, the middle stays open
  for (const x of [42, 69]) one.box(x, G + 1, 55, x + 1, G + 1, 56, B.WOOD);                       // benches
  // trains: a passenger train on one side, a freight train on the other (mirror keeps it fair)
  const wagon = (b, x, z, len, col, win) => {
    b.box(x, G, z - 1, x + len - 1, G + 3, z + 1, col);
    b.box(x + 1, G, z - 1, x + len - 2, G, z + 1, B.DARK);
    if (win) for (let k = x + 2; k < x + len - 2; k += 3) for (const zz of [z - 1, z + 1]) b.box(k, G + 2, zz, k + 1, G + 2, zz, B.GLASS);
    for (const zz of [z - 1, z + 1]) b.box(x + (len >> 1) - 1, G, zz, x + (len >> 1), G + 2, zz, B.AIR);   // doors through
  };
  for (const m of [false, true]) {
    const b = new Build(w, m);
    wagon(b, 6, 52, 14, B.WHITE, true); wagon(b, 22, 52, 14, B.WHITE, true); wagon(b, 38, 52, 12, B.TEAL, true);
    b.box(4, G, 51, 5, G + 4, 53, B.DARK);
    wagon(b, 80, 47, 10, B.RUST, false); wagon(b, 92, 47, 10, B.OLIVE, false);
    b.container(81, G + 4, 46, 8, true, B.TEAL);
    // spawn yard
    b.box(40, 3, 1, 71, 3, 12, B.CONC2); b.walls(40, G, 1, 71, G + 1, 12, B.CONC); b.box(50, G, 12, 61, G + 1, 12, B.AIR);
    b.beacon(42, 3); b.beacon(69, 3);
    // station building with a clock tower
    b.building(30, 22, 18, 12, 2, B.BRICK, { floor: B.TILE });
    b.box(37, G + 9, 26, 40, G + 16, 29, B.BRICK); b.box(38, G + 13, 26, 39, G + 14, 26, B.WHITE); b.box(37, G + 17, 26, 40, G + 17, 29, B.ROOF);
    // goods shed and a water tower
    b.walls(70, G, 22, 92, G + 6, 34, B.WOOD); b.box(70, G + 7, 22, 92, G + 7, 34, B.ROOF); b.box(78, G, 34, 84, G + 4, 34, B.AIR); b.box(78, G, 22, 84, G + 3, 22, B.AIR);
    for (const [x, z] of [[74, 26], [87, 30], [80, 28]]) b.box(x, G, z, x + 1, G + 1, z + 1, B.CRATE);
    for (const [x, z] of [[14, 30], [18, 30], [14, 34], [18, 34]]) b.box(x, G, z, x, G + 9, z, B.STEEL);
    b.cyl(16, 32, 3, G + 10, G + 14, B.RUST); b.box(16, G + 15, 32, 16, G + 15, 32, B.DARK);
    // signal posts, footbridge stairs, platform edge fence
    for (const x of [10, 100]) { b.box(x, G, 44, x, G + 5, 44, B.DARK); b.setRaw(x, G + 6, 44, B.YELLOW); }
    b.sandbags(46, 40, 5, true); b.sandbags(61, 40, 5, true); b.sandbags(54, 30, 4, true, 1);
    for (let x = 2; x < 110; x += 3) if (x < 46 || x > 66) b.setRaw(x, G, 44, B.STEEL);
    b.car(56, 18, false, B.WHITE);
    for (const [x, z] of [[4, 8], [8, 26], [100, 14], [104, 36]]) b.tree(x, z, 5);
  }
  return { w, name: 'المحطة', id: 'station', sky: 'day', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 9: The Farm (barn in the middle, silos and fields)
function farm() {
  const w = new VoxelWorld(112, 44, 112);
  ground(w, B.GRASS);
  const one = new Build(w);
  one.box(0, 3, 53, 111, 3, 58, B.DIRT);                     // dirt track across
  // the big barn (the objective) with a stepped roof and a hay loft
  one.walls(45, G, 48, 66, G + 6, 63, B.BRICK);
  for (let k = 0; k < 6; k++) one.box(45, G + 7 + k, 48 + k, 66, G + 7 + k, 63 - k, k === 5 ? B.ROOF : B.BRICK);
  for (let k = 0; k < 6; k++) one.box(46, G + 7 + k, 49 + k, 65, G + 7 + k, 62 - k, B.AIR);
  for (let k = 0; k < 5; k++) one.box(45, G + 7 + k, 48 + k, 45, G + 7 + k, 63 - k, B.WHITE), one.box(66, G + 7 + k, 48 + k, 66, G + 7 + k, 63 - k, B.WHITE);
  for (const x of [45, 66]) one.box(x, G, 52, x, G + 5, 59, B.AIR);            // big doors on both ends
  for (const z of [48, 63]) one.box(54, G, z, 57, G + 3, z, B.AIR);
  one.box(46, G + 6, 49, 52, G + 6, 62, B.WOOD); one.box(59, G + 6, 49, 65, G + 6, 62, B.WOOD);   // lofts
  for (let s = 0; s < 6; s++) { one.box(53 + s, G + s, 49, 53 + s, G + s, 50, B.WOOD); one.box(58 - s, G + s, 61, 58 - s, G + s, 62, B.WOOD); }
  for (const [x, z, h] of [[48, 51, 2], [49, 58, 1], [62, 52, 1], [61, 59, 2], [55, 55, 1]]) one.box(x, G, z, x + 1, G + h - 1, z + 1, B.YELLOW);
  for (const m of [false, true]) {
    const b = new Build(w, m);
    b.box(40, 3, 1, 71, 3, 12, B.DIRT); b.beacon(42, 3); b.beacon(69, 3);
    // wooden fences around the spawn paddock with gaps
    for (let x = 40; x <= 71; x++) if (x < 52 || x > 59) b.setRaw(x, G, 13, B.WOOD);
    for (let z = 1; z <= 13; z++) { b.setRaw(39, G, z, B.WOOD); b.setRaw(72, G, z, B.WOOD); }
    // farmhouse
    b.building(12, 18, 14, 10, 2, B.WHITE, { roof: B.ROOF, floor: B.WOOD, stair: B.WOOD });
    // silos
    for (const [x, z, h] of [[84, 22, 16], [92, 22, 12], [88, 30, 14]]) { b.cyl(x, z, 3, G, G + h, B.STEEL, true); b.cyl(x, z, 2, G + h + 1, G + h + 1, B.STEEL); b.box(x - 3, G, z, x - 3, G + 2, z, B.AIR); }
    for (let s = 0; s < 16; s++) b.setRaw(81, G + s, 25, B.DARK);
    // wheat fields (low cover) and hay bales
    for (let x = 24; x <= 40; x++) for (let z = 34; z <= 44; z++) if ((x + z) % 7) b.setRaw(x, G, z, B.YELLOW);
    for (let x = 72; x <= 92; x++) for (let z = 38; z <= 46; z++) if ((x * 3 + z) % 8) b.setRaw(x, G, z, B.YELLOW);
    for (const [x, z] of [[46, 30], [62, 34], [56, 42], [30, 50], [80, 50]]) b.box(x, G, z, x + 1, G + 1, z + 1, B.YELLOW);
    // tractor and a shed
    b.box(60, G, 22, 64, G, 24, B.DARK); b.box(60, G + 1, 22, 62, G + 2, 24, B.OLIVE); b.box(63, G + 1, 22, 64, G + 3, 24, B.GLASS); b.box(63, G + 4, 22, 64, G + 4, 24, B.OLIVE);
    b.walls(96, G, 2, 108, G + 4, 12, B.WOOD); b.box(96, G + 5, 2, 108, G + 5, 12, B.ROOF); b.box(100, G, 12, 104, G + 3, 12, B.AIR);
    b.sandbags(46, 18, 4, true); b.sandbags(62, 18, 4, true);
    for (const [x, z] of [[4, 30], [6, 40], [30, 6], [10, 50], [104, 44], [70, 48]]) b.tree(x, z, 5 + (x & 1));
  }
  return { w, name: 'المزرعة', id: 'farm', sky: 'morning', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 10: Building Site (a half-built tower in the middle)
function site() {
  const w = new VoxelWorld(112, 48, 112);
  ground(w, B.DIRT);
  const one = new Build(w);
  // the skeleton tower (the objective): slabs on columns, no walls, a stair core
  one.box(44, 3, 44, 67, 3, 67, B.CONC2);
  for (let f = 0; f < 5; f++) {
    const y = G + f * 4;
    for (const x of [46, 52, 59, 65]) for (const z of [46, 52, 59, 65]) one.box(x, y, z, x, y + 3, z, B.CONC);
    if (f) one.box(46, y, 46, 65, y, 65, B.CONC2);
    if (f) one.box(54, y, 46, 57, y, 51, B.AIR);
    for (let s = 0; s < 4; s++) one.box(54 + (f & 1 ? 3 - s : s), y + s, 47, 54 + (f & 1 ? 3 - s : s), y + s, 50, B.STEEL);
    if (f > 2) for (let x = 46; x <= 65; x++) if (x % 3 === 0) one.setRaw(x, y + 1, 65, B.STEEL);
  }
  one.box(46, G + 20, 46, 65, G + 20, 65, B.CONC2); one.box(54, G + 20, 46, 57, G + 20, 51, B.AIR);
  // the tower crane
  one.box(68, G, 68, 69, G + 30, 69, B.YELLOW); one.box(40, G + 31, 68, 90, G + 31, 69, B.YELLOW); one.box(68, G + 32, 68, 69, G + 34, 69, B.YELLOW);
  one.box(86, G + 26, 68, 89, G + 30, 69, B.CONC); one.box(52, G + 24, 68, 52, G + 30, 68, B.DARK); one.box(51, G + 22, 67, 53, G + 23, 69, B.CRATE);
  for (const m of [false, true]) {
    const b = new Build(w, m);
    b.box(40, 3, 1, 71, 3, 12, B.CONC2); b.walls(40, G, 1, 71, G + 1, 12, B.CONC); b.box(50, G, 12, 61, G + 1, 12, B.AIR);
    b.beacon(42, 3); b.beacon(69, 3);
    // site fence with gaps
    for (let x = 4; x < 108; x++) if ((x < 24 || x > 32) && (x < 80 || x > 88) && (x < 40 || x > 71)) b.box(x, G, 16, x, G + 2, 16, x % 4 < 2 ? B.WHITE : B.CONC);
    // scaffolding against a half-built block of flats
    b.building(8, 24, 16, 10, 3, B.BRICK, { glass: false });
    b.box(9, G + 9, 25, 22, G + 12, 32, B.AIR); b.box(8, G + 12, 24, 23, G + 13, 33, B.AIR);
    for (let x = 8; x <= 24; x += 4) for (let y = 0; y < 12; y++) b.setRaw(x, G + y, 22, B.STEEL);
    for (let y = 3; y < 12; y += 4) b.box(8, G + y, 21, 24, G + y, 22, B.WOOD);
    // pipe stacks, sand piles, cement bags, a site office
    for (let i = 0; i < 4; i++) b.box(70, G + i, 26 + i, 84, G + i, 27 + i, B.STEEL);
    for (const [x, z, r] of [[34, 34, 3], [90, 40, 4]]) for (let k = 0; k <= r; k++) b.cyl(x, z, r - k, G + k, G + k, B.SAND);
    for (const [x, z] of [[48, 26], [60, 30], [40, 42], [72, 40]]) b.sandbags(x, z, 3, true);
    b.container(92, G, 20, 8, false, B.TEAL); b.container(92, G + 3, 21, 6, false, B.RUST); b.container(98, G, 22, 7, false, B.OLIVE);
    b.walls(26, G, 4, 34, G + 3, 10, B.WHITE); b.box(26, G + 4, 4, 34, G + 4, 10, B.DARK); b.box(29, G, 10, 30, G + 2, 10, B.AIR); b.box(31, G + 1, 4, 33, G + 2, 4, B.GLASS);
    // half-built brick walls in the middle field
    for (const [x, z, len, along] of [[30, 48, 8, true], [80, 46, 6, false], [44, 38, 4, true]]) for (let i = 0; i < len; i++) for (let y = 0; y < 2 + (i % 3); y++) b.setRaw(along ? x + i : x, G + y, along ? z : z + i, B.BRICK);
    for (const [x, z] of [[6, 6], [106, 40]]) b.lamp(x, z);
  }
  return { w, name: 'ورشة البناء', id: 'site', sky: 'dusk', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 11: The Quarry (a rock bowl with terraces around a crusher)
function quarry() {
  const w = new VoxelWorld(112, 44, 112), R = rng(31);
  ground(w, B.DIRT);
  const one = new Build(w);
  // terraced rock ring around the middle, with four flat cuts leading in
  for (let z = 0; z < 112; z++) for (let x = 0; x < 112; x++) {
    const d = Math.hypot(x - 55.5, z - 55.5);
    if (d < 15 || d > 40) continue;
    if (Math.abs(x - 55.5) < 3.6 || Math.abs(z - 55.5) < 3.6) continue;            // the cuts
    const h = Math.max(0, Math.min(Math.floor((d - 15) / 2.6) + 1, 7, Math.floor((40 - d) / 1.6)));
    for (let y = 0; y < h; y++) w.data[w.idx(x, G + y, z)] = y === h - 1 ? B.CONC : B.CONC2;
  }
  // the crusher in the bowl (the objective): a steel hopper on legs with a belt going up the terraces
  one.box(44, 3, 44, 67, 3, 67, B.CONC);
  for (const [x, z] of [[51, 51], [60, 51], [51, 60], [60, 60]]) one.box(x, G, z, x, G + 5, z, B.STEEL);
  one.walls(51, G + 6, 51, 60, G + 8, 60, B.YELLOW); one.box(52, G + 6, 52, 59, G + 6, 59, B.STEEL);
  one.box(54, G, 54, 57, G + 1, 57, B.DARK);
  for (const [x, z, h] of [[47, 48, 2], [64, 63, 2], [47, 63, 1], [64, 48, 1]]) one.box(x, G, z, x + 1, G + h - 1, z + 1, B.CONC2);
  for (const m of [false, true]) {
    const b = new Build(w, m);
    b.box(40, 3, 1, 71, 3, 12, B.CONC2); b.walls(40, G, 1, 71, G + 1, 12, B.CONC); b.box(50, G, 12, 61, G + 1, 12, B.AIR);
    b.beacon(42, 3); b.beacon(69, 3);
    // conveyor belt from the crusher up and out over the rim
    for (let i = 0; i < 26; i++) { const z = 50 - i, y = G + 6 + Math.floor(i / 3); b.box(55, y, z, 56, y, z, B.DARK); if (i % 5 === 0) b.box(55, G, z, 55, y - 1, z, B.STEEL); }
    // dump trucks and an excavator on the terraces
    for (const [x, z] of [[16, 18], [86, 14]]) { b.box(x, G, z, x + 6, G + 1, z + 3, B.YELLOW); b.box(x, G + 2, z, x + 4, G + 3, z + 3, B.YELLOW); b.box(x + 5, G + 2, z, x + 6, G + 3, z + 3, B.GLASS); for (const dx of [1, 5]) for (const dz of [-1, 4]) b.box(x + dx, G, z + dz, x + dx, G + 1, z + dz, B.DARK); }
    b.box(20, G + 2, 44, 23, G + 4, 47, B.YELLOW); b.box(21, G + 5, 45, 22, G + 5, 46, B.GLASS); for (let k = 0; k < 6; k++) b.setRaw(24 + k, G + 5 - (k >> 1), 45, B.YELLOW);
    // site cabins and rock piles outside the rim
    b.walls(8, G, 8, 18, G + 3, 14, B.WHITE); b.box(8, G + 4, 8, 18, G + 4, 14, B.DARK); b.box(12, G, 14, 13, G + 2, 14, B.AIR); b.box(9, G + 1, 8, 11, G + 2, 8, B.GLASS);
    b.walls(92, G, 6, 102, G + 3, 12, B.TEAL); b.box(92, G + 4, 6, 102, G + 4, 12, B.DARK); b.box(96, G, 12, 97, G + 2, 12, B.AIR);
    for (let i = 0; i < 6; i++) { const x = 6 + Math.floor(R() * 100), z = 14 + Math.floor(R() * 10), r = 1 + Math.floor(R() * 2); for (let k = 0; k <= r; k++) b.cyl(x, z, r - k, G + k, G + k, B.CONC2); }
    b.sandbags(46, 18, 5, true); b.sandbags(61, 18, 5, true);
    for (const [x, z] of [[4, 30], [106, 40], [30, 4]]) b.lamp(x, z);
  }
  return { w, name: 'المقلع', id: 'quarry', sky: 'morning', spawns: spawns(w, [[46, 4], [50, 7], [55, 4], [60, 7], [65, 4], [48, 10], [63, 10]]) };
}

// ------------------------------------------------------------------ map 12: The Stadium (a pitch in the middle, stands all round)
function stadium() {
  const w = new VoxelWorld(112, 44, 112);
  ground(w, B.CONC2);
  const one = new Build(w);
  // the pitch (the objective is the centre circle), with white lines
  one.box(30, 3, 36, 81, 3, 75, B.GRASS);
  one.box(30, 3, 36, 81, 3, 36, B.LINE); one.box(30, 3, 75, 81, 3, 75, B.LINE); one.box(30, 3, 36, 30, 3, 75, B.LINE); one.box(81, 3, 36, 81, 3, 75, B.LINE);
  one.box(55, 3, 36, 56, 3, 75, B.LINE);
  for (let a = 0; a < 64; a++) { const x = Math.round(55.5 + Math.cos(a / 64 * 6.283) * 7), z = Math.round(55.5 + Math.sin(a / 64 * 6.283) * 7); one.setRaw(x, 3, z, B.LINE); }
  // stands: stepped seating on all four sides, with tunnels through them
  // each row is two blocks deep and one block higher than the row in front of it
  const stand = (x0, z0, x1, z1, dx, dz) => {
    for (let k = 0; k < 7; k++) {
      const ax = x0 + dx * k * 2, bx = x1 + dx * k * 2 + dx, az = z0 + dz * k * 2, bz = z1 + dz * k * 2 + dz;
      one.box(Math.min(ax, bx), G, Math.min(az, bz), Math.max(ax, bx), G + k, Math.max(az, bz), k % 2 ? B.TEAL : B.CONC);
    }
  };
  stand(26, 32, 85, 33, 0, -1); stand(26, 78, 85, 79, 0, 1);
  stand(26, 34, 27, 77, -1, 0); stand(84, 34, 85, 77, 1, 0);
  one.walls(10, G, 16, 101, G + 9, 95, B.CONC); one.box(11, G + 9, 17, 100, G + 9, 94, B.AIR);
  for (const [x0, z0, x1, z1] of [[50, 10, 61, 33], [50, 78, 61, 101], [6, 52, 27, 59], [84, 52, 105, 59]]) one.box(x0, G, z0, x1, G + 3, z1, B.AIR);   // tunnels
  for (const [x0, z0, x1, z1] of [[50, 16, 61, 33], [50, 78, 61, 95], [10, 52, 27, 59], [84, 52, 101, 59]]) { one.box(x0, G + 4, z0, x1, G + 4, z1, B.CONC2); }
  // floodlight towers in the corners
  for (const [x, z] of [[12, 18], [99, 18], [12, 93], [99, 93]]) { one.box(x, G, z, x, G + 16, z, B.STEEL); one.box(x - 2, G + 17, z, x + 2, G + 18, z, B.YELLOW); }
  // goals at both ends and benches on the touchline (cover on the pitch)
  for (const x of [30, 80]) { one.box(x, G, 52, x + 1, G, 59, B.WHITE); one.box(x, G + 1, 52, x + 1, G + 2, 52, B.WHITE); one.box(x, G + 1, 59, x + 1, G + 2, 59, B.WHITE); one.box(x, G + 3, 52, x + 1, G + 3, 59, B.WHITE); }
  for (const [x, z] of [[40, 40], [68, 70], [44, 66], [64, 44]]) one.box(x, G, z, x + 2, G + 1, z + 1, B.CRATE);
  for (const m of [false, true]) {
    const b = new Build(w, m);
    b.box(40, 3, 1, 71, 3, 9, B.TILE); b.beacon(42, 3); b.beacon(69, 3);
    b.box(36, G, 0, 38, G + 2, 9, B.CONC); b.box(73, G, 0, 75, G + 2, 9, B.CONC);
    // ticket booths and a bus outside the stadium wall
    for (const x of [22, 30, 80, 88]) { b.walls(x, G, 11, x + 3, G + 3, 13, B.WHITE); b.box(x, G + 4, 11, x + 3, G + 4, 13, B.TEAL); b.box(x + 1, G + 1, 13, x + 2, G + 2, 13, B.GLASS); }
    b.box(2, G, 20, 4, G + 3, 34, B.WHITE); for (let z = 21; z < 34; z += 3) b.box(2, G + 2, z, 4, G + 2, z + 1, B.GLASS);
    b.sandbags(44, 14, 4, true); b.sandbags(64, 14, 4, true);
    for (const [x, z] of [[4, 4], [106, 6], [18, 4], [94, 4]]) b.tree(x, z, 5);
  }
  return { w, name: 'الملعب', id: 'stadium', sky: 'dusk', spawns: spawns(w, [[46, 3], [50, 6], [55, 3], [60, 6], [65, 3], [48, 8], [63, 8]]) };
}

export const MAPS = { dock, towers, valley, resort, refinery, airfield, souk, station, farm, site, quarry, stadium };

// ------------------------------------------------------------------ generated maps: many more battlefields from one recipe
// Every number gives a different (but always fair, mirrored) map in one of four themes.
const THEMES = [
  { id: 'city', name: 'حي', ground: B.CONC2, road: B.ASPHALT, walls: [B.CONC, B.BRICK, B.TEAL, B.WHITE, B.CONC2], sky: 'day', trees: 'round' },
  { id: 'industry', name: 'مصانع', ground: B.CONC2, road: B.ASPHALT, walls: [B.RUST, B.STEEL, B.OLIVE, B.TEAL], sky: 'dusk', trees: 'none' },
  { id: 'desert', name: 'واحة', ground: B.SAND, road: B.DIRT, walls: [B.SAND, B.WOOD, B.WHITE, B.CRATE], sky: 'morning', trees: 'palm' },
  { id: 'winter', name: 'معسكر', ground: B.WHITE, road: B.CONC2, walls: [B.CONC, B.STEEL, B.WOOD, B.DARK], sky: 'morning', trees: 'pine' },
  { id: 'forest', name: 'غابة', ground: B.GRASS, road: B.DIRT, walls: [B.WOOD, B.BRICK, B.WHITE], sky: 'day', trees: 'round' },
  { id: 'ruins', name: 'أطلال', ground: B.DIRT, road: B.CONC2, walls: [B.CONC, B.BRICK, B.SAND, B.CONC2], sky: 'dusk', trees: 'none' },
  { id: 'beach', name: 'شاطئ', ground: B.SAND, road: B.TILE, walls: [B.WHITE, B.TEAL, B.WOOD, B.SAND], sky: 'day', trees: 'palm' },
  { id: 'mountain', name: 'جبال', ground: B.GRASS, road: B.DIRT, walls: [B.WOOD, B.CONC2, B.BRICK], sky: 'morning', trees: 'pine' },
];
// maps 0..99 keep the first six themes (so their ids never change); from 100 on all eight take turns
const OLD = 6, NEW_FROM = 100;
const themeOf = n => n < NEW_FROM ? THEMES[n % OLD] : n < MORE_FROM ? THEMES[(n - NEW_FROM) % THEMES.length] : THEMES[(n - MORE_FROM + Math.floor((n - MORE_FROM) / 32)) % THEMES.length];
// maps 200 and up also change the layout: rivers with bridges, a walled town, or watch towers
const MORE_FROM = 200, LAYOUTS = ['', 'river', 'fort', 'towers'];
const layoutOf = n => n < MORE_FROM ? '' : LAYOUTS[Math.floor((n - MORE_FROM) / 8) % 4];
const PLACES2 = ['العنبر', 'الليمون', 'الرمّان', 'الكرز', 'اللوز', 'التين', 'الأرز', 'البلّوط', 'الفيروز', 'المرجان', 'اللؤلؤ', 'الصدى', 'النسيم'];
const LAYDESC = { '': '', river: ' · نهر وجسور', fort: ' · سور وبوابات', towers: ' · أبراج مراقبة' };
const PLACES = ['الياسمين', 'الزيتون', 'النخيل', 'السنديان', 'الصنوبر', 'الصخر', 'الريح', 'الشمس', 'القمر', 'المنارة', 'الجسر', 'القلعة', 'الوادي', 'التلّة', 'النهر', 'البحيرة', 'الحصن', 'السهل', 'الغيم', 'الفجر'];
const DESC = { beach: 'بحر · نخل · مراكب', mountain: 'تلال · صخر · صنوبر', city: 'شوارع · بنايات · ساحة', industry: 'مخازن · رافعات · حديد', desert: 'رمل · نخل · بيوت طين', winter: 'تلج · صنوبر · ثكنات', forest: 'شجر · كبائن · بحيرة', ruins: 'ركام · بنايات مهدّمة' };
const SIZES = [144, 160, 176];
export function genInfo(n) {
  if (n >= MORE_FROM) {
    const t = themeOf(n), k = Math.floor((n - MORE_FROM) / 8), S = SIZES[(n + k) % SIZES.length], L = layoutOf(n);
    return { id: 'g' + n, name: `${t.name} ${PLACES2[k % PLACES2.length]}`, desc: DESC[t.id] + LAYDESC[L] + (S >= 176 ? ' · كبيرة جداً' : ' · كبيرة'), theme: t.id, size: S, layout: L };
  }
  const t = themeOf(n), k = n < NEW_FROM ? Math.floor(n / OLD) : 17 + Math.floor((n - NEW_FROM) / THEMES.length), S = SIZES[k % SIZES.length];
  return { id: 'g' + n, name: `${t.name} ${PLACES[k % PLACES.length]}${k >= PLACES.length ? ' ' + (Math.floor(k / PLACES.length) + 1) : ''}`, desc: DESC[t.id] + (S >= 176 ? ' · كبيرة جداً' : ' · كبيرة'), theme: t.id, size: S };
}
function generated(n) {
  const t = themeOf(n), R = rng(1000 + n * 7919), info = genInfo(n), S = info.size, C = S / 2, E = S - 1;
  const w = new VoxelWorld(S, 48, S);
  ground(w, t.ground);
  const one = new Build(w);
  // roads: a cross through the middle plus a ring
  one.box(C - 3, 3, 0, C + 2, 3, E, t.road); one.box(0, 3, C - 3, E, 3, C + 2, t.road);
  const ring = Math.round(S * 0.2) + Math.floor(R() * 8);
  one.walls(ring, 3, ring, E - ring, 3, E - ring, t.road); one.walls(ring + 1, 3, ring + 1, E - 1 - ring, 3, E - 1 - ring, t.road);
  // centre objective: a monument plaza (fountain / statue / clock tower)
  one.box(C - 12, 3, C - 12, C + 11, 3, C + 11, t.id === 'winter' ? B.CONC : t.id === 'forest' ? B.DIRT : B.TILE);
  const mon = Math.floor(R() * 3);
  if (mon === 0) { one.walls(C - 5, G, C - 5, C + 4, G, C + 4, B.CONC); one.box(C - 4, 3, C - 4, C + 3, 3, C + 3, B.WATER); one.box(C - 1, G, C - 1, C, G + 4, C, B.WHITE); }
  else if (mon === 1) { one.box(C - 3, G, C - 3, C + 2, G + 1, C + 2, B.CONC); one.box(C - 1, G + 2, C - 1, C, G + 7, C, B.STEEL); one.box(C - 2, G + 8, C - 2, C + 1, G + 9, C + 1, B.YELLOW); }
  else {
    const a = C - 3, z = C + 2;
    one.walls(a, G, a, z, G + 16, z, t.walls[0]); one.box(a, G + 17, a, z, G + 17, z, B.ROOF);
    for (const [x, zz] of [[C - 1, a], [C, z], [a, C - 1], [z, C]]) one.box(x, G, zz, x, G + 2, zz, B.AIR);
    for (let s = 0; s < 16; s++) one.setRaw(a + 1 + (s % 4 < 2 ? s % 2 : 3), G + s, a + 1 + (s % 4 >= 2 ? 3 : 0), B.WOOD);
    one.box(a + 1, G + 13, a - 1, a + 4, G + 15, a - 1, B.WHITE);
  }
  for (const [x, z] of [[C - 10, C - 10], [C + 8, C - 10], [C - 10, C + 8], [C + 8, C + 8]]) one.box(x, G, z, x + 1, G + 1, z + 1, B.SANDBAG);
  const half = C - 6;                                                   // each team builds on z < half
  for (const m of [false, true]) {
    const b = new Build(w, m);
    b.box(C - 16, 3, 1, C + 15, 3, 12, B.CONC2); b.walls(C - 16, G, 1, C + 15, G + 1, 12, B.CONC); b.box(C - 6, G, 12, C + 5, G + 1, 12, B.AIR);
    b.beacon(C - 14, 3); b.beacon(C + 13, 3);
    const clear = (x0, z0, x1, z1) => {                                 // nothing on the roads or the base
      if (x1 > C - 5 && x0 < C + 4) return false;
      if (z0 < 14 && x1 > C - 18 && x0 < C + 18) return false;
      for (const r of [ring, ring + 1]) if ((z0 <= r && z1 >= r) || (x0 <= r && x1 >= r) || (x0 <= E - r && x1 >= E - r)) return false;
      return z1 < half;
    };
    // buildings on a loose grid
    for (let lz = 14; lz < half - 6; lz += 13) for (let lx = 4; lx < S - 12; lx += 18) {
      if (R() < 0.18) continue;
      const wdt = 8 + Math.floor(R() * 9), dep = 7 + Math.floor(R() * 4), x0 = lx + Math.floor(R() * 4), z0 = lz;
      if (!clear(x0 - 1, z0 - 1, x0 + wdt + 1, z0 + dep + 1)) continue;
      const wall = t.walls[Math.floor(R() * t.walls.length)], tall = t.id === 'city' ? 1 + Math.floor(R() * 5) : 1 + Math.floor(R() * 2);
      if (t.id === 'industry' && R() < 0.5) {
        b.walls(x0, G, z0, x0 + wdt, G + 6, z0 + dep, wall); b.box(x0, G + 7, z0, x0 + wdt, G + 7, z0 + dep, B.ROOF);
        b.box(x0 + 2, G, z0 + dep, x0 + wdt - 2, G + 4, z0 + dep, B.AIR); b.box(x0 + 2, G, z0, x0 + 4, G + 2, z0, B.AIR);
        if (R() < 0.5) b.cyl(x0 + wdt + 4, z0 + 4, 3, G, G + 8 + Math.floor(R() * 6), B.STEEL, true);
      } else if (t.id === 'forest') {
        b.walls(x0, G, z0, x0 + 7, G + 3, z0 + 6, B.WOOD); for (let k = 0; k < 4; k++) b.box(x0, G + 4 + k, z0 + k, x0 + 7, G + 4 + k, z0 + 6 - k, k === 3 ? B.ROOF : B.WOOD);
        b.box(x0 + 3, G, z0 + 6, x0 + 4, G + 2, z0 + 6, B.AIR); b.box(x0 + 1, G + 1, z0, x0 + 2, G + 2, z0, B.GLASS); b.box(x0 + 5, G + 1, z0, x0 + 6, G + 2, z0, B.GLASS);
      } else b.building(x0, z0, wdt, dep, tall, wall, { roof: t.id === 'desert' ? B.WOOD : B.ROOF, glass: t.id !== 'desert' && t.id !== 'ruins' });
      if (t.id === 'ruins') {                                            // knock holes in it and leave rubble about
        for (let k = 0; k < 3; k++) { const hx = x0 + Math.floor(R() * wdt), hz = z0 + Math.floor(R() * dep), hy = G + 2 + Math.floor(R() * tall * 4), r = 2 + Math.floor(R() * 2);
          for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) for (let x = -r; x <= r; x++) if (x * x + y * y + z * z <= r * r && hy + y > 3) b.setRaw(hx + x, hy + y, hz + z, B.AIR); }
        for (let k = 0; k < 6; k++) { const rx = x0 - 2 + Math.floor(R() * (wdt + 4)), rz = z0 - 2 + Math.floor(R() * (dep + 4)); if (b.get(rx, G, rz) === B.AIR) b.setRaw(rx, G, rz, wall); }
      }
    }
    // a pond in the forest
    if (t.id === 'forest') { const px = 10 + Math.floor(R() * (C - 30)), pz = 16 + Math.floor(R() * (half - 30)); if (clear(px - 7, pz - 7, px + 7, pz + 7)) for (let z = -6; z <= 6; z++) for (let x = -7; x <= 7; x++) if (x * x / 49 + z * z / 36 <= 1) b.setRaw(px + x, 3, pz + z, B.WATER); }
    // beach: sea along both sides with a sand strip, jetties and boats
    if (t.id === 'beach') {
      const sea = 9;
      b.box(0, 1, 13, sea - 1, 3, half - 1, B.AIR); b.box(0, 1, 13, sea - 1, 2, half - 1, B.WATER);
      for (let jz = 20; jz < half - 8; jz += 18) { b.box(1, 3, jz, sea + 1, 3, jz + 1, B.WOOD); if (R() < 0.6) { b.box(2, 3, jz + 3, 5, 3, jz + 6, B.WHITE); b.box(3, G, jz + 4, 4, G, jz + 5, B.TEAL); } }
      for (let i = 0; i < Math.round(S / 20); i++) { const x = sea + 2 + Math.floor(R() * 6), z = 16 + Math.floor(R() * (half - 22)); if (b.get(x, G, z) === B.AIR && clear(x, z, x + 1, z + 1)) b.palm(x, z, 6 + Math.floor(R() * 3)); }
      for (let i = 0; i < 4; i++) { const x = sea + 4 + Math.floor(R() * 8), z = 18 + Math.floor(R() * (half - 26)); if (clear(x - 1, z - 1, x + 3, z + 3) && b.get(x, G, z) === B.AIR) { b.box(x, G, z, x, G + 2, z, B.WOOD); b.box(x - 1, G + 3, z - 1, x + 1, G + 3, z + 1, [B.ORANGE, B.WHITE, B.TEAL][i % 3]); } }   // sunshades
    }
    // mountain: grassy hills with stone tops, each with steps up one side
    if (t.id === 'mountain') {
      for (let i = 0; i < Math.round(S / 26); i++) {
        const w0 = 7 + Math.floor(R() * 6), d0 = 6 + Math.floor(R() * 5), x0 = 4 + Math.floor(R() * (S - w0 - 8)), z0 = 16 + Math.floor(R() * (half - d0 - 20)), h = 3 + Math.floor(R() * 4);
        if (!clear(x0 - 3, z0 - 3, x0 + w0 + 3, z0 + d0 + 3) || b.get(x0, G, z0) !== B.AIR) continue;
        for (let y = 0; y < h; y++) { const shrink = Math.floor(y / 2); b.box(x0 + shrink, G + y, z0 + shrink, x0 + w0 - shrink, G + y, z0 + d0 - shrink, y === h - 1 ? B.GRASS : y > h - 3 ? B.CONC2 : B.DIRT); }
        for (let y = 0; y < h; y++) b.box(x0 + 2, G + y, z0 - 1 - (h - 1 - y), x0 + 3, G + y, z0 - 1 - (h - 1 - y), B.CONC2);   // steps
      }
    }
    // dunes in the desert, snow banks in winter
    if (t.id === 'desert' || t.id === 'winter') for (let i = 0; i < Math.round(S / 30); i++) { const dx = 6 + Math.floor(R() * (S - 12)), dz = 16 + Math.floor(R() * (half - 22)), r = 3 + Math.floor(R() * 3); if (!clear(dx - r, dz - r, dx + r, dz + r)) continue; for (let k = 0; k <= r >> 1; k++) b.cyl(dx, dz, r - k * 2, G + k, G + k, t.ground); }
    // props
    const nProps = Math.round(10 * (S / 112) ** 2);
    for (let i = 0; i < nProps; i++) {
      const x = 4 + Math.floor(R() * (S - 12)), z = 14 + Math.floor(R() * (half - 16)), kind = Math.floor(R() * 5);
      if (!clear(x, z, x + 6, z + 6) || b.get(x, G, z) !== B.AIR || b.get(x + 4, G, z + 4) !== B.AIR) continue;
      if (kind === 0) b.container(x, G, z, 6, R() < 0.5, [B.RUST, B.TEAL, B.OLIVE][i % 3]);
      else if (kind === 1 && t.id !== 'desert' && t.id !== 'forest') b.car(x, z, R() < 0.5, [B.WHITE, B.BLUE, B.ORANGE, B.DARK][i % 4]);
      else if (kind === 2) b.sandbags(x, z, 4 + Math.floor(R() * 3), R() < 0.5);
      else b.box(x, G, z, x + 1, G + Math.floor(R() * 2), z + 1, B.CRATE);
    }
    const nTrees = Math.round((t.id === 'forest' ? 60 : 12) * (S / 112) ** 2);
    for (let i = 0; i < nTrees; i++) {
      const x = 2 + Math.floor(R() * (S - 6)), z = 2 + Math.floor(R() * (half - 2));
      if (b.get(x, G, z) !== B.AIR || b.get(x, 3, z) === t.road || b.get(x, 3, z) === B.WATER || (z < 14 && x > C - 20 && x < C + 20) || (x > C - 5 && x < C + 4)) continue;
      if (t.trees === 'palm') b.palm(x, z, 6); else if (t.trees === 'round') b.tree(x, z, 4 + Math.floor(R() * 3)); else if (t.trees === 'pine') b.tree(x, z, 5, true);
      else if (t.id === 'ruins') b.box(x, G, z, x + Math.floor(R() * 2), G + Math.floor(R() * 2), z + 1, B.CONC2);
      else { b.box(x, G, z, x, G + 4, z, B.DARK); b.setRaw(x, G + 5, z, B.YELLOW); }
    }
    b.sandbags(C - 10, 16, 6, true); b.sandbags(C + 4, 16, 6, true);
    for (let z = 18; z < half; z += 16) { b.lamp(C - 5, z); b.lamp(C + 4, z); }
    // layouts of the newer maps
    const L = info.layout;
    if (L === 'river') {                                                 // a river across each half, three bridges over it
      const z0 = half - 14, z1 = half - 10;
      b.box(0, G, z0 - 1, E, 47, z1 + 1, B.AIR); b.box(0, 1, z0, E, 3, z1, B.AIR); b.box(0, 1, z0, E, 2, z1, B.WATER);
      for (const bx of [C - 3, ring + 4, E - ring - 9]) { b.box(bx, 3, z0 - 1, bx + 5, 3, z1 + 1, B.WOOD); b.box(bx - 1, G, z0 - 1, bx - 1, G, z1 + 1, B.WOOD); b.box(bx + 6, G, z0 - 1, bx + 6, G, z1 + 1, B.WOOD); }
    } else if (L === 'fort') {                                           // a town wall with three gates and lookouts on top
      const zw = half - 12;
      b.box(0, G, zw - 2, E, 47, zw + 2, B.AIR); b.box(2, G, zw, E - 2, G + 4, zw + 1, t.walls[0]);
      for (let x = 2; x <= E - 2; x += 3) b.box(x, G + 5, zw, x, G + 5, zw + 1, t.walls[0]);
      for (const gx of [C - 4, ring + 2, E - ring - 8]) b.box(gx, G, zw, gx + 7, G + 3, zw + 1, B.AIR);
      for (const sx of [ring - 4, E - ring + 1]) if (sx > 3 && sx < E - 3) for (let k = 0; k < 5; k++) b.box(sx, G + k, zw - 2 - (4 - k), sx + 1, G + k, zw - 2 - (4 - k), B.CONC2);   // steps up to the wall
    } else if (L === 'towers') {                                         // watch towers with ladders, good for snipers
      for (const [tx, tz] of [[Math.round(S * 0.16), half - 16], [Math.round(S * 0.78), half - 22], [C - 14, half - 6]]) {
        b.box(tx - 3, G, tz - 3, tx + 3, 47, tz + 3, B.AIR);
        for (const [cx, cz] of [[tx - 2, tz - 2], [tx + 2, tz - 2], [tx - 2, tz + 2], [tx + 2, tz + 2]]) b.box(cx, G, cz, cx, G + 9, cz, B.WOOD);
        b.box(tx - 2, G + 10, tz - 2, tx + 2, G + 10, tz + 2, B.WOOD); b.walls(tx - 2, G + 11, tz - 2, tx + 2, G + 11, tz + 2, B.SANDBAG);
        b.box(tx - 1, G + 13, tz - 1, tx + 1, G + 13, tz + 1, B.ROOF); for (const [cx, cz] of [[tx - 2, tz - 2], [tx + 2, tz + 2]]) b.box(cx, G + 11, cz, cx, G + 12, cz, B.WOOD);
        for (let y = 0; y <= 10; y++) b.setRaw(tx, G + y, tz - 3, y % 2 ? B.WOOD : B.CRATE);   // a ladder of steps on the front
        b.box(tx, G + 10, tz - 2, tx, G + 12, tz - 2, B.AIR); b.box(tx, G + 11, tz - 2, tx, G + 12, tz - 2, B.AIR);
      }
    }
  }
  return { w, name: info.name, id: info.id, sky: t.sky, theme: t.id, spawns: spawns(w, [[C - 10, 4], [C - 6, 7], [C - 1, 4], [C + 4, 7], [C + 9, 4], [C - 8, 10], [C + 7, 10]]) };
}
export const GEN_COUNT = 300;
// worlds built by players: fetched from the server before the round, kept here by id ('u' + number)
export const userWorlds = new Map();
function userMap(id) {
  const rec = userWorlds.get(id), t = WTHEMES[rec.theme] || WTHEMES.city, w = new VoxelWorld(WSX, WSY, WSZ);
  w.data.set(rec.d);
  const A = SPAWN_A.map(([x, z]) => [x + 0.5, z + 0.5]), Bs = SPAWN_A.map(([x, z]) => [WSX - 1 - x + 0.5, WSZ - 1 - z + 0.5]);
  return { w, name: rec.name, id, sky: t.sky, theme: rec.theme, spawns: { A, B: Bs }, user: +id.slice(1) };
}
export function getMap(id) {
  if (MAPS[id]) return MAPS[id]();
  if (userWorlds.has(id)) return userMap(id);
  const n = /^g(\d{1,3})$/.exec(id); if (n && +n[1] < GEN_COUNT) return generated(+n[1]);
  return MAPS.dock();
}

export const MAP_LIST = [
  { id: 'dock', name: 'الرصيف 9', desc: 'ميناء · مستودع · كونتينرات' },
  { id: 'towers', name: 'مدينة الأبراج', desc: 'أبراج عالية · جسور' },
  { id: 'valley', name: 'وادي الحصن', desc: 'قلعتين · نهر · جسور' },
  { id: 'resort', name: 'منتجع اللؤلؤ', desc: 'فندق فخم · مسبح · فلل' },
  { id: 'refinery', name: 'المصفاة', desc: 'خزّانات · أنابيب · مدخنة' },
  { id: 'airfield', name: 'المطار', desc: 'مدرج · حظائر · برج مراقبة' },
  { id: 'souk', name: 'السوق القديم', desc: 'زواريب · بسطات · قاعة بقبّة' },
  { id: 'station', name: 'المحطة', desc: 'قطارات · رصيف · برج ساعة' },
  { id: 'farm', name: 'المزرعة', desc: 'حظيرة · صوامع · حقول قمح' },
  { id: 'site', name: 'ورشة البناء', desc: 'برج عالهيكل · رافعة · سقالات' },
  { id: 'quarry', name: 'المقلع', desc: 'حفرة صخر · مدرّجات · كسّارة' },
  { id: 'stadium', name: 'الملعب', desc: 'ملعب · مدرّجات · أنفاق' },
];
for (let i = 0; i < GEN_COUNT; i++) { const g = genInfo(i); MAP_LIST.push({ id: g.id, name: g.name, desc: g.desc, gen: true, theme: g.theme }); }
export { G };
