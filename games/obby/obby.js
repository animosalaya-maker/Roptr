// Obstacle race: 50 stages over the sea, each one a little harder. Jump across, keep off the orange
// blocks, ride the moving platforms. Every stage starts on a green pad that saves where you got to.
import { createShell, rng, fmtTime, THREE, VoxelWorld, B, sfx, profile } from '../fun/shell.js';
import { save, sync } from '../../core/profile.js';
import { together } from '../fun/net.js';

const STAGES = 50, W = 40, H = 96, CX = 20;
const S = createShell({ sky: 'day', ground: '#2F7FA8', fogFar: 260, groundShadow: false });
const KILL = B.ORANGE, PAD = B.CORE, GOAL = B.YELLOW;
const COLORS = [B.BLUE, B.WHITE, B.TEAL, B.YELLOW, B.TILE, B.WOOD];

// ---------------------------------------------------------------- the course
const R = rng(20251205);
const len = 26 * STAGES + 60, world = new VoxelWorld(W, H, len);
const set = (x, y, z, v) => { if (x >= 0 && x < W && y >= 0 && y < H && z >= 0 && z < len) world.data[world.idx(x, y, z)] = v; };
const fill = (x0, y0, z0, x1, y1, z1, v) => { for (let y = y0; y <= y1; y++) for (let z = z0; z <= z1; z++) for (let x = x0; x <= x1; x++) set(x, y, z, v); };
const cps = [];          // where each stage starts: {x, y, z}
const movers = [];       // platforms that move: {p, kind, a, b, speed, t}
const fades = [];        // platforms that drop away a moment after you land on them
const sweepers = [];     // orange bars that sweep across: touching one sends you back
let cur = { x: CX, y: 8, z: 4 };
const pad = (k) => { fill(cur.x - 2, cur.y, cur.z, cur.x + 2, cur.y, cur.z + 4, PAD); cps.push({ x: cur.x + 0.5, y: cur.y + 1, z: cur.z + 2.5, k }); cur.z += 5; };
const color = () => COLORS[Math.floor(R() * COLORS.length)];
const clampX = x => Math.max(4, Math.min(W - 5, x));

