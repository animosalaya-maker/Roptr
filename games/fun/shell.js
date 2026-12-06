// The shared engine of the "fun" games (obstacle race, hide and seek, factory, castle defence, city):
// a block world, your character, moving platforms, a camera behind you, keyboard / mouse / touch controls,
// and the little bits of screen every game needs. Each game builds its world and rules on top of this.
import * as THREE from '../../lib/three.module.min.js';
import { soldier } from '../../engine/parts.js';
import { VoxelWorld, B } from '../war/voxel.js';
import { unlock, sfx, setVolume } from '../war/audio.js';
import { load } from '../../core/profile.js';
import { useKeys, usePad, canon, openControls } from '../../core/controls.js';
export { VoxelWorld, B } from '../war/voxel.js';
export { sfx } from '../war/audio.js';
export * as THREE from '../../lib/three.module.min.js';

const $ = id => document.getElementById(id);
const Q = new URLSearchParams(location.search), TEST = Q.has('test');
export const touch = matchMedia('(pointer:coarse)').matches;
export const profile = load();
const HEIGHT = 1.8, RADIUS = 0.3, SCALE = 0.72;

const SKY = {
  day: { top: '#4F95DA', mid: '#A3CBEE', hor: '#E2EEF4', fog: '#CFE3F0', sun: '#FFF4E2', si: 2.7, hemi: ['#E2EEFF', '#6B6455', 1.5], dir: [-50, 70, 30] },
  dusk: { top: '#2E3A5C', mid: '#8A7A92', hor: '#F0A877', fog: '#C9A48C', sun: '#FFC08A', si: 2.5, hemi: ['#C8C4E0', '#5A4C46', 1.4], dir: [-80, 34, 40] },
  night: { top: '#0B1230', mid: '#1C2A55', hor: '#3B4A78', fog: '#26345C', sun: '#B8C8FF', si: 1.1, hemi: ['#7A8CC8', '#20202A', 0.9], dir: [40, 60, -30] },
};

