// Destructible block world: storage, chunk meshing with soft corner shadows (AO), ray casts,
// block damage, explosions and "nothing holds it up any more" collapse detection.
import * as THREE from '../../lib/three.module.min.js';

export const B = {
  AIR: 0, GRASS: 1, DIRT: 2, ASPHALT: 3, CONC: 4, CONC2: 5, BRICK: 6, RUST: 7, TEAL: 8, OLIVE: 9, STEEL: 10,
  SANDBAG: 11, WOOD: 12, ROOF: 13, GLASS: 14, BEDROCK: 15, BUILT: 16, LINE: 17, SAND: 18, CRATE: 19, WHITE: 20,
  ORANGE: 21, BLUE: 22, WATER: 23, TILE: 24, DARK: 25, LEAF: 26, BARK: 27, YELLOW: 28, CORE: 29,
};
export const COLOR = [
  '#000000', '#6FA24F', '#8A6A48', '#46484E', '#B9B4AA', '#9C978E', '#A3523B', '#B4532F', '#4F7F86', '#5F7347', '#6E747E',
  '#BBA77A', '#8A6440', '#55585F', '#8FC3E0', '#3A3C40', '#C98B4E', '#E8E4D8', '#D9B98A', '#B07A44', '#E9E6DF',
  '#FF7A33', '#3DA5FF', '#2F6F8F', '#CFC9BD', '#2B2E33', '#4E8A3A', '#6B4A30', '#E8B53A', '#3FE0C5',
];
// hits a block takes before it breaks (0 = cannot break)
export const HP = [0, 2, 2, 3, 4, 4, 3, 4, 4, 4, 7, 3, 2, 3, 1, 0, 2, 3, 2, 2, 3, 3, 3, 0, 3, 4, 1, 2, 3, 5];
const RGB = COLOR.map(c => new THREE.Color(c));

