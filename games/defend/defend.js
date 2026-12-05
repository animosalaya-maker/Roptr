// Castle defence: little block robots march down the winding road to your castle. Walk to the
// round pads beside the road and put up towers; every robot that turns into cubes gives coins.
// 20 waves. No blood: robots just pop into cubes.
import { createShell, rng, THREE, VoxelWorld, B, sfx, profile } from '../fun/shell.js';
import { save, sync } from '../../core/profile.js';

const S = createShell({ sky: 'day', ground: '#5E9A45', groundY: 2.97 });
const W = 64, H = 24, D = 100, G = 3, WAVES = 20, LIVES = 20;
const $ = id => document.getElementById(id);

// ---------------------------------------------------------------- the valley, the road and the castle
const R = rng(4471), w = new VoxelWorld(W, H, D);
const set = (x, y, z, v) => { if (x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < D) w.data[w.idx(x, y, z)] = v; };
const fill = (x0, y0, z0, x1, y1, z1, v) => { for (let y = y0; y <= y1; y++) for (let z = Math.min(z0, z1); z <= Math.max(z0, z1); z++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) set(x, y, z, v); };
fill(0, 0, 0, W - 1, 1, D - 1, B.DIRT); fill(0, 2, 0, W - 1, 2, D - 1, B.GRASS);
const PATH = [[32, 2], [32, 16], [10, 16], [10, 34], [52, 34], [52, 52], [18, 52], [18, 70], [44, 70], [44, 82], [32, 82], [32, 90]];
for (let i = 0; i < PATH.length - 1; i++) { const [a, b] = PATH[i], [c, d] = PATH[i + 1]; fill(Math.min(a, c) - 1, 2, Math.min(b, d) - 1, Math.max(a, c) + 1, 2, Math.max(b, d) + 1, B.SAND); }
// hills around the edge, trees, rocks
for (let i = 0; i < 40; i++) { const x = Math.floor(R() * W), z = Math.floor(R() * 88), r = 2 + Math.floor(R() * 3);
  if (PATH.some((p, k) => k < PATH.length - 1 && segDist(x, z, p, PATH[k + 1]) < r + 4)) continue;
  if (R() < 0.6) { fill(x, G, z, x, G + 3, z, B.BARK); fill(x - 2, G + 4, z - 2, x + 2, G + 5, z + 2, B.LEAF); fill(x - 1, G + 6, z - 1, x + 1, G + 6, z + 1, B.LEAF); }
  else fill(x - 1, G, z - 1, x + r - 1, G + r - 1, z + r - 1, B.CONC2); }
function segDist(x, z, [a, b], [c, d]) { const vx = c - a, vz = d - b, l = vx * vx + vz * vz, t = Math.max(0, Math.min(1, ((x - a) * vx + (z - b) * vz) / l)); return Math.hypot(x - a - vx * t, z - b - vz * t); }
// where the robots come from: a cave in the hill
fill(26, G, 0, 38, G + 6, 3, B.CONC2); fill(30, G, 0, 34, G + 3, 3, 0);
// the castle at the end of the road
const cx0 = 20, cx1 = 44, cz0 = 88, cz1 = 99;
fill(cx0, G, cz0, cx1, G + 5, cz0, B.CONC); fill(cx0, G, cz0, cx0, G + 5, cz1, B.CONC); fill(cx1, G, cz0, cx1, G + 5, cz1, B.CONC); fill(cx0, G, cz1, cx1, G + 5, cz1, B.CONC);
for (let x = cx0; x <= cx1; x += 2) set(x, G + 6, cz0, B.CONC);
for (const [x, z] of [[cx0, cz0], [cx1, cz0], [cx0, cz1], [cx1, cz1]]) { fill(x - 2, G, z - 2, x + 2, G + 9, z + 2, B.CONC); fill(x - 2, G + 10, z - 2, x + 2, G + 10, z + 2, B.ROOF); fill(x, G + 11, z, x, G + 13, z, B.WOOD); set(x, G + 13, z, B.ORANGE); }
fill(30, G, cz0, 34, G + 3, cz0, 0); fill(30, G + 4, cz0, 34, G + 4, cz0, B.WOOD);            // the gate
fill(cx0 + 1, 2, cz0 + 1, cx1 - 1, 2, cz1 - 1, B.TILE); fill(28, G, 93, 36, G + 4, 97, B.BRICK); fill(28, G + 5, 93, 36, G + 5, 97, B.ROOF);
S.setWorld(w);

