// Blora game server. One small Node program that
//  1. serves the app files (the PWA), and
//  2. runs the online rooms over WebSocket (/ws): who is in which room, which team, and passes
//     every player's moves and actions to the others in the room.
// Rooms reset when everyone leaves. Each room has a "host" (the first player in it) whose
// device also runs the bots and the score; if the host leaves, the next player takes over.
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import * as acc from './accounts.js';
import * as worlds from './worlds.js';
import * as pay from './pay.js';
import * as social from './social.js';
import { verifyControlCenterToken } from './cc-sso.js';
import { check as textOk } from '../core/filter.js';
import { validName, THEMES } from '../core/worldcode.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 8080;
const PUBLIC = ['privacy', 'player', 'pass', 'help', 'friends', 'index.html', 'manifest.webmanifest', 'sw.js', 'core', 'engine', 'games', 'worlds', 'build', 'admin', 'locker', 'lib', 'icons', 'assets'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
// the hand-built map ids are read from the game's own map file, so a new map never gets forgotten here
const MAPS = (/export const MAPS = \{([^}]*)\}/.exec(fs.readFileSync(path.join(ROOT, 'games/war/maps.js'), 'utf8'))?.[1] || 'dock').split(',').map(x => x.trim()).filter(Boolean);
const MAX_PLAYERS = 10, MAX_EDITS = 30000;

