// Block War: the playable round. One local player + bots, 5 v 5, on a fully breakable block map.
// Everything here runs on the phone for now; when the game server is ready the server will own
// positions, hits and scores, and this file will only draw and send input.
import * as THREE from '../../lib/three.module.min.js';
import { soldier, tool, jeep, heli } from '../../engine/parts.js';
import { VoxelWorld, B, COLOR } from './voxel.js';
import { MAPS, MAP_LIST, getMap, userWorlds } from './maps.js';
import { decode as decodeWorld } from '../../core/worldcode.js';
import { openReport, WARN_ICON } from '../../core/report.js';
const isUser = id => /^u\d{1,7}$/.test(String(id));
const validMap = id => MAP_LIST.some(m => m.id === id) || isUser(id);
// a world a player built: name, look and blocks come from our server, once per round
async function fetchWorld(id) {
  if (userWorlds.has(id)) return true;
  try { const r = await fetch('/api/worlds/' + id.slice(1), { headers: accToken() ? { Authorization: 'Bearer ' + accToken() } : {} }); if (!r.ok) return false; const w = await r.json(), d = decodeWorld(w.data); if (!d) return false; userWorlds.set(id, { name: w.name, theme: w.theme, d, saved: w.saved }); return true; } catch (e) { return false; }
}
const mapInfo = id => MAP_LIST.find(m => m.id === id) || (isUser(id) ? { id, name: userWorlds.get(id)?.name || 'عالم لاعب', desc: 'من بناء اللاعبين', user: true } : null);
import { sfx, unlock, setVolume, music, musicVolume } from './audio.js';
import { load, save, addXp, recordRound, sync, token as accToken } from '../../core/profile.js';
import { WEAPONS, ORDER, stats } from './weapons.js';
import { GUNS, gunPack } from '../../core/catalog.js';
import { useKeys, usePad, canon, openControls } from '../../core/controls.js';
import { makeVoice } from '../../core/voice.js';

const Q = new URLSearchParams(location.search);
const TEST = Q.has('test');
if (Q.has('clean')) document.documentElement.classList.add('clean');                 // bots drive the player too (for automatic checks / screenshots)
const $ = id => document.getElementById(id);
const TEAM = { A: '#FF7A33', B: '#3DA5FF' };
// colours are relative: your team is always orange on your screen, the other team blue
const ME = () => myTeam, OTHER = () => ME() === 'A' ? 'B' : 'A';
const tc = t => t === ME() ? TEAM.A : TEAM.B, cl = t => t === ME() ? 'a' : 'b';
const TEAM_SIZE = 5, WIN_SCORE = 30, ROUND_TIME = 360, ZONE_EVERY = 8, RESPAWN = 4;
const SCALE = 0.78, HEIGHT = 1.85, CROUCH_H = 1.3, RADIUS = 0.32, EYE = 1.62;
const NAMES = ['سامر', 'ليث', 'ماهر', 'نور', 'جود', 'رامي', 'كرم', 'زين', 'باسل', 'هادي', 'تيم', 'يزن', 'ريم', 'عمر', 'آدم', 'خالد', 'سيف', 'لين', 'مجد', 'فرح'];
const SKINS = ['#C99472', '#A8775A', '#D9A882', '#B88462', '#8C5E44', '#E0B794'];
const SUITS = [['#55604A', '#34402F'], ['#4A4F57', '#2E3238'], ['#6B5E48', '#3E3629'], ['#3F4A52', '#283036'], ['#5A5148', '#3A342E']];
const CHAT = ['يلا عالنقطة!', 'غطّوني', 'في واحد فوق', 'ابنوا حيط هون', 'انتبهوا ورا', 'تمام', 'شكراً', 'لعبة حلوة'];
const GENBG = { city: 'linear-gradient(160deg,#6FA8DC,#B9B4AA 60%,#46484E)', industry: 'linear-gradient(160deg,#3B4A6B,#B4532F 60%,#2B2E33)', desert: 'linear-gradient(160deg,#7FB0D8,#E6CFA0 55%,#B07A44)', winter: 'linear-gradient(160deg,#9CC3E6,#F2F2EE 55%,#6E747E)', forest: 'linear-gradient(160deg,#7FB0D8,#6FA24F 55%,#4E8A3A)', ruins: 'linear-gradient(160deg,#5C5A6E,#9C978E 55%,#8A6A48)', beach: 'linear-gradient(160deg,#7FC4E8,#D9B98A 55%,#2F6F8F)', mountain: 'linear-gradient(160deg,#9CC3E6,#6FA24F 55%,#9C978E)' };
const ZONE_NAME = { dock: 'المستودع', towers: 'الساحة', valley: 'الجسر', resort: 'المسبح', refinery: 'المضخّات', airfield: 'برج المراقبة', souk: 'القاعة', station: 'الرصيف', farm: 'الحظيرة', site: 'البرج', quarry: 'الكسّارة', stadium: 'دائرة النص' };
const THUMB = { dock: 'war-dock.png', towers: 'war-towers.png', valley: 'war-valley.png', resort: 'war-resort.png', refinery: 'war-refinery.png', airfield: 'war-airfield.png', souk: 'war-souk.png', station: 'war-station.png', farm: 'war-farm.png', site: 'war-site.png', quarry: 'war-quarry.png', stadium: 'war-stadium.png' };


// ------------------------------------------------------------------ renderer, scene, camera
const canvas = $('c');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
renderer.setPixelRatio(Math.min(devicePixelRatio, TEST ? 2 : 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, 1, 0.1, 400);
const hemi = new THREE.HemisphereLight('#DDEBFF', '#6B6455', 1.4); scene.add(hemi);
const sun = new THREE.DirectionalLight('#FFF3E2', 2.8); sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
Object.assign(sun.shadow.camera, { left: -42, right: 42, top: 42, bottom: -42, near: 1, far: 220 });
scene.add(sun, sun.target);
const fill = new THREE.DirectionalLight('#7F95B8', 0.45); scene.add(fill);
function resize() {
  const w = innerWidth, h = innerHeight; renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();

const SKY = {
  day: { top: '#5E9BD6', mid: '#A9CBEA', hor: '#DCE8F0', fog: '#CFE0EC', sun: '#FFF3E2', si: 2.8, hemi: ['#DDEBFF', '#6B6455', 1.4], dir: [-55, 70, 30] },
  dusk: { top: '#2E3A5C', mid: '#8A7A92', hor: '#F0A877', fog: '#C9A48C', sun: '#FFC08A', si: 2.6, hemi: ['#C8C4E0', '#5A4C46', 1.35], dir: [-80, 34, 40] },
  morning: { top: '#6FA6D8', mid: '#B8D4E8', hor: '#F2E6CF', fog: '#E1E3DA', sun: '#FFEACC', si: 2.7, hemi: ['#E2EEFF', '#6A6450', 1.45], dir: [60, 55, -40] },
};
let skyMesh = null, outside = null, clouds = null;
// free the GPU copies of something we are throwing away (each new map rebuilds everything)
function drop(o) { if (!o) return; scene.remove(o); o.traverse(x => { x.geometry?.dispose(); for (const m of [].concat(x.material || [])) m.dispose(); }); }
function setSky(kind, map) {
  const s = SKY[kind] || SKY.day;
  drop(skyMesh);
  const g = new THREE.SphereGeometry(300, 32, 16), cols = [], c = new THREE.Color(), A = new THREE.Color(s.top), M = new THREE.Color(s.mid), H = new THREE.Color(s.hor);
  for (let i = 0; i < g.attributes.position.count; i++) {
    const y = g.attributes.position.getY(i) / 300;
    if (y > 0.25) c.copy(M).lerp(A, Math.min(1, (y - 0.25) / 0.6)); else c.copy(H).lerp(M, Math.max(0, y / 0.25));
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  skyMesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  skyMesh.renderOrder = -1; scene.add(skyMesh);
  scene.fog = new THREE.Fog(s.fog, 70, profile.settings?.quality === 'low' ? 150 : 210);
  hemi.color.set(s.hemi[0]); hemi.groundColor.set(s.hemi[1]); hemi.intensity = s.hemi[2];
  sun.color.set(s.sun); sun.intensity = s.si; sun.userData.dir = new THREE.Vector3(...s.dir).normalize();
  fill.position.set(-s.dir[0], 20, -s.dir[2]);
  // ground / sea outside the play area so the world does not end in the void
  drop(outside);
  const sea = map.id === 'dock' || map.id === 'resort' || map.theme === 'beach', col = sea ? '#2F6F8F' : map.theme === 'mountain' ? '#5E8A48' : map.theme === 'winter' ? '#D8DAD6' : map.theme === 'desert' || map.id === 'souk' ? '#D2B485' : map.id === 'site' || map.id === 'quarry' || map.theme === 'ruins' ? '#7A6048' : map.theme === 'forest' ? '#5E8A48' : map.id === 'towers' || map.id === 'refinery' || map.id === 'stadium' || map.theme ? '#77736B' : '#5E8A48';
  outside = new THREE.Mesh(new THREE.PlaneGeometry(1200, 1200), new THREE.MeshStandardMaterial({ color: col, roughness: sea ? 0.3 : 0.95 }));
  outside.rotation.x = -Math.PI / 2; outside.position.set(map.w.sx / 2, sea ? 2.9 : 3.92, map.w.sz / 2); outside.receiveShadow = true;
  scene.add(outside);
  // flat plastic clouds
  drop(clouds);
  clouds = new THREE.Group(); const R = mulberry(map.id.length * 77);
  const cm = new THREE.MeshStandardMaterial({ color: kind === 'dusk' ? '#F4D2C0' : '#FFFFFF', roughness: 1, fog: false, transparent: true, opacity: 0.92 });
  for (let i = 0; i < 26; i++) {
    const cl = new THREE.Group(), n = 2 + Math.floor(R() * 4);
    for (let k = 0; k < n; k++) { const m = new THREE.Mesh(new THREE.BoxGeometry(8 + R() * 14, 2 + R() * 2, 6 + R() * 10), cm); m.position.set(k * 6 - n * 3, R() * 1.5, R() * 6 - 3); cl.add(m); }
    const a = R() * Math.PI * 2, r = 90 + R() * 150; cl.position.set(map.w.sx / 2 + Math.cos(a) * r, 70 + R() * 40, map.w.sz / 2 + Math.sin(a) * r);
    clouds.add(cl);
  }
  scene.add(clouds);
}
function mulberry(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// ------------------------------------------------------------------ state
const profile = load();
if (TEST) profile.level = Math.max(profile.level, 6);
setVolume(profile.settings?.sound ?? 0.8); musicVolume(profile.settings?.music ?? 0.5);
let world = null, map = null, units = [], player = null, zone = null;
let state = 'loading', clock = ROUND_TIME, score = { A: 0, B: 0 }, zoneT = 0, zoneOwner = null, paused = false;
let mapId = isUser(Q.get('world')) ? Q.get('world') : validMap(Q.get('map')) ? Q.get('map') : 'dock';
// game mode: 'zone' (hold the middle) or 'core' (break the other team's power core)
const asMode = v => v === 'core' || v === 'tdm' ? v : 'zone';
let mode = asMode(Q.get('mode'));
const MODE_NAME = { zone: 'احتلال', core: 'هدم', tdm: 'اشتباك' };
// online: net = open connection to the game server; the host's device runs the bots and the score
let net = null, myId = 'me', myTeam = 'A', isHost = true, roomCode = null, inbox = [], botSeq = 0;
const peers = new Map();   // other real players in the room: id -> {name, team, outfit}
const byId = id => units.find(u => u.id === id);
const tmpV = new THREE.Vector3(), tmpV2 = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);

// ------------------------------------------------------------------ effects: debris cubes, tracers, flashes, smoke
const DEBRIS_MAX = 900;
const debrisMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.8 }), DEBRIS_MAX);
debrisMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); debrisMesh.castShadow = true; debrisMesh.frustumCulled = false;
debrisMesh.setColorAt(0, new THREE.Color()); debrisMesh.count = 0; scene.add(debrisMesh);
const debris = [];
const dm = new THREE.Matrix4(), dq = new THREE.Quaternion(), de = new THREE.Euler(), ds = new THREE.Vector3(), dc = new THREE.Color();
function spawnDebris(x, y, z, color, n = 3, speed = 5, size = 0.32, life = 1.6) {
  for (let i = 0; i < n; i++) {
    if (debris.length >= DEBRIS_MAX) debris.shift();
    debris.push({ p: new THREE.Vector3(x + Math.random() - 0.5, y + Math.random() - 0.5, z + Math.random() - 0.5),
      v: new THREE.Vector3((Math.random() - 0.5) * speed, Math.random() * speed * 0.9 + 1.5, (Math.random() - 0.5) * speed),
      r: new THREE.Vector3(Math.random() * 6, Math.random() * 6, Math.random() * 6), s: size * (0.6 + Math.random() * 0.8), c: color, t: life * (0.7 + Math.random() * 0.6) });
  }
}
function updateDebris(dt) {
  let n = 0;
  for (let i = debris.length - 1; i >= 0; i--) {
    const d = debris[i]; d.t -= dt;
    if (d.t <= 0) { debris.splice(i, 1); continue; }
    d.v.y -= 22 * dt;
    const nx = d.p.x + d.v.x * dt, ny = d.p.y + d.v.y * dt, nz = d.p.z + d.v.z * dt;
    if (world.solidAt(nx, ny - d.s / 2, nz)) { d.v.y *= -0.3; d.v.x *= 0.6; d.v.z *= 0.6; d.r.multiplyScalar(0.6); }
    else d.p.set(nx, ny, nz);
  }
  for (const d of debris) {
    de.set(d.r.x * d.t, d.r.y * d.t, d.r.z * d.t); dq.setFromEuler(de);
    const s = d.s * Math.min(1, d.t * 3); ds.set(s, s, s);
    dm.compose(d.p, dq, ds); debrisMesh.setMatrixAt(n, dm); debrisMesh.setColorAt(n, dc.set(d.c)); n++;
  }
  debrisMesh.count = n; debrisMesh.instanceMatrix.needsUpdate = true; if (debrisMesh.instanceColor) debrisMesh.instanceColor.needsUpdate = true;
}

const fx = [];   // short-lived meshes: tracers, flashes, smoke, rings
const unitBox = new THREE.BoxGeometry(1, 1, 1), sphereG = new THREE.SphereGeometry(1, 14, 10);
function tracer(a, b, color) {
  const len = a.distanceTo(b); if (len < 0.5) return;
  const m = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, fog: false }));
  m.scale.set(0.06, 0.06, len); m.position.copy(a).lerp(b, 0.5); m.lookAt(b); scene.add(m);
  fx.push({ m, t: 0.09, T: 0.09, fade: true });
}
function flash(p, color, r, t = 0.12) {
  const m = new THREE.Mesh(sphereG, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.95, fog: false }));
  m.position.copy(p); m.scale.setScalar(r); scene.add(m); fx.push({ m, t, T: t, fade: true, grow: r * 0.6 });
}
function smoke(p, n, r) {
  for (let i = 0; i < n; i++) {
    const m = new THREE.Mesh(unitBox, new THREE.MeshStandardMaterial({ color: '#9A958C', transparent: true, opacity: 0.7, roughness: 1 }));
    const s = r * (0.5 + Math.random() * 0.6); m.scale.setScalar(s);
    m.position.set(p.x + (Math.random() - 0.5) * r * 1.5, p.y + Math.random() * r, p.z + (Math.random() - 0.5) * r * 1.5);
    m.rotation.set(Math.random() * 3, Math.random() * 3, 0); scene.add(m);
    fx.push({ m, t: 1.6 + Math.random(), T: 2.2, fade: true, rise: 1.2 + Math.random(), grow: s * 0.6 });
  }
}
function updateFx(dt) {
  for (let i = fx.length - 1; i >= 0; i--) {
    const f = fx[i]; f.t -= dt;
    if (f.t <= 0) { scene.remove(f.m); f.m.material.dispose(); fx.splice(i, 1); continue; }
    const k = f.t / f.T;
    if (f.fade) f.m.material.opacity = Math.min(f.m.material.opacity, k * (f.rise ? 0.7 : 1));
    if (f.grow) f.m.scale.addScalar(f.grow * dt * 4);
    if (f.rise) f.m.position.y += f.rise * dt;
  }
}

// falling chunks of buildings after their support is shot away
const falling = [];
function dropGroup(group) {
  const n = Math.min(group.length, 2400);
  const mesh = new THREE.InstancedMesh(unitBox, new THREE.MeshStandardMaterial({ roughness: 0.75, map: world.mat.map }), n);
  let minY = 1e9, cx = 0, cz = 0;
  for (let i = 0; i < n; i++) {
    const b = group[i]; dm.makeTranslation(b.x + 0.5, b.y + 0.5, b.z + 0.5); mesh.setMatrixAt(i, dm); mesh.setColorAt(i, dc.set(COLOR[b.v]));
    minY = Math.min(minY, b.y); cx += b.x; cz += b.z;
  }
  mesh.castShadow = true; scene.add(mesh);
  falling.push({ mesh, blocks: group.slice(0, n), vy: 0, off: 0, t: 0, cx: cx / n, cz: cz / n, minY });
  sfx.crumble(Math.min(1, n / 40));
}
function updateFalling(dt) {
  for (let i = falling.length - 1; i >= 0; i--) {
    const f = falling[i]; f.t += dt; f.vy -= 24 * dt; const step = f.vy * dt;
    // landed if any of its lowest blocks would move into something solid
    let hit = f.t > 6;
    if (!hit) for (const b of f.blocks) {
      if (b.y !== f.minY && f.blocks.length > 60) continue;
      if (world.solidAt(b.x + 0.5, b.y + f.off + step + 0.02, b.z + 0.5)) { hit = true; break; }
    }
    if (!hit) { f.off += step; f.mesh.position.y = f.off; f.mesh.rotation.z = Math.sin(f.t * 3) * 0.004 * f.t; continue; }
    // shatter: crush anyone underneath, throw cubes, big dust
    scene.remove(f.mesh); f.mesh.dispose(); falling.splice(i, 1);
    const every = Math.max(1, Math.floor(f.blocks.length / 90));
    for (let k = 0; k < f.blocks.length; k += every) { const b = f.blocks[k]; spawnDebris(b.x + 0.5, b.y + f.off + 0.5, b.z + 0.5, COLOR[b.v], 1, 7, 0.5, 2); }
    const p = new THREE.Vector3(f.cx, f.minY + f.off + 1, f.cz);
    smoke(p, Math.min(10, 3 + f.blocks.length / 30 | 0), 1.6);
    for (const u of units) if (u.alive && !u.remote && Math.hypot(u.pos.x - f.cx, u.pos.z - f.cz) < 3 + Math.sqrt(f.blocks.length) * 0.3 && Math.abs(u.pos.y - p.y) < 4) damage(u, 45, f.by || null, 'crush');
    sfx.crumble(near(p) * 1.2); shake(p, 0.4);
  }
}

