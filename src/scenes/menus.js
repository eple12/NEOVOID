// Title, mode select and ship select.
import { register, go } from './manager.js';
import { G, menuBg, header, logo, hint } from './common.js';
import { startRun, continueRun, todayKey } from './flow.js';
import { fb, rect, blit, glow, shadeRect, pset } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text, textWidth, wrap } from '../gfx/font.js';
import { spr, SPR } from '../gfx/sprites.js';
import { Menu, button, panel, backButton, drawBackButton, keyName, bar } from '../ui/ui.js';
import { input, hit } from '../core/input.js';
import { profile, saveProfile } from '../core/save.js';
import { playMusic } from '../audio/music.js';
import { audio, sfx } from '../audio/audio.js';
import { SHIPS, SHIP_ORDER, HEAT } from '../game/data.js';
import { hashStr } from '../core/rng.js';
import { TAU } from '../core/math.js';
import { vr } from '../core/rng.js';

// ------------------------------------------------------------ title
const title = { t: 0 };
register('title', title);
title.enter = function () {
  this.t = 0; this.menu = new Menu(); this.ready = !!audio.ctx; this.sub = null;
  this.ships = [];
  if (this.ready) playMusic('title');
};
title.items = function () {
  if (this.sub === 'modes') {
    const rushOpen = (profile.wins ?? 0) > 0 || Object.keys(profile.seen).some((k) => k.endsWith('_kill'));
    const d = profile.daily[todayKey()];
    return [
      { id: 'survival', label: 'SURVIVAL', desc: 'Endless waves. Level up as you collect credits.\nBest: ' + fmtT(profile.survivalBestTime ?? 0) },
      { id: 'daily', label: 'DAILY RUN', desc: 'One seed for everyone today. A fixed ship, heat 1.\n' + (d ? 'Today\'s best: ' + d : 'Not played today.') },
      { id: 'bossrush', label: 'BOSS RUSH', desc: rushOpen ? 'All seven guardians, back to back.\nBest: ' + (profile.bossRushBest ?? 0) + ' / 7' : 'Destroy any guardian to unlock.', disabled: !rushOpen },
      { id: 'back', label: 'BACK' },
    ];
  }
  const l = [];
  if (profile.activeRun) l.push({ id: 'continue', label: 'CONTINUE', desc: 'Resume your run: sector ' + profile.activeRun.sector + ', ' + SHIPS[profile.activeRun.ship].name + '.' });
  l.push({ id: 'new', label: 'NEW RUN', desc: 'Three sectors. Seven guardians. One Void Heart.' });
  l.push({ id: 'modes', label: 'MORE MODES', desc: 'Survival, the daily run and boss rush.' });
  l.push({ id: 'hangar', label: 'HANGAR', desc: 'Spend scrap on ships, mod packs and upgrades.' });
  l.push({ id: 'codex', label: 'CODEX', desc: 'Everything you have met out there.' });
  l.push({ id: 'settings', label: 'SETTINGS', desc: 'Audio, controls, accessibility.' });
  return l;
};
title.update = function (dt) {
  this.t += dt;
  if (!this.ready) {
    if (input.anyKey || input.mouse.clicked || audio.ctx) { this.ready = true; sfx('ui_select'); playMusic('title'); }
    return;
  }
  // ambient ships
  if (Math.random() < dt * 0.5 && this.ships.length < 4) this.ships.push({ x: -20, y: vr(40, fb.H - 40), s: vr(30, 70), spr: Math.random() < 0.7 ? 'ship_vanguard' : 'mite', a: vr(-0.15, 0.15), t: 0 });
  for (const s of this.ships) { s.x += Math.cos(s.a) * s.s * dt; s.y += Math.sin(s.a) * s.s * dt; s.t += dt; }
  this.ships = this.ships.filter((s) => s.x < fb.W + 30);
  const items = this.items(), bw = 110, { y0, step } = titleLayout(items.length);
  this.menu.set(items.map((it, i) => ({ x: Math.round(fb.W / 2 - bw / 2), y: y0 + i * step, w: bw, h: 13, disabled: it.disabled })));
  if (this.sub && hit('back')) { this.sub = null; this.menu.focus = 0; sfx('ui_back'); return; }
  const k = this.menu.update();
  if (k < 0) return;
  const id = items[k].id;
  if (id === 'continue') continueRun();
  else if (id === 'new') go('select', { mode: 'run' });
  else if (id === 'modes') { this.sub = 'modes'; this.menu.focus = 0; }
  else if (id === 'back') { this.sub = null; this.menu.focus = 0; }
  else if (id === 'hangar') go('hangar');
  else if (id === 'codex') go('codex');
  else if (id === 'settings') go('settings');
  else if (id === 'survival') go('select', { mode: 'survival' });
  else if (id === 'daily') startRun({ mode: 'daily' });
  else if (id === 'bossrush') go('select', { mode: 'bossrush' });
};
// logo, buttons and the focused button's description stacked as one block, so nothing
// collides on short screens (fullscreen 1080p gives a 216 px tall view)
function titleLayout(n) {
  const L = logo(), step = fb.H < 240 ? 15 : 16;
  const block = L.h + 16 + n * step + 20;
  const ly = Math.max(6, Math.min(Math.round(fb.H * 0.2), Math.round((fb.H - block) / 2)));
  return { ly, y0: ly + L.h + 16, step, descY: ly + L.h + 16 + n * step + 4 };
}
title.draw = function () {
  const t = this.t;
  menuBg(t, 0, { speed: 10 });
  for (const s of this.ships) spr(s.spr, s.x, s.y, s.a, { solid: C.N });
  const L = logo(), lx = Math.round(fb.W / 2 - L.w / 2), ly = this.ready ? titleLayout(this.items().length).ly : Math.round(fb.H * 0.2);
  glow(fb.W / 2, ly + L.h / 2, 60, C.b, 0.35);
  // glitch slices now and then
  const g = (t % 4) > 3.82;
  blit(L, lx + (g ? Math.round(vr(-3, 3)) : 0), ly, { light: 0.25 });
  if (g) { const y = ly + Math.floor(vr(0, L.h)); shadeRect(lx - 4, y, L.w + 8, 2, 0.6); }
  text('A VOID SHOOTER', fb.W / 2, ly + L.h + 5, { align: 'c', color: C.g });
  if (!this.ready) {
    if ((t * 2) % 2 < 1.3) text(input.device === 'touch' ? 'TAP TO START' : 'PRESS ANY KEY', fb.W / 2, fb.H * 0.62, { font: 'big', align: 'c', color: C.l, shadow: C.k });
    if (fb.H > fb.W * 1.2 && matchMedia('(pointer: coarse)').matches) text('TURN YOUR PHONE SIDEWAYS FOR THE BEST VIEW', fb.W / 2, fb.H * 0.62 + 16, { align: 'c', color: C.g });
    text('v2.0', 4, fb.H - 9, { color: C.m });
    return;
  }
  const items = this.items();
  // the list can switch (main <-> MORE MODES) after the menu was laid out this frame
  this.menu.items.forEach((r, i) => { if (items[i]) button(r, items[i].label, { focus: this.menu.isFocus(i), disabled: items[i].disabled, t }); });
  const f = items[this.menu.focus];
  if (f?.desc) { let y = Math.min(fb.H - 26, titleLayout(items.length).descY); for (const l of f.desc.split('\n')) { text(l, fb.W / 2, y, { align: 'c', color: C.G }); y += 8; } }
  // scrap counter
  spr('hud_scrap', fb.W - 10, 10); text(String(profile.scrap), fb.W - 16, 7, { align: 'r', color: C.l });
  text('v2.0', 4, fb.H - 9, { color: C.m });
};
const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

