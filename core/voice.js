// Voice chat with teammates, for players who said they are 18 or older.
// The phones talk to each other directly (WebRTC). The game server only passes the short set-up
// notes between them, and only between teammates who both turned voice on and did not block each
// other. Nothing is recorded or stored anywhere.
const ICE = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];

export function makeVoice({ send, onChange = () => {}, onRefused = () => {} }) {
  let stream = null, joined = false, mic = false, ctx = null;
  const peers = new Map();      // id -> { pc, audio, level, wait: [] }
  const quiet = new Set();      // ids this player muted
  const changed = () => onChange({ joined, mic, ids: [...peers.keys()], speaking: speaking() });

  function speaking() {
    const out = new Set();
    for (const [id, p] of peers) if (p.level && level(p.level) > 0.06 && !quiet.has(id)) out.add(id);
    if (mic && meLevel && level(meLevel) > 0.06) out.add('me');
    return out;
  }
  const buf = new Uint8Array(256);
  function level(an) { an.getByteTimeDomainData(buf); let m = 0; for (const v of buf) m = Math.max(m, Math.abs(v - 128)); return m / 128; }
  let meLevel = null;
  function meter(s) { try { ctx ||= new AudioContext(); const an = ctx.createAnalyser(); an.fftSize = 256; ctx.createMediaStreamSource(s).connect(an); return an; } catch (e) { return null; } }

  function peer(id) {
    let p = peers.get(id); if (p) return p;
    const pc = new RTCPeerConnection({ iceServers: ICE });
    p = { pc, audio: null, level: null, wait: [] }; peers.set(id, p);
    if (stream) for (const t of stream.getTracks()) pc.addTrack(t, stream);
    pc.onicecandidate = e => { if (e.candidate) send({ t: 'rtc', to: id, d: { c: e.candidate.toJSON() } }); };
    pc.ontrack = e => {
      const a = new Audio(); a.autoplay = true; a.srcObject = e.streams[0]; a.muted = quiet.has(id); a.play().catch(() => {});
      p.audio = a; p.level = meter(e.streams[0]); changed();
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed' || pc.connectionState === 'closed') drop(id); };
    changed(); return p;
  }
  function drop(id) {
    const p = peers.get(id); if (!p) return;
    peers.delete(id); try { p.pc.close(); } catch (e) {} if (p.audio) { p.audio.srcObject = null; } changed();
  }
  async function call(id) {
    const p = peer(id);
    const o = await p.pc.createOffer(); await p.pc.setLocalDescription(o);
    send({ t: 'rtc', to: id, d: { sdp: { type: o.type, sdp: o.sdp } } });
  }

  return {
    get joined() { return joined; }, get mic() { return mic; },
    states() { return [...peers].map(([id, p]) => id + ':' + p.pc.connectionState + (p.audio ? ':audio' : '')); },
    // join voice: asks for the microphone, starts with the mic closed (listening only)
    async join() {
      if (joined) return true;
      try { stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } }); }
      catch (e) { return false; }
      for (const t of stream.getAudioTracks()) t.enabled = false;
      meLevel = meter(stream);
      joined = true; send({ t: 'voice', on: true }); changed(); return true;
    },
    leave() {
      if (!joined) return;
      send({ t: 'voice', on: false }); for (const id of [...peers.keys()]) drop(id);
      if (stream) for (const t of stream.getTracks()) t.stop();
      stream = null; joined = false; mic = false; meLevel = null; changed();
    },
    setMic(v) { mic = !!v && joined; if (stream) for (const t of stream.getAudioTracks()) t.enabled = mic; changed(); },
    mute(id, v) { v ? quiet.add(id) : quiet.delete(id); const p = peers.get(id); if (p?.audio) p.audio.muted = v; changed(); },
    tick() { if (joined) changed(); },
    async onNet(m) {
      if (m.t === 'voiceok') {
        if (!m.on) { this.leave(); return onRefused(m.why); }
        for (const id of m.ids || []) call(id).catch(() => drop(id));     // the one who just joined makes the calls
      } else if (m.t === 'voice') { if (!m.on) drop(m.id); }               // they call us when they join
      else if (m.t === 'leave') drop(m.id);
      else if (m.t === 'rtc' && joined) {
        const p = peer(m.from), d = m.d || {};
        try {
          if (d.sdp) {
            await p.pc.setRemoteDescription(d.sdp);
            for (const c of p.wait.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
            if (d.sdp.type === 'offer') { const a = await p.pc.createAnswer(); await p.pc.setLocalDescription(a); send({ t: 'rtc', to: m.from, d: { sdp: { type: a.type, sdp: a.sdp } } }); }
          } else if (d.c) {
            if (p.pc.remoteDescription) await p.pc.addIceCandidate(d.c).catch(() => {}); else p.wait.push(d.c);
          }
        } catch (e) { drop(m.from); }
      }
    },
  };
}