// ------------------------------------------------------------------ units
let nameIdx = 0;
function makeUnit(team, isPlayer, opt = {}) {
  const nm = opt.name || (isPlayer ? profile.name : NAMES[(nameIdx++) % NAMES.length]);
  const outfit = opt.outfit || (isPlayer ? profile.outfit : (() => { const s = SUITS[Math.floor(Math.random() * SUITS.length)]; return { suit: s[0], vest: s[1], skin: SKINS[Math.floor(Math.random() * SKINS.length)], gun: Math.random() < 0.45 ? GUNS[Math.floor(Math.random() * GUNS.length)].id : undefined }; })());
  const model = soldier({ team: tc(team), suit: outfit.suit, vest: outfit.vest, skin: outfit.skin, helmet: outfit.helmet, pose: 'aim' });
  model.scale.setScalar(SCALE);
  model.traverse(o => { if (o.isMesh) { o.castShadow = true; } });
  const pivot = new THREE.Group(); pivot.position.set(0, 1.5, 0); model.add(pivot);
  const tools = {};
  for (const k of ORDER) { const t = tool(k, tc(team), gunPack(outfit.gun)); t.rotation.y = Math.PI; t.position.set(0.25, -0.16, 0.55); t.scale.setScalar(k === 'charge' ? 0.8 : 0.95); t.visible = false; t.traverse(o => { if (o.isMesh) o.castShadow = true; }); pivot.add(t); tools[k] = t; }
  const muzzle = new THREE.Object3D(); muzzle.position.set(0.25, -0.1, 1.3); pivot.add(muzzle);
  const root = new THREE.Group(); root.add(model); scene.add(root);
  const lvl = isPlayer ? profile.level : 1 + Math.floor(Math.random() * 9);
  const kit = ORDER.filter(k => WEAPONS[k].lvl <= lvl);
  const u = {
    id: opt.id || (isPlayer ? myId : 'b' + myId + '_' + (botSeq++)), remote: !!opt.remote, outfit, net: null,
    team, name: nm, isPlayer, bot: (!isPlayer && !opt.remote) || (isPlayer && TEST), root, model, pivot, tools, muzzle, kit,
    pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, hp: 100, alive: false, respawn: 0.5 + Math.random(),
    onGround: false, crouch: false, wi: 0, ammo: {}, cool: 0, reloadT: 0, prot: 0, kills: 0, deaths: 0, broke: 0, built: 0, zoneT: 0,
    walk: 0, lastHit: null, ai: { t: 0, goal: null, stuck: 0, lastPos: new THREE.Vector3(), react: 0, strafe: 1, strafeT: 0, side: 0, buildT: 5 + Math.random() * 10, aimErr: new THREE.Vector2(), chatT: 20 + Math.random() * 60 },
    tag: null, kick: 0,
  };
  // bots prefer different tools
  if (opt.kit) u.kit = opt.kit;
  u.upg = isPlayer ? (profile.upgrades || {}) : Object.fromEntries(ORDER.map(k => [k, Math.floor(Math.random() * Math.min(4, lvl / 3))]));
  if (!isPlayer) u.pref = ['blaster', 'blaster', 'blaster', 'launcher', 'longshot', 'charge'][Math.floor(Math.random() * 6)];
  resetAmmo(u); units.push(u);
  return u;
}
function resetAmmo(u) {
  u.st = {}; for (const k of ORDER) { const s = u.st[k] = stats(k, u.upg?.[k]); u.ammo[k] = WEAPONS[k].build ? { mag: s.blocks, res: 0 } : { mag: s.mag, res: s.reserve }; }
}
const weapon = u => u.kit[u.wi] || 'blaster';
function selectWeapon(u, i) {
  if (i < 0 || i >= u.kit.length || u.wi === i) return;
  u.wi = i; u.reloadT = 0; u.cool = Math.max(u.cool, 0.25);
  if (u.isPlayer) { sfx.ui(); refreshHot(); }
}

function findStand(x, z) {
  const X = Math.floor(x), Z = Math.floor(z);
  for (let y = 3; y < world.sy - 3; y++) if (world.blocks(X, y - 1, Z) && !world.blocks(X, y, Z) && !world.blocks(X, y + 1, Z)) return y;
  return world.top(X, Z) + 1;
}
function spawn(u) {
  const list = map.spawns[u.team];
  const s = list[Math.floor(Math.random() * list.length)];
  const x = s[0] + (Math.random() - 0.5) * 1.5, z = s[1] + (Math.random() - 0.5) * 1.5;
  u.pos.set(x, findStand(x, z) + 0.01, z); u.vel.set(0, 0, 0);
  u.yaw = u.team === 'A' ? 0 : Math.PI; u.pitch = 0;
  u.hp = 100; u.alive = true; u.prot = 2; u.root.visible = true; u.crouch = false;
  resetAmmo(u);
  if (u.isPlayer) { $('dead').hidden = true; refreshHot(); }
}

// ------------------------------------------------------------------ physics
function collides(x, y, z, h) {
  const x0 = Math.floor(x - RADIUS), x1 = Math.floor(x + RADIUS), z0 = Math.floor(z - RADIUS), z1 = Math.floor(z + RADIUS);
  const y0 = Math.floor(y), y1 = Math.floor(y + h - 0.01);
  for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) if (world.blocks(xx, yy, zz)) return true;
  return false;
}
function inWater(u) { return world.get(Math.floor(u.pos.x), Math.floor(u.pos.y + 0.5), Math.floor(u.pos.z)) === B.WATER; }
function moveUnit(u, wish, jump, dt) {
  const h = u.crouch ? CROUCH_H : HEIGHT, wet = inWater(u);
  // feet ended up inside a block (a cube put down by someone far away, a lagging position): climb out on top
  if (world.blocks(Math.floor(u.pos.x), Math.floor(u.pos.y + 0.05), Math.floor(u.pos.z))) {
    let k = 1; while (k <= 4 && collides(u.pos.x, Math.floor(u.pos.y) + k, u.pos.z, h)) k++;
    u.pos.y = k <= 4 ? Math.floor(u.pos.y) + k : findStand(u.pos.x, u.pos.z); u.vel.y = 0; u.onGround = true;
  }
  const speed = (u.crouch ? 3.4 : 6.6) * (wet ? 0.6 : 1) * (weapon(u) === 'longshot' && u.zoom ? 0.6 : 1);
  const accel = u.onGround ? 14 : 4;
  u.vel.x += (wish.x * speed - u.vel.x) * Math.min(1, accel * dt);
  u.vel.z += (wish.z * speed - u.vel.z) * Math.min(1, accel * dt);
  u.vel.y -= (wet ? 10 : 28) * dt;
  if (wet) u.vel.y = Math.max(u.vel.y, -3);
  if (jump && (u.onGround || wet)) { u.vel.y = wet ? 5 : 9.6; u.onGround = false; if (u.isPlayer && !TEST) sfx.jump(); }
  // X then Z with a step-up over one block, then Y
  for (const ax of ['x', 'z']) {
    const d = u.vel[ax] * dt; if (!d) continue;
    const nx = ax === 'x' ? u.pos.x + d : u.pos.x, nz = ax === 'z' ? u.pos.z + d : u.pos.z;
    if (!collides(nx, u.pos.y, nz, h)) { u.pos[ax] += d; continue; }
    const sy = Math.floor(u.pos.y) + 1.001;
    if ((u.onGround || wet) && sy - u.pos.y <= 1.1 && !collides(nx, sy, nz, h) && !collides(u.pos.x, sy, u.pos.z, h)) { u.camLift = (u.camLift || 0) - (sy - u.pos.y); u.pos.y = sy; u.pos[ax] += d; }
    else { u.vel[ax] = 0; u.blocked = true; }
  }
  const dy = u.vel.y * dt;
  if (!collides(u.pos.x, u.pos.y + dy, u.pos.z, h)) { u.pos.y += dy; u.onGround = false; }
  else {
    if (dy < 0) { u.pos.y = Math.floor(u.pos.y + dy) + 1; u.onGround = true; if (u.vel.y < -19) damage(u, (-u.vel.y - 19) * 6, null, 'fall'); }
    u.vel.y = 0;
  }
  if (u.crouch === false && collides(u.pos.x, u.pos.y, u.pos.z, HEIGHT)) u.crouch = true;   // stay low under low roofs
  if (u.pos.y < -8) damage(u, 999, null, 'fall');
}

// ------------------------------------------------------------------ shooting
const ray = new THREE.Ray();
function rayUnit(o, d, maxD, shooter) {
  let best = null;
  for (const u of units) {
    if (!u.alive || u === shooter || u.team === shooter.team) continue;
    const h = (u.crouch ? CROUCH_H : HEIGHT);
    // head sphere first
    const hc = tmpV2.set(u.pos.x, u.pos.y + h - 0.25, u.pos.z);
    ray.set(o, d);
    const hp = ray.intersectSphere(new THREE.Sphere(hc, 0.3), tmpV);
    if (hp) { const t = hp.distanceTo(o); if (t < maxD && (!best || t < best.t)) best = { u, t, head: true }; }
    const box = new THREE.Box3(new THREE.Vector3(u.pos.x - 0.38, u.pos.y, u.pos.z - 0.38), new THREE.Vector3(u.pos.x + 0.38, u.pos.y + h - 0.45, u.pos.z + 0.38));
    const bp = ray.intersectBox(box, tmpV);
    if (bp) { const t = bp.distanceTo(o); if (t < maxD && (!best || t < best.t - 0.01)) best = { u, t, head: false }; }
  }
  return best;
}
function aimDir(u) {
  return new THREE.Vector3(Math.sin(u.yaw) * Math.cos(u.pitch), Math.sin(u.pitch), Math.cos(u.yaw) * Math.cos(u.pitch));
}
function muzzlePos(u) { u.root.updateMatrixWorld(true); return u.muzzle.getWorldPosition(new THREE.Vector3()); }
function eye(u) { return new THREE.Vector3(u.pos.x, u.pos.y + (u.crouch ? CROUCH_H - 0.25 : EYE), u.pos.z); }

function fire(u) {
  const k = weapon(u), W = WEAPONS[k], a = u.ammo[k];
  if (u.cool > 0 || u.reloadT > 0 || !u.alive) return;
  if (W.build) return useHammer(u);
  if (a.mag <= 0) { if (a.res > 0) startReload(u); else if (u.isPlayer) { sfx.empty(); u.cool = 0.3; } return; }
  a.mag--; u.cool = W.rate; u.kick = 1;
  if (u === player) { recoil = Math.min(0.09, recoil + (KICK[k] || 0.01)); crossPulse(); }
  // where the shot goes: from the camera for the player (what you see is what you hit), from the eyes for bots
  let o, d;
  if (u.isPlayer && !TEST) { d = camera.getWorldDirection(new THREE.Vector3()); o = camera.position.clone(); o.addScaledVector(d, Math.max(0, tmpV.copy(eye(u)).sub(o).dot(d))); }
  else { o = eye(u); d = aimDir(u); }
  const spread = (W.spread || 0) * (u.onGround ? 1 : 2) * (u.crouch ? 0.6 : 1) + (u.bot ? 0 : 0);
  d.x += (Math.random() - 0.5) * spread * 2; d.y += (Math.random() - 0.5) * spread * 2; d.z += (Math.random() - 0.5) * spread * 2; d.normalize();
  const mz = muzzlePos(u), k2 = near(mz);
  flash(mz, tc(u.team), 0.18, 0.06);
  if (W.proj) {
    launch(u, k, mz, d); nsend({ t: 'proj', id: u.id, k, p: v3(mz), d: v3(d) }); (k === 'rocket' || k === 'launcher' ? sfx.launcher : sfx.place)(k2);
    if (a.mag <= 0 && a.res > 0) setTimeout(() => startReload(u), 500);
    if (u.isPlayer) refreshAmmo(); return;
  }
  sfx.shot(k2 * (k === 'longshot' ? 1.4 : 1));
  const wh = world.raycast(o, d, W.range, false);
  const uh = rayUnit(o, d, wh ? wh.t : W.range, u);
  const end = o.clone().addScaledVector(d, uh ? uh.t : wh ? wh.t : W.range);
  tracer(mz, end, k === 'longshot' ? '#FFF2C0' : tc(u.team)); nsend({ t: 'fx', id: u.id, k, a: v3(mz), b: v3(end) });
  if (uh) {
    const dmg = W.dmg * (uh.head ? W.head : 1) * (Math.random() * 0.15 + 0.92);
    damage(uh.u, dmg, u, k, uh.head);
    spawnDebris(end.x, end.y, end.z, tc(uh.u.team), 2, 3, 0.14, 0.5);
  } else if (wh) {
    const v = asTeam(u.team, () => world.hit(wh.x, wh.y, wh.z, W.block)); nsend({ t: 'blk', x: wh.x, y: wh.y, z: wh.z, a: W.block, tm: u.team });
    spawnDebris(wh.x + 0.5 + wh.nx * 0.6, wh.y + 0.5 + wh.ny * 0.6, wh.z + 0.5 + wh.nz * 0.6, COLOR[wh.v], v ? 5 : 2, v ? 4 : 2.5, v ? 0.35 : 0.14, v ? 1.4 : 0.5);
    if (v) { u.broke++; afterBreak([{ x: wh.x, y: wh.y, z: wh.z, v }], u); sfx.crumble(near(end) * 0.7); }
  }
  if (a.mag <= 0 && a.res > 0) setTimeout(() => startReload(u), 250);
  if (u.isPlayer) refreshAmmo();
}
function startReload(u) {
  const k = weapon(u), W = WEAPONS[k], a = u.ammo[k];
  if (W.build || u.reloadT > 0 || a.mag >= u.st[k].mag || a.res <= 0) return;
  u.reloadT = u.st[k].reload; if (u.isPlayer) { sfx.reload(); refreshAmmo(); }
}
function finishReload(u) {
  const k = weapon(u), W = WEAPONS[k], a = u.ammo[k];
  const n = Math.min(u.st[k].mag - a.mag, a.res); a.mag += n; a.res -= n; if (u.isPlayer) refreshAmmo();
}
function afterBreak(removed, by) {
  const groups = world.collapse(removed);
  for (const g of groups) { g.by = by; dropGroup(g); falling[falling.length - 1].by = by; }
}

// hammer: aim at a block face to place a new block there; hit an enemy up close to bonk them
const ghost = new THREE.Mesh(new THREE.BoxGeometry(1.02, 1.02, 1.02), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.28, depthWrite: false }));
const ghostEdge = new THREE.LineSegments(new THREE.EdgesGeometry(ghost.geometry), new THREE.LineBasicMaterial({ color: '#FF7A33' }));
ghost.add(ghostEdge); ghost.visible = false; scene.add(ghost);
function buildTarget(u) {
  let o, d;
  if (u.isPlayer && !TEST) { d = camera.getWorldDirection(new THREE.Vector3()); o = camera.position.clone(); o.addScaledVector(d, Math.max(0, tmpV.copy(eye(u)).sub(o).dot(d))); }
  else { o = eye(u); d = aimDir(u); }
  const h = world.raycast(o, d, 7, false);
  if (!h) return null;
  const x = h.x + h.nx, y = h.y + h.ny, z = h.z + h.nz;
  if (!world.inside(x, y, z) || world.get(x, y, z) !== B.AIR || y >= world.sy - 2) return null;
  for (const v of units) if (v.alive) {
    const hh = v.crouch ? CROUCH_H : HEIGHT;
    if (x + 1 > v.pos.x - RADIUS && x < v.pos.x + RADIUS && z + 1 > v.pos.z - RADIUS && z < v.pos.z + RADIUS && y + 1 > v.pos.y && y < v.pos.y + hh) return null;
  }
  return { x, y, z };
}
function useHammer(u) {
  const W = WEAPONS.hammer, a = u.ammo.hammer;
  const o = eye(u), d = aimDir(u);
  const uh = rayUnit(o, d, 2.6, u);
  u.cool = W.rate; u.kick = 1;
  if (uh) { damage(uh.u, W.dmg, u, 'hammer'); u.cool = 0.5; sfx.hit(); return; }
  if (a.mag <= 0) { if (u.isPlayer) { sfx.empty(); toast('خلصوا المكعّبات · بترجع لما ترجع تنزل'); } u.cool = 0.4; return; }
  const t = buildTarget(u); if (!t) return;
  world.set(t.x, t.y, t.z, B.BUILT); a.mag--; u.built++; nsend({ t: 'put', x: t.x, y: t.y, z: t.z });
  spawnDebris(t.x + 0.5, t.y + 0.5, t.z + 0.5, COLOR[B.BUILT], 2, 2, 0.15, 0.4);
  sfx.place(); if (u.isPlayer) refreshAmmo();
}

