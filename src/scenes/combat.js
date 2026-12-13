// The combat scene: runs a World for any encounter (run nodes, tutorial, survival, boss rush),
// maps input to ship controls, owns pause, level-ups (survival) and the clear / death beats.
import { register, go } from './manager.js';
import { G } from './common.js';
import { combatWon, combatLost, finishRun } from './flow.js';
import { World } from '../game/world.js';
import { Director } from '../game/director.js';
import { View } from '../gfx/view.js';
import { diffFor, rollMods, maxHp } from '../game/run.js';
import { SECTORS, BOSSES, MOD, computeStats } from '../game/data.js';
import { input, hit, setTouchButtons } from '../core/input.js';
import { profile, saveProfile } from '../core/save.js';
import { playMusic, setIntensity, stinger, stopMusic } from '../audio/music.js';
import { sfx } from '../audio/audio.js';
import { fb, rect, shadeRect, ring, disc, glow } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { text } from '../gfx/font.js';
import { spr } from '../gfx/sprites.js';
import { Menu, button, panel, keyName } from '../ui/ui.js';
import { modCard } from './common.js';
import { SettingsPanel } from './meta.js';
import { Rng } from '../core/rng.js';
import { TAU, angTo, wrapAng, dist2 } from '../core/math.js';

const sc = {};
register('combat', sc);

sc.enter = function (a) {
  this.args = a;
  const run = G.run;
  this.tutorial = !!a.tutorial;
  this.survival = !!a.survival;
  let enc = a.enc;
  if (this.tutorial) enc = { kind: 'tutorial', sector: 1, depth: 0, duration: 0 };
  if (this.survival) enc = { kind: 'survival', sector: 1, depth: 0, duration: 0, baseHp: 0.9 };
  this.enc = enc;
  const ship = this.survival ? a.ship : run.ship;
  this.mods = this.survival ? {} : run.mods;
  const diff = this.survival || this.tutorial ? diffFor({ heat: 0, curse: 0 }, 0) : diffFor(run, enc.depth);
  if (run?.mode === 'bossrush') diff.hpMul *= 0.85;
  this.dir = new Director(enc);
  const seed = (run?.seed ?? 1) + (run?.sector ?? 1) * 1009 + (run?.row ?? 0) * 31 + (run?.rushIdx ?? 0) * 7 + (this.survival ? Date.now() % 100000 : 0);
  this.W = new World({ ship, mods: this.mods, hp: this.survival || this.tutorial ? undefined : run.hp, seed, diff, sector: enc.sector, director: this.dir, upg: profile.upgrades, assist: profile.settings.assist });
  if (this.tutorial) this.W.godMode = true;
  this.dir.start(this.W);
  const label = this.tutorial ? 'TRAINING' : this.survival ? '' : enc.kind === 'elite' ? 'ELITE' : enc.kind === 'boss' ? '' : SECTORS[enc.sector]?.name ?? '';
  this.view = new View(this.W, { sector: enc.kind === 'boss' && enc.bossId === 'heart' ? 4 : enc.sector, seed: seed % 997, label });
  this.view.updateCam(0, true);
  this.paused = false; this.pauseMenu = new Menu(); this.settings = null;
  this.endT = 0; this.seenT = 0; this.level = 0; this.levelUp = null; this.lvMenu = new Menu();
  this.tut = { step: 0, t: 0, moved: 0, dashes: 0, specials: 0 };
  // music
  const song = enc.kind === 'boss' ? (enc.bossId === 'heart' ? 'final' : 'boss') : SECTORS[enc.sector]?.song ?? 'sector1';
  playMusic(song, { intensity: enc.kind === 'boss' ? 1 : 0.25 });
  input.touch.stickZone = fb.W * 0.45;
  this.lastAim = -Math.PI / 2;
  if (this.survival) this.W.fx('banner', { txt: 'SURVIVE', sub: 'collect credits to level up', col: 'cyan', t: 2.2 });
  else if (enc.kind === 'combat' || enc.kind === 'elite') { if (enc.kind === 'combat') this.W.fx('banner', { txt: SECTORS[enc.sector].name, sub: 'hold out until the signal clears', col: 'cyan', t: 1.8 }); }
};

