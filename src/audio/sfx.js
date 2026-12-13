// Sound effect recipes. Each one builds a small Web Audio graph inside an OfflineAudioContext;
// audio.js renders them to buffers once at boot. Layers (a transient click, a body tone, a noise
// tail, a sub thump) are what make a sound feel physical rather than a lone beep.

function noiseBuf(ac, secs) {
  const len = Math.ceil(ac.sampleRate * secs), b = ac.createBuffer(1, len, ac.sampleRate), d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
function envGain(ac, t0, a, peak, dur, curve = 'exp') {
  const g = ac.createGain(), p = g.gain;
  p.setValueAtTime(0.0001, t0);
  p.linearRampToValueAtTime(peak, t0 + a);
  if (curve === 'exp') p.exponentialRampToValueAtTime(0.0001, t0 + dur);
  else p.linearRampToValueAtTime(0, t0 + dur);
  return g;
}
// a pitched oscillator with a pitch sweep and a decay envelope
function tone(ac, out, { type = 'sine', f0 = 440, f1, t = 0, dur = 0.2, a = 0.002, vol = 0.5, curve = 'exp', pcurve = 'exp', detune = 0 }) {
  const o = ac.createOscillator();
  o.type = type; o.detune.value = detune;
  o.frequency.setValueAtTime(f0, t);
  if (f1 != null) {
    if (pcurve === 'exp') o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
    else o.frequency.linearRampToValueAtTime(f1, t + dur);
  }
  const g = envGain(ac, t, a, vol, dur, curve);
  o.connect(g).connect(out);
  o.start(t); o.stop(t + dur + 0.02);
  return o;
}
// filtered noise with a sweeping cutoff
function noise(ac, out, { t = 0, dur = 0.2, type = 'lowpass', f0 = 4000, f1, q = 0.8, vol = 0.5, a = 0.001, curve = 'exp' }) {
  const s = ac.createBufferSource();
  s.buffer = noiseBuf(ac, dur + 0.05);
  const f = ac.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t);
  if (f1 != null) f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  const g = envGain(ac, t, a, vol, dur, curve);
  s.connect(f).connect(g).connect(out);
  s.start(t); s.stop(t + dur + 0.05);
}
// FM bell / metallic ping
function fm(ac, out, { f = 800, ratio = 2.4, index = 400, t = 0, dur = 0.4, vol = 0.3, idxDecay = 0.15 }) {
  const car = ac.createOscillator(), mod = ac.createOscillator(), mg = ac.createGain();
  car.frequency.value = f; mod.frequency.value = f * ratio;
  mg.gain.setValueAtTime(index, t); mg.gain.exponentialRampToValueAtTime(1, t + idxDecay);
  mod.connect(mg).connect(car.frequency);
  const g = envGain(ac, t, 0.002, vol, dur);
  car.connect(g).connect(out);
  car.start(t); mod.start(t); car.stop(t + dur + 0.02); mod.stop(t + dur + 0.02);
}
function drive(ac, out, k = 8) {
  const ws = ac.createWaveShaper(), n = 1024, c = new Float32Array(n);
  for (let i = 0; i < n; i++) { const x = (i / (n - 1)) * 2 - 1; c[i] = ((1 + k) * x) / (1 + k * Math.abs(x)); }
  ws.curve = c; ws.connect(out);
  return ws;
}
function lp(ac, out, f, q = 0.7) { const b = ac.createBiquadFilter(); b.type = 'lowpass'; b.frequency.value = f; b.Q.value = q; b.connect(out); return b; }
function hp(ac, out, f, q = 0.7) { const b = ac.createBiquadFilter(); b.type = 'highpass'; b.frequency.value = f; b.Q.value = q; b.connect(out); return b; }

const R = (dur, make, extra = {}) => ({ dur, make, ...extra });

