// Build your factory: press the big button to make the first cubes, sell them at the furnace, then walk
// onto the price pads to buy droppers, boosters and decorations. Progress is kept on the device.
import { createShell, THREE, VoxelWorld, B, sfx, profile } from '../fun/shell.js';
import { save, sync } from '../../core/profile.js';

const S = createShell({ sky: 'day', ground: '#5E9A45', groundY: 2.97 });
const $ = id => document.getElementById(id);
const W = 48, D = 50, G = 3, BELT_Y = G + 0.4, BELT_X = 24, BELT_Z0 = 7, BELT_Z1 = 40, SPEED = 2.4;

// ---------------------------------------------------------------- the empty plot
const w = new VoxelWorld(W, 16, D);
w.fill(0, 0, 0, W - 1, 1, D - 1, B.DIRT); w.fill(0, 2, 0, W - 1, 2, D - 1, B.GRASS);
w.fill(12, 2, 2, 36, 2, 46, B.CONC2);                     // the factory floor
w.fill(13, 2, 3, 35, 2, 45, B.CONC);
S.setWorld(w);
const mat = c => new THREE.MeshStandardMaterial({ color: c, roughness: 0.6 });
const box = (sx, sy, sz, c, x, y, z, parent = S.scene) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat(c)); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m; };

// the belt (always there) and the furnace that buys the cubes
const belt = S.addPlatform([2, 0.4, BELT_Z1 - BELT_Z0], [BELT_X, G + 0.2, (BELT_Z0 + BELT_Z1) / 2], '#2B2E33');
const stripes = []; for (let z = BELT_Z0; z < BELT_Z1; z += 1) stripes.push(box(1.9, 0.05, 0.15, '#55585F', BELT_X, BELT_Y + 0.03, z));
const furnace = new THREE.Group(); furnace.position.set(BELT_X, G, BELT_Z1 + 1.5); S.scene.add(furnace);
box(5, 3.4, 3, '#55585F', 0, 1.7, 0, furnace); box(5.4, 0.4, 3.4, '#3A3C40', 0, 3.6, 0, furnace); box(1, 2, 1, '#3A3C40', 1.6, 4.6, 0.6, furnace);
const glow = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.4, 0.1), new THREE.MeshBasicMaterial({ color: '#FF7A33' })); glow.position.set(0, 1.1, -1.52); furnace.add(glow);
S.addPlatform([5, 3.4, 3], [BELT_X, G + 1.7, BELT_Z1 + 1.5], '#55585F').mesh.visible = false;
// the big button that makes one cube each press
const btn = new THREE.Group(); btn.position.set(BELT_X - 3.5, G, BELT_Z0 + 1); S.scene.add(btn);
box(1.6, 0.9, 1.6, '#3A3C40', 0, 0.45, 0, btn); const cap = box(1.1, 0.35, 1.1, '#3FE0C5', 0, 1.05, 0, btn);

// ---------------------------------------------------------------- what you can buy, in order
const L = 21, R = 27;
const ITEMS = [
  { kind: 'drop', side: L, z: 11, value: 1, price: 10, name: 'آلة صغيرة' },
  { kind: 'drop', side: R, z: 11, value: 2, price: 30, name: 'آلة صغيرة' },
  { kind: 'drop', side: L, z: 15, value: 3, price: 80, name: 'آلة' },
  { kind: 'drop', side: R, z: 15, value: 5, price: 160, name: 'آلة' },
  { kind: 'boost', z: 25, mul: 2, price: 300, name: 'مضاعِف ×2', color: '#3DA5FF' },
  { kind: 'drop', side: L, z: 19, value: 8, price: 420, name: 'آلة كبيرة' },
  { kind: 'drop', side: R, z: 19, value: 12, price: 650, name: 'آلة كبيرة' },
  { kind: 'fence', price: 800, name: 'سور', pad: [17, 5] },
  { kind: 'drop', side: L, z: 23, value: 18, price: 1000, name: 'آلة كبيرة' },
  { kind: 'drop', side: R, z: 23, value: 26, price: 1500, name: 'آلة كبيرة' },
  { kind: 'boost', z: 36, mul: 3, price: 2500, name: 'مضاعِف ×3', color: '#E8B53A' },
  { kind: 'lamps', price: 3000, name: 'أضواء', pad: [31, 5] },
  { kind: 'drop', side: L, z: 29, value: 38, price: 5000, name: 'آلة عملاقة' },
  { kind: 'drop', side: R, z: 29, value: 55, price: 8000, name: 'آلة عملاقة' },
  { kind: 'roof', price: 20000, name: 'سقف ولافتة', pad: [17, 44] },
  { kind: 'drop', side: L, z: 33, value: 80, price: 35000, name: 'آلة دهبية' },
  { kind: 'drop', side: R, z: 33, value: 120, price: 60000, name: 'آلة دهبية' },
  { kind: 'statue', price: 150000, name: 'تمثال المصنع', pad: [31, 44] },
];
for (const it of ITEMS) if (!it.pad) it.pad = it.kind === 'drop' ? [it.side === L ? 17.5 : 30.5, it.z] : [17.5, it.z];