const STAGE = {
  hops(d) {                                    // jump from block to block
    const n = 4 + Math.floor(R() * 3), s = d < 0.3 ? 1 : 0, gap = 2 + (d > 0.5 ? 1 : 0);   // a jump is at most 3 empty blocks and 2 to the side
    for (let i = 0; i < n; i++) { cur.z += gap; cur.x = clampX(cur.x + Math.round((R() - 0.5) * 4)); if (gap === 2 && R() < 0.35) cur.y += 1; const c = color(); fill(cur.x - s, cur.y, cur.z, cur.x + s, cur.y, cur.z + s, c); cur.z += s + 1; }
    cur.z += gap;
  },
  beam(d) {                                    // a thin path, with turns later on
    const n = 2 + Math.floor(d * 3), c = color();
    for (let i = 0; i < n; i++) { const l = 5 + Math.floor(R() * 5); fill(cur.x, cur.y, cur.z, cur.x, cur.y, cur.z + l, c); cur.z += l;
      if (i < n - 1) { const nx = clampX(cur.x + (R() < 0.5 ? -1 : 1) * (3 + Math.floor(R() * 4))); fill(Math.min(cur.x, nx), cur.y, cur.z, Math.max(cur.x, nx), cur.y, cur.z, c); cur.x = nx; } }
    cur.z += 2;
  },
  lava(d) {                                    // an orange floor with a safe path of tiles across it
    const L = 12 + Math.floor(d * 8);
    fill(cur.x - 4, cur.y, cur.z, cur.x + 4, cur.y, cur.z + L, KILL);
    let x = cur.x, step = d < 0.4 ? 2 : 1;
    for (let z = cur.z; z <= cur.z + L; z += step + (d > 0.6 ? 1 : 0)) {
      const nx = Math.max(cur.x - 3, Math.min(cur.x + 3, x + Math.round((R() - 0.5) * 3)));
      fill(Math.min(x, nx) - (step > 1 ? 1 : 0), cur.y, z, Math.max(x, nx), cur.y, z + step - 1, B.WHITE);   // tiles always join up
      x = nx;
    }
    cur.z += L + 3; cur.x = x;
  },
  stairs(d) {                                  // pillars going up
    const n = 4 + Math.floor(R() * 3), c = color();
    for (let i = 0; i < n; i++) { cur.z += 2 + (d > 0.5 ? 1 : 0); cur.y += 1; cur.x = clampX(cur.x + (R() < 0.5 ? -2 : 2)); fill(cur.x - 1, cur.y - 3, cur.z, cur.x, cur.y, cur.z + 1, c); fill(cur.x - 1, cur.y, cur.z, cur.x, cur.y, cur.z + 1, B.WHITE); cur.z += 1; }
    cur.z += 3;
  },
  mover(d) {                                   // ride a platform across a wide gap
    const gap = 10 + Math.floor(d * 6), s = d < 0.5 ? 3 : 2;
    const p = S.addPlatform([s, 0.6, s], [cur.x + 0.5, cur.y + 0.7, cur.z + 1 + s / 2], '#3DA5FF');
    movers.push({ p, ax: 'z', a: cur.z + 1 + s / 2, b: cur.z + gap - s / 2, speed: 2.4 + d * 2, t: R() * 6 });
    cur.z += gap + 1;
  },
  side(d) {                                    // platforms sliding left and right
    const n = 3 + Math.floor(d * 2);
    for (let i = 0; i < n; i++) { cur.z += 3; const p = S.addPlatform([3, 0.6, 3], [cur.x + 0.5, cur.y + 0.7, cur.z + 1.5], '#3FE0C5');
      movers.push({ p, ax: 'x', a: cur.x - 4 + 0.5, b: cur.x + 4 + 0.5, speed: 2 + d * 2.5, t: i * 1.7 }); cur.z += 3; }
    cur.z += 3;
  },
  fade(d) {                                    // tiles that fall away soon after you step on them
    const n = 4 + Math.floor(d * 3);
    for (let i = 0; i < n; i++) { cur.z += 3; cur.x = clampX(cur.x + Math.round((R() - 0.5) * 4)); const p = S.addPlatform([3, 0.6, 3], [cur.x + 0.5, cur.y + 0.7, cur.z + 1.5], '#E8B53A', { fade: true });
      fades.push({ p, t: 0, down: 0, wait: 0.8 - d * 0.4 }); cur.z += 3; }
    cur.z += 3;
  },
  sweep(d) {                                   // walk a floor while orange bars sweep across it
    const L = 14 + Math.floor(d * 6), c = color();
    fill(cur.x - 4, cur.y, cur.z, cur.x + 4, cur.y, cur.z + L, c);
    for (let z = cur.z + 3; z < cur.z + L - 2; z += 5) { const p = S.addPlatform([0.8, 0.9, 2.6], [cur.x + 0.5, cur.y + 1.45, z + 1.3], '#FF7A33', { kill: true });
      p.solid = false; sweepers.push({ p, a: cur.x - 3.5, b: cur.x + 4.5, speed: 3 + d * 4, t: R() * 5 }); }
    cur.z += L + 2;
  },
  tower(d) {                                   // climb a spiral of single blocks
    const n = 8 + Math.floor(d * 6), cx = cur.x, cz = cur.z + 3, c = color();
    fill(cx - 1, cur.y - 2, cz - 1, cx + 1, cur.y + n, cz + 1, B.CONC);
    const ring = [[-2, -1], [-2, 1], [-1, 2], [1, 2], [2, 1], [2, -1], [1, -2], [-1, -2]];
    let y = cur.y; for (let i = 0; i < n; i++) { const [dx, dz] = ring[i % 8]; y++; set(cx + dx, y, cz + dz, c); }
    const [ex, ez] = ring[(n - 1) % 8]; cur.y = y; cur.x = cx + Math.sign(ex) * 2; cur.z = cz + ez;
    fill(cur.x - 1, cur.y, cur.z, cur.x + 1, cur.y, cur.z + 2, c); cur.z += 5; cur.x = clampX(cur.x);
  },
};
const ORDER = [['hops', 0], ['beam', 0], ['stairs', 0], ['hops', 0.1], ['lava', 0], ['mover', 0], ['beam', 0.2], ['side', 0], ['fade', 0], ['sweep', 0],
  ['tower', 0], ['hops', 0.3], ['lava', 0.3], ['mover', 0.3], ['fade', 0.3], ['sweep', 0.3], ['side', 0.4], ['beam', 0.5], ['stairs', 0.5], ['tower', 0.5]];
