// Hide and seek around a big house and garden. One round you hide and the seekers look for you,
// the next round you look for the hiders. Being found is just a tap on the shoulder: no fighting.
import { createShell, rng, fmtTime, THREE, VoxelWorld, B, sfx, profile } from '../fun/shell.js';
import { makeNav } from '../fun/nav.js';
import { save, sync } from '../../core/profile.js';

const S = createShell({ sky: 'day', ground: '#5E9A45' });
const W = 72, H = 22, D = 72, G = 3;          // the ground top is y = 2, people stand from y = 3
const NAMES = ['سامر', 'جود', 'ليث', 'نور', 'تيم', 'ريم', 'زين', 'لين', 'يزن', 'فرح', 'آدم', 'مجد'];
const HIDE_T = 20, ROUND_T = 120, BOTS = 4;

// ---------------------------------------------------------------- the place: a house with two floors, a garden, a shed, a playground
const R = rng(77031), w = new VoxelWorld(W, H, D);
const set = (x, y, z, v) => { if (x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D) w.data[w.idx(x, y, z)] = v; };
const fill = (x0, y0, z0, x1, y1, z1, v) => { for (let y = y0; y <= y1; y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, v); };
const walls = (x0, y0, z0, x1, y1, z1, v) => { fill(x0, y0, z0, x1, y1, z0, v); fill(x0, y0, z1, x1, y1, z1, v); fill(x0, y0, z0, x0, y1, z1, v); fill(x1, y0, z0, x1, y1, z1, v); };
fill(0, 0, 0, W - 1, 1, D - 1, B.DIRT); fill(0, 2, 0, W - 1, 2, D - 1, B.GRASS);
walls(0, G, 0, W - 1, G + 1, D - 1, B.WOOD);                                   // garden fence
fill(30, 2, 0, 41, 2, 9, B.TILE);                                                // path to the front door
// the house: 12..44 x 12..36, two floors of 4, a flat roof you can't reach
const hx0 = 12, hx1 = 44, hz0 = 12, hz1 = 36, F2 = G + 5;
fill(hx0, 2, hz0, hx1, 2, hz1, B.TILE);
walls(hx0, G, hz0, hx1, G + 3, hz1, B.BRICK); fill(hx0, G + 4, hz0, hx1, G + 4, hz1, B.CONC);   // floor 1 + ceiling
walls(hx0, F2, hz0, hx1, F2 + 3, hz1, B.WHITE); fill(hx0, F2 + 4, hz0, hx1, F2 + 4, hz1, B.ROOF);
for (const y of [G + 1, F2 + 1]) for (let x = hx0 + 3; x < hx1 - 2; x += 6) { fill(x, y, hz0, x + 1, y + 1, hz0, B.GLASS); fill(x, y, hz1, x + 1, y + 1, hz1, B.GLASS); }
fill(35, G, hz0, 36, G + 1, hz0, 0); fill(20, G, hz1, 21, G + 1, hz1, 0);          // front and back doors
// rooms downstairs: inner walls with doorways
fill(28, G, hz0 + 1, 28, G + 3, hz1 - 1, B.WHITE); fill(28, G, 18, 28, G + 1, 19, 0); fill(28, G, 30, 28, G + 1, 31, 0);
fill(hx0 + 1, G, 24, 27, G + 3, 24, B.WHITE); fill(18, G, 24, 19, G + 1, 24, 0);
fill(29, G, 26, hx1 - 1, G + 3, 26, B.WHITE); fill(38, G, 26, 39, G + 1, 26, 0);
// stairs up (in the hall at x 30..31) with a hole in the ceiling above them
for (let i = 0; i < 5; i++) fill(30, G + i, 28 + i, 31, G + i, 28 + i, B.WOOD);
fill(30, G + 4, 28, 31, G + 4, 33, 0);
// rooms upstairs
fill(28, F2, hz0 + 1, 28, F2 + 3, hz1 - 1, B.TILE); fill(28, F2, 16, 28, F2 + 1, 17, 0); fill(28, F2, 32, 28, F2 + 1, 33, 0);
fill(hx0 + 1, F2, 24, 27, F2 + 3, 24, B.TILE); fill(20, F2, 24, 21, F2 + 1, 24, 0);
fill(32, F2, 26, hx1 - 1, F2 + 3, 26, B.TILE); fill(40, F2, 26, 41, F2 + 1, 26, 0); fill(29, F2, 27, 29, F2 + 3, 34, B.TILE); fill(29, F2, 34, 29, F2 + 1, 34, 0);
// furniture: places to hide behind and under
const bed = (x, y, z) => { fill(x, y, z, x + 2, y, z + 3, B.WHITE); fill(x, y + 1, z, x + 2, y + 1, z, B.BLUE); };
const wardrobe = (x, y, z, along) => along ? fill(x, y, z, x + 2, y + 2, z, B.WOOD) : fill(x, y, z, x, y + 2, z + 2, B.WOOD);
const table = (x, y, z) => { fill(x, y + 1, z, x + 3, y + 1, z + 2, B.WOOD); for (const [a, b] of [[0, 0], [3, 0], [0, 2], [3, 2]]) set(x + a, y, z + b, B.WOOD); };
const sofa = (x, y, z) => { fill(x, y, z, x + 3, y, z + 1, B.TEAL); fill(x, y + 1, z + 1, x + 3, y + 1, z + 1, B.TEAL); };
table(16, G, 15); sofa(20, G, 21); wardrobe(hx0 + 1, G, 28, false); table(32, G, 15); fill(41, G, 14, 43, G + 2, 15, B.STEEL); fill(39, G, 14, 40, G, 15, B.STEEL);
fill(15, G, 30, 17, G + 1, 31, B.CRATE); fill(40, G, 30, 43, G + 1, 30, B.WOOD); sofa(16, G, 26);
bed(14, F2, 14); wardrobe(24, F2, 13, true); bed(33, F2, 14); wardrobe(hx1 - 1, F2, 18, false); bed(14, F2, 30); table(20, F2, 28); fill(36, F2, 30, 38, F2 + 1, 33, B.CRATE); wardrobe(39, F2, 34, true);
// garden: trees, bushes, a shed with crates, a playground, a parked van, a pool
const tree = (x, z) => { fill(x, G, z, x, G + 3, z, B.BARK); fill(x - 2, G + 4, z - 2, x + 2, G + 5, z + 2, B.LEAF); fill(x - 1, G + 6, z - 1, x + 1, G + 6, z + 1, B.LEAF); };
const bush = (x, z) => fill(x, G, z, x + 1, G + 1, z + 1, B.LEAF);
for (const [x, z] of [[6, 6], [60, 8], [6, 44], [62, 60], [26, 58], [50, 40]]) tree(x, z);
for (let i = 0; i < 16; i++) { const x = 3 + Math.floor(R() * (W - 8)), z = 3 + Math.floor(R() * (D - 8)); if (x > hx0 - 3 && x < hx1 + 2 && z > hz0 - 3 && z < hz1 + 2) continue; bush(x, z); }
walls(52, G, 16, 62, G + 3, 26, B.RUST); fill(52, G + 4, 16, 62, G + 4, 26, B.ROOF); fill(52, G, 20, 52, G + 1, 22, 0);
fill(54, G, 18, 55, G + 1, 19, B.CRATE); fill(58, G, 23, 60, G, 24, B.CRATE); fill(59, G, 18, 60, G + 2, 18, B.WOOD);
// playground: a slide and a little climbing house
fill(14, G, 48, 16, G + 3, 50, B.YELLOW); fill(14, G, 48, 16, G + 2, 50, 0); fill(15, G, 48, 15, G + 2, 48, 0);
for (let i = 0; i < 4; i++) fill(17 + i, G + 3 - i, 49, 17 + i, G + 3 - i, 49, B.ORANGE);
for (let i = 0; i < 4; i++) fill(12, G + i, 47 + i, 13, G + i, 47 + i, B.WOOD);
fill(30, G, 46, 37, G + 2, 49, B.WHITE); fill(31, G, 46, 36, G + 1, 48, 0); fill(30, G + 3, 46, 37, G + 3, 49, B.ORANGE); fill(33, G, 49, 34, G + 1, 49, 0);   // van
fill(46, 1, 46, 56, 2, 54, B.WATER); walls(45, 2, 45, 57, 2, 55, B.TILE);                     // pool (shallow)
fill(8, G, 54, 12, G + 3, 60, B.WOOD); fill(9, G, 55, 11, G + 2, 59, 0); fill(10, G, 54, 10, G + 1, 54, 0);       // tree house... a little hut
S.setWorld(w);
const nav = makeNav(w);