// rockets and demolition charges
const projs = [];
function launch(u, k, from, d, ghost = false) {
  const W = WEAPONS[k];
  const m = new THREE.Group();
  if (k === 'launcher') { const b = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.18, 0.6), new THREE.MeshStandardMaterial({ color: '#33373C' })); const g = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.2, 0.12), new THREE.MeshBasicMaterial({ color: tc(u.team) })); g.position.z = -0.3; m.add(b, g); }
  else { const b = tool('charge', tc(u.team), gunPack(u.outfit?.gun)); b.scale.setScalar(0.6); m.add(b); }
  m.position.copy(from); scene.add(m);
  const v = d.clone().multiplyScalar(W.speed); if (k === 'charge') v.y += 4;
  projs.push({ u, k, m, v, t: 0, stuck: false, ghost });
}
function updateProjs(dt) {
  for (let i = projs.length - 1; i >= 0; i--) {
    const p = projs[i], W = WEAPONS[p.k]; p.t += dt;
    if (p.k === 'charge') {
      if (!p.stuck) {
        p.v.y -= W.grav * dt;
        const n = p.m.position.clone().addScaledVector(p.v, dt);
        if (world.solidAt(n.x, n.y, n.z)) { p.stuck = true; p.v.set(0, 0, 0); }
        else p.m.position.copy(n);
        p.m.rotation.x += dt * 6;
      }
      p.m.children[0].children.forEach(c => { if (c.material?.color && c.material.emissive) {} });
      if (p.t >= W.fuse) { if (!p.ghost) boom(p.m.position, p.u, p.k); scene.remove(p.m); projs.splice(i, 1); }
      else if (Math.floor(p.t * 4) !== Math.floor((p.t - dt) * 4)) sfx.empty();
      continue;
    }
    p.v.y -= W.grav * dt;
    const step = p.v.length() * dt, d = p.v.clone().normalize();
    const wh = world.raycast(p.m.position, d, step + 0.2, false);
    const uh = p.ghost ? null : rayUnit(p.m.position, d, step + 0.4, p.u);
    p.m.lookAt(tmpV.copy(p.m.position).add(p.v)); p.m.rotateY(Math.PI);
    if (uh || wh || p.t > 4) {
      const at = p.m.position.clone().addScaledVector(d, uh ? uh.t : wh ? Math.max(0, wh.t - 0.1) : 0);
      if (!p.ghost) boom(at, p.u, p.k); scene.remove(p.m); projs.splice(i, 1); continue;
    }
    p.m.position.addScaledVector(p.v, dt);
    if (Math.random() < 0.6) { const s = new THREE.Mesh(unitBox, new THREE.MeshBasicMaterial({ color: '#D8D2C6', transparent: true, opacity: 0.5 })); s.scale.setScalar(0.22); s.position.copy(p.m.position); scene.add(s); fx.push({ m: s, t: 0.5, T: 0.5, fade: true, grow: 0.3 }); }
  }
}
// my explosion: blow it up here and tell the room
function boom(p, by, k) { explode(p, by, k); nsend({ t: 'exp', p: v3(p), k, by: by?.id, tm: by?.team }); }
function explode(p, by, k, tm) {
  const W = WEAPONS[k];
  const broken = asTeam(by?.team || tm, () => world.explode(p.x, p.y, p.z, W.radius, W.power));
  if (by) by.broke += broken.length;
  const every = Math.max(1, Math.floor(broken.length / 60));
  for (let i = 0; i < broken.length; i += every) { const b = broken[i]; spawnDebris(b.x + 0.5, b.y + 0.5, b.z + 0.5, COLOR[b.v], 1, 9, 0.45, 2); }
  if (broken.length) afterBreak(broken, by);
  flash(p, '#FFE2A8', W.radius * 0.7, 0.18); flash(p, tc(by?.team || ME()), W.radius * 0.35, 0.25);
  smoke(p, 7, 1.3);
  for (const u of units) {
    if (!u.alive || u.remote) continue;            // every device hurts only its own people
    const c = tmpV.set(u.pos.x, u.pos.y + 0.9, u.pos.z), dd = c.distanceTo(p), R = W.radius * 1.5;
    if (dd > R) continue;
    if (by && u.team === by.team && u !== by) continue;           // no team damage
    const f = 1 - dd / R, dmg = W.dmg * f * (u === by ? 0.45 : 1);
    damage(u, dmg, u === by ? null : by, k);
    u.vel.add(c.clone().sub(p).normalize().multiplyScalar(9 * f)); u.vel.y += 5 * f; u.onGround = false;
  }
  for (const v of vehicles) if (!v.dead && vehMine(v) && v.pos.distanceTo(p) < W.radius * 1.8) { v.hp -= W.dmg * 1.6 * (1 - v.pos.distanceTo(p) / (W.radius * 1.8)); v.lastHit = by; }
  sfx.boom(near(p)); shake(p, 1);
}

// ------------------------------------------------------------------ damage, eliminations
function damage(u, amount, by, how, head = false) {
  if (!u.alive || u.prot > 0 || state !== 'play') return;
  amount = Math.round(amount); if (amount <= 0) return;
  if (u.remote) {   // someone else's person: show the hit, tell their device
    if (by?.isPlayer && !TEST) { hitMarker(u.hp - amount <= 0); popDmg(u, amount, head); sfx.hit(); }
    nsend({ t: 'hit', id: u.id, d: amount, how, head, by: by?.id }); return;
  }
  u.hp -= amount; u.lastHit = by; u.calmT = 0;
  if (by?.isPlayer && !TEST) { hitMarker(u.hp <= 0); popDmg(u, amount, head); sfx.hit(); }
  if (u.isPlayer) { sfx.hurt(); hurtFx(); }
  if (u.bot && by) { u.ai.target = by; u.ai.react = Math.min(u.ai.react, 0.2); }
  if (u.hp <= 0) eliminate(u, by, how);
}
function eliminate(u, by, how, fromNet = false) {
  if (!fromNet) nsend({ t: 'kill', id: u.id, by: by?.id, how });
  u.alive = false; u.hp = 0; u.deaths++; u.respawn = RESPAWN; u.root.visible = false;
  const c = new THREE.Vector3(u.pos.x, u.pos.y + 1, u.pos.z);
  spawnDebris(c.x, c.y, c.z, tc(u.team), 16, 6, 0.32, 1.4); spawnDebris(c.x, c.y, c.z, '#2B2E28', 6, 5, 0.3, 1.2);
  flash(c, tc(u.team), 0.9, 0.2); sfx.poof(near(c));
  const enemyTeam = u.team === 'A' ? 'B' : 'A';
  if (by && by !== u) { by.kills++; by.streak = (by.streak || 0) + 1; if (by.isPlayer && !TEST) streakFx(by.streak); }
  if (by && by !== u && !TEST) { if (by.isPlayer && u.bot) botSkill = Math.min(0.92, botSkill + 0.025); else if (u.isPlayer && by.bot) botSkill = Math.max(0.22, botSkill - 0.035); }
  u.streak = 0;
  if (isHost && mode !== 'core') { if (by && by !== u) score[by.team]++; else score[enemyTeam]++; }
  feed(by, u, how);
  if (u.isPlayer) { $('dead').hidden = TEST; $('killer').textContent = by ? by.name : 'السقطة'; deadCam = c.clone(); }
  checkWin();
}
let streakT = 0;
function streakFx(n) {
  const t = { 2: 'إقصاء مزدوج!', 3: 'ثلاثة ورا بعض!', 5: 'ما حدا قادر يوقفك!', 8: 'أسطورة الساحة!' }[n];
  if (!t) return;
  const e = $('streak'); e.textContent = t; e.classList.add('on'); clearTimeout(streakT); streakT = setTimeout(() => e.classList.remove('on'), 1800);
  sfx.win();
}
function checkWin() { if (isHost && state === 'play' && (score.A >= WIN_SCORE || score.B >= WIN_SCORE)) endRound(); }

// ------------------------------------------------------------------ bots
function visible(a, b) {
  const o = eye(a), t = new THREE.Vector3(b.pos.x, b.pos.y + 1.1, b.pos.z), d = t.clone().sub(o), dist = d.length();
  if (dist > 90) return false;
  d.normalize(); const h = world.raycast(o, d, dist, true);
  return !h || h.t > dist - 0.3;
}
// how good the bots are: goes up while the player wins fights, down while they lose (0.22 easy .. 0.92 sharp)
let botSkill = 0.5;
function nearestEnemy(u) {
  let best = null, bs = 1e9;
  for (const v of units) {
    if (!v.alive || v.team === u.team) continue;
    const d = v.pos.distanceTo(u.pos); if (d > 85) continue;
    // lower score wins: close, hurt, already being fought by a teammate, or the one who just hit us
    let sc = d + v.hp * 0.12;
    if (v === u.lastHit) sc -= 14;
    if (v === u.ai.target) sc -= 6;
    for (const m of units) if (m !== u && m.bot && m.alive && m.team === u.team && m.ai.target === v) { sc -= 5; break; }
    if (sc < bs && visible(u, v)) { best = v; bs = sc; }
  }
  return best;
}
function botThink(u, dt) {
  const ai = u.ai; ai.t -= dt; ai.react -= dt; ai.strafeT -= dt; ai.buildT -= dt; ai.chatT -= dt;
  // look for enemies a few times a second (ray casts are not free)
  if (ai.t <= 0) {
    ai.t = 0.25 + Math.random() * 0.15;
    const e = nearestEnemy(u), k = 1.6 - botSkill * 1.2;
    if (e && e !== ai.target) { ai.react = (0.25 + Math.random() * 0.3) * k; ai.aimErr.set((Math.random() - 0.5) * 0.13 * k, (Math.random() - 0.5) * 0.09 * k); }
    if (e) ai.seen = { pos: e.pos.clone(), t: 6, u: e };
    else if (ai.target && ai.target.alive && !ai.seen) ai.seen = { pos: ai.target.pos.clone(), t: 6, u: ai.target };
    ai.target = e;
    if (mode === 'core' && cores) { const c = cores[u.team === 'A' ? 'B' : 'A']; ai.coreAim = c.left > CORE_N - CORE_NEED && Math.hypot(c.x - u.pos.x, c.z - u.pos.z) < 30; } else ai.coreAim = false;
    // goal: the zone unless we already own it, then push toward the enemy side
    if (mode === 'core' && cores && (!ai.goal || ai.goalT-- <= 0 || u.pos.distanceTo(ai.goal) < 3)) {
      ai.goalT = 30; ai.role ??= Math.random() < 0.25 ? 'def' : 'att';
      const c = cores[ai.role === 'def' ? u.team : (u.team === 'A' ? 'B' : 'A')], a = Math.random() * 6.28, rr = ai.role === 'def' ? 5 + Math.random() * 6 : 6 + Math.random() * 6;
      ai.goal = new THREE.Vector3(c.x + Math.cos(a) * rr, 0, c.z + Math.sin(a) * rr);
    }
    if (mode !== 'core' && (!ai.goal || ai.goalT-- <= 0 || u.pos.distanceTo(ai.goal) < 3)) {
      ai.goalT = 30;
      const owned = zoneOwner === u.team, r = Math.random();
      if (!owned || r < 0.55) ai.goal = new THREE.Vector3(zone.x + (Math.random() - 0.5) * zone.r * 1.4, 0, zone.z + (Math.random() - 0.5) * zone.r * 1.4);
      else { const s = map.spawns[u.team === 'A' ? 'B' : 'A'][0]; ai.goal = new THREE.Vector3(s[0] + (Math.random() - 0.5) * 40, 0, (s[1] + zone.z) / 2 + (Math.random() - 0.5) * 20); }
    }
    // stuck detection
    const moved = Math.hypot(u.pos.x - ai.lastPos.x, u.pos.z - ai.lastPos.z);
    ai.stuck = moved < 0.25 ? ai.stuck + 1 : 0; ai.lastPos.copy(u.pos);
    if (ai.stuck > 8) { ai.side = (Math.random() < 0.5 ? -1 : 1) * 1.3; ai.sideT = 1.4; ai.stuck = 0; }
  }
  if (ai.seen && ((ai.seen.t -= dt) <= 0 || !ai.seen.u.alive)) ai.seen = null;
  let tgt = ai.target && ai.target.alive ? ai.target : null;
  // right at the enemy core with nobody close: the core comes first
  if (tgt && ai.coreAim && tgt.pos.distanceTo(u.pos) > 18) { const c = cores[u.team === 'A' ? 'B' : 'A']; if (Math.hypot(c.x - u.pos.x, c.z - u.pos.z) < 14) tgt = null; }
  let wish = new THREE.Vector3(), jump = false, wantFire = false;
  // choose weapon
  const has = k => u.kit.includes(k);
  let want = u.pref && has(u.pref) ? u.pref : 'blaster';
  if (tgt) {
    const dist = tgt.pos.distanceTo(u.pos);
    if (want === 'longshot' && dist < 15) want = 'blaster';
    if (want === 'charge' && (dist > 14 || u.ammo.charge.mag + u.ammo.charge.res <= 0)) want = 'blaster';
    if (want === 'launcher' && (dist < 6 || u.ammo.launcher.mag + u.ammo.launcher.res <= 0)) want = 'blaster';
    if (want === 'blaster' && u.ammo.blaster.mag + u.ammo.blaster.res <= 0 && has('launcher')) want = 'launcher';
  } else if (want === 'charge' && !(mode === 'core' && ai.coreAim)) want = 'blaster';
  if (!tgt && ai.coreAim && has('launcher') && u.ammo.launcher.mag + u.ammo.launcher.res > 0) want = 'launcher';
  if (ai.building > 0) want = 'hammer';
  const wi = u.kit.indexOf(want); if (wi >= 0 && wi !== u.wi) selectWeapon(u, wi);

  if (tgt) {
    // aim with a small, settling error; lead slightly
    const aimAt = new THREE.Vector3(tgt.pos.x, tgt.pos.y + (tgt.crouch ? 0.9 : 1.25), tgt.pos.z).addScaledVector(tgt.vel, 0.12);
    if (weapon(u) === 'launcher') aimAt.y = tgt.pos.y + 0.3;
    const d = aimAt.sub(eye(u)); const dist = d.length();
    const yaw = Math.atan2(d.x, d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)) + (weapon(u) === 'charge' ? 0.25 : 0);
    ai.aimErr.multiplyScalar(1 - dt * 0.8);
    u.yaw = lerpAngle(u.yaw, yaw + ai.aimErr.x, Math.min(1, dt * 7)); u.pitch += (pitch + ai.aimErr.y - u.pitch) * Math.min(1, dt * 7);
    if (ai.react <= 0 && Math.abs(angDiff(u.yaw, yaw)) < 0.16 - botSkill * 0.08) wantFire = true;
    // move: strafe and keep a good distance
    if (ai.strafeT <= 0) { ai.strafe = Math.random() < 0.5 ? -1 : 1; ai.strafeT = 0.8 + Math.random() * 1.4; u.crouch = Math.random() < 0.2; }
    const fwd = new THREE.Vector3(Math.sin(u.yaw), 0, Math.cos(u.yaw)), right = new THREE.Vector3(fwd.z, 0, -fwd.x);
    const ideal = weapon(u) === 'longshot' ? 40 : 16;
    wish.addScaledVector(right, ai.strafe).addScaledVector(fwd, dist > ideal ? 0.8 : dist < ideal * 0.5 ? -0.6 : 0);
    // badly hurt and losing the duel: back off and let health come back
    if (u.hp < 30 && tgt.hp > u.hp && !(mode === 'core' && ai.role === 'att')) {
      let mate = null, md = 40; for (const m of units) if (m !== u && m.alive && m.team === u.team) { const q = m.pos.distanceTo(u.pos); if (q < md && q > 4) { mate = m; md = q; } }
      if (mate) wish.multiplyScalar(0.3).add(new THREE.Vector3(mate.pos.x - u.pos.x, 0, mate.pos.z - u.pos.z).normalize());
      else wish.addScaledVector(fwd, -0.9);
      u.crouch = false;
    }
    // demolition attackers keep pushing to the core while they shoot
    if (mode === 'core' && ai.role === 'att' && ai.goal && dist > 7) { const g = new THREE.Vector3(ai.goal.x - u.pos.x, 0, ai.goal.z - u.pos.z); if (g.lengthSq() > 9) wish.multiplyScalar(0.4).addScaledVector(g.normalize(), 0.9); }
    // under fire and hurt: throw up a quick wall
    if (u.hp < 55 && ai.buildT <= 0 && has('hammer') && dist > 8) { ai.buildT = 12 + Math.random() * 10; ai.building = 1.1; }
    if (Math.random() < dt * 0.4) jump = true;
  } else if (ai.coreAim) {
    // in range of the enemy core and nobody to fight: shoot it
    const c = cores[u.team === 'A' ? 'B' : 'A'], d = new THREE.Vector3(c.x + 0.5, c.y + 1.2, c.z + 0.5).sub(eye(u));
    const yaw = Math.atan2(d.x, d.z), pitch = Math.atan2(d.y, Math.hypot(d.x, d.z)) + (weapon(u) === 'charge' ? 0.25 : 0);
    u.yaw = lerpAngle(u.yaw, yaw, Math.min(1, dt * 5)); u.pitch += (pitch - u.pitch) * Math.min(1, dt * 5);
    if (Math.abs(angDiff(u.yaw, yaw)) < 0.1) wantFire = true;
    if (d.length() > 9) wish.set(Math.sin(u.yaw), 0, Math.cos(u.yaw)).multiplyScalar(0.6);
  } else {
    // lost sight of someone: go check where they were last (not if hurt, and attackers keep to the core)
    const chase = ai.seen && u.hp > 45 && !(mode === 'core' && ai.role === 'att') && Math.hypot(ai.seen.pos.x - u.pos.x, ai.seen.pos.z - u.pos.z) > 2.5 ? ai.seen.pos : null;
    if (chase || ai.goal) {
      const g = chase || ai.goal, d = new THREE.Vector3(g.x - u.pos.x, 0, g.z - u.pos.z); d.normalize();
      const yaw = Math.atan2(d.x, d.z); u.yaw = lerpAngle(u.yaw, yaw, Math.min(1, dt * 4)); u.pitch *= 1 - dt * 3;
      wish.copy(d); u.crouch = false;
    }
    // wall in the way and no way round: blast through it (everything breaks)
    if (u.blocked && ai.stuck > 4) { u.pitch = -0.05; wantFire = true; jump = Math.random() < 0.5; }
  }
  if (ai.sideT > 0) { ai.sideT -= dt; const r = new THREE.Vector3(Math.cos(u.yaw), 0, -Math.sin(u.yaw)); wish.addScaledVector(r, ai.side); }
  if (u.blocked) jump = true;
  if (ai.building > 0) {
    ai.building -= dt; u.pitch = -0.32; wantFire = true; wish.multiplyScalar(0.2);
    u.yaw += Math.sin(ai.building * 9) * dt * 1.4;
  }
  if (wish.lengthSq() > 1) wish.normalize();
  u.blocked = false;
  if (ai.chatT <= 0) { ai.chatT = 40 + Math.random() * 80; if (Math.random() < 0.5) chatLine(u, CHAT[Math.floor(Math.random() * CHAT.length)]); }
  return { wish, jump, fire: wantFire };
}
const angDiff = (a, b) => { let d = b - a; while (d > Math.PI) d -= Math.PI * 2; while (d < -Math.PI) d += Math.PI * 2; return d; };
const lerpAngle = (a, b, t) => a + angDiff(a, b) * t;

