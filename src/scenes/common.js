// Shared bits for menu scenes: the animated backdrop, headers, mod cards, the logo, the run HUD strip.
import { fb, rect, clear, glow, pset } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text, textWidth, wrap, FONTS } from '../gfx/font.js';
import { spr, SPR } from '../gfx/sprites.js';
import { backdrop, drawBackdrop } from '../gfx/bg.js';
import { panel, RAR_COL, RAR_DARK } from '../ui/ui.js';
import { MOD, RARITY } from '../game/data.js';
import { maxHp } from '../game/run.js';

// state shared between scenes
export const G = { run: null };

const stars = [];
for (let i = 0; i < 90; i++) stars.push({ x: Math.random() * 2000, y: Math.random() * 1200, z: 0.2 + Math.random() * 0.8 });
export function menuBg(t, sector = 0, o = {}) {
  clear(C.k);
  fb.tx = 0; fb.ty = 0;
  const bg = backdrop(sector, 640, 400, 11);
  drawBackdrop(bg, t * (o.speed ?? 8), t * 2, 1);
  for (const s of stars) {
    const x = ((s.x - t * 30 * s.z) % fb.W + fb.W) % fb.W, y = (s.y % fb.H);
    pset(x, y, s.z > 0.8 ? C.l : s.z > 0.5 ? C.g : C.m);
    if (s.z > 0.85) pset(x + 1, y, C.m);
  }
}

export function header(title, sub, o = {}) {
  const y = o.y ?? 8;
  text(title, fb.W / 2, y, { font: 'big', align: 'c', color: o.color ?? C.w, shadow: C.k });
  const w = textWidth(title, 'big');
  rect(fb.W / 2 - w / 2 - 12, y + 3, 8, 1, o.accent ?? C.C); rect(fb.W / 2 + w / 2 + 4, y + 3, 8, 1, o.accent ?? C.C);
  if (sub) text(sub, fb.W / 2, y + 11, { align: 'c', color: C.g });
}

// a mod card. r = {x,y,w,h}
export function modCard(r, id, o = {}) {
  const m = MOD[id], rc = RAR_COL[m.rar], f = o.focus;
  panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? rc : RAR_DARK[m.rar], hiCol: f ? C.m : C.N, accent: rc });
  if (f) glow(r.x + r.w / 2, r.y + 16, 22, rc, 0.25);
  const cx = r.x + Math.floor(r.w / 2);
  // icon in a little frame
  rect(cx - 8, r.y + 8, 17, 17, C.K);
  rect(cx - 7, r.y + 7, 15, 1, RAR_DARK[m.rar]); rect(cx - 7, r.y + 25, 15, 1, RAR_DARK[m.rar]);
  spr('ic_' + m.icon, cx, r.y + 16, 0, f ? { light: 0.25 } : undefined);
  const nameLines = wrap(m.name, r.w - 8);
  let y = r.y + 30;
  for (const l of nameLines) { text(l, cx, y, { align: 'c', color: f ? C.w : C.l }); y += 7; }
  text(RARITY[m.rar].name, cx, y, { align: 'c', color: rc }); y += 9;
  const have = o.have ?? 0;
  for (const l of wrap(m.desc, r.w - 8)) { text(l, cx, y, { align: 'c', color: C.G }); y += 7; }
  if (have) text('OWNED x' + have, cx, r.y + r.h - (o.price != null ? 18 : 9), { align: 'c', color: C.g });
  if (o.price != null) {
    const ok = o.afford !== false;
    const pw = textWidth(String(o.price)) + 10;
    spr('hud_credit', cx - pw / 2 + 2, r.y + r.h - 8);
    text(String(o.price), cx - pw / 2 + 7, r.y + r.h - 10, { color: o.sold ? C.m : ok ? C.Y : C.R });
    if (o.sold) { rect(r.x + 4, r.y + r.h / 2, r.w - 8, 9, C.k); text('SOLD', cx, r.y + r.h / 2 + 2, { align: 'c', color: C.g }); }
  }
}

// the run strip shown on map / shop / reward screens
export function runStrip(run, y = 0) {
  const W = fb.W;
  rect(0, y, W, 13, C.K); rect(0, y + 13, W, 1, C.n);
  let x = 6;
  for (let i = 0, n = maxHp(run); i < n; i++) { spr(i < run.hp ? 'hud_hull' : 'hud_hull_empty', x + 3, y + 7); x += 8; }
  x += 6;
  spr('hud_credit', x + 2, y + 7); x += 7;
  x += text(String(run.credits), x, y + 4, { color: C.Y }) + 10;
  // mods
  const ids = Object.keys(run.mods);
  for (const id of ids) {
    if (x > W - 70) { text('+' + (ids.length - ids.indexOf(id)), x, y + 4, { color: C.g }); break; }
    spr('ic_' + MOD[id].icon, x + 4, y + 7);
    if (run.mods[id] > 1) text(String(run.mods[id]), x + 8, y + 7, { color: C.w, shadow: C.k });
    x += 12;
  }
  text(run.label ?? '', W - 6, y + 4, { align: 'r', color: C.g });
}

// a big logo rendered from the font, two-tone, built once
let logoImg = null;
export function logo() {
  if (logoImg) return logoImg;
  const str = 'NEOVOID', f = FONTS.big, s = 3, gap = 2;
  let w = 0;
  for (const ch of str) w += (f.glyphs[ch].w + gap) * s;
  const h = f.h * s + 4, W2 = w + 4, data = new Uint32Array(W2 * h);
  let cx = 1;
  for (const ch of str) {
    const g = f.glyphs[ch];
    for (let k = 0; k < g.px.length; k += 2) {
      const gx = g.px[k], gy = g.px[k + 1];
      for (let yy = 0; yy < s; yy++) for (let xx = 0; xx < s; xx++) {
        const X = cx + gx * s + xx, Y = 1 + gy * s + yy;
        const band = Y < h * 0.35 ? C.w : Y < h * 0.55 ? C.C : Y < h * 0.75 ? C.c : C.b;
        data[Y * W2 + X] = band;
      }
    }
    cx += (g.w + gap) * s;
  }
  // dark outline
  const out = data.slice();
  for (let y = 0; y < h; y++) for (let x = 0; x < W2; x++) {
    if (data[y * W2 + x]) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1]]) {
      const X = x + dx, Y = y + dy;
      if (X >= 0 && Y >= 0 && X < W2 && Y < h && data[Y * W2 + X]) { out[y * W2 + x] = C.a; break; }
    }
  }
  return (logoImg = { w: W2, h, data: out });
}

export function hint(str, y) { text(str, fb.W / 2, y ?? fb.H - 10, { align: 'c', color: C.g, shadow: C.k }); }
export { SPR };
