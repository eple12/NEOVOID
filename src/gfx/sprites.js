// Sprite atlas (built by tools/build-art.mjs from art/*.px.js with pxl) and pixel-clean
// rotation: sprites are upscaled 4x with Scale2x twice, then sampled at the rotated position
// (a RotSprite-style rotation), so turning ships keep their shapes instead of shredding.
import { blit } from './fb.js';
import { TAU } from '../core/math.js';

export const SPR = {}; // name -> { w, h, data }
export const ANIM = {}; // name -> { frames: [img], dur: [ms], total }

const ROT_STEPS = 48;

export async function loadAtlas(pngUrl, jsonUrl) {
  const [img, json] = await Promise.all([loadImage(pngUrl), fetch(jsonUrl).then((r) => r.json())]);
  const cv = document.createElement('canvas');
  cv.width = img.width; cv.height = img.height;
  const cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0);
  const all = new Uint32Array(cx.getImageData(0, 0, img.width, img.height).data.buffer);
  const animParts = {};
  for (const [name, f] of Object.entries(json.frames)) {
    const { x, y, w, h } = f.frame;
    const data = new Uint32Array(w * h);
    for (let j = 0; j < h; j++) data.set(all.subarray((y + j) * img.width + x, (y + j) * img.width + x + w), j * w);
    const s = { w, h, data, name };
    SPR[name] = s;
    const m = /^(.*)_(\d+)$/.exec(name);
    if (m && f.duration) (animParts[m[1]] ??= []).push({ i: +m[2], s, d: f.duration });
  }
  for (const [name, parts] of Object.entries(animParts)) {
    parts.sort((a, b) => a.i - b.i);
    ANIM[name] = { frames: parts.map((p) => p.s), dur: parts.map((p) => p.d), total: parts.reduce((t, p) => t + p.d, 0) };
    if (!SPR[name]) SPR[name] = parts[0].s;
  }
}

export function loadImage(url) {
  return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
}

// make a sprite from code (procedural parts: rings, beams)
export function makeSprite(w, h, fn) {
  const data = new Uint32Array(w * h);
  fn((x, y, c) => { if (x >= 0 && y >= 0 && x < w && y < h) data[y * w + x] = c; });
  return { w, h, data };
}

export function animFrame(name, tMs, loop = true) {
  const a = ANIM[name];
  if (!a) return SPR[name];
  let t = loop ? tMs % a.total : Math.min(tMs, a.total - 1);
  for (let i = 0; i < a.frames.length; i++) { t -= a.dur[i]; if (t < 0) return a.frames[i]; }
  return a.frames[a.frames.length - 1];
}

function scale2x(src, w, h) {
  const out = new Uint32Array(w * h * 4), W2 = w * 2;
  const at = (x, y) => src[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const P = src[y * w + x], A = at(x, y - 1), B = at(x + 1, y), C = at(x - 1, y), D = at(x, y + 1);
      let e0 = P, e1 = P, e2 = P, e3 = P;
      if (C === A && C !== D && A !== B) e0 = A;
      if (A === B && A !== C && B !== D) e1 = B;
      if (D === C && D !== B && C !== A) e2 = C;
      if (B === D && B !== A && D !== C) e3 = D;
      const o = y * 2 * W2 + x * 2;
      out[o] = e0; out[o + 1] = e1; out[o + W2] = e2; out[o + W2 + 1] = e3;
    }
  return out;
}

const rotCache = new WeakMap();
function rotated(img, step) {
  let c = rotCache.get(img);
  if (!c) { c = { up: null, steps: new Array(ROT_STEPS) }; rotCache.set(img, c); }
  if (c.steps[step]) return c.steps[step];
  if (!c.up) c.up = scale2x(scale2x(img.data, img.w, img.h), img.w * 2, img.h * 2);
  const a = (step / ROT_STEPS) * TAU, cs = Math.cos(a), sn = Math.sin(a), w = img.w, h = img.h;
  const dw = Math.ceil(Math.abs(w * cs) + Math.abs(h * sn)) | 1, dh = Math.ceil(Math.abs(w * sn) + Math.abs(h * cs)) | 1;
  const data = new Uint32Array(dw * dh), U = c.up, uw = w * 4, uh = h * 4;
  for (let y = 0; y < dh; y++)
    for (let x = 0; x < dw; x++) {
      const rx = x + 0.5 - dw / 2, ry = y + 0.5 - dh / 2;
      const sx = (rx * cs + ry * sn + w / 2) * 4, sy = (-rx * sn + ry * cs + h / 2) * 4;
      const ix = Math.floor(sx), iy = Math.floor(sy);
      if (ix < 0 || iy < 0 || ix >= uw || iy >= uh) continue;
      data[y * dw + x] = U[iy * uw + ix];
    }
  return (c.steps[step] = { w: dw, h: dh, data });
}

// draw a sprite centred at (x, y), optionally rotated (radians)
export function spr(img, x, y, rot = 0, o) {
  if (typeof img === 'string') img = SPR[img];
  if (!img) return;
  if (rot) {
    let step = Math.round((rot / TAU) * ROT_STEPS) % ROT_STEPS;
    if (step < 0) step += ROT_STEPS;
    if (step) img = rotated(img, step);
  }
  const k = o?.scale > 1 ? o.scale | 0 : 1;
  blit(img, x - ((img.w * k) >> 1), y - ((img.h * k) >> 1), o);
}

// a sprite with a 1px coloured outline (elites, selection)
export function sprOutlined(img, x, y, rot, col, o) {
  if (typeof img === 'string') img = SPR[img];
  if (!img) return;
  spr(img, x - 1, y, rot, { solid: col, alpha: o?.alpha }); spr(img, x + 1, y, rot, { solid: col, alpha: o?.alpha });
  spr(img, x, y - 1, rot, { solid: col, alpha: o?.alpha }); spr(img, x, y + 1, rot, { solid: col, alpha: o?.alpha });
  spr(img, x, y, rot, o);
}

// prepare rotation caches ahead of time so the first frame of combat does not hitch
export function warmRotations(names) {
  for (const n of names) { const s = SPR[n]; if (s) for (let i = 1; i < ROT_STEPS; i++) rotated(s, i); }
}