// ------------------------------------------------------------------ input
const touch = matchMedia('(pointer:coarse)').matches || 'ontouchstart' in window;
if (!touch || TEST) document.body.classList.add('notouch'); else document.body.classList.add('touchmode');
const input = { f: 0, s: 0, jump: false, fire: false, crouch: false, zoom: false, keys: {} };
let sens = profile.settings?.sensitivity ?? 1;
function look(dx, dy, k) {
  if (!player || !player.alive || paused) return;
  const z = player.zoom ? 0.4 : 1;
  player.yaw -= dx * k * sens * z; player.pitch = Math.max(-1.2, Math.min(1.2, player.pitch - dy * k * sens * z));
}
// keyboard + mouse
// the player's own keys are turned into the game's usual ones (see core/controls.js)
useKeys(profile);
const kc = e => ({ code: canon(e.code), repeat: e.repeat, preventDefault: () => e.preventDefault() });
addEventListener('keydown', ev => {
  if (document.querySelector('.ctl')) return;
  const e = kc(ev); if (!e.code) return;
  unlock(); input.keys[e.code] = true;
  if (e.code === 'KeyR' && player) startReload(player);
  if ((e.code === 'KeyE' || e.code === 'KeyF') && player && state === 'play') enterExit(player);
  if (e.code.startsWith('Digit') && player) selectWeapon(player, +e.code.slice(5) - 1);
  if ((e.code === 'KeyC' || e.code === 'ControlLeft') && !player?.inVeh && !e.repeat) input.crouch = !input.crouch;
  if (e.code === 'KeyT' || e.code === 'Enter') toggleChat();
  if (e.code === 'KeyV' && !e.repeat) micTap();
  if (e.code === 'Escape' && state === 'play') setPause(!paused);
  if (e.code === 'Tab') { e.preventDefault(); showBoard(true); }
});
addEventListener('keyup', ev => { const c = canon(ev.code); if (!c) return; input.keys[c] = false; if (c === 'Tab') showBoard(false); });
// scoreboard: hold Tab, or tap the score on a phone
function showBoard(on) {
  const el = $('board'); el.hidden = !on || state !== 'play'; if (el.hidden) return;
  const side = t => {
    const list = units.filter(u => u.team === t).sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    return `<div><h4 style="color:${tc(t)}">${t === ME() ? 'فريقك' : 'الأزرق'}</h4><table><tr><th></th><th>إقصاء</th><th>انطيّر</th><th>كسّر</th></tr>${list.map(u => `<tr class="${u.isPlayer ? 'me' : ''}"><td>${esc(u.name)}${u.remote && !u.id.startsWith('b') ? ' ●' : ''}</td><td class="n">${u.kills}</td><td class="n">${u.deaths}</td><td class="n">${u.broke}</td></tr>`).join('')}</table></div>`;
  };
  el.innerHTML = side(ME()) + side(OTHER());
}
const boardTap = e => { e.preventDefault?.(); const el = $('board'); showBoard(el.hidden); if (!el.hidden) setTimeout(() => showBoard(false), 4000); };
document.querySelector('.score').addEventListener('click', boardTap); document.querySelector('.score').addEventListener('touchend', boardTap);
canvas.addEventListener('mousedown', e => {
  unlock();
  if (touch) return;
  if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); return; }
  if (e.button === 0) input.fire = true; if (e.button === 2) input.zoom = true;
});
addEventListener('mouseup', e => { if (e.button === 0) input.fire = false; if (e.button === 2) input.zoom = false; });
addEventListener('contextmenu', e => e.preventDefault());
addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, 0.0024); });
addEventListener('wheel', e => { if (player && state === 'play') selectWeapon(player, (player.wi + (e.deltaY > 0 ? 1 : -1) + player.kit.length) % player.kit.length); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && state === 'play' && !touch && !paused) setPause(true); });
// touch: left part of the screen = joystick, right part = look; buttons on top
const joy = $('joy'), knob = $('knob');
let joyId = null, joyC = { x: 0, y: 0 }, lookId = null, lookP = { x: 0, y: 0 };
const joyHome = () => { const r = joy.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
// phones: first touch goes full screen and holds landscape (when the browser allows it)
let fsTried = false;
function goFull() {
  if (fsTried || matchMedia('(display-mode: standalone)').matches) return; fsTried = true;
  const el = document.documentElement;
  try { const p = el.requestFullscreen?.({ navigationUI: 'hide' }); p?.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch (e) {}
}
addEventListener('touchstart', e => {
  unlock(); goFull();
  for (const t of e.changedTouches) {
    const el = t.target.closest?.('[data-act],.slot,button,.chatmenu,.vc,input,.score');
    if (el) continue;
    if (t.clientX < innerWidth * 0.38 && joyId === null) { joyId = t.identifier; joyC = t.clientY > innerHeight * 0.45 ? joyHome() : { x: t.clientX, y: t.clientY }; moveJoy(t); }
    else if (lookId === null) { lookId = t.identifier; lookP = { x: t.clientX, y: t.clientY }; }
  }
}, { passive: true });
addEventListener('touchmove', e => {
  for (const t of e.changedTouches) {
    if (t.identifier === joyId) moveJoy(t);
    if (t.identifier === lookId) { look(t.clientX - lookP.x, t.clientY - lookP.y, 0.0052); lookP = { x: t.clientX, y: t.clientY }; }
  }
}, { passive: true });
const endTouch = e => { for (const t of e.changedTouches) { if (t.identifier === joyId) { joyId = null; input.f = input.s = 0; knob.style.transform = ''; } if (t.identifier === lookId) lookId = null; } };
addEventListener('touchend', endTouch); addEventListener('touchcancel', endTouch);
function moveJoy(t) {
  let dx = t.clientX - joyC.x, dy = t.clientY - joyC.y; const l = Math.hypot(dx, dy), m = 44;
  if (l > m) { dx *= m / l; dy *= m / l; }
  knob.style.transform = `translate(${dx}px,${dy}px)`; input.s = dx / m; input.f = -dy / m;
}
for (const b of document.querySelectorAll('[data-act]')) {
  const a = b.dataset.act;
  const on = e => { e.preventDefault(); unlock(); b.classList.add('down');
    if (a === 'fire') input.fire = true; if (a === 'jump') input.jump = true;
    if (a === 'crouch') { input.down = true; if (!player?.inVeh) input.crouch = !input.crouch; } if (a === 'reload' && player) startReload(player); if (a === 'chat') toggleChat(); if (a === 'veh') enterExit(player);
    // the fire button also aims: dragging it turns the camera
    if (a === 'fire') { const t = e.changedTouches?.[0]; if (t) { b._id = t.identifier; b._p = { x: t.clientX, y: t.clientY }; } } };
  const off = e => { b.classList.remove('down'); if (a === 'fire') input.fire = false; if (a === 'jump') input.jump = false; if (a === 'crouch') input.down = false; };
  b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
  b.addEventListener('mousedown', on); b.addEventListener('mouseup', off); b.addEventListener('mouseleave', off);
  if (a === 'fire') b.addEventListener('touchmove', e => { for (const t of e.changedTouches) if (t.identifier === b._id) { look(t.clientX - b._p.x, t.clientY - b._p.y, 0.0052); b._p = { x: t.clientX, y: t.clientY }; } }, { passive: true });
}

// ------------------------------------------------------------------ HUD
const feedEl = $('feed');
const ICON = { blaster: '<rect x="2" y="5" width="8.5" height="4.5" rx="1.2" fill="currentColor" stroke="none"/><path d="M5 9.5L4 13M11.5 7.2H14M12.5 5.2L13.5 4.2"/>',
  longshot: '<path d="M1.5 8.5H14.5M5.5 5.5H9.5M7.5 5.5V8.5M4.5 8.5L3.5 11.5"/>',
  launcher: '<rect x="2" y="5.5" width="9.5" height="4.5" rx="1" fill="currentColor" stroke="none"/><path d="M11.5 4.5L14 5.5V10L11.5 11M5.5 10V13"/>',
  charge: '<rect x="3.5" y="6" width="9" height="8" rx="2.5" fill="currentColor" stroke="none"/><path d="M8 6V3.5C8 2.5 9.5 2 10.5 2.5M12 2L13 3"/>',
  hammer: '<rect x="3" y="2.5" width="10" height="4.8" rx="1.2" fill="currentColor" stroke="none"/><path d="M8 7.3V13.5"/>',
  fall: '<rect x="5.5" y="2" width="5" height="5" rx="1" fill="currentColor" stroke="none"/><path d="M8 9V14M5.5 11.5L8 14L10.5 11.5"/>',
  crush: '<rect x="2.5" y="3" width="11" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="2.5" y="8.5" width="5" height="4" rx="1" fill="currentColor" stroke="none"/><rect x="8.5" y="8.5" width="5" height="4" rx="1" fill="currentColor" stroke="none"/>',
  jeep: '<path d="M2 10.5V7.5L4.2 5H11.2L13.8 7.5V10.5H2Z" fill="currentColor" stroke="none"/><circle cx="4.8" cy="11.5" r="1.4" fill="currentColor" stroke="none"/><circle cx="11.2" cy="11.5" r="1.4" fill="currentColor" stroke="none"/>' };
const icon = how => `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${ICON[how] || ICON.fall}</svg>`;
// light packs get a dark symbol so it stays readable
const light = hex => { const n = parseInt(hex.slice(1), 16); return ((n >> 16) * 299 + ((n >> 8) & 255) * 587 + (n & 255) * 114) / 1000 > 150; };
// an elimination shows as a phone-style notification, in the colour of the tool that did it
const HOW = { blaster: 'مُطلق الطاقة', longshot: 'القنّاص', launcher: 'القاذف', charge: 'عبوة الهدم', hammer: 'مطرقة البناء' };
function feed(by, u, how) {
  const d = document.createElement('div'), mine = by?.isPlayer || u.isPlayer;
  const killer = by && by !== u, pk = killer ? gunPack(by.outfit?.gun) : null;
  const col = killer ? (pk?.main || '#2C2F33') : '#2C2F33', dark = killer ? (pk?.dark || '#3A3E44') : '#3A3E44';
  d.className = 'nt' + (mine ? ' mine' : ''); d.style.setProperty('--c', col); d.style.setProperty('--cd', dark); if (light(col)) d.style.setProperty('--ic', '#181C2A');
  const what = killer ? `<b class="${cl(by.team)}">${esc(by.name)}</b> <span class="v">أقصى</span> <b class="${cl(u.team)}">${esc(u.name)}</b>${HOW[how] ? ` <small>بـ${HOW[how]}</small>` : ''}`
    : `<b class="${cl(u.team)}">${esc(u.name)}</b> <span class="v">${how === 'fall' ? 'وقع من فوق' : how === 'crush' ? 'وقعت عليه حيطة' : how === 'jeep' ? 'خبطتو سيارة' : 'طلع من الجولة'}</span>`;
  d.innerHTML = `<i>${icon(how)}</i><div class="t">${what}</div>`;
  noteEl.prepend(d); while (noteEl.children.length > 3) noteEl.lastChild.remove();
  if (mine && !TEST) sfx.ui();
  setTimeout(() => { d.classList.add('out'); setTimeout(() => d.remove(), 350); }, 3600);
}
const noteEl = $('notes');
const muted = new Set();   // players this person chose not to hear (this session)
function chatLine(u, text, fromNet = false) {
  if (fromNet && muted.has(u.id)) return;
  if (!fromNet && !u.remote) nsend({ t: 'chat', id: u.id, text });
  const d = document.createElement('div'); d.className = 'c';
  d.innerHTML = `<span class="${cl(u.team)}">${esc(u.name)}:</span><span>${esc(text)}</span>`;
  feedEl.prepend(d); while (feedEl.children.length > 5) feedEl.lastChild.remove();
  setTimeout(() => d.remove(), 6000);
  u.say = text; u.sayT = 3.5;
}
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
let toastT = 0;
function toast(t) { const e = $('toast'); e.textContent = t; e.classList.add('on'); toastT = 2.2; }
let hitT = 0;
function hitMarker(kill) { const h = $('hit'); h.classList.add('on'); h.classList.toggle('kill', kill); hitT = 0.12; }
function hurtFx() { $('vign').style.opacity = 1; setTimeout(() => $('vign').style.opacity = player && player.hp < 35 ? 0.6 : 0, 180); }
const dmgEls = [];
function popDmg(u, n, head) {
  const e = document.createElement('div'); e.className = 'dmg' + (head ? ' h' : ''); e.textContent = '-' + n;
  $('hud').appendChild(e); dmgEls.push({ e, p: new THREE.Vector3(u.pos.x + (Math.random() - 0.5) * 0.6, u.pos.y + 2.1, u.pos.z), t: 0.8 });
}
function pips(el, n) { el.innerHTML = Array.from({ length: 10 }, (_, i) => `<i class="${i < Math.round(n / WIN_SCORE * 10) ? '' : 'o'}"></i>`).join(''); }
let lastHud = '';
function hud() {
  const m = Math.max(0, Math.ceil(clock)), s = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
  const key = score.A + '|' + score.B + '|' + s + '|' + zoneOwner + '|' + (player?.hp | 0) + '|' + (cores ? cores.A.left + ',' + cores.B.left : '');
  if (key === lastHud) return; lastHud = key;
  $('sa').textContent = score[ME()]; $('sb').textContent = score[OTHER()]; $('clock').textContent = s;
  pips($('pa'), score[ME()]); pips($('pb'), score[OTHER()]);
  const zn = ZONE_NAME[map.id] || 'الساحة';
  if (mode === 'core' && cores) { const pct = t => Math.max(0, Math.round((cores[t].left - (CORE_N - CORE_NEED)) / CORE_NEED * 100)); $('obj').innerHTML = `هدم · كسّروا نواة الأزرق <b style="color:var(--b)">${pct(OTHER())}%</b> · نواتكم <b>${pct(ME())}%</b>`; }
  else if (mode === 'tdm') $('obj').innerHTML = `اشتباك · أول فريق بيوصل <b>${WIN_SCORE}</b> إقصاء بيربح`;
  else $('obj').innerHTML = zoneOwner === ME() ? `<b>${zn}</b> إلكم · كل ${ZONE_EVERY} ثواني نقطة` : zoneOwner ? `الأزرق ماسكين <b style="color:var(--b)">${zn}</b> · رجّعوه` : `احتلّوا <b>${zn}</b> · ${WIN_SCORE} نقطة بتربح`;
  if (player) {
    const hp = Math.max(0, player.hp | 0); $('hpn').textContent = hp; $('hpbar').style.width = hp + '%'; $('hpbar').classList.toggle('low', hp < 35);
  }
}
function refreshAmmo() {
  if (!player) return;
  const v = player.inVeh;
  if (v && isDriver(player)) { $('mag').textContent = Math.max(0, v.hp | 0); $('resv').textContent = ' / ' + (v.kind === 'jeep' ? 300 : 400); $('wname').textContent = v.kind === 'heli' ? 'هليكوبتر · صواريخ' : 'جيب'; return; }
  const k = weapon(player), W = WEAPONS[k], a = player.ammo[k];
  $('mag').textContent = a.mag; $('resv').textContent = W.build ? ' مكعّب' : ' / ' + a.res;
  $('wname').innerHTML = player.reloadT > 0 ? '<span class="rl">عم يعبّي...</span>' : W.name;
  $('hint').textContent = W.build ? 'صوّب على حيط أو أرض وكبّس · بتحط مكعّب' : k === 'charge' ? 'ارميها عالحيط · بتنفجر بعد ثانيتين' : k === 'longshot' ? (touch ? '' : 'الزر اليمين للتقريب') : '';
  if (v && !touch) $('hint').textContent = 'E لتنزل · إنت قاعد ورا: صوّب وطخّ';
}
let icons = {};
function makeIcons() {
  const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  r.setSize(116, 80); r.outputColorSpace = THREE.SRGBColorSpace;
  const cam = new THREE.PerspectiveCamera(30, 116 / 80, 0.1, 20); cam.position.set(0, 0.2, 4.2); cam.lookAt(0, 0, 0);
  for (const k of ORDER) {
    const s = new THREE.Scene(); s.add(new THREE.HemisphereLight('#FFFFFF', '#666', 3.4));
    const d = new THREE.DirectionalLight('#FFFFFF', 3.5); d.position.set(2, 4, 5); s.add(d);
    const g = tool(k, TEAM.A); g.rotation.set(0.1, -Math.PI / 2, 0);
    const bb = new THREE.Box3().setFromObject(g), sz = bb.getSize(new THREE.Vector3()), c = bb.getCenter(new THREE.Vector3());
    g.position.sub(c); const sc = 2.9 / Math.max(sz.x, sz.y * 2.2, sz.z); g.scale.setScalar(sc); g.position.multiplyScalar(sc);
    s.add(g); r.render(s, cam); icons[k] = r.domElement.toDataURL();
  }
  r.dispose();
}
function refreshHot() {
  if (!player) return;
  $('hot').innerHTML = ORDER.map((k, i) => {
    const owned = player.kit.includes(k), idx = player.kit.indexOf(k);
    return `<div class="slot p${owned && idx === player.wi ? ' on' : ''}" data-i="${idx}" style="${owned ? '' : 'opacity:.45'}"><span class="k">${owned ? idx + 1 : ''}</span><img src="${icons[k]}" alt="">${owned ? '' : `<small>مستوى ${WEAPONS[k].lvl}</small>`}</div>`;
  }).join('');
  for (const s of $('hot').children) s.addEventListener('pointerdown', e => { e.stopPropagation(); unlock(); if (+s.dataset.i >= 0) selectWeapon(player, +s.dataset.i); });
  refreshAmmo();
}
const chatMenu = $('chatmenu');
chatMenu.innerHTML = CHAT.map(c => `<button>${c}</button>`).join('');
chatMenu.addEventListener('click', e => { const b = e.target.closest('button'); if (b && player) { chatLine(player, b.textContent); sfx.ui(); chatMenu.hidden = true; } });
function toggleChat() { chatMenu.hidden = !chatMenu.hidden; }

// name tags above people
const tagsEl = $('tags');
function updateTags() {
  const w = innerWidth, h = innerHeight;
  for (const u of units) {
    if (u.isPlayer) continue;
    let show = u.alive;
    const p = tmpV.set(u.pos.x, u.pos.y + (u.crouch ? CROUCH_H : HEIGHT) + 0.35, u.pos.z);
    const dist = p.distanceTo(camera.position);
    if (show && u.team !== ME()) show = dist < 55 && u.seenT > 0;
    if (show && u.team === ME()) show = dist < 90;
    if (show) { p.project(camera); show = p.z < 1 && Math.abs(p.x) < 1.1 && Math.abs(p.y) < 1.1; }
    if (!show) { if (u.tag) u.tag.style.display = 'none'; continue; }
    if (!u.tag) { u.tag = document.createElement('div'); u.tag.className = 'tag ' + cl(u.team); tagsEl.appendChild(u.tag); }
    const html = (u.sayT > 0 ? `<em>${esc(u.say)}</em>` : '') + `${esc(u.name)}<i><u style="width:${Math.max(0, u.hp)}%"></u></i>`;
    if (u.tag._h !== html) { u.tag.innerHTML = html; u.tag._h = html; }
    u.tag.style.display = ''; u.tag.style.left = ((p.x + 1) / 2 * w) + 'px'; u.tag.style.top = ((1 - p.y) / 2 * h) + 'px';
    u.tag.style.opacity = Math.max(0.35, 1 - dist / 90);
  }
  for (let i = dmgEls.length - 1; i >= 0; i--) {
    const d = dmgEls[i]; d.t -= 1 / 60; d.p.y += 0.02;
    if (d.t <= 0) { d.e.remove(); dmgEls.splice(i, 1); continue; }
    const p = tmpV.copy(d.p).project(camera);
    d.e.style.left = ((p.x + 1) / 2 * w) + 'px'; d.e.style.top = ((1 - p.y) / 2 * h) + 'px'; d.e.style.opacity = Math.min(1, d.t * 3);
  }
}

// minimap: top view of the blocks, redrawn every couple of seconds so holes show up
const mapCv = $('map'), mctx = mapCv.getContext('2d');
let mapImg = null, mapImgT = 0;
function drawMapImage() {
  const c = document.createElement('canvas'); c.width = world.sx; c.height = world.sz;
  const g = c.getContext('2d'), img = g.createImageData(world.sx, world.sz);
  const rgb = COLOR.map(h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]);
  for (let z = 0; z < world.sz; z++) for (let x = 0; x < world.sx; x++) {
    const y = world.top(x, z), v = world.get(x, y, z), [r, gg, b] = rgb[v] || [0, 0, 0], k = 0.55 + Math.min(1, y / 26) * 0.6;
    const i = (z * world.sx + x) * 4; img.data[i] = r * k; img.data[i + 1] = gg * k; img.data[i + 2] = b * k; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0); mapImg = c;
}
function drawMinimap() {
  if (!mapImg) return;
  const S = mapCv.width, k = S / world.sx;
  mctx.save(); mctx.fillStyle = map.id === 'dock' ? '#2F6F8F' : map.id === 'towers' ? '#5E5B55' : map.id === 'souk' ? '#B59A6E' : map.id === 'site' || map.id === 'quarry' || map.theme === 'ruins' ? '#6E5640' : map.theme === 'beach' ? '#C9AE82' : map.theme === 'desert' ? '#B59A6E' : map.theme === 'winter' ? '#C9CBC6' : map.theme === 'industry' || map.theme === 'city' ? '#5E5B55' : map.id === 'stadium' ? '#5E5B55' : '#4A6E3A'; mctx.fillRect(0, 0, S, S);
  // the map turns with the player, "forward" is up
  mctx.translate(S / 2, S / 2); mctx.rotate(player ? player.yaw - Math.PI : 0); mctx.scale(1.6, 1.6);
  const px = player ? player.pos.x : world.sx / 2, pz = player ? player.pos.z : world.sz / 2;
  mctx.translate(-px * k, -pz * k); mctx.imageSmoothingEnabled = false;
  mctx.drawImage(mapImg, 0, 0, S, S);
  mctx.strokeStyle = zoneOwner ? tc(zoneOwner) : '#FFFFFF'; mctx.lineWidth = 2.5; mctx.setLineDash([5, 4]);
  if (mode === 'core' && cores) { mctx.setLineDash([]); for (const t of ['A', 'B']) { const c = cores[t]; mctx.fillStyle = tc(t); mctx.fillRect((c.x - 2) * k, (c.z - 2) * k, 5 * k, 5 * k); mctx.strokeStyle = '#3FE0C5'; mctx.strokeRect((c.x - 2) * k, (c.z - 2) * k, 5 * k, 5 * k); } }
  else if (mode === 'zone') { mctx.beginPath(); mctx.arc(zone.x * k, zone.z * k, zone.r * k, 0, 7); mctx.stroke(); } mctx.setLineDash([]);
  for (const u of units) {
    if (!u.alive || u.isPlayer) continue;
    if (u.team !== ME() && !(u.seenT > 0)) continue;
    mctx.fillStyle = tc(u.team); mctx.beginPath(); mctx.arc(u.pos.x * k, u.pos.z * k, 3.4, 0, 7); mctx.fill();
  }
  mctx.restore();
  // me: arrow in the middle
  mctx.fillStyle = '#FFFFFF'; mctx.beginPath(); mctx.moveTo(S / 2, S / 2 - 9); mctx.lineTo(S / 2 + 6, S / 2 + 6); mctx.lineTo(S / 2, S / 2 + 2); mctx.lineTo(S / 2 - 6, S / 2 + 6); mctx.closePath(); mctx.fill();
}

// ------------------------------------------------------------------ camera
const KICK = { blaster: 0.008, launcher: 0.05, charge: 0.02, longshot: 0.06 };
let recoil = 0;
const crossEl = document.getElementById('cross');
function crossPulse() { if (!crossEl) return; crossEl.classList.remove('pulse'); void crossEl.offsetWidth; crossEl.classList.add('pulse'); }
let shakeA = 0, deadCam = null, camPos = new THREE.Vector3(), camInit = false;
function shake(p, k) { shakeA = Math.max(shakeA, k * near(p)); }
function near(p) { const d = camera.position.distanceTo(p); return Math.max(0.08, Math.min(1, 1 - d / 80)); }
function focusTarget() { return player; }
const FIXCAM = Q.get('cam')?.split(',').map(Number);
function updateCamera(dt) {
  const u = player;
  if (FIXCAM) { camera.position.set(FIXCAM[0], FIXCAM[1], FIXCAM[2]); camera.lookAt(FIXCAM[3], FIXCAM[4], FIXCAM[5]); for (const v of units) v.root.visible = v.alive; return; }
  if (!u) return;
  if (!u.alive && deadCam) {
    // look at where you went down from a little above
    const want = deadCam.clone().add(new THREE.Vector3(Math.sin(u.yaw) * -6, 5, Math.cos(u.yaw) * -6));
    camPos.lerp(want, Math.min(1, dt * 2)); camera.position.copy(camPos); camera.lookAt(deadCam); return;
  }
  u.camLift = (u.camLift || 0) * Math.max(0, 1 - dt * 12);
  const zoom = u.zoom, h = u.crouch ? CROUCH_H : HEIGHT;
  const pivot = new THREE.Vector3(u.pos.x, u.pos.y + h - 0.15 + u.camLift, u.pos.z);
  // under a low ceiling the head can poke into a block: lower the eye until it is in the air
  while (pivot.y > u.pos.y + 0.6 && world.get(Math.floor(pivot.x), Math.floor(pivot.y), Math.floor(pivot.z))) pivot.y -= 0.25;
  const dir = aimDir(u), right = new THREE.Vector3(Math.cos(u.yaw), 0, -Math.sin(u.yaw)).negate();
  const back = isDriver(u) ? (u.inVeh.kind === 'heli' ? 10 : 6.5) : zoom ? 1.4 : 3.4, side = zoom ? 0.55 : 0.85;
  const shoulder = pivot.clone().addScaledVector(right, side);
  let want = shoulder.clone().addScaledVector(dir, -back).add(new THREE.Vector3(0, 0.25, 0));
  // keep the camera out of walls
  const d = want.clone().sub(pivot), L = d.length(); d.normalize();
  const hit = world.raycast(pivot, d, L + 0.3, true);
  if (hit) want = pivot.clone().addScaledVector(d, Math.max(0.3, hit.t - 0.3));
  if (!camInit) { camPos.copy(want); camInit = true; }
  camPos.lerp(want, Math.min(1, dt * 22));
  camera.position.copy(camPos);
  const fov = zoom ? (weapon(u) === 'longshot' ? 28 : 52) : 70; camera.fov += (fov - camera.fov) * Math.min(1, dt * 12); camera.updateProjectionMatrix();
  camera.lookAt(camPos.clone().addScaledVector(dir, 50).add(tmpV.set(0, recoil * 50, 0)));
  recoil *= Math.max(0, 1 - dt * 14);
  if (shakeA > 0.01) { camera.position.x += (Math.random() - 0.5) * shakeA * 0.4; camera.position.y += (Math.random() - 0.5) * shakeA * 0.4; shakeA *= Math.max(0, 1 - dt * 8); }
  for (const v of units) v.root.visible = v.alive && (v === u ? camPos.distanceTo(pivot) > 0.8 : camPos.distanceTo(tmpV.set(v.pos.x, v.pos.y + 1, v.pos.z)) > 1.6);
}

// ------------------------------------------------------------------ animation of the block people
function animate(u, dt) {
  u.root.position.copy(u.pos); u.model.rotation.y = u.yaw;
  const sp = Math.hypot(u.vel.x, u.vel.z), ud = u.model.userData;
  u.walk += dt * sp * 1.9;
  const sw = Math.sin(u.walk) * Math.min(1, sp / 4) * 0.7;
  const k = weapon(u);
  for (const t of ORDER) u.tools[t].visible = t === k;
  if (u.crouch) { ud.legL.rotation.x = -1.2 + sw * 0.3; ud.legR.rotation.x = 0.3 - sw * 0.3; u.model.position.y = -0.3; }
  else { ud.legL.rotation.x = sw; ud.legR.rotation.x = -sw; u.model.position.y = 0; }
  if (!u.onGround && !u.crouch) { ud.legL.rotation.x = -0.5; ud.legR.rotation.x = 0.3; }
  u.kick = Math.max(0, u.kick - dt * 10);
  u.pivot.rotation.x = -u.pitch; u.pivot.position.z = -u.kick * 0.08;
  const arm = -1.45 - u.pitch;
  ud.armR.rotation.x = arm; ud.armL.rotation.x = arm + 0.1; ud.armL.rotation.z = -0.5;
  if (k === 'hammer') { ud.armR.rotation.x = arm + u.kick * 0.8; u.pivot.rotation.x = -u.pitch + u.kick * 0.9; }
  ud.head.rotation.x = -u.pitch * 0.5;
}

// ------------------------------------------------------------------ zone (the objective in the middle)
let zoneMesh = null;
function makeZone() {
  const x = world.sx / 2, z = world.sz / 2, y = findStand(x, z);
  zone = { x, z, y, r: map.id === 'valley' ? 8 : 9 };
  drop(zoneMesh);
  zoneMesh = new THREE.Group();
  const ring = new THREE.Mesh(new THREE.RingGeometry(zone.r - 0.35, zone.r, 64), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.75, side: THREE.DoubleSide, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.06; zoneMesh.add(ring);
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(zone.r, zone.r, 2.2, 64, 1, true), new THREE.MeshBasicMaterial({ color: '#FFFFFF', transparent: true, opacity: 0.08, side: THREE.DoubleSide, depthWrite: false }));
  wall.position.y = 1.1; zoneMesh.add(wall);
  zoneMesh.position.set(x, y, z); zoneMesh.userData = { ring, wall }; scene.add(zoneMesh);
}
let zonePrev = null;
function updateZone(dt) {
  const inA = units.filter(u => u.alive && u.team === 'A' && Math.hypot(u.pos.x - zone.x, u.pos.z - zone.z) < zone.r).length;
  const inB = units.filter(u => u.alive && u.team === 'B' && Math.hypot(u.pos.x - zone.x, u.pos.z - zone.z) < zone.r).length;
  if (isHost) { if (inA && !inB) zoneOwner = 'A'; else if (inB && !inA) zoneOwner = 'B'; }
  if (zonePrev !== zoneOwner) { zonePrev = zoneOwner; zoneT = 0; if (player) toast(zoneOwner === ME() ? `فريقك أخد ${ZONE_NAME[map.id] || 'الساحة'}!` : `الأزرق أخدوا ${ZONE_NAME[map.id] || 'الساحة'}`); }
  if (isHost && zoneOwner && !(inA && inB)) { zoneT += dt; if (zoneT >= ZONE_EVERY) { zoneT = 0; score[zoneOwner]++; checkWin(); } }
  const c = zoneOwner ? tc(zoneOwner) : '#FFFFFF';
  zoneMesh.userData.ring.material.color.set(c); zoneMesh.userData.wall.material.color.set(c);
  zoneMesh.userData.wall.material.opacity = 0.06 + Math.sin(performance.now() / 300) * 0.03 + (inA && inB ? 0.08 : 0);
}


// ------------------------------------------------------------------ demolition: each team has a 3x3x3 power core in front of its base
const CORE_N = 27, CORE_NEED = 20;   // break 20 of the 27 core blocks to win
let cores = null, coreMeshes = [];
function placeCores() {
  cores = {};
  for (const t of ['A']) {
    const s = map.spawns[t]; let cx = Math.round(s.reduce((a, b) => a + b[0], 0) / s.length); const cz0 = s.reduce((a, b) => a + b[1], 0) / s.length;
    // try spots beside the base (not in the gate or on the road out) and take the one with the least in the way.
    // offsets flip with the side of the map, so both teams get the same spot on a mirrored map
    const dir = Math.sign(world.sz / 2 - cz0) || 1; let best = null;
    for (const [ox, oz] of [[9, 7], [-9, 7], [12, 3], [-12, 3], [7, 11], [-7, 11], [0, 9]]) {
      const x = cx + ox * dir, z = Math.round(cz0 + oz * dir), yy = findStand(x, z); let cost = Math.abs(yy - findStand(cx, Math.round(cz0))) * 6 + (ox === 0 ? 12 : 0);   // straight out of the gate is the enemy's road in
      for (let y2 = yy; y2 < yy + 5; y2++) for (let z2 = z - 2; z2 <= z + 2; z2++) for (let x2 = x - 2; x2 <= x + 2; x2++) if (world.blocks(x2, y2, z2)) cost++;
      for (let z2 = z - 2; z2 <= z + 2; z2++) for (let x2 = x - 2; x2 <= x + 2; x2++) if (world.get(x2, yy - 1, z2) === B.ASPHALT) cost += 2;   // keep off roads
      if (!best || cost < best.cost) best = { x, z, cost };
    }
    const cz = best.z, y = findStand(best.x, cz); cx = best.x;
    for (let yy = y; yy < y + 5; yy++) for (let zz = cz - 2; zz <= cz + 2; zz++) for (let xx = cx - 2; xx <= cx + 2; xx++) world.set(xx, yy, zz, B.AIR);
    for (let yy = y; yy < y + 3; yy++) for (let zz = cz - 1; zz <= cz + 1; zz++) for (let xx = cx - 1; xx <= cx + 1; xx++) world.set(xx, yy, zz, B.CORE);
    cores[t] = { x: cx, y, z: cz, left: CORE_N };
  }
  // team B's core is the exact mirror of A's (maps are turned 180° around the centre)
  const a = cores.A, bx = world.sx - 1 - a.x, bz = world.sz - 1 - a.z, by = findStand(bx, bz);
  for (let yy = by; yy < by + 5; yy++) for (let zz = bz - 2; zz <= bz + 2; zz++) for (let xx = bx - 2; xx <= bx + 2; xx++) world.set(xx, yy, zz, B.AIR);
  for (let yy = by; yy < by + 3; yy++) for (let zz = bz - 1; zz <= bz + 1; zz++) for (let xx = bx - 1; xx <= bx + 1; xx++) world.set(xx, yy, zz, B.CORE);
  cores.B = { x: bx, y: by, z: bz, left: CORE_N };
}
// which team is doing the damage right now; its own core blocks are skipped
let guardTeam = null;
function coreGuard(x, y, z, v) {
  if (v !== B.CORE || !guardTeam || !cores) return false;
  const c = cores[guardTeam]; return Math.abs(x - c.x) <= 1 && Math.abs(z - c.z) <= 1;
}
const asTeam = (t, f) => { const g = guardTeam; guardTeam = t || null; try { return f(); } finally { guardTeam = g; } };
function coreLeft(t) {
  const c = cores[t]; let n = 0;
  for (let yy = c.y; yy < c.y + 3; yy++) for (let zz = c.z - 1; zz <= c.z + 1; zz++) for (let xx = c.x - 1; xx <= c.x + 1; xx++) if (world.get(xx, yy, zz) === B.CORE) n++;
  return n;
}
function makeCoreMarks() {
  for (const m of coreMeshes) drop(m); coreMeshes = [];
  if (mode !== 'core') return;
  for (const t of ['A', 'B']) {
    const c = cores[t], beam = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 22, 8, 1, true), new THREE.MeshBasicMaterial({ color: tc(t), transparent: true, opacity: 0.45, depthWrite: false }));
    beam.position.set(c.x + 0.5, c.y + 14, c.z + 0.5); scene.add(beam); coreMeshes.push(beam);
  }
}
let coreT = 0, corePrev = {}, coreWarn = 0;
function updateCores(dt) {
  if ((coreT -= dt) > 0) return; coreT = 0.4;
  for (const t of ['A', 'B']) {
    const n = coreLeft(t); cores[t].left = n;
    if (corePrev[t] !== undefined && n < corePrev[t] && t === ME() && performance.now() - coreWarn > 10000) { coreWarn = performance.now(); toast('نواتكم عم تنضرب! ارجعوا احموها'); sfx.alarm(); }
    corePrev[t] = n;
    if (isHost) score[t === 'A' ? 'B' : 'A'] = Math.min(WIN_SCORE, Math.round((CORE_N - n) / CORE_NEED * WIN_SCORE));
  }
  for (const m of coreMeshes) m.material.opacity = 0.35 + Math.sin(performance.now() / 250) * 0.1;
  if (isHost) checkWin();
}

