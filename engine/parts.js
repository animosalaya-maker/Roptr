// Roptr grown-up look: textured voxel blocks (concrete, rusty metal, dirt...), soldier-style
// characters with team light strips, dark sci-fi tools. Still blocky, still no blood.
import * as THREE from '../lib/three.module.min.js';
import { RoundedBoxGeometry } from '../lib/addons/RoundedBoxGeometry.js';

// two looks: 'voxel' (pixel-textured blocks) and 'parts' (smooth plastic parts with soft rounded edges)
export const STYLE = { parts: true };
export function useParts() { STYLE.parts = true; }
const PART_COLOR = { concrete: '#B9B4AA', concrete2: '#9C978E', brick: '#A3523B', metal: '#B4532F', metal2: '#4F7F86', metal3: '#5F7347',
  steel: '#6E747E', dirt: '#9C7E57', grass: '#5E9A45', asphalt: '#3F4147', wood: '#8A6440', sandbag: '#BBA77A', rubble: '#A29C92', roof: '#55585F' };

export function rng(seed = 7) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// ---------- pixel textures, drawn once on small canvases ----------
const TEX = {};
function makeTex(kind) {
  const N = 32, c = document.createElement('canvas'); c.width = c.height = N;
  const g = c.getContext('2d'), R = rng(kind.length * 97 + 13);
  const P = {
    concrete: ['#9A968C', 10], concrete2: ['#7E7B74', 10], brick: ['#8C4A36', 14], metal: ['#8A3E24', 12],
    metal2: ['#3E5A5C', 10], metal3: ['#4C5A3A', 10], steel: ['#565C66', 8], dirt: ['#7A6447', 14], grass: ['#6B7240', 16],
    asphalt: ['#3A3B3F', 8], wood: ['#6E5034', 10], sandbag: ['#9C8A62', 12], rubble: ['#85817A', 16], roof: ['#4A4C52', 8],
  }[kind];
  g.fillStyle = P[0]; g.fillRect(0, 0, N, N);
  const img = g.getImageData(0, 0, N, N), d = img.data;
  for (let i = 0; i < N * N; i++) { const n = (R() - 0.5) * P[1] * 2; d[i * 4] += n; d[i * 4 + 1] += n; d[i * 4 + 2] += n; }
  g.putImageData(img, 0, 0);
  const dark = a => `rgba(0,0,0,${a})`, light = a => `rgba(255,255,255,${a})`;
  if (kind === 'brick') { g.fillStyle = '#B8AE9C55'; for (let y = 0; y < N; y += 8) { g.fillRect(0, y, N, 1); for (let x = (y / 8) % 2 ? 0 : 8; x < N; x += 16) g.fillRect(x, y, 1, 8); } }
  if (kind.startsWith('metal')) { for (let x = 2; x < N; x += 5) { g.fillStyle = dark(0.25); g.fillRect(x, 0, 1, N); g.fillStyle = light(0.08); g.fillRect(x + 1, 0, 1, N); }
    g.fillStyle = '#5A2A16'; for (let i = 0; i < 14; i++) g.fillRect(R() * N | 0, R() * N | 0, 1 + R() * 3 | 0, 1 + R() * 2 | 0); }
  if (kind.startsWith('concrete') || kind === 'rubble') { g.strokeStyle = dark(0.35); g.beginPath(); let x = R() * N, y = 0; g.moveTo(x, y); for (let i = 0; i < 6; i++) { x += (R() - 0.5) * 10; y += 6; g.lineTo(x, y); } g.stroke(); }
  if (kind === 'wood') { for (let y = 0; y < N; y += 8) { g.fillStyle = dark(0.35); g.fillRect(0, y, N, 1); } g.fillStyle = dark(0.5); g.fillRect(3, 3, 1, 1); g.fillRect(28, 11, 1, 1); g.fillRect(3, 19, 1, 1); g.fillRect(28, 27, 1, 1); }
  if (kind === 'sandbag') { for (let y = 0; y < N; y += 8) { g.fillStyle = dark(0.3); g.fillRect(0, y + 7, N, 1); g.fillStyle = light(0.1); g.fillRect(0, y, N, 1); } }
  if (kind === 'grass') { for (let i = 0; i < 40; i++) { g.fillStyle = R() < 0.5 ? '#8A8A4A' : '#4E5A2E'; g.fillRect(R() * N | 0, R() * N | 0, 1, 2); } }
  if (kind === 'asphalt') { g.fillStyle = dark(0.3); for (let i = 0; i < 3; i++) g.fillRect(R() * N | 0, R() * N | 0, 4 + R() * 8 | 0, 1); }
  // block edges: dark rim + light top rim gives the blocky "beveled" look
  g.fillStyle = dark(0.35); g.fillRect(0, N - 1, N, 1); g.fillRect(N - 1, 0, 1, N);
  g.fillStyle = light(0.12); g.fillRect(0, 0, N, 1); g.fillRect(0, 0, 1, N);
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.minFilter = THREE.NearestMipmapLinearFilter; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
export const tex = k => TEX[k] || (TEX[k] = makeTex(k));

// blocks grouped by texture; each group becomes one InstancedMesh
export class World {
  constructor(seed = 3) { this.g = {}; this.R = rng(seed); }
  add(kind, x, y, z, s = 1, rot = null, shade = 0.12) { if (STYLE.parts && y === -0.5) return; (this.g[kind] ||= []).push([x, y, z, s, rot, STYLE.parts ? Math.min(shade, 0.06) : shade]); }
  build(scene) {
    const o = new THREE.Object3D(), c = new THREE.Color();
    for (const [kind, list] of Object.entries(this.g)) {
      const geo = STYLE.parts ? new RoundedBoxGeometry(1, 1, 1, 2, 0.07) : new THREE.BoxGeometry(1, 1, 1);
      const mt = STYLE.parts ? new THREE.MeshStandardMaterial({ color: PART_COLOR[kind], roughness: kind === 'steel' ? 0.35 : 0.55, metalness: kind === 'steel' ? 0.4 : 0 })
                             : new THREE.MeshStandardMaterial({ map: tex(kind), roughness: kind === 'steel' ? 0.55 : 0.95, metalness: kind === 'steel' ? 0.3 : 0 });
      const m = new THREE.InstancedMesh(geo, mt, list.length);
      list.forEach(([x, y, z, s, rot, sh], i) => {
        o.position.set(x, y, z); o.scale.setScalar(s); rot ? o.rotation.set(...rot) : o.rotation.set(0, 0, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix);
        const k = 1 - this.R() * sh; c.setRGB(k, k, k); m.setColorAt(i, c);
      });
      m.castShadow = m.receiveShadow = true; scene.add(m);
    }
  }
}

// ---------- parts ----------
const mats = {};
function mat(color, glow = false) {
  const key = color + glow;
  return mats[key] ||= glow ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshStandardMaterial({ color, roughness: STYLE.parts ? 0.5 : 0.85 });
}
export function box(parent, w, h, d, x, y, z, color, glow = false) {
  const geo = STYLE.parts && !glow ? new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.2) : new THREE.BoxGeometry(w, h, d);
  const m = new THREE.Mesh(geo, mat(color, glow));
  m.position.set(x, y, z); m.castShadow = !glow; m.receiveShadow = true; parent.add(m); return m;
}