for (let k = 0; k < STAGES; k++) {
  pad(k);
  const d = Math.min(1, k / (STAGES - 8));
  const kind = k < ORDER.length ? ORDER[k][0] : Object.keys(STAGE)[Math.floor(R() * Object.keys(STAGE).length)];
  STAGE[kind](k < ORDER.length ? Math.max(ORDER[k][1], d * 0.8) : d);
  fill(cur.x - 2, cur.y, cur.z - 1, cur.x + 2, cur.y, cur.z - 1, B.WHITE);   // a step onto the next pad
  if (cur.y > H - 20) cur.y = H - 20;
}
// the finish: a gold square with a big cup
fill(cur.x - 5, cur.y, cur.z, cur.x + 5, cur.y, cur.z + 10, GOAL);
const goal = { x: cur.x + 0.5, y: cur.y + 1, z: cur.z + 5 };
fill(cur.x - 1, cur.y + 1, cur.z + 7, cur.x + 1, cur.y + 1, cur.z + 9, B.WOOD); fill(cur.x, cur.y + 2, cur.z + 8, cur.x, cur.y + 3, cur.z + 8, GOAL);
fill(cur.x - 1, cur.y + 4, cur.z + 7, cur.x + 1, cur.y + 6, cur.z + 9, GOAL); fill(cur.x, cur.y + 5, cur.z + 8, cur.x, cur.y + 6, cur.z + 8, 0);
S.setWorld(world);

// ---------------------------------------------------------------- you
const saved = profile.obby || { best: 0, stage: 0, bestTime: 0 };
let stage = Math.min(saved.stage || 0, STAGES - 1), runT = 0, done = false, falls = 0, net = { count: 0 };
const me = S.player = S.addUnit({ name: profile.name, speed: 7.5, jumpV: 10.6 });
function toCheckpoint() { const c = cps[stage]; me.pos.set(c.x, c.y + 0.01, c.z); me.vel.set(0, 0, 0); me.yaw = 0; S.cam.yaw = 0; }
toCheckpoint();
const gems = n => { profile.gems += n; save(profile); sync(profile).catch(() => {}); };
function keep() { profile.obby = { best: Math.max(saved.best, stage), stage, bestTime: saved.bestTime }; save(profile); }
function top() { S.setTop(`<div class="p">المرحلة <span class="num">${Math.min(stage + 1, STAGES)}</span><span style="opacity:.6">/${STAGES}</span></div><div class="p num">${fmtTime(runT)}</div><div class="p">وقعت <span class="num">${falls}</span></div>${net.count ? `<div class="p">👥 <span class="num">${net.count + 1}</span></div>` : ''}`); }
function fall() { falls++; if (!S.test) sfx.hurt(); toCheckpoint(); }

