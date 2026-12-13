// The framebuffer: every pixel of the game is written here by hand, at the art resolution.
// No anti-aliasing exists anywhere; transparency is an ordered dither, and glow goes into a
// separate additive light buffer that present.js blurs into bloom.
//
// Colours are packed 0xAABBGGRR (ImageData byte order on little-endian machines).

export const BAYER = new Float32Array([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16));

export function hex(h) {
  if (typeof h === 'number') return h;
  let s = h.replace('#', '');
  if (s.length === 3) s = s[0] + s[0] + s[1] + s[1] + s[2] + s[2];
  const r = parseInt(s.slice(0, 2), 16), g = parseInt(s.slice(2, 4), 16), b = parseInt(s.slice(4, 6), 16);
  return (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
}
export const rOf = (c) => c & 255, gOf = (c) => (c >>> 8) & 255, bOf = (c) => (c >>> 16) & 255;
export const pack = (r, g, b) => (0xff000000 | (Math.min(255, b) << 16) | (Math.min(255, g) << 8) | Math.min(255, r)) >>> 0;
export function mixc(a, b, t) {
  return pack(Math.round(rOf(a) + (rOf(b) - rOf(a)) * t), Math.round(gOf(a) + (gOf(b) - gOf(a)) * t), Math.round(bOf(a) + (bOf(b) - bOf(a)) * t));
}

export const fb = {
  W: 0, H: 0, buf: null, light: null, img: null, limg: null,
  tx: 0, ty: 0, // translation applied to every primitive (camera)
  lightK: 1,
};

export function resizeFb(W, H) {
  fb.W = W; fb.H = H;
  fb.img = new ImageData(W, H);
  fb.buf = new Uint32Array(fb.img.data.buffer);
  fb.limg = new ImageData(W, H);
  fb.light = fb.limg.data;
}

export function clear(c) { fb.buf.fill(c); fb.light.fill(0); }

const dither = (x, y, a) => a >= 1 || (a > 0 && a > BAYER[(x & 3) | ((y & 3) << 2)]);

export function pset(x, y, c, a = 1) {
  x = Math.round(x + fb.tx); y = Math.round(y + fb.ty);
  if (x < 0 || y < 0 || x >= fb.W || y >= fb.H) return;
  if (a < 1 && !dither(x, y, a)) return;
  fb.buf[y * fb.W + x] = c;
}

export function rect(x, y, w, h, c, a = 1) {
  let x0 = Math.round(x + fb.tx), y0 = Math.round(y + fb.ty);
  let x1 = x0 + Math.round(w), y1 = y0 + Math.round(h);
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > fb.W) x1 = fb.W; if (y1 > fb.H) y1 = fb.H;
  const W = fb.W, B = fb.buf;
  if (a >= 1) { for (let yy = y0; yy < y1; yy++) B.fill(c, yy * W + x0, yy * W + x1); return; }
  if (a <= 0) return;
  for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) if (dither(xx, yy, a)) B[yy * W + xx] = c;
}

export function frame(x, y, w, h, c, a = 1) {
  rect(x, y, w, 1, c, a); rect(x, y + h - 1, w, 1, c, a);
  rect(x, y + 1, 1, h - 2, c, a); rect(x + w - 1, y + 1, 1, h - 2, c, a);
}

// darken everything under a rect toward black (UI panels over the game)
export function shadeRect(x, y, w, h, k) {
  let x0 = Math.round(x + fb.tx), y0 = Math.round(y + fb.ty), x1 = x0 + Math.round(w), y1 = y0 + Math.round(h);
  if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x1 > fb.W) x1 = fb.W; if (y1 > fb.H) y1 = fb.H;
  const B = fb.buf, W = fb.W, m = Math.round((1 - k) * 256);
  for (let yy = y0; yy < y1; yy++)
    for (let i = yy * W + x0, e = yy * W + x1; i < e; i++) {
      const c = B[i];
      B[i] = (0xff000000 | ((((c >>> 16) & 255) * m >> 8) << 16) | ((((c >>> 8) & 255) * m >> 8) << 8) | (((c & 255) * m) >> 8)) >>> 0;
    }
}