// good places to hide: spots with walls or furniture on several sides
const spots = [];
for (let y = G; y < H - 2; y++) for (let z = 2; z < D - 2; z++) for (let x = 2; x < W - 2; x++) {
  if (!nav.stand(x, y, z)) continue;
  let n = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) if (w.blocks(x + dx, y, z + dz) || w.blocks(x + dx, y + 1, z + dz)) n++;
  if (n >= 4 && (w.blocks(x, y + 2, z) || n >= 5)) spots.push({ x: x + 0.5, y, z: z + 0.5 });
}
const start = { x: 36, y: G, z: 4 };   // everyone starts on the front path

// ---------------------------------------------------------------- people
const me = S.player = S.addUnit({ name: profile.name, speed: 7 });
let bots = [], role = 'hide', phase = 'wait', T = 0, found = 0, round = 0, caught = false;
const v3 = new THREE.Vector3();
function eyeSees(a, b, range = 15, cone = 0.45) {
  const d = v3.set(b.pos.x - a.pos.x, b.pos.y + 1.2 - (a.pos.y + 1.5), b.pos.z - a.pos.z); const L = d.length(); if (L > range) return false;
  d.normalize(); if (cone > -1 && Math.sin(a.yaw) * d.x + Math.cos(a.yaw) * d.z < cone && L > 2.5) return false;
  const hit = w.raycast(new THREE.Vector3(a.pos.x, a.pos.y + 1.5, a.pos.z), d, L, true); return !hit;
}
const pick = a => a[Math.floor(Math.random() * a.length)];
const near = (a, b, r) => Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) < r && Math.abs(a.pos.y - b.pos.y) < 1.6;
function clearBots() { for (const b of bots) S.removeUnit(b); bots = []; }
function place(u, p) { u.pos.set(p.x + (Math.random() - 0.5), p.y + 0.01, p.z + (Math.random() - 0.5)); u.vel.set(0, 0, 0); u.path = null; }
function newRound() {
  clearBots(); round++; T = 0; found = 0; caught = false; phase = 'count';
  const names = [...NAMES].sort(() => Math.random() - 0.5);
  place(me, start); me.yaw = Math.PI; S.cam.yaw = Math.PI; me.frozen = false;
  if (role === 'hide') {
    // you hide: the seekers wait at the gate with their eyes shut
    for (let i = 0; i < 2; i++) { const b = S.addUnit({ name: names[i], bot: true, speed: 5.4, light: '#FF7A33', tag: '👀 ' + names[i], outfit: { suit: '#7A3B2E', vest: '#4A2A20', skin: '#C99472', helmet: '#2B2E28' } }); place(b, { x: 34 + i * 3, y: G, z: 2 }); b.yaw = Math.PI; b.data = { mode: 'wait' }; bots.push(b); }
    S.big('اتخبّى!', `عندك ${HIDE_T} ثانية قبل ما يفتّحوا عيونهن`, 2.5);
  } else {
    // you look: the hiders run to their spots while you count
    const used = [...spots].sort(() => Math.random() - 0.5);
    for (let i = 0; i < BOTS; i++) { const b = S.addUnit({ name: names[i], bot: true, speed: 6, light: '#3FE0C5', tag: names[i], outfit: { suit: ['#2F5D8A', '#3D7A4A', '#8A6A2F', '#6A3D8A'][i], vest: '#22303A', skin: pick(['#E0B794', '#C99472', '#A8775A']), helmet: '#2B2E28' } });
      place(b, { x: 33 + i * 1.5, y: G, z: 6 }); const sp = used.find(p => Math.hypot(p.x - start.x, p.z - start.z) > 14 && !bots.some(o => o.data.spot && Math.hypot(o.data.spot.x - p.x, o.data.spot.z - p.z) < 6)) || pick(spots);
      b.data = { mode: 'go', spot: sp }; b.path = nav.path(b.pos, sp); bots.push(b); }
    me.frozen = true; S.big('غمّض عيونك!', `عدّ لـ${HIDE_T}… هنّي عم يتخبّوا`, 2.5);
    document.getElementById('blind').hidden = false;
  }
  hud();
}
function hud() {
  const left = phase === 'count' ? HIDE_T - T : ROUND_T - T;
  S.setTop(`<div class="p">${role === 'hide' ? '🙈 إنت عم تتخبّى' : '🔍 إنت عم تدوّر'}</div><div class="p num">${fmtTime(Math.max(0, left)).replace(/\.\d$/, '')}</div>` +
    (role === 'seek' ? `<div class="p">لقيت <span class="num">${found}/${bots.length}</span></div>` : `<div class="p">${phase === 'count' ? 'عم يعدّوا…' : 'عم يدوّروا عليك'}</div>`));
}
const gems = n => { profile.gems += n; save(profile); sync(profile).catch(() => {}); };
function end(win, text) {
  phase = 'end'; me.frozen = true; document.getElementById('blind').hidden = true;
  if (!S.test) win ? sfx.win() : sfx.lose();
  const prize = win ? (role === 'hide' ? 15 : 5 + found * 3) : found * 3;
  if (prize) gems(prize);
  profile.hide = { rounds: (profile.hide?.rounds || 0) + 1, wins: (profile.hide?.wins || 0) + (win ? 1 : 0) }; save(profile);
  document.getElementById('endt').textContent = win ? 'ربحت! 🎉' : 'خلصت الجولة';
  document.getElementById('endp').innerHTML = text + (prize ? `<br>ربحت <b>${prize} 💎</b>` : '');
  document.getElementById('next').textContent = role === 'hide' ? 'الجولة الجاية: إنت بتدوّر' : 'الجولة الجاية: إنت بتتخبّى';
  setTimeout(() => { document.getElementById('end').hidden = false; }, 900);
}
document.getElementById('next').onclick = () => { role = role === 'hide' ? 'seek' : 'hide'; document.getElementById('end').hidden = true; newRound(); };
document.getElementById('restart').onclick = () => { S.setPause(false); newRound(); };