export const RECIPES = {
  // ------------------------------------------------ player weapons
  shot_pulse: R(0.09, (ac, o, v) => {
    const h = hp(ac, o, 300);
    tone(ac, h, { type: 'square', f0: 1500 + v * 90, f1: 380, dur: 0.07, vol: 0.16 });
    tone(ac, h, { type: 'triangle', f0: 900, f1: 220, dur: 0.06, vol: 0.18 });
    noise(ac, h, { dur: 0.025, type: 'highpass', f0: 5000, vol: 0.12 });
  }, { variants: 3, gain: 0.55, rev: 0.05 }),
  shot_scatter: R(0.22, (ac, o, v) => {
    const d = drive(ac, lp(ac, o, 3500), 4);
    noise(ac, d, { dur: 0.16, type: 'lowpass', f0: 5000 - v * 300, f1: 400, vol: 0.55 });
    tone(ac, d, { type: 'sine', f0: 180, f1: 50, dur: 0.14, vol: 0.6 });
    tone(ac, o, { type: 'square', f0: 700, f1: 160, dur: 0.05, vol: 0.12 });
  }, { variants: 3, gain: 0.6, rev: 0.08 }),
  shot_rail: R(0.38, (ac, o) => {
    tone(ac, o, { type: 'sawtooth', f0: 3200, f1: 140, dur: 0.22, vol: 0.2 });
    tone(ac, o, { type: 'sine', f0: 2400, f1: 2300, dur: 0.35, vol: 0.12 });
    noise(ac, o, { dur: 0.12, type: 'bandpass', f0: 6000, f1: 1500, q: 2, vol: 0.4 });
    tone(ac, o, { type: 'sine', f0: 120, f1: 40, dur: 0.2, vol: 0.5 });
  }, { gain: 0.6, rev: 0.25 }),
  shot_drone: R(0.06, (ac, o, v) => {
    tone(ac, hp(ac, o, 600), { type: 'square', f0: 2200 + v * 200, f1: 900, dur: 0.045, vol: 0.12 });
  }, { variants: 2, gain: 0.4, rev: 0.04 }),
  missile: R(0.3, (ac, o) => {
    noise(ac, o, { dur: 0.28, type: 'bandpass', f0: 800, f1: 3000, q: 1.5, vol: 0.4 });
    tone(ac, o, { type: 'sawtooth', f0: 300, f1: 900, dur: 0.2, vol: 0.08 });
  }, { gain: 0.45 }),

  // ------------------------------------------------ impacts
  hit: R(0.06, (ac, o, v) => {
    noise(ac, o, { dur: 0.035, type: 'bandpass', f0: 3000 + v * 700, q: 1.2, vol: 0.5 });
    tone(ac, o, { type: 'square', f0: 520 + v * 60, f1: 260, dur: 0.035, vol: 0.12 });
  }, { variants: 3, gain: 0.5, rev: 0.02 }),
  hit_armor: R(0.25, (ac, o, v) => {
    fm(ac, o, { f: 1300 + v * 120, ratio: 3.7, index: 900, dur: 0.22, vol: 0.18 });
    noise(ac, o, { dur: 0.03, type: 'highpass', f0: 6000, vol: 0.25 });
  }, { variants: 2, gain: 0.5, rev: 0.1 }),
  hit_boss: R(0.1, (ac, o, v) => {
    noise(ac, o, { dur: 0.06, type: 'bandpass', f0: 1600 + v * 300, q: 1, vol: 0.45 });
    tone(ac, o, { type: 'triangle', f0: 240, f1: 120, dur: 0.06, vol: 0.25 });
  }, { variants: 3, gain: 0.45, rev: 0.03 }),
  kill_small: R(0.22, (ac, o, v) => {
    const d = drive(ac, o, 6);
    noise(ac, d, { dur: 0.18, type: 'lowpass', f0: 6000, f1: 300, vol: 0.45 });
    tone(ac, d, { type: 'square', f0: 600 + v * 80, f1: 70, dur: 0.12, vol: 0.18 });
    tone(ac, o, { type: 'sine', f0: 160, f1: 50, dur: 0.12, vol: 0.4 });
  }, { variants: 4, gain: 0.55, rev: 0.12 }),
  kill_mid: R(0.5, (ac, o, v) => {
    const d = drive(ac, o, 10);
    noise(ac, d, { dur: 0.45, type: 'lowpass', f0: 5000, f1: 150, vol: 0.6 });
    tone(ac, d, { type: 'sawtooth', f0: 300 + v * 30, f1: 40, dur: 0.3, vol: 0.2 });
    tone(ac, o, { type: 'sine', f0: 110, f1: 35, dur: 0.35, vol: 0.7 });
    noise(ac, o, { dur: 0.05, type: 'highpass', f0: 4000, vol: 0.3 });
  }, { variants: 3, gain: 0.6, rev: 0.2 }),
  kill_big: R(1.3, (ac, o) => {
    const d = drive(ac, o, 14);
    noise(ac, d, { dur: 1.2, type: 'lowpass', f0: 7000, f1: 90, vol: 0.7, a: 0.004 });
    tone(ac, d, { type: 'sawtooth', f0: 200, f1: 30, dur: 0.8, vol: 0.25 });
    tone(ac, o, { type: 'sine', f0: 90, f1: 25, dur: 1.0, vol: 0.9 });
    noise(ac, o, { t: 0.08, dur: 0.6, type: 'bandpass', f0: 1200, f1: 300, q: 0.6, vol: 0.25 });
  }, { gain: 0.75, rev: 0.4, duck: 0.35 }),
  boss_death: R(3.2, (ac, o) => {
    const d = drive(ac, o, 16);
    for (let i = 0; i < 6; i++) noise(ac, d, { t: i * 0.22, dur: 0.6, type: 'lowpass', f0: 6000, f1: 120, vol: 0.45 });
    noise(ac, d, { t: 1.4, dur: 1.8, type: 'lowpass', f0: 9000, f1: 60, vol: 0.85 });
    tone(ac, o, { type: 'sine', t: 1.4, f0: 70, f1: 20, dur: 1.7, vol: 1 });
    tone(ac, o, { type: 'sawtooth', t: 0, f0: 80, f1: 800, dur: 1.35, vol: 0.12, pcurve: 'lin' });
    fm(ac, o, { t: 1.45, f: 180, ratio: 1.41, index: 600, dur: 1.6, vol: 0.2, idxDecay: 1.2 });
  }, { gain: 0.8, rev: 0.6, duck: 0.6 }),

  // ------------------------------------------------ player
  dash: R(0.25, (ac, o) => {
    noise(ac, o, { dur: 0.22, type: 'bandpass', f0: 700, f1: 3800, q: 2.5, vol: 0.55, a: 0.02 });
    tone(ac, o, { type: 'sine', f0: 300, f1: 700, dur: 0.12, vol: 0.12 });
  }, { gain: 0.45, rev: 0.1 }),
  hurt: R(0.55, (ac, o) => {
    const d = drive(ac, o, 20);
    tone(ac, d, { type: 'sawtooth', f0: 900, f1: 60, dur: 0.45, vol: 0.35 });
    tone(ac, d, { type: 'square', f0: 466, f1: 40, dur: 0.4, vol: 0.2 });
    noise(ac, d, { dur: 0.3, type: 'lowpass', f0: 3000, f1: 200, vol: 0.5 });
  }, { gain: 0.7, rev: 0.25, duck: 0.5 }),
  shield_break: R(0.6, (ac, o) => {
    fm(ac, o, { f: 1800, ratio: 1.5, index: 2000, dur: 0.5, vol: 0.25 });
    noise(ac, o, { dur: 0.4, type: 'highpass', f0: 3000, f1: 8000, vol: 0.3 });
  }, { gain: 0.55, rev: 0.4 }),
  death: R(2.2, (ac, o) => {
    const d = drive(ac, o, 12);
    tone(ac, d, { type: 'sawtooth', f0: 600, f1: 30, dur: 1.6, vol: 0.3 });
    noise(ac, d, { dur: 1.8, type: 'lowpass', f0: 6000, f1: 60, vol: 0.7 });
    tone(ac, o, { type: 'sine', f0: 80, f1: 20, dur: 1.9, vol: 0.9 });
  }, { gain: 0.8, rev: 0.6, duck: 0.8 }),
  special_ready: R(0.6, (ac, o) => {
    [0, 0.06, 0.12, 0.18].forEach((t, i) => tone(ac, o, { type: 'square', t, f0: [523, 659, 784, 1047][i], dur: 0.25, vol: 0.09 }));
    fm(ac, o, { t: 0.18, f: 2093, ratio: 3, index: 300, dur: 0.4, vol: 0.08 });
  }, { gain: 0.5, rev: 0.35 }),
  special_nova: R(1.4, (ac, o) => {
    const d = drive(ac, o, 6);
    tone(ac, d, { type: 'sine', f0: 60, f1: 30, dur: 1.0, vol: 1 });
    noise(ac, d, { dur: 1.2, type: 'bandpass', f0: 200, f1: 6000, q: 0.8, vol: 0.5, curve: 'lin' });
    tone(ac, o, { type: 'sawtooth', f0: 110, f1: 1760, dur: 0.5, vol: 0.12 });
    fm(ac, o, { t: 0.05, f: 660, ratio: 2, index: 800, dur: 1.2, vol: 0.18, idxDecay: 0.8 });
  }, { gain: 0.75, rev: 0.6, duck: 0.5 }),
  special_ram: R(0.9, (ac, o) => {
    tone(ac, o, { type: 'sawtooth', f0: 80, f1: 160, dur: 0.8, vol: 0.3, pcurve: 'lin' });
    noise(ac, o, { dur: 0.8, type: 'bandpass', f0: 400, f1: 1800, q: 3, vol: 0.4 });
    tone(ac, o, { type: 'sine', f0: 100, f1: 40, dur: 0.3, vol: 0.8 });
  }, { gain: 0.65, rev: 0.4, duck: 0.3 }),
  special_overcharge: R(1.0, (ac, o) => {
    tone(ac, o, { type: 'sawtooth', f0: 110, f1: 1760, dur: 0.7, vol: 0.18 });
    tone(ac, o, { type: 'square', f0: 220, f1: 3520, dur: 0.7, vol: 0.06 });
    fm(ac, o, { t: 0.6, f: 1760, ratio: 2, index: 500, dur: 0.4, vol: 0.15 });
  }, { gain: 0.6, rev: 0.5 }),
  special_swarm: R(0.9, (ac, o) => {
    for (let i = 0; i < 8; i++) noise(ac, o, { t: i * 0.05, dur: 0.2, type: 'bandpass', f0: 900 + i * 200, f1: 3500, q: 2, vol: 0.25 });
    tone(ac, o, { type: 'square', f0: 440, f1: 880, dur: 0.4, vol: 0.06 });
  }, { gain: 0.6, rev: 0.35 }),

  // ------------------------------------------------ pickups and rewards
  credit: R(0.12, (ac, o, v) => {
    tone(ac, o, { type: 'square', f0: 1568 + v * 100, dur: 0.05, vol: 0.08 });
    tone(ac, o, { type: 'sine', t: 0.035, f0: 2349 + v * 120, dur: 0.08, vol: 0.12 });
  }, { variants: 2, gain: 0.45, rev: 0.15 }),
  repair: R(0.5, (ac, o) => {
    [0, 0.08, 0.16].forEach((t, i) => tone(ac, o, { type: 'triangle', t, f0: [440, 554, 659][i], dur: 0.3, vol: 0.22 }));
    fm(ac, o, { t: 0.16, f: 1320, ratio: 2, index: 200, dur: 0.3, vol: 0.06 });
  }, { gain: 0.6, rev: 0.4 }),
  mod_pick: R(0.8, (ac, o) => {
    [0, 0.07, 0.14, 0.21, 0.28].forEach((t, i) => tone(ac, o, { type: 'square', t, f0: [659, 784, 988, 1319, 1568][i], dur: 0.18, vol: 0.07 }));
    fm(ac, o, { t: 0.28, f: 1976, ratio: 3, index: 400, dur: 0.5, vol: 0.1 });
  }, { gain: 0.55, rev: 0.45 }),
  node_clear: R(1.2, (ac, o) => {
    const n = [523, 659, 784, 1047, 784, 1047, 1319];
    n.forEach((f, i) => tone(ac, o, { type: i < 4 ? 'square' : 'triangle', t: i * 0.08, f0: f, dur: 0.3, vol: 0.08 }));
    fm(ac, o, { t: 0.5, f: 1047, ratio: 2, index: 300, dur: 0.7, vol: 0.12 });
  }, { gain: 0.6, rev: 0.5 }),
  levelup: R(0.9, (ac, o) => {
    [0, 0.06, 0.12, 0.18, 0.24].forEach((t, i) => tone(ac, o, { type: 'square', t, f0: [392, 523, 659, 784, 1047][i], dur: 0.2, vol: 0.08 }));
    tone(ac, o, { type: 'triangle', t: 0.3, f0: 1047, dur: 0.5, vol: 0.15 });
  }, { gain: 0.55, rev: 0.45 }),

  // ------------------------------------------------ enemies
  enemy_shot: R(0.12, (ac, o, v) => {
    tone(ac, lp(ac, o, 2600), { type: 'square', f0: 760 - v * 60, f1: 300, dur: 0.09, vol: 0.12 });
    noise(ac, o, { dur: 0.03, type: 'bandpass', f0: 1800, vol: 0.12 });
  }, { variants: 3, gain: 0.35, rev: 0.08 }),
  enemy_burst: R(0.25, (ac, o) => {
    tone(ac, lp(ac, o, 2000), { type: 'sawtooth', f0: 500, f1: 120, dur: 0.2, vol: 0.18 });
    noise(ac, o, { dur: 0.15, type: 'lowpass', f0: 3000, f1: 400, vol: 0.25 });
  }, { gain: 0.45, rev: 0.1 }),
  telegraph: R(0.55, (ac, o) => {
    tone(ac, o, { type: 'square', f0: 220, f1: 880, dur: 0.5, vol: 0.08, pcurve: 'lin', curve: 'lin' });
    tone(ac, o, { type: 'sine', f0: 440, f1: 1760, dur: 0.5, vol: 0.06, pcurve: 'lin', curve: 'lin' });
  }, { gain: 0.45, rev: 0.15 }),
  laser_warn: R(0.4, (ac, o) => {
    for (let i = 0; i < 3; i++) tone(ac, o, { type: 'square', t: i * 0.12, f0: 1760, dur: 0.06, vol: 0.06 });
  }, { gain: 0.4, rev: 0.1 }),
  laser_fire: R(0.6, (ac, o) => {
    const d = drive(ac, o, 8);
    tone(ac, d, { type: 'sawtooth', f0: 110, dur: 0.55, vol: 0.25, curve: 'lin' });
    tone(ac, d, { type: 'sawtooth', f0: 113, dur: 0.55, vol: 0.2, curve: 'lin' });
    noise(ac, o, { dur: 0.5, type: 'bandpass', f0: 2500, q: 1, vol: 0.2, curve: 'lin' });
  }, { gain: 0.5, rev: 0.2 }),
  dash_enemy: R(0.3, (ac, o) => {
    noise(ac, o, { dur: 0.28, type: 'bandpass', f0: 2500, f1: 500, q: 2, vol: 0.4 });
    tone(ac, o, { type: 'sawtooth', f0: 300, f1: 90, dur: 0.25, vol: 0.12 });
  }, { gain: 0.45, rev: 0.1 }),
  spawn: R(0.45, (ac, o) => {
    tone(ac, o, { type: 'sine', f0: 200, f1: 1200, dur: 0.4, vol: 0.12, a: 0.3, curve: 'lin' });
    noise(ac, o, { dur: 0.4, type: 'bandpass', f0: 800, f1: 5000, q: 3, vol: 0.12, a: 0.3, curve: 'lin' });
  }, { gain: 0.3, rev: 0.3 }),
  mine_arm: R(0.1, (ac, o) => { tone(ac, o, { type: 'square', f0: 1200, dur: 0.05, vol: 0.08 }); tone(ac, o, { type: 'square', t: 0.05, f0: 1600, dur: 0.04, vol: 0.08 }); }, { gain: 0.4 }),
  heal_beam: R(0.4, (ac, o) => { tone(ac, o, { type: 'sine', f0: 600, f1: 900, dur: 0.35, vol: 0.06, a: 0.05 }); }, { gain: 0.3, rev: 0.3 }),
  blink: R(0.3, (ac, o) => {
    tone(ac, o, { type: 'sine', f0: 2000, f1: 200, dur: 0.15, vol: 0.15 });
    tone(ac, o, { type: 'sine', t: 0.12, f0: 200, f1: 2400, dur: 0.15, vol: 0.12 });
  }, { gain: 0.4, rev: 0.25 }),
  boss_alarm: R(2.0, (ac, o) => {
    for (let i = 0; i < 3; i++) {
      tone(ac, o, { type: 'sawtooth', t: i * 0.6, f0: 330, f1: 660, dur: 0.28, vol: 0.12, pcurve: 'lin', curve: 'lin' });
      tone(ac, o, { type: 'sawtooth', t: i * 0.6 + 0.28, f0: 660, f1: 330, dur: 0.28, vol: 0.12, pcurve: 'lin', curve: 'lin' });
    }
    tone(ac, o, { type: 'sine', f0: 55, dur: 1.9, vol: 0.5, curve: 'lin' });
  }, { gain: 0.55, rev: 0.4 }),
  boss_roar: R(1.5, (ac, o) => {
    const d = drive(ac, lp(ac, o, 1800), 20);
    tone(ac, d, { type: 'sawtooth', f0: 70, f1: 45, dur: 1.3, vol: 0.4, a: 0.1 });
    tone(ac, d, { type: 'sawtooth', f0: 104, f1: 66, dur: 1.3, vol: 0.3, a: 0.1 });
    noise(ac, o, { dur: 1.3, type: 'bandpass', f0: 600, f1: 200, q: 1.5, vol: 0.3, a: 0.1 });
  }, { gain: 0.7, rev: 0.5, duck: 0.4 }),
  phase: R(1.0, (ac, o) => {
    const d = drive(ac, o, 10);
    tone(ac, d, { type: 'sine', f0: 50, f1: 30, dur: 0.8, vol: 1 });
    noise(ac, d, { dur: 0.9, type: 'lowpass', f0: 8000, f1: 100, vol: 0.5 });
    fm(ac, o, { f: 220, ratio: 1.41, index: 900, dur: 0.9, vol: 0.18, idxDecay: 0.6 });
  }, { gain: 0.7, rev: 0.5, duck: 0.4 }),
  bullet_clear: R(0.6, (ac, o) => {
    noise(ac, o, { dur: 0.5, type: 'highpass', f0: 2000, f1: 9000, vol: 0.3 });
    fm(ac, o, { f: 1400, ratio: 2.01, index: 600, dur: 0.5, vol: 0.12 });
  }, { gain: 0.5, rev: 0.4 }),
  warning: R(0.5, (ac, o) => { tone(ac, o, { type: 'square', f0: 880, dur: 0.12, vol: 0.1 }); tone(ac, o, { type: 'square', t: 0.18, f0: 880, dur: 0.12, vol: 0.1 }); }, { gain: 0.45 }),
  heartbeat: R(0.5, (ac, o) => { tone(ac, o, { type: 'sine', f0: 70, f1: 45, dur: 0.12, vol: 0.8 }); tone(ac, o, { type: 'sine', t: 0.18, f0: 60, f1: 40, dur: 0.15, vol: 0.6 }); }, { gain: 0.5, rev: 0 }),

  // ------------------------------------------------ UI
  ui_move: R(0.05, (ac, o) => tone(ac, o, { type: 'square', f0: 1320, dur: 0.03, vol: 0.06 }), { gain: 0.4, rev: 0.02 }),
  ui_select: R(0.18, (ac, o) => { tone(ac, o, { type: 'square', f0: 880, dur: 0.06, vol: 0.08 }); tone(ac, o, { type: 'square', t: 0.06, f0: 1320, dur: 0.1, vol: 0.08 }); }, { gain: 0.5, rev: 0.1 }),
  ui_back: R(0.15, (ac, o) => { tone(ac, o, { type: 'square', f0: 660, dur: 0.05, vol: 0.07 }); tone(ac, o, { type: 'square', t: 0.05, f0: 440, dur: 0.08, vol: 0.07 }); }, { gain: 0.45, rev: 0.05 }),
  ui_deny: R(0.2, (ac, o) => { tone(ac, o, { type: 'sawtooth', f0: 150, dur: 0.16, vol: 0.12 }); tone(ac, o, { type: 'sawtooth', f0: 158, dur: 0.16, vol: 0.12 }); }, { gain: 0.45 }),
  ui_buy: R(0.35, (ac, o) => {
    tone(ac, o, { type: 'square', f0: 1175, dur: 0.06, vol: 0.07 }); tone(ac, o, { type: 'square', t: 0.06, f0: 1568, dur: 0.2, vol: 0.07 });
    fm(ac, o, { t: 0.06, f: 3136, ratio: 2, index: 300, dur: 0.25, vol: 0.05 });
  }, { gain: 0.5, rev: 0.25 }),
  type: R(0.03, (ac, o, v) => tone(ac, o, { type: 'square', f0: 1800 + v * 300, dur: 0.018, vol: 0.04 }), { variants: 3, gain: 0.35, rev: 0 }),
  whoosh: R(0.5, (ac, o) => noise(ac, o, { dur: 0.45, type: 'bandpass', f0: 300, f1: 3000, q: 1.2, vol: 0.3, a: 0.15, curve: 'lin' }), { gain: 0.4, rev: 0.3 }),
};