sc.exit = function () { saveProfile(); setTouchButtons([]); };

function controls(sc) {
  const W = sc.W, P = W.player, cam = sc.view.cam, set = profile.settings;
  let aim = sc.lastAim;
  const dev = input.device;
  const nearest = () => { const e = W.nearestEnemy(P.x, P.y, 280); return e ? angTo(P.x, P.y, e.x, e.y) : null; };
  if (dev === 'kbm') aim = Math.atan2(input.mouse.y - (P.y - cam.y), input.mouse.x - (P.x - cam.x));
  else if (input.aimDir.active) {
    aim = Math.atan2(input.aimDir.y, input.aimDir.x);
    if (set.aimAssist) { const n = nearest(); if (n != null && Math.abs(wrapAng(n - aim)) < 0.22) aim = n; }
  } else { const n = nearest(); if (n != null) aim = n; else if (Math.hypot(input.move.x, input.move.y) > 0.3) aim = Math.atan2(input.move.y, input.move.x); }
  sc.lastAim = aim;
  const fire = set.autofire || input.mouse.down || input.fireHeld;
  return { mx: input.move.x, my: input.move.y, aim, fire, dash: hit('dash'), special: hit('special') };
}

sc.update = function (dt) {
  const W = this.W, v = this.view;
  if (this.settings) { if (this.settings.update(dt)) this.settings = null; return; }
  if (this.levelUp) return this.updateLevelUp();
  if (this.paused) return this.updatePause();
  if ((hit('pause') || input.blurred) && !W.result) { input.blurred = false; this.paused = true; this.pauseMenu.focus = 0; sfx('ui_select'); return; }
  input.blurred = false;
  // touch buttons
  if (input.device === 'touch') setTouchButtons([{ id: 'dash', x: fb.W - 30, y: fb.H - 32, r: 16 }, { id: 'special', x: fb.W - 66, y: fb.H - 22, r: 12 }, { id: 'pause', x: fb.W - 12, y: 30, r: 9 }]);
  let ctl = globalThis.__bot ? globalThis.__bot(W) : controls(this);
  if (W.result === 'dead') ctl = { mx: 0, my: 0, aim: null, fire: false };
  const slow = W.result === 'dead' ? 0.35 : 1;
  W.update(dt * slow, ctl);
  v.drain();
  v.update(dt);
  // codex sightings
  this.seenT -= dt;
  if (this.seenT <= 0) { this.seenT = 0.5; for (const e of W.enemies) { const k = e.boss ? 'boss_' + e.bossId : e.bossPart ? null : e.type; if (k && !profile.seen[k]) profile.seen[k] = 1; } }
  // music intensity
  if (this.enc.kind !== 'boss') setIntensity(Math.min(1, 0.2 + W.threat() / 30 + (this.dir.progress ?? 0) * 0.3 + (W.bosses.length ? 0.6 : 0)));
  if (this.tutorial) return this.updateTutorial(dt);
  if (this.survival) this.updateSurvival();
  // endings
  if (W.result === 'clear') {
    if (this.endT === 0) { stinger('clear'); v.banner = { txt: this.enc.kind === 'boss' ? 'GUARDIAN DOWN' : 'AREA CLEAR', sub: '', col: C.Y, t: 0, dur: 2 }; }
    this.endT += dt;
    if (this.endT > (this.enc.kind === 'boss' ? 2.6 : 1.8)) { this.endT = -999; combatWon(W, this.enc); }
  } else if (W.result === 'dead') {
    if (this.endT === 0) { stopMusic(); stinger('defeat'); }
    this.endT += dt;
    if (this.endT > 2.6) {
      this.endT = -999;
      if (this.survival) return endSurvival(this);
      combatLost(W);
    }
  }
};

