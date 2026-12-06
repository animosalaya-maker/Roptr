// City life: a small town with roads, houses, a pizza shop, a park, a school and a fire station.
// Walk or drive, take jobs (pizza delivery, taxi) for coins, buy a house and paint it. Saved on the device.
import { createShell, rng, THREE, VoxelWorld, B, sfx, profile } from '../fun/shell.js';
import { save, sync } from '../../core/profile.js';
import { together } from '../fun/net.js';

const S = createShell({ sky: 'day', ground: '#5E9A45', groundY: 2.97, fogFar: 260 });
const $ = id => document.getElementById(id);
const N = 121, G = 3, RC = [6, 42, 78, 114];          // road centre lines (both ways)
const R = rng(9182), w = new VoxelWorld(N, 26, N);
const set = (x, y, z, v) => { if (x >= 0 && x < N && y >= 0 && y < 26 && z >= 0 && z < N) w.data[w.idx(x, y, z)] = v; };
const fill = (x0, y0, z0, x1, y1, z1, v) => { for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, v); };
const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
const box = (sx, sy, sz, c, x, y, z, parent = S.scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), typeof c === 'string' ? mat(c) : c); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

// ---------------------------------------------------------------- ground, roads and pavements
fill(0, 0, 0, N - 1, 1, N - 1, B.DIRT); fill(0, 2, 0, N - 1, 2, N - 1, B.GRASS);
for (const c of RC) {
  fill(c - 4, 2, 0, c + 4, 2, N - 1, B.CONC); fill(0, 2, c - 4, N - 1, 2, c + 4, B.CONC);
}
for (const c of RC) { fill(c - 3, 2, 0, c + 3, 2, N - 1, B.ASPHALT); fill(0, 2, c - 3, N - 1, 2, c + 3, B.ASPHALT); }
for (const c of RC) for (let i = 0; i < N; i++) if (i % 4 < 2 && !RC.some(d => Math.abs(i - d) <= 4)) { set(c, 2, i, B.LINE); set(i, 2, c, B.LINE); }
const block = (bx, bz) => ({ x0: RC[bx] + 5, x1: RC[bx + 1] - 5, z0: RC[bz] + 5, z1: RC[bz + 1] - 5 });

// a sign floating over a door
function label(text, x, y, z, face, color = '#E8B53A', wide = 6) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112; const g = c.getContext('2d');
  g.fillStyle = '#10162B'; g.beginPath(); g.roundRect(4, 4, 504, 104, 22); g.fill();
  g.fillStyle = color; g.font = '900 58px Cairo, system-ui'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(text, 256, 60);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide * 112 / 512), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true }));
  m.position.set(x, y, z); m.rotation.y = face; S.scene.add(m); return m;
}
const FACE = { n: Math.PI, s: 0 };   // n: door looks to -z, s: door looks to +z