// ---------------------------------------------------------------- rooms
const rooms = new Map();   // code -> room
const online = new Map();  // account id -> player (who is playing right now, and where)
let nextId = 1;
const code = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; return rooms.has(s) ? code() : s; };
function makeRoom(priv = false) {
  const r = { code: code(), priv, map: MAPS[Math.floor(Math.random() * MAPS.length)], players: new Map(), host: null, edits: [], made: Date.now(), banned: new Set(), mode: 'zone' };
  rooms.set(r.code, r); return r;
}
// a public room playing this player-built world, or a new one
function worldRoom(wid) {
  for (const r of rooms.values()) if (r.world === wid && !r.priv && !r.game && r.players.size < MAX_PLAYERS) return r;
  const r = makeRoom(false); r.map = wid; r.world = wid; return r;
}
// a public room on the map (and mode) the player picked from the list, or a new one
function mapRoom(id, mode) {
  for (const r of rooms.values()) if (r.map === id && r.mode === mode && !r.priv && !r.world && !r.game && r.players.size < MAX_PLAYERS) return r;
  const r = makeRoom(false); r.map = id; r.mode = mode; return r;
}
// the small games played together: everyone in the room just sees the others moving (up to 16)
const FUN = ['obby', 'city'], FUN_MAX = 16;
function funRoom(game, want) {
  if (want) { const r = rooms.get(String(want).toUpperCase()); if (r && r.game === game && r.players.size < FUN_MAX) return r; }
  let best = null;
  for (const r of rooms.values()) if (r.game === game && !r.priv && r.players.size < FUN_MAX && (!best || r.players.size > best.players.size)) best = r;
  if (best) return best;
  const r = makeRoom(false); r.game = game; r.map = game; return r;
}
function pickRoom(want, not) {
  if (want) { const r = rooms.get(String(want).toUpperCase()); if (r && !r.game && r.players.size < MAX_PLAYERS) return r; }
  let best = null;
  for (const r of rooms.values()) if (r !== not && !r.priv && !r.world && !r.game && r.players.size < MAX_PLAYERS && (!best || r.players.size > best.players.size)) best = r;
  return best || makeRoom(false);
}
// a client that stops reading (bad network) gets dropped instead of filling the server's memory
const send = (ws, m) => { if (ws.readyState !== 1) return; if (ws.bufferedAmount > 2e6) return ws.terminate(); ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const toRoom = (r, m, except) => { const s = JSON.stringify(m); for (const p of r.players.values()) if (p.ws !== except) send(p.ws, s); };
function teamFor(r) { let a = 0, b = 0; for (const p of r.players.values()) p.team === 'A' ? a++ : b++; return a <= b ? 'A' : 'B'; }
const clean = (s, n) => String(s || '').replace(/[^\p{L}\p{N}_ ]/gu, '').trim().slice(0, n) || 'لاعب';
const color = c => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#555555';
// messages a player may pass to the room (anything else is dropped)
const RELAY = new Set(['st', 'veh', 'fx', 'blk', 'exp', 'put', 'proj', 'hit', 'kill', 'chat', 'bots', 'score', 'end', 'map', 'vote', 'spawn']);
const HOST_ONLY = new Set(['bots', 'score', 'end', 'map']);
const LOGGED = new Set(['blk', 'exp', 'put']);
const CHAT_OK = ['يلا عالنقطة!', 'غطّوني', 'في واحد فوق', 'ابنوا حيط هون', 'انتبهوا ورا', 'تمام', 'شكراً', 'لعبة حلوة'];

// a player reports another one in the same room. Each report is stored; when enough different
// people in the room report the same player, the server removes them and keeps them out of that room.
function report(p, id) {
  const r = p.room, q = r && r.players.get(String(id));
  if (!q || q === p || (p.reports = (p.reports || 0) + 1) > 10) return;
  acc.addReport(p.acct || null, q.acct || null, q.name, r.code).catch(() => {});
  (q.reportedBy ||= new Set()).add(p.ip);   // one vote per address, so one person with many tabs can't remove anyone
  const need = Math.max(2, Math.ceil((r.players.size - 1) / 2));
  if (q.reportedBy.size >= need) { r.banned.add(q.ip); send(q.ws, { t: 'kicked' }); setTimeout(() => q.ws.close(), 200); }
}

function leave(p) {
  if (p.acct && online.get(p.acct) === p) online.delete(p.acct);
  const r = p.room; if (!r) return;
  r.players.delete(p.id); p.room = null;
  if (!r.players.size) { rooms.delete(r.code); return; }
  toRoom(r, { t: 'leave', id: p.id });
  if (r.host === p.id) { r.host = r.players.keys().next().value; toRoom(r, { t: 'host', id: r.host }); }
}


// ---------------------------------------------------------------- accounts api
const json = (res, code, body) => { res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)); };
// the team: accounts whose code is in the ROPTR_ADMINS setting (set on the server, never in the code)
// a team member also needs the page's password; a correct password opens a session for 12 hours
const adminSessions = new Map(), adminFails = new Map();
const newSession = (acct, sso = false) => { const t = crypto.randomBytes(24).toString('base64url'); adminSessions.set(t, { acct, sso, exp: Date.now() + 12 * 3600e3 }); return t; };
const isAdmin = a => !!a && String(process.env.ROPTR_ADMINS || '').split(',').map(x => x.trim().toUpperCase()).filter(Boolean).includes(a.code);
const readBody = (req, max = 65536) => new Promise((ok, bad) => { let b = ''; req.on('data', c => { b += c; if (b.length > max) { bad(new Error('big')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { ok({}); } }); });
const BAD = /(كلب|حمار|زفت|خرا|سكس|fuck|shit|sex|bitch)/i;
const safeName = n => { const v = clean(n, 14); return BAD.test(v) || textOk(v, 14) !== 'ok' ? 'لاعب' : v; };
const boardCache = {}; let topCache = null;
const FEEDBACK = ['stuck', 'slow', 'button', 'net', 'map', 'other'];
const hits = new Map();   // simple per-address limit for new accounts
async function api(req, res, url) {
  const token = (req.headers.authorization || '').replace(/^Bearer /, '');
  if (url.pathname === '/api/ping') return json(res, 200, { ok: 1 });   // lets a dropped game see the server is back
  // a tester tapped "something is wrong": a fixed problem kind plus device facts, no free text and nothing personal
  if (url.pathname === '/api/feedback' && req.method === 'POST') {
    const ip = req.headers['x-forwarded-for']?.split(',').pop().trim() || req.socket.remoteAddress, k = 'fb' + ip, n = (hits.get(k) || 0) + 1; hits.set(k, n);
    if (n > 20) return json(res, 429, { error: 'slow' });
    const b = await readBody(req); if (!FEEDBACK.includes(b.kind)) return json(res, 400, { error: 'kind' });
    const s = (v, n = 40) => String(v ?? '').slice(0, n);
    const f = { kind: b.kind, map: s(b.map, 12), mode: s(b.mode, 6), fps: Math.round(+b.fps || 0), q: s(b.q, 6), screen: s(b.screen, 20), touch: !!b.touch, online: !!b.online, ua: s(b.ua, 160) };
    console.log('feedback', JSON.stringify(f)); await acc.addFeedback(f).catch(e => console.error('feedback', e.message));
    return json(res, 200, { ok: 1 });
  }
  if (url.pathname === '/api/guest' && req.method === 'POST') {
    const ip = req.headers['x-forwarded-for']?.split(',').pop().trim() || req.socket.remoteAddress, n = (hits.get(ip) || 0) + 1; hits.set(ip, n);
    if (n > 20) return json(res, 429, { error: 'slow' });
    const b = await readBody(req), p = acc.mergeProfile({ level: 1, xp: 0, gems: 0, wardrobe: ['field', 'urban', 'dark'] }, b.profile || {});
    const a = await acc.createGuest(safeName(b.name), p);
    return json(res, 200, { token: a.token, code: a.code, name: a.name, profile: a.profile });
  }
  if (url.pathname === '/api/top' && req.method === 'GET' && url.searchParams.get('game')) {   // the best in one of the small games
    const g = url.searchParams.get('game'), k = 'b:' + g; boardCache[k] = boardCache[k]?.t > Date.now() - 60000 ? boardCache[k] : { t: Date.now(), list: await acc.board(g, 30) };
    const me = token ? await acc.byToken(token) : null;
    return json(res, 200, { top: boardCache[k].list.map(r => ({ code: r.code, name: r.name, level: r.level, a: r.a, b: r.b, me: !!me && r.id === me.id })) });
  }
  if (url.pathname === '/api/top' && req.method === 'GET') {
    if (!topCache || Date.now() - topCache.t > 60000) topCache = { t: Date.now(), list: await acc.top(30) };
    const me = token ? await acc.byToken(token) : null;
    return json(res, 200, { top: topCache.list.map(r => ({ code: r.code, name: r.name, level: r.level || 1, wins: r.wins, kills: r.kills, me: !!me && r.id === me.id })) });
  }
  // ---- worlds built by players (public reads)
  let wm;
  if (url.pathname === '/api/worlds' && req.method === 'GET') { const me = token ? await acc.byToken(token) : null; return json(res, 200, { worlds: await worlds.list(url.searchParams.get('sort'), me?.id, url.searchParams.get('q')) }); }
  if ((wm = /^\/api\/worlds\/(\d{1,7})\.png$/.exec(url.pathname))) {
    const png = await worlds.picture(+wm[1]); if (!png) return json(res, 404, {});
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=300' }); return res.end(png);
  }
  if ((wm = /^\/api\/worlds\/(\d{1,7})$/.exec(url.pathname)) && req.method === 'GET') {
    const me = token ? await acc.byToken(token) : null;
    const w = await worlds.get(+wm[1]); if (!w || (w.hidden && !isAdmin(me))) return json(res, 404, {});   // the team can still open a closed world to look
    return json(res, 200, { id: w.id, name: w.name, theme: w.theme, data: w.data, hidden: !!w.hidden, saved: me ? await worlds.isSaved(w.id, me.id) : false });
  }
  if ((wm = /^\/api\/players\/([A-Za-z0-9]{4,8})$/.exec(url.pathname)) && req.method === 'GET') {   // a player's public page
    const p = await acc.publicPlayer(wm[1]); if (!p) return json(res, 404, { error: 'nocode' });
    const me = token ? await acc.byToken(token) : null, on = online.get(p.id), r = on?.room;
    const out = { ...p, online: !!on, room: r && !r.priv ? r.code : null, game: r?.game || null, worlds: p.banned ? [] : await worlds.byOwner(p.id), me: !!me && me.id === p.id, friend: me ? await acc.isFriend(me.id, p.id) : false };
    delete out.id; return json(res, 200, out);
  }
  if (url.pathname === '/api/pay/config') return json(res, 200, pay.config());
  if (url.pathname === '/api/pay/stripe/hook' && req.method === 'POST') {
    const raw = await new Promise(ok => { let b = ''; req.on('data', c => { if (b.length < 200000) b += c; }); req.on('end', () => ok(b)); });
    const ev = pay.stripeEvent(raw, req.headers['stripe-signature']); if (!ev) return json(res, 400, { error: 'sig' });
    const o = ev.data?.object;
    if (ev.type === 'checkout.session.completed' && o?.payment_status === 'paid' && o.metadata?.sku) await acc.grant(+o.client_reference_id, o.metadata.sku, 'stripe', 'stripe:' + o.id, (o.amount_total || 0) / 100);
    return json(res, 200, { ok: 1 });
  }
  if (url.pathname === '/api/news' && req.method === 'GET') return json(res, 200, { news: await acc.news() });
  if (url.pathname === '/api/contest') {
    const wk = worlds.weekOf(), top = await worlds.contest(wk);
    return json(res, 200, { ends: +wk + 7 * 864e5, prizes: worlds.PRIZES, top: top.map(w => ({ id: w.id, name: w.name, by: w.by, plays: w.n })) });
  }
  // One-click sign-in from ALAYA Control Center: opens the team's page as the first account in ROPTR_ADMINS.
  if (url.pathname === '/api/sso' && req.method === 'GET') {
    const who = await verifyControlCenterToken(url.searchParams.get('token') || '', 'roptr');
    const code = String(process.env.ROPTR_ADMINS || '').split(',').map(x => x.trim().toUpperCase()).filter(Boolean)[0];
    const a = who && who.role === 'admin' && code ? await acc.byCode(code) : null;
    if (!a) { res.writeHead(302, { Location: '/admin/' }); return res.end(); }
    console.log('admin', a.code, 'signed in from the Control Center');
    res.writeHead(302, { Location: '/admin/#s=' + newSession(a.id, true), 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' }); return res.end();
  }
  let me = await acc.byToken(token);
  // A Control Center sign-in works on any device: the admin session itself names the team account.
  if (url.pathname.startsWith('/api/admin/') && !isAdmin(me)) {
    const ss = adminSessions.get(req.headers['x-admin'] || '');
    if (ss?.sso && ss.exp > Date.now()) { const a = await acc.byId(ss.acct); if (isAdmin(a)) me = a; }
  }
  if (!me) return json(res, 401, { error: 'login' });
  // ---- the team's page: only accounts whose code is in the ROPTR_ADMINS setting (set on the server, not in the code)
  if (url.pathname.startsWith('/api/admin/')) {
    if (!isAdmin(me)) return json(res, 403, { error: 'admin' });
    if (url.pathname === '/api/admin/state') return json(res, 200, { hasPass: !!(await acc.adminPass(me.id)) });
    if (url.pathname === '/api/admin/login' && req.method === 'POST') {
      const f = adminFails.get(me.id); if (f && f.n >= 5 && Date.now() - f.at < 15 * 60e3) return json(res, 429, { error: 'wait' });
      const b = await readBody(req), pw = String(b.password || ''), stored = await acc.adminPass(me.id);
      if (!stored) { if (pw.length < 8) return json(res, 400, { error: 'short' }); await acc.setAdminPass(me.id, pw); console.log('admin', me.code, 'set a password'); }
      else if (!acc.checkPass(pw, stored)) { adminFails.set(me.id, { n: (f && Date.now() - f.at < 15 * 60e3 ? f.n : 0) + 1, at: Date.now() }); console.log('admin', me.code, 'wrong password'); return json(res, 401, { error: 'wrong' }); }
      adminFails.delete(me.id);
      return json(res, 200, { session: newSession(me.id) });
    }
    const ss = adminSessions.get(req.headers['x-admin'] || '');
    if (!ss || ss.acct !== me.id || ss.exp < Date.now()) return json(res, 401, { error: 'pass' });
    if (url.pathname === '/api/admin/logout' && req.method === 'POST') { adminSessions.delete(req.headers['x-admin']); return json(res, 200, {}); }
    if (url.pathname === '/api/admin/password' && req.method === 'POST') {
      const b = await readBody(req);
      if (!acc.checkPass(String(b.old || ''), await acc.adminPass(me.id))) return json(res, 401, { error: 'wrong' });
      if (String(b.password || '').length < 8) return json(res, 400, { error: 'short' });
      await acc.setAdminPass(me.id, String(b.password)); return json(res, 200, {});
    }
    if (url.pathname === '/api/admin/overview' && req.method === 'GET') {
      let playing = 0; for (const r of rooms.values()) playing += r.players.size;
      const pc = await acc.purchaseCount();
      return json(res, 200, { worlds: await worlds.reported(), ...(await acc.adminLists()), counts: { ...(await acc.counts()), ...(await worlds.counts()), playing, rooms: rooms.size, buys: pc.n, usd: pc.usd, pay: pay.config(), chatReports: await social.openReports() } });
    }
    const am = /^\/api\/admin\/worlds\/(\d{1,7})$/.exec(url.pathname);
    if (am && req.method === 'POST') {
      const b = await readBody(req), id = +am[1], w = await worlds.get(id); if (!w) return json(res, 404, {});
      await worlds.setHidden(id, b.hidden); console.log('admin', me.code, b.hidden ? 'closed' : 'opened', id);
      const msg = String(b.message || '').trim();
      await acc.sendInbox(w.owner, b.hidden ? `سكّرنا عالمك «${w.name}»` : `رجّعنا عالمك «${w.name}»`, msg || (b.hidden ? 'انبلّغ عنه وشفناه، وسكّرناه. فيك تعدّلو من «عوالمي» وتبعتلنا.' : 'رجع يبيّن بقائمة العوالم.'));
      return json(res, 200, {});
    }
    const pm = /^\/api\/admin\/players\/(\d{1,9})$/.exec(url.pathname);
    if (pm && req.method === 'POST') {
      const b = await readBody(req), id = +pm[1], days = [0, 1, 3, 7, 30, 3650].includes(+b.days) ? +b.days : 0, msg = String(b.message || '').trim().slice(0, 600);
      if (id === me.id) return json(res, 400, {});
      const until = days ? new Date(Date.now() + days * 864e5) : null;
      await acc.setBan(id, until, msg); console.log('admin', me.code, days ? 'stopped' : 'allowed', id, days);
      if (until) { const q = online.get(id); if (q) { send(q.ws, { t: 'banned', until }); setTimeout(() => q.ws.close(), 300); } }
      const end = until && days < 3650 ? 'لحد ' + until.toLocaleDateString('ar', { dateStyle: 'long' }) : 'لوقت مفتوح';
      await acc.sendInbox(id, until ? 'وقّفنا حسابك عن اللعب أونلاين' : 'رجع حسابك يلعب أونلاين', until ? `حسابك موقوف ${end}، بسبب تبليغات من لاعبين.${msg ? ' ' + msg : ''}` : (msg || 'فيك ترجع تلعب مع الكل. خلّيك محترم مع اللاعبين.'));
      return json(res, 200, { until });
    }
    if (url.pathname === '/api/admin/chat' && req.method === 'GET') return json(res, 200, { reports: await social.reports() });
    if ((wm = /^\/api\/admin\/chat\/(\d{1,9})$/.exec(url.pathname)) && req.method === 'POST') {
      const b = await readBody(req), id = +wm[1];
      if (b.mute && b.code) { const t = await acc.byCode(String(b.code)); if (t) await social.mute(t.id, Math.min(24 * 30, Math.max(1, +b.mute || 24))); }
      await social.reportDone(id); console.log('admin', me.code, 'chat report', id, b.mute ? 'muted ' + b.code : 'done'); return json(res, 200, {});
    }
    if (url.pathname === '/api/admin/players' && req.method === 'GET') return json(res, 200, { players: await acc.findPlayers(url.searchParams.get('q')) });
    if (url.pathname === '/api/admin/message' && req.method === 'POST') {
      const b = await readBody(req), text = String(b.text || '').trim(); if (!text || !(+b.acct)) return json(res, 400, {});
      await acc.sendInbox(+b.acct, 'رسالة من فريق Blora', text); console.log('admin', me.code, 'message to', +b.acct); return json(res, 200, {});
    }
    if (url.pathname === '/api/admin/news' && req.method === 'GET') return json(res, 200, { news: await acc.news() });
    if (url.pathname === '/api/admin/news' && req.method === 'POST') {
      const b = await readBody(req), title = String(b.title || '').trim(), body = String(b.body || '').trim();
      if (!title || !body) return json(res, 400, {}); await acc.setNews(title, body); console.log('admin', me.code, 'news'); return json(res, 200, {});
    }
    if (url.pathname === '/api/admin/news' && req.method === 'DELETE') { await acc.setNews(null); return json(res, 200, {}); }
    if (url.pathname === '/api/admin/reply' && req.method === 'POST') {
      const b = await readBody(req), text = String(b.text || '').trim().slice(0, 600), w = await worlds.get(+b.world);
      if (!text || !w || !(+b.acct)) return json(res, 400, {});
      await worlds.replyReport(+b.world, +b.acct, text);
      await acc.sendInbox(+b.acct, `ردّ على تبليغك عن «${w.name}»`, text);
      return json(res, 200, {});
    }
    if (am && req.method === 'DELETE') { await worlds.adminRemove(+am[1]); console.log('admin', me.code, 'deleted', am[1]); return json(res, 200, {}); }
    return json(res, 404, {});
  }
  // ---- messages from the team
  if (url.pathname === '/api/inbox' && req.method === 'GET') return json(res, 200, { messages: await acc.inbox(me.id) });
  if (url.pathname === '/api/inbox/seen' && req.method === 'POST') { await acc.inboxSeen(me.id); return json(res, 200, {}); }
  // ---- worlds (signed in)
  if (url.pathname === '/api/worlds' && req.method === 'POST' && acc.isBanned(me)) return json(res, 403, { error: 'banned', until: me.banned_until });
  if (url.pathname === '/api/worlds' && req.method === 'POST') {
    const b = await readBody(req, 800000);
    if (!validName(b.name) || !THEMES[b.theme]) return json(res, 400, { error: 'name' });
    const w = worlds.clean(b.data, b.theme); if (!w) return json(res, 400, { error: 'empty' });
    const id = await worlds.save(me.id, +b.id || 0, b.name, b.theme, w, b.publish !== false);
    if (id === -1) return json(res, 400, { error: 'full' });
    if (!id) return json(res, 404, {});
    return json(res, 200, { id });
  }
  if ((wm = /^\/api\/worlds\/(\d{1,7})(?:\/(play|like|report|save))?$/.exec(url.pathname))) {
    const id = +wm[1];
    if (req.method === 'DELETE' && !wm[2]) { await worlds.remove(me.id, id); return json(res, 200, {}); }
    if (req.method === 'POST' && wm[2] === 'play') return json(res, 200, { counted: await worlds.played(id, me.id, acc.giveGems) });
    if (req.method === 'POST' && wm[2] === 'like') { await worlds.like(id, me.id); return json(res, 200, {}); }
    if (req.method === 'POST' && wm[2] === 'report') { const b = await readBody(req); await worlds.report(id, me.id, b.reason, b.note); console.log('world report', id, b.reason); return json(res, 200, {}); }
    if (req.method === 'POST' && wm[2] === 'save') return json(res, 200, { saved: await worlds.toggleSave(id, me.id) });
  }
  // ---- voice chat: only for players who say they are 18+, teammates only, never recorded
  if (url.pathname === '/api/voice') {
    if (req.method === 'POST') { const b = await readBody(req); await social.setVoice(me.id, !!b.on); console.log('voice', me.code, !!b.on); }
    return json(res, 200, { on: await social.voiceOn(me.id), muted: !!(await social.muted(me.id)) });
  }
  // ---- «باس بلورا» and real-money buying
  if (url.pathname === '/api/pass' && req.method === 'GET') return json(res, 200, acc.passState(me.profile));
  if (url.pathname === '/api/pass/claim' && req.method === 'POST') {
    const b = await readBody(req), r = await acc.claimPass(me.id, Math.floor(+b.tier), b.track === 'p' ? 'p' : 'f');
    return json(res, r.error ? 400 : 200, r);
  }
  if (url.pathname === '/api/pay/stripe' && req.method === 'POST') {
    if (!pay.config().stripe) return json(res, 503, { error: 'soon' });
    const b = await readBody(req), origin = (req.headers['x-forwarded-proto'] || 'https') + '://' + req.headers.host;
    try { return json(res, 200, { url: await pay.stripeCheckout(me.id, String(b.sku || ''), origin, String(b.back || '/locker/')) }); }
    catch (e) { console.error('pay', e.message); return json(res, 400, { error: 'pay' }); }
  }
  if (url.pathname === '/api/pay/stripe/check' && req.method === 'GET') {
    if (!pay.config().stripe) return json(res, 503, { error: 'soon' });
    const s = await pay.stripeSession(url.searchParams.get('id') || '').catch(() => null);
    if (!s || s.acct !== me.id) return json(res, 200, { paid: false });
    await acc.grant(me.id, s.sku, 'stripe', s.ref, s.usd); return json(res, 200, { paid: true, sku: s.sku });
  }
  if (url.pathname === '/api/pay/play' && req.method === 'POST') {
    if (!pay.config().play) return json(res, 503, { error: 'soon' });
    const b = await readBody(req), v = await pay.playVerify(String(b.sku || ''), String(b.token || '')).catch(e => { console.error('play', e.message); return null; });
    if (!v) return json(res, 400, { error: 'pay' });
    await acc.grant(me.id, b.sku, 'play', v.ref, v.usd); return json(res, 200, { paid: true, sku: b.sku });
  }
  if (url.pathname === '/api/me' && req.method === 'GET') {
    // the phone is about to see every gift so far: later saves cannot claim them as missed again
    if ((me.profile.giftFloor || 0) !== (me.profile.gifts || 0)) { me.profile.giftFloor = me.profile.gifts || 0; await acc.saveProfile(me.id, me.name, me.profile); }
    return json(res, 200, { code: me.code, name: me.name, profile: me.profile });
  }
  if (url.pathname === '/api/me' && req.method === 'PUT') {
    const b = await readBody(req), p = acc.mergeProfile(me.profile, b.profile || {}), name = me.name;
    await acc.saveProfile(me.id, name, p); return json(res, 200, { code: me.code, name, profile: p });
  }
  if (url.pathname === '/api/me' && req.method === 'DELETE') { await acc.deleteAccount(me.id); return json(res, 200, {}); }   // the player can erase everything
  if (url.pathname === '/api/name' && req.method === 'POST') {   // new name: once a month, or with a name card
    const b = await readBody(req), v = clean(b.name, 14);
    if (v.length < 2 || v === 'لاعب') return json(res, 400, { error: 'short' });
    if (BAD.test(v) || textOk(v, 14) !== 'ok') return json(res, 400, { error: 'bad' });
    const r = await acc.rename(me.id, v, !!b.card); return json(res, r.error ? 400 : 200, r);
  }
  if (url.pathname === '/api/friends' && req.method === 'GET') {
    const un = await social.unread(me.id);
    const list = (await acc.friendsOf(me.id)).map(f => { const p = online.get(f.id), r = p?.room;
      return { code: f.code, name: f.name, level: f.level || 1, avatar: f.avatar || null, unread: un.get(f.id) || 0, online: !!p, room: r ? r.code : null, map: r ? r.map : null, game: r?.game || null, players: r ? r.players.size : 0 }; });
    return json(res, 200, { friends: list, requests: await social.requests(me.id) });
  }
  if (url.pathname === '/api/friends' && req.method === 'POST') {   // ask to be friends (or accept, if they asked first)
    const b = await readBody(req), f = await acc.byCode(String(b.code || '').toUpperCase().trim());
    if (!f) return json(res, 404, { error: 'nocode' });
    if (f.id === me.id) return json(res, 400, { error: 'self' });
    if (await social.blocked(me.id, f.id)) return json(res, 403, { error: 'blocked' });
    if (await acc.isFriend(me.id, f.id)) return json(res, 200, { name: f.name, state: 'friends' });
    const st = await social.request(me.id, f.id); if (st === 'friends') await acc.addFriend(me.id, f.id);
    return json(res, 200, { name: f.name, state: st });
  }
  let fm;
  if ((fm = /^\/api\/friends\/(accept|decline)$/.exec(url.pathname)) && req.method === 'POST') {
    const b = await readBody(req), f = await acc.byCode(String(b.code || '').toUpperCase().trim()); if (!f) return json(res, 404, { error: 'nocode' });
    if (fm[1] === 'accept') { if (!(await social.takeRequest(f.id, me.id))) return json(res, 400, { error: 'none' }); await acc.addFriend(me.id, f.id); }
    else await social.dropRequest(me.id, f.id);
    return json(res, 200, {});
  }
  if (url.pathname.startsWith('/api/friends/') && req.method === 'DELETE') {
    const f = await acc.byCode(decodeURIComponent(url.pathname.slice(13)).toUpperCase());
    if (f) { await acc.removeFriend(me.id, f.id); await social.dropRequest(me.id, f.id); } return json(res, 200, {});
  }
  if (url.pathname === '/api/blocks' && req.method === 'GET') return json(res, 200, { blocks: await social.blockList(me.id) });
  if ((fm = /^\/api\/blocks\/([A-Za-z0-9]{4,8})$/.exec(url.pathname))) {   // block (POST) or unblock (DELETE) a player
    const f = await acc.byCode(fm[1].toUpperCase()); if (!f || f.id === me.id) return json(res, 404, { error: 'nocode' });
    if (req.method === 'POST') { await social.block(me.id, f.id); await acc.removeFriend(me.id, f.id); return json(res, 200, {}); }
    if (req.method === 'DELETE') { await social.unblock(me.id, f.id); return json(res, 200, {}); }
  }
  if (url.pathname === '/api/chat/report' && req.method === 'POST') {
    const b = await readBody(req); return json(res, 200, { ok: await social.report(me.id, Math.floor(+b.id)) });
  }
  if ((fm = /^\/api\/chat\/([A-Za-z0-9]{4,8})$/.exec(url.pathname))) {   // the chat with one friend
    const f = await acc.byCode(fm[1].toUpperCase()); if (!f) return json(res, 404, { error: 'nocode' });
    if (!(await acc.isFriend(me.id, f.id)) || await social.blocked(me.id, f.id)) return json(res, 403, { error: 'friends' });
    if (req.method === 'GET') return json(res, 200, { msgs: await social.history(me.id, f.id, Math.floor(+url.searchParams.get('after') || 0)), muted: await social.muted(me.id) });
    if (req.method === 'POST') {
      if (acc.isBanned(me)) return json(res, 403, { error: 'banned' });
      const b = await readBody(req), r = await social.send(me.id, f.id, b.text);
      if (r.error) return json(res, 400, r);
      const p = online.get(f.id); if (p) send(p.ws, { t: 'dm', from: me.code, name: me.name });   // a small note in their game
      return json(res, 200, { msg: { id: r.msg.id, me: true, text: r.msg.text, at: r.msg.at } });
    }
  }
  json(res, 404, { error: 'nf' });
}

// ---------------------------------------------------------------- http: app files + a tiny stats api
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname.startsWith('/api/') && url.pathname !== '/api/stats') return api(req, res, url).catch(e => { console.error(e); json(res, 500, { error: 'server' }); });
  // Android app link check: the app's signing fingerprints come from the ROPTR_ANDROID_SHA256 setting (comma separated)
  if (url.pathname === '/.well-known/assetlinks.json') {
    const fp = String(process.env.ROPTR_ANDROID_SHA256 || '').split(',').map(x => x.trim()).filter(Boolean);
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=3600' });
    return res.end(JSON.stringify(fp.length ? [{ relation: ['delegate_permission/common.handle_all_urls'], target: { namespace: 'android_app', package_name: 'roptr.game', sha256_cert_fingerprints: fp } }] : []));
  }
  if (url.pathname === '/api/stats') {
    let online = 0; const list = [];
    for (const r of rooms.values()) { online += r.players.size; if (!r.priv) list.push({ code: r.code, map: r.map, mode: r.mode, players: r.players.size }); }
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ online, rooms: list }));
  }
  let rel = decodeURIComponent(url.pathname).replace(/^\/+/, '');
  if (rel === '' ) rel = 'index.html';
  if (rel.endsWith('/')) rel += 'index.html';
  const top = rel.split('/')[0];
  let file = path.join(ROOT, rel);
  if (!PUBLIC.includes(top) || !file.startsWith(ROOT + path.sep)) { res.writeHead(404); return res.end('not found'); }
  fs.stat(file, (err, st) => {
    if (!err && st.isDirectory()) { res.writeHead(301, { Location: url.pathname + '/' }); return res.end(); }
    if (err) { res.writeHead(404); return res.end('not found'); }
    const ext = path.extname(file), nocache = ext === '.html' || rel === 'sw.js';
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': nocache ? 'no-cache' : 'public, max-age=3600' });
    fs.createReadStream(file).pipe(res);
  });
});