function endSurvival(sc) {
  const W = sc.W, t = sc.dir.t;
  const best = t > (profile.survivalBestTime ?? 0);
  if (best) profile.survivalBestTime = t;
  for (const [k, n] of Object.entries(W.stats.killsBy)) profile.kills[k] = (profile.kills[k] ?? 0) + n;
  const scrap = Math.round(W.stats.credits * 0.3 + t / 6);
  profile.scrap += scrap; profile.scrapTotal += scrap;
  saveProfile(true);
  go('results', { survival: true, time: t, kills: W.stats.kills, scrap, rec: { new: best }, ship: sc.args.ship });
}

// ------------------------------------------------------------ pause
sc.updatePause = function () {
  const run = G.run, items = this.pauseItems();
  this.pauseMenu.set(items.map((it, i) => ({ ...it, x: fb.W / 2 - 55, y: fb.H / 2 - 30 + i * 16, w: 110, h: 13 })));
  if (hit('pause') || hit('back')) { this.paused = false; return; }
  const k = this.pauseMenu.update();
  if (k < 0) return;
  const id = items[k].id;
  if (id === 'resume') this.paused = false;
  else if (id === 'settings') this.settings = new SettingsPanel(true);
  else if (id === 'savequit') { stopMusic(); go('title'); }
  else if (id === 'abandon') { this.paused = false; if (this.tutorial) { profile.tutorialDone = true; saveProfile(); go('map', { intro: true }); } else if (this.survival) { this.W.result = 'dead'; this.W.player.alive = false; endSurvival(this); } else { this.W.stats.time = this.W.t; combatLost(this.W); } }
  void run;
};
sc.pauseItems = function () {
  const run = G.run, l = [{ id: 'resume', label: 'RESUME' }, { id: 'settings', label: 'SETTINGS' }];
  if (this.tutorial) l.push({ id: 'abandon', label: 'SKIP TRAINING' });
  else if (this.survival) l.push({ id: 'abandon', label: 'END SURVIVAL' });
  else {
    if (run && run.mode !== 'bossrush') l.push({ id: 'savequit', label: 'SAVE & QUIT' });
    l.push({ id: 'abandon', label: 'ABANDON RUN' });
  }
  return l;
};

// ------------------------------------------------------------ survival level-ups
const LV_NEED = (n) => 12 + n * 13; // first upgrade ~25s in, then steadily rarer
sc.updateSurvival = function () {
  const W = this.W;
  this.dir.survLevel = this.level;
  if (!W.result && W.stats.credits - (this.spent ?? 0) >= LV_NEED(this.level)) {
    this.spent = (this.spent ?? 0) + LV_NEED(this.level);
    this.level++;
    const rng = new Rng(W.t * 1000 + this.level);
    const fake = { mods: W.mods };
    this.levelUp = rollMods(fake, rng, 3, this.level % 4 === 0 ? { C: 0.2, R: 0.5, E: 0.3 } : { C: 0.55, R: 0.35, E: 0.1 }).map((m) => m.id);
    if (!this.levelUp.length) { this.levelUp = null; return; }
    sfx('levelup');
  }
};
sc.updateLevelUp = function () {
  const n = this.levelUp.length, cw = 84, gap = 8, x0 = Math.round(fb.W / 2 - (n * cw + (n - 1) * gap) / 2);
  this.lvMenu.set(this.levelUp.map((id, i) => ({ x: x0 + i * (cw + gap), y: fb.H / 2 - 50, w: cw, h: 100 })));
  const k = this.lvMenu.update();
  if (k < 0) return;
  const W = this.W, id = this.levelUp[k];
  W.mods[id] = (W.mods[id] ?? 0) + 1;
  W.s = computeStats(W.o.ship, W.mods, profile.upgrades);
  if (id === 'plating') W.player.hp = Math.min(W.s.maxHp, W.player.hp + 1);
  W.player.hp = Math.min(W.player.hp, W.s.maxHp);
  sfx('mod_pick');
  this.levelUp = null;
  W.player.inv = Math.max(W.player.inv, 1);
};

