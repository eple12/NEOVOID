// The combat view: camera, world drawing (arena, hostiles, telegraphs, shots, player), the
// translation of simulation events into effects and sounds, and the combat HUD.
import { fb, rect, frame, disc, ring, arc, line, thickLine, dashLine, glow, lightPx, pset, shadeRect, fadeAll, clear } from './fb.js';
import { C, RAMP } from './palette.js';
import { SPR, spr, sprOutlined, animFrame } from './sprites.js';
import { text, textWidth } from './font.js';
import { backdrop, drawBackdrop, makeProps, drawProps } from './bg.js';
import * as FX from './fx.js';
import { TAU, clamp, wrapAng } from '../core/math.js';
import { vr } from '../core/rng.js';
import { sfx, duckMusic } from '../audio/audio.js';
import { AFFIXES, BOSSES } from '../game/data.js';
import { profile } from '../core/save.js';
import { input } from '../core/input.js';
import { bar, keyName } from '../ui/ui.js';

const ROTATES = new Set(['mite', 'shard', 'rammer', 'bulwark', 'minelayer', 'lancer', 'leech', 'carrier', 'echo']);
const COLS = { gold: C.Y, green: C.h, hot: C.P, cyan: C.C, violet: C.u, grey: C.G, white: C.w };
const rampKey = (c) => (c === 'gold' ? 'gold' : c === 'green' ? 'green' : c === 'cyan' ? 'cyan' : c === 'violet' ? 'violet' : c === 'grey' ? 'grey' : 'fire');

export class View {
  constructor(W, o = {}) {
    this.W = W;
    this.sector = o.sector ?? W.sector;
    this.cam = { x: W.player.x - fb.W / 2, y: W.player.y - fb.H / 2, shake: 0, sx: 0, sy: 0 };
    this.bg = backdrop(this.sector, 640, 400, o.seed ?? 7);
    this.props = makeProps(this.sector, 900, 600, o.seed ?? 3);
    this.banner = null; this.bossIntro = null; this.flashA = 0; this.flashC = C.w; this.hurtA = 0; this.glitch = 0;
    this.t = 0; this.hudT = 0; this.bossShown = new Set();
    this.label = o.label ?? '';
    this.mode = o.mode ?? 'run';
    FX.clearParts();
  }

