// Settings (scene + overlay), hangar and codex.
import { register, go } from './manager.js';
import { menuBg, header, hint } from './common.js';
import { fb, rect, shadeRect, glow } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text, wrap } from '../gfx/font.js';
import { spr, SPR, animFrame } from '../gfx/sprites.js';
import { Menu, button, slider, panel, backButton, drawBackButton, keyName, inRect } from '../ui/ui.js';
import { input, hit } from '../core/input.js';
import { profile, saveProfile, resetProfile } from '../core/save.js';
import { applyVolumes, sfx } from '../audio/audio.js';
import { screen } from '../gfx/present.js';
import { HANGAR, SHIPS, ENEMIES, BOSSES, SECTOR_POOL } from '../game/data.js';

// ------------------------------------------------------------ settings
const OPTS = [
  { id: 'master', label: 'MASTER VOLUME', kind: 'slider' },
  { id: 'music', label: 'MUSIC', kind: 'slider' },
  { id: 'sfx', label: 'SOUND EFFECTS', kind: 'slider' },
  { id: 'shake', label: 'SCREEN SHAKE', kind: 'slider' },
  { id: 'flash', label: 'FLASHES', kind: 'slider' },
  { id: 'bloom', label: 'GLOW', kind: 'slider' },
  { id: 'autofire', label: 'AUTO-FIRE', kind: 'toggle', desc: 'Guns fire on their own. Off: hold the mouse button.' },
  { id: 'aimAssist', label: 'AIM ASSIST', kind: 'toggle', desc: 'Stick aim snaps gently toward nearby hostiles.' },
  { id: 'assist', label: 'ASSIST MODE', kind: 'toggle', desc: 'Hostile shots 20% slower, longer recovery after hits.' },
  { id: 'showFps', label: 'SHOW FPS', kind: 'toggle' },
  { id: 'fullscreen', label: 'FULLSCREEN', kind: 'action' },
  { id: 'reset', label: 'ERASE ALL PROGRESS', kind: 'action', scene: true, desc: 'Deletes scrap, unlocks and records. Press twice.' },
  { id: 'back', label: 'BACK', kind: 'action' },
];
export class SettingsPanel {
  constructor(overlay = false) { this.overlay = overlay; this.menu = new Menu(); this.t = 0; this.armReset = 0; }
  opts() { return OPTS.filter((o) => !(this.overlay && o.scene)); }
  update(dt) {
    this.t += dt; this.armReset = Math.max(0, this.armReset - dt);
    const s = profile.settings, list = this.opts(), w = Math.min(240, fb.W - 20), x = Math.round(fb.W / 2 - w / 2), y0 = 26;
    // rows tighten on short screens so the hint line below never overlaps them
    const step = Math.max(12, Math.min(14, Math.floor((fb.H - y0 - 22) / list.length)));
    const rows = list.map((o, i) => ({ x, y: y0 + i * step, w, h: step - 2 }));
    this.menu.set(rows);
    if (hit('back')) { sfx('ui_back'); this.close(); return true; }
    const f = list[this.menu.focus];
    const adj = (d) => { if (f.kind === 'slider') { s[f.id] = Math.round(Math.max(0, Math.min(1, s[f.id] + d)) * 10) / 10; this.apply(); sfx('ui_move'); } else if (f.kind === 'toggle' && d) { s[f.id] = !s[f.id]; sfx('ui_move'); } };
    if (hit('left')) adj(-0.1);
    if (hit('right')) adj(0.1);
    // drag a slider with the mouse
    if (input.mouse.down && f.kind === 'slider' && inRect(input.mouse.x, input.mouse.y, rows[this.menu.focus])) {
      const r = rows[this.menu.focus], bw = Math.min(80, Math.floor(r.w * 0.42)), bx = r.x + r.w - bw - 28;
      if (input.mouse.x >= bx - 4) { s[f.id] = Math.round(Math.max(0, Math.min(1, (input.mouse.x - bx) / bw)) * 10) / 10; this.apply(); }
    }
    const k = this.menu.update();
    if (k < 0) return false;
    const o = list[k];
    if (o.kind === 'toggle') { s[o.id] = !s[o.id]; }
    else if (o.id === 'fullscreen') { try { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen(); } catch { /* not allowed */ } }
    else if (o.id === 'reset') { if (this.armReset > 0) { resetProfile(); this.armReset = 0; sfx('shield_break'); } else this.armReset = 2.5; }
    else if (o.id === 'back') { this.close(); return true; }
    saveProfile();
    return false;
  }
  apply() { const s = profile.settings; applyVolumes({ master: s.master, music: s.music, sfx: s.sfx }); screen.bloom = s.bloom; saveProfile(); }
  close() { this.apply(); saveProfile(true); }
  draw() {
    if (this.overlay) shadeRect(0, 0, fb.W, fb.H, 0.75);
    header('SETTINGS', null, { y: 10 });
    const s = profile.settings, list = this.opts();
    this.menu.items.forEach((r, i) => {
      const o = list[i], f = this.menu.isFocus(i);
      if (o.kind === 'slider') slider(r, s[o.id], o.label, { focus: f });
      else if (o.kind === 'toggle') {
        panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? C.C : C.m });
        const ty = r.y + Math.floor((r.h - 5) / 2);
        text(o.label, r.x + 6, ty, { color: f ? C.w : C.l });
        text(s[o.id] ? 'ON' : 'OFF', r.x + r.w - 6, ty, { align: 'r', color: s[o.id] ? C.C : C.g });
      } else {
        const lab = o.id === 'reset' && this.armReset > 0 ? 'PRESS AGAIN TO ERASE' : o.label;
        button(r, lab, { focus: f, t: this.t, accent: o.id === 'reset' ? C.P : C.C });
      }
    });
    const f = list[this.menu.focus];
    const last = this.menu.items[this.menu.items.length - 1];
    hint(f?.desc ?? (f?.kind === 'slider' ? 'LEFT / RIGHT to adjust' : keyName('confirm') + ' to change'), last ? Math.max(last.y + last.h + 4, fb.H - 10) : fb.H - 10);
  }
}
const st = {};
register('settings', st);
st.enter = function () { this.p = new SettingsPanel(false); this.t = 0; };
st.update = function (dt) { this.t += dt; if (this.p.update(dt)) go('title'); };
st.draw = function () { menuBg(this.t, 0); shadeRect(0, 0, fb.W, fb.H, 0.3); this.p.draw(); };