// ------------------------------------------------------------------ jeeps: one per team, drive into walls to break them
let vehicles = [];
const VR = 1.25, VH = 1.7;
function makeVehicles() {
  for (const v of vehicles) drop(v.mesh);
  vehicles = [];
  // big maps get a second jeep per team so the long way to the middle is not a walk
  for (const team of ['A', 'B']) for (const [kind, slot] of world.sx > 120 ? [['jeep', 0], ['jeep', 1], ['heli', 0]] : [['jeep', 0], ['heli', 0]]) {
    const mesh = kind === 'jeep' ? jeep(tc(team)) : heli(tc(team)); mesh.scale.setScalar(kind === 'jeep' ? 0.85 : 0.8); mesh.traverse(o => { if (o.isMesh) o.castShadow = true; });
    scene.add(mesh);
    const v = { id: (kind === 'jeep' ? (slot ? 'w' : 'v') : 'h') + team, kind, team, slot, mesh, rotor: kind === 'heli' ? mesh.children.find(c => c.isGroup) : null,
      pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, speed: 0, vy: 0, hp: kind === 'jeep' ? 300 : 400, driver: null, dead: 0, net: null, cool: 0 };
    placeVehicle(v); vehicles.push(v);
  }
}
function placeVehicle(v) {
  const s = map.spawns[v.team], cx = s.reduce((a, b) => a + b[0], 0) / s.length, cz = s.reduce((a, b) => a + b[1], 0) / s.length;
  // in front of the base, on the first free spot
  const dir = cz < world.sz / 2 ? 1 : -1;
  const far = v.kind === 'heli' ? 22 : 14, off = v.kind === 'heli' ? (v.team === 'A' ? -14 : 14) : v.slot ? (v.team === 'A' ? 9 : -9) : 0, R0 = v.kind === 'heli' ? 2.2 : VR;
  let x = cx + off, z = cz + far * dir;
  search: for (let r = 0; r < 20; r++) for (const dx of [0, r, -r]) for (const dz of [0, r, -r]) {
    const tx = cx + off + dx, tz = cz + far * dir + dz, ty = findStand(tx, tz);
    if (ty < 14 && !vcollide(tx, ty, tz, R0, v.kind === 'heli' ? 3.2 : VH)) { x = tx; z = tz; break search; }
  }
  v.pos.set(x, findStand(x, z), z); v.yaw = v.team === 'A' ? 0 : Math.PI; v.speed = 0; v.vy = 0; v.vel.set(0, 0, 0); v.hp = v.kind === 'jeep' ? 300 : 400; v.dead = 0; v.mesh.visible = true;
}
const vehMine = v => v.driver ? !v.driver.remote : isHost;
function vcollide(x, y, z, R = VR, H = VH) {
  for (let yy = Math.floor(y + 0.05); yy <= Math.floor(y + H); yy++) for (let zz = Math.floor(z - R); zz <= Math.floor(z + R); zz++) for (let xx = Math.floor(x - R); xx <= Math.floor(x + R); xx++)
    if (world.blocks(xx, yy, zz)) return { x: xx, y: yy, z: zz };
  return null;
}
// a free seat near this unit: the driver's seat, or the jeep's back seat when someone is driving
// measured flat on the ground (a jeep parked on a step still counts) and the closest one wins
function nearVehicle(u, reach = 1) {
  let best = null, bd = Infinity;
  for (const v of vehicles) {
    if (v.dead || !(!v.driver || (v.kind === 'jeep' && !v.pass && v.team === u.team))) continue;
    const d = Math.hypot(v.pos.x - u.pos.x, v.pos.z - u.pos.z);
    if (d < (v.kind === 'heli' ? 5.5 : 4.6) * reach && Math.abs(v.pos.y - u.pos.y) < 3.5 * reach && d < bd) { bd = d; best = v; }
  }
  return best;
}
const isDriver = u => !!u?.inVeh && u.inVeh.driver === u;
function leaveSeat(u) { const v = u.inVeh; if (!v) return; if (v.driver === u) v.driver = null; if (v.pass === u) v.pass = null; u.inVeh = null; }
function enterExit(u) {
  if (!u || !u.alive) return;
  if (u.inVeh) { const v = u.inVeh, was = isDriver(u); leaveSeat(u); u.pos.set(v.pos.x + Math.cos(v.yaw) * 2.6, findStand(v.pos.x + Math.cos(v.yaw) * 2.6, v.pos.z - Math.sin(v.yaw) * 2.6), v.pos.z - Math.sin(v.yaw) * 2.6); if (v.kind === 'heli' && v.pos.y - u.pos.y > 4) u.prot = 0; u.crouch = false; if (was) vehSend(v); sfx.ui(); return; }
  const v = nearVehicle(u); if (!v) return;
  if (v.team !== u.team) { toast('هاي سيارة الفريق التاني'); return; }
  if (v.driver) { v.pass = u; u.inVeh = v; u.crouch = false; if (u.isPlayer) toast('قعدت ورا · صوّب وطخّ وصاحبك بسوق'); sfx.ui(); return; }
  v.driver = u; u.inVeh = v; vehSend(v); sfx.ui();
}
function driveVehicle(v, thr, steer, dt) {
  v.speed += thr * (thr * v.speed < 0 ? 30 : 16) * dt;
  v.speed *= 1 - Math.min(1, (thr ? 0.4 : 1.6) * dt);
  v.speed = Math.max(-7, Math.min(17, v.speed));
  v.yaw -= steer * dt * 1.9 * Math.sign(v.speed) * Math.min(1, Math.abs(v.speed) / 4);
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw), d = v.speed * dt;
  const nx = v.pos.x + fx * d, nz = v.pos.z + fz * d;
  let hit = vcollide(nx, v.pos.y, nz);
  if (!hit) v.pos.set(nx, v.pos.y, nz);
  else if (!vcollide(nx, Math.floor(v.pos.y) + 1.001, nz) && v.vy <= 0.1) v.pos.set(nx, Math.floor(v.pos.y) + 1.001, nz);
  else {
    // ram: break what is in front if going fast, otherwise just stop
    if (Math.abs(v.speed) > 7) {
      const broken = [];
      for (let yy = Math.floor(v.pos.y); yy <= Math.floor(v.pos.y + VH); yy++) for (let k = -1; k <= 1; k++) {
        const bx = Math.floor(nx + fx * 0.8 + Math.cos(v.yaw) * k), bz = Math.floor(nz + fz * 0.8 - Math.sin(v.yaw) * k);
        const b0 = world.get(bx, yy, bz), r = asTeam(v.team, () => world.hit(bx, yy, bz, 3));
        if (b0) { nsend({ t: 'blk', x: bx, y: yy, z: bz, a: 3, tm: v.team }); spawnDebris(bx + 0.5, yy + 0.5, bz + 0.5, COLOR[b0], r ? 4 : 1, 6, 0.4, 1.4); }
        if (r) broken.push({ x: bx, y: yy, z: bz, v: r });
      }
      if (broken.length) { afterBreak(broken, v.driver); if (v.driver) v.driver.broke += broken.length; sfx.crumble(near(v.pos)); shake(v.pos, 0.5); }
      v.hp -= 6;
    }
    v.speed *= -0.25;
  }
  v.vy -= 26 * dt;
  if (!vcollide(v.pos.x, v.pos.y + v.vy * dt, v.pos.z)) v.pos.y += v.vy * dt; else { if (v.vy < 0) v.pos.y = Math.floor(v.pos.y + v.vy * dt) + 1; v.vy = 0; }
  if (v.pos.y < -8) v.hp = 0;
  // run people over
  if (Math.abs(v.speed) > 6) for (const u of units) {
    if (!u.alive || u.inVeh || u.team === v.team) continue;   // riders are safe from their own jeep
    if (Math.hypot(u.pos.x - v.pos.x, u.pos.z - v.pos.z) < VR + 0.5 && Math.abs(u.pos.y - v.pos.y) < 1.6) damage(u, Math.abs(v.speed) * 6, v.driver, 'jeep');
  }
}

