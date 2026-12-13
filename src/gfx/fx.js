// Visual effects: pixel particles (sparks, debris, smoke, rings, flashes, text) plus the
// translation of simulation events into effects, sounds and camera kicks.
import { fb, pset, rect, disc, ring, line, thickLine, glow, lightPx } from './fb.js';
import { C, RAMP } from './palette.js';
import { text } from './font.js';
import { vr, vpick } from '../core/rng.js';
import { TAU } from '../core/math.js';

export const parts = [];
const MAX = 2600;
function add(p) { if (parts.length < MAX) parts.push(p); return p; }

const rampOf = (name) => RAMP[name] ?? RAMP.hot;
const colAt = (ramp, k) => ramp[Math.max(0, Math.min(ramp.length - 1, Math.floor(k * ramp.length)))];

export function spark(x, y, a, sp, life, ramp = 'fire', o = {}) {
  return add({ t: 'spark', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, life, max: life, ramp: rampOf(ramp), drag: o.drag ?? 3, len: o.len ?? 1, light: o.light ?? 0.5 });
}
export function dot(x, y, vx, vy, life, ramp = 'fire', size = 1, o = {}) {
  return add({ t: 'dot', x, y, vx, vy, life, max: life, ramp: rampOf(ramp), size, drag: o.drag ?? 2, light: o.light ?? 0.4, grow: o.grow ?? 0 });
}
export function smoke(x, y, vx, vy, life, r, col = C.N) {
  return add({ t: 'smoke', x, y, vx, vy, life, max: life, r, col, drag: 2 });
}
export function ringFx(x, y, r0, r1, life, ramp = 'hot', thick = 1, o = {}) {
  return add({ t: 'ring', x, y, r0, r1, life, max: life, ramp: rampOf(ramp), thick, light: o.light ?? 0.6, ease: o.ease ?? 3 });
}
export function flash(x, y, r, life, ramp = 'fire') { return add({ t: 'flash', x, y, r, life, max: life, ramp: rampOf(ramp) }); }
export function floatText(x, y, txt, col = C.w, o = {}) { return add({ t: 'text', x, y, vy: o.vy ?? -26, txt, col, life: o.life ?? 0.9, max: o.life ?? 0.9, big: !!o.big }); }
export function beam(segs, life, ramp = 'cyan', w = 3) { return add({ t: 'beam', segs, life, max: life, ramp: rampOf(ramp), w }); }
export function arcFx(x1, y1, x2, y2, life = 0.16, ramp = 'violet') { return add({ t: 'arc', x1, y1, x2, y2, life, max: life, ramp: rampOf(ramp) }); }
export function ghost(img, x, y, rot, col, life = 0.25) { return add({ t: 'ghost', img, x, y, rot, col, life, max: life }); }
export function lightPool(x, y, r, col, k, life) { return add({ t: 'light', x, y, r, col, k, life, max: life }); }

export function updateParts(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts[i] = parts[parts.length - 1]; parts.pop(); continue; }
    if (p.vx !== undefined) {
      const d = Math.max(0, 1 - (p.drag ?? 0) * dt);
      p.vx *= d; p.vy *= d;
      p.px = p.x; p.py = p.y;
      p.x += p.vx * dt; p.y += p.vy * dt;
    } else if (p.t === 'text') p.y += p.vy * dt;
  }
}

