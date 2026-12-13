// Pixel UI kit: panels, buttons, bars, a focus-driven menu that works with mouse, keyboard,
// gamepad and touch, and device-aware control prompts.
import { fb, rect, frame, shadeRect, pset } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text, textWidth } from '../gfx/font.js';
import { spr, SPR } from '../gfx/sprites.js';
import { input, hit } from '../core/input.js';
import { sfx } from '../audio/audio.js';

export function panel(x, y, w, h, o = {}) {
  x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
  if (o.shade) shadeRect(x, y, w, h, o.shade);
  else rect(x + 1, y + 1, w - 2, h - 2, o.fill ?? C.n, o.alpha ?? 1);
  const b = o.border ?? C.m;
  rect(x + 2, y, w - 4, 1, b); rect(x + 2, y + h - 1, w - 4, 1, b);
  rect(x, y + 2, 1, h - 4, b); rect(x + w - 1, y + 2, 1, h - 4, b);
  pset(x + 1, y + 1, b); pset(x + w - 2, y + 1, b); pset(x + 1, y + h - 2, b); pset(x + w - 2, y + h - 2, b);
  if (o.hi !== false) rect(x + 2, y + 1, w - 4, 1, o.hiCol ?? C.N);
  if (o.accent) { rect(x + 2, y, Math.min(14, w - 4), 1, o.accent); rect(x + w - 2 - Math.min(14, w - 4), y + h - 1, Math.min(14, w - 4), 1, o.accent); }
}

export function bar(x, y, w, h, k, col, bg = C.K, o = {}) {
  rect(x, y, w, h, bg);
  const fw = Math.round(w * Math.max(0, Math.min(1, k)));
  if (fw > 0) { rect(x, y, fw, h, col); if (o.hi) rect(x, y, fw, 1, o.hi); }
  if (o.border) frame(x - 1, y - 1, w + 2, h + 2, o.border);
}

export const inRect = (mx, my, r) => mx >= r.x && my >= r.y && mx < r.x + r.w && my < r.y + r.h;

// A focus menu. items: [{ x, y, w, h, label?, disabled?, id? }]. Arrow keys move focus spatially.
export class Menu {
  constructor() { this.focus = 0; this.items = []; this.lastMouse = -1; }
  set(items, keepFocus = true) {
    this.items = items;
    if (!keepFocus || this.focus >= items.length) this.focus = Math.max(0, items.findIndex((i) => !i.disabled && !i.skip));
    if (this.focus < 0) this.focus = 0;
  }
  // returns the index activated this tick, or -1
  update() {
    const its = this.items;
    if (!its.length) return -1;
    const m = input.mouse;
    let hovered = -1;
    for (let i = 0; i < its.length; i++) if (!its[i].skip && inRect(m.x, m.y, its[i])) hovered = i;
    if (hovered >= 0 && (m.moved || m.clicked) && hovered !== this.focus) { this.focus = hovered; if (m.moved) sfx('ui_move', { vol: 0.5 }); }
    for (const [dir, dx, dy] of [['up', 0, -1], ['down', 0, 1], ['left', -1, 0], ['right', 1, 0]]) {
      if (!hit(dir)) continue;
      const cur = its[this.focus];
      let best = -1, bd = 1e9;
      for (let i = 0; i < its.length; i++) {
        if (i === this.focus || its[i].skip) continue;
        const ox = its[i].x + its[i].w / 2 - (cur.x + cur.w / 2), oy = its[i].y + its[i].h / 2 - (cur.y + cur.h / 2);
        const along = ox * dx + oy * dy, across = Math.abs(ox * dy - oy * dx);
        if (along <= 2) continue;
        const d = along + across * 2.5;
        if (d < bd) { bd = d; best = i; }
      }
      if (best >= 0) { this.focus = best; sfx('ui_move'); }
    }
    if (m.clicked && hovered >= 0) return this.activate(hovered);
    if (hit('confirm')) return this.activate(this.focus);
    return -1;
  }
  activate(i) {
    const it = this.items[i];
    if (!it || it.skip) return -1;
    if (it.disabled) { sfx('ui_deny'); return -1; }
    sfx(it.sound ?? 'ui_select');
    return i;
  }
  isFocus(i) { return this.focus === i; }
}