// ---------------------------------------------------------------- houses
const PAINT = [B.WHITE, B.TEAL, B.BLUE, B.BRICK, B.YELLOW, B.OLIVE, B.WOOD, B.TILE];
const houses = [];
function house(x0, z0, door, color, opt = {}) {
  const wd = 9, dp = 8, h = 4, x1 = x0 + wd - 1, z1 = z0 + dp - 1;
  const hs = { x0, z0, x1, z1, door, color, h, ...opt };
  paintHouse(hs, color, true);
  const dz = door === 'n' ? z0 : z1, dx = x0 + 4;
  hs.step = { x: dx + 0.5, z: door === 'n' ? z0 - 1.5 : z1 + 2.5 };
  fill(dx, 2, door === 'n' ? z0 - 1 : z1 + 1, dx, 2, door === 'n' ? z0 - 4 : z1 + 4, B.CONC2);          // little path to the pavement
  // a table and a bed inside
  fill(x0 + 1, G, z0 + 1, x0 + 2, G, z0 + 3, B.WHITE); fill(x1 - 2, G, z1 - 2, x1 - 1, G, z1 - 2, B.WOOD);
  houses.push(hs); return hs;
}
function paintHouse(hs, color, first) {
  const { x0, z0, x1, z1, door, h } = hs, put = first ? set : (x, y, z, v) => w.set(x, y, z, v);
  for (let y = G; y < G + h; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (x > x0 && x < x1 && z > z0 && z < z1) continue;
    const win = y === G + 1 || y === G + 2, side = x === x0 || x === x1, mid = side ? (z - z0) % 3 === 1 : (x - x0) % 3 === 1;
    const dx = x0 + 4, dz = door === 'n' ? z0 : z1;
    if (x === dx && z === dz && y < G + 2) { put(x, y, z, 0); continue; }
    put(x, y, z, win && mid && !(x === dx && z === dz) && x !== x0 + 4 ? B.GLASS : color);
  }
  if (first) for (let i = 0; i <= 2; i++) fill(x0 - 1 + i, G + h + i, z0 - 1 + i, x1 + 1 - i, G + h + i, z1 + 1 - i, B.ROOF);
  if (first) fill(x0 + 1, G + h, z0 + 1, x1 - 1, G + h, z1 - 1, B.ROOF);
  hs.color = color;
}
function houseBlock(bx, bz, sale) {
  const b = block(bx, bz);
  for (const [i, [x, z, d]] of [[b.x0 + 2, b.z0 + 4, 'n'], [b.x0 + 16, b.z0 + 4, 'n'], [b.x0 + 2, b.z1 - 11, 's'], [b.x0 + 16, b.z1 - 11, 's']].entries()) {
    const hs = house(x, z, d, PAINT[Math.floor(R() * PAINT.length)], sale ? { price: sale[i] } : {});
    tree(hs.x1 + 3, d === 'n' ? hs.z1 - 1 : hs.z0 + 1);
  }
}
function tree(x, z) { fill(x, G, z, x, G + 2, z, B.BARK); fill(x - 1, G + 3, z - 1, x + 1, G + 4, z + 1, B.LEAF); set(x, G + 5, z, B.LEAF); }

houseBlock(0, 0); houseBlock(2, 0); houseBlock(0, 2, [150, 220, 300, 400]); houseBlock(2, 2, [500, 650, 800, 1000]);