// ------------------------------------------------------------ tutorial
sc.updateTutorial = function (dt) {
  const W = this.W, P = W.player, T = this.tut;
  T.t += dt;
  T.moved += Math.hypot(P.vx, P.vy) * dt;
  const alive = () => W.enemies.some((e) => !e.dead);
  const spawn = (type, n, o = {}) => { for (let i = 0; i < n; i++) { const a = (i / n) * TAU + 0.3, r = n > 1 ? 90 : 120; W.addEnemy(type, Math.max(30, Math.min(W.aw - 30, P.x + Math.cos(a) * r)), Math.max(30, Math.min(W.ah - 30, P.y + Math.sin(a) * r)), { noElite: true, ...o }); } };
  if (hit('dash')) T.dashes++;
  if (P.specialT > 0 || (T.step === 3 && P.charge === 0 && T.t > 0.2)) T.specials++;
  const next = () => { T.step++; T.t = 0; sfx('node_clear'); };
  switch (T.step) {
    case 0: if (T.moved > 140 && T.t > 1.5) { next(); spawn('mite', 5); } break;
    case 1: if (T.t > 1 && !alive()) { next(); spawn('turret', 1); } break;
    case 2: if (T.dashes >= 1 && !alive() && T.t > 1) { next(); P.charge = P.ship.specialCost; spawn('mite', 8); T.specials = 0; } break;
    case 3: if (T.specials > 0 && !alive() && T.t > 0.5) next(); else if (T.t > 4 && !alive()) { spawn('mite', 6); T.t = 0; } break;
    case 4: if (T.t > 2.4) { profile.tutorialDone = true; saveProfile(true); T.step = 5; W.vacuum = true; go('map', { intro: true }); } break;
  }
};
function tutText(sc) {
  const T = sc.tut, mv = keyName('move'), dash = keyName('dash'), sp = keyName('special');
  const aim = input.device === 'kbm' ? 'AIM WITH THE MOUSE' : input.device === 'touch' ? 'AIM IS AUTOMATIC' : input.device === 'pad' ? 'AIM WITH THE RIGHT STICK' : 'AIM WITH THE ARROW KEYS';
  return [
    [`${mv} TO MOVE`, 'Your hitbox is the white dot at the centre of your ship.'],
    ['DESTROY THE MITES', `${aim}. Your guns fire on their own.`],
    [`${dash} TO DASH`, 'Dashing makes you untouchable for a moment. Dash through shots.'],
    [`${sp} TO FIRE YOUR SPECIAL`, 'Hitting foes and grazing past shots charges it.'],
    ['TRAINING COMPLETE', 'Every hit costs one hull. Good luck, pilot.'],
    ['', ''],
  ][T.step];
}

