// Small synthesized sound set (no sound files needed): shots, blasts, block breaks, hits, UI.
let ctx = null, master = null, vol = 0.8;
export function unlock() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); master = ctx.createGain(); master.gain.value = vol; master.connect(ctx.destination); } catch (e) {}
}
export function setVolume(v) { vol = v; if (master) master.gain.value = v; }
let noiseBuf = null;
function noise() {
  if (noiseBuf) return noiseBuf;
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return noiseBuf;
}
function env(g, t, a, peak, dec) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + dec); }
function tone(type, f0, f1, dur, peak = 0.3, at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  env(g, t, 0.005, peak, dur); o.connect(g).connect(master); o.start(t); o.stop(t + dur + 0.05);
}
function burst(dur, f, q, peak, type = 'lowpass', at = 0) {
  if (!ctx) return; const t = ctx.currentTime + at, s = ctx.createBufferSource(), fl = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noise(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
  env(g, t, 0.004, peak, dur); s.connect(fl).connect(g).connect(master); s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
}
// distance (0..1 closeness) scales loudness so far fights are quieter
export const sfx = {
  shot(k = 1) { tone('square', 900, 160, 0.09, 0.12 * k); burst(0.06, 3000, 0.8, 0.18 * k, 'bandpass'); },
  launcher(k = 1) { tone('sawtooth', 220, 60, 0.25, 0.2 * k); burst(0.2, 900, 0.7, 0.2 * k); },
  boom(k = 1) { burst(0.9, 380, 0.6, 0.7 * k); tone('sine', 90, 30, 0.7, 0.5 * k); burst(0.25, 2400, 0.5, 0.15 * k, 'highpass', 0.02); },
  crumble(k = 1) { burst(0.18, 1400, 1.5, 0.12 * k, 'bandpass'); },
  place() { tone('triangle', 300, 220, 0.08, 0.2); burst(0.05, 2000, 1, 0.08, 'bandpass'); },
  hit() { tone('square', 1500, 1300, 0.05, 0.08); },
  hurt() { tone('sine', 220, 120, 0.18, 0.25); },
  poof(k = 1) { burst(0.35, 900, 0.8, 0.35 * k); tone('triangle', 500, 120, 0.3, 0.15 * k); },
  reload() { tone('square', 400, 400, 0.04, 0.08); tone('square', 600, 600, 0.04, 0.08, 0.25); },
  empty() { tone('square', 200, 200, 0.03, 0.06); },
  ui() { tone('triangle', 700, 900, 0.06, 0.12); },
  win() { [523, 659, 784, 1046].forEach((f, i) => tone('triangle', f, f, 0.25, 0.18, i * 0.12)); },
  lose() { [392, 330, 262].forEach((f, i) => tone('triangle', f, f, 0.3, 0.16, i * 0.15)); },
  alarm() { [880, 660, 880, 660].forEach((f, i) => tone('square', f, f, 0.12, 0.09, i * 0.16)); },
  jump() { tone('sine', 300, 500, 0.1, 0.08); },
};

// ---- background music: a short loop written in code (no files, nothing borrowed).
// Minor key, 100 bpm: bass on the beat, a soft arpeggio and a quiet pad. Scheduled a little ahead.
let mus = null, musVol = 0.5;
const CHORDS = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];   // A minor, F, C, G (MIDI notes)
const hz = n => 440 * Math.pow(2, (n - 69) / 12);
function note(type, n, t, dur, peak, dest) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.value = hz(n);
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + Math.min(0.03, dur / 3)); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.05);
}
export function musicVolume(v) { musVol = v; if (mus) mus.gain.gain.value = v * 0.35; }
export function music(on) {
  if (!ctx) return;
  if (!on) { if (mus) { clearInterval(mus.timer); mus.gain.gain.setTargetAtTime(0, ctx.currentTime, 0.3); const g = mus.gain; setTimeout(() => g.disconnect(), 1500); mus = null; } return; }
  if (mus) return;
  const gain = ctx.createGain(); gain.gain.value = musVol * 0.35;
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2400; lp.connect(gain).connect(ctx.destination);
  const beat = 60 / 100; let step = 0, next = ctx.currentTime + 0.1;
  mus = { gain, step: 0, timer: setInterval(() => {
    while (next < ctx.currentTime + 0.4) {
      const bar = Math.floor(step / 8) % 4, c = CHORDS[bar], s8 = step % 8;
      if (s8 % 4 === 0) note('triangle', c[0] - 24, next, beat * 1.6, 0.5, lp);                    // bass
      if (s8 === 6) note('triangle', c[0] - 17, next, beat * 0.4, 0.3, lp);
      note('square', c[[0, 1, 2, 1][s8 % 4]] + 12 * (s8 > 3 ? 1 : 0), next, beat * 0.4, 0.05, lp);  // arpeggio
      if (s8 === 0) for (const n of c) note('sine', n, next, beat * 3.8, 0.06, lp);                   // pad
      step++; next += beat / 2;
    }
  }, 120) };
}
