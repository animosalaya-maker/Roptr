// Worlds built by players: stored on our own database, played by others, and the builder earns gems
// for every different player who plays their world (once a day each), plus a weekly contest.
import zlib from 'node:zlib';
import { COLOR } from '../games/war/voxel.js';
import { WSX, WSY, WSZ, WG, decode, encode, tidy, THEMES } from '../core/worldcode.js';

export const REASONS = ['rude', 'shape', 'broken', 'other'];   // why a world was reported
const PER_PLAY = 3, DAY_CAP = 300, MAX_OWN = 6, HIDE_AT = 5;          // gems per new player, most a builder can earn a day, worlds per player, reports that hide a world
export const PRIZES = [500, 300, 150];                                 // weekly contest: the three most played worlds of the week
let db = null; const mem = { saves: new Set(), worlds: new Map(), plays: new Set(), nextId: 1, paid: new Set(), earned: new Map() };

export async function init(pool) {
  db = pool; if (!db) return;
  await db.query(`create table if not exists worlds (
      id serial primary key, owner int not null, name text not null, theme text not null, data text not null, thumb bytea,
      plays int not null default 0, likes int not null default 0, reports int not null default 0, hidden bool not null default false,
      created timestamptz default now(), updated timestamptz default now());
    create table if not exists world_plays (world int not null, acct int not null, day date not null default current_date, primary key (world, acct, day));
    create table if not exists world_likes (world int not null, acct int not null, primary key (world, acct));
    create table if not exists world_reports (world int not null, acct int not null, primary key (world, acct));
    create table if not exists contest_paid (week text primary key);
    create table if not exists world_saves (world int not null, acct int not null, at timestamptz default now(), primary key (world, acct));
    alter table worlds add column if not exists listed bool not null default true;
    alter table world_reports add column if not exists reason text;
    alter table world_reports add column if not exists note text;
    alter table world_reports add column if not exists at timestamptz default now();
    alter table world_reports add column if not exists reply text;
    alter table world_reports add column if not exists replied_at timestamptz;`);
}

