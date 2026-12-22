// Between players: friend requests (both must agree), blocking, and the chat between friends.
// Every message goes through the same filter the phone uses; someone who keeps trying to send
// bad words is muted for a day, and any message can be reported to the team.
import { pool } from './accounts.js';
import { check } from '../core/filter.js';

const mem = { blocks: new Set(), reqs: new Map(), msgs: [], reports: [], mutes: new Map(), next: 1 };
const db = () => pool();
export async function init() {
  if (!db()) return;
  await db().query(`create table if not exists blocks (a int not null, b int not null, at timestamptz default now(), primary key (a, b));
    create table if not exists friend_reqs (a int not null, b int not null, at timestamptz default now(), primary key (a, b));
    create table if not exists messages (id serial primary key, a int not null, b int not null, text text not null, at timestamptz default now(), seen bool not null default false, hidden bool not null default false);
    create index if not exists messages_pair on messages (least(a, b), greatest(a, b), id);
    create table if not exists chat_reports (id serial primary key, by_acct int not null, msg int not null, target int not null, text text not null, at timestamptz default now(), done bool not null default false);
    alter table accounts add column if not exists chat_mute timestamptz;
    alter table accounts add column if not exists voice18 bool not null default false;`);
}

// ---------------------------------------------------------------- blocking
export async function blocked(a, b) {   // either one blocked the other
  if (db()) { const r = await db().query('select 1 from blocks where (a=$1 and b=$2) or (a=$2 and b=$1)', [a, b]); return r.rowCount > 0; }
  return mem.blocks.has(a + ':' + b) || mem.blocks.has(b + ':' + a);
}
export async function block(a, b) {
  if (a === b) return;
  if (db()) { await db().query('insert into blocks (a, b) values ($1,$2) on conflict do nothing', [a, b]); await db().query('delete from friend_reqs where (a=$1 and b=$2) or (a=$2 and b=$1)', [a, b]); return; }
  mem.blocks.add(a + ':' + b); mem.reqs.delete(a + ':' + b); mem.reqs.delete(b + ':' + a);
}
export async function unblock(a, b) {
  if (db()) return db().query('delete from blocks where a=$1 and b=$2', [a, b]);
  mem.blocks.delete(a + ':' + b);
}
export async function blockList(a) {
  if (db()) { const r = await db().query('select x.code, x.name from blocks k join accounts x on x.id = k.b where k.a = $1 order by k.at desc', [a]); return r.rows; }
  return [...mem.blocks].filter(k => +k.split(':')[0] === a).map(k => ({ id: +k.split(':')[1] }));
}

// ---------------------------------------------------------------- friend requests
// a asks b. If b had already asked a, they become friends straight away (returns 'friends')
export async function request(a, b) {
  if (db()) {
    const back = await db().query('delete from friend_reqs where a=$2 and b=$1 returning 1', [a, b]);
    if (back.rowCount) return 'friends';
    await db().query('insert into friend_reqs (a, b) values ($1,$2) on conflict do nothing', [a, b]); return 'sent';
  }
  if (mem.reqs.delete(b + ':' + a)) return 'friends';
  mem.reqs.set(a + ':' + b, Date.now()); return 'sent';
}
export async function dropRequest(a, b) {   // either side: cancel or say no
  if (db()) return db().query('delete from friend_reqs where (a=$1 and b=$2) or (a=$2 and b=$1)', [a, b]);
  mem.reqs.delete(a + ':' + b); mem.reqs.delete(b + ':' + a);
}
export async function takeRequest(from, to) {   // 'to' accepts: true if there was such a request
  if (db()) { const r = await db().query('delete from friend_reqs where a=$1 and b=$2 returning 1', [from, to]); return r.rowCount > 0; }
  return mem.reqs.delete(from + ':' + to);
}
export async function requests(id) {   // asked me, and I asked
  if (db()) {
    const r = await db().query(`select x.code, x.name, x.profile->'level' as level, x.profile->'outfit'->'avatar' as avatar, (q.b = $1) as incoming from friend_reqs q join accounts x on x.id = (case when q.a = $1 then q.b else q.a end) where q.a = $1 or q.b = $1 order by q.at desc limit 60`, [id]);
    return r.rows;
  }
  return [];
}