// ---------------------------------------------------------------- websocket rooms
const MAX_CONN = 2000, MAX_PER_IP = 8, perIp = new Map();
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
async function voiceSwitch(p, on) {
  const r = p.room; if (!r || r.game) return;
  const ok = on && await social.voiceOn(p.acct).catch(() => false);
  if (on && !ok) return send(p.ws, { t: 'voiceok', on: false, why: p.acct ? 'off' : 'login' });
  p.voice = ok;
  const mates = [...r.players.values()].filter(q => q !== p && q.team === p.team);
  for (const q of mates) send(q.ws, { t: 'voice', id: p.id, on: ok });
  send(p.ws, { t: 'voiceok', on: ok, ids: ok ? mates.filter(q => q.voice).map(q => q.id) : [] });
}
async function voiceRelay(p, m) {
  const r = p.room, q = r && r.players.get(String(m.to));
  if (!q || !p.voice || !q.voice || q.team !== p.team || !m.d || typeof m.d !== 'object') return;
  if (JSON.stringify(m.d).length > 20000) return;
  if (p.acct && q.acct && await social.blocked(p.acct, q.acct).catch(() => true)) return;
  send(q.ws, { t: 'rtc', from: p.id, d: m.d });
}
wss.on('connection', (ws, req) => {
  // the last address is the one our proxy saw; earlier ones are whatever the client claimed
  const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',').pop().trim();
  // keep one machine or a crowd from taking the whole server
  if (wss.clients.size > MAX_CONN || (perIp.get(ip) || 0) >= MAX_PER_IP) return ws.close(1013, 'busy');
  perIp.set(ip, (perIp.get(ip) || 0) + 1); ws.on('close', () => { const n = perIp.get(ip) - 1; n > 0 ? perIp.set(ip, n) : perIp.delete(ip); });
  const p = { id: 'p' + (nextId++), ws, ip, room: null, name: 'لاعب', team: 'A', outfit: {}, msgs: 0, t0: Date.now() };
  ws.on('message', raw => {
    // simple flood guard: max ~60 messages a second on average
    p.msgs++; if (p.msgs > 60 * ((Date.now() - p.t0) / 1000 + 3)) return ws.close();
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello' && !p.room) {
      if (m.token) acc.byToken(String(m.token)).then(a => {
        if (acc.isBanned(a)) { send(ws, { t: 'banned', until: a.banned_until }); return setTimeout(() => ws.close(), 300); }   // stopped by the team
        if (a) { p.acct = a.id; online.set(a.id, p); }
      }).catch(() => {});
      const wid = /^u\d{1,7}$/.test(m.world) ? m.world : null;
      const mid = !wid && (MAPS.includes(m.map) || /^g\d{1,3}$/.test(m.map)) ? m.map : null, mmode = m.mode === 'core' || m.mode === 'tdm' ? m.mode : 'zone';
      const fun = FUN.includes(m.game) ? m.game : null;
      let r = fun ? funRoom(fun, m.room) : m.create ? makeRoom(true) : m.room ? pickRoom(m.room) : wid ? worldRoom(wid) : mid ? mapRoom(mid, mmode) : pickRoom(null);
      if (m.create && mid) { r.map = mid; r.mode = mmode; }
      if (m.create && wid) { r.map = wid; r.world = wid; }
      if (r.banned.has(p.ip)) r = fun ? (() => { const x = makeRoom(false); x.game = fun; x.map = fun; return x; })() : pickRoom(null, r);       // removed from this room by reports: send them elsewhere
      p.name = safeName(m.name); p.team = teamFor(r);
      const o = m.outfit || {}; p.outfit = { suit: color(o.suit), vest: color(o.vest), skin: color(o.skin), helmet: color(o.helmet), gun: /^[a-z]{2,12}$/.test(o.gun) ? o.gun : undefined };
      r.players.set(p.id, p); p.room = r; if (!r.host) r.host = p.id;
      send(ws, { t: 'welcome', id: p.id, team: p.team, room: r.code, priv: r.priv, map: r.map, mode: r.mode, host: r.host, edits: r.edits,
        players: [...r.players.values()].filter(q => q !== p).map(q => ({ id: q.id, name: q.name, team: q.team, outfit: q.outfit })) });
      toRoom(r, { t: 'join', id: p.id, name: p.name, team: p.team, outfit: p.outfit }, ws);
      return;
    }
    if (m.t === 'report') return report(p, m.id);
    // voice chat: the phones talk to each other directly; the server only passes the set-up notes
    // between teammates who both turned voice on (18+), and never between players who blocked each other
    if (m.t === 'voice') return voiceSwitch(p, !!m.on);
    if (m.t === 'rtc') return voiceRelay(p, m);
    const r = p.room; if (!r || !RELAY.has(m.t)) return;
    if (r.game && m.t !== 'st') return;               // the small games only share where everyone is
    if (HOST_ONLY.has(m.t) && r.host !== p.id) return;
    // sanity checks on what decides fights: damage per hit and hits per second are capped
    if (m.t === 'hit') { const now = Date.now(); if (now - (p.hitT || 0) > 1000) { p.hitT = now; p.hitN = 0; } if (++p.hitN > 25 || !(m.d > 0) || m.d > 140) return; }
    if (m.t === 'blk' && !(m.a > 0 && m.a <= 3)) return;
    if (m.t === 'exp' && !['launcher', 'charge'].includes(m.k)) return;
    if (m.t === 'chat' && !CHAT_OK.includes(m.text)) return;           // ready-made messages only
    if (m.t === 'map') { if (!MAPS.includes(m.id) && !/^g\d{1,3}$/.test(m.id) && !/^u\d{1,7}$/.test(m.id)) return; r.map = m.id; r.mode = m.mode === 'core' || m.mode === 'tdm' ? m.mode : 'zone'; r.edits = []; }
    if (LOGGED.has(m.t) && r.edits.length < MAX_EDITS) r.edits.push(m);
    m.from = p.id;
    toRoom(r, m, ws);
  });
  ws.on('close', () => leave(p));
  ws.on('error', () => {});
});
// drop dead connections
setInterval(() => { for (const c of wss.clients) { if (c.dead) c.terminate(); else { c.dead = true; c.ping(); } } }, 30000);
wss.on('connection', ws => ws.on('pong', () => { ws.dead = false; }));
acc.init().then(() => worlds.init(acc.pool())).then(() => social.init()).catch(e => console.error('db', e.message)).finally(() => server.listen(PORT, () => console.log('Blora server on port', PORT)));
setInterval(() => hits.clear(), 3600 * 1000);
// last week's world contest winners get their gems (once; checked every ten minutes)
setInterval(() => worlds.payContest(acc.giveGems).catch(e => console.error('contest', e.message)), 600 * 1000);