// helicopter: joystick flies, jump = up, crouch = down, fire = rockets from the nose
const HR = 1.7, HH = 2.6;
function flyVehicle(v, thr, steer, lift, dt) {
  const piloted = !!v.driver;
  v.yaw -= steer * dt * 1.7;
  const fx = Math.sin(v.yaw), fz = Math.cos(v.yaw);
  v.vel.x += fx * thr * 16 * dt; v.vel.z += fz * thr * 16 * dt;
  v.vel.y += (piloted ? lift * 14 + 0.0 : -18) * dt;
  if (piloted && !lift) v.vel.y *= 1 - Math.min(1, dt * 2.5);          // hover
  v.vel.x *= 1 - Math.min(1, dt * 0.9); v.vel.z *= 1 - Math.min(1, dt * 0.9);
  const hs = Math.hypot(v.vel.x, v.vel.z); if (hs > 20) { v.vel.x *= 20 / hs; v.vel.z *= 20 / hs; }
  v.vel.y = Math.max(-16, Math.min(8, v.vel.y));
  if (v.pos.y > world.sy + 14 && v.vel.y > 0) v.vel.y = 0;
  for (const ax of ['x', 'y', 'z']) {
    const n = v.pos.clone(); n[ax] += v.vel[ax] * dt;
    if (n.x < 2 || n.z < 2 || n.x > world.sx - 2 || n.z > world.sz - 2) { v.vel[ax] = 0; continue; }
    if (vcollide(n.x, n.y, n.z, HR, HH)) { const sp = Math.abs(v.vel[ax]); if (sp > 9) { v.hp -= sp * 4; shake(v.pos, 0.6); sfx.crumble(near(v.pos)); } v.vel[ax] *= ax === 'y' ? 0 : -0.3; }
    else v.pos[ax] = n[ax];
  }
  if (v.rotor) v.rotor.rotation.y += dt * (piloted ? 28 : 4);
  v.mesh.rotation.x = 0;
  v.tilt = (v.tilt || 0) + ((thr * 0.18) - (v.tilt || 0)) * Math.min(1, dt * 4);
  v.cool -= dt;
}
function heliFire(v, u) {
  if (v.cool > 0) return; v.cool = 0.9;
  const d = (u.isPlayer && !TEST) ? camera.getWorldDirection(new THREE.Vector3()) : aimDir(u);
  const from = v.pos.clone().add(new THREE.Vector3(Math.sin(v.yaw) * 2.6, 0.9, Math.cos(v.yaw) * 2.6));
  launch(u, 'launcher', from, d); nsend({ t: 'proj', id: u.id, k: 'launcher', p: v3(from), d: v3(d) }); sfx.launcher(near(from));
}
function updateVehicles(dt) {
  for (const v of vehicles) {
    if (v.dead > 0) { v.dead -= dt; if (v.dead <= 0 && vehMine(v)) { placeVehicle(v); vehSend(v); } continue; }
    if (vehMine(v)) {
      let thr = 0, steer = 0;
      const d = v.driver;
      if (d?.isPlayer && !paused && state === 'play') {
        thr = (input.keys.KeyW || input.keys.ArrowUp ? 1 : 0) - (input.keys.KeyS || input.keys.ArrowDown ? 1 : 0) + input.f;
        steer = (input.keys.KeyD || input.keys.ArrowRight ? 1 : 0) - (input.keys.KeyA || input.keys.ArrowLeft ? 1 : 0) + input.s;
        thr = Math.max(-1, Math.min(1, thr)); steer = Math.max(-1, Math.min(1, steer));
      } else if (d?.bot && !d.isPlayer && d.ai.goal && v.kind === 'jeep') {
        // bot driver: head for its goal, back up and turn when stuck
        const want = Math.atan2(d.ai.goal.x - v.pos.x, d.ai.goal.z - v.pos.z), a = angDiff(v.yaw, want);
        if (v.backT > 0) { v.backT -= dt; thr = -1; steer = a > 0 ? 1 : -1; }
        else {
          thr = Math.abs(a) > 1.4 ? 0.4 : 1; steer = Math.max(-1, Math.min(1, -a * 2));
          v.slowT = Math.abs(v.speed) < 1.5 ? (v.slowT || 0) + dt : 0;
          if (v.slowT > 1.2) { v.backT = 1.1; v.slowT = 0; }
        }
      }
      if (v.kind === 'heli') {
        const lift = d?.isPlayer && !paused && state === 'play' ? ((input.jump || input.keys.Space ? 1 : 0) - (input.down || input.keys.KeyC || input.keys.ControlLeft ? 1 : 0)) : 0;
        flyVehicle(v, thr, steer, lift, dt);
        if (d?.isPlayer && input.fire && state === 'play' && !paused) heliFire(v, d);
      } else driveVehicle(v, thr, steer, dt);
      if (v.hp <= 0) wreck(v, true);
    } else if (v.net) {
      const k = Math.min(1, dt * 10); v.pos.lerp(v.net.p, k); v.yaw = lerpAngle(v.yaw, v.net.yaw, k);
    }
    v.mesh.position.copy(v.pos); v.mesh.rotation.y = v.yaw + Math.PI;
    if (v.kind === 'heli') { v.mesh.rotation.x = -(v.tilt || 0); if (v.rotor && !vehMine(v)) v.rotor.rotation.y += dt * (v.driver ? 28 : 4); }
    else v.mesh.rotation.z = Math.sin(performance.now() / 90) * Math.min(0.02, Math.abs(v.speed) * 0.002);
    // driver sits in the seat
    const d = v.driver;
    const ps = v.pass;
    if (ps) { if (!ps.alive || v.driver == null) leaveSeat(ps); else if (!ps.remote) { ps.pos.set(v.pos.x - Math.sin(v.yaw) * 1.05, v.pos.y + 0.45, v.pos.z - Math.cos(v.yaw) * 1.05); ps.vel.set(0, 0, 0); ps.onGround = true; ps.crouch = true; } }
    if (d) { if (v.kind === 'heli') d.pos.set(v.pos.x + Math.sin(v.yaw) * 1.3, v.pos.y + 0.75, v.pos.z + Math.cos(v.yaw) * 1.3); else d.pos.set(v.pos.x + Math.cos(v.yaw) * 0.42, v.pos.y + 0.45, v.pos.z - Math.sin(v.yaw) * 0.42); d.vel.set(0, 0, 0); d.crouch = true; d.onGround = true; if (!d.alive) { v.driver = null; d.inVeh = null; } }
  }
}
function wreck(v, mine) {
  const d = v.driver; v.driver = null; if (d) d.inVeh = null;
  if (v.pass) leaveSeat(v.pass);
  v.dead = v.kind === 'heli' ? 30 : 15; v.mesh.visible = false;
  const p = v.pos.clone().add(new THREE.Vector3(0, 1, 0));
  spawnDebris(p.x, p.y, p.z, v.kind === 'heli' ? '#3E4436' : '#4A5038', 18, 8, 0.5, 2); spawnDebris(p.x, p.y, p.z, '#1A1A1A', 8, 7, 0.45, 2);
  if (mine) { boom(p, v.lastHit || null, 'launcher'); vehSend(v); } else { flash(p, '#FFE2A8', 2.5, 0.2); smoke(p, 8, 1.4); sfx.boom(near(p)); }
}
function vehSend(v) { nsend({ t: 'veh', id: v.id, p: v3(v.pos), yaw: +v.yaw.toFixed(3), hp: Math.max(0, v.hp | 0), d: v.driver?.id || null, dead: v.dead > 0 ? 1 : 0 }); }
function vehRecv(m) {
  const v = vehicles.find(x => x.id === m.id); if (!v) return;
  if (vehMine(v) && !(m.d && m.d !== v.driver?.id)) { if (!(m.dead && !v.dead)) return; }
  const d = m.d ? byId(m.d) : null;
  if (v.driver && v.driver !== d) v.driver.inVeh = null;
  if (d && d.inVeh && d.inVeh !== v) leaveSeat(d);
  if (d && v.pass === d) v.pass = null;
  v.driver = d; if (d) d.inVeh = v;
  if (!v.net) v.net = { p: new THREE.Vector3(...m.p), yaw: m.yaw };
  v.net.p.set(...m.p); v.net.yaw = m.yaw; v.hp = m.hp;
  if (m.dead && v.dead <= 0) wreck(v, false);
  if (!m.dead && v.dead > 0) { v.dead = 0; v.mesh.visible = true; v.pos.set(...m.p); }
}