S.onFrame(dt => {
  if (!done) runT += dt;
  for (const m of movers) { m.t += dt; const k = (Math.sin(m.t * m.speed / Math.abs(m.b - m.a) * Math.PI) + 1) / 2; m.p.pos[m.ax] = m.a + (m.b - m.a) * k; }
  for (const s of sweepers) { s.t += dt; const k = (Math.sin(s.t * s.speed / Math.abs(s.b - s.a) * Math.PI) + 1) / 2; s.p.pos.x = s.a + (s.b - s.a) * k; }
  for (const f of fades) {
    const on = me.onGround && Math.abs(me.pos.x - f.p.pos.x) < 1.8 && Math.abs(me.pos.z - f.p.pos.z) < 1.8 && Math.abs(me.pos.y - (f.p.pos.y + 0.3)) < 0.3;
    if (f.down > 0) { f.down -= dt; if (f.down <= 0) { f.p.solid = true; f.p.mesh.visible = true; f.p.mesh.material.opacity = 1; f.t = 0; } continue; }
    if (on || f.t > 0) { f.t += dt; f.p.mesh.material.opacity = 1 - Math.min(0.7, f.t / f.wait * 0.7); f.p.mesh.position.y = f.p.pos.y + Math.sin(f.t * 40) * 0.04; }
    if (f.t > f.wait) { f.p.solid = false; f.p.mesh.visible = false; f.down = 2.5; }
  }
  // orange: back to the last pad
  if (S.touching(me, KILL)) return fall();
  for (const s of sweepers) if (Math.abs(me.pos.x - s.p.pos.x) < 0.85 && Math.abs(me.pos.z - s.p.pos.z) < 1.5 && me.pos.y < s.p.pos.y + 0.45 && me.pos.y + 1.7 > s.p.pos.y - 0.45) return fall();
  if (me.pos.y < cps[stage].y - 12 || me.pos.y < 3) return fall();   // dropped into the sea
  // reached a new pad
  if (me.onGround && S.under(me).block === PAD) {
    let k = stage; for (let i = stage + 1; i < cps.length; i++) if (Math.abs(me.pos.z - cps[i].z) < 3.2 && Math.abs(me.pos.y - cps[i].y) < 1.2) k = i;
    if (k > stage) {
      const fresh = k > (saved.best || 0); stage = k; keep(); if (fresh) { saved.best = k; gems(2); }
      S.big('المرحلة ' + (k + 1), fresh ? '+2 💎' : ''); if (!S.test) sfx.ui();
    }
  }
  if (!done && me.onGround && S.under(me).block === GOAL) finish();
  top();
});
function finish() {
  done = true; me.wave = true; if (!S.test) sfx.win();
  const first = !saved.won, best = !saved.bestTime || runT < saved.bestTime;
  saved.won = true; if (best && falls < 9999) saved.bestTime = runT;
  profile.obby = { best: STAGES, stage: 0, bestTime: saved.bestTime, won: true }; save(profile);
  gems(first ? 100 : 20);
  document.getElementById('endt').textContent = 'وصلت للآخر!';
  document.getElementById('endp').innerHTML = `وقتك <b class="num">${fmtTime(runT)}</b> · وقعت ${falls} مرة${best ? '<br>هاد أحسن وقت إلك!' : ''}<br>ربحت <b>${first ? 100 : 20} 💎</b>`;
  setTimeout(() => { document.getElementById('end').hidden = false; }, 1500);
}
document.getElementById('again').onclick = () => { stage = 0; runT = 0; falls = 0; done = false; me.wave = false; document.getElementById('end').hidden = true; keep(); toCheckpoint(); };
document.getElementById('restart').onclick = () => { if (!confirm('ترجع لأول مرحلة؟')) return; stage = 0; runT = 0; falls = 0; keep(); toCheckpoint(); S.setPause(false); };
document.getElementById('back1').onclick = () => { if (stage > 0) { stage--; keep(); } toCheckpoint(); S.setPause(false); };
if (stage > 0) S.toast('كمّلت من المرحلة ' + (stage + 1), 3); else S.big('سباق العقبات', 'وصل لآخر مرحلة · لا تدعس عالبرتقاني', 3);
top();
net = together(S, 'obby', { extra: () => ({ s: stage + 1 }), tag: (p, d) => d.s ? `${p.name} · ${d.s}` : p.name });
window.__obby = { S, me, cps, goal, get stage() { return stage; }, set stage(v) { stage = v; toCheckpoint(); }, world };
S.start();
