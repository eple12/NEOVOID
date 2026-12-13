// The sector map: pick the next node. Opens with the sector's title card.
import { register, go } from './manager.js';
import { G, menuBg, runStrip, hint } from './common.js';
import { chooseNode } from './flow.js';
import { fb, rect, ring, disc, glow, dashLine, line, shadeRect } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text } from '../gfx/font.js';
import { spr } from '../gfx/sprites.js';
import { Menu, panel, keyName } from '../ui/ui.js';
import { input, hit } from '../core/input.js';
import { playMusic } from '../audio/music.js';
import { sfx } from '../audio/audio.js';
import { SECTORS, BOSSES, SHIPS } from '../game/data.js';
import { currentMap, choices, maxHp } from '../game/run.js';

const INFO = {
  combat: ['HOSTILES', 'A standard fight. Earn credits and a mod.'],
  elite: ['ELITE', 'A champion and its escort. Better mods.'],
  event: ['UNKNOWN SIGNAL', 'Something is out there. Choices, risks, rewards.'],
  shop: ['TRADER', 'Spend credits on mods and repairs.'],
  cache: ['SUPPLY CACHE', 'A free mod, no fight.'],
  dock: ['REPAIR DOCK', 'Repair your hull or refit before the guardian.'],
  boss: ['GUARDIAN', 'The sector guardian.'],
};
const COL = { combat: C.p, elite: C.Y, event: C.u, shop: C.y, cache: C.O, dock: C.h, boss: C.P };