// ---------------------------------------------------------------- the computer players
function seekerThink(b, dt) {
  const d = b.data; if (phase === 'end') return;
  if (d.mode === 'wait') { b.wave = false; S.move(b, { x: 0, z: 0 }, false, dt); return; }
  const sees = eyeSees(b, me);
  if (sees) { if (d.mode !== 'chase' && !S.test) sfx.alarm(); d.mode = 'chase'; d.last = me.pos.clone(); d.lost = 0; }
  if (d.mode === 'chase') {
    d.re = (d.re || 0) - dt; if (d.re <= 0 || !b.path) { b.path = nav.path(b.pos, sees ? me.pos : d.last); d.re = 0.4; }
    if (!sees) { d.lost += dt; if (d.lost > 5) { d.mode = 'look'; b.path = null; } }
    b.speed = 6.2;
  } else { b.speed = 4.6; if (!b.path || !b.path.length) { d.mode = 'look'; const p = Math.random() < 0.5 ? pick(spots) : { x: 3 + Math.random() * (W - 6), y: G, z: 3 + Math.random() * (D - 6) }; b.path = nav.path(b.pos, p); } }
  nav.follow(S, b, dt);
  if (near(b, me, 1.2)) { caught = true; b.wave = true; end(false, `${b.name} لقاك! صمدت ${Math.floor(T)} ثانية.`); }
}
function hiderThink(b, dt) {
  const d = b.data;
  if (d.mode === 'found') { b.wave = true; S.move(b, { x: 0, z: 0 }, false, dt); return; }
  if (phase === 'end') return;
  if (d.mode === 'go') { if (nav.follow(S, b, dt) || !b.path) { d.mode = 'hide'; b.path = null; } }
  else if (d.mode === 'hide') { S.move(b, { x: 0, z: 0 }, false, dt); b.yaw = Math.atan2(me.pos.x - b.pos.x, me.pos.z - b.pos.z);
    // you come close and they see you: they run to another spot (only sometimes, so it stays fair)
    if (!d.ran && near(b, me, 5) && eyeSees(b, me, 6, -1) && Math.random() < 0.5) { d.ran = true; d.mode = 'go'; const far = spots.filter(p => Math.hypot(p.x - me.pos.x, p.z - me.pos.z) > 14); b.path = nav.path(b.pos, pick(far.length ? far : spots)); b.speed = 6.4; S.toast(b.name + ' هرب!'); }
    else if (!d.ran && near(b, me, 5)) d.ran = true;
  }
  if (phase === 'play' && near(b, me, 1.6)) { d.mode = 'found'; found++; b.tag && (b.tag.textContent = '✔ ' + b.name); if (!S.test) sfx.ui(); S.big('لقيت ' + b.name + '!', `${found}/${bots.length}`);
    if (found === bots.length) end(true, `لقيت الكل بـ${Math.floor(T)} ثانية!`); }
}

