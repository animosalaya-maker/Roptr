// The player's profile. For now it lives on the device as a guest profile; when the game server
// is ready, the server becomes the owner of gems, level and items (the phone only keeps a login
// token and settings) and this file will read them from there instead.
const KEY = 'roptr.profile.v1';

const DEFAULT = {
  name: 'ضيف',
  level: 1, xp: 0,
  gems: 0,
  outfit: { suit: '#55604A', vest: '#34402F', skin: '#C99472', helmet: '#2B2E28', light: '#FF7A33', suitId: 'field', helmetId: 'dark' },
  wardrobe: ['field', 'urban', 'dark'],
  stats: { rounds: 0, wins: 0, kills: 0, broke: 0, built: 0 },
  daily: null,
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

// ---- daily tasks: reset every day, gems are added as soon as a task is done
export const TASKS = [
  { id: 'rounds', text: 'العب جولتين', need: 2, gems: 10 },
  { id: 'built', text: 'ابنِ 20 مكعّب', need: 20, gems: 10 },
  { id: 'wins', text: 'اربح جولة', need: 1, gems: 25 },
];
const today = () => new Date().toISOString().slice(0, 10);
export function daily(p) {
  if (!p.daily || p.daily.date !== today()) p.daily = { date: today(), rounds: 0, built: 0, wins: 0, done: [] };
  return p.daily;
}
// after a round: update totals and today's tasks. Returns the tasks finished by this round.
export function recordRound(p, r) {
  p.stats = p.stats || { rounds: 0, wins: 0, kills: 0, broke: 0, built: 0 };
  p.stats.rounds++; if (r.win) p.stats.wins++;
  p.stats.kills += r.kills; p.stats.broke += r.broke; p.stats.built += r.built;
  const d = daily(p); d.rounds++; d.built += r.built; if (r.win) d.wins++;
  const fresh = [];
  for (const t of TASKS) if (!d.done.includes(t.id) && d[t.id] >= t.need) { d.done.push(t.id); p.gems += t.gems; fresh.push(t); }
  save(p); return fresh;
}