// ---------------------------------------------------------------- places
function building(x0, z0, x1, z1, h, color, door, roof = B.ROOF) {
  for (let y = G; y < G + h; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) {
    if (x > x0 && x < x1 && z > z0 && z < z1) continue;
    const win = (y - G) % 4 === 1 || (y - G) % 4 === 2, side = x === x0 || x === x1, mid = side ? (z - z0) % 4 === 2 : (x - x0) % 4 === 2;
    set(x, y, z, win && mid ? B.GLASS : color);
  }
  fill(x0, G + h, z0, x1, G + h, z1, roof);
  const dx = Math.floor((x0 + x1) / 2), dz = door === 'n' ? z0 : z1; fill(dx - 1, G, dz, dx + 1, G + 2, dz, 0);
  return { x: dx + 0.5, z: door === 'n' ? z0 - 1.5 : z1 + 2.5, inside: { x: dx + 0.5, z: door === 'n' ? z0 + 2.5 : z1 - 1.5 } };
}
// pizza shop and bakery (block 1,0)
let b = block(1, 0);
const pizza = building(b.x0 + 2, b.z1 - 12, b.x0 + 12, b.z1 - 2, 5, B.BRICK, 's'); label('🍕 بيتزا', pizza.x, G + 6, b.z1 - 1.9, FACE.s, '#FF7A33');
fill(b.x0 + 4, G, b.z1 - 7, b.x0 + 10, G, b.z1 - 7, B.WOOD);                                   // the counter
const bakery = building(b.x1 - 12, b.z1 - 12, b.x1 - 2, b.z1 - 2, 5, B.YELLOW, 's'); label('🥐 فرن', bakery.x, G + 6, b.z1 - 1.9, FACE.s);
tree(b.x0 + 4, b.z0 + 4); tree(b.x1 - 4, b.z0 + 4); tree(b.x0 + 14, b.z0 + 6);
// park (block 0,1)
b = block(0, 1);
const fx = (b.x0 + b.x1) >> 1, fz = (b.z0 + b.z1) >> 1;
fill(fx - 4, 2, fz - 4, fx + 4, 2, fz + 4, B.CONC2); fill(fx - 3, G, fz - 3, fx + 3, G, fz + 3, B.CONC); fill(fx - 2, G, fz - 2, fx + 2, G, fz + 2, B.WATER); fill(fx, G, fz, fx, G + 2, fz, B.CONC); set(fx, G + 3, fz, B.WATER);
for (let i = 0; i < 9; i++) { const x = b.x0 + 2 + Math.floor(R() * 24), z = b.z0 + 2 + Math.floor(R() * 24); if (Math.abs(x - fx) > 6 || Math.abs(z - fz) > 6) tree(x, z); }
for (const [x, z] of [[fx - 6, fz], [fx + 6, fz]]) fill(x, G, z - 1, x, G, z + 1, B.WOOD);
// town hall (block 1,1)
b = block(1, 1);
const hall = building(b.x0 + 4, b.z0 + 6, b.x1 - 4, b.z1 - 6, 7, B.WHITE, 'n'); label('دار البلدية', hall.x, G + 8, b.z0 + 5.9, FACE.n, '#3FE0C5', 8);
for (let x = b.x0 + 5; x <= b.x1 - 5; x += 3) fill(x, G, b.z0 + 4, x, G + 6, b.z0 + 4, B.WHITE);
fill(b.x0 + 4, G + 7, b.z0 + 3, b.x1 - 4, G + 7, b.z0 + 5, B.ROOF);
// school (block 2,1)
b = block(2, 1);
const school = building(b.x0 + 2, b.z0 + 2, b.x1 - 2, b.z0 + 13, 8, B.TILE, 's', B.BLUE); label('🎒 مدرسة', school.x, G + 9, b.z0 + 13.6, FACE.s, '#3DA5FF');
fill(b.x0 + 4, 2, b.z1 - 10, b.x1 - 4, 2, b.z1 - 2, B.SAND); fill(b.x0 + 6, G, b.z1 - 6, b.x0 + 6, G + 3, b.z1 - 6, B.BLUE); fill(b.x0 + 6, G + 3, b.z1 - 6, b.x0 + 9, G + 3, b.z1 - 6, B.BLUE); fill(b.x0 + 9, G, b.z1 - 6, b.x0 + 9, G + 3, b.z1 - 6, B.BLUE);
for (let i = 0; i < 4; i++) fill(b.x1 - 10 + i, G, b.z1 - 5, b.x1 - 10 + i, G + i, b.z1 - 4, B.YELLOW);
// fire station and the taxi stand (block 1,2)
b = block(1, 2);
const fire = building(b.x0 + 2, b.z0 + 2, b.x0 + 16, b.z0 + 12, 6, B.RUST, 'n'); fill(fire.x - 3.5, G, b.z0 + 2, fire.x + 2.5, G + 3, b.z0 + 2, 0); label('🚒 الإطفائية', fire.x, G + 7, b.z0 + 1.9, FACE.n, '#FF7A33');
const taxiStand = { x: b.x1 - 4.5, z: b.z0 - 1.5 }; fill(b.x1 - 7, G, b.z0, b.x1 - 2, G + 3, b.z0, B.CONC2); fill(b.x1 - 7, G + 3, b.z0, b.x1 - 2, G + 3, b.z0 + 2, B.YELLOW); fill(b.x1 - 6, G, b.z0 + 2, b.x1 - 3, G + 2, b.z0 + 2, 0);
label('🚕 تاكسي', taxiStand.x, G + 5, b.z0 - 0.1, FACE.n, '#E8B53A', 5);
tree(b.x1 - 4, b.z1 - 4); tree(b.x0 + 4, b.z1 - 4); tree(b.x1 - 10, b.z1 - 8);
// a swimming pool next to the last houses
b = block(2, 2); fill(b.x0 + 13, 2, b.z0 + 14, b.x0 + 15, 2, b.z0 + 16, B.TILE);
S.setWorld(w);

