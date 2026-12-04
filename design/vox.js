// Shared voxel helpers for the design mockups (and later the game): block batches, the Roptır
// character, weapons and the jeep. Everything is plain boxes with flat colours.
import * as THREE from '../lib/three.module.min.js';

// small seeded random so every render looks the same
export function rng(seed = 7) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

const C = new THREE.Color();
// a batch of unit blocks drawn as one InstancedMesh; each block gets a slightly varied shade
export class Blocks {
  constructor(rand = rng(3)) { this.items = []; this.rand = rand; }
  add(x, y, z, color, jitter = 0.06, scale = 1, rot = null) { this.items.push({ x, y, z, color, jitter, scale, rot }); return this; }
  mesh({ shadows = true } = {}) {
    const geo = new THREE.BoxGeometry(1, 1, 1);
    const mat = new THREE.MeshLambertMaterial();
    const m = new THREE.InstancedMesh(geo, mat, this.items.length);
    const o = new THREE.Object3D();
    this.items.forEach((b, i) => {
      o.position.set(b.x, b.y, b.z); o.scale.setScalar(b.scale);
      if (b.rot) o.rotation.set(b.rot[0], b.rot[1], b.rot[2]); else o.rotation.set(0, 0, 0);
      o.updateMatrix(); m.setMatrixAt(i, o.matrix);
      C.set(b.color); const k = 1 + (this.rand() - 0.5) * 2 * b.jitter; C.multiplyScalar(k);
      m.setColorAt(i, C);
    });
    m.castShadow = shadows; m.receiveShadow = true;
    return m;
  }
}

// one coloured box as its own mesh
export function box(parent, w, h, d, x, y, z, color, opts = {}) {
  const mat = opts.emissive ? new THREE.MeshBasicMaterial({ color }) : new THREE.MeshLambertMaterial({ color });
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  m.position.set(x, y, z); m.castShadow = opts.shadow !== false; m.receiveShadow = true;
  parent.add(m); return m;
}

// The Roptır player: chunky body, helmet in the team colour, wide dark visor with two light dots.
export function character({ team = '#FF6A2B', suit = '#2B3350', skin = '#E9B48A', pose = 'aim', visor = '#141A2E', eyes = '#FFE9A8' } = {}) {
  const g = new THREE.Group();
  const legL = new THREE.Group(), legR = new THREE.Group();
  box(legL, 0.42, 0.9, 0.46, 0, -0.45, 0, suit); box(legL, 0.46, 0.22, 0.56, 0, -0.86, 0.05, '#1A1F33');
  box(legR, 0.42, 0.9, 0.46, 0, -0.45, 0, suit); box(legR, 0.46, 0.22, 0.56, 0, -0.86, 0.05, '#1A1F33');
  legL.position.set(-0.24, 0.95, 0); legR.position.set(0.24, 0.95, 0); g.add(legL, legR);
  // torso: suit with a team-colour vest and a belt
  box(g, 1.0, 0.95, 0.56, 0, 1.42, 0, suit);
  box(g, 1.04, 0.62, 0.6, 0, 1.55, 0, team);
  box(g, 1.04, 0.14, 0.6, 0, 1.0, 0, '#1A1F33');
  box(g, 0.3, 0.2, 0.08, 0.22, 1.62, 0.31, '#F4F1EA');            // vest badge
  // head: skin cube, helmet on top, visor across the eyes
  const head = new THREE.Group(); head.position.set(0, 2.25, 0); g.add(head);
  box(head, 0.76, 0.72, 0.72, 0, 0, 0, skin);
  box(head, 0.86, 0.3, 0.82, 0, 0.3, 0, team);
  box(head, 0.9, 0.08, 0.4, 0, 0.17, 0.3, team);                    // helmet brim
  box(head, 0.8, 0.22, 0.1, 0, 0.02, 0.37, visor);
  box(head, 0.1, 0.08, 0.04, -0.18, 0.03, 0.43, eyes, { emissive: true, shadow: false });
  box(head, 0.1, 0.08, 0.04, 0.18, 0.03, 0.43, eyes, { emissive: true, shadow: false });
  // arms
  const armL = new THREE.Group(), armR = new THREE.Group();
  box(armL, 0.3, 0.86, 0.34, 0, -0.38, 0, suit); box(armL, 0.32, 0.22, 0.36, 0, -0.8, 0, skin);
  box(armR, 0.3, 0.86, 0.34, 0, -0.38, 0, suit); box(armR, 0.32, 0.22, 0.36, 0, -0.8, 0, skin);
  box(armL, 0.36, 0.3, 0.4, 0, -0.04, 0, team); box(armR, 0.36, 0.3, 0.4, 0, -0.04, 0, team);
  armL.position.set(-0.66, 1.84, 0); armR.position.set(0.66, 1.84, 0); g.add(armL, armR);
  if (pose === 'aim') { armR.rotation.x = -1.45; armL.rotation.x = -1.3; armL.rotation.z = -0.45; }
  if (pose === 'run') { armR.rotation.x = -0.8; armL.rotation.x = 0.7; legL.rotation.x = 0.6; legR.rotation.x = -0.6; }
  if (pose === 'wave') { armR.rotation.z = 2.6; }
  g.userData = { head, armL, armR, legL, legR };
  return g;
}