// ------------------------------------------------------------ ship select (+ heat)
const sel = {};
register('select', sel);
sel.enter = function (a) {
  this.mode = a.mode ?? 'run'; this.t = 0; this.menu = new Menu();
  this.ship = Math.max(0, SHIP_ORDER.indexOf(profile.lastShip));
  this.heat = Math.min(profile.lastHeat ?? 0, profile.heatUnlocked ?? 0);
  this.focusShip = true;
};
sel.update = function (dt) {
  this.t += dt;
  if (backButton(this.t)) return go('title');
  const n = SHIP_ORDER.length, cw = Math.min(92, Math.floor((fb.W - 30) / n) - 6), gap = 6, x0 = Math.round(fb.W / 2 - (n * cw + (n - 1) * gap) / 2), y = 30;
  const items = SHIP_ORDER.map((id, i) => ({ x: x0 + i * (cw + gap), y, w: cw, h: 50, id }));
  const heatOn = this.mode === 'run' && profile.heatUnlocked > 0;
  if (heatOn) items.push({ x: fb.W / 2 - 70, y: fb.H - 52, w: 140, h: 13, id: 'heat' });
  items.push({ x: fb.W / 2 - 50, y: fb.H - 34, w: 100, h: 16, id: 'launch' });
  this.menu.set(items);
  if (this.menu.focus === items.length - 1 && false) return;
  // left/right on heat row adjusts
  const f = items[this.menu.focus];
  if (f?.id === 'heat') {
    if (hit('left') && this.heat > 0) { this.heat--; sfx('ui_move'); }
    if (hit('right') && this.heat < profile.heatUnlocked) { this.heat++; sfx('ui_move'); }
  }
  const k = this.menu.update();
  if (f && SHIP_ORDER.includes(f.id)) this.ship = SHIP_ORDER.indexOf(f.id);
  if (k < 0) return;
  const it = items[k];
  if (SHIP_ORDER.includes(it.id)) {
    this.ship = k;
    if (!profile.ships.includes(it.id)) { sfx('ui_deny'); return; }
    this.menu.focus = items.length - 1;
  } else if (it.id === 'heat') { this.heat = (this.heat + 1) % (profile.heatUnlocked + 1); }
  else if (it.id === 'launch') {
    const ship = SHIP_ORDER[this.ship];
    if (!profile.ships.includes(ship)) { sfx('ui_deny'); return; }
    sfx('whoosh');
    if (this.mode === 'survival') { G.run = null; go('combat', { survival: true, ship }); }
    else startRun({ ship, heat: this.heat, mode: this.mode });
  }
};
sel.draw = function () {
  const t = this.t;
  menuBg(t, 0);
  header(this.mode === 'survival' ? 'SURVIVAL' : this.mode === 'bossrush' ? 'BOSS RUSH' : 'CHOOSE YOUR SHIP', null);
  this.menu.items.forEach((r, i) => {
    if (!SHIP_ORDER.includes(r.id)) return;
    const S = SHIPS[r.id], owned = profile.ships.includes(r.id), f = this.menu.isFocus(i) || (this.ship === i && !SHIP_ORDER.includes(this.menu.items[this.menu.focus]?.id));
    panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? (owned ? C.C : C.m) : C.m, accent: this.ship === i && owned ? C.C : undefined });
    const cx = r.x + r.w / 2;
    if (f && owned) glow(cx, r.y + 24, 20, C.c, 0.4);
    spr(S.spr, cx, r.y + 16 + Math.round(Math.sin(t * 2 + i) * 1.5), -Math.PI / 2, owned ? undefined : { solid: C.N });
    text(owned ? S.name : '???', cx, r.y + 31, { align: 'c', color: owned ? (f ? C.w : C.l) : C.g });
    if (!owned) { spr('hud_scrap', cx - 12, r.y + 43); text(String(S.cost), cx - 6, r.y + 40, { color: C.g }); }
    else text(profile.winsByShip[r.id] ? 'WINS ' + profile.winsByShip[r.id] : S.role, cx, r.y + 40, { align: 'c', color: profile.winsByShip[r.id] ? C.Y : C.c });
  });
  // the highlighted ship, large
  const S = SHIP_ORDER[this.ship] && SHIPS[SHIP_ORDER[this.ship]], owned = profile.ships.includes(S.id);
  const heatOn = this.menu.items.some((r) => r.id === 'heat');
  const py = 86, ph = Math.min(110, fb.H - py - (heatOn ? 66 : 44)), px = Math.round(fb.W / 2 - 150);
  panel(px, py, 300, ph, { fill: C.K, border: C.N, hi: false });
  const bx = px + 52, by = py + ph / 2;
  glow(bx, by, 34, owned ? C.b : C.N, 0.45);
  for (let i = 0; i < 4; i++) { const d = (t * 50 + i * 7) % 28; rect(bx - 34 - d, by - 1 + (i % 2) * 2 - 1, 3, 2, owned ? (d < 8 ? C.C : C.c) : C.m, 1 - d / 28); }
  spr(S.spr, bx, by + Math.round(Math.sin(t * 2) * 2), 0, owned ? { scale: 3 } : { scale: 3, solid: C.N });
  const tx = px + 104;
  if (owned) {
    text(S.name, tx, py + 8, { font: 'big', color: C.w });
    text(S.role, tx + textWidth(S.name, 'big') + 6, py + 10, { color: C.c });
    const lines = S.blurb.split('\n');
    lines.forEach((l, i) => text(l, tx, py + 22 + i * 8, { color: l.startsWith('SPECIAL') || i === lines.length - 1 && !lines[0].startsWith('SPECIAL') && i > 1 ? C.Y : C.l }));
    // stats sit on one row so the panel stays short enough for 216 px tall screens
    const sy = Math.min(py + ph - 11, py + 22 + lines.length * 8 + 6);
    const stat = (label, v, xx) => { text(label, xx, sy, { color: C.g }); for (let i = 0; i < 6; i++) rect(xx + textWidth(label) + 4 + i * 4, sy, 3, 5, i < v ? C.C : C.N); };
    stat('HULL', S.hp, tx);
    stat('SPEED', Math.round((S.speed - 100) / 4), tx + 62);
    stat('POWER', { vanguard: 3, halberd: 4, prism: 5, warden: 3 }[S.id], tx + 128);
  } else {
    text('LOCKED', tx, py + 8, { font: 'big', color: C.g });
    text('Unlock this ship in the HANGAR\nwith scrap earned from runs.', tx, py + 24, { color: C.g });
  }
  this.menu.items.forEach((r, i) => {
    if (r.id === 'heat') {
      const f = this.menu.isFocus(i);
      panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? C.P : C.m });
      text('< ' + HEAT[this.heat].name + ' >', r.x + r.w / 2, r.y + 4, { align: 'c', color: this.heat ? C.P : C.l });
      text(HEAT[this.heat].desc + (this.heat > 1 ? ' (and all below)' : ''), fb.W / 2, r.y - 9, { align: 'c', color: C.g });
    }
    if (r.id === 'launch') button(r, this.mode === 'survival' ? 'START' : 'LAUNCH', { focus: this.menu.isFocus(i), t, disabled: !owned, accent: C.Y });
  });
  hint(keyName('confirm') + ' select   ' + keyName('back') + ' back', fb.H - 9);
  drawBackButton();
};
void hashStr; void TAU; void pset; void bar; void textWidth; void wrap; void saveProfile; void SPR;