// ------------------------------------------------------------ hangar
const hg = {};
register('hangar', hg);
const owned = (it) => it.kind === 'ship' ? profile.ships.includes(it.ship) : it.kind === 'pack' ? profile.unlockedMods.includes(it.id) : (profile.upgrades[it.id] ?? 0) >= it.max;
const costOf = (it) => it.kind === 'upg' ? it.cost[profile.upgrades[it.id] ?? 0] : it.cost;
hg.enter = function () { this.t = 0; this.menu = new Menu(); this.flashT = 0; };
hg.update = function (dt) {
  this.t += dt; this.flashT -= dt;
  if (backButton(this.t)) return go('title');
  const cols = 2, w = Math.min(170, Math.floor((fb.W - 24) / cols) - 4), x0 = Math.round(fb.W / 2 - (cols * w + 6) / 2);
  this.menu.set(HANGAR.map((it, i) => ({ x: x0 + (i % cols) * (w + 6), y: 30 + Math.floor(i / cols) * 30, w, h: 26 })));
  const k = this.menu.update();
  if (k < 0) return;
  const it = HANGAR[k];
  if (owned(it)) { sfx('ui_deny'); return; }
  const c = costOf(it);
  if (profile.scrap < c) { sfx('ui_deny'); this.flashT = 0.6; return; }
  profile.scrap -= c;
  if (it.kind === 'ship') profile.ships.push(it.ship);
  else if (it.kind === 'pack') profile.unlockedMods.push(it.id);
  else profile.upgrades[it.id] = (profile.upgrades[it.id] ?? 0) + 1;
  sfx('ui_buy'); sfx('levelup');
  saveProfile(true);
};
hg.draw = function () {
  const t = this.t;
  menuBg(t, 0);
  header('HANGAR', 'scrap is earned at the end of every run');
  spr('hud_scrap', fb.W - 10, 10);
  text(String(profile.scrap), fb.W - 16, 7, { align: 'r', color: this.flashT > 0 && (t * 10) % 2 < 1 ? C.P : C.l });
  this.menu.items.forEach((r, i) => {
    const it = HANGAR[i], f = this.menu.isFocus(i), own = owned(it), c = costOf(it), afford = profile.scrap >= c;
    panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? (own ? C.g : afford ? C.C : C.R) : C.m });
    if (it.kind === 'ship') spr(SHIPS[it.ship].spr, r.x + 12, r.y + 13, -Math.PI / 2, own ? undefined : { solid: C.g });
    else spr(it.kind === 'pack' ? 'ic_ring' : it.id === 'reserve' ? 'ic_hull' : it.id === 'funding' ? 'ic_credit' : it.id === 'insight' ? 'ic_multi' : 'ic_bounce', r.x + 12, r.y + 13, 0, own ? { solid: C.g } : undefined);
    text(it.name + (it.kind === 'upg' && it.max > 1 ? ` ${profile.upgrades[it.id] ?? 0}/${it.max}` : ''), r.x + 24, r.y + 4, { color: own ? C.g : f ? C.w : C.l });
    const d = wrap(it.desc.replace('\n', ' '), r.w - 30);
    d.slice(0, 2).forEach((l, j) => text(l, r.x + 24, r.y + 12 + j * 7, { color: C.g }));
    if (own) text('OWNED', r.x + r.w - 5, r.y + 4, { align: 'r', color: C.h });
    else { text(String(c), r.x + r.w - 5, r.y + 4, { align: 'r', color: afford ? C.Y : C.R }); }
  });
  hint(keyName('confirm') + ' buy   ' + keyName('back') + ' back');
  drawBackButton();
};