// ---------- weapons (cartoon, no realistic guns) ----------
// each returns a Group about 1.2 units long, pointing along -z
export const WEAPONS = {
  blaster(g) {      // Foam Blaster: chunky body, foam tank on top, wide nozzle
    box(g, 0.34, 0.34, 1.0, 0, 0, 0, '#F4F1EA');
    box(g, 0.36, 0.12, 1.02, 0, -0.12, 0, '#FF6A2B');
    box(g, 0.26, 0.26, 0.42, 0, 0.27, 0.05, '#3FE0C5');
    box(g, 0.44, 0.44, 0.16, 0, 0, -0.56, '#FF6A2B');
    box(g, 0.22, 0.22, 0.06, 0, 0, -0.65, '#141A2E', { shadow: false });
    box(g, 0.2, 0.42, 0.22, 0, -0.32, 0.22, '#2B3350');
  },
  hammer(g) {       // Builder Hammer: wooden handle, big block head
    box(g, 0.14, 0.14, 1.2, 0, 0, 0, '#B5814A');
    box(g, 0.18, 0.18, 0.2, 0, 0, 0.55, '#2B3350');
    box(g, 0.62, 0.42, 0.42, 0, 0, -0.62, '#FF6A2B');
    box(g, 0.66, 0.1, 0.46, 0, 0.16, -0.62, '#FFA35C');
    box(g, 0.2, 0.3, 0.3, -0.38, 0, -0.62, '#F4F1EA');
  },
  paint(g) {        // Paint Launcher: short wide tube with a goo drum
    box(g, 0.42, 0.42, 0.9, 0, 0, 0, '#3BA7FF');
    box(g, 0.5, 0.5, 0.18, 0, 0, -0.5, '#F4F1EA');
    box(g, 0.3, 0.3, 0.06, 0, 0, -0.6, '#141A2E', { shadow: false });
    box(g, 0.36, 0.36, 0.36, 0, 0.36, 0.1, '#C6F432');
    box(g, 0.2, 0.4, 0.22, 0, -0.34, 0.2, '#2B3350');
  },
  bubble(g) {       // Bubble Bomb: round-ish block bomb with a pull ring
    box(g, 0.6, 0.6, 0.6, 0, 0, 0, '#3FE0C5');
    box(g, 0.7, 0.4, 0.4, 0, 0, 0, '#3FE0C5'); box(g, 0.4, 0.7, 0.4, 0, 0, 0, '#3FE0C5'); box(g, 0.4, 0.4, 0.7, 0, 0, 0, '#3FE0C5');
    box(g, 0.16, 0.16, 0.16, 0.12, 0.12, 0.3, '#E6FFFB');
    box(g, 0.2, 0.16, 0.2, 0, 0.4, 0, '#2B3350');
    box(g, 0.26, 0.05, 0.05, 0, 0.52, 0, '#FFC93C'); box(g, 0.05, 0.12, 0.05, 0.12, 0.47, 0, '#FFC93C'); box(g, 0.05, 0.12, 0.05, -0.12, 0.47, 0, '#FFC93C');
  },
  zapper(g) {       // Long Zapper: long thin body, coil rings, scope
    box(g, 0.22, 0.26, 1.6, 0, 0, 0, '#2B3350');
    for (let i = 0; i < 3; i++) box(g, 0.32, 0.32, 0.08, 0, 0, -0.35 - i * 0.18, '#FFC93C');
    box(g, 0.14, 0.14, 0.5, 0, 0.24, 0.1, '#F4F1EA');
    box(g, 0.1, 0.1, 0.04, 0, 0.24, -0.16, '#3FE0C5', { emissive: true });
    box(g, 0.16, 0.36, 0.2, 0, -0.28, 0.4, '#FF6A2B');
  },
  cannon(g) {       // Block Cannon: shoots a block that breaks walls
    box(g, 0.5, 0.5, 1.1, 0, 0, 0, '#5A6078');
    box(g, 0.6, 0.6, 0.2, 0, 0, -0.58, '#2B3350');
    box(g, 0.34, 0.34, 0.06, 0, 0, -0.69, '#141A2E', { shadow: false });
    box(g, 0.26, 0.26, 0.26, 0, 0, -0.62, '#FF6A2B');
    box(g, 0.56, 0.16, 0.5, 0, 0.32, 0.15, '#FF6A2B');
    box(g, 0.22, 0.42, 0.24, 0, -0.38, 0.25, '#2B3350');
  },
};
export function weapon(name) { const g = new THREE.Group(); WEAPONS[name](g); return g; }

