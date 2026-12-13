// Between fights: mod rewards, the trader, events and the repair dock.
import { register, go } from './manager.js';
import { G, menuBg, runStrip, header, modCard, hint } from './common.js';
import { nodeDone, eventFight } from './flow.js';
import { fb, rect, shadeRect, glow } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text, wrap } from '../gfx/font.js';
import { spr } from '../gfx/sprites.js';
import { Menu, button, panel, keyName } from '../ui/ui.js';
import { hit } from '../core/input.js';
import { profile } from '../core/save.js';
import { sfx } from '../audio/audio.js';
import { playMusic } from '../audio/music.js';
import { MOD } from '../game/data.js';
import { runRng, saveRng, rollMods, addMod, rewardWeights, maxHp, priceOf, EVENT_DEFS } from '../game/run.js';

const WEIGHTS = { rare: { C: 0, R: 0.8, E: 0.2 }, epic: { C: 0, R: 0, E: 1 }, 'rare+': { C: 0, R: 0.5, E: 0.5 } };
const weightsFor = (k) => WEIGHTS[k] ?? rewardWeights(k);
const cardsRow = (n, y, cw = 86, gap = 8) => { const x0 = Math.round(fb.W / 2 - (n * cw + (n - 1) * gap) / 2); return Array.from({ length: n }, (_, i) => ({ x: x0 + i * (cw + gap), y, w: cw, h: 104 })); };

// ------------------------------------------------------------ reward
const rw = {};
register('reward', rw);
rw.enter = function (a) {
  this.a = a; this.t = 0; this.menu = new Menu(); this.done = false;
  const run = G.run;
  this.freeReroll = (profile.upgrades.reroll ?? 0) > 0;
  this.n = 3 + ((profile.upgrades.insight ?? 0) > 0 ? 1 : 0);
  if (a.kind === 'boss') run.hp = Math.min(maxHp(run), run.hp + 1);
  this.roll();
  playMusic('map');
};
rw.roll = function () {
  const run = G.run, rng = runRng(run);
  this.opts = rollMods(run, rng, this.n, weightsFor(this.a.kind)).map((m) => m.id);
  saveRng(run, rng);
};
rw.update = function (dt) {
  this.t += dt;
  const run = G.run, cards = cardsRow(this.opts.length, 58, this.n > 3 ? 78 : 86);
  const rerollCost = this.freeReroll ? 0 : 20;
  const items = [...cards, { x: fb.W / 2 - 104, y: 172, w: 100, h: 13, id: 'reroll', disabled: run.credits < rerollCost }, { x: fb.W / 2 + 4, y: 172, w: 100, h: 13, id: 'skip' }];
  this.menu.set(items);
  this.rerollCost = rerollCost;
  const k = this.menu.update();
  if (k < 0) return;
  const it = items[k];
  if (it.id === 'reroll') { run.credits -= rerollCost; this.freeReroll = false; this.roll(); sfx('ui_buy'); return; }
  if (it.id === 'skip') { run.credits += 15; sfx('credit'); return nodeDone(); }
  addMod(run, this.opts[k]); sfx('mod_pick');
  nodeDone();
};
rw.draw = function () {
  const run = G.run, t = this.t;
  menuBg(t * 0.3, run.sector, { speed: 3 });
  shadeRect(0, 0, fb.W, fb.H, 0.4);
  runStrip(run);
  header(this.a.title ?? 'CHOOSE A MOD', this.a.sub ?? null, { y: 20, color: C.Y, accent: C.Y });
  if (this.a.summary) { const s = this.a.summary; text(`+${s.credits} CREDITS    ${s.kills} DESTROYED`, fb.W / 2, 33, { align: 'c', color: C.G }); }
  text('CHOOSE ONE', fb.W / 2, 46, { align: 'c', color: C.l });
  this.menu.items.forEach((r, i) => {
    if (i < this.opts.length) modCard(r, this.opts[i], { focus: this.menu.isFocus(i), have: run.mods[this.opts[i]] ?? 0 });
    else if (r.id === 'reroll') button(r, this.rerollCost ? `REROLL (${this.rerollCost} CR)` : 'REROLL (FREE)', { focus: this.menu.isFocus(i), disabled: r.disabled, t });
    else button(r, 'SKIP (+15 CR)', { focus: this.menu.isFocus(i), t });
  });
};

