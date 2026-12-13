// Music: a small synth band (bass, pluck, lead, pad, bell, drum kit) driven by a lookahead
// step sequencer. Songs are chord charts plus hand-written melodies; parts fade in and out on
// bar lines as the combat intensity (0..1) rises and falls, so a fight builds without a cut.
import { audio } from './audio.js';

const NOTE = { C: 0, 'C#': 1, Db: 1, D: 2, 'D#': 3, Eb: 3, E: 4, F: 5, 'F#': 6, Gb: 6, G: 7, 'G#': 8, Ab: 8, A: 9, 'A#': 10, Bb: 10, B: 11 };
const midiOf = (n) => { const m = /^([A-G][#b]?)(-?\d)$/.exec(n); return m ? NOTE[m[1]] + (+m[2] + 1) * 12 : null; };
const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
const QUAL = { '': [0, 4, 7], m: [0, 3, 7], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], dim: [0, 3, 6], sus2: [0, 2, 7], sus4: [0, 5, 7], 5: [0, 7, 12] };
function chordOf(name) {
  const m = /^([A-G][#b]?)(.*)$/.exec(name);
  return { root: NOTE[m[1]], tones: QUAL[m[2]] ?? QUAL[''] };
}
const bars = (s) => s.split('|').flatMap((x) => x.trim().split(/\s+/));
const steps = (s) => s.trim().split(/\s+/);

// ---------------------------------------------------------------- songs
const D_4 = { k: 'x...x...x...x...', s: '....x.......x...', h: '..x...x...x...x.' };
export const SONGS = {
  title: {
    bpm: 96, chords: bars('Am F C G | Am F G E'),
    parts: [
      { inst: 'pad', min: 0, vol: 0.5 },
      { inst: 'pluck', arp: '0.1.2.1.0.1.2.3.', oct: 4, min: 0, vol: 0.45, delay: 0.35 },
      { inst: 'bass', pat: 'x.......x...x...', oct: 2, min: 0.2, vol: 0.55 },
      { inst: 'drums', kit: { k: 'x.....x...x.....', s: '....x.......x...', h: '..x...x...x...x.' }, min: 0.4, vol: 0.5 },
      { inst: 'lead', min: 0.3, vol: 0.42, delay: 0.3, mel: [
        'E5 - - - - - D5 - C5 - - - D5 - E5 -', 'A5 - - - - - G5 - F5 - - - E5 - - -',
        'G5 - - - - - E5 - C5 - - - D5 - E5 -', 'D5 - - - - - - - . . B4 - C5 - D5 -',
        'E5 - - - - - D5 - C5 - - - D5 - E5 -', 'A5 - - - - - C6 - B5 - - - A5 - - -',
        'B5 - - - - - A5 - G5 - - - F5 - - -', 'G#5 - - - - - - - - - - - . . . .'] },
    ],
  },
  sector1: {
    bpm: 128, chords: bars('Em Em C D | Em Em C B'),
    parts: [
      { inst: 'bass', pat: 'x.xx.xx.x.xx.xo.', oct: 2, min: 0, vol: 0.62 },
      { inst: 'drums', kit: { k: 'x...x...x...x...', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.' }, fill: { k: 'x...x...x.x.x.xx', s: '....x...x.xxxxxx', h: 'x.x.x.x.x.x.....' }, min: 0.12, vol: 0.62 },
      { inst: 'pad', min: 0.25, vol: 0.3 },
      { inst: 'pluck', arp: '0.2.1.2.0.2.3.2.', oct: 4, min: 0.35, vol: 0.38, delay: 0.25 },
      { inst: 'lead', min: 0.6, vol: 0.4, delay: 0.25, mel: [
        'B4 - - E5 - - G5 - F#5 - E5 - D5 - E5 -', 'B4 - - - - - - - . . . . E5 F#5 G5 A5',
        'G5 - - E5 - - C5 - D5 - E5 - G5 - - -', 'F#5 - - - D5 - - - A4 - - - D5 - F#5 -',
        'E5 - - B4 - - E5 - G5 - - - B5 - A5 -', 'G5 - - - - - E5 - - - - - . . . .',
        'C6 - - B5 - - G5 - E5 - - - G5 - - -', 'F#5 - - - D#5 - - - B4 - - - F#5 - - -'] },
    ],
  },
  sector2: {
    bpm: 112, chords: bars('Dm7 G Dm7 G | Bbmaj7 C Dm7 Am'),
    parts: [
      { inst: 'pad', min: 0, vol: 0.45 },
      { inst: 'bell', arp: '0.1.2.3.2.1.0.2.', oct: 4, min: 0, vol: 0.32, delay: 0.45 },
      { inst: 'bass', pat: 'x.......x..x....', oct: 2, min: 0.18, vol: 0.6 },
      { inst: 'drums', kit: { k: 'x.........x.....', s: '........x.......', h: '..x...x...x...x.' }, fill: { k: 'x.........x...x.', s: '........x...x.xx', h: '..x...x...x.....' }, min: 0.3, vol: 0.55 },
      { inst: 'drums', kit: { h: 'xxxxxxxxxxxxxxxx' }, min: 0.65, vol: 0.25 },
      { inst: 'lead', min: 0.55, vol: 0.38, delay: 0.4, mel: [
        'A5 - - - - - - - C6 - - - A5 - G5 -', 'B5 - - - - - - - - - - - . . . .',
        'F5 - - - - - G5 - A5 - - - C6 - D6 -', 'B5 - - - A5 - - - G5 - - - - - - -',
        'D6 - - - - - C6 - A5 - - - F5 - - -', 'E5 - - - G5 - - - C6 - - - - - - -',
        'D6 - - - C6 - - - A5 - - - F5 - - -', 'E5 - - - - - - - - - - - . . . .'] },
    ],
  },
  sector3: {
    bpm: 136, chords: bars('C#m C#m D D | C#m C#m Bm D'),
    parts: [
      { inst: 'bass', pat: 'x.x.xxx.x.x.xox.', oct: 2, min: 0, vol: 0.62, drive: true },
      { inst: 'drums', kit: { k: 'x..x..x.x..x..x.', s: '....x.......x...', h: 'x.xxx.xxx.xxx.xx' }, fill: { k: 'x..x..x.x.x.x.xx', s: '....x.......xxxx', h: 'x.xxx.xxx.......' }, min: 0.12, vol: 0.62 },
      { inst: 'pad', min: 0.2, vol: 0.32 },
      { inst: 'pluck', arp: '0..2..1.0..3..2.', oct: 3, min: 0.35, vol: 0.42, delay: 0.2 },
      { inst: 'lead', min: 0.6, vol: 0.4, delay: 0.25, mel: [
        'C#5 - - - D5 - - - E5 - - - D5 - C#5 -', 'G#4 - - - - - - - . . . . . . . .',
        'A4 - - - D5 - - - F#5 - - - E5 - D5 -', 'C#5 - - - - - - - D5 - - - - - - -',
        'E5 - - - G#5 - - - C#6 - - - B5 - G#5 -', 'A5 - - - G#5 - - - E5 - - - - - - -',
        'F#5 - - - D5 - - - B4 - - - D5 - F#5 -', 'A5 - - - - - - - G#5 - - - - - - -'] },
    ],
  },
  boss: {
    bpm: 150, chords: bars('Am Am Bb Bb | Am Am Eb E'),
    parts: [
      { inst: 'bass', oct: 1, min: 0, vol: 0.66, drive: true, mel: [
        'A1 A1 A2 A1 A1 A2 A1 G2 A1 A1 A2 A1 D#2 - E2 -', 'A1 A1 A2 A1 A1 A2 A1 G2 A1 A1 A2 A1 C2 - B1 -',
        'A#1 A#1 A#2 A#1 A#1 A#2 A#1 G#2 A#1 A#1 A#2 A#1 E2 - F2 -', 'A#1 A#1 A#2 A#1 A#1 A#2 A#1 G#2 A#1 A#1 A#2 A#1 D2 - C2 -',
        'A1 A1 A2 A1 A1 A2 A1 G2 A1 A1 A2 A1 D#2 - E2 -', 'A1 A1 A2 A1 A1 A2 A1 G2 A1 A1 A2 A1 C2 - B1 -',
        'D#2 D#2 D#3 D#2 D#2 D#3 D#2 C#3 D#2 D#2 D#3 D#2 A#2 - A2 -', 'E2 E2 E3 E2 E2 E3 E2 D3 E2 E2 E3 E2 G#2 - B2 -'] },
      { inst: 'drums', kit: { k: 'x.x.x.x.x.x.x.x.', s: '....x.......x...', h: 'xxxxxxxxxxxxxxxx', c: '....x.......x...' }, fill: { k: 'x.x.x.x.x.xxx.xx', s: '....x...x.x.xxxx', h: 'xxxxxxxxxxxx....', c: '....x.......x...' }, min: 0, vol: 0.62 },
      { inst: 'pad', min: 0, vol: 0.28 },
      { inst: 'pluck', arp: '0123012301230123', oct: 4, min: 0.3, vol: 0.3, delay: 0.15 },
      { inst: 'lead', min: 0, vol: 0.4, delay: 0.2, mel: [
        'A5 - . A5 C6 - . A5 D#6 - E6 - . . C6 -', 'A5 - . A5 C6 - . E6 - - D#6 - D6 - C6 -',
        'A#5 - . A#5 D6 - . A#5 E6 - F6 - . . D6 -', 'A#5 - . A#5 D6 - . F6 - - E6 - D6 - A#5 -',
        'A5 - . A5 C6 - . A5 D#6 - E6 - . . C6 -', 'A5 - . A5 C6 - . E6 - - G6 - - - - -',
        'G6 - - - F6 - - - D#6 - - - A#5 - - -', 'G#5 - - - B5 - - - E6 - - - D6 - B5 -'] },
    ],
  },
  final: {
    bpm: 160, chords: bars('F#m D A E | F#m D E C#'),
    parts: [
      { inst: 'bass', pat: 'x.xxx.xxx.xxx.xo', oct: 2, min: 0, vol: 0.62, drive: true },
      { inst: 'drums', kit: { k: 'x...x...x...x.x.', s: '....x.......x...', h: 'x.x.x.x.x.x.x.x.', o: '..x...x...x...x.' }, fill: { k: 'x...x...x.x.x.xx', s: '....x...x.xxxxxx', h: 'x.x.x.x.x.......' }, min: 0, vol: 0.62 },
      { inst: 'pad', min: 0, vol: 0.38 },
      { inst: 'pluck', arp: '0120312031203120', oct: 4, min: 0, vol: 0.3, delay: 0.15 },
      { inst: 'lead', min: 0, vol: 0.42, delay: 0.25, mel: [
        'C#6 - - - - - B5 - A5 - - - G#5 - A5 -', 'F#5 - - - - - - - D5 - E5 - F#5 - A5 -',
        'E6 - - - - - D6 - C#6 - - - B5 - C#6 -', 'B5 - - - - - - - G#5 - - - - - - -',
        'C#6 - - - - - E6 - F#6 - - - E6 - C#6 -', 'D6 - - - - - C#6 - B5 - - - A5 - - -',
        'G#5 - - - B5 - - - E6 - - - D6 - B5 -', 'C#6 - - - - - - - F5 - - - G#5 - - -'] },
    ],
  },
  map: {
    bpm: 84, chords: bars('Cmaj7 Em7 Fmaj7 G | Am7 Em7 Fmaj7 G'),
    parts: [
      { inst: 'pad', min: 0, vol: 0.5 },
      { inst: 'bell', arp: '0...2...1...3...', oct: 4, min: 0, vol: 0.3, delay: 0.5 },
      { inst: 'bass', pat: 'x...............', oct: 2, min: 0, vol: 0.4 },
      { inst: 'bell', min: 0, vol: 0.22, delay: 0.5, mel: [
        'E5 - - - - - - - G5 - - - - - - -', 'B5 - - - - - - - - - - - - - - -', 'A5 - - - - - - - C6 - - - - - - -', 'B5 - - - - - - - D6 - - - - - - -',
        'C6 - - - - - - - E6 - - - - - - -', 'D6 - - - - - - - B5 - - - - - - -', 'A5 - - - - - - - G5 - - - - - - -', 'D5 - - - - - - - - - - - - - - -'] },
    ],
  },
};
// one-shot stingers: [note, startStep, lenSteps] at 16 steps per bar
const STINGERS = {
  victory: { bpm: 132, inst: 'lead', notes: [['C5', 0, 2], ['E5', 2, 2], ['G5', 4, 2], ['C6', 6, 10], ['B5', 16, 2], ['C6', 18, 2], ['D6', 20, 2], ['E6', 22, 14]], chord: ['C4', 'E4', 'G4', 'C5'], chordAt: 22 },
  defeat: { bpm: 90, inst: 'lead', notes: [['E5', 0, 4], ['D#5', 4, 4], ['D5', 8, 4], ['C#5', 12, 12]], chord: ['A3', 'C4', 'E4'], chordAt: 12 },
  clear: { bpm: 140, inst: 'pluck', notes: [['E5', 0, 1], ['G5', 1, 1], ['B5', 2, 1], ['E6', 3, 6]], chord: ['E4', 'G4', 'B4'], chordAt: 3 },
};

// ---------------------------------------------------------------- instruments
let pulse25 = null, out = null, delay = null, delayFb = null, noiseB = null;
function setupBus() {
  const ctx = audio.ctx;
  out = ctx.createGain(); out.connect(audio.music);
  delay = ctx.createDelay(1.5); delayFb = ctx.createGain(); delayFb.gain.value = 0.38;
  const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2800;
  delay.connect(dl).connect(delayFb).connect(delay);
  const dOut = ctx.createGain(); dOut.gain.value = 0.55; dl.connect(dOut).connect(audio.music);
  const real = new Float32Array(64), imag = new Float32Array(64);
  for (let n = 1; n < 64; n++) imag[n] = (2 / (n * Math.PI)) * Math.sin(n * Math.PI * 0.25);
  pulse25 = ctx.createPeriodicWave(real, imag);
  const len = ctx.sampleRate; noiseB = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseB.getChannelData(0); for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
}
function env(g, t, a, peak, hold, rel) {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setValueAtTime(peak, t + a + hold);
  g.gain.exponentialRampToValueAtTime(0.0001, t + a + hold + rel);
}
function send(node, amt) { if (amt > 0) { const s = audio.ctx.createGain(); s.gain.value = amt; node.connect(s).connect(delay); } }

function play(inst, dest, t, m, dur, vol, o = {}) {
  const ctx = audio.ctx, f = hz(m);
  switch (inst) {
    case 'bass': {
      const a = ctx.createOscillator(), b = ctx.createOscillator(), lpf = ctx.createBiquadFilter(), g = ctx.createGain();
      a.type = 'sawtooth'; b.type = 'square'; a.frequency.value = f; b.frequency.value = f / 2;
      lpf.type = 'lowpass'; lpf.Q.value = o.drive ? 6 : 3;
      lpf.frequency.setValueAtTime(o.drive ? 1800 : 1100, t); lpf.frequency.exponentialRampToValueAtTime(220, t + Math.min(0.25, dur));
      const bg = ctx.createGain(); bg.gain.value = 0.5;
      a.connect(lpf); b.connect(bg).connect(lpf); lpf.connect(g).connect(dest);
      env(g, t, 0.004, vol * 0.5, Math.max(0, dur - 0.06), 0.08);
      a.start(t); b.start(t); a.stop(t + dur + 0.12); b.stop(t + dur + 0.12);
      break;
    }
    case 'pluck': {
      const a = ctx.createOscillator(), lpf = ctx.createBiquadFilter(), g = ctx.createGain();
      a.setPeriodicWave(pulse25); a.frequency.value = f;
      lpf.type = 'lowpass'; lpf.frequency.setValueAtTime(5000, t); lpf.frequency.exponentialRampToValueAtTime(700, t + 0.18);
      a.connect(lpf).connect(g).connect(dest); send(g, o.delay);
      env(g, t, 0.002, vol * 0.22, 0.01, Math.min(0.35, dur + 0.15));
      a.start(t); a.stop(t + 0.6);
      break;
    }
    case 'lead': {
      const a = ctx.createOscillator(), b = ctx.createOscillator(), lfo = ctx.createOscillator(), lg = ctx.createGain(), lpf = ctx.createBiquadFilter(), g = ctx.createGain();
      a.setPeriodicWave(pulse25); b.type = 'sawtooth'; a.frequency.value = f; b.frequency.value = f; b.detune.value = 7;
      lfo.frequency.value = 5.5; lg.gain.setValueAtTime(0, t); lg.gain.linearRampToValueAtTime(f * 0.012, t + 0.25);
      lfo.connect(lg); lg.connect(a.frequency); lg.connect(b.frequency);
      lpf.type = 'lowpass'; lpf.frequency.value = 3200; lpf.Q.value = 1;
      const bg = ctx.createGain(); bg.gain.value = 0.35;
      a.connect(lpf); b.connect(bg).connect(lpf); lpf.connect(g).connect(dest); send(g, o.delay);
      env(g, t, 0.01, vol * 0.2, Math.max(0, dur - 0.05), 0.12);
      for (const x of [a, b, lfo]) { x.start(t); x.stop(t + dur + 0.2); }
      break;
    }
    case 'bell': {
      const c = ctx.createOscillator(), md = ctx.createOscillator(), mg = ctx.createGain(), g = ctx.createGain();
      c.frequency.value = f; md.frequency.value = f * 3.5;
      mg.gain.setValueAtTime(f * 2.2, t); mg.gain.exponentialRampToValueAtTime(1, t + 0.5);
      md.connect(mg).connect(c.frequency); c.connect(g).connect(dest); send(g, o.delay);
      env(g, t, 0.002, vol * 0.25, 0, Math.max(0.6, dur + 0.4));
      c.start(t); md.start(t); c.stop(t + dur + 1.2); md.stop(t + dur + 1.2);
      break;
    }
    case 'pad': {
      const g = ctx.createGain(), lpf = ctx.createBiquadFilter();
      lpf.type = 'lowpass'; lpf.frequency.value = 900; lpf.Q.value = 0.5;
      lpf.connect(g).connect(dest);
      for (const mm of o.chord) for (const det of [-9, 9]) {
        const a = ctx.createOscillator(); a.type = 'sawtooth'; a.frequency.value = hz(mm); a.detune.value = det;
        a.connect(lpf); a.start(t); a.stop(t + dur + 1.0);
      }
      env(g, t, Math.min(0.5, dur * 0.3), vol * 0.07, Math.max(0, dur - 0.5), 0.8);
      break;
    }
  }
}
function drum(kind, dest, t, vol) {
  const ctx = audio.ctx;
  if (kind === 'k') {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.frequency.setValueAtTime(150, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    o.connect(g).connect(dest); env(g, t, 0.001, vol * 0.9, 0.02, 0.22); o.start(t); o.stop(t + 0.3);
    const c = ctx.createOscillator(), cg = ctx.createGain(); c.type = 'square'; c.frequency.value = 900;
    c.connect(cg).connect(dest); env(cg, t, 0.0005, vol * 0.08, 0, 0.012); c.start(t); c.stop(t + 0.03);
  } else if (kind === 's' || kind === 'c') {
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseB; f.type = kind === 'c' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 'c' ? 1400 : 1200; f.Q.value = kind === 'c' ? 1.5 : 0.7;
    n.connect(f).connect(g).connect(dest); env(g, t, 0.001, vol * (kind === 'c' ? 0.35 : 0.45), 0.01, kind === 'c' ? 0.12 : 0.16);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.25);
    if (kind === 's') { const o = ctx.createOscillator(), og = ctx.createGain(); o.type = 'triangle'; o.frequency.setValueAtTime(220, t); o.frequency.exponentialRampToValueAtTime(140, t + 0.08); o.connect(og).connect(dest); env(og, t, 0.001, vol * 0.3, 0, 0.09); o.start(t); o.stop(t + 0.12); }
  } else if (kind === 'h' || kind === 'o') {
    const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    n.buffer = noiseB; f.type = 'highpass'; f.frequency.value = 7000;
    n.connect(f).connect(g).connect(dest); env(g, t, 0.001, vol * (kind === 'o' ? 0.16 : 0.12), 0, kind === 'o' ? 0.18 : 0.04);
    n.start(t, Math.random() * 0.5); n.stop(t + 0.25);
  }
}

// ---------------------------------------------------------------- sequencer
const M = { song: null, id: null, step: 0, next: 0, timer: null, intensity: 0, target: 0, partGains: [], gain: null, stingerUntil: 0 };

export function setIntensity(v) { M.target = Math.max(0, Math.min(1, v)); }

export function playMusic(id, { intensity } = {}) {
  if (!audio.ctx) { M.pending = id; return; }
  if (!out) setupBus();
  if (intensity != null) { M.target = intensity; M.intensity = intensity; }
  if (M.id === id && M.song) return;
  const ctx = audio.ctx, now = ctx.currentTime;
  if (M.gain) { const g = M.gain; g.gain.cancelScheduledValues(now); g.gain.setValueAtTime(g.gain.value, now); g.gain.linearRampToValueAtTime(0, now + 0.9); setTimeout(() => g.disconnect(), 1500); }
  M.id = id; M.song = id ? SONGS[id] : null;
  if (!M.song) { M.gain = null; return; }
  M.gain = ctx.createGain(); M.gain.gain.setValueAtTime(0, now); M.gain.gain.linearRampToValueAtTime(1, now + 0.6); M.gain.connect(out);
  M.partGains = M.song.parts.map((p) => { const g = ctx.createGain(); g.gain.value = M.intensity >= p.min ? 1 : 0; g.connect(M.gain); return g; });
  M.step = 0; M.next = Math.max(now + 0.05, M.stingerUntil);
  delay.delayTime.setValueAtTime((60 / M.song.bpm) * 0.75, now);
  if (!M.timer) M.timer = setInterval(tick, 25);
}
export function stopMusic() { playMusic(null); }
export function currentSong() { return M.id; }

export function stinger(id) {
  if (!audio.ctx) return;
  if (!out) setupBus();
  const s = STINGERS[id], ctx = audio.ctx, t0 = ctx.currentTime + 0.05, st = 60 / s.bpm / 4;
  const g = ctx.createGain(); g.gain.value = 1; g.connect(out);
  let end = 0;
  for (const [n, at, len] of s.notes) { play(s.inst, g, t0 + at * st, midiOf(n), len * st, 0.9, { delay: 0.3 }); end = Math.max(end, at + len); }
  play('pad', g, t0 + s.chordAt * st, 0, (end - s.chordAt) * st + 0.5, 1.2, { chord: s.chord.map(midiOf) });
  M.stingerUntil = t0 + end * st;
  setTimeout(() => g.disconnect(), (end * st + 3) * 1000);
}

function tick() {
  const ctx = audio.ctx;
  if (!ctx || !M.song || ctx.state !== 'running') return;
  const song = M.song, st = 60 / song.bpm / 4;
  if (M.next < ctx.currentTime - 0.2) M.next = ctx.currentTime + 0.02; // tab was asleep: do not burst
  while (M.next < ctx.currentTime + 0.12) {
    const t = M.next, step = M.step, bar = Math.floor(step / 16), s = step % 16, nb = song.chords.length;
    const ch = chordOf(song.chords[bar % nb]);
    if (s === 0) {
      // ease intensity and gate parts on the bar line
      M.intensity += (M.target - M.intensity) * 0.6;
      song.parts.forEach((p, i) => {
        const on = M.intensity >= p.min - 0.001 ? 1 : 0;
        M.partGains[i].gain.setTargetAtTime(on, t, 0.25);
      });
    }
    song.parts.forEach((p, i) => {
      const dest = M.partGains[i];
      if (dest.gain.value < 0.01 && M.intensity < p.min) return;
      const vol = p.vol ?? 0.5;
      if (p.inst === 'drums') {
        const kit = p.fill && bar % 4 === 3 ? p.fill : p.kit;
        for (const [k, pat] of Object.entries(kit)) if (pat[s] === 'x') drum(k, dest, t, vol);
        return;
      }
      if (p.inst === 'pad') {
        if (s === 0) play('pad', dest, t, 0, st * 16, vol, { chord: ch.tones.map((x) => 48 + ((ch.root + x) % 12) + (ch.root + x >= 12 ? 0 : 0) + 12) });
        return;
      }
      if (p.mel) {
        const line = steps(p.mel[bar % p.mel.length]), tok = line[s];
        if (!tok || tok === '.' || tok === '-') return;
        let len = 1; while (line[s + len] === '-') len++;
        play(p.inst, dest, t, midiOf(tok), len * st, vol, { delay: p.delay, drive: p.drive });
        return;
      }
      if (p.arp) {
        const c = p.arp[s];
        if (c === '.' || c == null) return;
        const k = +c, tones = ch.tones, m = (p.oct + 1) * 12 + ch.root + (k >= tones.length ? 12 : tones[k]);
        play(p.inst, dest, t, m, st * 1.5, vol, { delay: p.delay });
        return;
      }
      if (p.pat) {
        const c = p.pat[s];
        if (c === '.' || c == null) return;
        let len = 1; while (p.pat[s + len] === '-') len++;
        const m = (p.oct + 1) * 12 + ch.root + (c === 'o' ? 12 : c === 'f' ? 7 : 0);
        play(p.inst, dest, t, m, len * st * 0.9, vol, { drive: p.drive });
      }
    });
    M.next += st;
    M.step = (M.step + 1) % (song.chords.length * 16);
  }
}

export function resumePending() { if (M.pending) { const p = M.pending; M.pending = null; playMusic(p); } }