// one shared texture: white with a soft bevel at the edges, multiplied by each block's colour
function edgeTexture() {
  const N = 64, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
  for (let i = 0; i < 4; i++) {
    const a = 0.14 - i * 0.03;
    g.fillStyle = `rgba(255,255,255,${a})`; g.fillRect(i, i, N - i * 2, 1); g.fillRect(i, i, 1, N - i * 2);
    g.fillStyle = `rgba(0,0,0,${a + 0.06})`; g.fillRect(i, N - 1 - i, N - i * 2, 1); g.fillRect(N - 1 - i, i, 1, N - i * 2);
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const FACES = [];   // [axis, sign]
for (let d = 0; d < 3; d++) for (const s of [1, -1]) FACES.push([d, s]);
const AO = [0.5, 0.68, 0.84, 1];

export class VoxelWorld {
  constructor(sx, sy, sz) {
    this.sx = sx; this.sy = sy; this.sz = sz;
    this.data = new Uint8Array(sx * sy * sz);
    this.dmg = new Map();
    this.CS = 16;
    this.nx = Math.ceil(sx / 16); this.ny = Math.ceil(sy / 16); this.nz = Math.ceil(sz / 16);
    this.meshes = new Map(); this.dirty = new Set();
    this.group = new THREE.Group();
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, map: edgeTexture(), roughness: 0.72, metalness: 0.02 });
    this.glassMat = new THREE.MeshStandardMaterial({ vertexColors: true, map: this.mat.map, roughness: 0.15, metalness: 0.1, transparent: true, opacity: 0.55 });
    this.onBreak = null;
  }
  idx(x, y, z) { return x + this.sx * (z + this.sz * y); }
  inside(x, y, z) { return x >= 0 && y >= 0 && z >= 0 && x < this.sx && y < this.sy && z < this.sz; }
  get(x, y, z) {
    if (y < 0) return B.BEDROCK;
    if (!this.inside(x, y, z)) return B.AIR;
    return this.data[this.idx(x, y, z)];
  }
  solidAt(x, y, z) { const v = this.get(Math.floor(x), Math.floor(y), Math.floor(z)); return v !== B.AIR && v !== B.WATER; }
  // out-of-map counts as a wall for movement
  blocks(x, y, z) {
    if (x < 0 || z < 0 || x >= this.sx || z >= this.sz) return true;
    const v = this.get(x, y, z); return v !== B.AIR && v !== B.WATER;
  }
  set(x, y, z, v) {
    if (!this.inside(x, y, z)) return;
    const i = this.idx(x, y, z); if (this.data[i] === v) return;
    this.data[i] = v; this.dmg.delete(i);
    const C = this.CS, cx = x / C | 0, cy = y / C | 0, cz = z / C | 0;
    this.mark(cx, cy, cz);
    if (x % C === 0) this.mark(cx - 1, cy, cz); if (x % C === C - 1) this.mark(cx + 1, cy, cz);
    if (y % C === 0) this.mark(cx, cy - 1, cz); if (y % C === C - 1) this.mark(cx, cy + 1, cz);
    if (z % C === 0) this.mark(cx, cy, cz - 1); if (z % C === C - 1) this.mark(cx, cy, cz + 1);
  }
  fill(x0, y0, z0, x1, y1, z1, v) {
    for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) if (this.inside(x, y, z)) this.data[this.idx(x, y, z)] = v;
  }
  mark(cx, cy, cz) { if (cx >= 0 && cy >= 0 && cz >= 0 && cx < this.nx && cy < this.ny && cz < this.nz) this.dirty.add(cx + ',' + cy + ',' + cz); }
  buildAll() {
    for (let cy = 0; cy < this.ny; cy++) for (let cz = 0; cz < this.nz; cz++) for (let cx = 0; cx < this.nx; cx++) this.rebuild(cx, cy, cz);
    this.dirty.clear();
  }
  update(max = 8) {
    let n = 0;
    for (const k of this.dirty) { const [a, b, c] = k.split(',').map(Number); this.rebuild(a, b, c); this.dirty.delete(k); if (++n >= max) break; }
  }
  rebuild(cx, cy, cz) {
    const key = cx + ',' + cy + ',' + cz, old = this.meshes.get(key);
    if (old) { for (const m of old) { this.group.remove(m); m.geometry.dispose(); } this.meshes.delete(key); }
    const res = [];
    for (const glass of [false, true]) {
      const g = this.meshChunk(cx, cy, cz, glass);
      if (!g) continue;
      const m = new THREE.Mesh(g, glass ? this.glassMat : this.mat);
      m.castShadow = !glass; m.receiveShadow = true;
      this.group.add(m); res.push(m);
    }
    if (res.length) this.meshes.set(key, res);
  }
  meshChunk(cx, cy, cz, glassPass) {
    const C = this.CS, pos = [], nor = [], col = [], uv = [], ind = [];
    const x0 = cx * C, y0 = cy * C, z0 = cz * C;
    const get = (x, y, z) => this.get(x, y, z);
    const opaque = (x, y, z) => { const v = get(x, y, z); return v !== B.AIR && v !== B.GLASS && v !== B.WATER; };
    const p = [0, 0, 0], q = [0, 0, 0];
    for (let y = y0; y < Math.min(y0 + C, this.sy); y++) for (let z = z0; z < Math.min(z0 + C, this.sz); z++) for (let x = x0; x < Math.min(x0 + C, this.sx); x++) {
      const v = this.data[this.idx(x, y, z)];
      if (v === B.AIR) continue;
      const isGlass = v === B.GLASS || v === B.WATER;
      if (isGlass !== glassPass) continue;
      const base = RGB[v];
      // small per-block variation so big walls do not look flat
      let h = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791); h = ((h >>> 0) % 1000) / 1000;
      const vary = 0.93 + h * 0.1;
      const dm = this.dmg.get(this.idx(x, y, z));
      const hurt = dm ? 1 - Math.min(0.35, dm / (HP[v] || 1) * 0.45) : 1;
      for (const [d, s] of FACES) {
        p[0] = x; p[1] = y; p[2] = z; p[d] += s;
        const nb = get(p[0], p[1], p[2]);
        if (isGlass ? nb !== B.AIR : (nb !== B.AIR && nb !== B.GLASS && nb !== B.WATER)) continue;
        if (v === B.WATER && d !== 1) continue;
        const u = (d + 1) % 3, w = (d + 2) % 3;
        const corners = s > 0 ? [[0, 0], [1, 0], [1, 1], [0, 1]] : [[0, 0], [0, 1], [1, 1], [1, 0]];
        const start = pos.length / 3, ao = [];
        for (const [a, b] of corners) {
          q[0] = x; q[1] = y; q[2] = z; q[d] += s > 0 ? 1 : 0; q[u] += a; q[w] += b;
          pos.push(q[0], q[1], q[2]);
          const n = [0, 0, 0]; n[d] = s; nor.push(n[0], n[1], n[2]);
          uv.push(a, b);
          // ambient occlusion from the three cells around this corner, on the open side of the face
          const du = a ? 1 : -1, dv = b ? 1 : -1;
          const c1 = [x, y, z], c2 = [x, y, z], c3 = [x, y, z];
          c1[d] += s; c2[d] += s; c3[d] += s; c1[u] += du; c2[w] += dv; c3[u] += du; c3[w] += dv;
          const s1 = opaque(...c1) ? 1 : 0, s2 = opaque(...c2) ? 1 : 0, s3 = opaque(...c3) ? 1 : 0;
          const o = isGlass ? 3 : (s1 && s2 ? 0 : 3 - (s1 + s2 + s3));
          ao.push(o);
          const k = AO[o] * vary * hurt * (d === 1 && s < 0 ? 0.8 : 1);
          col.push(base.r * k, base.g * k, base.b * k);
        }
        if (ao[0] + ao[2] >= ao[1] + ao[3]) ind.push(start, start + 1, start + 2, start, start + 2, start + 3);
        else ind.push(start + 1, start + 2, start + 3, start + 1, start + 3, start);
      }
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(ind, 1) : new THREE.Uint16BufferAttribute(ind, 1));
    g.computeBoundingSphere();
    return g;
  }

  // DDA ray march through the grid. Returns the first solid block hit (and the face normal) or null.
  raycast(o, d, maxD = 120, passGlass = false) {
    let x = Math.floor(o.x), y = Math.floor(o.y), z = Math.floor(o.z);
    const sx = Math.sign(d.x), sy = Math.sign(d.y), sz = Math.sign(d.z);
    const tdx = Math.abs(1 / d.x), tdy = Math.abs(1 / d.y), tdz = Math.abs(1 / d.z);
    let tx = (sx > 0 ? x + 1 - o.x : o.x - x) * tdx, ty = (sy > 0 ? y + 1 - o.y : o.y - y) * tdy, tz = (sz > 0 ? z + 1 - o.z : o.z - z) * tdz;
    let t = 0, nx = 0, ny = 0, nz = 0;
    for (let i = 0; i < 400 && t <= maxD; i++) {
      const v = this.get(x, y, z);
      if (v !== B.AIR && v !== B.WATER && !(passGlass && v === B.GLASS)) return { x, y, z, nx, ny, nz, t, v };
      if (tx < ty && tx < tz) { x += sx; t = tx; tx += tdx; nx = -sx; ny = 0; nz = 0; }
      else if (ty < tz) { y += sy; t = ty; ty += tdy; nx = 0; ny = -sy; nz = 0; }
      else { z += sz; t = tz; tz += tdz; nx = 0; ny = 0; nz = -sz; }
      if (y < -1 || y > this.sy + 2) break;
    }
    return null;
  }

  // Damage one block. Returns the block type if it broke, else 0.
  hit(x, y, z, amount) {
    const v = this.get(x, y, z);
    if (v === B.AIR || !HP[v] || y <= 0) return 0;
    if (this.guard && this.guard(x, y, z, v)) return 0;   // e.g. a team cannot break its own core
    const i = this.idx(x, y, z), d = (this.dmg.get(i) || 0) + amount;
    if (d >= HP[v]) { this.set(x, y, z, B.AIR); return v; }
    this.dmg.set(i, d); this.mark(x / 16 | 0, y / 16 | 0, z / 16 | 0);
    return 0;
  }
  // Damage every block in a sphere (strong in the middle). Returns broken blocks [{x,y,z,v}].
  explode(cx, cy, cz, r, power) {
    const out = [];
    for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let z = Math.floor(cz - r); z <= cz + r; z++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
      const dd = Math.hypot(x + 0.5 - cx, y + 0.5 - cy, z + 0.5 - cz); if (dd > r) continue;
      const v = this.hit(x, y, z, power * (1.15 - dd / r));
      if (v) out.push({ x, y, z, v });
    }
    return out;
  }

  // After blocks are removed: find groups of blocks next to the hole that no longer touch the ground.
  // Returns an array of groups; each group is a list of {x,y,z,v} (already removed from the world).
  collapse(removed, limit = 2200) {
    const seen = new Set(), groups = [];
    const key = (x, y, z) => this.idx(x, y, z);
    const seeds = [];
    for (const r of removed) for (const [dx, dy, dz] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const x = r.x + dx, y = r.y + dy, z = r.z + dz;
      if (this.inside(x, y, z) && this.data[key(x, y, z)] !== B.AIR) seeds.push([x, y, z]);
    }
    for (const [sx, sy, sz] of seeds) {
      const k0 = key(sx, sy, sz); if (seen.has(k0) || this.data[k0] === B.AIR) continue;
      const stack = [[sx, sy, sz]], comp = [], local = new Set([k0]);
      let grounded = false;
      while (stack.length) {
        const [x, y, z] = stack.pop();
        const v = this.data[key(x, y, z)];
        if (y <= 1 || v === B.BEDROCK) { grounded = true; break; }
        comp.push({ x, y, z, v });
        if (comp.length > limit) { grounded = true; break; }
        for (const [dx, dy, dz] of [[0, -1, 0], [1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, 1, 0]]) {
          const nx = x + dx, ny = y + dy, nz = z + dz;
          if (!this.inside(nx, ny, nz)) continue;
          const k = key(nx, ny, nz);
          if (local.has(k) || this.data[k] === B.AIR) continue;
          local.add(k); stack.push([nx, ny, nz]);
        }
      }
      for (const k of local) seen.add(k);
      if (!grounded && comp.length) { for (const b of comp) this.set(b.x, b.y, b.z, B.AIR); groups.push(comp); }
    }
    return groups;
  }
  // highest solid block in a column (for spawns / minimap)
  top(x, z) { for (let y = this.sy - 1; y >= 0; y--) { const v = this.get(x, y, z); if (v !== B.AIR) return y; } return 0; }
}