// ---------------------------------------------------------------- pads where towers go
const PADS = [[36, 10], [27, 20], [14, 12], [6, 26], [15, 30], [30, 38], [46, 30], [57, 44], [47, 47], [36, 56], [22, 48], [13, 62], [24, 66], [36, 74], [49, 76], [38, 86], [27, 79]];
const padMat = new THREE.MeshStandardMaterial({ color: '#3FE0C5', roughness: 0.5, emissive: '#1A6A5C', emissiveIntensity: 0.4 });
const pads = PADS.map(([x, z]) => { const m = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.2, 20), padMat); m.position.set(x + 0.5, G + 0.1, z + 0.5); m.receiveShadow = true; S.scene.add(m); return { x: x + 0.5, z: z + 0.5, mesh: m, tower: null }; });

// ---------------------------------------------------------------- towers
const TOWERS = {
  cannon: { name: 'مدفع', price: 50, color: '#8A6440', top: '#3A3C40', range: 9, rate: 0.9, dmg: 4, splash: 0, slow: 0, desc: 'قوي وسريع' },
  ice: { name: 'تلج', price: 70, color: '#DDEFF8', top: '#3DA5FF', range: 8, rate: 1.1, dmg: 1.5, splash: 0, slow: 0.5, desc: 'بيبطّئهن' },
  bomb: { name: 'قنبلة', price: 100, color: '#55585F', top: '#FF7A33', range: 10, rate: 2.2, dmg: 6, splash: 2.6, slow: 0, desc: 'بتضرب كذا واحد' },
};
const upPrice = t => Math.round(TOWERS[t.kind].price * 0.8 * t.level);
function buildTower(pad, kind) {
  const k = TOWERS[kind], g = new THREE.Group(), mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
  const base = new THREE.Mesh(new THREE.BoxGeometry(1.8, 2.2, 1.8), mat(k.color)); base.position.y = 1.1; g.add(base);
  const head = new THREE.Group(); head.position.y = 2.6; g.add(head);
  const hb = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.9, 1.4), mat(k.top)); head.add(hb);
  const barrel = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.4, 1.3), mat('#2B2E33')); barrel.position.z = 0.8; head.add(barrel);
  g.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
  g.position.set(pad.x, G, pad.z); S.scene.add(g);
  pad.tower = { kind, level: 1, cool: 0, g, head, stars: [] }; pad.mesh.visible = false;
}
function upgrade(pad) {
  const t = pad.tower; t.level++; const s = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.35, 0.35), new THREE.MeshBasicMaterial({ color: '#E8B53A' }));
  s.position.set(-0.6 + (t.level - 2) * 0.6, 3.3, 0); t.g.add(s); t.g.scale.setScalar(1 + (t.level - 1) * 0.08);
}
const stat = (t, key) => TOWERS[t.kind][key] * (key === 'dmg' ? 1 + (t.level - 1) * 0.6 : key === 'range' ? 1 + (t.level - 1) * 0.12 : key === 'rate' ? 1 / (1 + (t.level - 1) * 0.25) : 1);