// a little open-top jeep
export function jeep(body = '#8A9A5B', stripe = '#FF6A2B') {
  const g = new THREE.Group();
  box(g, 2.2, 0.7, 3.6, 0, 0.9, 0, body);
  box(g, 2.24, 0.16, 3.64, 0, 1.0, 0, stripe);
  box(g, 2.0, 0.5, 1.1, 0, 1.45, -1.1, body);                       // hood
  box(g, 1.9, 0.7, 0.08, 0, 1.9, -0.5, '#BFE6FF');                 // windscreen
  box(g, 2.0, 0.1, 0.1, 0, 2.25, -0.5, '#2B3350');
  box(g, 0.5, 0.3, 0.1, -0.6, 1.0, -1.82, '#FFE9A8', { emissive: true }); box(g, 0.5, 0.3, 0.1, 0.6, 1.0, -1.82, '#FFE9A8', { emissive: true });
  for (const [x, z] of [[-1.15, -1.2], [1.15, -1.2], [-1.15, 1.2], [1.15, 1.2]]) { box(g, 0.5, 0.9, 0.9, x, 0.45, z, '#1A1F33'); box(g, 0.52, 0.36, 0.36, x, 0.45, z, '#9AA4C7'); }
  box(g, 1.0, 0.5, 0.8, 0, 1.4, 1.2, '#2B3350');                    // seat block
  box(g, 0.9, 0.9, 0.3, 0, 1.4, 1.75, '#5A6078');                   // spare tyre holder
  return g;
}

// a small cartoon helicopter (team colour body, glass cockpit, two blades)
export function heli(team = '#FF6A2B') {
  const g = new THREE.Group();
  box(g, 1.8, 1.6, 3.0, 0, 1.6, 0, team);
  box(g, 1.7, 1.1, 1.2, 0, 1.8, -1.9, '#BFE6FF');
  box(g, 1.84, 0.2, 3.04, 0, 1.1, 0, '#F4F1EA');
  box(g, 0.5, 0.5, 3.4, 0, 2.0, 2.9, team);
  box(g, 0.12, 1.2, 0.7, 0, 2.5, 4.4, '#2B3350');
  box(g, 0.3, 0.3, 0.3, 0, 2.6, 0, '#2B3350'); box(g, 0.2, 0.5, 0.2, 0, 2.6, 0, '#2B3350');
  const rot = new THREE.Group(); rot.position.set(0, 2.9, 0); g.add(rot);
  box(rot, 7.5, 0.08, 0.36, 0, 0, 0, '#1A1F33'); box(rot, 0.36, 0.08, 7.5, 0, 0, 0, '#1A1F33'); rot.rotation.y = 0.5;
  for (const x of [-0.8, 0.8]) { box(g, 0.14, 0.14, 3.0, x, 0.2, -0.2, '#2B3350'); box(g, 0.1, 0.7, 0.1, x, 0.5, -0.9, '#2B3350'); box(g, 0.1, 0.7, 0.1, x, 0.5, 0.6, '#2B3350'); }
  return g;
}