// a small top-down picture (one pixel per column, lit a little by height), drawn here from the blocks, not sent by the player
function thumb(d) {
  const W = WSX, H = WSZ, raw = Buffer.alloc((W * 3 + 1) * H);
  for (let z = 0; z < H; z++) {
    raw[z * (W * 3 + 1)] = 0;
    for (let x = 0; x < W; x++) {
      let y = WSY - 1; while (y > 0 && !d[x + WSX * (z + WSZ * y)]) y--;
      const c = COLOR[d[x + WSX * (z + WSZ * y)]] || '#000000', k = 0.92 + Math.min(1, (y - 3) / 12) * 0.35;
      const o = z * (W * 3 + 1) + 1 + x * 3;
      for (let i = 0; i < 3; i++) raw[o + i] = Math.min(255, Math.round(parseInt(c.slice(1 + i * 2, 3 + i * 2), 16) * k));
    }
  }
  const chunk = (t, b) => { const l = Buffer.alloc(4); l.writeUInt32BE(b.length); const tb = Buffer.concat([Buffer.from(t), b]); const c = Buffer.alloc(4); c.writeUInt32BE(zlib.crc32(tb)); return Buffer.concat([l, tb, c]); };
  const ih = Buffer.alloc(13); ih.writeUInt32BE(W, 0); ih.writeUInt32BE(H, 4); ih[8] = 8; ih[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ih), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
// checks a world sent by a builder; returns the cleaned text and picture, or null
export function clean(text, theme) {
  if (typeof text !== 'string' || text.length > 700000 || !THEMES[theme]) return null;
  let d; try { d = decode(text); } catch (e) { return null; }
  if (!d) return null;
  tidy(d, theme);
  let built = 0; for (let i = WSX * WSZ * WG; i < d.length; i++) if (d[i]) built++;
  if (built < 30) return null;                              // an empty world is not worth a place in the list
  return { data: encode(d), thumb: thumb(d) };
}

const row = r => ({ id: r.id, name: r.name, theme: r.theme, plays: r.plays, likes: r.likes, by: r.by, byCode: r.by_code, mine: !!r.mine, saved: !!r.saved, listed: r.listed !== false, created: r.created });
// publish = put it in the list for everyone; otherwise it is kept safe on the server, only for its builder (and anyone with the link)
export async function save(owner, id, name, theme, w, publish) {
  if (db) {
    if (id) { const r = await db.query('update worlds set name=$3, theme=$4, data=$5, thumb=$6, listed = listed or $7, updated=now() where id=$1 and owner=$2 returning id', [id, owner, name, theme, w.data, w.thumb, !!publish]); return r.rows[0]?.id || null; }
    const n = await db.query('select count(*)::int as n from worlds where owner=$1', [owner]); if (n.rows[0].n >= MAX_OWN) return -1;
    const r = await db.query('insert into worlds (owner, name, theme, data, thumb, listed) values ($1,$2,$3,$4,$5,$6) returning id', [owner, name, theme, w.data, w.thumb, !!publish]); return r.rows[0].id;
  }
  if (id) { const x = mem.worlds.get(id); if (!x || x.owner !== owner) return null; Object.assign(x, { name, theme, data: w.data, thumb: w.thumb, listed: x.listed || !!publish }); return id; }
  if ([...mem.worlds.values()].filter(x => x.owner === owner).length >= MAX_OWN) return -1;
  const x = { id: mem.nextId++, owner, name, theme, data: w.data, thumb: w.thumb, listed: !!publish, plays: 0, likes: 0, reports: 0, hidden: false, created: new Date() };
  mem.worlds.set(x.id, x); return x.id;
}
export async function remove(owner, id) {
  if (db) return db.query('delete from worlds where id=$1 and owner=$2', [id, owner]);
  const x = mem.worlds.get(id); if (x && x.owner === owner) mem.worlds.delete(id);
}
export async function list(sort, me, q = '') {
  q = String(q || '').trim().slice(0, 30);
  if (db) {
    const order = sort === 'new' ? 'w.created desc' : sort === 'mine' ? 'w.updated desc' : sort === 'saved' ? 's.at desc' : 'w.plays desc, w.likes desc';
    const where = sort === 'mine' ? 'w.owner = $1' : sort === 'saved' ? 's.acct is not null and not w.hidden' : 'not w.hidden and w.listed';
    const r = await db.query(`select w.id, w.name, w.theme, w.plays, w.likes, w.created, w.listed, a.name as by, a.code as by_code, (w.owner = $1) as mine, (s.acct is not null) as saved
      from worlds w join accounts a on a.id = w.owner left join world_saves s on s.world = w.id and s.acct = $1
      where ${where} and ($2 = '' or translate(w.name, 'أإآةى', 'اااهي') ilike '%' || translate($2, 'أإآةى', 'اااهي') || '%' or translate(a.name, 'أإآةى', 'اااهي') ilike '%' || translate($2, 'أإآةى', 'اااهي') || '%' or w.id::text = ltrim(lower($2), 'u'))
      order by ${order} limit 60`, [me || 0, q]);
    return r.rows.map(row);
  }
  let l = [...mem.worlds.values()].map(x => ({ ...x, by: 'لاعب', mine: x.owner === me, saved: mem.saves.has(x.id + ':' + me) }));
  if (q) l = l.filter(x => x.name.includes(q));
  l = l.filter(sort === 'mine' ? x => x.mine : sort === 'saved' ? x => x.saved && !x.hidden : x => !x.hidden && x.listed);
  l.sort(sort === 'new' ? (a, b) => b.id - a.id : (a, b) => b.plays - a.plays || b.likes - a.likes);
  return l.slice(0, 60).map(row);
}
export async function isSaved(id, acct) {
  if (db) return (await db.query('select 1 from world_saves where world=$1 and acct=$2', [id, acct])).rowCount > 0;
  return mem.saves.has(id + ':' + acct);
}
// keep a world in "saved" so it is easy to find again (tap again to take it out)
export async function toggleSave(id, acct) {
  if (db) {
    const d = await db.query('delete from world_saves where world=$1 and acct=$2', [id, acct]); if (d.rowCount) return false;
    await db.query('insert into world_saves (world, acct) values ($1,$2) on conflict do nothing', [id, acct]); return true;
  }
  const k = id + ':' + acct; if (mem.saves.has(k)) { mem.saves.delete(k); return false; } mem.saves.add(k); return true;
}
export async function get(id) {
  if (db) { const r = await db.query('select id, owner, name, theme, data, hidden from worlds where id=$1', [id]); return r.rows[0] || null; }
  return mem.worlds.get(id) || null;
}
export async function picture(id) {
  if (db) { const r = await db.query('select thumb from worlds where id=$1', [id]); return r.rows[0]?.thumb || null; }
  return mem.worlds.get(id)?.thumb || null;
}
// someone played a world: first time today for this player counts, and the builder earns gems (not for their own world)
export async function played(id, acct, giveGems) {
  const w = await get(id); if (!w || w.owner === acct) return false;
  if (db) {
    const r = await db.query('insert into world_plays (world, acct) values ($1,$2) on conflict do nothing', [id, acct]); if (!r.rowCount) return false;
    await db.query('update worlds set plays = plays + 1 where id=$1', [id]);
    const today = await db.query('select count(*)::int as n from world_plays p join worlds w on w.id = p.world where w.owner=$1 and p.day = current_date', [w.owner]);
    if (today.rows[0].n * PER_PLAY <= DAY_CAP) await giveGems(w.owner, PER_PLAY);
    return true;
  }
  const k = id + ':' + acct + ':' + new Date().toDateString(); if (mem.plays.has(k)) return false;
  mem.plays.add(k); w.plays++; await giveGems(w.owner, PER_PLAY); return true;
}
export async function like(id, acct) {
  if (db) { const r = await db.query('insert into world_likes values ($1,$2) on conflict do nothing', [id, acct]); if (r.rowCount) await db.query('update worlds set likes = likes + 1 where id=$1', [id]); return; }
  const w = mem.worlds.get(id); if (w) w.likes++;
}
// enough different players reported it: hidden from the list until someone looks at it
// note: what the player wrote, only read by us (never shown to other players)
export async function report(id, acct, reason, note) {
  reason = REASONS.includes(reason) ? reason : 'other'; note = String(note || '').replace(/[\u0000-\u001f<>]/g, ' ').trim().slice(0, 300) || null;
  if (db) { const r = await db.query('insert into world_reports (world, acct, reason, note) values ($1,$2,$3,$4) on conflict do nothing', [id, acct, reason, note]); if (r.rowCount) await db.query('update worlds set reports = reports + 1, hidden = (reports + 1 >= $2) where id=$1', [id, HIDE_AT]); return; }
  const w = mem.worlds.get(id); if (w && ++w.reports >= HIDE_AT) w.hidden = true;
}
// the week starts on Monday (UTC); its name is the date of that Monday
export function weekOf(t = new Date()) { const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), t.getUTCDate())); d.setUTCDate(d.getUTCDate() - (d.getUTCDay() + 6) % 7); return d; }
export async function contest(weekStart) {
  const from = weekStart, to = new Date(+weekStart + 7 * 864e5);
  if (db) {
    const r = await db.query(`select w.id, w.name, w.owner, a.name as by, count(*)::int as n from world_plays p join worlds w on w.id = p.world join accounts a on a.id = w.owner
      where p.day >= $1 and p.day < $2 and not w.hidden group by w.id, a.name order by n desc, w.id limit 10`, [from.toISOString().slice(0, 10), to.toISOString().slice(0, 10)]);
    return r.rows;
  }
  return [...mem.worlds.values()].filter(w => !w.hidden).sort((a, b) => b.plays - a.plays).slice(0, 10).map(w => ({ id: w.id, name: w.name, owner: w.owner, by: 'لاعب', n: w.plays }));
}
// pay last week's winners once (called now and then by the server)
export async function payContest(giveGems) {
  const last = new Date(+weekOf() - 7 * 864e5), key = last.toISOString().slice(0, 10);
  if (db) { const r = await db.query('insert into contest_paid values ($1) on conflict do nothing', [key]); if (!r.rowCount) return; }
  else { if (mem.paid.has(key)) return; mem.paid.add(key); }
  const top = (await contest(last)).slice(0, 3);
  for (const [i, w] of top.entries()) await giveGems(w.owner, PRIZES[i]);
  if (top.length) console.log('contest paid', key, top.map(w => w.id));
}