// a standard button look
export function button(r, label, o = {}) {
  const f = o.focus, dis = o.disabled;
  const t = o.t ?? 0;
  const border = dis ? C.N : f ? (o.accent ?? C.C) : C.m;
  panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border, hiCol: f ? C.m : C.N });
  if (f && !dis) {
    // animated corner brackets
    const k = Math.round(Math.sin(t * 6) + 1);
    const ac = o.accent ?? C.C;
    for (const [cx, cy, sx, sy] of [[r.x - 2 - k, r.y - 2 - k, 1, 1], [r.x + r.w + 1 + k, r.y - 2 - k, -1, 1], [r.x - 2 - k, r.y + r.h + 1 + k, 1, -1], [r.x + r.w + 1 + k, r.y + r.h + 1 + k, -1, -1]]) {
      rect(cx, cy, 3 * sx || 1, 1, ac); rect(Math.min(cx, cx + 3 * sx), cy, 3, 1, ac); rect(cx, Math.min(cy, cy + 3 * sy), 1, 3, ac);
    }
  }
  const font = o.font ?? 'small';
  const col = dis ? C.m : f ? C.w : C.l;
  const th = font === 'big' ? 7 : 5;
  if (o.icon && SPR[o.icon]) {
    const iw = SPR[o.icon].w, tw = textWidth(label, font), total = iw + 4 + tw;
    spr(o.icon, r.x + Math.floor((r.w - total) / 2) + (iw >> 1), r.y + Math.floor(r.h / 2), 0, dis ? { solid: C.m } : undefined);
    text(label, r.x + Math.floor((r.w - total) / 2) + iw + 4, r.y + Math.floor((r.h - th) / 2), { font, color: col });
  } else text(label, r.x + Math.floor(r.w / 2), r.y + Math.floor((r.h - th) / 2), { font, color: col, align: 'c' });
  if (o.sub) text(o.sub, r.x + Math.floor(r.w / 2), r.y + r.h - 8, { color: dis ? C.N : C.g, align: 'c' });
}

export function slider(r, k, label, o = {}) {
  const f = o.focus;
  panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? C.C : C.m });
  text(label, r.x + 6, r.y + Math.floor((r.h - 5) / 2), { color: f ? C.w : C.l });
  const bw = Math.min(80, Math.floor(r.w * 0.42)), bx = r.x + r.w - bw - 28;
  bar(bx, r.y + Math.floor(r.h / 2) - 1, bw, 3, k, f ? C.C : C.c, C.K);
  rect(bx + Math.round(bw * k) - 1, r.y + Math.floor(r.h / 2) - 3, 3, 7, f ? C.w : C.l);
  text(o.valueText ?? Math.round(k * 100) + '%', r.x + r.w - 6, r.y + Math.floor((r.h - 5) / 2), { color: C.G, align: 'r' });
}

// ------------------------------------------------------------ prompts
export function keyName(action) {
  const d = input.device;
  const T = {
    move: { kbm: 'WASD', keys: 'WASD', pad: 'L-STICK', touch: 'LEFT THUMB' },
    aim: { kbm: 'MOUSE', keys: 'ARROWS', pad: 'R-STICK', touch: 'AUTO-AIM' },
    dash: { kbm: 'SPACE', keys: 'SPACE', pad: 'A', touch: 'DASH' },
    special: { kbm: 'Q / R-CLICK', keys: 'Q', pad: 'X', touch: 'SPECIAL' },
    pause: { kbm: 'ESC', keys: 'ESC', pad: 'START', touch: 'II' },
    confirm: { kbm: 'CLICK', keys: 'ENTER', pad: 'A', touch: 'TAP' },
    back: { kbm: 'ESC', keys: 'ESC', pad: 'B', touch: 'BACK' },
  };
  return (T[action] ?? {})[d] ?? action.toUpperCase();
}

// a back button in the top-left, also bound to ESC / B. returns true when used
const backRect = (label) => ({ x: 6, y: 6, w: textWidth(label) + 22, h: 13 });
export function backButton(t, label = 'BACK') {
  const r = backRect(label);
  if ((input.mouse.clicked && inRect(input.mouse.x, input.mouse.y, r)) || hit('back')) { sfx('ui_back'); return true; }
  void t;
  return false;
}
export function drawBackButton(label = 'BACK') {
  const r = backRect(label), hov = inRect(input.mouse.x, input.mouse.y, r);
  panel(r.x, r.y, r.w, r.h, { fill: hov ? C.N : C.n, border: hov ? C.C : C.m });
  text('<', r.x + 6, r.y + 4, { color: hov ? C.w : C.G });
  text(label, r.x + 14, r.y + 4, { color: hov ? C.w : C.l });
}

export function center(w) { return Math.floor((fb.W - w) / 2); }

// rarity colours
export const RAR_COL = { C: C.l, R: C.C, E: C.Y };
export const RAR_DARK = { C: C.m, R: C.b, E: C.O };