// ------------------------------------------------------------ shop
const sh = {};
register('shop', sh);
sh.enter = function (a) { this.shop = a.shop; this.t = 0; this.menu = new Menu(); this.msg = ''; this.msgT = 0; playMusic('map'); };
sh.update = function (dt) {
  this.t += dt; this.msgT -= dt;
  const run = G.run, S = this.shop, cards = cardsRow(S.items.length, 46);
  const items = [...cards, { x: fb.W / 2 - 156, y: 162, w: 100, h: 13, id: 'repair' }, { x: fb.W / 2 - 50, y: 162, w: 100, h: 13, id: 'reroll' }, { x: fb.W / 2 + 56, y: 162, w: 100, h: 13, id: 'leave' }];
  this.menu.set(items);
  if (hit('back')) { sfx('ui_back'); return nodeDone(); }
  const k = this.menu.update();
  if (k < 0) return;
  const it = items[k];
  const say = (m) => { this.msg = m; this.msgT = 1.5; };
  if (it.id === 'leave') return nodeDone();
  if (it.id === 'repair') {
    if (run.hp >= maxHp(run)) { sfx('ui_deny'); return say('HULL IS ALREADY FULL'); }
    if (run.credits < S.repair.price) { sfx('ui_deny'); return say('NOT ENOUGH CREDITS'); }
    run.credits -= S.repair.price; run.hp++; S.repair.price += 10; sfx('repair'); return;
  }
  if (it.id === 'reroll') {
    if (run.credits < S.reroll) { sfx('ui_deny'); return say('NOT ENOUGH CREDITS'); }
    run.credits -= S.reroll; run.shopRerolls++; S.reroll += 10;
    const rng = runRng(run); const owned = S.items.map((x) => x.mod.id);
    S.items = rollMods(run, rng, 3, { C: 0.5, R: 0.38, E: 0.12 }, owned).map((m) => ({ mod: m, price: priceOf(run, m), sold: false }));
    saveRng(run, rng); sfx('ui_buy'); return;
  }
  const item = S.items[k];
  if (item.sold) { sfx('ui_deny'); return; }
  if (run.credits < item.price) { sfx('ui_deny'); return say('NOT ENOUGH CREDITS'); }
  run.credits -= item.price; item.sold = true; addMod(run, item.mod.id); sfx('ui_buy');
};
sh.draw = function () {
  const run = G.run, t = this.t, S = this.shop;
  menuBg(t * 0.3, run.sector, { speed: 3 });
  shadeRect(0, 0, fb.W, fb.H, 0.4);
  runStrip(run);
  header('TRADER', '"Credits only. No refunds."', { y: 20, color: C.y, accent: C.y });
  this.menu.items.forEach((r, i) => {
    if (i < S.items.length) { const it = S.items[i]; modCard(r, it.mod.id, { focus: this.menu.isFocus(i), have: run.mods[it.mod.id] ?? 0, price: it.price, afford: run.credits >= it.price, sold: it.sold }); }
    else if (r.id === 'repair') button(r, `REPAIR +1 (${S.repair.price})`, { focus: this.menu.isFocus(i), t, disabled: run.hp >= maxHp(run) || run.credits < S.repair.price, accent: C.h });
    else if (r.id === 'reroll') button(r, `NEW STOCK (${S.reroll})`, { focus: this.menu.isFocus(i), t, disabled: run.credits < S.reroll });
    else button(r, 'LEAVE', { focus: this.menu.isFocus(i), t });
  });
  if (this.msgT > 0) text(this.msg, fb.W / 2, 180, { align: 'c', color: C.P });
};