const sc = {};
register('map', sc);
sc.enter = function (a) {
  this.t = 0; this.menu = new Menu();
  this.intro = a.intro ? 0 : -1;
  const run = G.run;
  playMusic(run.sector === 4 ? 'map' : 'map');
  this.layout();
};
sc.layout = function () {
  const run = G.run, map = currentMap(run), R = map.length;
  const left = 34, right = fb.W - 34, top = 40, bottom = fb.H - 46;
  this.pos = map.map((row, r) => row.map((n, i) => ({
    x: Math.round(R === 1 ? fb.W / 2 : left + ((right - left) * r) / (R - 1)),
    y: Math.round(row.length === 1 ? (top + bottom) / 2 : top + ((bottom - top) * (i + 0.5)) / row.length + (r % 2 ? 4 : -4)),
  })));
};
sc.update = function (dt) {
  this.t += dt;
  const run = G.run;
  if (this.intro >= 0) {
    this.intro += dt;
    if ((this.intro > 0.6 && (input.anyKey || input.mouse.clicked || hit('confirm'))) || this.intro > 6) { this.intro = -1; sfx('ui_select'); }
    return;
  }
  this.layout();
  const opts = choices(run);
  this.menu.set(opts.map((i) => { const p = this.pos[run.row + 1][i]; return { x: p.x - 9, y: p.y - 9, w: 18, h: 18, i }; }));
  if (hit('pause')) { /* map has no pause; ESC goes nowhere */ }
  const k = this.menu.update();
  if (k >= 0) { sfx('whoosh'); chooseNode(this.menu.items[k].i); }
};
sc.draw = function () {
  const run = G.run, map = currentMap(run), t = this.t;
  const S = SECTORS[run.sector];
  menuBg(t * 0.3, run.sector, { speed: 4 });
  shadeRect(0, 0, fb.W, fb.H, 0.35);
  if (this.intro >= 0) return drawIntro(this, S, run);
  runStrip({ ...run, label: (run.label ? run.label + '  ' : '') + 'SECTOR ' + run.sector + ': ' + S.name });
  const nextRow = run.row + 1, opts = map[nextRow] ? choices(run) : [];
  // edges
  map.forEach((row, r) => row.forEach((n, i) => {
    const a = this.pos[r][i];
    for (const j of n.next ?? []) {
      const b = this.pos[r + 1]?.[j]; if (!b) continue;
      const live = r === run.row && i === run.node || (run.row < 0 && false);
      const past = r < run.row && n.done && map[r + 1][j].done;
      dashLine(a.x, a.y, b.x, b.y, live ? C.C : past ? C.g : C.m, live ? 3 : 2, live ? 2 : 3, live ? -t * 20 : 0);
    }
  }));
  // nodes
  map.forEach((row, r) => row.forEach((n, i) => {
    const p = this.pos[r]?.[i]; if (!p) return;
    const avail = r === nextRow && opts.includes(i);
    const mi = avail ? this.menu.items.findIndex((it) => it.i === i) : -1, f = mi >= 0 && this.menu.isFocus(mi);
    const col = COL[n.t], big = n.t === 'boss';
    const rad = big ? 11 : 8;
    disc(p.x, p.y, rad, n.done ? C.K : C.k);
    if (avail) { const pulse = 1 + Math.round((Math.sin(t * 5) + 1) * 0.8); ring(p.x, p.y, rad + pulse + (f ? 2 : 0), f ? C.w : col, 1); glow(p.x, p.y, rad + 8, col, f ? 0.6 : 0.3); }
    ring(p.x, p.y, rad, n.done ? C.m : avail ? col : C.N, 1);
    spr('node_' + n.t, p.x, p.y, 0, n.done ? { solid: C.m } : r > nextRow ? { solid: C.g } : { light: avail ? 0.2 : 0 });
    if (r === run.row && i === run.node) { spr(SHIPS[run.ship].spr, p.x, p.y - rad - 9 + Math.round(Math.sin(t * 3)), -Math.PI / 2); }
  }));
  if (run.row < 0) spr(SHIPS[run.ship].spr, this.pos[0][0].x - 24, this.pos[0][0].y + Math.round(Math.sin(t * 3)), 0);
  // info for the focused node
  const f = this.menu.items[this.menu.focus];
  if (f && map[nextRow]?.[f.i]) {
    const n = map[nextRow][f.i];
    let [name, desc] = INFO[n.t];
    if (n.t === 'boss') { const b = BOSSES[n.boss]; name = b.name; desc = b.title; }
    panel(fb.W / 2 - 110, fb.H - 36, 220, 24, { fill: C.n, border: COL[n.t] });
    text(name, fb.W / 2, fb.H - 32, { align: 'c', color: COL[n.t] });
    text(desc, fb.W / 2, fb.H - 23, { align: 'c', color: C.l });
  }
  hint('CHOOSE YOUR ROUTE   ' + keyName('confirm') + ' to fly', fb.H - 9);
  void maxHp; void line; void rect;
};
function drawIntro(sc, S, run) {
  const k = sc.intro, cy = Math.round(fb.H * 0.4);
  const w = Math.min(fb.W, Math.round(k * 800));
  rect(fb.W / 2 - w / 2, cy - 18, w, 1, C.m); rect(fb.W / 2 - w / 2, cy + 22, w, 1, C.m);
  if (k > 0.25) text(run.sector === 4 ? 'FINAL APPROACH' : 'SECTOR ' + run.sector, fb.W / 2, cy - 12, { align: 'c', color: C.g });
  if (k > 0.4) text(S.name, fb.W / 2, cy - 2, { font: 'big', align: 'c', scale: 2, color: C.w, shadow: C[S.tint] ?? C.m });
  let y = cy + 32;
  S.lines.forEach((l, i) => {
    const start = 0.9 + i * 0.9, n = Math.floor((k - start) * 40);
    if (n > 0) text(l.slice(0, n), fb.W / 2, y + i * 9, { align: 'c', color: C.l });
  });
  if (run.repaired && k > 2.2) text('SALVAGE  +1 HULL', fb.W / 2, y + S.lines.length * 9 + 8, { align: 'c', color: C.h });
  if (k > 1.6 && (k * 2) % 2 < 1.4) text(keyName('confirm') + ' to continue', fb.W / 2, fb.H - 20, { align: 'c', color: C.g });
}