export function line(x0, y0, x1, y1, c, a = 1) {
  x0 = Math.round(x0); y0 = Math.round(y0); x1 = Math.round(x1); y1 = Math.round(y1);
  const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0), sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
  let err = dx + dy, n = 0;
  for (;;) {
    pset(x0, y0, c, a);
    if ((x0 === x1 && y0 === y1) || ++n > 4000) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

// thick line: a run of filled squares along a Bresenham path
export function thickLine(x0, y0, x1, y1, w, c, a = 1) {
  if (w <= 1) return line(x0, y0, x1, y1, c, a);
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.ceil(len)), r = w / 2;
  for (let i = 0; i <= n; i++) disc(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, r, c, a);
}

// dashed line, for telegraphs: `on` px drawn, `off` px skipped, scrolling by `phase`
export function dashLine(x0, y0, x1, y1, c, on = 3, off = 3, phase = 0, a = 1) {
  const len = Math.hypot(x1 - x0, y1 - y0), n = Math.ceil(len), per = on + off;
  if (!n) return;
  const ux = (x1 - x0) / len, uy = (y1 - y0) / len;
  for (let i = 0; i <= n; i++) if (((i + Math.floor(phase)) % per + per) % per < on) pset(x0 + ux * i, y0 + uy * i, c, a);
}

export function disc(cx, cy, r, c, a = 1) {
  if (r <= 0.5) return pset(cx, cy, c, a);
  const R = Math.round(r * 2) / 2, ri = Math.ceil(R), r2 = R * R + R * 0.8;
  const X = Math.round(cx), Y = Math.round(cy);
  for (let y = -ri; y <= ri; y++) {
    const span = Math.floor(Math.sqrt(Math.max(0, r2 - y * y)));
    if (r2 - y * y < 0) continue;
    rect(X - span, Y + y, span * 2 + 1, 1, c, a);
  }
}

// a clean pixel ring (midpoint circle), `t` px thick
export function ring(cx, cy, r, c, t = 1, a = 1) {
  const X = Math.round(cx), Y = Math.round(cy);
  for (let k = 0; k < t; k++) {
    const R = Math.round(r) - k;
    if (R < 0) break;
    if (R === 0) { pset(X, Y, c, a); break; }
    let x = R, y = 0, err = 1 - R;
    while (x >= y) {
      pset(X + x, Y + y, c, a); pset(X + y, Y + x, c, a); pset(X - y, Y + x, c, a); pset(X - x, Y + y, c, a);
      pset(X - x, Y - y, c, a); pset(X - y, Y - x, c, a); pset(X + y, Y - x, c, a); pset(X + x, Y - y, c, a);
      y++;
      if (err < 0) err += 2 * y + 1; else { x--; err += 2 * (y - x) + 1; }
    }
  }
}

// a ring drawn only where its angle is inside [a0, a1] (arcs: shields, sweeps, telegraphs)
export function arc(cx, cy, r, a0, a1, c, t = 1, a = 1) {
  const steps = Math.max(8, Math.ceil(Math.abs(a1 - a0) * r * 1.5));
  for (let k = 0; k < t; k++) {
    const R = r - k;
    let lx = null, ly = null;
    for (let i = 0; i <= steps; i++) {
      const ang = a0 + ((a1 - a0) * i) / steps, x = Math.round(cx + Math.cos(ang) * R), y = Math.round(cy + Math.sin(ang) * R);
      if (x !== lx || y !== ly) pset(x, y, c, a);
      lx = x; ly = y;
    }
  }
}

// ---------------------------------------------------------------- light (additive)
// add colour c * k at one pixel of the light buffer
export function lightPx(x, y, c, k = 1) {
  x = Math.round(x + fb.tx); y = Math.round(y + fb.ty);
  if (x < 0 || y < 0 || x >= fb.W || y >= fb.H) return;
  const L = fb.light, i = (y * fb.W + x) * 4; k *= fb.lightK;
  L[i] += (c & 255) * k; L[i + 1] += ((c >>> 8) & 255) * k; L[i + 2] += ((c >>> 16) & 255) * k; L[i + 3] = 255;
}

