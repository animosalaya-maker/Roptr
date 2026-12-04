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
  upgrades: {},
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

export function save(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {} push(p); }

// ---- account on the server: the phone keeps only a secret token; progress is copied up after
// every change and comes back on any phone that has the token.
const TOKEN = 'roptr.token.v1', API = new URL('../api/', import.meta.url);
// moving the account to another phone: the secret token works as a recovery code
export function useToken(t) { try { localStorage.setItem(TOKEN, t.trim()); } catch (e) {} }
export const token = () => { try { return localStorage.getItem(TOKEN); } catch (e) { return null; } };
let pushT = 0;
function push(p) {
  if (!token()) return;
  clearTimeout(pushT);
  pushT = setTimeout(() => api('me', 'PUT', { name: p.name, profile: p }).then(r => { if (r?.profile) adopt(p, r); }).catch(() => {}), 800);
}
export async function api(path, method = 'GET', body) {
  const r = await fetch(new URL(path, API), { method, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + (token() || '') }, body: body ? JSON.stringify(body) : undefined });
  if (!r.ok) throw Object.assign(new Error('api'), { status: r.status, body: await r.json().catch(() => ({})) });
  return r.json();
}
function adopt(p, r) {
  const s = r.profile; Object.assign(p, { name: r.name, code: r.code, level: s.level, xp: s.xp, gems: s.gems, wardrobe: s.wardrobe || p.wardrobe, upgrades: s.upgrades || p.upgrades || {}, stats: s.stats || p.stats });
  if (s.outfit) p.outfit = { ...p.outfit, ...s.outfit };
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch (e) {}
}
// make sure this phone has an account, then take the server's copy. Works offline (keeps local).
export async function sync(p) {
  try {
    if (!token()) {
      const r = await api('guest', 'POST', { name: p.name, profile: p });
      localStorage.setItem(TOKEN, r.token); adopt(p, r);
    } else adopt(p, await api('me'));
  } catch (e) { if (e.status === 401) { try { localStorage.removeItem(TOKEN); } catch (er) {} } }
  return p;
}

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