// ---------------------------------------------------------------- robots
const KINDS = {
  bot: { hp: 6, speed: 2.6, size: 0.9, color: '#9AA1A8', coins: 5 },
  fast: { hp: 4, speed: 4.4, size: 0.7, color: '#E8B53A', coins: 6 },
  tank: { hp: 26, speed: 1.6, size: 1.4, color: '#5F7347', coins: 15 },
  boss: { hp: 140, speed: 1.2, size: 2.2, color: '#6A3D8A', coins: 80 },
};
const route = PATH.map(([x, z]) => new THREE.Vector3(x + 0.5, G, z + 0.5));
const segLen = route.slice(1).map((p, i) => p.distanceTo(route[i])), total = segLen.reduce((a, b) => a + b, 0);
function along(d) { for (let i = 0; i < segLen.length; i++) { if (d <= segLen[i]) return route[i].clone().lerp(route[i + 1], d / segLen[i]); d -= segLen[i]; } return route[route.length - 1].clone(); }
let robots = [], shots = [], bits = [];
function makeRobot(kind, hpMul) {
  const k = KINDS[kind], g = new THREE.Group(), s = k.size;
  const body = new THREE.Mesh(new THREE.BoxGeometry(s, s, s), new THREE.MeshStandardMaterial({ color: k.color, roughness: 0.5 })); body.position.y = s / 2 + 0.25; body.castShadow = true; g.add(body);
  const eye = new THREE.MeshBasicMaterial({ color: '#3FE0C5' });
  for (const x of [-0.2, 0.2]) { const e = new THREE.Mesh(new THREE.BoxGeometry(s * 0.18, s * 0.18, 0.05), eye); e.position.set(x * s, s * 0.62 + 0.25, s / 2 + 0.03); g.add(e); }
  for (const x of [-0.3, 0.3]) { const f = new THREE.Mesh(new THREE.BoxGeometry(s * 0.25, 0.3, s * 0.3), new THREE.MeshStandardMaterial({ color: '#2B2E33' })); f.position.set(x * s, 0.15, 0); g.add(f); }
  if (kind === 'boss') { const c = new THREE.Mesh(new THREE.BoxGeometry(s * 0.7, 0.3, s * 0.7), new THREE.MeshStandardMaterial({ color: '#E8B53A' })); c.position.y = s + 0.4; g.add(c); }
  const bar = new THREE.Mesh(new THREE.PlaneGeometry(s * 1.1, 0.12), new THREE.MeshBasicMaterial({ color: '#4BD37B', side: THREE.DoubleSide })); bar.position.y = s + 0.65; g.add(bar);
  S.scene.add(g);
  const r = { kind, g, body, bar, hp: k.hp * hpMul, max: k.hp * hpMul, d: 0, speed: k.speed, slowT: 0, coins: k.coins, size: s, pos: new THREE.Vector3(), bob: Math.random() * 6 };
  robots.push(r); return r;
}
function pop(r, reached) {
  S.scene.remove(r.g); robots = robots.filter(x => x !== r);
  if (reached) return;
  coins += r.coins; if (!S.test) sfx.poof(0.5);
  for (let i = 0; i < 6; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 0.25), new THREE.MeshStandardMaterial({ color: KINDS[r.kind].color })); m.position.copy(r.pos).add(new THREE.Vector3(0, r.size / 2 + 0.3, 0)); S.scene.add(m);
    bits.push({ m, v: new THREE.Vector3((Math.random() - 0.5) * 5, 3 + Math.random() * 4, (Math.random() - 0.5) * 5), t: 1.2 }); }
}

// ---------------------------------------------------------------- waves
function waveList(n) {           // which robots come in wave n (1..20)
  const L = [], hpMul = 1 + (n - 1) * 0.3 + (n - 1) * (n - 1) * 0.014;
  const count = 6 + n * 2;
  for (let i = 0; i < count; i++) L.push([n >= 3 && i % 3 === 2 ? 'fast' : n >= 5 && i % 5 === 4 ? 'tank' : 'bot', 0.9 - Math.min(0.5, n * 0.02)]);
  if (n % 5 === 0) L.push(['boss', 2]);
  return { L, hpMul };
}
let wave = 0, lives = LIVES, coins = 120, queue = [], spawnT = 0, hpMul = 1, between = 12, state = 'build', won = false;
function startWave() {
  if (state !== 'build') return; wave++; const wl = waveList(wave); queue = wl.L; hpMul = wl.hpMul; spawnT = 0; state = 'wave';
  S.big('الموجة ' + wave, wave % 5 === 0 ? 'في روبوت كبير جاي!' : '', 1.8); if (!S.test) sfx.alarm();
}
$('wavebtn').onclick = () => startWave();

