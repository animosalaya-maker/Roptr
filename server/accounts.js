// Player accounts (guest for now: the phone keeps a secret token, the server keeps the progress)
// and friends. Uses PostgreSQL when DATABASE_URL is set (on the server), memory otherwise (local tests).
import crypto from 'node:crypto';
import { SUITS, HELMETS, GUNS, PASS_TIERS, PASS_POINTS, PASS_STEP, season, AVATARS } from '../core/catalog.js';
import { UPG_COST } from '../games/war/weapons.js';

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
    create table if not exists reports (id serial primary key, by_acct int, target_acct int, target_name text, room text, at timestamptz default now());
    create table if not exists feedback (id serial primary key, info jsonb not null, at timestamptz default now());
    create table if not exists admin_pass (acct int primary key, hash text not null, at timestamptz default now());
    alter table accounts add column if not exists banned_until timestamptz;
    alter table accounts add column if not exists ban_note text;
    create table if not exists news (id serial primary key, title text not null, body text not null, at timestamptz default now(), active bool not null default true);
    create table if not exists inbox (id serial primary key, acct int not null, title text not null, body text not null, at timestamptz default now(), seen bool not null default false);
    create table if not exists purchases (id serial primary key, acct int not null, sku text not null, src text not null, ref text unique not null, usd numeric, at timestamptz default now(), refunded bool not null default false);`);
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
  if (db) { const r = await db.query('update accounts set seen = now() where token_hash = $1 returning id, code, name, profile, banned_until', [hash(token)]); return r.rows[0] || null; }
  for (const a of mem.accounts.values()) if (a.th === hash(token)) return a;
  return null;
}
export async function byCode(code) {
  if (db) { const r = await db.query('select id, code, name from accounts where code = $1', [code]); return r.rows[0] || null; }
  for (const a of mem.accounts.values()) if (a.code === code) return a;
  return null;
}
// 'owns' (things bought with money or won in the pass) is only ever changed by addOwn, never by a save
export async function saveProfile(id, name, profile) {
  if (db) return db.query(`update accounts set name = $2, profile = $3::jsonb || jsonb_build_object('owns', coalesce(profile->'owns', '[]'::jsonb)) where id = $1`, [id, name, profile]);
  const a = mem.accounts.get(id); if (a) { a.name = name; a.profile = { ...profile, owns: a.profile.owns || [] }; }
}
export async function byId(id) {
  if (db) { const r = await db.query('select id, code, name, profile from accounts where id = $1', [id]); return r.rows[0] || null; }
  return mem.accounts.get(id) || null;
}
async function addOwn(id, items) {
  if (db) return db.query(`update accounts set profile = jsonb_set(profile, '{owns}', (select coalesce(jsonb_agg(distinct v), '[]'::jsonb) from jsonb_array_elements_text(coalesce(profile->'owns', '[]'::jsonb) || $2::jsonb) v)) where id = $1`, [id, JSON.stringify(items)]);
  const a = mem.accounts.get(id); if (a) a.profile.owns = [...new Set([...(a.profile.owns || []), ...items])];
}
// a payment that went through (Stripe or Google Play): recorded once per payment reference, then the item is given
const memBuys = new Map();
export async function grant(id, sku, src, ref, usd) {
  if (db) { const r = await db.query('insert into purchases (acct, sku, src, ref, usd) values ($1,$2,$3,$4,$5) on conflict (ref) do nothing returning id', [id, sku, src, ref, usd]); if (!r.rowCount) return false; }
  else { if (memBuys.has(ref)) return false; memBuys.set(ref, { id, sku, src }); }
  await addOwn(id, [sku]); console.log('purchase', src, sku, 'acct', id); return true;
}
export async function purchaseCount() {
  if (db) { const r = await db.query(`select count(*)::int n, coalesce(sum(usd), 0)::float usd from purchases where not refunded and at > now() - interval '30 days'`); return r.rows[0]; }
  return { n: memBuys.size, usd: 0 };
}
// changing the name: the first time is free, then once every 30 days, or sooner with a name card
export const NAME_DAYS = 30;
export async function rename(id, name, card) {
  const a = await byId(id); if (!a) return { error: 'login' };
  const p = a.profile, last = +p.nameT || 0, wait = last + NAME_DAYS * 864e5 - Date.now(), cards = p.nameCards || 0;
  if (name === a.name) return { name };
  if (last && wait > 0) { if (!card || cards < 1) return { error: 'wait', next: last + NAME_DAYS * 864e5, cards }; p.nameCards = cards - 1; }
  p.nameT = Date.now(); await saveProfile(id, name, p);
  return { name, next: p.nameT + NAME_DAYS * 864e5, cards: p.nameCards || 0 };
}
// «باس روبتر»: the season's points and which gifts were taken. Taking a gift: the step must be reached,
// the premium track must be bought (pass_sN in owns), and each gift is taken once.
export function passState(p) {
  const s = season(), ps = p.pass && p.pass.s === s.n ? p.pass : { s: s.n, pts: 0, f: [], p: [] };
  return { season: s.n, end: s.end, pts: ps.pts, step: Math.min(30, Math.floor(ps.pts / PASS_STEP)), f: ps.f, p: ps.p, premium: (p.owns || []).includes(s.sku), sku: s.sku };
}
export async function claimPass(id, t, track) {
  const a = await byId(id); if (!a) return { error: 'login' };
  const p = a.profile, st = passState(p), tier = PASS_TIERS[t - 1], gift = tier && (track === 'p' ? tier.prem : tier.free);
  if (!gift) return { error: 'none' };
  if (st.step < t) return { error: 'step' };
  if (track === 'p' && !st.premium) return { error: 'premium' };
  if (st[track].includes(t)) return { error: 'taken' };
  p.pass = { s: st.season, pts: st.pts, f: [...st.f], p: [...st.p] }; p.pass[track].push(t);
  const own = [gift.gun && 'gun_' + gift.gun, gift.suit && 'suit_' + gift.suit, gift.helmet && 'helmet_' + gift.helmet, gift.avatar && 'avatar_' + gift.avatar].filter(Boolean);
  if (gift.card) p.nameCards = (p.nameCards || 0) + gift.card;
  if (gift.gems) { p.gems = (p.gems || 0) + gift.gems; p.gifts = (p.gifts || 0) + gift.gems; }
  await saveProfile(id, a.name, p); if (own.length) await addOwn(id, own);
  return { gift, pass: passState({ ...p, owns: [...(p.owns || []), ...own] }) };
}
// someone reported a player in a room (kept so repeat offenders can be looked at later)
export async function addReport(by, target, name, room) {
  if (db) return db.query('insert into reports (by_acct, target_acct, target_name, room) values ($1,$2,$3,$4)', [by, target, name, room]);
  console.log('report', { by, target, name, room });
}
export const pool = () => db;
// gems the server gives (a builder's world was played, a contest prize): added to the gems and to 'gifts',
// a total only the server raises, so a phone that had not heard of them yet does not wipe them on its next save
export async function giveGems(id, n) {
  if (db) return db.query(`update accounts set profile = jsonb_set(jsonb_set(profile, '{gems}', to_jsonb(coalesce((profile->>'gems')::int, 0) + $2)), '{gifts}', to_jsonb(coalesce((profile->>'gifts')::int, 0) + $2)) where id = $1`, [id, n]);
  const a = mem.accounts.get(id); if (a) { a.profile.gems = (a.profile.gems || 0) + n; a.profile.gifts = (a.profile.gifts || 0) + n; }
}
// problem reports from testers (kind of problem and device facts only)
export async function addFeedback(info) {
  if (db) return db.query('insert into feedback (info) values ($1)', [info]);
}
// messages from the team to one player (answers to reports, a closed world); shown once on the home page
export async function sendInbox(acct, title, body) {
  if (db) return db.query('insert into inbox (acct, title, body) values ($1,$2,$3)', [acct, String(title).slice(0, 80), String(body).slice(0, 600)]);
  (mem.inbox ??= []).push({ id: mem.inbox.length + 1, acct, title, body, at: new Date(), seen: false });
}
export async function inbox(acct) {
  if (db) return (await db.query('select id, title, body, at from inbox where acct=$1 and not seen order by id limit 20', [acct])).rows;
  return (mem.inbox || []).filter(m => m.acct === acct && !m.seen);
}
export async function inboxSeen(acct) {
  if (db) return db.query('update inbox set seen=true where acct=$1', [acct]);
  for (const m of mem.inbox || []) if (m.acct === acct) m.seen = true;
}
// the team's password: only a salted scrypt hash is kept, never the password itself
export function hashPass(pw, salt = crypto.randomBytes(16).toString('hex')) { return salt + ':' + crypto.scryptSync(String(pw), salt, 32).toString('hex'); }
export function checkPass(pw, stored) {
  const [salt, h] = String(stored).split(':'); if (!salt || !h) return false;
  const a = Buffer.from(hashPass(pw, salt).split(':')[1], 'hex'), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
export async function adminPass(acct) {
  if (db) return (await db.query('select hash from admin_pass where acct=$1', [acct])).rows[0]?.hash || null;
  return mem.adminPass?.get(acct) || null;
}
export async function setAdminPass(acct, pw) {
  const h = hashPass(pw);
  if (db) return db.query('insert into admin_pass (acct, hash) values ($1,$2) on conflict (acct) do update set hash=$2, at=now()', [acct, h]);
  (mem.adminPass ??= new Map()).set(acct, h);
}
// numbers for the top of the team's page
export async function counts() {
  if (!db) return { players: mem.accounts.size, today: 0, week: 0, newToday: 0 };
  const r = await db.query(`select count(*)::int as players, count(*) filter (where seen > now() - interval '1 day')::int as today,
    count(*) filter (where seen > now() - interval '7 days')::int as week, count(*) filter (where created > now() - interval '1 day')::int as "newToday" from accounts`);
  return r.rows[0];
}
// the team can stop an account from playing online and publishing worlds until a date (null = allowed again)
export async function setBan(acct, until, note) {
  if (db) return db.query('update accounts set banned_until=$2, ban_note=$3 where id=$1', [acct, until, note || null]);
  const a = mem.accounts.get(acct); if (a) { a.banned_until = until; a.ban_note = note; }
}
export const isBanned = a => !!a?.banned_until && new Date(a.banned_until) > new Date();
// find players by their code or part of their name (the team's page)
export async function findPlayers(q) {
  q = String(q || '').trim().slice(0, 30); if (!q) return [];
  if (!db) return [...mem.accounts.values()].filter(a => a.code === q.toUpperCase() || a.name.includes(q)).slice(0, 30).map(a => ({ id: a.id, code: a.code, name: a.name, level: a.profile.level || 1, gems: a.profile.gems || 0 }));
  const r = await db.query(`select a.id, a.code, a.name, (a.profile->>'level')::int as level, (a.profile->>'gems')::int as gems, (a.profile->>'gifts')::int as gifts,
      coalesce((a.profile->'stats'->>'wins')::int, 0) as wins, coalesce((a.profile->'stats'->>'kills')::int, 0) as kills, a.created, a.seen, a.banned_until, a.ban_note,
      (select count(*)::int from worlds w where w.owner = a.id) as worlds, (select count(*)::int from reports r where r.target_acct = a.id) as reported,
      (select count(*)::int from friends f where f.a = a.id) as friends
    from accounts a where a.code = upper($1) or a.name ilike '%' || $1 || '%' order by (a.code = upper($1)) desc, a.seen desc limit 30`, [q]);
  return r.rows;
}
// one news message for everybody, shown once on the home page
export async function news() {
  if (!db) return mem.news || null;
  return (await db.query('select id, title, body, at from news where active order by id desc limit 1')).rows[0] || null;
}
export async function setNews(title, body) {
  if (!db) { mem.news = title ? { id: (mem.news?.id || 0) + 1, title, body, at: new Date() } : null; return; }
  await db.query('update news set active=false where active');
  if (title) await db.query('insert into news (title, body) values ($1,$2)', [String(title).slice(0, 80), String(body).slice(0, 800)]);
}
// for the team (admin page): latest problem reports and reported players
export async function adminLists() {
  if (!db) return { feedback: [], players: [] };
  const f = await db.query('select info, at from feedback order by id desc limit 60');
  const p = await db.query(`select r.target_acct as acct, coalesce(a.name, r.target_name) as name, a.code, a.banned_until, a.ban_note,
      count(*)::int as n, count(distinct coalesce(r.by_acct::text, r.id::text))::int as people, array_agg(distinct r.room) as rooms, max(r.at) as at
      from reports r left join accounts a on a.id = r.target_acct
      group by r.target_acct, coalesce(a.name, r.target_name), a.code, a.banned_until, a.ban_note order by max(r.at) desc limit 80`);
  return { feedback: f.rows, players: p.rows };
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
  if (db) { const r = await db.query(`select id, code, name, (profile->>'level')::int as level, coalesce((profile->'stats'->>'wins')::int, 0) as wins, coalesce((profile->'stats'->>'kills')::int, 0) as kills
      from accounts order by (profile->>'level')::int desc nulls last, (profile->>'xp')::int desc nulls last limit $1`, [n]); return r.rows; }
  return [...mem.accounts.values()].map(a => ({ id: a.id, code: a.code, name: a.name, level: a.profile.level || 1, wins: a.profile.stats?.wins || 0, kills: a.profile.stats?.kills || 0, xp: a.profile.xp || 0 }))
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
  if (db) { const r = await db.query('select x.id, x.code, x.name, x.profile->\'level\' as level, x.profile->\'outfit\'->>\'avatar\' as avatar from friends f join accounts x on x.id = f.b where f.a = $1 order by x.name', [id]); return r.rows; }
  const out = []; for (const k of mem.friends) { const [a, b] = k.split(':').map(Number); if (a === id) { const x = mem.accounts.get(b); out.push({ id: x.id, code: x.code, name: x.name, level: x.profile.level, avatar: x.profile.outfit?.avatar }); } }
  return out;
}

// what a phone may change in its own profile: looks, name, settings, and progress that grows
// at a believable pace (stops someone from simply typing in a million gems)
// prices come from the game's own lists, so the server always charges what the shop shows
const PRICE = new Map([...SUITS.map(x => [x.id, x.price]), ...HELMETS.map(x => ['h_' + x.id, x.price])]);
const STATS = { rounds: 5, wins: 5, kills: 300, broke: 20000, built: 8000 };              // the most one save may add
const BADGE_NEED = { rounds: [10, 50, 200], wins: [5, 25, 100], kills: [25, 250, 1000], broke: [500, 5000, 25000], built: [200, 2000, 10000] }, BADGE_GEMS = [20, 60, 150];
const up = (int, o, i, cap, step) => { const a = int(o, 0); return Math.max(a, Math.min(int(i, a), cap, a + step)); };
const GAMES = {
  obby: (o, i, int) => { const won = !!(o.won || (i.won && int(i.best, 0) >= 50)), t0 = +o.bestTime > 0 ? +o.bestTime : 0, t1 = +i.bestTime;
    return { best: up(int, o.best, i.best, 50, 50), stage: Math.min(50, int(i.stage, 0)), won, bestTime: won && t1 >= 90 && (!t0 || t1 < t0) ? Math.round(t1 * 10) / 10 : t0 }; },
  hide: (o, i, int) => ({ rounds: up(int, o.rounds, i.rounds, 1e6, 5), wins: Math.min(up(int, o.wins, i.wins, 1e6, 5), up(int, o.rounds, i.rounds, 1e6, 5)) }),
  defend: (o, i, int) => ({ best: up(int, o.best, i.best, 20, 20), wins: up(int, o.wins, i.wins, 1e6, 2) }),
  factory: (o, i, int) => ({ own: Math.min(18, int(i.own, 0)), cash: Math.min(1e9, int(i.cash, 0)), made: up(int, o.made, i.made, 1e9, 5e4), top: Math.max(int(o.top, 0), Math.min(18, int(i.own, 0))) }),
  city: (o, i, int) => ({ coins: Math.min(1e7, int(i.coins, 0)), house: Number.isInteger(+i.house) ? Math.max(-1, Math.min(15, +i.house)) : -1, paint: Number.isInteger(i.paint) ? i.paint : null, jobs: up(int, o.jobs, i.jobs, 1e6, 10) }),
};
// the leaderboard of one game: who did best (player page link, name, level and the result)
const BOARDS = {
  obby: { order: `coalesce((profile->'obby'->>'best')::int, 0) desc, nullif((profile->'obby'->>'bestTime')::float, 0) asc nulls last`, where: `(profile->'obby'->>'best')::int > 0`, val: p => ({ a: p.obby?.best || 0, b: p.obby?.bestTime || 0 }) },
  hide: { order: `coalesce((profile->'hide'->>'wins')::int, 0) desc, coalesce((profile->'hide'->>'rounds')::int, 0) asc`, where: `(profile->'hide'->>'wins')::int > 0`, val: p => ({ a: p.hide?.wins || 0, b: p.hide?.rounds || 0 }) },
  defend: { order: `coalesce((profile->'defend'->>'best')::int, 0) desc, coalesce((profile->'defend'->>'wins')::int, 0) desc`, where: `(profile->'defend'->>'best')::int > 0`, val: p => ({ a: p.defend?.best || 0, b: p.defend?.wins || 0 }) },
  factory: { order: `coalesce((profile->'factory'->>'top')::int, 0) desc, coalesce((profile->'factory'->>'made')::bigint, 0) desc`, where: `(profile->'factory'->>'top')::int > 0`, val: p => ({ a: p.factory?.top || 0, b: p.factory?.made || 0 }) },
  city: { order: `coalesce((profile->'city'->>'jobs')::int, 0) desc`, where: `(profile->'city'->>'jobs')::int > 0`, val: p => ({ a: p.city?.jobs || 0, b: (p.city?.house ?? -1) >= 0 ? 1 : 0 }) },
};
export async function board(game, n = 30) {
  const B = BOARDS[game]; if (!B) return [];
  if (db) { const r = await db.query(`select id, code, name, profile from accounts where ${B.where} and (banned_until is null or banned_until < now()) order by ${B.order} limit $1`, [n]);
    return r.rows.map(x => ({ id: x.id, code: x.code, name: x.name, level: x.profile.level || 1, ...B.val(x.profile) })); }
  return [...mem.accounts.values()].map(a => ({ id: a.id, code: a.code, name: a.name, level: a.profile.level || 1, ...B.val(a.profile) })).filter(x => x.a > 0).sort((x, y) => y.a - x.a || (game === 'obby' ? (x.b || 1e9) - (y.b || 1e9) : y.b - x.b)).slice(0, n);
}
export function mergeProfile(old, inc) {
  const n = { ...old };
  const num = (v, d) => Number.isFinite(+v) ? +v : d, int = (v, d) => Math.max(0, Math.floor(num(v, d)));
  n.settings = inc.settings && typeof inc.settings === 'object' ? inc.settings : old.settings;
  n.outfit = inc.outfit && typeof inc.outfit === 'object' ? inc.outfit : old.outfit;
  // progress can only grow at the pace of real rounds: at most two level-ups and one gem reward a minute
  const now = Date.now(), slow = t => now - num(t, 0) > 60000, lv0 = int(old.level, 1) || 1;
  n.level = Math.max(lv0, Math.min(int(inc.level, 1), lv0 + (slow(old._lvT) ? 2 : 0)));
  n._lvT = n.level > lv0 ? now : num(old._lvT, 0);
  n.xp = Math.min(int(inc.xp, 0), 400 + n.level * 100);
  // totals: whole numbers that never go down and grow by at most a few rounds' worth per save
  const s0 = old.stats && typeof old.stats === 'object' ? old.stats : {}, s1 = inc.stats && typeof inc.stats === 'object' ? inc.stats : s0;
  n.stats = {};
  for (const k in STATS) { const a = int(s0[k], 0); n.stats[k] = Math.max(a, Math.min(int(s1[k], a), a + STATS[k])); }
  // badges: only ones the totals really earned; each new one may add its gems on top of the normal limit
  const had = new Set(Array.isArray(old.badges) ? old.badges : []);
  n.badges = [...had];
  let bonus = 0;
  for (const id of Array.isArray(inc.badges) ? inc.badges : []) {
    const m = /^([a-z]+)([123])$/.exec(String(id)); if (!m || had.has(id) || !BADGE_NEED[m[1]]) continue;
    if (n.stats[m[1]] >= BADGE_NEED[m[1]][m[2] - 1]) { had.add(id); n.badges.push(id); bonus += BADGE_GEMS[m[2] - 1]; }
  }
  // what was bought in this save: new outfit items and upgrade steps, at the shop's prices
  const known = new Set(old.wardrobe || []);
  let wardrobe = Array.isArray(inc.wardrobe) ? [...new Set(inc.wardrobe.filter(x => typeof x === 'string' && PRICE.has(x)))].slice(0, 200) : [...known];
  for (const x of known) if (!wardrobe.includes(x)) wardrobe.push(x);
  const up0 = old.upgrades || {}, up1 = inc.upgrades && typeof inc.upgrades === 'object' ? inc.upgrades : up0;
  let upgrades = {};
  for (const k of ['blaster', 'hammer', 'launcher', 'charge', 'longshot']) upgrades[k] = Math.max(int(up0[k], 0), Math.min(3, int(up1[k], 0)));
  let cost = wardrobe.filter(x => !known.has(x)).reduce((a, x) => a + PRICE.get(x), 0);
  for (const k in upgrades) for (let l = int(up0[k], 0); l < upgrades[k]; l++) cost += UPG_COST[l];
  const g0 = int(old.gems, 0), earn = (slow(old._gT) ? 400 : 0) + bonus;
  let g1 = Math.min(int(inc.gems, g0), g0 + earn);
  if (cost > 0 && g1 > g0 + earn - cost) { wardrobe = [...known]; upgrades = { ...up0 }; g1 = Math.min(g1, g0 + earn); }   // not paid for: keep the old items
  // gifts the phone had not seen yet when it saved: its gem count is missing them, so they are added back
  // (never more than what arrived since the server last handed this account its gifts, so a lie gains nothing)
  n.gifts = int(old.gifts, 0); const floor = Math.min(int(old.giftFloor, 0), n.gifts), missed = n.gifts - Math.max(floor, Math.min(int(inc.gifts, 0), n.gifts));
  n.giftFloor = n.gifts;
  n.wardrobe = wardrobe; n.upgrades = upgrades; n.gems = g1 + missed;
  n._gT = g1 > g0 ? now : num(old._gT, 0);
  n.daily = inc.daily && typeof inc.daily === 'object' ? inc.daily : old.daily;
  // progress in the other games: kept so it follows the account to a new phone and feeds the rankings.
  // best results never go down (a restart of the game only resets the current run) and grow at a sane pace
  for (const k in GAMES) { const o = old[k] && typeof old[k] === 'object' ? old[k] : {}, i = inc[k] && typeof inc[k] === 'object' ? inc[k] : null; if (i || old[k]) n[k] = GAMES[k](o, i || o, int); }
  const av = n.outfit && n.outfit.avatar;
  if (av && !AVATARS.some(x => x.id === av && (!x.pass || (Array.isArray(old.owns) && old.owns.includes('avatar_' + av))))) { n.outfit = { ...n.outfit }; delete n.outfit.avatar; }
  // a tool colour is only worn if it was bought (or won in the pass)
  const owns = Array.isArray(old.owns) ? old.owns : [];
  if (n.outfit && n.outfit.gun && !owns.includes('gun_' + n.outfit.gun)) { n.outfit = { ...n.outfit }; delete n.outfit.gun; }
  // pass points: what this save added to the totals, at the pass's rates (the totals are already limited above)
  const d = (a, b) => Math.max(0, int(b, 0) - int(a, 0)), os = old.stats || {}, P = PASS_POINTS;
  const gain = d(os.rounds, n.stats.rounds) * P.rounds + d(os.wins, n.stats.wins) * P.wins + d(old.hide?.rounds, n.hide?.rounds) * P.hideRounds + d(old.hide?.wins, n.hide?.wins) * P.hideWins
    + d(old.defend?.wins, n.defend?.wins) * P.defendWins + d(old.city?.jobs, n.city?.jobs) * P.cityJobs + d(old.obby?.best, n.obby?.best) * P.obbyBest;
  const ps = passState(old);
  n.pass = { s: ps.season, pts: Math.min(ps.pts + gain, PASS_STEP * 40), f: ps.f, p: ps.p };
  return n;
}

// what anyone may see about a player on their page (no gems, no token, no reports)
export async function publicPlayer(code) {
  code = String(code || '').toUpperCase().trim(); if (!/^[A-Z0-9]{4,8}$/.test(code)) return null;
  let a;
  if (db) { const r = await db.query('select id, code, name, profile, created, seen, banned_until from accounts where code = $1', [code]); a = r.rows[0]; }
  else a = [...mem.accounts.values()].find(x => x.code === code);
  if (!a) return null;
  const p = a.profile || {}, s = p.stats || {}, o = p.outfit || {};
  return { id: a.id, code: a.code, name: a.name, level: p.level || 1, created: a.created || null, seen: a.seen || null,
    outfit: { skin: o.skin, suit: o.suit, vest: o.vest, helmet: o.helmet, light: o.light, avatar: o.avatar, gun: o.gun },
    badges: Array.isArray(p.badges) ? p.badges.slice(0, 60) : [],
    stats: { rounds: s.rounds || 0, wins: s.wins || 0, kills: s.kills || 0, broke: s.broke || 0, built: s.built || 0 },
    banned: !!(a.banned_until && new Date(a.banned_until) > new Date()) };
}
export async function isFriend(a, b) {
  if (!a || !b) return false;
  if (db) { const r = await db.query('select 1 from friends where a = $1 and b = $2', [a, b]); return r.rowCount > 0; }
  return mem.friends.has(a + ':' + b);
}