  // ------------------------------------------------------------ events
  drain() {
    const W = this.W, cam = this.cam, set = profile.settings;
    for (const ev of W.ev) {
      if (ev.k === 'sfx') {
        const pan = ev.x != null ? clamp((ev.x - cam.x - fb.W / 2) / (fb.W / 2), -1, 1) * 0.55 : 0;
        sfx(ev.id, { pan, ...(ev.o ?? {}) });
      } else if (ev.k === 'shake') cam.shake = Math.min(16, cam.shake + ev.a * (set.shake ?? 1));
      else if (ev.k === 'fx') this.effect(ev);
    }
    W.ev.length = 0;
  }
  effect(d) {
    const P = this.W.player, fl = profile.settings.flash ?? 1;
    switch (d.kind) {
      case 'muzzle': {
        FX.flash(d.x, d.y, d.big ? 3 : 2, 0.05, d.rail ? 'cyan' : 'cyan');
        for (let i = 0; i < (d.big ? 4 : 1); i++) FX.spark(d.x, d.y, d.a + vr(-0.5, 0.5), vr(60, 140), vr(0.05, 0.12), 'cyan', { drag: 8 });
        break;
      }
      case 'hit': FX.hitSpark(d.x, d.y, d.a, d.crit, d.boss); break;
      case 'spark': FX.sparkBurst(d.x, d.y, d.a, d.n ?? 4, d.col ? rampKey(d.col) : 'fire'); break;
      case 'rail': FX.beam(d.segs, 0.16, 'cyan', 3); for (const s of d.segs) FX.lightPool((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, 30, C.C, 0.4, 0.1); break;
      case 'explode':
        FX.explosion(d.x, d.y, d.size ?? 1, d.sector ?? this.sector);
        if (d.elite) FX.ringFx(d.x, d.y, 4, 40, 0.5, 'gold', 2);
        break;
      case 'boom': FX.explosion(d.x, d.y, d.size ?? 1, this.sector, { col: d.col === 'cyan' ? 'cyan' : d.col === 'gold' ? 'gold' : 'fire' }); break;
      case 'bulletpop': FX.dot(d.x, d.y, 0, 0, 0.12, 'hot', 3, { light: 0.4 }); FX.spark(d.x, d.y, vr(0, TAU), vr(30, 60), 0.15, 'hot'); break;
      case 'graze': FX.spark(d.x, d.y, vr(0, TAU), vr(40, 90), 0.14, 'cyan', { drag: 6 }); FX.dot(d.x, d.y, 0, 0, 0.08, 'cyan', 1, { light: 0.8 }); break;
      case 'pickup': FX.ringFx(d.x, d.y, 1, d.big ? 14 : 6, 0.2, rampKey(d.col), 1); break;
      case 'text': FX.floatText(d.x, d.y, d.txt, COLS[d.col] ?? C.w, { big: !d.small, life: d.small ? 0.5 : 1.1, vy: d.small ? -40 : -20 }); break;
      case 'dash': {
        for (let i = 0; i < 6; i++) FX.spark(d.x, d.y, Math.atan2(-d.dy, -d.dx) + vr(-0.6, 0.6), vr(60, 150), vr(0.1, 0.25), 'cyan');
        FX.ringFx(d.x, d.y, 2, 9, 0.18, 'cyan');
        break;
      }
      case 'nova':
        FX.ringFx(d.x, d.y, 4, d.r, 0.45, 'cyan', 3, { light: 1 });
        FX.ringFx(d.x, d.y, 2, d.r * 0.7, 0.35, 'grey', 1);
        FX.flash(d.x, d.y, 12, 0.18, 'cyan');
        for (let i = 0; i < 40; i++) FX.spark(d.x, d.y, vr(0, TAU), vr(120, 320), vr(0.2, 0.5), 'cyan', { drag: 3 });
        this.flashA = 0.35 * fl; this.flashC = C.C;
        duckMusic(0.5, 0.3);
        break;
      case 'ram': FX.ringFx(d.x, d.y, 4, 34, 0.35, 'gold', 2); FX.flash(d.x, d.y, 8, 0.12, 'gold'); break;
      case 'overcharge': FX.ringFx(d.x, d.y, 4, 30, 0.35, 'teal', 2); FX.flash(d.x, d.y, 8, 0.12, 'teal'); break;
      case 'special': FX.floatText(d.x, d.y - 16, { nova: 'NOVA', ram: 'RAM', overcharge: 'OVERCHARGE', swarm: 'SWARM' }[d.kind] ?? '', C.w, { big: true, life: 0.8 }); break;
      case 'special_ready': FX.ringFx(d.x, d.y, 16, 4, 0.35, 'cyan', 1); this.hudPulse = 1; break;
      case 'special_end': FX.ringFx(d.x, d.y, 6, 16, 0.2, 'grey', 1); break;
      case 'shieldpop':
        FX.ringFx(d.x, d.y, d.r * 0.6, d.r * 1.8, 0.3, d.player ? 'cyan' : 'violet', 2);
        for (let i = 0; i < 10; i++) FX.spark(d.x, d.y, vr(0, TAU), vr(60, 130), vr(0.15, 0.3), d.player ? 'cyan' : 'violet');
        break;
      case 'aegis_up': FX.ringFx(d.x, d.y, 20, 11, 0.3, 'cyan', 1); FX.floatText(P.x, P.y - 14, 'AEGIS', C.C, { life: 0.7 }); break;
      case 'playerhit':
        FX.ringFx(d.x, d.y, 3, 70, 0.3, 'hot', 2, { light: 1 });
        FX.flash(d.x, d.y, 8, 0.15, 'hot');
        for (let i = 0; i < 14; i++) FX.spark(d.x, d.y, vr(0, TAU), vr(80, 200), vr(0.2, 0.45), 'hot');
        this.hurtA = 1; this.glitch = 0.25 * fl; this.flashA = 0.25 * fl; this.flashC = C.R;
        duckMusic(0.7, 0.4);
        break;
      case 'playerdeath':
        FX.explosion(d.x, d.y, 3, 0, { col: 'cyan' });
        FX.ringFx(d.x, d.y, 4, 120, 0.9, 'cyan', 2, { ease: 2 });
        for (let i = 0; i < 30; i++) FX.dot(d.x, d.y, vr(-150, 150), vr(-150, 150), vr(0.6, 1.4), 'cyan', vr(1, 2.5), { drag: 2 });
        this.flashA = 0.6 * fl; this.flashC = C.w;
        break;
      case 'spawned': FX.ringFx(d.x, d.y, d.r + 8, d.r, 0.18, 'hot', 1); break;
      case 'blink': FX.ringFx(d.x, d.y, 2, 16, 0.25, 'violet', 2); for (let i = 0; i < 8; i++) FX.spark(d.x, d.y, vr(0, TAU), vr(50, 120), 0.25, 'violet'); break;
      case 'blinkmark': FX.ringFx(d.x, d.y, (d.r ?? 8) + 18, d.r ?? 8, 0.6, 'violet', 1, { ease: 1 }); break;
      case 'trail': FX.dot(d.x + vr(-3, 3), d.y + vr(-3, 3), 0, 0, 0.3, d.col === 'rust' ? 'rust' : 'fire', 2, { light: 0.2 }); break;
      case 'emuzzle': FX.flash(d.x, d.y, 2, 0.06, 'hot'); break;
      case 'arc': FX.arcFx(d.x1, d.y1, d.x2, d.y2, 0.18, 'violet'); break;
      case 'wallhit': FX.dot(d.x, d.y, 0, 0, 0.06, 'cyan', 2, { light: 0.4 }); break;
      case 'banner': this.banner = { txt: d.txt, sub: d.sub, col: COLS[d.col] ?? C.w, t: 0, dur: d.t ?? 2 }; break;
      case 'slam':
        FX.explosion(d.x, d.y, 2, this.sector);
        FX.ringFx(d.x, d.y, 6, 46, 0.35, 'gold', 2);
        break;
      case 'phase':
        FX.ringFx(d.e.x, d.e.y, 10, 160, 0.6, 'grey', 2, { light: 1 });
        FX.flash(d.e.x, d.e.y, 16, 0.25, 'fire');
        this.flashA = 0.3 * fl; this.flashC = C.w;
        break;
      case 'bossname': {
        const id = d.e.bossId;
        if (!this.bossShown.has(id)) { this.bossShown.add(id); this.bossIntro = { name: d.e.def.name, title: BOSSES[id]?.title ?? '', t: 0 }; }
        break;
      }
      case 'bossdying': this.flashA = 0.4 * fl; this.flashC = C.w; break;
      case 'bossdeath':
        FX.explosion(d.x, d.y, 4, this.sector);
        for (let k = 0; k < 3; k++) FX.ringFx(d.x, d.y, 6, 120 + k * 70, 0.7 + k * 0.25, k ? 'gold' : 'fire', 3 - k, { light: 1, ease: 2 });
        for (let i = 0; i < 70; i++) FX.spark(d.x, d.y, vr(0, TAU), vr(100, 380), vr(0.3, 0.9), i % 3 ? 'fire' : 'gold', { drag: 2 });
        this.flashA = 0.85 * fl; this.flashC = C.w;
        break;
    }
  }

  // ------------------------------------------------------------ camera
  updateCam(dt, snap) {
    const W = this.W, P = W.player, cam = this.cam, vw = fb.W, vh = fb.H, M = 14;
    let tx = P.x - vw / 2 + Math.cos(P.ang) * 18, ty = P.y - vh / 2 + Math.sin(P.ang) * 14;
    const b = W.bosses[0];
    if (b && b.st === 'intro') { tx = (P.x + b.x) / 2 - vw / 2; ty = (P.y + Math.max(0, b.y)) / 2 - vh / 2; }
    tx = vw + 2 * M >= W.aw ? (W.aw - vw) / 2 : clamp(tx, -M, W.aw + M - vw);
    ty = vh + 2 * M >= W.ah ? (W.ah - vh) / 2 : clamp(ty, -M, W.ah + M - vh);
    const k = snap ? 1 : Math.min(1, dt * 6);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k;
    cam.shake = Math.max(0, cam.shake - dt * 30);
    const s = cam.shake;
    cam.sx = s > 0.3 ? Math.round(vr(-s, s) * 0.5) : 0; cam.sy = s > 0.3 ? Math.round(vr(-s, s) * 0.5) : 0;
  }

  update(dt) {
    this.t += dt;
    FX.updateParts(dt);
    this.updateCam(dt);
    if (this.banner) { this.banner.t += dt; if (this.banner.t > this.banner.dur) this.banner = null; }
    if (this.bossIntro) { this.bossIntro.t += dt; if (this.bossIntro.t > 2.6) this.bossIntro = null; }
    this.flashA = Math.max(0, this.flashA - dt * 3);
    this.hurtA = Math.max(0, this.hurtA - dt * 2.5);
    this.glitch = Math.max(0, this.glitch - dt);
    this.hudPulse = Math.max(0, (this.hudPulse ?? 0) - dt * 2);
  }

  // ------------------------------------------------------------ drawing
  draw(dt) {
    const W = this.W, cam = this.cam;
    clear(C.k);
    fb.tx = 0; fb.ty = 0;
    drawBackdrop(this.bg, cam.x, cam.y, 0.3);
    drawProps(this.props, cam.x, cam.y, fb.W, fb.H, dt);
    fb.tx = -Math.round(cam.x) + cam.sx; fb.ty = -Math.round(cam.y) + cam.sy;
    this.drawArena();
    FX.drawParts('under');
    this.drawHazards();
    this.drawTrails();
    this.drawPickups();
    this.drawEnemies();
    this.drawPlayerShots();
    this.drawPlayer();
    this.drawEnemyShots();
    FX.drawParts('over', (img, x, y, rot, o) => spr(img, x, y, rot, o));
    fb.tx = 0; fb.ty = 0;
    this.drawOffscreen();
    if (this.glitch > 0) this.drawGlitch();
    if (this.flashA > 0.02) fadeAll(this.flashC, this.flashA);
  }

  drawArena() {
    const W = this.W, t = this.t;
    // outside the arena: darker
    const o = 400;
    shadeRect(-o, -o, W.aw + 2 * o, o, 0.55); shadeRect(-o, W.ah, W.aw + 2 * o, o, 0.55);
    shadeRect(-o, 0, o, W.ah, 0.55); shadeRect(W.aw, 0, o, W.ah, 0.55);
    // border: a dotted line with brighter corners and a slow running pulse
    const col = C.m, hi = C.g;
    for (let x = 0; x < W.aw; x += 2) { pset(x, -1, col); pset(x, W.ah, col); }
    for (let y = 0; y < W.ah; y += 2) { pset(-1, y, col); pset(W.aw, y, col); }
    const per = (W.aw + W.ah) * 2, p = (t * 90) % per;
    const at = (d) => (d < W.aw ? [d, -1] : d < W.aw + W.ah ? [W.aw, d - W.aw] : d < 2 * W.aw + W.ah ? [2 * W.aw + W.ah - d, W.ah] : [-1, per - d]);
    for (let i = 0; i < 18; i++) { const [x, y] = at((p + i) % per); pset(x, y, i > 12 ? C.C : C.b); }
    for (const [x, y, sx, sy] of [[-1, -1, 1, 1], [W.aw, -1, -1, 1], [-1, W.ah, 1, -1], [W.aw, W.ah, -1, -1]]) { rect(Math.min(x, x + 8 * sx), y, 9, 1, hi); rect(x, Math.min(y, y + 8 * sy), 1, 9, hi); }
    // a sparse floor grid of dots
    for (let y = 20; y < W.ah; y += 40) for (let x = 20; x < W.aw; x += 40) pset(x, y, C.N);
  }

  drawHazards() {
    const t = this.t;
    for (const h of this.W.hazards) {
      const warm = h.t < (h.warn ?? 0);
      if (h.kind === 'laser') {
        const ex = h.x + Math.cos(h.ang) * h.len, ey = h.y + Math.sin(h.ang) * h.len;
        if (warm) {
          const k = h.t / h.warn, blink = k > 0.7 ? (t * 30) % 2 < 1 : true;
          if (blink) dashLine(h.x, h.y, ex, ey, k > 0.7 ? C.P : C.R, 4, 3, -t * 60);
          if (k > 0.5) dashLine(h.x + Math.cos(h.ang + 1.57) * h.w / 2, h.y + Math.sin(h.ang + 1.57) * h.w / 2, ex + Math.cos(h.ang + 1.57) * h.w / 2, ey + Math.sin(h.ang + 1.57) * h.w / 2, C.r, 2, 4, t * 40);
        } else {
          const left = h.life - h.t, k = Math.min(1, left / 0.2), w = Math.max(1, Math.round(h.w * k));
          thickLine(h.x, h.y, ex, ey, w + 2, C.R);
          thickLine(h.x, h.y, ex, ey, w, C.p);
          thickLine(h.x, h.y, ex, ey, Math.max(1, w - 3), (t * 20) % 2 < 1 ? C.w : C.q);
          for (let d = 0; d < h.len; d += 14) glow(h.x + Math.cos(h.ang) * d, h.y + Math.sin(h.ang) * d, 8, C.p, 0.22);
          if (Math.random() < 0.5) { const d = vr(0, Math.min(500, h.len)); FX.spark(h.x + Math.cos(h.ang) * d, h.y + Math.sin(h.ang) * d, h.ang + (Math.random() < 0.5 ? 1.57 : -1.57), vr(40, 90), 0.15, 'hot'); }
        }
      } else if (h.kind === 'wave') {
        if (warm) { ring(h.x, h.y, h.r0 + 6 + Math.sin(t * 20) * 2, C.R, 1); continue; }
        const r = h.r0 + (h.t - (h.warn ?? 0)) * h.speed;
        if (r > h.maxR) continue;
        const fade = Math.min(1, (h.maxR - r) / 40);
        const segs = [];
        if (h.gaps?.length) {
          const g = h.gaps.map((x) => x + (h.spin ?? 0) * h.t).sort((a, b) => a - b);
          for (let i = 0; i < g.length; i++) { const a0 = g[i] + h.gapW, a1 = (i + 1 < g.length ? g[i + 1] : g[0] + TAU) - h.gapW; if (a1 > a0) segs.push([a0, a1]); }
        } else segs.push([0, TAU]);
        const [c0, c1, c2] = h.col === 'gold' ? [C.O, C.y, C.z] : h.col === 'violet' ? [C.V, C.u, C.U] : [C.R, C.p, C.q];
        for (const [a0, a1] of segs) {
          arc(h.x, h.y, r + 1, a0, a1, c0, 1, fade);
          arc(h.x, h.y, r, a0, a1, c1, Math.max(1, h.w - 1), fade);
          arc(h.x, h.y, r - 1, a0, a1, c2, 1, fade);
        }
        for (let i = 0; i < 12; i++) { const a = (i / 12) * TAU + t; let on = false; for (const [a0, a1] of segs) { const w = ((a - a0) % TAU + TAU) % TAU; if (w < a1 - a0) on = true; } if (on) glow(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r, 10, c1, 0.2 * fade); }
      } else if (h.kind === 'zone') {
        if (warm) {
          const k = h.t / h.warn;
          ring(h.x, h.y, h.r, (t * 16) % 2 < 1 ? C.P : C.R, 1);
          disc(h.x, h.y, h.r * k, C.R, 0.35);
          ring(h.x, h.y, h.r * k, C.p, 1);
          line(h.x - 4, h.y, h.x + 4, h.y, C.P); line(h.x, h.y - 4, h.x, h.y + 4, C.P);
        } else { disc(h.x, h.y, h.r, C.q); disc(h.x, h.y, h.r - 3, C.w); glow(h.x, h.y, h.r + 10, C.p, 0.8); }
      } else if (h.kind === 'stasis') {
        const k = warm ? h.t / h.warn : 1, end = Math.min(1, (h.life - h.t) / 0.4);
        disc(h.x, h.y, h.r * k, C.v, 0.3 * end);
        ring(h.x, h.y, h.r * k, warm ? C.V : C.u, 1, end);
        if (!warm) { ring(h.x, h.y, h.r * (0.5 + 0.5 * ((t * 0.7) % 1)), C.V, 1, 0.5 * end); glow(h.x, h.y, h.r, C.V, 0.15 * end); }
        // clock hand
        const a = t * 2;
        line(h.x, h.y, h.x + Math.cos(a) * h.r * 0.6 * k, h.y + Math.sin(a) * h.r * 0.6 * k, C.U, end);
      }
    }
  }

  drawTrails() {
    for (const tr of this.W.trails) {
      const k = Math.min(1, tr.life / 0.5);
      pset(tr.x + vr(-2, 2), tr.y + vr(-2, 2), Math.random() < 0.5 ? C.u : C.C, k);
      lightPx(tr.x, tr.y, C.u, 0.4 * k);
    }
  }

  drawPickups() {
    const tm = this.t * 1000;
    for (const p of this.W.pickups) {
      if (p.life < 3 && (this.t * 8) % 2 < 1) continue;
      if (p.kind === 'credit') { spr(animFrame('credit', tm + p.x * 37), p.x, p.y, 0, { light: 0.25 }); }
      else { const s = 1 + Math.sin(this.t * 6) * 0.5; glow(p.x, p.y, 10 + s * 2, C.h, 0.5); spr('repair', p.x, p.y - Math.round(s), 0, { light: 0.2 }); }
    }
  }

  drawEnemies() {
    const W = this.W, t = this.t, P = W.player;
    // telegraphs first (under the bodies)
    for (const e of W.enemies) {
      if (e.dead || e.spawnT > 0) continue;
      if (e.type === 'rammer' && e.st === 'wind') {
        const k = 1 - e.tm / 0.7, len = 60 + k * 160;
        dashLine(e.x, e.y, e.x + Math.cos(e.lock) * len, e.y + Math.sin(e.lock) * len, k > 0.6 && (t * 24) % 2 < 1 ? C.q : C.p, 3, 3, -t * 50);
      }
      if (e.type === 'lancer' && e.sight) {
        const k = 1 - e.tm / 0.95;
        if (k < 0.8 || (t * 30) % 2 < 1) dashLine(e.x, e.y, e.x + Math.cos(e.ang) * 340, e.y + Math.sin(e.ang) * 340, k > 0.7 ? C.P : C.R, k > 0.7 ? 6 : 2, 2, -t * 80);
        glow(e.x + Math.cos(e.ang) * 8, e.y + Math.sin(e.ang) * 8, 4 + k * 6, C.p, 0.5 * k);
      }
      if (e.type === 'blinker' && e.st === 'warn' && e.tx != null) {
        const k = 1 - e.tm / 0.6;
        ring(e.tx, e.ty, 14 - k * 9, C.u, 1); line(e.tx - 3, e.ty, e.tx + 3, e.ty, C.U); line(e.tx, e.ty - 3, e.tx, e.ty + 3, C.U);
        glow(e.tx, e.ty, 10, C.u, 0.4 * k);
      }
      if (e.type === 'tether' && e.lead && e.mate && !e.mate.dead && e.mate.spawnT <= 0) {
        const m = e.mate;
        if (e.beamOn) {
          thickLine(e.x, e.y, m.x, m.y, 3, C.p); line(e.x, e.y, m.x, m.y, (t * 24) % 2 < 1 ? C.w : C.q);
          const n = Math.max(1, Math.floor(Math.hypot(m.x - e.x, m.y - e.y) / 12));
          for (let i = 0; i <= n; i++) glow(e.x + ((m.x - e.x) * i) / n, e.y + ((m.y - e.y) * i) / n, 6, C.p, 0.22);
        } else if ((e.beamT ?? 0) > 0.2) dashLine(e.x, e.y, m.x, m.y, (e.beamT ?? 0) > 0.7 ? C.P : C.R, 2, 3, t * 30);
      }
      if (e.type === 'mender' && e.healTarget && !e.healTarget.dead) {
        const h = e.healTarget;
        dashLine(e.x, e.y, h.x, h.y, C.h, 2, 2, -t * 40);
        glow(h.x, h.y, h.r + 4, C.h, 0.25);
      }
      if (e.type === 'graviton' && e.pulling) {
        for (let k = 0; k < 3; k++) { const r = 70 * (1 - ((t * 0.8 + k / 3) % 1)); ring(e.x, e.y, r, C.V, 1, 0.5); }
      }
      if (e.type === 'mine' && e.st === 'armed' && Math.hypot(P.x - e.x, P.y - e.y) < 60) ring(e.x, e.y, 26, C.R, 1, 0.4);
      if (e.type === 'mine' && e.st === 'fuse') { ring(e.x, e.y, 26, (t * 20) % 2 < 1 ? C.P : C.R, 1); glow(e.x, e.y, 14, C.p, 0.6); }
      if (e.type === 'leech' && e.latch) line(e.x, e.y, P.x, P.y, C.u);
      if (e.boss) this.bossTelegraph(e);
    }
    for (const e of W.enemies) {
      if (e.dead) continue;
      if (e.spawnT > 0) { this.drawSpawning(e); continue; }
      this.drawEnemy(e);
    }
  }

  drawSpawning(e) {
    const k = 1 - e.spawnT / 0.75, t = this.t;
    const r = e.r + 4 + (1 - k) * 16;
    ring(e.x, e.y, r, k > 0.6 && (t * 20) % 2 < 1 ? C.q : C.p, 1);
    for (let i = 0; i < 4; i++) { const a = i * 1.57 + t * 3; pset(e.x + Math.cos(a) * r, e.y + Math.sin(a) * r, C.w); }
    glow(e.x, e.y, 8 + k * 6, C.p, 0.3 * k);
    const img = this.sprOf(e);
    if (img && k > 0.3) spr(img, e.x, e.y, ROTATES.has(e.type) ? e.ang : 0, { solid: C.P, alpha: (k - 0.3) * 1.4 });
  }

  sprOf(e) {
    const tm = this.t * 1000;
    if (e.type === 'mine') return animFrame('mine', tm + e.id * 50);
    if (e.type === 'razor') return animFrame('razor', tm);
    return SPR[e.spr ?? e.def?.spr];
  }

  drawEnemy(e) {
    const t = this.t, img = this.sprOf(e);
    if (!img) { disc(e.x, e.y, e.r, C.p); return; }
    let rot = ROTATES.has(e.type) ? e.ang : 0;
    if (e.type === 'splitter') rot = e.t * 1.2;
    if (e.type === 'heartsat') rot = 0;
    const flash = e.flash > 0;
    const bob = e.boss ? Math.round(Math.sin(e.t * 2) * 1.5) : 0;
    let x = e.x, y = e.y + bob;
    if (e.boss && e.st === 'intro') { /* fly in */ }
    // shadow-ish glow so dark bodies read against dark backgrounds
    glow(x, y, e.r + 6, e.boss ? C.R : C.r, e.boss ? 0.35 : 0.25);
    if (e.type === 'echo') {
      spr(img, x, y, rot, { solid: flash ? C.w : C.u, alpha: 0.75 });
      ring(x, y, e.r + 1, C.V, 1, 0.5);
      return;
    }
    if (e.elite && !flash) {
      const ac = C[AFFIXES[e.affix]?.col ?? 'Y'] ?? C.Y;
      sprOutlined(img, x, y, rot, ac);
      glow(x, y, e.r + 8, ac, 0.3);
    } else spr(img, x, y, rot, flash ? { solid: C.w } : undefined);
    if (e.type === 'turret' || e.type === 'bossturret') {
      spr('turret_gun', x + Math.cos(e.gun ?? 0) * 3, y + Math.sin(e.gun ?? 0) * 3, e.gun ?? 0, flash ? { solid: C.w } : undefined);
      if (e.st === 'warn' || e.warn) glow(x + Math.cos(e.gun) * 8, y + Math.sin(e.gun) * 8, 6, C.p, 0.6 + 0.4 * Math.sin(t * 40));
    }
    if ((e.type === 'carrier' || e.type === 'weaver' || e.type === 'heartsat') && e.warn) glow(x, y, e.r + 6, C.p, 0.5 + 0.4 * Math.sin(t * 40));
    if (e.type === 'rammer' && e.st === 'wind' && (t * 20) % 2 < 1) spr(img, x, y, rot, { solid: C.q, alpha: 0.6 });
    if (e.type === 'rammer' && e.st === 'charge') FX.ghost(img, x, y, rot, C.p, 0.15);
    if (e.shield > 0) ring(x, y, e.r + 3, C.u, 1, 0.5 + 0.3 * Math.sin(t * 8));
    if (e.affix === 'regen' && e.hp < e.maxHp && (t * 4) % 1 < 0.2) pset(x + vr(-e.r, e.r), y - e.r, C.h);
    // small hp bar for tougher foes once hurt
    if (!e.boss && (e.maxHp > 12 || e.elite) && e.hp < e.maxHp && !e.bossPart) {
      const w = Math.max(8, e.r * 2);
      rect(x - w / 2, y + e.r + 3, w, 1, C.K); rect(x - w / 2, y + e.r + 3, w * (e.hp / e.maxHp), 1, e.elite ? C.Y : C.p);
    }
    if (e.bossPart && e.hp < e.maxHp) {
      const w = 14;
      rect(x - w / 2, y + e.r + 3, w, 2, C.K); rect(x - w / 2, y + e.r + 3, w * (e.hp / e.maxHp), 2, C.Y);
    }
    if (e.boss) {
      if (e.charge > 0) {
        const k = e.charge;
        glow(x, y, 10 + k * 20, C.p, 0.4 + k * 0.6);
        ring(x, y, e.r + 4 + (1 - k) * 20, k > 0.7 && (t * 24) % 2 < 1 ? C.w : C.P, 1);
      }
      if (e.dmgMul && e.dmgMul < 1 && e.st === 'fight') { for (let i = 0; i < 6; i++) { const a = t * 1.5 + (i / 6) * TAU; pset(x + Math.cos(a) * (e.r + 5), y + Math.sin(a) * (e.r + 5), C.G); } }
      if (e.invuln && e.st === 'phase') ring(x, y, e.r + 6, C.w, 1, 0.5);
    }
  }

  bossTelegraph(e) {
    const t = this.t;
    // safe lanes through wall attacks: faint green rails at the gap's edges
    if (e.lanes) for (const l of e.lanes) for (const sx of [l.x - l.w, l.x + l.w]) dashLine(sx, e.y + 14, sx, this.W.ah, C.h, 3, 5, t * 40);
    if (e.sightAng != null) {
      const k = e.charge ?? 0.5;
      if (k < 0.75 || (t * 30) % 2 < 1) dashLine(e.x, e.y, e.x + Math.cos(e.sightAng) * 500, e.y + Math.sin(e.sightAng) * 500, k > 0.7 ? C.P : C.R, 5, 3, -t * 90);
    }
    if (e.linkOn && e.mate && !e.mate.dead) {
      const m = e.mate;
      if (e.linkOn === 1) dashLine(e.x, e.y, m.x, m.y, (t * 16) % 2 < 1 ? C.P : C.u, 4, 3, t * 50);
      else {
        thickLine(e.x, e.y, m.x, m.y, 5, C.V); thickLine(e.x, e.y, m.x, m.y, 3, C.u); line(e.x, e.y, m.x, m.y, C.w);
        const n = Math.max(1, Math.floor(Math.hypot(m.x - e.x, m.y - e.y) / 12));
        for (let i = 0; i <= n; i++) glow(e.x + ((m.x - e.x) * i) / n, e.y + ((m.y - e.y) * i) / n, 8, C.u, 0.25);
      }
    }
  }

  drawPlayerShots() {
    for (const b of this.W.pb) {
      if (b.delay > 0) continue;
      spr(b.spr, b.x, b.y, b.ang, { light: 0.7 });
      if (b.missile) { FX.dot(b.x - Math.cos(b.ang) * 3, b.y - Math.sin(b.ang) * 3, vr(-10, 10), vr(-10, 10), 0.25, 'fire', 1, { light: 0.3 }); }
    }
  }

  drawPlayer() {
    const W = this.W, P = W.player, t = this.t, s = W.s;
    if (!P.alive) return;
    // orbitals
    for (let i = 0; i < s.orbitals; i++) {
      const a = P.orbA + (i / s.orbitals) * TAU, x = P.x + Math.cos(a) * 24, y = P.y + Math.sin(a) * 24;
      disc(x, y, 2.5, C.l); pset(x, y, C.w); glow(x, y, 6, C.C, 0.5);
      FX.dot(x, y, 0, 0, 0.12, 'cyan', 1, { light: 0.2 });
    }
    for (const d of P.drones) { spr('drone', d.x, d.y, d.ang, { light: 0.15 }); glow(d.x, d.y, 5, C.c, 0.3); }
    const blink = P.inv > 0 && !P.dashing && P.specialT <= 0 && (t * 14) % 2 < 1;
    // engine
    const mv = Math.hypot(P.vx, P.vy);
    if (mv > 20 && Math.random() < 0.8) {
      const ba = Math.atan2(P.vy, P.vx) + Math.PI;
      FX.dot(P.x + Math.cos(ba) * 6 + vr(-1, 1), P.y + Math.sin(ba) * 6 + vr(-1, 1), Math.cos(ba) * 40, Math.sin(ba) * 40, vr(0.1, 0.22), 'cyan', 1, { light: 0.5 });
    }
    if (P.dashing) FX.ghost(SPR[P.ship.spr], P.x, P.y, P.ang, C.c, 0.2);
    if (P.specialKind === 'ram' && P.specialT > 0) {
      disc(P.x, P.y, 13, C.O, 0.35); ring(P.x, P.y, 13 + Math.sin(t * 20), C.Y, 1); glow(P.x, P.y, 22, C.y, 0.6);
    }
    if (P.specialKind === 'overcharge' && P.specialT > 0) { ring(P.x, P.y, 10 + ((t * 30) % 4), C.S, 1, 0.6); glow(P.x, P.y, 16, C.s, 0.6); }
    if (P.hitT > 0) spr(P.ship.spr, P.x, P.y, P.ang, { solid: (t * 30) % 2 < 1 ? C.w : C.P });
    else if (!blink) spr(P.ship.spr, P.x, P.y, P.ang);
    else spr(P.ship.spr, P.x, P.y, P.ang, { solid: C.b, alpha: 0.5 });
    glow(P.x, P.y, 10, C.c, 0.35);
    // the hitbox: a bright core pixel so you always know where you are
    rect(P.x - 1, P.y - 1, 2, 2, C.w);
    if (P.aegisUp) ring(P.x, P.y, 11, C.C, 1, 0.45 + 0.2 * Math.sin(t * 4));
    if (P.slowT > 0) ring(P.x, P.y, 9, C.u, 1, 0.5);
    // aim
    if (input.device === 'kbm') {
      fb.tx = 0; fb.ty = 0;
      spr('cursor', Math.round(input.mouse.x), Math.round(input.mouse.y));
      fb.tx = -Math.round(this.cam.x) + this.cam.sx; fb.ty = -Math.round(this.cam.y) + this.cam.sy;
    } else {
      const ax = P.x + Math.cos(P.ang) * 30, ay = P.y + Math.sin(P.ang) * 30;
      pset(ax, ay, C.C); pset(ax + Math.cos(P.ang) * 3, ay + Math.sin(P.ang) * 3, C.b);
    }
  }

  drawEnemyShots() {
    const t = this.t;
    for (const b of this.W.eb) {
      if (b.delay > 0 && (t * 16) % 2 < 1) continue;
      const rot = b.spr === 'eb_needle' ? Math.atan2(b.vy, b.vx) : 0;
      if (b.frozen) spr(b.spr, b.x, b.y, rot, { solid: C.U });
      else spr(b.spr, b.x, b.y, rot, { light: 0.35 });
    }
  }

  // arrows at the screen edge pointing at hostiles outside the view
  drawOffscreen() {
    const W = this.W, cam = this.cam, vw = fb.W, vh = fb.H, m = 6;
    for (const e of W.enemies) {
      if (e.dead || e.passive || e.bossPart) continue;
      const sx = e.x - cam.x, sy = e.y - cam.y;
      if (sx > -4 && sy > -4 && sx < vw + 4 && sy < vh + 4) continue;
      const x = clamp(sx, m, vw - m), y = clamp(sy, m + 10, vh - m), a = Math.atan2(sy - vh / 2, sx - vw / 2);
      const c = e.boss ? C.Y : e.spawnT > 0 ? C.R : e.elite ? C.y : C.p;
      for (let i = 0; i < 3; i++) { pset(x + Math.cos(a) * i, y + Math.sin(a) * i, c); }
      pset(x + Math.cos(a + 2.4) * 2, y + Math.sin(a + 2.4) * 2, c); pset(x + Math.cos(a - 2.4) * 2, y + Math.sin(a - 2.4) * 2, c);
    }
  }

  drawGlitch() {
    const B = fb.buf, Wd = fb.W, H = fb.H, n = Math.round(this.glitch * 30);
    for (let i = 0; i < n; i++) {
      const y = (Math.random() * H) | 0, h = 1 + ((Math.random() * 4) | 0), dx = ((Math.random() - 0.5) * 14) | 0;
      for (let yy = y; yy < Math.min(H, y + h); yy++) {
        const row = B.subarray(yy * Wd, yy * Wd + Wd), copy = row.slice();
        for (let x = 0; x < Wd; x++) row[x] = copy[Math.min(Wd - 1, Math.max(0, x - dx))];
      }
    }
  }

  // ------------------------------------------------------------ HUD
  drawHUD(o = {}) {
    const W = this.W, P = W.player, s = W.s, t = this.t, vw = fb.W, vh = fb.H;
    fb.tx = 0; fb.ty = 0;
    // hull
    let x = 6;
    for (let i = 0; i < s.maxHp; i++) {
      const full = i < P.hp, lowBlink = P.hp === 1 && i === 0 && (t * 4) % 1 < 0.5;
      spr(full ? (lowBlink ? 'hud_hull_empty' : 'hud_hull') : 'hud_hull_empty', x + 3, 9, 0, full ? { light: 0.15 } : undefined);
      x += 8;
    }
    if (s.aegis) { const up = P.aegisUp; ring(x + 4, 9, 3, up ? C.C : C.m, 1); if (!up) arc(x + 4, 9, 3, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - P.aegisCd / 25), C.b); x += 10; }
    // special meter
    const cost = P.ship.specialCost, k = Math.min(1, P.charge / cost), ready = k >= 1;
    const mw = 52, my = 16;
    rect(5, my - 1, mw + 2, 6, C.K);
    bar(6, my, mw, 4, k, ready ? ((t * 6) % 2 < 1 ? C.w : C.C) : P.specialT > 0 ? C.Y : C.c, C.n, { hi: ready ? C.w : C.C });
    if (P.specialT > 0 && P.specialKind !== 'nova') { const dur = { ram: 2.6, overcharge: 4, swarm: 4 }[P.specialKind] * s.specialDur; bar(6, my, mw, 4, P.specialT / dur, C.Y, C.n); }
    text(ready ? keyName('special') + ' SPECIAL' : 'SPECIAL', 6 + mw + 5, my - 0, { color: ready ? C.C : C.g, shadow: C.k });
    if (ready) glow(6 + mw / 2, my + 2, 20, C.c, 0.25 + (this.hudPulse ?? 0) * 0.5);
    // dash pip
    const dk = 1 - P.dashCd / s.dashCd;
    rect(6, my + 6, 12, 1, C.n); rect(6, my + 6, Math.round(12 * dk), 1, dk >= 1 ? C.C : C.b);
    // credits (top right)
    const cr = (o.credits ?? 0) + W.stats.credits;
    const ct = String(cr), cw = textWidth(ct, 'big');
    spr('hud_credit', vw - 8 - cw - 6, 9);
    text(ct, vw - 6, 6, { font: 'big', color: C.Y, align: 'r', shadow: C.k });
    // progress (top centre)
    const D = W.director;
    if (D && (D.enc.kind === 'combat' || D.enc.kind === 'elite')) {
      const pw = Math.min(120, vw * 0.3), px = Math.round(vw / 2 - pw / 2);
      const pk = D.progress, done = D.done;
      rect(px - 1, 5, pw + 2, 4, C.K);
      bar(px, 6, pw, 2, pk, done ? ((t * 4) % 2 < 1 ? C.Y : C.y) : C.p, C.n);
      for (const sk of [0.42, 0.78]) pset(px + Math.round(pw * sk), 4, C.P);
      text(done ? 'CLEAR THE REMAINING HOSTILES' : this.label, vw / 2, 11, { align: 'c', color: done ? C.Y : C.g, shadow: C.k });
    } else if (D && D.enc.kind === 'survival') {
      text(fmtT(D.t), vw / 2, 5, { font: 'big', align: 'c', color: C.l, shadow: C.k });
      text('WAVE ' + (D.survLevel + 1), vw / 2, 15, { align: 'c', color: C.g, shadow: C.k });
    } else if (this.label) text(this.label, vw / 2, 5, { align: 'c', color: C.g, shadow: C.k });
    // bosses
    const bosses = W.enemies.filter((e) => e.boss && !e.dead && e.st !== 'intro');
    if (bosses.length) this.drawBossBars(bosses);
    // banner
    if (this.banner) {
      const b = this.banner, k = b.t < 0.2 ? b.t / 0.2 : b.t > b.dur - 0.3 ? (b.dur - b.t) / 0.3 : 1;
      const y = Math.round(vh * 0.28);
      const w = Math.round(vw * k);
      shadeRect(vw / 2 - w / 2, y - 6, w, 26, 0.6);
      rect(vw / 2 - w / 2, y - 6, w, 1, b.col); rect(vw / 2 - w / 2, y + 19, w, 1, b.col);
      if (k > 0.6) {
        text(b.txt, vw / 2, y, { font: 'big', align: 'c', color: (b.t * 8) % 2 < 1 || b.t > 0.8 ? b.col : C.w, scale: 1, shadow: C.k });
        if (b.sub) text(b.sub.toUpperCase(), vw / 2, y + 10, { align: 'c', color: C.l });
      }
    }
    if (this.bossIntro) {
      const b = this.bossIntro, k = Math.min(1, b.t / 0.3) * Math.min(1, (2.6 - b.t) / 0.4);
      const y = Math.round(vh * 0.62);
      shadeRect(0, y - 8, vw, 36, 0.5 * k + 0.2);
      if (k > 0.3) {
        text(b.title, vw / 2, y - 2, { align: 'c', color: C.P });
        text(b.name, vw / 2, y + 8, { font: 'big', align: 'c', color: C.w, scale: 2, shadow: C.R });
      }
    }
    // hurt vignette + low hull warning
    const low = P.alive && P.hp === 1;
    const va = Math.max(this.hurtA * 0.8, low ? 0.25 + 0.15 * Math.sin(t * 5) : 0);
    if (va > 0.02) {
      for (let i = 0; i < 4; i++) { const a = va * (1 - i / 4); rect(0, i * 2, vw, 2, C.R, a); rect(0, vh - 2 - i * 2, vw, 2, C.R, a); rect(i * 2, 0, 2, vh, C.R, a); rect(vw - 2 - i * 2, 0, 2, vh, C.R, a); }
    }
  }

  drawBossBars(bosses) {
    const vw = fb.W, vh = fb.H, n = bosses.length, t = this.t;
    const gap = 8, totalW = Math.min(vw - 40, 300), w = Math.floor((totalW - gap * (n - 1)) / n);
    let x = Math.round(vw / 2 - totalW / 2);
    for (const b of bosses) {
      const y = vh - 14;
      rect(x - 1, y - 1, w + 2, 6, C.K);
      const k = Math.max(0, b.hp / b.maxHp);
      bar(x, y, w, 4, k, b.flash > 0 ? C.w : b.enraged ? ((t * 8) % 2 < 1 ? C.P : C.p) : C.p, C.r, { hi: C.P });
      for (const ph of b.phases ?? []) { const px = x + Math.round(w * ph); rect(px, y - 1, 1, 6, k > ph ? C.w : C.m); }
      const label = b.name + (b.dmgMul && b.dmgMul < 1 ? '  [ARMORED]' : '');
      text(label, x, y - 8, { color: C.l, shadow: C.k });
      x += w + gap;
    }
  }
}

const fmtT = (s) => { s = Math.max(0, s); const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${String(r).padStart(2, '0')}`; };
export { RAMP, frame };