// ---------------------------------------------------------------- you: walk to a pad to build or improve
const me = S.player = S.addUnit({ name: profile.name, speed: 8 });
me.pos.set(32.5, G + 0.01, 76); me.yaw = Math.PI; S.cam.yaw = Math.PI; S.cam.dist = 11; S.cam.pitch = 0.75;
let nearPad = null;
function menuFor(pad) {
  const m = $('tmenu');
  if (!pad.tower) m.innerHTML = `<h3>شو بدك تبني؟</h3>` + Object.entries(TOWERS).map(([k, t]) => `<button class="bt ${coins >= t.price ? 'pri' : ''}" data-k="${k}" ${coins >= t.price ? '' : 'disabled'}>${t.name} · ${t.price} 🪙<small>${t.desc}</small></button>`).join('') + `<button class="bt" data-k="">رجوع</button>`;
  else { const t = pad.tower, p = upPrice(t); m.innerHTML = `<h3>${TOWERS[t.kind].name} · مستوى ${t.level}</h3>` + (t.level < 4 ? `<button class="bt ${coins >= p ? 'pri' : ''}" data-up ${coins >= p ? '' : 'disabled'}>طوّرو · ${p} 🪙<small>أقوى وأبعد</small></button>` : '<p>وصل لأعلى مستوى</p>') + `<button class="bt" data-sell>بيعو · ${Math.round(TOWERS[t.kind].price * 0.5 * t.level)} 🪙</button><button class="bt" data-k="">رجوع</button>`; }
  m.hidden = false; S.paused = false; m.dataset.pad = pads.indexOf(pad);
}
$('tmenu').onclick = e => {
  const b = e.target.closest('button'); if (!b || b.disabled) return; const pad = pads[+$('tmenu').dataset.pad];
  if (b.dataset.k) { const t = TOWERS[b.dataset.k]; if (coins >= t.price) { coins -= t.price; buildTower(pad, b.dataset.k); if (!S.test) sfx.place(); } }
  else if ('up' in b.dataset) { const p = upPrice(pad.tower); if (coins >= p) { coins -= p; upgrade(pad); if (!S.test) sfx.ui(); } }
  else if ('sell' in b.dataset) { coins += Math.round(TOWERS[pad.tower.kind].price * 0.5 * pad.tower.level); S.scene.remove(pad.tower.g); pad.tower = null; pad.mesh.visible = true; }
  $('tmenu').hidden = true;
};
const gems = n => { profile.gems += n; save(profile); sync(profile).catch(() => {}); };