// ---------------------------------------------------------------- cars
const cars = [];
const CAR_COLORS = ['#3DA5FF', '#E8B53A', '#4BD37B', '#E87AB8', '#EDEAE3', '#FF7A33'];
function carMesh(color, taxi) {
  const g = new THREE.Group(); S.scene.add(g);
  box(2.2, 0.9, 4.2, color, 0, 0.75, 0, g); box(2, 0.8, 2.2, color, 0, 1.6, -0.3, g);
  const glass = new THREE.MeshStandardMaterial({ color: '#9FD8F0', roughness: 0.1, metalness: 0.2 });
  box(2.02, 0.55, 1.4, glass, 0, 1.62, -0.3, g); box(1.8, 0.55, 0.05, glass, 0, 1.62, 0.82, g);
  for (const [x, zz] of [[-1.05, 1.3], [1.05, 1.3], [-1.05, -1.3], [1.05, -1.3]]) box(0.35, 0.7, 0.7, '#2B2E33', x, 0.35, zz, g);
  for (const x of [-0.65, 0.65]) box(0.4, 0.25, 0.05, new THREE.MeshBasicMaterial({ color: '#FFF3C4' }), x, 0.85, 2.11, g);
  if (taxi) { box(0.9, 0.35, 0.5, '#10162B', 0, 2.17, -0.3, g); }
  return g;
}
function makeCar(x, z, yaw, color, taxi) {
  const g = carMesh(color, taxi);
  const c = { g, pos: new THREE.Vector3(x, G, z), yaw, speed: 0, taxi, color }; cars.push(c); place(c); return c;
}
function place(c) { c.g.position.copy(c.pos); c.g.rotation.y = c.yaw; }
const carHits = (x, z, yaw) => {
  const s = Math.sin(yaw), co = Math.cos(yaw);
  for (const [a, f] of [[-1, 2.1], [1, 2.1], [-1, -2.1], [1, -2.1], [0, 2.2], [0, -2.2], [-1.1, 0], [1.1, 0]]) {
    const px = x + co * a + s * f, pz = z - s * a + co * f;
    if (px < 0.5 || pz < 0.5 || px > N - 0.5 || pz > N - 0.5) return true;
    if (w.blocks(Math.floor(px), G, Math.floor(pz)) || w.blocks(Math.floor(px), G + 1, Math.floor(pz))) return true;
  }
  return false;
};
makeCar(RC[1] + 1.5, 20, 0, CAR_COLORS[0]); makeCar(RC[0] - 1.5, 60, Math.PI, CAR_COLORS[1]); makeCar(30, RC[2] + 1.5, Math.PI / 2, CAR_COLORS[2]);
makeCar(RC[2] + 1.5, 96, 0, CAR_COLORS[3]); makeCar(block(1, 2).x1 - 4.5, RC[2] - 1.8, -Math.PI / 2, '#E8B53A', true); makeCar(100, RC[1] - 1.5, -Math.PI / 2, CAR_COLORS[5]);

// ---------------------------------------------------------------- people walking round the blocks
const people = [];
const SUITS = ['#3B5A8A', '#8A3B5A', '#3B8A6A', '#6A5A3B', '#5A3B8A', '#2E6A8A', '#8A6A2E'];
for (let i = 0; i < 12; i++) {
  const bx = i % 3, bz = Math.floor(i / 3) % 3, bb = block(bx, bz), m = 0.5;
  const loop = [[bb.x0 - m, bb.z0 - m], [bb.x1 + 1 + m, bb.z0 - m], [bb.x1 + 1 + m, bb.z1 + 1 + m], [bb.x0 - m, bb.z1 + 1 + m]];
  if (i >= 9) loop.reverse();
  const k = Math.floor(R() * 4), u = S.addUnit({ bot: true, speed: 2.6 + R(), outfit: { light: CAR_COLORS[i % 6], suit: SUITS[i % SUITS.length], helmet: SUITS[(i + 3) % SUITS.length] }, pos: [loop[k][0], G + 0.01, loop[k][1]] });
  u.data = { loop, k: (k + 1) % 4, wait: 0 }; people.push(u);
}

// ---------------------------------------------------------------- saved state
const st = profile.city || (profile.city = { coins: 40, house: -1, paint: null, jobs: 0 });
let coins = st.coins;
const keep = () => { st.coins = Math.floor(coins); save(profile); };
const gems = n => { profile.gems += n; save(profile); sync(profile).catch(() => {}); };
const forSale = houses.filter(h => h.price);
const saleTags = new Map();
function refreshSale() {
  for (const [, m] of saleTags) S.scene.remove(m); saleTags.clear();
  for (const h of forSale) {
    const mine = houses.indexOf(h) === st.house, face = FACE[h.door], z = h.door === 'n' ? h.z0 - 0.08 : h.z1 + 1.08;
    const m = label(mine ? 'بيت ' + (profile.name || 'أنا') : 'للبيع · ' + h.price + ' 🪙', h.x0 + 4.5, G + 3.3, z, face, mine ? '#3FE0C5' : '#4BD37B', 5);
    saleTags.set(h, m);
  }
}
if (st.house >= 0 && st.paint != null) paintHouse(houses[st.house], st.paint, false);
refreshSale();

