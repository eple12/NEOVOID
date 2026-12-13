// Results (game over / mode end) and the ending.
import { register, go } from './manager.js';
import { G, menuBg, header, hint, runStrip } from './common.js';
import { fb, rect, shadeRect, glow, disc } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text } from '../gfx/font.js';
import { spr } from '../gfx/sprites.js';
import { Menu, button, panel, keyName } from '../ui/ui.js';
import { input, hit } from '../core/input.js';
import { playMusic, stinger } from '../audio/music.js';
import { sfx } from '../audio/audio.js';
import { SHIPS, BOSSES, ENEMIES, SECTORS } from '../game/data.js';
import { startRun } from './flow.js';
import { profile } from '../core/save.js';
import { vr } from '../core/rng.js';

const fmtT = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const KILLER = (k) => (!k ? 'UNKNOWN' : ENEMIES[k]?.name ?? { shot: 'HOSTILE FIRE', laser: 'A LASER', wave: 'A SHOCKWAVE', zone: 'A BLAST', slam: 'A SLAM', boss: 'A GUARDIAN', tether: 'A TETHER BEAM', link: 'THE TWIN LINK', bossarm: 'COLOSSUS ARM' }[k] ?? k.toUpperCase());

const rs = {};
register('results', rs);
rs.enter = function (a) {
  this.a = a; this.t = 0; this.menu = new Menu(); this.counted = 0;
  this.rows = buildRows(a);
  playMusic(null);
  if (!a.won) setTimeout(() => playMusic('map'), 2500);
};
rs.update = function (dt) {
  this.t += dt;
  const prev = this.counted;
  this.counted = Math.min(this.a.scrap, Math.floor(Math.max(0, this.t - 0.8) * 120));
  if (this.counted > prev && Math.floor(this.counted / 5) !== Math.floor(prev / 5)) sfx('credit', { vol: 0.4 });
  const by = Math.min(fb.H - 18, 32 + resultsPanelH(this));
  const items = [{ x: fb.W / 2 - 104, y: by, w: 100, h: 14, id: 'again' }, { x: fb.W / 2 + 4, y: by, w: 100, h: 14, id: 'title' }];
  this.menu.set(items);
  if (this.t < 1) return;
  const k = this.menu.update();
  if (k === 0) {
    if (this.a.survival) go('combat', { survival: true, ship: this.a.ship });
    else if (G.run?.mode === 'daily') startRun({ mode: 'daily' });
    else go('select', { mode: G.run?.mode ?? 'run' });
  }
  if (k === 1) go('title');
};
// panel height: rows, the scrap line, then one line per notice (record / heat unlock)
const notices = (a) => (a.rec?.new ? 1 : 0) + (a.rec?.heat ? 1 : 0);
const resultsPanelH = (sc) => Math.min(fb.H - 32 - 22, 32 + sc.rows.length * 10 + 26 + notices(sc.a) * 9) + 6;
function buildRows(a) {
  const run = G.run, won = a.won, rows = [];
  if (a.survival) rows.push(['TIME', fmtT(a.time)], ['DESTROYED', a.kills], ['BEST', fmtT(profile.survivalBestTime ?? 0)]);
  else if (run) {
    const s = run.stats;
    if (run.mode === 'bossrush') rows.push(['GUARDIANS', `${run.rushIdx} / 7`]);
    else rows.push(['REACHED', run.sector >= 4 ? 'THE VOID HEART' : 'SECTOR ' + run.sector + ' - ' + SECTORS[run.sector].name]);
    rows.push(['NODES CLEARED', s.nodes], ['DESTROYED', s.kills], ['CREDITS EARNED', s.credits], ['GUARDIANS', s.bosses.length ? s.bosses.map((b) => BOSSES[b].name).join(', ') : 'NONE']);
    if (!won && run.killedBy) rows.push(['LOST TO', KILLER(run.killedBy)]);
    if (run.mode === 'daily') rows.push(['SCORE', a.score]);
    if (run.heat) rows.push(['HEAT', run.heat]);
  }
  return rows;
}
rs.draw = function () {
  const t = this.t, a = this.a, run = G.run;
  menuBg(t * 0.2, a.survival ? 0 : run?.sector ?? 0, { speed: 2 });
  shadeRect(0, 0, fb.W, fb.H, 0.55);
  const won = a.won;
  header(a.survival ? 'SURVIVAL OVER' : won ? 'VICTORY' : 'SIGNAL LOST', null, { y: 14, color: won ? C.Y : C.P, accent: won ? C.Y : C.P });
  const pw = Math.min(260, fb.W - 20), px = Math.round(fb.W / 2 - pw / 2), py = 32;
  const rows = this.rows;
  panel(px, py, pw, resultsPanelH(this) - 6, { fill: C.n, border: C.m });
  if (a.survival) spr(SHIPS[a.ship].spr, fb.W / 2, py + 16, -Math.PI / 2); else if (run) spr(SHIPS[run.ship].spr, fb.W / 2, py + 16, -Math.PI / 2);
  let y = py + 32;
  rows.forEach(([k, v], i) => {
    if (t >= 0.3 + i * 0.12) {
      text(k, px + 10, y, { color: C.g });
      const vs = String(v), vv = vs.length > 34 ? vs.slice(0, 33) + '...' : vs;
      text(vv, px + pw - 10, y, { align: 'r', color: C.l });
    }
    y += 10;
  });
  y += 4;
  rect(px + 10, y, pw - 20, 1, C.m); y += 6;
  spr('hud_scrap', px + 14, y + 3);
  text('SCRAP', px + 22, y, { color: C.l });
  text('+' + this.counted, px + pw - 10, y, { align: 'r', color: C.Y, font: 'big' });
  let ny = y + 13;
  if (a.rec?.new) { text('NEW RECORD', fb.W / 2, ny, { align: 'c', color: (t * 4) % 2 < 1 ? C.Y : C.w }); ny += 9; }
  if (a.rec?.heat) text('HEAT ' + a.rec.heat + ' UNLOCKED', fb.W / 2, ny, { align: 'c', color: C.P });
  this.menu.items.forEach((r, i) => button(r, i === 0 ? 'AGAIN' : 'TITLE', { focus: this.menu.isFocus(i), t, disabled: this.t < 1 }));
  void runStrip; void hint; void disc;
};

