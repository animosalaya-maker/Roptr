// Playing a small game together: everyone in the same room sees the others move (no fights, no chat).
// The game says what to send about its player (extra) and what to do with what others send (onPeer).
import { profile } from './shell.js';
import { token } from '../../core/profile.js';

export function together(S, game, { extra = () => ({}), onPeer = () => {}, onLeave = () => {}, tag = (p, d) => p.name } = {}) {
  const peers = new Map(), net = { peers, count: 0, room: null, online: false };
  if (S.test || !('WebSocket' in window)) return net;
  document.getElementById('tags')?.setAttribute('data-noi18n', '');   // names stay as they were written
  let ws = null, sendT = 0, retry = 1;
  const o = profile.outfit || {};
  function add(q) {
    if (peers.has(q.id)) return;
    const u = S.addUnit({ bot: true, name: q.name, tag: q.name, outfit: { light: '#3DA5FF', suit: q.outfit?.suit, vest: q.outfit?.vest, skin: q.outfit?.skin, helmet: q.outfit?.helmet }, pos: [0, -50, 0] });
    u.root.visible = false;
    peers.set(q.id, { id: q.id, name: q.name, u, from: new S.THREE.Vector3(), to: new S.THREE.Vector3(), t: 1, yaw: 0, seen: false, data: {} });
    net.count = peers.size;
  }
  function drop(id) { const p = peers.get(id); if (!p) return; onLeave(p); S.removeUnit(p.u); peers.delete(id); net.count = peers.size; }
  function connect() {
    try { ws = new WebSocket((location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws'); } catch (e) { return; }
    ws.onopen = () => { retry = 1; ws.send(JSON.stringify({ t: 'hello', game, room: S.q.get('room') || undefined, name: profile.name, token: token() || undefined, outfit: { suit: o.suit, vest: o.vest, skin: o.skin, helmet: o.helmet } })); };
    ws.onmessage = e => { let m; try { m = JSON.parse(e.data); } catch (er) { return; }
      if (m.t === 'welcome') { net.room = m.room; net.online = true; for (const q of m.players) add(q); }
      else if (m.t === 'join') add(m);
      else if (m.t === 'leave') drop(m.id);
      else if (m.t === 'banned') { S.toast('حسابك موقوف عن اللعب أونلاين'); ws.close(); }
      else if (m.t === 'dm') S.toast('💬 رسالة من ' + String(m.name || '').slice(0, 14) + ' · شوفها من «الأصحاب»', 3);
      else if (m.t === 'st') { const p = peers.get(m.from); if (!p || !Array.isArray(m.p)) return;
        p.from.copy(p.u.pos); p.to.set(+m.p[0] || 0, +m.p[1] || 0, +m.p[2] || 0); p.t = 0; p.yaw = +m.y || 0; p.u.onGround = !!m.g; p.u.wave = !!m.w; p.data = m.d || {};
        if (!p.seen) { p.seen = true; p.u.pos.copy(p.to); p.from.copy(p.to); }
        const tg = tag(p, p.data); if (p.u.tag && p.u.tag.textContent !== tg) p.u.tag.textContent = tg;
        onPeer(p, p.data); }
    };
    ws.onclose = () => { net.online = false; for (const id of [...peers.keys()]) drop(id); retry = Math.min(30, retry * 2); setTimeout(connect, retry * 1000); };
    ws.onerror = () => {};
  }
  S.onFrame(dt => {
    for (const p of peers.values()) {
      p.t = Math.min(1.5, p.t + dt * 10);                       // a step every 0.1 s: glide between them, a little past the last one
      const k = Math.min(p.t, 1.2), prev = p.u.pos.clone();
      p.u.pos.copy(p.from).lerp(p.to, k);
      p.u.vel.set((p.u.pos.x - prev.x) / Math.max(dt, 1e-3), 0, (p.u.pos.z - prev.z) / Math.max(dt, 1e-3));
      p.u.yaw = p.yaw; p.u.root.visible = p.seen && !p.data.hide;
    }
    if (ws?.readyState === 1 && (sendT -= dt) <= 0 && S.player) {
      sendT = 0.1; const u = S.player;
      ws.send(JSON.stringify({ t: 'st', p: [+u.pos.x.toFixed(2), +u.pos.y.toFixed(2), +u.pos.z.toFixed(2)], y: +u.yaw.toFixed(2), g: u.onGround ? 1 : 0, w: u.wave ? 1 : 0, d: extra() }));
    }
  });
  connect();
  return net;
}