// ---- for the team (admin page): reported worlds with what people said, and hiding or bringing one back
export async function reported() {
  if (db) {
    const r = await db.query(`select w.id, w.owner, w.name, w.hidden, w.reports, w.plays, w.likes, w.created, w.updated, a.name as by, a.code as by_code, a.banned_until as by_banned,
        coalesce(json_agg(json_build_object('acct', r.acct, 'who', ra.name, 'code', ra.code, 'reason', r.reason, 'note', r.note, 'at', r.at, 'reply', r.reply, 'replied', r.replied_at) order by r.at desc) filter (where r.world is not null), '[]') as list
      from worlds w join accounts a on a.id = w.owner left join world_reports r on r.world = w.id left join accounts ra on ra.id = r.acct
      group by w.id, a.name, a.code, a.banned_until having count(r.world) > 0 or w.hidden
      order by w.hidden desc, bool_or(r.reply is null and r.world is not null) desc, max(r.at) desc nulls last limit 100`);
    return r.rows;
  }
  return [...mem.worlds.values()].filter(w => w.reports || w.hidden).map(w => ({ id: w.id, name: w.name, hidden: w.hidden, reports: w.reports, plays: w.plays, likes: w.likes, by: 'لاعب', list: [] }));
}
// the team answers one report: saved with it, and the answer goes to the player's messages
export async function counts() {
  if (!db) return { worlds: mem.worlds.size, closed: [...mem.worlds.values()].filter(w => w.hidden).length, openReports: 0 };
  const r = await db.query(`select (select count(*)::int from worlds) as worlds, (select count(*)::int from worlds where hidden) as closed,
    (select count(*)::int from world_reports where reply is null) as "openReports"`);
  return r.rows[0];
}
export async function replyReport(world, acct, text) {
  if (db) await db.query('update world_reports set reply=$3, replied_at=now() where world=$1 and acct=$2', [world, acct, text]);
}
export async function ownerOf(id) { const w = await get(id); return w ? w.owner : null; }
export async function setHidden(id, hidden) {
  // opening again starts the count of new reports from zero (the old reports stay listed for the team)
  if (db) return db.query('update worlds set hidden=$2, reports = case when $2 then reports else 0 end where id=$1', [id, !!hidden]);
  const w = mem.worlds.get(id); if (w) { w.hidden = !!hidden; if (!hidden) w.reports = 0; }
}
export async function adminRemove(id) {
  if (db) { for (const t of ['world_plays', 'world_likes', 'world_reports', 'world_saves']) await db.query(`delete from ${t} where world=$1`, [id]); return db.query('delete from worlds where id=$1', [id]); }
  mem.worlds.delete(id);
}

// a player's published worlds, for their page
export async function byOwner(owner) {
  if (db) { const r = await db.query('select w.id, w.name, w.theme, w.plays, w.likes, w.created, w.listed from worlds w where w.owner = $1 and not w.hidden and w.listed order by w.plays desc, w.created desc limit 30', [owner]); return r.rows.map(row); }
  return [...mem.worlds.values()].filter(x => x.owner === owner && !x.hidden && x.listed !== false).map(row);
}
