// Audio engine: buses (master -> limiter, music, sfx, a shared space reverb), sound effects
// pre-rendered into buffers at boot from synth recipes (sfx.js), with per-sound voice limits,
// pitch variation, stereo position and music ducking.
import { RECIPES } from './sfx.js';

export const audio = {
  ctx: null, master: null, music: null, sfx: null, reverb: null, duck: null,
  buffers: {}, ready: false, vol: { master: 0.8, music: 0.7, sfx: 0.8 },
  muted: false,
};
const last = {}; // id -> last play time
const live = {}; // id -> count playing
const LIMITS = {
  shot_pulse: [0.05, 3], shot_drone: [0.06, 2], shot_scatter: [0.08, 2], shot_rail: [0.1, 2],
  hit: [0.03, 4], hit_armor: [0.06, 2], kill_small: [0.035, 5], kill_mid: [0.06, 3], kill_big: [0.12, 2],
  enemy_shot: [0.07, 3], credit: [0.03, 4], spawn: [0.08, 3], mine_arm: [0.1, 2], telegraph: [0.12, 2],
};

export function initAudio() {
  if (audio.ctx) { if (audio.ctx.state === 'suspended') audio.ctx.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  const ctx = (audio.ctx = new AC({ latencyHint: 'interactive' }));
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10; limiter.knee.value = 6; limiter.ratio.value = 12; limiter.attack.value = 0.002; limiter.release.value = 0.15;
  audio.master = ctx.createGain();
  audio.master.connect(limiter).connect(ctx.destination);
  audio.duck = ctx.createGain();
  audio.duck.connect(audio.master);
  audio.music = ctx.createGain(); audio.music.connect(audio.duck);
  audio.sfx = ctx.createGain(); audio.sfx.connect(audio.master);
  // shared reverb: a generated decaying-noise impulse (space, not a room)
  audio.reverb = ctx.createConvolver();
  audio.reverb.buffer = impulse(ctx, 2.4, 2.6);
  const rvOut = ctx.createGain(); rvOut.gain.value = 0.5;
  audio.reverb.connect(rvOut).connect(audio.master);
  applyVolumes();
  renderAll();
}

function impulse(ctx, secs, decay) {
  const len = Math.floor(ctx.sampleRate * secs), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    let seed = 1234 + c * 77;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      d[i] = ((seed / 2147483647) * 2 - 1) * Math.pow(1 - i / len, decay);
    }
  }
  return b;
}

export function applyVolumes(v) {
  if (v) Object.assign(audio.vol, v);
  if (!audio.ctx) return;
  const t = audio.ctx.currentTime;
  audio.master.gain.setTargetAtTime(audio.muted ? 0 : audio.vol.master, t, 0.03);
  audio.music.gain.setTargetAtTime(audio.vol.music * 0.55, t, 0.03);
  audio.sfx.gain.setTargetAtTime(audio.vol.sfx * 0.9, t, 0.03);
}

async function renderAll() {
  const sr = 44100;
  for (const [id, r] of Object.entries(RECIPES)) {
    const variants = r.variants ?? 1, list = [];
    for (let v = 0; v < variants; v++) {
      const len = Math.ceil((r.dur + 0.05) * sr);
      const oc = new OfflineAudioContext(1, len, sr);
      try { r.make(oc, oc.destination, v); list.push(await oc.startRendering()); } catch (e) { console.warn('sfx', id, e); }
    }
    audio.buffers[id] = list;
  }
  audio.ready = true;
}

// play a sound. o: { vol, pitch (rate multiplier), pan (-1..1), rev (reverb send 0..1), jitter }
export function sfx(id, o = {}) {
  const ctx = audio.ctx;
  if (!ctx || !audio.ready || ctx.state !== 'running') return;
  const list = audio.buffers[id];
  if (!list || !list.length) return;
  const now = ctx.currentTime, lim = LIMITS[id];
  if (lim) {
    if (now - (last[id] ?? -1) < lim[0]) return;
    if ((live[id] ?? 0) >= lim[1]) return;
  }
  last[id] = now;
  const src = ctx.createBufferSource();
  src.buffer = list[Math.floor(Math.random() * list.length)];
  const j = o.jitter ?? 0.05;
  src.playbackRate.value = (o.pitch ?? 1) * (1 + (Math.random() * 2 - 1) * j);
  const g = ctx.createGain(); g.gain.value = (o.vol ?? 1) * (RECIPES[id].gain ?? 1);
  let node = src.connect(g);
  if (o.pan && ctx.createStereoPanner) { const p = ctx.createStereoPanner(); p.pan.value = Math.max(-1, Math.min(1, o.pan)); node = node.connect(p); }
  node.connect(audio.sfx);
  const rv = o.rev ?? RECIPES[id].rev ?? 0.15;
  if (rv > 0) { const s = ctx.createGain(); s.gain.value = rv; node.connect(s).connect(audio.reverb); }
  live[id] = (live[id] ?? 0) + 1;
  src.onended = () => { live[id]--; };
  src.start();
  if (RECIPES[id].duck) duckMusic(RECIPES[id].duck);
}

export function duckMusic(amount = 0.5, hold = 0.25) {
  if (!audio.ctx) return;
  const g = audio.duck.gain, t = audio.ctx.currentTime;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(1 - amount, t + 0.02);
  g.setTargetAtTime(1, t + hold, 0.3);
}