// Soldier-style player: normal proportions, helmet with goggles, vest with pouches.
// The team shows as glowing strips on helmet, shoulders and armband.
export function soldier({ team = '#FF7A33', suit = '#3B3F36', vest = '#2A2D2A', skin = '#C99472', helmet = '#2B2E28', pose = 'aim' } = {}) {
  const g = new THREE.Group(), boot = '#1E1E1E', glove = '#232323';
  const leg = x => { const L = new THREE.Group(); L.position.set(x, 1.0, 0);
    box(L, 0.3, 0.98, 0.32, 0, -0.48, 0, suit); box(L, 0.32, 0.16, 0.34, 0, -0.42, 0.02, '#2E312B');
    box(L, 0.34, 0.24, 0.46, 0, -0.9, 0.05, boot); g.add(L); return L; };
  const legL = leg(-0.18), legR = leg(0.18);
  box(g, 0.7, 0.86, 0.38, 0, 1.42, 0, suit);
  box(g, 0.76, 0.6, 0.46, 0, 1.52, 0, vest);
  for (const x of [-0.2, 0, 0.2]) box(g, 0.16, 0.18, 0.1, x, 1.36, 0.26, '#3A3E36');
  box(g, 0.74, 0.1, 0.44, 0, 1.02, 0, '#1E201C');
  box(g, 0.3, 0.3, 0.16, 0, 1.55, -0.3, '#30332D');                        // back pack
  const head = new THREE.Group(); head.position.set(0, 2.08, 0); g.add(head);
  box(head, 0.44, 0.48, 0.44, 0, 0, 0, skin);
  box(head, 0.52, 0.24, 0.54, 0, 0.24, -0.01, helmet);                  // helmet
  box(head, 0.56, 0.06, 0.58, 0, 0.13, 0, '#23261F');
  box(head, 0.06, 0.05, 0.4, 0, 0.37, 0, team, true);                     // helmet light strip
  box(head, 0.46, 0.12, 0.08, 0, 0.06, 0.24, '#151515');                   // goggles
  box(head, 0.12, 0.07, 0.03, -0.11, 0.06, 0.29, '#6FA6B8'); box(head, 0.12, 0.07, 0.03, 0.11, 0.06, 0.29, '#6FA6B8');
  box(head, 0.4, 0.14, 0.06, 0, -0.16, 0.22, '#2E312B');                   // neck scarf
  const arm = x => { const A = new THREE.Group(); A.position.set(x, 1.78, 0);
    box(A, 0.22, 0.8, 0.26, 0, -0.36, 0, suit); box(A, 0.26, 0.26, 0.3, 0, -0.02, 0, '#2E312B');
    box(A, 0.27, 0.05, 0.31, 0, -0.2, 0, team, true);                     // armband
    box(A, 0.22, 0.18, 0.24, 0, -0.8, 0, glove); g.add(A); return A; };
  const armL = arm(-0.48), armR = arm(0.48);
  if (pose === 'aim') { armR.rotation.x = -1.45; armL.rotation.x = -1.35; armL.rotation.z = -0.5; }
  if (pose === 'run') { armR.rotation.x = -1.2; armL.rotation.x = -0.9; armL.rotation.z = -0.4; legL.rotation.x = 0.55; legR.rotation.x = -0.5; }
  if (pose === 'crouch') { armR.rotation.x = -1.45; armL.rotation.x = -1.35; armL.rotation.z = -0.5; legL.rotation.x = -1.2; legR.rotation.x = 0.3; g.position.y = -0.35; }
  g.userData = { legL, legR, armL, armR, head };
  return g;
}