const falloff = new Map();
function falloffOf(r) {
  let t = falloff.get(r);
  if (t) return t;
  const n = r * 2 + 1; t = new Float32Array(n * n);
  for (let y = -r; y <= r; y++) for (let x = -r; x <= r; x++) { const d = Math.sqrt(x * x + y * y) / (r + 0.5); t[(y + r) * n + x + r] = d < 1 ? (1 - d) * (1 - d) : 0; }
  falloff.set(r, t);
  return t;
}
// a soft round pool of light (it feeds bloom, so keep k modest)
export function glow(cx, cy, r, c, k = 0.5) {
  r = Math.max(1, Math.min(96, Math.round(r)));
  const t = falloffOf(r), n = r * 2 + 1, X = Math.round(cx + fb.tx), Y = Math.round(cy + fb.ty), W = fb.W, H = fb.H, L = fb.light;
  k *= fb.lightK;
  const cr = (c & 255) * k, cg = ((c >>> 8) & 255) * k, cb = ((c >>> 16) & 255) * k;
  const y0 = Math.max(-r, -Y), y1 = Math.min(r, H - 1 - Y), x0 = Math.max(-r, -X), x1 = Math.min(r, W - 1 - X);
  for (let y = y0; y <= y1; y++) {
    let i = ((Y + y) * W + X + x0) * 4, j = (y + r) * n + x0 + r;
    for (let x = x0; x <= x1; x++, i += 4, j++) {
      const f = t[j];
      if (f > 0) { L[i] += cr * f; L[i + 1] += cg * f; L[i + 2] += cb * f; L[i + 3] = 255; }
    }
  }
}

// ---------------------------------------------------------------- sprite blits
// img: { w, h, data: Uint32Array }. (x, y) is the top-left in world/screen space.
// o.solid: draw every opaque px in that colour (hit flash, silhouettes)
// o.alpha: dithered transparency; o.light: also add the sprite's colours to the light buffer
export function blit(img, x, y, o) {
  if (o?.scale > 1) return blitScaled(img, x, y, o);
  const X = Math.round(x + fb.tx), Y = Math.round(y + fb.ty), w = img.w, h = img.h, D = img.data;
  const W = fb.W, H = fb.H, B = fb.buf;
  const x0 = Math.max(0, -X), y0 = Math.max(0, -Y), x1 = Math.min(w, W - X), y1 = Math.min(h, H - Y);
  if (x0 >= x1 || y0 >= y1) return;
  const solid = o?.solid, a = o?.alpha ?? 1, lk = (o?.light ?? 0) * fb.lightK;
  const L = fb.light;
  for (let sy = y0; sy < y1; sy++) {
    const dy = Y + sy;
    for (let sx = x0; sx < x1; sx++) {
      const c = D[sy * w + sx];
      if (c >>> 24 < 128) continue;
      const dx = X + sx;
      if (a < 1 && !(a > BAYER[(dx & 3) | ((dy & 3) << 2)])) continue;
      const di = dy * W + dx;
      B[di] = solid ?? c;
      if (lk > 0) {
        const cc = solid ?? c, li = di * 4;
        L[li] += (cc & 255) * lk; L[li + 1] += ((cc >>> 8) & 255) * lk; L[li + 2] += ((cc >>> 16) & 255) * lk; L[li + 3] = 255;
      }
    }
  }
}

// integer-scaled blit (big previews); each source pixel becomes an s x s block
function blitScaled(img, x, y, o) {
  const s = o.scale | 0, w = img.w, h = img.h, D = img.data, solid = o.solid, a = o.alpha ?? 1;
  for (let sy = 0; sy < h; sy++) for (let sx = 0; sx < w; sx++) {
    const c = D[sy * w + sx];
    if (c >>> 24 < 128) continue;
    rect(x + sx * s, y + sy * s, s, s, solid ?? c, a);
    if (o.light) lightPx(x + sx * s + (s >> 1), y + sy * s + (s >> 1), solid ?? c, o.light);
  }
}

// fullscreen dither fade toward a colour (transitions)
export function fadeAll(c, a) {
  if (a <= 0) return;
  const B = fb.buf, W = fb.W, H = fb.H;
  if (a >= 1) { B.fill(c); return; }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (a > BAYER[(x & 3) | ((y & 3) << 2)]) B[y * W + x] = c;
}
