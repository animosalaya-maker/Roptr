// The player's profile. For now it lives on the device as a guest profile; when the game server
// is ready, the server becomes the owner of gems, level and items (the phone only keeps a login
// token and settings) and this file will read them from there instead.
const KEY = 'roptr.profile.v1';

const DEFAULT = {
  name: 'ضيف',
  level: 1, xp: 0,
  gems: 0,
  outfit: { suit: '#55604A', vest: '#34402F', skin: '#C99472', light: '#FF7A33' },
  loadout: ['blaster', 'hammer', null, null],
  owned: ['blaster', 'hammer'],
  settings: { sound: 0.8, music: 0.5, sensitivity: 1 },
};

export function xpForLevel(lv) { return 400 + lv * 100; }   // XP needed to go from lv to lv+1

export function load() {
  try { const p = JSON.parse(localStorage.getItem(KEY)); if (p) return { ...structuredClone(DEFAULT), ...p }; } catch (e) {}
  const p = structuredClone(DEFAULT);
  p.name = 'ضيف_' + Math.floor(1000 + Math.random() * 9000);
  save(p); return p;
}

export function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} }

export function addXp(p, n) {
  p.xp += n;
  while (p.xp >= xpForLevel(p.level)) { p.xp -= xpForLevel(p.level); p.level++; }
  save(p); return p;
}

export function fmt(n) { return n.toLocaleString('en-US'); }