// ------------------------------------------------------------ event
const ev = {};
function evLayout(sc) {
  const pw = Math.min(300, fb.W - 20), px = Math.round(fb.W / 2 - pw / 2);
  const body = sc.result ? sc.result.text : sc.def.text, lines = wrap(body, pw - 20);
  const extra = sc.result && (sc.result.fight || sc.result.reward) ? 12 : 0;
  const ph = Math.max(60, 30 + lines.length * 9 + extra + 6);
  return { pw, px, py: 24, ph, lines, below: 24 + ph + 8 };
}
register('event', ev);
ev.enter = function (a) { this.id = a.id; this.def = EVENT_DEFS[a.id]; this.t = 0; this.menu = new Menu(); this.result = null; playMusic('map'); };
ev.update = function (dt) {
  this.t += dt;
  const run = G.run, d = this.def;
  if (this.result) {
    this.menu.set([{ x: fb.W / 2 - 50, y: Math.min(fb.H - 22, evLayout(this).below), w: 100, h: 14, id: 'go' }]);
    if (this.menu.update() >= 0) {
      const r = this.result;
      if (r.fight) return eventFight(r.fight, { reward: r.reward, credits: r.credits, heal: r.heal });
      if (r.reward) return go('reward', { kind: r.reward, title: 'SALVAGE', sub: '' });
      nodeDone();
    }
    return;
  }
  const n = d.choices.length;
  const step = fb.H < 240 ? 16 : 18, cy0 = Math.min(fb.H - 22 - n * step, evLayout(this).below);
  this.menu.set(d.choices.map((c, i) => ({ x: fb.W / 2 - 90, y: cy0 + i * step, w: 180, h: 14, disabled: c.need ? !c.need(run) : false })));
  const k = this.menu.update();
  if (k < 0 || this.t < 0.4) return;
  const rng = runRng(run);
  this.result = d.choices[k].go(run, rng) ?? { text: '' };
  saveRng(run, rng);
  this.t = 0;
  sfx(this.result.fight ? 'warning' : 'ui_select');
};
ev.draw = function () {
  const run = G.run, t = this.t, d = this.def;
  menuBg(t * 0.3, run.sector, { speed: 3 });
  shadeRect(0, 0, fb.W, fb.H, 0.5);
  runStrip(run);
  const { pw, px, ph, lines } = evLayout(this);
  panel(px, 24, pw, ph, { fill: C.n, border: C.u, accent: C.U });
  spr('node_event', px + 12, 36);
  text(d.title, px + 22, 32, { font: 'big', color: C.U });
  const shown = Math.floor(t * 70);
  let used = 0;
  lines.forEach((l, i) => { const take = Math.max(0, Math.min(l.length, shown - used)); used += l.length; if (take) text(l.slice(0, take), px + 10, 48 + i * 9, { color: C.l }); });
  if (this.result) {
    const r = this.result;
    let y = 48 + lines.length * 9 + 6;
    if (r.fight) text('PREPARE FOR COMBAT', px + 10, y, { color: C.P });
    else if (r.reward) text('A MOD AWAITS', px + 10, y, { color: C.Y });
    this.menu.items.forEach((m, i) => button(m, r.fight ? 'FIGHT' : 'CONTINUE', { focus: this.menu.isFocus(i), t, accent: r.fight ? C.P : C.C }));
    return;
  }
  this.menu.items.forEach((m, i) => {
    const c = d.choices[i];
    button(m, c.label, { focus: this.menu.isFocus(i), disabled: m.disabled, t, accent: C.u });
    if (this.menu.isFocus(i) && c.hint) text(c.hint, fb.W / 2, Math.min(fb.H - 9, this.menu.items[n0(this)].y + 19), { align: 'c', color: m.disabled ? C.m : C.G });
  });
};

const n0 = (sc) => sc.menu.items.length - 1;

// ------------------------------------------------------------ dock
const dk = {};
register('dock', dk);
dk.enter = function () {
  this.t = 0; this.menu = new Menu(); this.refit = null;
  const run = G.run; this.heal = run.heat >= 4 ? 1 : 2;
  playMusic('map');
};
dk.update = function (dt) {
  this.t += dt;
  const run = G.run;
  if (this.refit) {
    const cards = cardsRow(this.refit.length, 50);
    this.menu.set(cards);
    if (hit('back')) { this.refit = null; sfx('ui_back'); return; }
    const k = this.menu.update();
    if (k >= 0) { addMod(run, this.refit[k]); sfx('mod_pick'); nodeDone(); }
    return;
  }
  const full = run.hp >= maxHp(run);
  this.menu.set([{ x: fb.W / 2 - 104, y: 110, w: 100, h: 40, id: 'repair', disabled: full }, { x: fb.W / 2 + 4, y: 110, w: 100, h: 40, id: 'refit' }]);
  if (full && this.menu.focus === 0) this.menu.focus = 1;
  const k = this.menu.update();
  if (k === 0) { run.hp = Math.min(maxHp(run), run.hp + this.heal); sfx('repair'); nodeDone(); }
  if (k === 1) { const rng = runRng(run); this.refit = rollMods(run, rng, 3, { C: 0, R: 0.7, E: 0.3 }).map((m) => m.id); saveRng(run, rng); this.menu.focus = 0; }
};
dk.draw = function () {
  const run = G.run, t = this.t;
  menuBg(t * 0.3, run.sector, { speed: 3 });
  shadeRect(0, 0, fb.W, fb.H, 0.4);
  runStrip(run);
  if (this.refit) {
    header('REFIT', 'pick one rare system', { y: 22, color: C.C });
    this.menu.items.forEach((r, i) => modCard(r, this.refit[i], { focus: this.menu.isFocus(i), have: run.mods[this.refit[i]] ?? 0 }));
    hint(keyName('back') + ' back');
    return;
  }
  header('REPAIR DOCK', 'the last safe harbour before the guardian', { y: 22, color: C.h, accent: C.h });
  glow(fb.W / 2, 80, 30, C.h, 0.2);
  spr('node_dock', fb.W / 2, 78, 0, { light: 0.3 });
  this.menu.items.forEach((r, i) => {
    const f = this.menu.isFocus(i), rep = r.id === 'repair';
    panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? (rep ? C.h : C.C) : C.m });
    text(rep ? 'REPAIR' : 'REFIT', r.x + r.w / 2, r.y + 7, { font: 'big', align: 'c', color: r.disabled ? C.m : f ? C.w : C.l });
    text(rep ? (r.disabled ? 'hull is full' : `+${this.heal} hull`) : 'choose a rare mod', r.x + r.w / 2, r.y + 20, { align: 'c', color: r.disabled ? C.m : C.G });
  });
  void rect; void MOD;
};