// draw particles; `layer` 'under' draws smoke and lights, 'over' the rest
export function drawParts(layer, sprFn) {
  for (const p of parts) {
    const k = p.life / p.max, age = 1 - k;
    if (layer === 'under') {
      if (p.t === 'smoke') disc(p.x, p.y, p.r * (0.6 + age * 0.8), p.col, k * 0.7);
      else if (p.t === 'light') glow(p.x, p.y, p.r, p.col, p.k * k);
      continue;
    }
    switch (p.t) {
      case 'spark': {
        const c = colAt(p.ramp, k);
        const sp = Math.hypot(p.vx, p.vy), n = Math.min(4, Math.max(1, Math.round(sp / 90) * p.len));
        for (let j = 0; j < n; j++) pset(p.x - (p.vx / sp) * j, p.y - (p.vy / sp) * j, j === 0 ? c : colAt(p.ramp, k * 0.6));
        if (p.light) lightPx(p.x, p.y, c, p.light * k);
        break;
      }
      case 'dot': {
        const c = colAt(p.ramp, k), s = Math.max(1, Math.round(p.size * (1 + p.grow * age)));
        rect(p.x - (s >> 1), p.y - (s >> 1), s, s, c);
        if (p.light) lightPx(p.x, p.y, c, p.light * k);
        break;
      }
      case 'ring': {
        const e = 1 - Math.pow(k, p.ease), r = p.r0 + (p.r1 - p.r0) * e, c = colAt(p.ramp, k);
        ring(p.x, p.y, r, c, Math.max(1, Math.round(p.thick * (0.4 + k * 0.6))), k > 0.3 ? 1 : k / 0.3 + 0.1);
        if (p.light && r < 90) glow(p.x, p.y, Math.min(60, r + 6), c, p.light * k * 0.25);
        break;
      }
      case 'flash': {
        const r = p.r * (0.5 + k * 0.5);
        disc(p.x, p.y, r + 1, colAt(p.ramp, k * 0.7));
        disc(p.x, p.y, r * 0.7, k > 0.5 ? C.w : colAt(p.ramp, 1));
        glow(p.x, p.y, Math.round(r * 2.5 + 4), colAt(p.ramp, k), 0.7 * k);
        break;
      }
      case 'text': {
        const a = k > 0.3 ? 1 : k / 0.3;
        text(p.txt, Math.round(p.x), Math.round(p.y), { color: p.col, align: 'c', shadow: C.k, alpha: a, font: p.big ? 'big' : 'small' });
        break;
      }
      case 'beam': {
        const w = Math.max(1, Math.round(p.w * k));
        for (const [x1, y1, x2, y2] of p.segs) {
          if (w > 1) thickLine(x1, y1, x2, y2, w + 1, colAt(p.ramp, k * 0.7));
          thickLine(x1, y1, x2, y2, Math.max(1, w - 1), k > 0.5 ? C.w : colAt(p.ramp, 1));
          const n = Math.max(1, Math.floor(Math.hypot(x2 - x1, y2 - y1) / 10));
          for (let j = 0; j <= n; j++) glow(x1 + ((x2 - x1) * j) / n, y1 + ((y2 - y1) * j) / n, 6, colAt(p.ramp, 1), 0.25 * k);
        }
        break;
      }
      case 'arc': {
        const n = 6, c = colAt(p.ramp, k);
        let lx = p.x1, ly = p.y1;
        for (let j = 1; j <= n; j++) {
          const t = j / n, nx = p.x1 + (p.x2 - p.x1) * t + (j < n ? vr(-5, 5) : 0), ny = p.y1 + (p.y2 - p.y1) * t + (j < n ? vr(-5, 5) : 0);
          line(lx, ly, nx, ny, j % 2 ? C.w : c);
          glow(nx, ny, 5, c, 0.3);
          lx = nx; ly = ny;
        }
        break;
      }
      case 'ghost': sprFn?.(p.img, p.x, p.y, p.rot, { solid: p.col, alpha: k * 0.6 }); break;
    }
  }
}

// ------------------------------------------------------------ composite effects
const SECTOR_RAMP = { 1: 'rust', 2: 'violet', 3: 'grey', 4: 'hot', 0: 'rust' };
export function explosion(x, y, size = 1, sector = 1, o = {}) {
  const s = size;
  flash(x, y, 1 + s * 3, 0.08 + s * 0.04, o.col ?? 'fire');
  ringFx(x, y, 2, 10 + s * 12, 0.28 + s * 0.08, o.col ?? 'fire', s >= 2 ? 2 : 1);
  if (s >= 2) ringFx(x, y, 2, 18 + s * 16, 0.5 + s * 0.1, 'hot', 1, { ease: 2 });
  const n = 8 + s * 10;
  for (let i = 0; i < n; i++) spark(x, y, vr(0, TAU), vr(60, 160 + s * 60), vr(0.15, 0.4 + s * 0.1), o.col ?? 'fire', { drag: 4 });
  const debris = SECTOR_RAMP[sector] ?? 'grey';
  for (let i = 0; i < 4 + s * 5; i++) { const a = vr(0, TAU), sp = vr(20, 90 + s * 30); dot(x, y, Math.cos(a) * sp, Math.sin(a) * sp, vr(0.4, 0.9 + s * 0.3), debris, vr(1, 2.4), { drag: 2.5, light: 0 }); }
  for (let i = 0; i < 2 + s * 3; i++) smoke(x + vr(-4, 4) * s, y + vr(-4, 4) * s, vr(-15, 15), vr(-15, 15), vr(0.5, 1.0 + s * 0.3), vr(2, 3 + s * 2), vpick([C.K, C.n, C.N]));
  lightPool(x, y, 16 + s * 14, C.y, 0.9, 0.25 + s * 0.08);
}
export function hitSpark(x, y, a, crit, boss) {
  const n = crit ? 6 : 3;
  for (let i = 0; i < n; i++) spark(x, y, a + Math.PI + vr(-0.9, 0.9), vr(60, 140), vr(0.08, 0.2), crit ? 'gold' : 'fire', { drag: 6 });
  if (boss || crit) flash(x, y, crit ? 4 : 2, 0.06, crit ? 'gold' : 'fire');
  else dot(x, y, 0, 0, 0.05, 'fire', 2, { light: 0.6 });
}
export function sparkBurst(x, y, a, n = 4, ramp = 'fire') {
  for (let i = 0; i < n; i++) spark(x, y, a + vr(-0.8, 0.8), vr(50, 130), vr(0.1, 0.25), ramp, { drag: 5 });
}
export function clearParts() { parts.length = 0; }
export { fb };