// ------------------------------------------------------------ codex
const cx = {};
register('codex', cx);
const CODEX = [
  ...[1, 2, 3].flatMap((s) => SECTOR_POOL[s].filter((id) => ENEMIES[id].sector === s).map((id) => ({ id, kind: 'enemy', sector: s }))),
  ...Object.keys(BOSSES).map((id) => ({ id, kind: 'boss', sector: BOSSES[id].sector })),
];
cx.enter = function () { this.t = 0; this.menu = new Menu(); };
cx.update = function (dt) {
  this.t += dt;
  if (backButton(this.t)) return go('title');
  const cols = 6, s = 22, x0 = 10, y0 = 30;
  this.menu.set(CODEX.map((c, i) => ({ x: x0 + (i % cols) * (s + 3), y: y0 + Math.floor(i / cols) * (s + 3), w: s, h: s })));
  this.menu.update();
};
cx.draw = function () {
  const t = this.t;
  menuBg(t, 0);
  header('CODEX', null);
  drawBackButton();
  const seenN = CODEX.filter((c) => profile.seen[c.kind === 'boss' ? 'boss_' + c.id : c.id]).length;
  text(`${seenN} / ${CODEX.length} ENCOUNTERED`, fb.W - 8, 8, { align: 'r', color: C.g });
  this.menu.items.forEach((r, i) => {
    const c = CODEX[i], seen = profile.seen[c.kind === 'boss' ? 'boss_' + c.id : c.id], f = this.menu.isFocus(i);
    panel(r.x, r.y, r.w, r.h, { fill: f ? C.N : C.n, border: f ? C.C : c.kind === 'boss' ? C.R : C.m, hi: false });
    const name = c.kind === 'boss' ? BOSSES[c.id].spr : ENEMIES[c.id].spr, img = c.id === 'razor' ? animFrame('razor', 0) : SPR[name];
    if (img) {
      // anything too big for a cell shows a short name instead
      if (Math.max(img.w, img.h) > r.w + 2) text(seen ? (c.kind === 'boss' ? BOSSES : ENEMIES)[c.id].name.split(' ')[0].slice(0, 4) : '?', r.x + r.w / 2, r.y + 9, { align: 'c', color: seen ? (c.kind === 'boss' ? C.P : C.l) : C.m });
      else spr(img, r.x + r.w / 2, r.y + r.h / 2, 0, seen ? undefined : { solid: C.m });
    }
  });
  // detail
  const c = CODEX[this.menu.focus], seen = profile.seen[c.kind === 'boss' ? 'boss_' + c.id : c.id];
  const px = 10 + 6 * 25 + 8, pw = fb.W - px - 8, py = 30;
  panel(px, py, pw, fb.H - py - 22, { fill: C.n, border: C.m });
  if (!seen) { text('NOT YET ENCOUNTERED', px + pw / 2, py + 40, { align: 'c', color: C.g }); return; }
  const def = c.kind === 'boss' ? BOSSES[c.id] : ENEMIES[c.id];
  const img = c.id === 'razor' ? animFrame('razor', t * 1000) : SPR[def.spr];
  // big sprites push the text down instead of poking out of the panel
  const ih = img ? Math.max(img.w, img.h) : 20, iy = py + Math.max(34, Math.ceil(ih / 2) + 6), ny = Math.max(py + 66, iy + Math.ceil(ih / 2) + 8);
  glow(px + pw / 2, iy, 28, c.kind === 'boss' ? C.R : C.r, 0.4);
  if (img) spr(img, px + pw / 2, iy + Math.round(Math.sin(t * 2)), 0);
  text(def.name, px + pw / 2, ny, { font: 'big', align: 'c', color: C.w });
  text(c.kind === 'boss' ? def.title : 'SECTOR ' + c.sector, px + pw / 2, ny + 10, { align: 'c', color: c.kind === 'boss' ? C.P : C.g });
  def.desc.split('\n').forEach((l, i) => text(l, px + pw / 2, ny + 22 + i * 8, { align: 'c', color: C.l }));
  const kills = c.kind === 'boss' ? (profile.seen['boss_' + c.id + '_kill'] ? 'DEFEATED' : 'UNDEFEATED') : 'DESTROYED: ' + (profile.kills[c.id] ?? 0);
  text(kills, px + pw / 2, fb.H - 34, { align: 'c', color: C.Y });
  void rect;
};
