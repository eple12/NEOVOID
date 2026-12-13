// Sector backdrops, painted once into a buffer: value-noise nebulae quantised into dithered
// palette bands (no gradients), stars, and drifting props on a separate parallax layer.
import { BAYER, blit, fb } from './fb.js';
import { C } from './palette.js';
import { SPR, spr } from './sprites.js';
import { Rng } from '../core/rng.js';

function hash(x, y, s) { let h = (x * 374761393 + y * 668265263 + s * 1442695041) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
// periodic value noise: lattice coordinates wrap at (px, py) so the backdrop tiles seamlessly
const wrapI = (v, p) => ((v % p) + p) % p;
function vnoise(x, y, s, px, py) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const x0 = wrapI(xi, px), x1 = wrapI(xi + 1, px), y0 = wrapI(yi, py), y1 = wrapI(yi + 1, py);
  const a = hash(x0, y0, s), b = hash(x1, y0, s), c = hash(x0, y1, s), d = hash(x1, y1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
// x, y in lattice units of the first octave; px, py = that octave's period
function fbm(x, y, s, px, py, oct = 4) { let t = 0, amp = 0.5, f = 1; for (let i = 0; i < oct; i++) { t += vnoise(x * f, y * f, s + i * 17, px * f, py * f) * amp; f *= 2; amp *= 0.5; } return t; }

// ramps per sector: [base, band1, band2, band3, highlight]
const THEMES = {
  1: { bands: [C.k, C.K, C.n, C.N, C.o], scale: 0.006, thresh: [0.48, 0.57, 0.68, 0.81], stars: 220 },
  2: { bands: [C.k, C.K, C.n, C.v, C.V], scale: 0.005, thresh: [0.42, 0.52, 0.62, 0.74], stars: 160 },
  3: { bands: [C.k, C.k, C.K, C.n, C.r], scale: 0.007, thresh: [0.5, 0.58, 0.7, 0.8], stars: 60 },
  4: { bands: [C.k, C.K, C.v, C.r, C.R], scale: 0.004, thresh: [0.4, 0.55, 0.68, 0.8], stars: 40 },
  0: { bands: [C.k, C.K, C.n, C.a, C.b], scale: 0.005, thresh: [0.47, 0.58, 0.72, 0.84], stars: 260 }, // menus
};

const cache = new Map();
export function backdrop(sector, w, h, seed = 7) {
  const key = sector + ':' + w + 'x' + h + ':' + seed;
  if (cache.has(key)) return cache.get(key);
  const th = THEMES[sector] ?? THEMES[0], data = new Uint32Array(w * h), rng = new Rng(seed + sector * 101);
  const cx = Math.max(1, Math.round(w * th.scale)), cy = Math.max(1, Math.round(h * th.scale * 1.4));
  const rx = Math.max(1, Math.round(w * th.scale * 2.2)), ry = Math.max(1, Math.round(h * th.scale * 2.2));
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let n = fbm((x / w) * cx, (y / h) * cy, seed + sector, cx, cy);
    // ridged wisps
    n += (0.5 - Math.abs(fbm((x / w) * rx, (y / h) * ry, seed + 9, rx, ry) - 0.5)) * 0.25;
    const d = BAYER[(x & 3) | ((y & 3) << 2)] * 0.06 - 0.03;
    let band = 0;
    for (let i = 0; i < th.thresh.length; i++) if (n + d > th.thresh[i]) band = i + 1;
    data[y * w + x] = th.bands[Math.min(th.bands.length - 1, band)];
  }
  // stars: mostly single dim px, a few bright crosses
  for (let i = 0; i < th.stars * (w * h) / (640 * 400); i++) {
    const x = rng.int(0, w - 1), y = rng.int(0, h - 1), r = rng.next();
    const c = r < 0.7 ? C.m : r < 0.9 ? C.G : C.l;
    data[y * w + x] = c;
    if (r > 0.97 && x > 1 && y > 1 && x < w - 2 && y < h - 2) { data[y * w + x] = C.w; data[y * w + x - 1] = data[y * w + x + 1] = data[(y - 1) * w + x] = data[(y + 1) * w + x] = C.G; }
  }
  const img = { w, h, data };
  cache.set(key, img);
  return img;
}

// mid-layer props that drift past with parallax
export function makeProps(sector, w, h, seed = 3) {
  const rng = new Rng(seed + sector * 31), list = [];
  const kinds = sector === 1 ? ['rock_a', 'rock_b', 'rock_c', 'rock_c', 'wreck_a', 'wreck_b'] : sector === 2 ? ['rock_c', 'rock_a'] : sector === 3 ? ['shard_a', 'shard_b', 'shard_b'] : sector === 4 ? ['shard_a', 'shard_b'] : ['rock_c'];
  const n = sector === 1 ? 26 : sector === 3 ? 22 : 10;
  for (let i = 0; i < n; i++) list.push({ s: rng.pick(kinds), x: rng.range(0, w), y: rng.range(0, h), vx: rng.range(-3, 3), vy: rng.range(-2, 2), rot: rng.range(0, 6.28), vr: rng.range(-0.3, 0.3), par: rng.range(0.55, 0.8), dim: rng.next() < 0.5 });
  return list;
}
export function drawProps(props, camX, camY, W, H, dt) {
  for (const p of props) {
    p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt;
    const pw = W + 80, ph = H + 80;
    let sx = ((p.x - camX * p.par) % pw + pw) % pw - 40, sy = ((p.y - camY * p.par) % ph + ph) % ph - 40;
    spr(SPR[p.s], sx, sy, p.rot, p.dim ? { solid: C.n } : undefined);
  }
}

// blit the backdrop with parallax (tiles if the view is larger)
export function drawBackdrop(img, camX, camY, par = 0.35) {
  const ox = -Math.round(camX * par), oy = -Math.round(camY * par);
  const W = img.w, H = img.h;
  const x0 = ((ox % W) + W) % W - W, y0 = ((oy % H) + H) % H - H;
  for (let y = y0; y < fb.H; y += H) for (let x = x0; x < fb.W; x += W) blit(img, x, y);
}