// ---------------------------------------------------------------- every frame
const tmp = new THREE.Vector3();
S.onFrame(dt => {
  if (state === 'over') return;
  // pads near you
  let np = null; for (const p of pads) if (Math.hypot(p.x - me.pos.x, p.z - me.pos.z) < 2.4) np = p;
  if (np !== nearPad) { nearPad = np; S.setAction(np ? (np.tower ? 'طوّر' : 'ابنِ برج') : '', np ? () => menuFor(np) : null); if (!np) $('tmenu').hidden = true; }
  // between waves
  if (state === 'build') { between -= dt; if (between <= 0) startWave(); }
  if (state === 'wave') {
    spawnT -= dt; if (queue.length && spawnT <= 0) { const [k, gap] = queue.shift(); makeRobot(k, hpMul); spawnT = gap; }
    if (!queue.length && !robots.length) {
      state = 'build'; between = 15; gems(2);
      if (wave >= WAVES) return finish(true);
      S.big('خلصت الموجة ' + wave, '+2 💎 · جهّز أبراجك', 2); coins += 20 + wave * 3;
    }
  }
  // robots walk the road
  for (const r of [...robots]) {
    r.slowT = Math.max(0, r.slowT - dt);
    r.d += r.speed * (r.slowT > 0 ? 0.5 : 1) * dt; if (r.d >= total) { lives -= r.kind === 'boss' ? 5 : 1; pop(r, true); if (!S.test) sfx.hurt(); S.toast('وصل روبوت للقلعة!'); if (lives <= 0) return finish(false); continue; }
    const p = along(r.d), q = along(r.d + 0.5); r.pos.copy(p); r.bob += dt * 10;
    r.g.position.set(p.x, p.y + Math.abs(Math.sin(r.bob)) * 0.12, p.z); r.g.rotation.y = Math.atan2(q.x - p.x, q.z - p.z);
    r.bar.scale.x = Math.max(0.01, r.hp / r.max); r.bar.position.x = -(1 - r.bar.scale.x) * r.size * 0.55; r.bar.lookAt(S.camera.position);
    r.body.material.emissive?.set(r.slowT > 0 ? '#1A4A8A' : '#000000');
  }
  // towers aim and shoot
  for (const p of pads) { const t = p.tower; if (!t) continue; t.cool -= dt;
    let best = null, bd = -1; const rg = stat(t, 'range');
    for (const r of robots) if (Math.hypot(r.pos.x - p.x, r.pos.z - p.z) < rg && r.d > bd) { bd = r.d; best = r; }
    if (!best) continue;
    t.head.rotation.y += (Math.atan2(best.pos.x - p.x, best.pos.z - p.z) - t.head.rotation.y) * Math.min(1, dt * 12);
    if (t.cool <= 0) { t.cool = stat(t, 'rate');
      const k = TOWERS[t.kind], m = new THREE.Mesh(new THREE.SphereGeometry(t.kind === 'bomb' ? 0.35 : 0.2, 8, 6), new THREE.MeshBasicMaterial({ color: k.top }));
      m.position.set(p.x, G + 2.7 * t.g.scale.y, p.z); S.scene.add(m); shots.push({ m, target: best, dmg: stat(t, 'dmg'), splash: k.splash, slow: k.slow, speed: 18 });
      if (!S.test) sfx.shot(0.25); }
  }
  for (const s of [...shots]) {
    const to = tmp.copy(s.target.pos).add(new THREE.Vector3(0, s.target.size / 2 + 0.25, 0)), d = to.clone().sub(s.m.position), L = d.length();
    if (L < 0.4 || !robots.includes(s.target)) {
      if (robots.includes(s.target)) for (const r of [...robots]) if (r === s.target || (s.splash && r.pos.distanceTo(s.target.pos) < s.splash)) { r.hp -= s.dmg; if (s.slow) r.slowT = 1.6; if (r.hp <= 0) pop(r); }
      S.scene.remove(s.m); s.m.geometry.dispose(); shots = shots.filter(x => x !== s); continue;
    }
    s.m.position.addScaledVector(d, Math.min(1, s.speed * dt / L));
  }
  for (const b of [...bits]) { b.t -= dt; b.v.y -= 20 * dt; b.m.position.addScaledVector(b.v, dt); b.m.rotation.x += dt * 5; if (b.m.position.y < G) { b.m.position.y = G; b.v.set(0, 0, 0); } if (b.t <= 0) { S.scene.remove(b.m); bits = bits.filter(x => x !== b); } }
  hud();
});
function hud() {
  S.setTop(`<div class="p">الموجة <span class="num">${wave}</span><span style="opacity:.6">/${WAVES}</span></div><div class="p">❤️ <span class="num">${lives}</span></div><div class="p">🪙 <span class="num">${coins}</span></div>`);
  $('wavebtn').hidden = state !== 'build'; $('wavebtn').textContent = `ابعت الموجة ${wave + 1} هلّق (${Math.ceil(between)})`;
}
function finish(win) {
  state = 'over'; won = win; me.frozen = true; hud(); if (!S.test) win ? sfx.win() : sfx.lose();
  const prize = win ? 60 : 0; if (prize) gems(prize);
  profile.defend = { best: Math.max(profile.defend?.best || 0, win ? WAVES : wave - 1), wins: (profile.defend?.wins || 0) + (win ? 1 : 0) }; save(profile);
  $('endt').textContent = win ? 'القلعة صمدت! 🏰' : 'وقعت القلعة';
  $('endp').innerHTML = win ? `صدّيت الـ${WAVES} موجة!<br>ربحت <b>${prize + WAVES * 2} 💎</b> بهالجولة` : `وصلت للموجة ${wave}. جرّب تحط أبراج تلج بأول الطريق.`;
  setTimeout(() => { $('end').hidden = false; }, 800);
}
S.big('دافع عن قلعتك', 'روح عالدواير اللمّاعة وابنِ أبراج', 3);
window.__def = { S, me, pads, get robots() { return robots; }, startWave, buildTower, upgrade, get coins() { return coins; }, set coins(v) { coins = v; }, get wave() { return wave; }, get lives() { return lives; }, get state() { return state; } };
hud(); S.start();