// ------------------------------------------------------------------ online
const v3 = v => [+v.x.toFixed(2), +v.y.toFixed(2), +v.z.toFixed(2)];
let kicked = false;
const nsend = m => { if (net && net.readyState === 1) net.send(JSON.stringify(m)); };
function connect() {
  if (TEST || Q.has('offline') || location.protocol === 'file:' || !navigator.onLine) return Promise.resolve(null);
  return new Promise(res => {
    let ws, done = false;
    const fail = () => { if (!done) { done = true; res(null); } };
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return fail(); }
    const to = setTimeout(() => { try { ws.close(); } catch (e) {} fail(); }, 3500);
    ws.onopen = () => ws.send(JSON.stringify({ t: 'hello', token: accToken(), name: profile.name, outfit: profile.outfit, room: Q.get('room'), world: Q.get('world'), map: Q.get('map'), mode: Q.get('mode'), create: Q.has('private') }));
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch (er) { return; }
      if (m.t === 'welcome' && !done) { done = true; clearTimeout(to); net = ws; res(m); return; }
      if (state === 'loading' || state === 'count') inbox.push(m); else onNet(m);
    };
    ws.onclose = () => { clearTimeout(to); if (net === ws) { net = null; if (!kicked) goOffline(); } else fail(); };
    ws.onerror = () => {};
  });
}
function goOffline() {
  // lost the server: keep playing with bots on this device
  toast('انقطع الاتصال · كمّل مع الآليين');
  isHost = true; peers.clear();
  for (const u of [...units]) if (u.remote) { if (u.id.startsWith('b')) { u.remote = false; u.bot = true; if (!u.alive) u.respawn = 1; } else removeUnit(u); }
  fillBots(); showRoom(); if (roomCode) watchBack(roomCode);
}
// after a drop, check every few seconds; once the server answers again offer the way back into the same room
function watchBack(code) {
  const iv = setInterval(() => {
    if (!navigator.onLine) return;
    fetch('/api/ping', { cache: 'no-store' }).then(r => { if (!r.ok) return; clearInterval(iv);
      const b = document.createElement('button'); b.className = 'bt pri'; b.id = 'backon'; b.textContent = 'رجع الاتصال · ارجع للغرفة';
      b.style.cssText = 'position:fixed;top:56px;left:50%;transform:translateX(-50%);width:auto;padding:0 18px;z-index:40';
      b.onclick = () => { location.href = location.pathname + '?room=' + encodeURIComponent(code); };
      document.body.append(b); setTimeout(() => b.remove(), 30000);
    }).catch(() => {});
  }, 5000);
}
function removeUnit(u) { leaveSeat(u); drop(u.root); u.tag?.remove(); units = units.filter(v => v !== u); }
// keep 5 on each side: real players first, bots fill the rest (host only)
function fillBots() {
  for (const t of ['A', 'B']) {
    const humans = units.filter(u => u.team === t && (u.isPlayer || (u.remote && !u.id.startsWith('b')))).length;
    const bots = units.filter(u => u.team === t && u.bot && !u.isPlayer && !u.remote);
    let need = TEAM_SIZE - humans - bots.length;
    while (need > 0) { const b = makeUnit(t, false); if (world) { spawn(b); } need--; }
    while (need < 0) { const b = bots.pop(); if (!b) break; removeUnit(b); need++; }
  }
}
// block changes that happened before we joined
function replay(edits) {
  for (const e of edits) {
    if (e.t === 'blk') { if (asTeam(e.tm, () => world.hit(e.x, e.y, e.z, e.a))) world.collapse([{ x: e.x, y: e.y, z: e.z }]); }
    else if (e.t === 'exp') { const W = WEAPONS[e.k]; if (!W) continue; const br = asTeam(e.tm, () => world.explode(e.p[0], e.p[1], e.p[2], W.radius, W.power)); if (br.length) world.collapse(br); }
    else if (e.t === 'put') world.set(e.x, e.y, e.z, B.BUILT);
  }
}
const pack = u => [u.id, u.team, ...v3(u.pos), +u.yaw.toFixed(3), +u.pitch.toFixed(3), u.crouch ? 1 : 0, ORDER.indexOf(weapon(u)), u.alive ? 1 : 0, Math.max(0, u.hp | 0), u.inVeh && !isDriver(u) ? u.inVeh.id : 0];
function applyState(u, a) {
  const [, , x, y, z, yaw, pitch, cr, wi, alive, hp, seat] = a;
  if (seat && u.inVeh?.id !== seat) { const v = vehicles.find(q => q.id === seat); if (v && !v.pass) { leaveSeat(u); v.pass = u; u.inVeh = v; } }
  if (!seat && u.inVeh && !isDriver(u)) leaveSeat(u);
  if (!u.net) { u.net = { p: new THREE.Vector3(x, y, z), yaw, pitch }; u.pos.set(x, y, z); }
  if (alive && !u.alive) { u.alive = true; u.root.visible = true; u.pos.set(x, y, z); }
  if (!alive && u.alive) { u.alive = false; u.root.visible = false; }
  u.net.p.set(x, y, z); u.net.yaw = yaw; u.net.pitch = pitch; u.crouch = !!cr; u.hp = hp;
  const k = ORDER[wi]; if (k && !u.kit.includes(k)) u.kit = [...u.kit, k]; u.wi = Math.max(0, u.kit.indexOf(k));
}
function follow(u, dt) {
  if (!u.alive || !u.net) return;
  const k = Math.min(1, dt * 12), ox = u.pos.x, oz = u.pos.z;
  u.pos.lerp(u.net.p, k);
  u.vel.set((u.pos.x - ox) / Math.max(dt, 0.001), 0, (u.pos.z - oz) / Math.max(dt, 0.001));
  u.onGround = true; u.yaw = lerpAngle(u.yaw, u.net.yaw, k); u.pitch += (u.net.pitch - u.pitch) * k;
  animate(u, dt);
}
let netT = 0, nameT = 0;
function netTick(dt) {
  if (!net || state === 'loading') return;
  if ((netT -= dt) > 0) return; netT = 0.08;
  nsend({ t: 'st', s: pack(player) });
  for (const v of vehicles) if (vehMine(v) && (v.driver || isHost)) vehSend(v);
  if (isHost) {
    nameT -= 0.08;
    const bots = units.filter(u => u.bot && !u.isPlayer);
    const info = nameT <= 0 ? bots.map(b => [b.id, b.name, b.outfit.suit, b.outfit.vest, b.outfit.skin]) : null;
    if (nameT <= 0) nameT = 1.5;
    nsend({ t: 'bots', b: bots.map(pack), info, sc: [score.A, score.B], c: Math.round(clock), z: zoneOwner, st: state });
  }
}
const botInfo = new Map();
function onNet(m) {
  if (m.t === 'voice' || m.t === 'voiceok' || m.t === 'rtc' || m.t === 'leave') voice.onNet(m);
  if (m.t === 'voice' || m.t === 'voiceok' || m.t === 'rtc') return;
  const from = m.from;
  switch (m.t) {
    case 'join': peers.set(m.id, m); if (world && !byId(m.id)) makeUnit(m.team, false, { id: m.id, name: m.name, outfit: m.outfit, remote: true }); if (isHost) fillBots(); toast(m.name + ' دخل اللعبة'); showRoom(); break;
    case 'leave': { peers.delete(m.id); const u = byId(m.id); if (u) { toast(u.name + ' طلع'); removeUnit(u); } if (isHost) fillBots(); showRoom(); break; }
    case 'host':
      isHost = m.id === myId;
      if (isHost) { for (const u of units) if (u.remote && u.id.startsWith('b')) { u.remote = false; u.bot = true; if (!u.alive) u.respawn = 1; } fillBots(); }
      showRoom(); break;
    case 'st': { let u = byId(from); if (!u) { const pp = peers.get(from); if (!pp) return; u = makeUnit(pp.team, false, { id: from, name: pp.name, outfit: pp.outfit, remote: true }); } applyState(u, m.s); break; }
    case 'bots': {
      if (m.info) for (const i of m.info) botInfo.set(i[0], i);
      const seen = new Set();
      for (const a of m.b) {
        seen.add(a[0]); let u = byId(a[0]);
        if (!u) { const i = botInfo.get(a[0]); if (!i) continue; u = makeUnit(a[1], false, { id: a[0], name: i[1], outfit: { suit: i[2], vest: i[3], skin: i[4] }, remote: true }); }
        if (u.remote) applyState(u, a);
      }
      for (const u of [...units]) if (u.remote && u.id.startsWith('b') && !seen.has(u.id)) removeUnit(u);
      score.A = m.sc[0]; score.B = m.sc[1]; if (Math.abs(clock - m.c) > 2) clock = m.c; zoneOwner = m.z;
      break;
    }
    case 'fx': { const u = byId(m.id); tracer(new THREE.Vector3(...m.a), new THREE.Vector3(...m.b), m.k === 'longshot' ? '#FFF2C0' : tc(u?.team || OTHER())); const a = new THREE.Vector3(...m.a); sfx.shot(near(a) * 0.8); if (u) u.kick = 1; break; }
    case 'proj': { const u = byId(m.id); if (u) { launch(u, m.k, new THREE.Vector3(...m.p), new THREE.Vector3(...m.d), true); (m.k === 'launcher' ? sfx.launcher : sfx.place)(near(new THREE.Vector3(...m.p))); } break; }
    case 'blk': { const v0 = world.get(m.x, m.y, m.z), v = asTeam(m.tm, () => world.hit(m.x, m.y, m.z, m.a));
      if (v) { spawnDebris(m.x + 0.5, m.y + 0.5, m.z + 0.5, COLOR[v0], 4, 4, 0.35, 1.2); afterBreak([{ x: m.x, y: m.y, z: m.z, v }], null); } break; }
    case 'exp': { const p = new THREE.Vector3(...m.p); for (let i = projs.length - 1; i >= 0; i--) if (projs[i].ghost && projs[i].u.id === m.by && projs[i].m.position.distanceTo(p) < 8) { scene.remove(projs[i].m); projs.splice(i, 1); } explode(p, byId(m.by), m.k, m.tm); break; }
    case 'veh': vehRecv(m); break;
    case 'put': world.set(m.x, m.y, m.z, B.BUILT); sfx.place(); break;
    case 'hit': { const u = byId(m.id); if (u && !u.remote) damage(u, m.d, byId(m.by) || null, m.how, m.head); break; }
    case 'kill': { const u = byId(m.id); if (u && u.alive) eliminate(u, byId(m.by) || null, m.how, true); else if (u) { const b = byId(m.by); if (b && b !== u) b.kills++; feed(b, u, m.how); } break; }
    case 'chat': { const u = byId(m.id || from); if (u) chatLine(u, m.text, true); break; }
    case 'end': if (!isHost && state === 'play') { score.A = m.sc[0]; score.B = m.sc[1]; endOpts = Array.isArray(m.opts) ? m.opts : null; endRound(); } break;
    case 'vote': if (state === 'end') { if (m.prev && votes[m.prev] > 0) votes[m.prev]--; if (m.m in votes) votes[m.m]++; showVotes(); } break;
    case 'banned': kicked = true; toast('حسابك موقوف عن اللعب أونلاين' + (m.until && new Date(m.until).getFullYear() < new Date().getFullYear() + 5 ? ' لحد ' + new Date(m.until).toLocaleDateString('ar') : '')); setTimeout(() => { location.href = '../../'; }, 3500); break;
    case 'kicked': kicked = true; toast('طلعناك من الغرفة بسبب تبليغات'); setTimeout(() => { location.href = '../../'; }, 2500); break;
    case 'dm': toast('💬 رسالة من ' + String(m.name || '').slice(0, 14) + ' · شوفها من «الأصحاب»'); break;
    case 'map': if (!isHost && validMap(m.id)) { mode = asMode(m.mode); $('endov').hidden = true; loadMap(m.id, []); } break;
  }
}
// room code + invite button (pause menu and end screen)
function showRoom() {
  const el = $('room'); if (!el) return;
  if (!net) { el.innerHTML = 'بتلعب مع آليين على جهازك'; return; }
  const humans = 1 + peers.size;
  el.innerHTML = `الغرفة <b class="num">${roomCode}</b> · ${humans} ${humans > 2 ? 'لاعبين' : 'لاعب'} حقيقي <button class="bt" id="invite" style="width:auto;height:30px;margin:0 6px;font-size:12px;display:inline-flex">ادعي صاحبك</button>`;
  $('invite').onclick = invite;
  showPlayers();
}
// real players in the room: mute their chat or report them (enough reports and the server removes them)
const reported = new Set();
function showPlayers() {
  const el = $('plist'); if (!el) return;
  const list = units.filter(u => u.remote && !u.id.startsWith('b'));
  el.innerHTML = list.map(u => `<div><b class="${cl(u.team)}">${esc(u.name)}</b><button data-mute="${u.id}" class="${muted.has(u.id) ? 'on' : ''}">${muted.has(u.id) ? 'مكتوم' : 'كتم'}</button><button data-rep="${u.id}" class="${reported.has(u.id) ? 'on' : ''}">${reported.has(u.id) ? 'تبلّغ' : 'بلّغ'}</button></div>`).join('');
  for (const b of el.querySelectorAll('[data-mute]')) b.onclick = () => { const id = b.dataset.mute; muted.has(id) ? muted.delete(id) : muted.add(id); voice.mute(id, muted.has(id)); showPlayers(); };
  for (const b of el.querySelectorAll('[data-rep]')) b.onclick = () => {
    const id = b.dataset.rep; if (reported.has(id)) return;
    reported.add(id); muted.add(id); nsend({ t: 'report', id }); toast('وصل التبليغ · شكراً'); showPlayers();
  };
}
async function invite() {
  const url = location.origin + location.pathname + '?room=' + roomCode;
  try { if (navigator.share) await navigator.share({ title: 'Blora', text: 'تعال العب معي حرب المكعّبات', url }); else { await navigator.clipboard.writeText(url); toast('انسخ الرابط · ابعتو لصاحبك'); } } catch (e) {}
}

// ------------------------------------------------------------------ round flow
async function loadMap(id, edits = []) {
  state = 'loading'; $('loading').hidden = false; $('loadtxt').textContent = 'عم نجيب العالم...';
  if (isUser(id) && !(await fetchWorld(id))) { toast('ما قدرنا نجيب هالعالم · رح نلعب بالرصيف'); id = 'dock'; }
  $('loadtxt').textContent = 'عم نبني ' + mapInfo(id).name + '...';
  await new Promise(r => setTimeout(r, 30));
  if (world) { scene.remove(world.group); world.group.traverse(o => o.geometry?.dispose()); }
  for (const u of units) { drop(u.root); u.tag?.remove(); }
  for (const f of falling) scene.remove(f.mesh); falling.length = 0;
  for (const p of projs) scene.remove(p.m); projs.length = 0; debris.length = 0;
  units = []; nameIdx = Math.floor(Math.random() * NAMES.length);
  mapId = id; map = getMap(id); world = map.w;
  cores = null; corePrev = {}; if (mode === 'core') placeCores();
  world.guard = coreGuard;
  replay(edits);
  world.buildAll(); world.update(1e9);
  scene.add(world.group);
  setSky(map.sky, map); makeZone(); makeCoreMarks(); zoneMesh.visible = mode === 'zone'; drawMapImage();
  player = makeUnit(myTeam, true);
  for (const [pid, pp] of peers) makeUnit(pp.team, false, { id: pid, name: pp.name, outfit: pp.outfit, remote: true });
  if (isHost) fillBots();
  makeVehicles();
  for (const u of units) if (!u.remote) { spawn(u); u.respawn = 0; }
  score = { A: 0, B: 0 }; clock = ROUND_TIME; zoneOwner = null; zonePrev = null; zoneT = 0; camInit = false; lastHud = '';
  showRoom();
  $('mapname').textContent = map.name; refreshHot(); hud();
  $('wacts').hidden = $('wwarn').hidden = !map.user; $('wsave').textContent = userWorlds.get(mapId)?.saved ? 'محفوظ ✓' : 'احفظ العالم';
  $('loading').hidden = true;
  if (TEST) { state = 'play'; return; }
  if (!profile.settings.tut) await tutorial();
  state = 'count'; $('countdown').hidden = false;
  for (let i = 3; i > 0; i--) { $('cnum').textContent = i; sfx.ui(); await new Promise(r => setTimeout(r, 800)); }
  $('cnum').textContent = 'يلا!'; await new Promise(r => setTimeout(r, 500));
  $('countdown').hidden = true; state = 'play';
  // count this player for the builder (someone who came straight from a shared link gets their account first)
  if (map.user && !TEST) { const uid = map.user; (accToken() ? Promise.resolve() : sync(profile)).then(() => accToken() && fetch('/api/worlds/' + uid + '/play', { method: 'POST', headers: { Authorization: 'Bearer ' + accToken() } })).catch(() => {}); }
  if (mode === 'core') toast('هدم · كسّروا نواة الأزرق واحموا نواتكم');
  if (mode === 'tdm') toast('اشتباك · أول فريق بيوصل ' + WIN_SCORE + ' إقصاء بيربح');
  const q = inbox; inbox = []; for (const m of q) onNet(m);
}

// first round ever: a short card with the goal and the controls for this device
function tutorial() {
  const T = touch ? [
    ['تمشّى', 'الجويستك عاليسار'], ['تطلّع حواليك', 'اسحب بإصبعك عاليمين'], ['طخّ', 'الزر البرتقالي الكبير'],
    ['ابني', 'المطرقة: صوّب وكبّس بتحط مكعّب'], ['كسّر', 'كل شي بينكسر · القاذف بيفتح الحيطان'], ['سيارة وهليكوبتر', 'قرّب منها وكبّس زر الركوب'],
  ] : [
    ['تمشّى', 'W A S D · Space لتنط'], ['صوّب وطخّ', 'الماوس · الكبسة الشمال'], ['بدّل الأداة', 'الأرقام 1 لـ 5 أو العجلة'],
    ['ابني', 'المطرقة: صوّب وكبّس بتحط مكعّب'], ['كسّر', 'كل شي بينكسر · القاذف بيفتح الحيطان'], ['سيارة وهليكوبتر', 'قرّب منها وكبّس E'],
  ];
  $('tutgoal').textContent = mode === 'tdm' ? 'فريقك برتقالي. كل إقصاء نقطة لفريقك، وأول فريق بيوصل 30 بيربح.' : mode === 'core' ? 'فريقك برتقالي. كسّروا النواة الخضرا تبع الأزرق قبل ما يكسّروا نواتكم.' : 'فريقك برتقالي. خلّيكم عالنقطة ليجمع فريقك نقاط، أول فريق بيوصل 30 بيربح.';
  $('tips').innerHTML = T.map(([a, b]) => `<div><b>${a}</b>${b}</div>`).join('');
  $('tut').hidden = false; state = 'count';
  return new Promise(ok => { $('tutok').onclick = () => { sfx.ui(); $('tut').hidden = true; profile.settings.tut = 1; save(profile); ok(); }; });
}
let voteT = 0, votes = {}, myVote = null, rewards = null, endOpts = null;
// three maps to choose from (the host picks them so everyone sees the same three)
function voteOptions() {
  if (isUser(mapId)) return [mapId, mapId + '~core', mapId + '~tdm'];   // a player's world: play it again in another mode
  const mix = l => l.filter(m => m.id !== mapId).sort(() => Math.random() - 0.5);
  const ids = [...mix(MAP_LIST.filter(m => !m.gen)).slice(0, 2), ...mix(MAP_LIST.filter(m => m.gen)).slice(0, 1)].map(m => m.id);
  const k = Math.floor(Math.random() * 3); ids[k] += '~core';   // one of the three is a demolition round
  if (Math.random() < 0.5) ids[(k + 1 + Math.floor(Math.random() * 2)) % 3] += '~tdm';   // and often one is a clash
  return ids;
}
const optMap = o => mapInfo(String(o).split('~')[0]);
const optMode = o => asMode(String(o).split('~')[1]);
function endRound() {
  state = 'end'; input.fire = false;
  if (document.pointerLockElement) document.exitPointerLock();
  const opts = isHost || !endOpts ? voteOptions() : endOpts; endOpts = null;
  if (isHost) nsend({ t: 'end', sc: [score.A, score.B], opts });
  const OPTS = opts.filter(o => optMap(o)).map(o => ({ ...optMap(o), opt: o, mode: optMode(o) }));
  const win = score[ME()] > score[OTHER()], draw = score.A === score.B;
  (win ? sfx.win : sfx.lose)();
  const me = player;
  const xp = 100 + me.kills * 50 + Math.min(150, me.broke * 2) + me.built * 2 + (win ? 250 : 0);
  const gems = 5 + me.kills * 2 + (win ? 15 : 0);
  const lvl0 = profile.level;
  let tasks = [];
  if (!TEST) { profile.gems += gems; addXp(profile, xp); tasks = recordRound(profile, { win, kills: me.kills, broke: me.broke, built: me.built }); }
  rewards = { xp, gems, up: profile.level > lvl0 };
  const best = [...units].sort((a, b) => (b.kills * 10 + b.broke * 0.01) - (a.kills * 10 + a.broke * 0.01))[0];
  $('res').innerHTML = `
    <h1 style="color:${draw ? '#EDEAE3' : win ? 'var(--a)' : 'var(--b)'}">${draw ? 'تعادل' : win ? 'ربحتوا!' : 'خسرتوا هالمرّة'}</h1>
    <div class="sc" style="direction:ltr"><b style="background:var(--a)" class="num">${score[ME()]}</b><span>-</span><b style="background:var(--b)" class="num">${score[OTHER()]}</b></div>
    <div class="mvp"><i>الأفضل</i>${esc(best.name)} · ${best.kills} إقصاء</div>
    <div class="st"><div><small>إقصاءات</small><b class="num">${me.kills}</b></div><div><small>انطيّرت</small><b class="num">${me.deaths}</b></div>
    <div><small>مكعّبات كسّرتها</small><b class="num">${me.broke}</b></div><div><small>مكعّبات بنيتها</small><b class="num">${me.built}</b></div></div>
    <div class="rew"><div style="background:var(--gold)">+<span class="num">${xp}</span> خبرة</div><div style="background:var(--gem)">+<span class="num">${gems}</span> جوهرة</div></div>
    ${tasks.map(t => `<div class="mvp" style="margin-top:8px;margin-bottom:0;background:#3FE0C522;border-color:#3FE0C566"><i style="background:${t.badge ? 'var(--gold)' : 'var(--gem)'}">${t.badge ? 'وسام' : 'مهمّة'}</i>${t.text} · +${t.gems} جوهرة</div>`).join('')}
    ${rewards.up ? `<div class="mvp" style="margin-top:8px;margin-bottom:0"><i>مستوى جديد</i>صرت مستوى ${profile.level}${ORDER.filter(k => WEAPONS[k].lvl > lvl0 && WEAPONS[k].lvl <= profile.level).map(k => ' · فتحت ' + WEAPONS[k].name).join('')}</div>` : ''}`;
  // a world a player built: like it, or report it if something in it is not OK
  if (map.user && accToken()) {
    $('res').insertAdjacentHTML('beforeend', `<div style="display:flex;gap:6px;margin-top:8px"><button class="bt" id="wlike" style="margin:0;height:34px">عجبني هالعالم</button><button class="bt" id="wrep" aria-label="بلّغ عن هالعالم" title="بلّغ عن هالعالم" style="margin:0;height:34px;width:42px;padding:0">${WARN_ICON}</button></div>`);
    $('wlike').onclick = () => { worldPost('like'); $('wlike').disabled = true; toast('وصل · شكراً'); };
    $('wrep').onclick = () => openReport(map.user, toast);
  }
  votes = {}; myVote = null;
  for (const m of OPTS) votes[m.opt] = 0;
  $('cards').innerHTML = OPTS.map(m => `<div class="vc" data-id="${m.opt}"><div class="im" style="${THUMB[m.id] ? `background-image:url(../../assets/thumbs/${THUMB[m.id]})` : m.user ? `background:#222 url(/api/worlds/${m.id.slice(1)}.png) center/cover;image-rendering:pixelated` : `background:${GENBG[m.theme]}`}">${m.gen ? '<span style="position:absolute;top:6px;right:6px;font-size:10px;font-weight:900;background:#0B0E14C8;border-radius:5px;padding:1px 6px">جديدة</span>' : ''}</div><span style="position:absolute;top:6px;left:6px;font-size:10px;font-weight:900;background:${{ core: '#3FE0C5', tdm: '#E8B53A' }[m.mode] || '#0B0E14C8'};color:${m.mode === 'zone' ? '#EDEAE3' : '#0B0E14'};border-radius:5px;padding:1px 6px">${MODE_NAME[m.mode]}</span><h3>${m.name}</h3><div class="m">${m.desc}</div><div class="n num" data-n="${m.opt}">0</div></div>`).join('');
  for (const c of $('cards').children) c.addEventListener('click', () => { if (myVote) votes[myVote]--; nsend({ t: 'vote', m: c.dataset.id, prev: myVote }); myVote = c.dataset.id; votes[myVote]++; sfx.ui(); showVotes(); });
  // bots vote over the next seconds
  units.filter(u => u.bot && !u.isPlayer && isHost).forEach((u, i) => setTimeout(() => { if (state === 'end') { const m = OPTS[Math.floor(Math.random() * OPTS.length)].opt; votes[m]++; nsend({ t: 'vote', m }); showVotes(); } }, 600 + i * 700 + Math.random() * 800));
  voteT = 14; $('endov').hidden = false; $('dead').hidden = true; showVotes();
}
function showVotes() {
  for (const id in votes) { const e = document.querySelector(`[data-n="${id}"]`); if (e) e.textContent = votes[id]; }
  for (const c of $('cards').children) c.classList.toggle('on', c.dataset.id === myVote);
}
function nextMap() {
  const max = Math.max(...Object.values(votes));
  const top = Object.keys(votes).filter(o => votes[o] === max);
  if (!isHost || !top.length) return;
  const o = top[Math.floor(Math.random() * top.length)], id = optMap(o).id; mode = optMode(o);
  nsend({ t: 'map', id, mode }); $('endov').hidden = true; loadMap(id);
}
$('stay').onclick = () => { sfx.ui(); if (isHost) nextMap(); else toast('عم نستنّى الكل يصوّت'); };
$('home').onclick = () => { location.href = '../../'; };
$('quit').onclick = () => { location.href = '../../'; };
$('resume').onclick = () => setPause(false);
// the phone buttons where the player put them, and the controls panel from the pause box
const padEls = () => ({ joy: $('joy'), ...Object.fromEntries([...document.querySelectorAll('[data-act]')].map(b => [b.dataset.act, b])) });
usePad(profile, padEls()); addEventListener('resize', () => usePad(profile, padEls()));
$('ctlopen').onclick = () => { $('paused').hidden = true; const v = $('vehb'), vd = v.style.display; v.style.display = ''; openControls(profile, padEls(), () => { v.style.display = vd; $('paused').hidden = !paused; }); };
$('fbopen').onclick = () => { $('fb').hidden = !$('fb').hidden; };
// a world a player built: keep it, send it to a friend, or report it (with a reason)
const worldPost = (k, body) => (accToken() ? Promise.resolve() : sync(profile)).then(() => fetch('/api/worlds/' + map.user + '/' + k, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + accToken() }, body: JSON.stringify(body || {}) })).then(r => r.json()).catch(() => null);
$('wsave').onclick = async () => { const r = await worldPost('save'); if (r) { const uw = userWorlds.get(mapId); if (uw) uw.saved = r.saved; $('wsave').textContent = r.saved ? 'محفوظ ✓' : 'احفظ العالم'; toast(r.saved ? 'انحفظ · بتلاقيه بالعوالم ← المحفوظة' : 'شلناه من المحفوظة'); } else toast('ما في إنترنت هلّق'); };
$('wshare').onclick = async () => { const url = location.origin + location.pathname + '?world=u' + map.user; try { if (navigator.share) await navigator.share({ title: 'Blora', text: 'تعال العب معي بعالم «' + map.name + '»', url }); else { await navigator.clipboard.writeText(url); toast('انسخ الرابط · ابعتو لصاحبك'); } } catch (e) {} };
$('wwarn').innerHTML = WARN_ICON; $('wwarn').onclick = () => openReport(map.user, toast);
document.querySelectorAll('#fb [data-k]').forEach(b => b.onclick = () => {
  const info = { kind: b.dataset.k, map: mapId, mode, fps: lastFps, q: profile.settings?.quality || 'auto', screen: innerWidth + 'x' + innerHeight + '@' + devicePixelRatio, touch, online: !!net, ua: navigator.userAgent };
  fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(info) }).catch(() => {});
  $('fb').hidden = true; toast('وصلتنا · شكراً');
});
$('pause').onclick = () => setPause(true);
function setPause(on) {
  paused = on; $('paused').hidden = !on;
  if (on) showPlayers();
  if (on && document.pointerLockElement) document.exitPointerLock();
  if (!on && !touch) canvas.requestPointerLock?.();
}
function setQuality(q) {
  profile.settings.quality = q; save(profile);
  for (const b of document.querySelectorAll('.bt.q')) b.classList.toggle('on', b.dataset.q === q);
  const low = q === 'low';
  renderer.shadowMap.enabled = !low; sun.castShadow = !low;
  renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : TEST ? 2 : 1.75)); resize();
  scene.traverse(o => { if (o.material) o.material.needsUpdate = true; });
  if (scene.fog) scene.fog.far = low ? 150 : 210;
}
for (const b of document.querySelectorAll('.bt.q')) b.onclick = () => setQuality(b.dataset.q);
$('sens').value = sens; $('sens').oninput = e => { sens = +e.target.value; profile.settings.sensitivity = sens; save(profile); };
$('mus').value = profile.settings?.music ?? 0.5; $('mus').oninput = e => { musicVolume(+e.target.value); profile.settings.music = +e.target.value; save(profile); };
$('vol').value = profile.settings?.sound ?? 0.8; $('vol').oninput = e => { setVolume(+e.target.value); profile.settings.sound = +e.target.value; save(profile); };