// ---------------------------------------------------------------- jobs
let job = null;   // { kind: 'pizza'|'taxi', stage, to: {x,z}, t, pay, rider }
const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 40, 16, 1, true), new THREE.MeshBasicMaterial({ color: '#3FE0C5', transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false }));
beam.visible = false; S.scene.add(beam);
const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.12, 8, 28), new THREE.MeshBasicMaterial({ color: '#3FE0C5' })); ring.rotation.x = Math.PI / 2; ring.visible = false; S.scene.add(ring);
function markAt(p, color) { if (!p) { beam.visible = ring.visible = false; return; } beam.position.set(p.x, G + 20, p.z); ring.position.set(p.x, G + 0.15, p.z); beam.visible = ring.visible = !!p; beam.material.color.set(color); ring.material.color.set(color); }
const pizzaBox = box(0.8, 0.18, 0.8, '#E8D2A8', 0, 1.35, 0.55); pizzaBox.visible = false;
const targets = () => houses.filter((h, i) => i !== st.house);
function startPizza() {
  const h = targets()[Math.floor(Math.random() * targets().length)], d = Math.hypot(h.step.x - me.pos.x, h.step.z - me.pos.z);
  job = { kind: 'pizza', to: h.step, t: Math.round(25 + d * 0.7), pay: 12 + Math.round(d / 8) };
  markAt(job.to, '#FF7A33'); pizzaBox.visible = true; S.big('🍕 وصّل البيتزا', `عندك ${job.t} ثانية · اتبع الضو`, 2.2); if (!S.test) sfx.ui();
}
function startTaxi() {
  const from = targets()[Math.floor(Math.random() * targets().length)];
  let to; do { to = targets()[Math.floor(Math.random() * targets().length)]; } while (to === from);
  const rider = S.addUnit({ bot: true, speed: 3, outfit: { light: '#E8B53A', suit: SUITS[Math.floor(Math.random() * SUITS.length)] }, pos: [from.step.x, G + 0.01, from.step.z] }); rider.wave = true;
  job = { kind: 'taxi', stage: 'pick', from: from.step, to: to.step, t: 999, pay: 0, rider };
  markAt(job.from, '#E8B53A'); S.big('🚕 في راكب ناطر', 'روح جيبو بالتاكسي', 2.2); if (!S.test) sfx.ui();
}
function endJob(ok, msg) {
  if (ok) { coins += job.pay; st.jobs = (st.jobs || 0) + 1; gems(1); S.big(msg || 'عفاك!', `+${job.pay} 🪙 · +1 💎`, 2); if (!S.test) sfx.win(); }
  else { S.big(msg || 'خلص الوقت', 'جرّب كمان مرة', 2); if (!S.test) sfx.lose(); }
  if (job.rider) S.removeUnit(job.rider);
  job = null; markAt(null); beam.visible = ring.visible = false; pizzaBox.visible = false; keep();
}

// ---------------------------------------------------------------- you
const me = S.player = S.addUnit({ name: profile.name, speed: 7 });
const home = st.house >= 0 ? houses[st.house].step : { x: pizza.x, z: pizza.z + 2 };
me.pos.set(home.x, G + 0.01, home.z); me.yaw = Math.PI; S.cam.yaw = Math.PI; S.cam.dist = 9; S.cam.pitch = 0.45;
me.root.add(pizzaBox); pizzaBox.position.set(0, 1.35, 0.55);
let car = null;
function enter(c) { car = c; me.frozen = true; me.root.visible = false; me.vel.set(0, 0, 0); S.cam.dist = 11; if (!S.test) sfx.reload(); }
function leave() {
  const c = car, s = Math.sin(c.yaw), co = Math.cos(c.yaw);
  for (const side of [-1, 1]) { const x = c.pos.x - co * side * 2.2, z = c.pos.z + s * side * 2.2; if (!S.collides(x, G + 0.01, z)) { me.pos.set(x, G + 0.01, z); break; } }
  c.speed = 0; car = null; me.frozen = false; me.root.visible = true; S.cam.dist = 9;
}