S.onFrame(dt => {
  if (phase === 'end') { for (const b of bots) S.move(b, { x: 0, z: 0 }, false, dt); return; }
  T += dt;
  if (phase === 'count') {
    if (role === 'seek') for (const b of bots) hiderThink(b, dt);
    else for (const b of bots) S.move(b, { x: 0, z: 0 }, false, dt);
    if (T >= HIDE_T) { phase = 'play'; T = 0; me.frozen = false; document.getElementById('blind').hidden = true;
      if (role === 'hide') { for (const b of bots) b.data.mode = 'look'; S.big('جايين!', 'لا تخلّيهن يشوفوك'); } else { for (const b of bots) if (b.data.mode === 'go') { place(b, b.data.spot); b.data.mode = 'hide'; } S.big('دوّر عليهن!', 'قرّب لعند حدا لتلاقيه'); } }
  } else {
    for (const b of bots) role === 'hide' ? seekerThink(b, dt) : hiderThink(b, dt);
    if (phase === 'play' && T >= ROUND_T) role === 'hide' ? end(true, 'ما لقوك! إنت ملك الغمّيضة.') : end(found > 0, `لقيت ${found} من ${bots.length}.`);
  }
  // in the count you see a little: a hint arrow to the nearest seeker when you hide
  hud();
});
document.getElementById('blind').hidden = true;
window.__hide = { S, me, get bots() { return bots; }, spots, nav, get phase() { return phase; }, set role(r) { role = r; }, newRound, get T() { return T; }, set T(v) { T = v; } };
newRound();
S.start();