const st = profile.factory || (profile.factory = { own: 0, cash: 0, made: 0 });
let cash = st.cash, own = 0, cubes = [], droppers = [], boosts = [];
const DROP_COLORS = ['#9AA1A8', '#9AA1A8', '#C9A27A', '#C9A27A', '#7FD1E8', '#7FD1E8', '#8AE07A', '#8AE07A', '#E87AB8', '#E87AB8', '#E8B53A', '#E8B53A'];

function addItem(it, anim) {
  const g = new THREE.Group(); S.scene.add(g); it.g = g;
  if (it.kind === 'drop') {
    const toBelt = it.side === L ? 1 : -1, n = droppers.length, c = DROP_COLORS[n] || '#E8B53A';
    g.position.set(it.side, G, it.z);
    box(1.4, 3.6, 1.4, '#55585F', 0, 1.8, 0, g); box(1.6, 0.3, 1.6, c, 0, 3.75, 0, g);
    box(3.2, 0.6, 1, '#3A3C40', toBelt * 1.6, 4.4, 0, g);
    const hop = box(1.2, 0.9, 1.2, c, toBelt * 3, 4.1, 0, g); box(0.6, 0.5, 0.6, '#2B2E33', toBelt * 3, 3.5, 0, g);
    S.addPlatform([1.4, 3.6, 1.4], [it.side, G + 1.8, it.z], '#555').mesh.visible = false;
    droppers.push({ it, t: Math.random() * 2, hop, color: c });
  } else if (it.kind === 'boost') {
    g.position.set(BELT_X, G, it.z);
    for (const x of [-1.6, 1.6]) box(0.5, 3, 0.5, '#3A3C40', x, 1.5, 0, g);
    box(3.7, 0.5, 0.6, '#3A3C40', 0, 3.2, 0, g);
    const ring = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.2, 0.15), new THREE.MeshBasicMaterial({ color: it.color, transparent: true, opacity: 0.35 })); ring.position.y = 1.5; g.add(ring);
    boosts.push({ it, ring });
  } else if (it.kind === 'fence') {
    for (let x = 12; x <= 36; x += 2) for (const z of [2, 46]) if (Math.abs(x - 24) > 3 || z === 46) box(0.3, 1.4, 2, '#C9A27A', x, G + 0.7, z, g).rotation.y = Math.PI / 2;
    for (let z = 2; z <= 46; z += 2) for (const x of [12, 36]) box(0.3, 1.4, 2, '#C9A27A', x, G + 0.7, z, g);
    for (let x = 12; x <= 36; x += 2) for (const z of [2, 46]) if (Math.abs(x - 24) > 3 || z === 46) box(0.4, 1.8, 0.4, '#8A6440', x, G + 0.9, z, g);
    for (let z = 2; z <= 46; z += 2) for (const x of [12, 36]) box(0.4, 1.8, 0.4, '#8A6440', x, G + 0.9, z, g);
  } else if (it.kind === 'lamps') {
    for (const [x, z] of [[14, 6], [34, 6], [14, 24], [34, 24], [14, 42], [34, 42]]) { box(0.3, 4, 0.3, '#3A3C40', x, G + 2, z, g); const l = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.5, 0.8), new THREE.MeshBasicMaterial({ color: '#FFE9A8' })); l.position.set(x, G + 4.2, z); g.add(l); }
  } else if (it.kind === 'roof') {
    for (const [x, z] of [[13, 3], [35, 3], [13, 45], [35, 45], [13, 24], [35, 24]]) box(0.6, 8, 0.6, '#55585F', x, G + 4, z, g);
    box(23, 0.4, 43, '#3DA5FF', 24, G + 8.2, 24, g).material.transparent = true; g.children.at(-1).material.opacity = 0.35;
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(10, 2.2), new THREE.MeshBasicMaterial({ map: signTex(), transparent: true })); sign.position.set(24, G + 9.8, 2.6); sign.rotation.y = Math.PI; g.add(sign);
  } else if (it.kind === 'statue') {
    g.position.set(24, G, -1.5);
    box(3, 1, 3, '#E8E2D4', 0, 0.5, 0, g); box(1.2, 2, 0.8, '#E8B53A', 0, 2, 0, g); box(0.9, 0.9, 0.9, '#E8B53A', 0, 3.45, 0, g);
    box(0.4, 1.6, 0.4, '#E8B53A', -0.8, 2.6, 0, g).rotation.z = 0.5; box(0.4, 1.6, 0.4, '#E8B53A', 0.8, 2.6, 0, g).rotation.z = -0.5;
    box(1.2, 0.4, 0.4, '#E8B53A', 0, 3.2, 0.3, g);
  }
  if (anim) { g.scale.setScalar(0.01); popIns.push({ g, t: 0 }); }
}
function signTex() {
  const c = document.createElement('canvas'); c.width = 512; c.height = 112; const x = c.getContext('2d');
  x.fillStyle = '#10162B'; x.beginPath(); x.roundRect(4, 4, 504, 104, 22); x.fill();
  x.fillStyle = '#E8B53A'; x.font = '900 62px Cairo, system-ui'; x.textAlign = 'center'; x.textBaseline = 'middle';
  x.fillText('مصنع ' + (profile.name || 'Roptr'), 256, 60);
  return new THREE.CanvasTexture(c);
}
let popIns = [];