// what the action button does where you stand
function nearestCar() { let best = null, bd = 3.2; for (const c of cars) { const d = Math.hypot(c.pos.x - me.pos.x, c.pos.z - me.pos.z); if (d < bd) { bd = d; best = c; } } return best; }
function pickAction() {
  if (car) {
    if (car.taxi && !job && Math.hypot(car.pos.x - taxiStand.x, car.pos.z - taxiStand.z) < 9) return ['🚕 شغل تاكسي', startTaxi];
    return ['انزل', leave];
  }
  if (!job && Math.hypot(me.pos.x - pizza.inside.x, me.pos.z - pizza.inside.z) < 4) return ['🍕 خذ طلبية', startPizza];
  for (const h of forSale) { const i = houses.indexOf(h);
    if (Math.hypot(me.pos.x - h.step.x, me.pos.z - h.step.z) < 2.2) {
      if (i === st.house) return ['🎨 لوّن بيتك', () => { const c = PAINT[(PAINT.indexOf(h.color) + 1) % PAINT.length]; paintHouse(h, c, false); st.paint = c; keep(); }];
      return [`اشتري البيت · ${h.price} 🪙`, () => {
        if (coins < h.price) return S.toast(`بدك ${h.price - Math.floor(coins)} 🪙 كمان. اشتغل بالبيتزا أو التاكسي`);
        if (st.house >= 0 && !confirm('رح تبيع بيتك القديم بنصّ حقّو وتاخد هاد. أكيد؟')) return;
        if (st.house >= 0) coins += Math.round(houses[st.house].price / 2);
        coins -= h.price; st.house = i; st.paint = null; gems(10); keep(); refreshSale(); S.big('صار عندك بيت! 🏠', '+10 💎 · فيك تلوّنو', 2.5); if (!S.test) sfx.win();
      }];
    } }
  const c = nearestCar(); if (c) return [c.taxi ? 'اركب التاكسي' : 'اركب السيارة', () => enter(c)];
  return null;
}
let actKey = '';