export function createShell({ sky = 'day', ground = null, fogFar = 220, groundShadow = true, groundY = -0.02 } = {}) {
  const canvas = $('c');
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', preserveDrawingBuffer: TEST });
  renderer.setPixelRatio(Math.min(devicePixelRatio, TEST ? 1 : 1.75));
  renderer.outputColorSpace = THREE.SRGBColorSpace; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = profile.settings?.quality !== 'low'; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(68, 1, 0.1, 500);
  const s = SKY[sky] || SKY.day;
  const hemi = new THREE.HemisphereLight(s.hemi[0], s.hemi[1], s.hemi[2]); scene.add(hemi);
  const sun = new THREE.DirectionalLight(s.sun, s.si); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -40, right: 40, top: 40, bottom: -40, near: 1, far: 220 }); scene.add(sun, sun.target);
  const sunDir = new THREE.Vector3(...s.dir).normalize();
  // sky dome
  { const g = new THREE.SphereGeometry(400, 32, 16), cols = [], c = new THREE.Color(), A = new THREE.Color(s.top), M = new THREE.Color(s.mid), H = new THREE.Color(s.hor);
    for (let i = 0; i < g.attributes.position.count; i++) { const y = g.attributes.position.getY(i) / 400; if (y > 0.25) c.copy(M).lerp(A, Math.min(1, (y - 0.25) / 0.6)); else c.copy(H).lerp(M, Math.max(0, y / 0.25)); cols.push(c.r, c.g, c.b); }
    g.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false })); m.renderOrder = -1; scene.add(m); m.userData.sky = true;
    scene.userData.dome = m; }
  scene.fog = new THREE.Fog(s.fog, 60, fogFar);
  if (ground) { const o = new THREE.Mesh(new THREE.PlaneGeometry(2000, 2000), new THREE.MeshStandardMaterial({ color: ground, roughness: 0.95 })); o.rotation.x = -Math.PI / 2; o.position.y = groundY; o.receiveShadow = groundShadow; scene.add(o); }
  const resize = () => { renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix(); };
  addEventListener('resize', resize); resize();
  setVolume(profile.settings?.sound ?? 0.8);

  const S = {
    THREE, scene, camera, renderer, world: null, units: [], platforms: [], player: null, paused: false, time: 0, test: TEST, q: Q,
    input: { f: 0, s: 0, jump: false, keys: {} }, cam: { yaw: 0, pitch: 0.35, dist: 7 }, frames: [], actionFn: null,
  };

  // ---------------------------------------------------------------- world and moving platforms
  S.setWorld = w => { if (S.world) scene.remove(S.world.group); S.world = w; w.buildAll(); w.update(1e9); scene.add(w.group); };
  // a box the player can stand on and be carried by; move it by changing p.pos (centre) each frame
  S.addPlatform = (size, pos, color = '#E8B53A', opt = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(size[0], size[1], size[2]), new THREE.MeshStandardMaterial({ color, roughness: 0.6, transparent: !!opt.fade }));
    m.castShadow = m.receiveShadow = true; scene.add(m);
    const p = { size: new THREE.Vector3(...size), pos: new THREE.Vector3(...pos), last: new THREE.Vector3(...pos), mesh: m, solid: true, ...opt };
    m.position.copy(p.pos); S.platforms.push(p); return p;
  };
  S.removePlatform = p => { scene.remove(p.mesh); p.mesh.geometry.dispose(); S.platforms = S.platforms.filter(q => q !== p); };
  const hitPlat = (x, y, z, h) => {
    for (const p of S.platforms) { if (!p.solid) continue; const hx = p.size.x / 2 + RADIUS, hz = p.size.z / 2 + RADIUS, hy = p.size.y / 2;
      if (Math.abs(x - p.pos.x) < hx && Math.abs(z - p.pos.z) < hz && y < p.pos.y + hy && y + h > p.pos.y - hy) return p; }
    return null;
  };
  const collides = (x, y, z, h = HEIGHT) => {
    const w = S.world;
    if (w) { const x0 = Math.floor(x - RADIUS), x1 = Math.floor(x + RADIUS), z0 = Math.floor(z - RADIUS), z1 = Math.floor(z + RADIUS), y0 = Math.floor(y), y1 = Math.floor(y + h - 0.01);
      for (let yy = y0; yy <= y1; yy++) for (let zz = z0; zz <= z1; zz++) for (let xx = x0; xx <= x1; xx++) if (w.blocks(xx, yy, zz)) return true; }
    return !!hitPlat(x, y, z, h);
  };
  S.collides = collides;
  // which block / platform is under the feet
  S.under = u => { const w = S.world; const v = w ? w.get(Math.floor(u.pos.x), Math.floor(u.pos.y - 0.05), Math.floor(u.pos.z)) : 0;
    return { block: v, plat: hitPlat(u.pos.x, u.pos.y - 0.08, u.pos.z, 0.1) }; };
  S.touching = (u, id) => { const w = S.world; if (!w) return false;   // any block of this kind under the feet or at the body
    for (const [dx, dz] of [[0, 0], [0.18, 0], [-0.18, 0], [0, 0.18], [0, -0.18]]) for (const dy of [-0.05, 0.4, 1.2])
      if (w.get(Math.floor(u.pos.x + dx), Math.floor(u.pos.y + dy), Math.floor(u.pos.z + dz)) === id) return true;
    return false; };

  // ---------------------------------------------------------------- characters
  S.addUnit = (opt = {}) => {
    const o = opt.outfit || profile.outfit || {};
    const model = soldier({ team: opt.light || o.light || '#FF7A33', suit: o.suit, vest: o.vest, skin: o.skin, helmet: o.helmet, pose: 'run' });
    model.scale.setScalar(SCALE); model.traverse(m => { if (m.isMesh) m.castShadow = true; });
    const root = new THREE.Group(); root.add(model); scene.add(root);
    const u = { name: opt.name || '', root, model, pos: new THREE.Vector3(...(opt.pos || [0, 10, 0])), vel: new THREE.Vector3(), yaw: opt.yaw || 0, onGround: false, walk: 0, speed: opt.speed || 7, jumpV: opt.jumpV || 10, bot: !!opt.bot, tag: null, data: {} };
    if (opt.tag) { u.tag = document.createElement('div'); u.tag.className = 'tag'; u.tag.textContent = opt.tag; $('tags').append(u.tag); }
    S.units.push(u); return u;
  };
  S.removeUnit = u => { scene.remove(u.root); u.tag?.remove(); S.units = S.units.filter(v => v !== u); };
  S.move = (u, wish, jump, dt) => {
    // carried by the platform under the feet
    if (u.onGround) { const pl = hitPlat(u.pos.x, u.pos.y - 0.08, u.pos.z, 0.1); if (pl) { const d = pl.pos.clone().sub(pl.last); if (!collides(u.pos.x + d.x, u.pos.y + Math.max(0, d.y) + 0.01, u.pos.z + d.z)) u.pos.add(d); } }
    const accel = u.onGround ? 16 : 7;
    u.vel.x += (wish.x * u.speed - u.vel.x) * Math.min(1, accel * dt);
    u.vel.z += (wish.z * u.speed - u.vel.z) * Math.min(1, accel * dt);
    u.vel.y -= 30 * dt; if (u.vel.y < -40) u.vel.y = -40;
    if (jump && u.onGround) { u.vel.y = u.jumpV; u.onGround = false; if (!u.bot && !TEST) sfx.jump(); }
    for (const ax of ['x', 'z']) {
      const d = u.vel[ax] * dt; if (!d) continue;
      const nx = ax === 'x' ? u.pos.x + d : u.pos.x, nz = ax === 'z' ? u.pos.z + d : u.pos.z;
      if (!collides(nx, u.pos.y, nz)) { u.pos[ax] += d; continue; }
      const sy = Math.floor(u.pos.y) + 1.001;   // step up one block
      if (u.onGround && sy - u.pos.y <= 1.1 && !collides(nx, sy, nz) && !collides(u.pos.x, sy, u.pos.z)) { u.pos.y = sy; u.pos[ax] += d; }
      else { u.vel[ax] = 0; u.blocked = true; }
    }
    const dy = u.vel.y * dt;
    if (!collides(u.pos.x, u.pos.y + dy, u.pos.z)) { u.pos.y += dy; u.onGround = false; }
    else {
      if (dy < 0) { const pl = hitPlat(u.pos.x, u.pos.y + dy, u.pos.z, HEIGHT); u.pos.y = pl ? pl.pos.y + pl.size.y / 2 + 0.001 : Math.floor(u.pos.y + dy) + 1; u.onGround = true; }
      u.vel.y = 0;
    }
  };
  const animate = (u, dt) => {
    u.root.position.copy(u.pos); u.model.rotation.y = u.yaw;
    const sp = Math.hypot(u.vel.x, u.vel.z), ud = u.model.userData; u.walk += dt * sp * 1.8;
    const sw = Math.sin(u.walk) * Math.min(1, sp / 4) * 0.8;
    ud.legL.rotation.x = sw; ud.legR.rotation.x = -sw; ud.armL.rotation.x = -sw * 0.8; ud.armR.rotation.x = sw * 0.8; ud.armL.rotation.z = 0; ud.armR.rotation.z = 0;
    if (!u.onGround) { ud.legL.rotation.x = -0.6; ud.legR.rotation.x = 0.4; ud.armL.rotation.x = -2.4; ud.armR.rotation.x = -2.4; }
    if (u.wave) { ud.armR.rotation.x = -2.8 + Math.sin(S.time * 10) * 0.3; }
  };

  // ---------------------------------------------------------------- controls
  if (!touch || TEST) document.body.classList.add('notouch'); else document.body.classList.add('touchmode');
  const look = (dx, dy, k) => { S.cam.yaw -= dx * k; S.cam.pitch = Math.max(-0.2, Math.min(1.25, S.cam.pitch + dy * k)); };
  // the player's own keys are turned into the usual ones (see core/controls.js)
  useKeys(profile);
  addEventListener('keydown', ev => { if (document.querySelector('.ctl')) return; const code = canon(ev.code); if (!code) return;
    const e = { code, key: ev.key, repeat: ev.repeat, target: ev.target, preventDefault: () => ev.preventDefault() };
    unlock(); S.input.keys[code] = true; if (code === 'Space') e.preventDefault();
    if (code === 'KeyE' && S.actionFn) S.actionFn(); if (code === 'Escape') S.setPause(!S.paused); S.onKey?.(e); });
  addEventListener('keyup', ev => { const c = canon(ev.code); if (c) S.input.keys[c] = false; });
  let drag = null;
  canvas.addEventListener('mousedown', e => { unlock(); if (touch) return; if (document.pointerLockElement !== canvas) { canvas.requestPointerLock?.(); drag = { x: e.clientX, y: e.clientY }; } S.onClick?.(e); });
  addEventListener('mouseup', () => { drag = null; });
  addEventListener('mousemove', e => { if (document.pointerLockElement === canvas) look(e.movementX, e.movementY, 0.0028); else if (drag) { look(e.clientX - drag.x, e.clientY - drag.y, 0.005); drag = { x: e.clientX, y: e.clientY }; } });
  addEventListener('wheel', e => { S.cam.dist = Math.max(3, Math.min(14, S.cam.dist + Math.sign(e.deltaY))); }, { passive: true });
  addEventListener('contextmenu', e => e.preventDefault());
  const joy = $('joy'), knob = $('knob'); let joyId = null, joyC = { x: 0, y: 0 }, lookId = null, lookP = { x: 0, y: 0 };
  const moveJoy = t => { let dx = t.clientX - joyC.x, dy = t.clientY - joyC.y; const l = Math.hypot(dx, dy), m = 44; if (l > m) { dx *= m / l; dy *= m / l; } knob.style.transform = `translate(${dx}px,${dy}px)`; S.input.s = dx / m; S.input.f = -dy / m; };
  addEventListener('touchstart', e => { unlock();
    for (const t of e.changedTouches) { if (t.target.closest?.('button,[data-act],.ov,input,a')) continue;
      if (t.clientX < innerWidth * 0.4 && joyId === null) { joyId = t.identifier; const r = joy.getBoundingClientRect(); joyC = t.clientY > innerHeight * 0.45 ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: t.clientX, y: t.clientY }; moveJoy(t); }
      else if (lookId === null) { lookId = t.identifier; lookP = { x: t.clientX, y: t.clientY }; S.onTap?.(t); } } }, { passive: true });
  addEventListener('touchmove', e => { for (const t of e.changedTouches) { if (t.identifier === joyId) moveJoy(t); if (t.identifier === lookId) { look(t.clientX - lookP.x, t.clientY - lookP.y, 0.006); lookP = { x: t.clientX, y: t.clientY }; } } }, { passive: true });
  const endT = e => { for (const t of e.changedTouches) { if (t.identifier === joyId) { joyId = null; S.input.f = S.input.s = 0; knob.style.transform = ''; } if (t.identifier === lookId) lookId = null; } };
  addEventListener('touchend', endT); addEventListener('touchcancel', endT);
  for (const b of document.querySelectorAll('[data-act]')) {
    const a = b.dataset.act;
    const on = e => { e.preventDefault(); unlock(); b.classList.add('down'); if (a === 'jump') S.input.jump = true; if (a === 'act' && S.actionFn) S.actionFn(); };
    const off = () => { b.classList.remove('down'); if (a === 'jump') S.input.jump = false; };
    b.addEventListener('touchstart', on, { passive: false }); b.addEventListener('touchend', off); b.addEventListener('touchcancel', off);
    b.addEventListener('mousedown', on); b.addEventListener('mouseup', off); b.addEventListener('mouseleave', off);
  }
  // an extra button (and E on a keyboard) a game can show: "open", "buy", "hide"...
  S.setAction = (label, fn) => { S.actionFn = fn; const el = $('actbtn'); el.hidden = !fn; if (fn) el.textContent = label; $('acthint').hidden = !fn || touch; if (fn) $('acthint').textContent = 'E · ' + label; };

  // ---------------------------------------------------------------- screen bits
  let toastT = 0;
  S.toast = (t, sec = 2.2) => { const e = $('toast'); e.textContent = t; e.classList.add('on'); toastT = sec; };
  S.big = (t, sub = '', sec = 1.6) => { const e = $('big'); e.innerHTML = `<b>${t}</b>${sub ? `<small>${sub}</small>` : ''}`; e.classList.remove('on'); void e.offsetWidth; e.classList.add('on'); clearTimeout(S._bigT); S._bigT = setTimeout(() => e.classList.remove('on'), sec * 1000); };
  S.setTop = html => { $('top').innerHTML = html; };
  S.setPause = on => { S.paused = on; $('pause').hidden = !on; if (on && document.pointerLockElement) document.exitPointerLock(); };
  $('pbtn').onclick = () => S.setPause(true); $('resume').onclick = () => S.setPause(false);
  // the phone buttons where the player put them, and the controls panel from the pause box
  const padEls = () => ({ joy: $('joy'), ...Object.fromEntries([...document.querySelectorAll('[data-act]')].map(b => [b.dataset.act, b])) });
  usePad(profile, padEls()); addEventListener('resize', () => usePad(profile, padEls()));
  { const b = document.createElement('button'); b.className = 'bt'; b.textContent = 'التحكّم · غيّر الأزرار'; b.style.marginTop = '6px'; b.style.width = '100%';
    $('resume').parentElement.after(b);
    b.onclick = () => { $('pause').hidden = true; const a = $('actbtn'), h = a.hidden; a.hidden = false; openControls(profile, padEls(), () => { a.hidden = h; $('pause').hidden = !S.paused; }); }; }
  document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && !touch && !S.paused && S.lockPause !== false) S.setPause(true); });

  // ---------------------------------------------------------------- camera and the loop
  const camPos = new THREE.Vector3(); let camInit = false; const v = new THREE.Vector3();
  S.camDir = () => new THREE.Vector3(Math.sin(S.cam.yaw), 0, Math.cos(S.cam.yaw));
  const updateCamera = dt => {
    const u = S.player; if (!u) return;
    const piv = v.set(u.pos.x, u.pos.y + 1.6, u.pos.z).clone();
    const d = new THREE.Vector3(-Math.sin(S.cam.yaw) * Math.cos(S.cam.pitch), Math.sin(S.cam.pitch), -Math.cos(S.cam.yaw) * Math.cos(S.cam.pitch));
    let want = piv.clone().addScaledVector(d, S.cam.dist);
    if (S.world) { const hit = S.world.raycast(piv, d, S.cam.dist + 0.3, true); if (hit) want = piv.clone().addScaledVector(d, Math.max(0.6, hit.t - 0.3)); }
    if (!camInit) { camPos.copy(want); camInit = true; }
    camPos.lerp(want, Math.min(1, dt * 14)); camera.position.copy(camPos); camera.lookAt(piv);
    sun.position.copy(u.pos).addScaledVector(sunDir, 90); sun.target.position.copy(u.pos);
    if (scene.userData.dome) scene.userData.dome.position.copy(camera.position);
  };
  const tagV = new THREE.Vector3();
  const updateTags = () => { for (const u of S.units) { if (!u.tag) continue; tagV.set(u.pos.x, u.pos.y + 2.3, u.pos.z).project(camera);
    const on = tagV.z < 1 && u.root.visible && camera.position.distanceTo(u.pos) < 40; u.tag.style.display = on ? '' : 'none';
    if (on) u.tag.style.transform = `translate(${(tagV.x + 1) / 2 * innerWidth}px,${(1 - tagV.y) / 2 * innerHeight}px) translate(-50%,-100%)`; } };
  S.onFrame = fn => S.frames.push(fn);
  let last = performance.now();
  const frame = (now, draw = true) => {
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (!S.paused) {
      S.time += dt;
      for (const p of S.platforms) p.last.copy(p.pos);
      for (const f of S.frames) f(dt);                 // the game moves its platforms and bots here
      for (const p of S.platforms) p.mesh.position.copy(p.pos);
      const u = S.player;
      if (u && !u.frozen) {
        const k = S.input.keys, f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) + S.input.f, st = (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) + S.input.s;
        const fw = S.camDir(), rt = new THREE.Vector3(-fw.z, 0, fw.x);
        const wish = fw.multiplyScalar(f).add(rt.multiplyScalar(st)); if (wish.lengthSq() > 1) wish.normalize();
        if (wish.lengthSq() > 0.01) u.yaw = Math.atan2(wish.x, wish.z);
        S.move(u, wish, S.input.jump || k.Space, dt);
      }
      for (const u of S.units) animate(u, dt);
      if (toastT > 0 && (toastT -= dt) <= 0) $('toast').classList.remove('on');
    }
    updateCamera(dt); updateTags();
    if (S.world) S.world.update(4);
    if (draw) renderer.render(scene, camera);
    if ((!TEST || S.keepRunning) && draw) requestAnimationFrame(frame);
  };
  S.start = () => { document.body.dataset.ready = 1; requestAnimationFrame(frame); };
  S.step = (n = 1, dt = 1 / 30) => { for (let i = 0; i < n; i++) frame(last + dt * 1000, i === n - 1); };   // for tests
  return S;
}

// a fixed random stream from a seed (the same course every time)
export function rng(a) { return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export const fmtTime = s => { s = Math.max(0, s); const m = Math.floor(s / 60), r = s - m * 60; return `${m}:${r < 10 ? '0' : ''}${r.toFixed(1)}`; };