// ---------------------------------------------------------------- price pads
const padMat = new THREE.MeshStandardMaterial({ color: '#4BD37B', roughness: 0.5, emissive: '#1F6A3A', emissiveIntensity: 0.4 });
const padMatNo = new THREE.MeshStandardMaterial({ color: '#C44E4E', roughness: 0.5, emissive: '#5A1F1F', emissiveIntensity: 0.3 });
const pads = [];
function showPads() {
  for (const p of pads) { S.scene.remove(p.mesh); p.tag.remove(); } pads.length = 0;
  for (let i = own; i < Math.min(ITEMS.length, own + 2); i++) {
    const it = ITEMS[i], m = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.15, 20), padMat); m.position.set(it.pad[0], G + 0.08, it.pad[1]); S.scene.add(m);
    const tag = document.createElement('div'); tag.className = 'tag ptag'; $('tags').append(tag);
    pads.push({ i, it, mesh: m, tag });
  }
}
const fmt = n => n >= 1e6 ? (n / 1e6).toFixed(1) + 'M' : n >= 1e4 ? Math.round(n / 1e3) + 'K' : String(Math.floor(n));
const gems = n => { profile.gems += n; save(profile); sync(profile).catch(() => {}); };
function buy(i) {
  const it = ITEMS[i]; cash -= it.price; own = i + 1; addItem(it, true); if (!S.test) sfx.place();
  S.toast('اشتريت ' + it.name + ' · +1 💎'); profile.gems += 1;
  if (it.kind === 'statue') { gems(50); S.big('المصنع كامل! 🏭', '+50 💎 · ضلّ اجمع مصاري', 3); if (!S.test) sfx.win(); }
  keep(); showPads();
}
function keep() { st.own = own; st.cash = Math.floor(cash); save(profile); }

// ---------------------------------------------------------------- cubes on the belt
const cubeGeo = new THREE.BoxGeometry(0.55, 0.55, 0.55);
const cubeMats = {};
const cubeMat = c => cubeMats[c] || (cubeMats[c] = new THREE.MeshStandardMaterial({ color: c, roughness: 0.4 }));
function spawnCube(x, y, z, value, color) {
  if (cubes.length > 160) return;
  const m = new THREE.Mesh(cubeGeo, cubeMat(color)); m.castShadow = true; m.position.set(x, y, z); S.scene.add(m);
  cubes.push({ m, value, vy: 0, done: new Set() });
}
function press() { spawnCube(BELT_X, BELT_Y + 2, BELT_Z0 + 0.6, 1, '#EDEAE3'); cap.position.y = 0.8; if (!S.test) sfx.ui(); }

// ---------------------------------------------------------------- you
const me = S.player = S.addUnit({ name: profile.name, speed: 8 });
me.pos.set(24.5, G + 0.01, 3.5); S.cam.yaw = 0; me.yaw = 0; S.cam.dist = 11; S.cam.pitch = 0.6;
for (let i = 0; i < Math.min(st.own, ITEMS.length); i++) { addItem(ITEMS[i], false); own = i + 1; }
showPads();