// ---------------------------------------------------------------- every frame
S.onFrame(dt => {
  // driving
  if (car) {
    const k = S.input.keys, f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + S.input.f, s = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + S.input.s;
    const top = f >= 0 ? 15 : -6; car.speed += ((f ? top * Math.min(1, Math.abs(f)) : 0) - car.speed) * Math.min(1, dt * (f ? 1.4 : 2.2));
    car.yaw -= s * dt * Math.min(1, Math.abs(car.speed) / 4) * 2.2 * Math.sign(car.speed || 1);
    let blockedByPerson = false;
    const nx = car.pos.x + Math.sin(car.yaw) * car.speed * dt, nz = car.pos.z + Math.cos(car.yaw) * car.speed * dt;
    for (const p of [...people, job?.rider].filter(Boolean)) if (p.root.visible && Math.hypot(p.pos.x - nx, p.pos.z - nz) < 2.4 && Math.hypot(p.pos.x - nx, p.pos.z - nz) < Math.hypot(p.pos.x - car.pos.x, p.pos.z - car.pos.z)) blockedByPerson = true;
    if (blockedByPerson) { car.speed *= 0.2; }
    else if (carHits(nx, nz, car.yaw)) { car.speed = -car.speed * 0.25; if (!S.test && Math.abs(car.speed) > 1) sfx.hit(); }
    else car.pos.set(nx, G, nz);
    place(car); me.pos.set(car.pos.x, G + 0.01, car.pos.z);
    let dy = car.yaw - S.cam.yaw; dy = Math.atan2(Math.sin(dy), Math.cos(dy)); if (Math.abs(car.speed) > 1) S.cam.yaw += dy * Math.min(1, dt * 2.5);
  }
  // people stroll from corner to corner and stop for a moment now and then
  for (const p of people) { const d = p.data;
    if (d.wait > 0) { d.wait -= dt; S.move(p, { x: 0, z: 0 }, false, dt); continue; }
    const [tx, tz] = d.loop[d.k], dx = tx - p.pos.x, dz = tz - p.pos.z, l = Math.hypot(dx, dz);
    if (l < 0.6) { d.k = (d.k + 1) % 4; if (Math.random() < 0.3) d.wait = 1 + Math.random() * 3; continue; }
    const near = car && Math.hypot(car.pos.x - p.pos.x, car.pos.z - p.pos.z) < 3;
    p.yaw = Math.atan2(dx, dz); S.move(p, near ? { x: 0, z: 0 } : { x: dx / l, z: dz / l }, false, dt);
  }
  // the job
  if (job) {
    job.t -= dt;
    if (job.kind === 'pizza') {
      if (Math.hypot(me.pos.x - job.to.x, me.pos.z - job.to.z) < 2.2) endJob(true, 'وصلت البيتزا سخنة!');
      else if (job.t <= 0) endJob(false);
    } else if (job.kind === 'taxi') {
      if (!car || !car.taxi) { if (job.stage === 'ride') { job.rider.pos.set(me.pos.x + 1.5, G + 0.01, me.pos.z); job.rider.root.visible = true; endJob(false, 'نزّلت الراكب بنص الطريق!'); } }
      else if (job.stage === 'pick' && Math.hypot(car.pos.x - job.from.x, car.pos.z - job.from.z) < 5 && Math.abs(car.speed) < 3) {
        job.stage = 'ride'; job.rider.root.visible = false; job.rider.wave = false; const d = Math.hypot(job.to.x - job.from.x, job.to.z - job.from.z);
        job.t = Math.round(20 + d * 0.45); job.pay = 20 + Math.round(d / 5); markAt(job.to, '#E8B53A'); S.big('ركب معك!', `وصّلو خلال ${job.t} ثانية`, 2);
      } else if (job.stage === 'ride' && Math.hypot(car.pos.x - job.to.x, car.pos.z - job.to.z) < 5 && Math.abs(car.speed) < 3) {
        job.rider.pos.set(job.to.x, G + 0.01, job.to.z); job.rider.root.visible = true; endJob(true, 'وصل الراكب. شكراً!');
      } else if (job.stage === 'ride' && job.t <= 0) { job.rider.pos.set(car.pos.x + 2, G + 0.01, car.pos.z); job.rider.root.visible = true; endJob(false, 'تأخّرت عالراكب'); }
    }
    if (job) { ring.rotation.z += dt * 2; beam.material.opacity = 0.22 + Math.sin(S.time * 5) * 0.06; }
  }
  // action button
  const a = pickAction(), key = a ? a[0] : '';
  if (key !== actKey) { actKey = key; S.setAction(key, a ? a[1] : null); } else if (a) S.actionFn = a[1];
  hud();
});
let lastHud = '';
function hud() {
  let jobTxt = '';
  if (job) { const to = job.kind === 'taxi' && job.stage === 'pick' ? job.from : job.to, d = Math.round(Math.hypot(to.x - me.pos.x, to.z - me.pos.z));
    jobTxt = `<div class="p">${job.kind === 'pizza' ? '🍕' : '🚕'} <span class="num">${d}</span>م${job.t < 900 ? ` · <span class="num">${Math.max(0, Math.ceil(job.t))}</span>ث` : ''}</div>`; }
  const h = `<div class="p">🪙 <span class="num">${Math.floor(coins)}</span></div>${jobTxt}${net?.count ? `<div class="p">👥 <span class="num">${net.count + 1}</span></div>` : ''}${car ? `<div class="p">🚗 <span class="num">${Math.abs(Math.round(car.speed * 4))}</span></div>` : ''}`;
  if (h !== lastHud) { lastHud = h; S.setTop(h); }
}
addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
addEventListener('pagehide', keep);
$('reset').onclick = () => { if (!confirm('بدك تبلّش من الصفر؟ رح يروح البيت والمصاري.')) return; profile.city = null; delete profile.city; save(profile); location.reload(); };

S.big('حياة المدينة', st.house >= 0 ? 'أهلا بالبيت!' : 'اشتغل بالبيتزا والتاكسي واشتري بيت', 3);
window.__city = { S, me, cars, houses, people, pizza, taxiStand, forSale, enter, leave, startPizza, startTaxi, pickAction, get job() { return job; }, get car() { return car; }, get coins() { return coins; }, set coins(v) { coins = v; } };
// other players in the same town: walking, or driving a car of their colour
const net = together(S, 'city', {
  extra: () => car ? { car: CAR_COLORS.indexOf(car.color) < 0 ? 9 : CAR_COLORS.indexOf(car.color), taxi: car.taxi ? 1 : 0, cy: +car.yaw.toFixed(2), hide: 1 } : {},
  onPeer: (p, d) => {
    if (d.car != null && !p.car) p.car = carMesh(d.taxi ? '#E8B53A' : CAR_COLORS[d.car] || '#EDEAE3', !!d.taxi);
    if (d.car == null && p.car) { S.scene.remove(p.car); p.car = null; }
    if (p.car) p.carYaw = d.cy || 0;
  },
  onLeave: p => { if (p.car) S.scene.remove(p.car); },
});
S.onFrame(() => { for (const p of net.peers.values()) if (p.car) { p.car.position.set(p.u.pos.x, G, p.u.pos.z); p.car.rotation.y = p.carYaw; } });
hud(); S.start();
