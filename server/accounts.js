// Player accounts (guest for now: the phone keeps a secret token, the server keeps the progress)
// and friends. Uses PostgreSQL when DATABASE_URL is set (on the server), memory otherwise (local tests).
import crypto from 'node:crypto';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => Array.from(crypto.randomBytes(6), b => CODE_CHARS[b % CODE_CHARS.length]).join('');
const newToken = () => crypto.randomBytes(24).toString('base64url');
const hash = t => crypto.createHash('sha256').update(t).digest('hex');   // tokens are stored hashed

let db = null;
const mem = { accounts: new Map(), friends: new Set(), nextId: 1 };

export async function init() {
  if (!process.env.DATABASE_URL) { console.log('accounts: memory store'); return; }
  const pg = (await import('pg')).default;
  db = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 5 });
  await db.query(`create table if not exists accounts (
      id serial primary key, token_hash text unique not null, code text unique not null,
      name text not null, profile jsonb not null default '{}', created timestamptz default now(), seen timestamptz default now());
    create table if not exists friends (a int not null, b int not null, primary key (a, b));
    create table if not exists reports (id serial primary key, by_acct int, target_acct int, target_name text, room text, at timestamptz default now());`);
  console.log('accounts: postgres');
}

export async function createGuest(name, profile) {
  const token = newToken(), code = newCode();
  if (db) {
    const r = await db.query('insert into accounts (token_hash, code, name, profile) values ($1,$2,$3,$4) returning id', [hash(token), code, name, profile]);
    return { id: r.rows[0].id, token, code, name, profile };
  }
  const a = { id: mem.nextId++, th: hash(token), code, name, profile };
  mem.accounts.set(a.id, a); return { ...a, token };
}
export async function byToken(token) {
  if (!token) return null;
  if (db) { const r = await db.query('update accounts set seen = now() where token_hash = $1 returning id, code, name, profile', [hash(token)]); return r.rows[0] || null; }
  for (const a of mem.accounts.values()) if (a.th === hash(token)) return a;
  return null;
}
export async function byCode(code) {
  if (db) { const r = await db.query('select id, code, name from accounts where code = $1', [code]); return r.rows[0] || null; }
  for (const a of mem.accounts.values()) if (a.code === code) return a;
  return null;
}
export async function saveProfile(id, name, profile) {
  if (db) return db.query('update accounts set name = $2, profile = $3 where id = $1', [id, name, profile]);
  const a = mem.accounts.get(id); if (a) { a.name = name; a.profile = profile; }
}
// someone reported a player in a room (kept so repeat offenders can be looked at later)
export async function addReport(by, target, name, room) {
  if (db) return db.query('insert into reports (by_acct, target_acct, target_name, room) values ($1,$2,$3,$4)', [by, target, name, room]);
  console.log('report', { by, target, name, room });
}
// erase an account: progress, name, friends. Reports keep no name link to it afterwards.
export async function deleteAccount(id) {
  if (db) {
    await db.query('delete from friends where a = $1 or b = $1', [id]);
    await db.query('update reports set by_acct = null where by_acct = $1', [id]);
    return db.query('delete from accounts where id = $1', [id]);
  }
  mem.accounts.delete(id); for (const k of [...mem.friends]) if (k.split(':').map(Number).includes(id)) mem.friends.delete(k);
}
// the strongest players (by level, then XP); names and levels only
export async function top(n = 30) {
  if (db) { const r = await db.query(`select id, name, (profile->>'level')::int as level, coalesce((profile->'stats'->>'wins')::int, 0) as wins, coalesce((profile->'stats'->>'kills')::int, 0) as kills
      from accounts order by (profile->>'level')::int desc nulls last, (profile->>'xp')::int desc nulls last limit $1`, [n]); return r.rows; }
  return [...mem.accounts.values()].map(a => ({ id: a.id, name: a.name, level: a.profile.level || 1, wins: a.profile.stats?.wins || 0, kills: a.profile.stats?.kills || 0, xp: a.profile.xp || 0 }))
    .sort((a, b) => b.level - a.level || b.xp - a.xp).slice(0, n);
}
export async function addFriend(a, b) {
  if (a === b) return;
  if (db) return db.query('insert into friends values ($1,$2),($2,$1) on conflict do nothing', [a, b]);
  mem.friends.add(a + ':' + b); mem.friends.add(b + ':' + a);
}
export async function removeFriend(a, b) {
  if (db) return db.query('delete from friends where (a=$1 and b=$2) or (a=$2 and b=$1)', [a, b]);
  mem.friends.delete(a + ':' + b); mem.friends.delete(b + ':' + a);
}
export async function friendsOf(id) {
  if (db) { const r = await db.query('select x.id, x.code, x.name, x.profile->\'level\' as level from friends f join accounts x on x.id = f.b where f.a = $1 order by x.name', [id]); return r.rows; }
  const out = []; for (const k of mem.friends) { const [a, b] = k.split(':').map(Number); if (a === id) { const x = mem.accounts.get(b); out.push({ id: x.id, code: x.code, name: x.name, level: x.profile.level }); } }
  return out;
}

// what a phone may change in its own profile: looks, name, settings, and progress that grows
// at a believable pace (stops someone from simply typing in a million gems)
export function mergeProfile(old, inc) {
  const n = { ...old };
  const num = (v, d) => Number.isFinite(+v) ? +v : d;
  n.settings = typeof inc.settings === 'object' ? inc.settings : old.settings;
  n.outfit = typeof inc.outfit === 'object' ? inc.outfit : old.outfit;
  // progress can only grow at the pace of real rounds: at most one level-up and one gem reward a minute
  const now = Date.now(), slow = t => now - num(t, 0) > 60000;
  n.level = Math.max(num(old.level, 1), Math.min(num(inc.level, 1), num(old.level, 1) + (slow(old._lvT) ? 2 : 0)));
  n._lvT = n.level > num(old.level, 1) ? now : num(old._lvT, 0);
  n.xp = Math.max(0, num(inc.xp, 0));
  const g0 = num(old.gems, 0), g1 = num(inc.gems, g0);
  n.gems = Math.max(0, Math.min(g1, g0 + (slow(old._gT) ? 400 : 0)));   // can spend any amount, earn at most 400 a minute
  n._gT = n.gems > g0 ? now : num(old._gT, 0);
  const known = new Set(old.wardrobe || []);
  n.wardrobe = Array.isArray(inc.wardrobe) ? inc.wardrobe.filter(x => typeof x === 'string').slice(0, 200) : [...known];
  if (n.wardrobe.length > known.size && g1 >= g0) n.wardrobe = [...known];   // new items must be paid for
  // weapon upgrades: 0..3 each, and going up costs gems (so the gem count must drop with it)
  const up0 = old.upgrades || {}, up1 = inc.upgrades && typeof inc.upgrades === 'object' ? inc.upgrades : up0;
  n.upgrades = {};
  for (const k of ['blaster', 'hammer', 'launcher', 'charge', 'longshot']) n.upgrades[k] = Math.max(num(up0[k], 0), Math.min(3, Math.max(0, num(up1[k], 0) | 0)));
  if (Object.keys(n.upgrades).some(k => n.upgrades[k] > num(up0[k], 0)) && g1 >= g0) n.upgrades = { ...up0 };
  n.stats = typeof inc.stats === 'object' ? inc.stats : old.stats;
  n.daily = typeof inc.daily === 'object' ? inc.daily : old.daily;
  n.badges = Array.isArray(inc.badges) ? inc.badges.filter(x => typeof x === 'string' && x.length < 20).slice(0, 40) : old.badges;
  return n;
}