// ------------------------------------------------------------ draw
sc.draw = function (dt) {
  const v = this.view, W = this.W;
  v.draw(this.paused || this.levelUp || this.settings ? 0 : dt);
  v.drawHUD({ credits: this.survival ? -(this.spent ?? 0) : this.tutorial ? 0 : G.run?.credits ?? 0 });
  if (this.survival) {
    const need = LV_NEED(this.level), have = W.stats.credits - (this.spent ?? 0);
    rect(fb.W / 2 - 40, 24, 80, 2, C.n); rect(fb.W / 2 - 40, 24, Math.round(80 * Math.min(1, have / need)), 2, C.Y);
    text('LV ' + (this.level + 1), fb.W / 2 + 44, 22, { color: C.Y, shadow: C.k });
  }
  if (this.tutorial) {
    const [a, b] = tutText(this);
    if (a) {
      const y = fb.H - 40;
      shadeRect(0, y - 6, fb.W, 30, 0.55);
      text(a, fb.W / 2, y, { font: 'big', align: 'c', color: (this.tut.t * 3) % 2 < 1 || this.tut.t > 1 ? C.C : C.w, shadow: C.k });
      text(b, fb.W / 2, y + 12, { align: 'c', color: C.l });
    }
    text(keyName('pause') + ': SKIP', fb.W - 6, fb.H - 9, { align: 'r', color: C.g });
  }
  if (input.device === 'touch' && !this.paused) drawTouch(this);
  if (this.levelUp) {
    shadeRect(0, 0, fb.W, fb.H, 0.6);
    text('LEVEL UP', fb.W / 2, fb.H / 2 - 72, { font: 'big', align: 'c', color: C.Y, shadow: C.k });
    text('choose an upgrade', fb.W / 2, fb.H / 2 - 62, { align: 'c', color: C.g });
    this.lvMenu.items.forEach((r, i) => modCard(r, this.levelUp[i], { focus: this.lvMenu.isFocus(i), have: W.mods[this.levelUp[i]] ?? 0 }));
  }
  if (this.paused && !this.settings) {
    shadeRect(0, 0, fb.W, fb.H, 0.65);
    text('PAUSED', fb.W / 2, fb.H / 2 - 48, { font: 'big', align: 'c', color: C.w, shadow: C.k });
    const run = G.run;
    const items = this.pauseItems();
    this.pauseMenu.items.forEach((r, i) => items[i] && button(r, items[i].label, { focus: this.pauseMenu.isFocus(i), t: this.view.t, accent: items[i].id === 'abandon' ? C.P : C.C }));
    // the build so far, as wrapped rows of icons under the menu (a text list ran off the screen)
    const mods = Object.entries((run && !this.survival ? run.mods : W.mods) ?? {}).filter(([id]) => MOD[id]);
    const last = this.pauseMenu.items[this.pauseMenu.items.length - 1];
    if (!this.tutorial && last) {
      const y0 = last.y + last.h + 10;
      if (!mods.length) text('NO MODS YET', fb.W / 2, y0, { align: 'c', color: C.g });
      else {
        const per = Math.max(1, Math.floor((fb.W - 24) / 15)), rows = Math.ceil(mods.length / per);
        mods.forEach(([id, n], i) => {
          const row = Math.floor(i / per), inRow = row < rows - 1 ? per : mods.length - row * per;
          const x = Math.round(fb.W / 2 - (inRow * 15) / 2 + (i % per) * 15 + 7), y = y0 + 4 + row * 15;
          if (y > fb.H - 22) return;
          spr('ic_' + MOD[id].icon, x, y);
          if (n > 1) text(String(n), x + 4, y + 2, { color: C.Y, shadow: C.k });
        });
      }
    }
  }
  if (this.settings) this.settings.draw();
};

function drawTouch(sc) {
  const P = sc.W.player;
  const mv = input.touch.move;
  if (mv) { ring(mv.ox, mv.oy, 22, C.m, 1); disc(mv.x, mv.y, 7, C.N); ring(mv.x, mv.y, 7, C.g, 1); }
  const ready = P.charge >= P.ship.specialCost;
  const b = [[fb.W - 30, fb.H - 32, 16, 'DASH', P.dashCd <= 0 ? C.C : C.m], [fb.W - 66, fb.H - 22, 12, 'SP', ready ? C.Y : C.m], [fb.W - 12, 30, 9, 'II', C.g]];
  for (const [x, y, r, l, c] of b) { disc(x, y, r, C.k, 0.5); ring(x, y, r, c, 1); text(l, x, y - 2, { align: 'c', color: c }); }
  if (ready) glow(fb.W - 66, fb.H - 22, 16, C.y, 0.3);
}
void BOSSES; void maxHp; void dist2; void finishRun; void panel; void spr;