// ------------------------------------------------------------ ending
const en = {};
register('ending', en);
const LINES = [
  'The Heart goes dark.',
  'One by one, the stars it swallowed',
  'flicker back into the sky.',
  '',
  'The fleets will never know your name.',
  'They will only know that the light came back.',
];
en.enter = function (a) { this.a = a; this.t = 0; this.stars = []; stinger('victory'); setTimeout(() => playMusic('title'), 3500); };
en.update = function (dt) {
  this.t += dt;
  if (Math.random() < dt * 30 && this.stars.length < 300) this.stars.push({ x: vr(0, fb.W), y: vr(0, fb.H), t: 0, c: Math.random() < 0.15 ? C.Y : Math.random() < 0.5 ? C.l : C.G });
  for (const s of this.stars) s.t += dt;
  if (this.t > 2 && (input.anyKey || input.mouse.clicked || hit('confirm')) || this.t > 26) go('results', this.a);
};
en.draw = function () {
  const t = this.t;
  rect(0, 0, fb.W, fb.H, C.k);
  for (const s of this.stars) { const k = Math.min(1, s.t); rect(s.x, s.y, 1, 1, s.c, k); if (s.t < 0.3) glow(s.x, s.y, 4, s.c, 0.5 * (1 - s.t / 0.3)); }
  let y = Math.round(fb.H * 0.3);
  LINES.forEach((l, i) => {
    const start = 1.2 + i * 1.6;
    if (t > start) text(l.slice(0, Math.floor((t - start) * 30)), fb.W / 2, y, { align: 'c', color: C.l });
    y += 10;
  });
  if (t > 12) text('NEOVOID', fb.W / 2, y + 16, { font: 'big', align: 'c', scale: 2, color: C.C, shadow: C.a });
  if (t > 14) text('THANK YOU FOR PLAYING', fb.W / 2, y + 36, { align: 'c', color: C.g });
  if (t > 2) text(keyName('confirm'), fb.W - 8, fb.H - 10, { align: 'r', color: C.m });
};