let saveT = 5, nearBtn = false, poorT = 0, earned = 0;
const tv = new THREE.Vector3();
S.onFrame(dt => {
  // the button
  const nb = Math.hypot(me.pos.x - btn.position.x, me.pos.z - btn.position.z) < 2.2;
  if (nb !== nearBtn) { nearBtn = nb; S.setAction(nb ? 'اكبس' : '', nb ? press : null); }
  cap.position.y += (1.05 - cap.position.y) * Math.min(1, dt * 10);
  // machines drop cubes
  for (const d of droppers) { d.t -= dt; if (d.t <= 0) { d.t = 2; spawnCube(BELT_X, BELT_Y + 1.9, d.it.z, d.it.value, d.color); d.hop.scale.y = 0.7; } d.hop.scale.y += (1 - d.hop.scale.y) * Math.min(1, dt * 8); }
  for (const b of boosts) b.ring.material.opacity = 0.25 + Math.sin(S.time * 4) * 0.1;
  // cubes fall onto the belt and ride to the furnace
  for (let i = cubes.length - 1; i >= 0; i--) { const c = cubes[i], p = c.m.position;
    if (p.y > BELT_Y + 0.28) { c.vy -= 25 * dt; p.y = Math.max(BELT_Y + 0.28, p.y + c.vy * dt); continue; }
    p.z += SPEED * dt; p.x += (BELT_X - p.x) * Math.min(1, dt * 4);
    for (const b of boosts) if (!c.done.has(b) && p.z > b.it.z) { c.done.add(b); c.value *= b.it.mul; c.m.material = cubeMat(b.it.color); }
    if (p.z > BELT_Z1 + 0.3) { cash += c.value; earned += c.value; st.made = (st.made || 0) + 1; S.scene.remove(c.m); cubes.splice(i, 1); }
  }
  for (const s of stripes) { s.position.z += SPEED * dt; if (s.position.z > BELT_Z1 - 0.1) s.position.z -= BELT_Z1 - BELT_Z0; }
  glow.material.color.setHSL(0.06, 1, 0.55 + Math.sin(S.time * 6) * 0.08);
  for (const a of [...popIns]) { a.t = Math.min(1, a.t + dt * 2.5); const k = a.t - 1; a.g.scale.setScalar(1 + 2.7 * k * k * k + 1.7 * k * k); if (a.t >= 1) popIns = popIns.filter(x => x !== a); }
  // the price pads: stand on one to buy
  poorT -= dt;
  for (const p of pads) {
    const ok = cash >= p.it.price; p.mesh.material = ok ? padMat : padMatNo;
    tv.set(p.it.pad[0], G + 1.3, p.it.pad[1]).project(S.camera);
    const on = tv.z < 1 && S.camera.position.distanceTo(p.mesh.position) < 34; p.tag.style.display = on ? '' : 'none';
    if (on) { p.tag.style.transform = `translate(${(tv.x + 1) / 2 * innerWidth}px,${(1 - tv.y) / 2 * innerHeight}px) translate(-50%,-100%)`; p.tag.innerHTML = `${p.it.name}<b class="${ok ? 'ok' : ''}">${fmt(p.it.price)} 🪙</b>`; }
    if (Math.hypot(me.pos.x - p.it.pad[0], me.pos.z - p.it.pad[1]) < 1 && me.onGround) {
      if (ok && p.i === own) { buy(p.i); break; }
      else if (!ok && poorT <= 0) { poorT = 2.5; S.toast(`بدك ${fmt(p.it.price - cash)} 🪙 كمان`); }
      else if (ok && p.i !== own && poorT <= 0) { poorT = 2.5; S.toast('اشتري اللي قبلها أول'); }
    }
  }
  if ((saveT -= dt) <= 0) { saveT = 5; keep(); }
  hud();
});
let lastHud = '';
function hud() {
  const perSec = droppers.reduce((a, d) => a + d.it.value / 2, 0) * boosts.reduce((a, b) => a * b.it.mul, 1);
  const h = `<div class="p">🪙 <span class="num">${fmt(cash)}</span></div><div class="p">بالثانية <span class="num">${fmt(perSec)}</span></div><div class="p">🏭 <span class="num">${own}</span><span style="opacity:.6">/${ITEMS.length}</span></div>`;
  if (h !== lastHud) { lastHud = h; S.setTop(h); }
}
addEventListener('visibilitychange', () => { if (document.hidden) keep(); });
addEventListener('pagehide', keep);
$('reset').onclick = () => { if (!confirm('بدك تهدّ المصنع وتبلّش من الصفر؟')) return; profile.factory = { own: 0, cash: 0, made: 0 }; save(profile); location.reload(); };

S.big('ابنِ مصنعك', own ? 'أهلا رجعت! كمّل شغلك' : 'اكبس الزر الفيروزي لتعمل أول مكعبات', 3);
window.__fac = { S, me, ITEMS, buy, press, get cash() { return cash; }, set cash(v) { cash = v; }, get own() { return own; }, get cubes() { return cubes; }, pads };
hud(); S.start();