// ---------------------------------------------------------------- chat
export async function muted(id) {
  if (db()) { const r = await db().query('select chat_mute from accounts where id = $1', [id]); const t = r.rows[0]?.chat_mute; return t && new Date(t) > new Date() ? new Date(t) : null; }
  const t = mem.mutes.get(id); return t && t > Date.now() ? new Date(t) : null;
}
const strikes = new Map();   // id -> times a bad message was stopped (last 24 h)
const rate = new Map();      // id -> recent send times
// returns { msg } or { error, until? }
export async function send(a, b, text) {
  text = String(text || '').replace(/\s+/g, ' ').trim();
  const m = await muted(a); if (m) return { error: 'muted', until: m };
  const t = rate.get(a) || []; const now = Date.now(), recent = t.filter(x => now - x < 60000);
  if (recent.length >= 20 || (recent.length && now - recent[recent.length - 1] < 800)) return { error: 'slow' };
  const why = check(text);
  if (why !== 'ok') {
    if (why === 'bad' || why === 'info') {
      const s = (strikes.get(a) || []).filter(x => now - x < 864e5); s.push(now); strikes.set(a, s);
      if (s.length >= 3) { await mute(a, 24); strikes.delete(a); return { error: why, muted: true }; }
    }
    return { error: why };
  }
  recent.push(now); rate.set(a, recent);
  if (db()) {
    const r = await db().query('insert into messages (a, b, text) values ($1,$2,$3) returning id, a, b, text, at', [a, b, text]);
    if (Math.random() < 0.01) db().query(`delete from messages where at < now() - interval '60 days'`).catch(() => {});
    return { msg: r.rows[0] };
  }
  const msg = { id: mem.next++, a, b, text, at: new Date(), seen: false }; mem.msgs.push(msg); return { msg };
}
export async function mute(id, hours) {
  if (db()) return db().query(`update accounts set chat_mute = now() + ($2 || ' hours')::interval where id = $1`, [id, String(hours)]);
  mem.mutes.set(id, Date.now() + hours * 3600e3);
}
// the conversation between a and b (newest 60, after an id for polling); marks b's messages to a as seen
export async function history(a, b, after = 0) {
  if (db()) {
    const r = await db().query(`select id, a, text, at from messages where ((a=$1 and b=$2) or (a=$2 and b=$1)) and not hidden and id > $3 order by id desc limit 60`, [a, b, after]);
    await db().query('update messages set seen = true where a = $2 and b = $1 and not seen', [a, b]);
    return r.rows.reverse().map(x => ({ id: x.id, me: x.a === a, text: x.text, at: x.at }));
  }
  const list = mem.msgs.filter(x => ((x.a === a && x.b === b) || (x.a === b && x.b === a)) && x.id > after && !x.hidden).slice(-60);
  for (const x of mem.msgs) if (x.a === b && x.b === a) x.seen = true;
  return list.map(x => ({ id: x.id, me: x.a === a, text: x.text, at: x.at }));
}
export async function unread(a) {   // per friend: how many messages a has not seen
  if (db()) { const r = await db().query('select a, count(*)::int n from messages where b = $1 and not seen and not hidden group by a', [a]); return new Map(r.rows.map(x => [x.a, x.n])); }
  const m = new Map(); for (const x of mem.msgs) if (x.b === a && !x.seen) m.set(x.a, (m.get(x.a) || 0) + 1); return m;
}
// reporting a message: it is hidden from both and kept for the team to look at
export async function report(by, id) {
  if (db()) {
    const r = await db().query('update messages set hidden = true where id = $1 and b = $2 returning a, text', [id, by]); if (!r.rowCount) return false;
    await db().query('insert into chat_reports (by_acct, msg, target, text) values ($1,$2,$3,$4)', [by, id, r.rows[0].a, r.rows[0].text]); return true;
  }
  const x = mem.msgs.find(m => m.id === id && m.b === by); if (!x) return false; x.hidden = true; mem.reports.push({ by, msg: id, target: x.a, text: x.text }); return true;
}
export async function reports() {   // for the team's page
  if (db()) { const r = await db().query(`select r.id, r.text, r.at, t.code tcode, t.name tname, t.banned_until, b.code bcode, b.name bname from chat_reports r join accounts t on t.id = r.target join accounts b on b.id = r.by_acct where not r.done order by r.at desc limit 100`); return r.rows; }
  return mem.reports;
}
export async function reportDone(id) { if (db()) return db().query('update chat_reports set done = true where id = $1', [id]); }
export async function openReports() { if (db()) { const r = await db().query('select count(*)::int n from chat_reports where not done'); return r.rows[0].n; } return mem.reports.length; }

// ---------------------------------------------------------------- voice chat (18+ only)
// The player says they are 18 or older and turns voice on. Someone muted from chat can't talk either.
const voiceMem = new Set();
export async function setVoice(id, on) {
  if (db()) return db().query('update accounts set voice18 = $2 where id = $1', [id, !!on]);
  on ? voiceMem.add(id) : voiceMem.delete(id);
}
export async function voiceOn(id) {
  if (!id) return false;
  if (db()) { const r = await db().query('select voice18 from accounts where id = $1', [id]); if (!r.rows[0]?.voice18) return false; }
  else if (!voiceMem.has(id)) return false;
  return !(await muted(id));
}