// tools: dark gunmetal bodies with a glowing team cell. Sci-fi, not real guns.
export const TOOLS = {
  blaster(g, t) {
    box(g, 0.2, 0.24, 0.95, 0, 0, 0, '#2C2F33'); box(g, 0.22, 0.08, 0.7, 0, 0.15, 0.05, '#3A3E44');
    box(g, 0.14, 0.14, 0.4, 0, 0.02, -0.62, '#1B1D20'); box(g, 0.16, 0.04, 0.3, 0, 0.1, -0.6, t, true);
    box(g, 0.12, 0.3, 0.14, 0, -0.24, 0.18, '#1E2023'); box(g, 0.1, 0.22, 0.24, 0, -0.18, -0.15, '#2C2F33');
    box(g, 0.16, 0.12, 0.28, 0, -0.02, 0.55, '#24272B'); box(g, 0.05, 0.08, 0.5, 0.11, 0, -0.1, t, true);
  },
  hammer(g, t) {
    box(g, 0.1, 0.1, 1.1, 0, 0, 0, '#2C2F33'); box(g, 0.12, 0.12, 0.3, 0, 0, 0.45, '#1B1D20');
    box(g, 0.5, 0.34, 0.34, 0, 0, -0.6, '#4A4F57'); box(g, 0.52, 0.06, 0.36, 0, 0.1, -0.6, t, true);
    box(g, 0.16, 0.24, 0.24, -0.32, 0, -0.6, '#2C2F33');
  },
  launcher(g, t) {
    box(g, 0.32, 0.32, 1.05, 0, 0, 0, '#33373C'); box(g, 0.38, 0.38, 0.14, 0, 0, -0.56, '#1B1D20');
    box(g, 0.2, 0.2, 0.04, 0, 0, -0.64, t, true); box(g, 0.24, 0.2, 0.4, 0, 0.26, 0.05, '#2A2D31');
    box(g, 0.12, 0.3, 0.16, 0, -0.28, 0.18, '#1E2023');
  },
  charge(g, t) {
    box(g, 0.44, 0.3, 0.3, 0, 0, 0, '#3A3E44'); box(g, 0.46, 0.06, 0.32, 0, 0.06, 0, t, true);
    box(g, 0.12, 0.1, 0.12, 0, 0.2, 0, '#1B1D20');
  },
  longshot(g, t) {
    box(g, 0.14, 0.2, 1.7, 0, 0, 0, '#2C2F33'); box(g, 0.1, 0.1, 0.5, 0, 0, -1.0, '#1B1D20');
    box(g, 0.12, 0.12, 0.44, 0, 0.18, 0.05, '#3A3E44'); box(g, 0.08, 0.08, 0.02, 0, 0.18, -0.18, t, true);
    box(g, 0.04, 0.06, 1.2, 0.09, 0, -0.2, t, true); box(g, 0.12, 0.3, 0.14, 0, -0.24, 0.4, '#1E2023');
  },
};
const BODY = new Set(['#2c2f33', '#33373c', '#4a4f57']), BODY2 = new Set(['#3a3e44', '#24272b', '#2a2d31']);
export function tool(name, team = '#FF7A33', pack = null) {
  const g = new THREE.Group(); TOOLS[name](g, team);
  if (pack) g.traverse(o => { if (!o.isMesh) return; const h = '#' + o.material.color.getHexString();
    if (BODY.has(h) || BODY2.has(h)) { o.material = o.material.clone(); o.material.color.set(BODY.has(h) ? pack.main : pack.dark); } });
  return g;
}