// ------------------------------------------------------------------ main loop
function step(dt) {
  if (state === 'play') {
    clock = Math.max(0, clock - dt); if (clock <= 0 && isHost) endRound();
    if (mode === 'core') updateCores(dt); else if (mode === 'zone') updateZone(dt);
  }
  if (state === 'end') { voteT -= dt; $('vt').textContent = Math.max(0, Math.ceil(voteT)); if (voteT <= 0 && !TEST) nextMap(); }
  const live = state === 'play';
  for (const u of units) {
    u.sayT = (u.sayT || 0) - dt; u.seenT = (u.seenT || 0) - dt;
    if (u.remote) { follow(u, dt); continue; }
    if (!u.alive) {
      if (live) { u.respawn -= dt; if (u.respawn <= 0) spawn(u); }
      if (u.isPlayer && !TEST) $('rsp').textContent = Math.max(1, Math.ceil(u.respawn));
      continue;
    }
    u.prot -= dt; u.cool -= dt;
    // out of the fight for a few seconds: health slowly comes back
    u.calmT = (u.calmT || 0) + dt; if (u.calmT > 5 && u.hp < 100) { const was = u.hp; u.hp = Math.min(100, u.hp + 14 * dt); if (u.isPlayer && was < 35 && u.hp >= 35) $('vign').style.opacity = 0; }
    if (u.reloadT > 0) { u.reloadT -= dt; if (u.reloadT <= 0) finishReload(u); }
    let wish = new THREE.Vector3(), jump = false, fireNow = false;
    if (u.bot && live) {
      // a teammate drives past: jump in the back and ride shotgun for a while
      if (!u.inVeh && !u.remote && !u.isPlayer && Math.random() < dt * 2) for (const v of vehicles) if (v.kind === 'jeep' && !v.dead && v.driver && !v.driver.bot && !v.pass && v.team === u.team && v.pos.distanceTo(u.pos) < 7) { u.pos.copy(v.pos); enterExit(u); u.rideT = 25 + Math.random() * 20; break; }
      if (u.inVeh && !isDriver(u) && !u.isPlayer && (u.rideT -= dt) <= 0) enterExit(u);
      // a free team jeep close by and the goal far away: drive there
      if (!u.inVeh && !u.remote && !u.isPlayer && u.ai.goal && Math.random() < dt * 0.25 && u.pos.distanceTo(u.ai.goal) > 40) for (const v of vehicles) if (v.kind === 'jeep' && !v.dead && !v.driver && v.team === u.team && v.pos.distanceTo(u.pos) < 9) { u.pos.copy(v.pos); enterExit(u); u.driveT = 25 + Math.random() * 20; break; }
      if (isDriver(u) && !u.isPlayer && ((u.driveT -= dt) <= 0 || (u.ai.goal && Math.hypot(u.ai.goal.x - u.pos.x, u.ai.goal.z - u.pos.z) < 12) || (u.ai.target && u.ai.target.alive && u.ai.target.pos.distanceTo(u.pos) < 14))) enterExit(u);
      const c = botThink(u, dt); wish = c.wish; jump = c.jump; fireNow = c.fire; u.zoom = false;
    }
    else if (u.isPlayer && live && !paused) {
      const kf = (input.keys.KeyW || input.keys.ArrowUp ? 1 : 0) - (input.keys.KeyS || input.keys.ArrowDown ? 1 : 0) + input.f;
      const ks = (input.keys.KeyD || input.keys.ArrowRight ? 1 : 0) - (input.keys.KeyA || input.keys.ArrowLeft ? 1 : 0) + input.s;
      const fwd = new THREE.Vector3(Math.sin(u.yaw), 0, Math.cos(u.yaw)), right = new THREE.Vector3(-Math.cos(u.yaw), 0, Math.sin(u.yaw));
      wish.addScaledVector(fwd, kf).addScaledVector(right, ks); if (wish.lengthSq() > 1) wish.normalize();
      jump = input.jump || input.keys.Space; fireNow = input.fire; u.crouch = input.crouch;
      u.zoom = input.zoom || (touch && WEAPONS[weapon(u)].zoom && input.fire === false && false);
    }
    if (!u.inVeh) moveUnit(u, wish, jump, dt);
    if (fireNow && live && !isDriver(u)) fire(u);
    animate(u, dt);
  }
  // who can the player's team see (for name tags / minimap)
  if (live && Math.random() < 0.25) for (const e of units) if (e.alive && e.team !== ME()) for (const a of units) if (a.alive && a.team === ME() && a.pos.distanceTo(e.pos) < 60 && visible(a, e)) { e.seenT = 1.2; break; }
  updateVehicles(dt);
  updateProjs(dt); updateFalling(dt); updateDebris(dt); updateFx(dt);
  world.update(TEST ? 64 : 6);
  netTick(dt);
}
// ghost cube for the hammer
function updateGhost() {
  ghost.visible = false;
  if (!player || !player.alive || weapon(player) !== 'hammer' || state !== 'play') return;
  const t = buildTarget(player); if (!t) return;
  ghost.position.set(t.x + 0.5, t.y + 0.5, t.z + 0.5); ghost.visible = true;
}
let last = performance.now(), fpsT = 0, frames = 0, quality = 1, lastFps = 0;
function frame(now) {
  requestAnimationFrame(frame);
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (!world) return;
  if (!paused || net) step(dt);
  updateCamera(dt);
  // shadows follow the player
  const c = player ? player.pos : tmpV.set(world.sx / 2, 0, world.sz / 2);
  sun.target.position.set(c.x, 4, c.z); sun.position.copy(sun.target.position).addScaledVector(sun.userData.dir, 120);
  if (skyMesh) skyMesh.position.copy(camera.position);
  updateGhost(); updateTags(); hud();
  if (!TEST && (state === 'play' || state === 'end')) music(true);
  { // get in / out of a jeep
    const can = player && player.alive && state === 'play' && (player.inVeh || nearVehicle(player)?.team === player.team);
    if (!document.querySelector('.ctl')) $('vehb').style.display = can ? '' : 'none'; $('vehb').classList.toggle('in', !!player?.inVeh);
    $('hint').dataset.veh = (can && !touch) || (!can && !touch && player?.alive && state === 'play' && nearVehicle(player, 3)?.team === player.team) ? 1 : $('hint').dataset.veh;
    if (can && !touch) $('hint').textContent = player.inVeh && !isDriver(player) ? 'E لتنزل · إنت قاعد ورا: صوّب وطخّ' : player.inVeh ? (player.inVeh.kind === 'heli' ? 'E لتنزل · W/S قدّام وورا · A/D لفّ · Space لفوق · C لتحت · كبسة الماوس صواريخ' : 'E لتنزل · W/S سرعة · A/D لفّ · دعوس عالحيط لتكسرو') : (nearVehicle(player)?.kind === 'heli' ? 'كبّس E لتركب الهليكوبتر' : nearVehicle(player)?.driver ? 'كبّس E لتقعد ورا' : 'كبّس E لتركب السيارة');
    else if (!can && !touch && player?.alive && state === 'play' && nearVehicle(player, 3)?.team === player.team) $('hint').textContent = nearVehicle(player, 3).kind === 'heli' ? 'قرّب عالهليكوبتر وكبّس E لتركب' : 'قرّب عالسيارة وكبّس E لتركب';
    else if (!can && $('hint').dataset.veh) { $('hint').dataset.veh = ''; refreshAmmo(); }
  }
  if ((mapImgT -= dt) <= 0) { mapImgT = 2.5; drawMapImage(); }
  drawMinimap();
  if (hitT > 0 && (hitT -= dt) <= 0) $('hit').classList.remove('on');
  if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
  if (player?.reloadT > 0 || player?.inVeh || $('wname').querySelector('.rl') || player?._wasIn) refreshAmmo();
  if (player) player._wasIn = !!player.inVeh;
  renderer.render(scene, camera);
  // weak phone: lower the resolution a little
  frames++; fpsT += dt;
  if (fpsT > 3) { const fps = frames / fpsT; lastFps = Math.round(fps); frames = 0; fpsT = 0;
    if (fps < 40 && quality > 0.6) { quality -= 0.15; renderer.setPixelRatio(Math.min(devicePixelRatio, 1.75) * quality); resize(); }
    if (fps < 28 && renderer.shadowMap.enabled && quality <= 0.6) { renderer.shadowMap.enabled = false; scene.traverse(o => { if (o.material) o.material.needsUpdate = true; }); } }
}

// ------------------------------------------------------------------ start
makeIcons();
// ------------------------------------------------------------------ voice chat (18+, teammates only)
const voice = makeVoice({
  send: nsend,
  onChange: v => {
    const b = $('vbtn'); if (!b) return;
    b.classList.toggle('on', v.joined); b.classList.toggle('live', v.mic);
    b.innerHTML = MIC(v.mic) + (v.joined && v.speaking.size ? '<i class="vdot"></i>' : '');
    const l = $('vlist'); if (!l) return;
    l.hidden = !v.joined;
    l.innerHTML = v.ids.map(id => { const u = byId(id); return u ? `<span class="${v.speaking.has(id) ? 'sp' : ''}">${esc(u.name)}</span>` : ''; }).join('');
  },
  onRefused: why => toast(why === 'login' ? 'لازم يكون عندك حساب لتحكي بالصوت' : 'شغّل الدردشة بالصوت من «الشخصية» أوّل (18+)'),
});
const MIC = on => `<svg width="16" height="16" viewBox="0 0 16 16"><rect x="5.5" y="1.5" width="5" height="8" rx="2.5" fill="${on ? '#10162B' : '#EDEAE3'}"/><path d="M3 8a5 5 0 0 0 10 0M8 13v2" stroke="${on ? '#10162B' : '#EDEAE3'}" stroke-width="1.6" fill="none" stroke-linecap="round"/>${on ? '' : '<path d="M2 2l12 12" stroke="#FF6A2B" stroke-width="1.8" stroke-linecap="round"/>'}</svg>`;
let voiceAllowed = false;
// first tap joins (asks for the microphone) with the mic open; after that every tap opens / closes the mic
async function micTap() {
  if (!net || !voiceAllowed) return toast(net ? 'شغّل الدردشة بالصوت من «الشخصية» أوّل (18+)' : 'الصوت بس بالغرف الأونلاين');
  if (!voice.joined) { if (!(await voice.join())) return toast('ما قدرنا نفتح المايك · اسمح للعبة تستعمل المايك'); voice.setMic(true); toast('🎤 المايك مفتوح · فريقك بيسمعك'); return; }
  voice.setMic(!voice.mic); toast(voice.mic ? '🎤 المايك مفتوح' : 'المايك مسكّر');
}
setInterval(() => voice.tick(), 300);
const hello = await connect();
queueMicrotask(() => setQuality(profile.settings?.quality || (devicePixelRatio > 2.5 && touch ? 'low' : 'high')));
if (hello) {
  myId = hello.id; myTeam = hello.team; isHost = hello.host === myId; roomCode = hello.room; mapId = hello.map; mode = asMode(hello.mode);
  for (const pp of hello.players) peers.set(pp.id, pp);
  if (accToken()) fetch('/api/voice', { headers: { Authorization: 'Bearer ' + accToken() } }).then(r => r.ok ? r.json() : null).then(j => {
    voiceAllowed = !!j?.on; const b = $('vbtn'); if (!b || !voiceAllowed) return;
    b.hidden = false; b.innerHTML = MIC(false); b.onclick = micTap;
  }).catch(() => {});
}
await loadMap(mapId, hello ? hello.edits : []);
if (TEST) {
  // fast-forward the fight so screenshots show a real match in progress
  const secs = +(Q.get('test') || 25);
  for (let t = 0; t < secs; t += 1 / 30) step(1 / 30);
  if (Q.has('shotend')) endRound();
  for (const u of units) if (!u.alive) spawn(u);
  if (Q.has('pose')) { const tgt = units.find(u => u.team === 'B'); player.yaw = Math.atan2(zone.x - player.pos.x, zone.z - player.pos.z); player.pitch = -0.05; }
  updateCamera(1); updateCamera(1);
}
requestAnimationFrame(frame);
setTimeout(() => document.body.dataset.ready = 1, TEST ? 600 : 300);
window.__game = { voice, feed, get units() { return units; }, get vehicles() { return vehicles; }, get player() { return player; }, enterExit, input, get score() { return score; }, get world() { return world; }, step, endRound, nextMap, camera, get cores() { return cores; }, coreLeft, get state() { return state; }, get info() { return renderer.info.render; } };
