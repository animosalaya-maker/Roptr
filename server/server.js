// Roptır game server. One small Node program that
//  1. serves the app files (the PWA), and
//  2. runs the online rooms over WebSocket (/ws): who is in which room, which team, and passes
//     every player's moves and actions to the others in the room.
// Rooms reset when everyone leaves. Each room has a "host" (the first player in it) whose
// device also runs the bots and the score; if the host leaves, the next player takes over.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = +process.env.PORT || 8080;
const PUBLIC = ['index.html', 'manifest.webmanifest', 'sw.js', 'core', 'engine', 'games', 'worlds', 'locker', 'lib', 'icons', 'assets'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json', '.json': 'application/json', '.txt': 'text/plain; charset=utf-8' };
const MAX_PLAYERS = 10, MAPS = ['dock', 'towers', 'valley'], MAX_EDITS = 30000;

// ---------------------------------------------------------------- rooms
const rooms = new Map();   // code -> room
let nextId = 1;
const code = () => { const a = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s = ''; for (let i = 0; i < 5; i++) s += a[Math.floor(Math.random() * a.length)]; return rooms.has(s) ? code() : s; };
function makeRoom(priv = false) {
  const r = { code: code(), priv, map: MAPS[Math.floor(Math.random() * MAPS.length)], players: new Map(), host: null, edits: [], made: Date.now() };
  rooms.set(r.code, r); return r;
}
function pickRoom(want) {
  if (want) { const r = rooms.get(String(want).toUpperCase()); if (r && r.players.size < MAX_PLAYERS) return r; }
  let best = null;
  for (const r of rooms.values()) if (!r.priv && r.players.size < MAX_PLAYERS && (!best || r.players.size > best.players.size)) best = r;
  return best || makeRoom(false);
}
const send = (ws, m) => { if (ws.readyState === 1) ws.send(typeof m === 'string' ? m : JSON.stringify(m)); };
const toRoom = (r, m, except) => { const s = JSON.stringify(m); for (const p of r.players.values()) if (p.ws !== except) send(p.ws, s); };
function teamFor(r) { let a = 0, b = 0; for (const p of r.players.values()) p.team === 'A' ? a++ : b++; return a <= b ? 'A' : 'B'; }
const clean = (s, n) => String(s || '').replace(/[^\p{L}\p{N}_ ]/gu, '').trim().slice(0, n) || 'لاعب';
const color = c => /^#[0-9a-fA-F]{6}$/.test(c) ? c : '#555555';
// messages a player may pass to the room (anything else is dropped)
const RELAY = new Set(['st', 'fx', 'blk', 'exp', 'put', 'proj', 'hit', 'kill', 'chat', 'bots', 'score', 'end', 'map', 'vote', 'spawn']);
const HOST_ONLY = new Set(['bots', 'score', 'end', 'map']);
const LOGGED = new Set(['blk', 'exp', 'put']);
const CHAT_OK = ['يلا عالنقطة!', 'غطّوني', 'في واحد فوق', 'ابنوا حيط هون', 'انتبهوا ورا', 'تمام', 'شكراً', 'لعبة حلوة'];

function leave(p) {
  const r = p.room; if (!r) return;
  r.players.delete(p.id); p.room = null;
  if (!r.players.size) { rooms.delete(r.code); return; }
  toRoom(r, { t: 'leave', id: p.id });
  if (r.host === p.id) { r.host = r.players.keys().next().value; toRoom(r, { t: 'host', id: r.host }); }
}

// ---------------------------------------------------------------- http: app files + a tiny stats api
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/stats') {
    let online = 0; const list = [];
    for (const r of rooms.values()) { online += r.players.size; if (!r.priv) list.push({ map: r.map, players: r.players.size }); }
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
const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 64 * 1024 });
wss.on('connection', ws => {
  const p = { id: 'p' + (nextId++), ws, room: null, name: 'لاعب', team: 'A', outfit: {}, msgs: 0, t0: Date.now() };
  ws.on('message', raw => {
    // simple flood guard: max ~60 messages a second on average
    p.msgs++; if (p.msgs > 60 * ((Date.now() - p.t0) / 1000 + 3)) return ws.close();
    let m; try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m.t !== 'string') return;
    if (m.t === 'hello' && !p.room) {
      const r = m.create ? makeRoom(true) : pickRoom(m.room);
      p.name = clean(m.name, 14); p.team = teamFor(r);
      const o = m.outfit || {}; p.outfit = { suit: color(o.suit), vest: color(o.vest), skin: color(o.skin), helmet: color(o.helmet) };
      r.players.set(p.id, p); p.room = r; if (!r.host) r.host = p.id;
      send(ws, { t: 'welcome', id: p.id, team: p.team, room: r.code, priv: r.priv, map: r.map, host: r.host, edits: r.edits,
        players: [...r.players.values()].filter(q => q !== p).map(q => ({ id: q.id, name: q.name, team: q.team, outfit: q.outfit })) });
      toRoom(r, { t: 'join', id: p.id, name: p.name, team: p.team, outfit: p.outfit }, ws);
      return;
    }
    const r = p.room; if (!r || !RELAY.has(m.t)) return;
    if (HOST_ONLY.has(m.t) && r.host !== p.id) return;
    if (m.t === 'chat' && !CHAT_OK.includes(m.text)) return;           // ready-made messages only
    if (m.t === 'map') { if (!MAPS.includes(m.id)) return; r.map = m.id; r.edits = []; }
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
server.listen(PORT, () => console.log('Roptır server on port', PORT));