export function jeep(team = '#FF7A33') {
  const g = new THREE.Group(), body = '#4A5038';
  box(g, 2.2, 0.7, 3.6, 0, 0.95, 0, body); box(g, 2.0, 0.45, 1.2, 0, 1.45, -1.1, body);
  box(g, 1.9, 0.6, 0.08, 0, 1.9, -0.5, '#2A3338'); box(g, 2.0, 0.1, 0.1, 0, 2.22, -0.5, '#1E1E1E');
  box(g, 2.24, 0.06, 0.5, 0, 1.31, 0.6, team, true);
  for (const [x, z] of [[-1.15, -1.2], [1.15, -1.2], [-1.15, 1.2], [1.15, 1.2]]) { box(g, 0.5, 0.95, 0.95, x, 0.48, z, '#1A1A1A'); box(g, 0.52, 0.34, 0.34, x, 0.48, z, '#4A4A48'); }
  box(g, 1.0, 0.5, 0.8, 0, 1.45, 1.2, '#2A2C28'); box(g, 2.3, 0.2, 0.3, 0, 0.7, -1.9, '#2A2C28');
  box(g, 0.3, 0.2, 0.06, -0.7, 1.05, -1.82, '#E8D9A8', true); box(g, 0.3, 0.2, 0.06, 0.7, 1.05, -1.82, '#E8D9A8', true);
  return g;
}

export function heli(team = '#FF7A33') {
  const g = new THREE.Group(), body = '#3E4436';
  box(g, 1.8, 1.5, 3.2, 0, 1.6, 0, body); box(g, 1.6, 1.0, 1.1, 0, 1.75, -2.0, '#26303A');
  box(g, 0.45, 0.45, 3.6, 0, 2.0, 3.0, body); box(g, 0.1, 1.2, 0.7, 0, 2.5, 4.6, '#2A2C28');
  box(g, 1.84, 0.08, 0.6, 0, 2.0, 0.6, team, true);
  const r = new THREE.Group(); r.position.set(0, 2.85, 0); r.rotation.y = 0.5; g.add(r);
  box(r, 8, 0.06, 0.32, 0, 0, 0, '#151515'); box(r, 0.32, 0.06, 8, 0, 0, 0, '#151515'); box(g, 0.3, 0.4, 0.3, 0, 2.6, 0, '#1E1E1E');
  for (const x of [-0.8, 0.8]) { box(g, 0.12, 0.12, 3, x, 0.2, -0.2, '#1E1E1E'); box(g, 0.08, 0.7, 0.08, x, 0.5, -0.9, '#1E1E1E'); box(g, 0.08, 0.7, 0.08, x, 0.5, 0.6, '#1E1E1E'); }
  return g;
}
