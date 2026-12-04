// The war maps. Every map is built from blocks so everything can be broken.
// Maps are point-symmetric (team A's half mirrored for team B) so both sides are fair.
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

export const MAPS = { dock, towers, valley };
export const MAP_LIST = [
  { id: 'dock', name: 'الرصيف 9', desc: 'ميناء · مستودع · كونتينرات' },
  { id: 'towers', name: 'مدينة الأبراج', desc: 'أبراج عالية · جسور' },
  { id: 'valley', name: 'وادي الحصن', desc: 'قلعتين · نهر · جسور' },
];
export { G };
