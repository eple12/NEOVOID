// Bosses. Each one has phases (hp thresholds) and a set of attacks per phase. An attack is a
// small script run each tick until it returns true. Every attack opens with a telegraph:
// a sight line, a marker circle, a wind-up flash, or a sound, at least ~0.5 s before harm.
import { TAU, clamp, dist2, angTo, turnTo, lerp } from '../core/math.js';
import { BOSSES } from './data.js';

export function spawnBoss(W, id, o = {}) {
  const def = BOSSES[id];
  const hp = def.hp * W.diff.hpMul * W.diff.bossHpMul * (o.hpK ?? 1);
  const e = W.addEnemy('mite', W.aw / 2, -40, { instant: true, noElite: true });
  Object.assign(e, {
    type: 'boss', bossId: id, def: { ...def, cr: 60 * def.sector, sector: def.sector, cost: 0 }, boss: true, ai: id, r: def.r, hp, maxHp: hp,
    st: 'intro', tm: 0, phase: 0, atk: null, gap: 1.0, invuln: true, ang: Math.PI / 2, spr: def.spr, crMul: 1, free: true,
    x: o.x ?? W.aw / 2, y: o.y ?? -50, homeX: o.homeX ?? W.aw / 2, homeY: o.homeY ?? W.ah * 0.3, parts: [], hist: [], name: def.name,
  });
  e.onDying = bossDying;
  SETUP[id]?.(e, W, o);
  W.sfx('boss_alarm', e.x);
  return e;
}

function bossDying(e, W) {
  if (e.dyingDone) return true;
  if (e.st === 'dying') return false;
  e.st = 'dying'; e.tm = e.final ? 3.2 : 2.2; e.invuln = true; e.noContact = true; e.hp = 1; e.atk = null; e.charge = 0; e.sightAng = null; e.linkOn = 0; e.lanes = null;
  for (const p of e.parts) if (!p.dead) { p.noDrop = true; W.killEnemy(p, 'boss'); }
  W.clearAllShots();
  W.hazards = W.hazards.filter((h) => h.owner !== e);
  W.sfx('boss_death', e.x); W.fx('bossdying', { e });
  W.stop(0.25);
  return false;
}

// ------------------------------------------------------------ shared pieces
const P_ = (W) => W.player;
const aimP = (e, W) => angTo(e.x, e.y, W.player.x, W.player.y);
function base(e, W, dt) {
  if (e.st === 'intro') {
    e.tm += dt; e.noContact = true;
    const k = Math.min(1, e.tm / 2.0), ease = 1 - Math.pow(1 - k, 3);
    e.x = lerp(e.x, e.homeX, ease * 0.08 + 0.02); e.y = lerp(e.y, e.homeY, ease * 0.08 + 0.02);
    if (e.tm > 0.6 && !e.roared) { e.roared = true; W.sfx('boss_roar', e.x); W.shake(5); W.fx('bossname', { e }); }
    if (e.tm >= 2.2) { e.st = 'fight'; e.invuln = false; e.noContact = false; e.gap = 0.8; W.fx('bossready', { e }); }
    return false;
  }
  if (e.st === 'dying') {
    e.tm -= dt;
    e.x += Math.sin(e.t * 50) * 0.6; e.flash = (e.t * 12) % 1 < 0.5 ? 0.05 : 0;
    if (Math.random() < dt * 14) W.fx('explode', { x: e.x + (Math.random() - 0.5) * e.r * 2.4, y: e.y + (Math.random() - 0.5) * e.r * 2.4, size: 2, sector: e.def.sector });
    if (Math.random() < dt * 6) { W.sfx('kill_mid', e.x); W.shake(3); }
    if (e.tm <= 0) {
      e.dyingDone = true; e.invuln = false;
      W.fx('bossdeath', { x: e.x, y: e.y, final: !!e.final }); W.shake(16); W.stop(0.2);
      W.killEnemy(e, 'boss');
    }
    return false;
  }
  if (e.st === 'phase') {
    e.tm -= dt;
    if (e.tm <= 0) { e.st = 'fight'; e.invuln = false; e.gap = 0.6; }
    return false;
  }
  // phase thresholds
  const th = e.phases ?? [];
  const rage = W.diff.bossRage ?? 0;
  if (e.phase < th.length && e.hp / e.maxHp <= th[e.phase] + rage * 0.08) {
    e.phase++; e.st = 'phase'; e.tm = 1.3; e.invuln = true; e.atk = null; e.lanes = null;
    W.clearAllShots(); W.hazards = W.hazards.filter((h) => h.owner !== e);
    W.sfx('phase', e.x); W.fx('phase', { e }); W.shake(8); W.stop(0.1);
    e.onPhase?.(e, W);
    return false;
  }
  return true;
}
// run the current attack, or pick the next one after a gap
function runAttacks(e, W, dt, table) {
  if (e.atk) {
    e.atk.t += dt;
    if (ATK[e.atk.name](e, W, dt, e.atk)) { const g = e.atk.gap; e.atk = null; e.lanes = null; e.gap = g ?? (e.gapBase ?? 0.9) * (e.enraged ? 0.6 : 1); }
    return;
  }
  e.gap -= dt;
  if (e.gap > 0) return;
  const list = table[Math.min(e.phase, table.length - 1)];
  let name;
  do { name = W.rng.pick(list); } while (list.length > 1 && name === e.lastAtk);
  e.lastAtk = name;
  e.atk = { name, t: 0, n: 0, s: 0 };
}
function driftTo(e, tx, ty, dt, k = 1.5) { e.x += (tx - e.x) * Math.min(1, dt * k); e.y += (ty - e.y) * Math.min(1, dt * k); }
function laser(W, e, o) {
  return W.hazard({ kind: 'laser', x: e.x, y: e.y, ang: o.ang, len: o.len ?? 900, w: o.w ?? 7, warn: o.warn ?? 1.0, life: (o.warn ?? 1.0) + (o.on ?? 1.4), owner: e, angVel: o.angVel ?? 0, ox: o.ox ?? 0, oy: o.oy ?? 0, follow: o.follow ?? true, col: o.col ?? 'hot',
    update(h, W, dt) {
      if (h.follow && h.owner) { h.x = h.owner.x + h.ox; h.y = h.owner.y + h.oy; }
      if (h.t > h.warn * 0.85) h.ang += h.angVel * dt;
      if (h.t > h.warn && !h.fired) { h.fired = true; W.sfx('laser_fire', h.x, { vol: 0.6 }); W.shake(2); }
    } });
}
function wave(W, e, x, y, o = {}) {
  const speed = o.speed ?? 140, maxR = o.maxR ?? 260;
  return W.hazard({ kind: 'wave', x, y, r0: o.r0 ?? 4, speed, w: o.w ?? 4, maxR, warn: o.warn ?? 0, life: (o.warn ?? 0) + maxR / speed, owner: e, gaps: o.gaps, gapW: o.gapW ?? 0.35, spin: o.spin ?? 0, col: o.col ?? 'hot', keep: true });
}
function zone(W, e, x, y, r, warn, life, src) { return W.hazard({ kind: 'zone', x, y, r, warn, life: warn + life, owner: e, src: src ?? 'boss' }); }

// ------------------------------------------------------------ attack scripts
// Each returns true when done. a.t = time in attack, a.n/a.s scratch counters.
export const ATK = {
  // --- generic patterns
  aimedFans(e, W, dt, a) {
    const waves = e.phase >= 2 ? 3 : 2, n = e.phase >= 1 ? 7 : 5;
    if (a.t < 0.5) { e.charge = a.t / 0.5; return false; }
    e.charge = 0;
    if (a.n < waves && a.t > 0.5 + a.n * 0.38) { W.fan(e.x, e.y + 6, aimP(e, W) + (a.n % 2 ? 0.08 : -0.08), n, n * 0.16, 90 + a.n * 8, { spr: 'eb_small' }); W.sfx('enemy_burst', e.x); a.n++; }
    return a.n >= waves && a.t > 0.5 + waves * 0.38;
  },
  ringBurst(e, W, dt, a) {
    if (a.t < 0.6) { e.charge = a.t / 0.6; return false; }
    e.charge = 0;
    const count = e.phase >= 2 ? 4 : 3;
    if (a.n < count && a.t > 0.6 + a.n * 0.5) { W.ring(e.x, e.y, 18 + e.phase * 4, 80, a.n * 0.17, { spr: a.n % 2 ? 'eb_violet' : 'eb_small' }); W.sfx('enemy_burst', e.x); a.n++; }
    return a.n >= count && a.t > 0.6 + count * 0.5;
  },
  spiral(e, W, dt, a) {
    const dur = 3.2, arms = 2 + Math.min(2, e.phase);
    if (a.t < 0.5) { e.charge = a.t / 0.5; return false; }
    e.charge = 0;
    a.s -= dt;
    if (a.s <= 0) { a.s = 0.11; a.n += 0.27; for (let k = 0; k < arms; k++) W.shoot(e.x, e.y, a.n + (k / arms) * TAU, 75, { spr: 'eb_violet' }); }
    if (W.t % 0.25 < dt) W.sfx('enemy_shot', e.x, { vol: 0.4, pitch: 1.4 });
    return a.t > 0.5 + dur;
  },

  // --- COLOSSUS
  slam(e, W, dt, a) {
    const arms = e.parts.filter((p) => !p.dead);
    if (a.t === dt || !a.init) {
      a.init = true; a.arm = arms.length ? W.rng.pick(arms) : null;
      a.tx = clamp(W.player.x, 30, W.aw - 30); a.ty = clamp(W.player.y, 30, W.ah - 30);
      a.z = zone(W, e, a.tx, a.ty, 26, 0.95, 0.12, 'slam'); W.sfx('telegraph', e.x);
      if (a.arm) a.arm.raise = 1;
    }
    if (a.t > 0.95 && !a.hit) {
      a.hit = true; if (a.arm) a.arm.raise = 0;
      W.shake(9); W.sfx('kill_big', a.tx); W.fx('slam', { x: a.tx, y: a.ty });
      // the shockwave starts under you, so it always leaves gaps to slip through
      const ng = 4 - Math.min(2, e.phase), g0 = W.rng.range(0, TAU);
      wave(W, e, a.tx, a.ty, { speed: 125, maxR: 140 + e.phase * 40, w: 4, gaps: Array.from({ length: ng }, (_, i) => g0 + (i / ng) * TAU), gapW: 0.42, col: 'gold' });
      W.ring(a.tx, a.ty, 10 + e.phase * 2, 90, W.rng.range(0, 1), { spr: 'eb_amber' });
      if (e.phase >= 2) { a.second = true; }
    }
    if (a.second && a.t > 1.6 && !a.hit2) { a.hit2 = true; const g0 = W.rng.range(0, TAU); wave(W, e, a.tx, a.ty, { speed: 110, maxR: 200, w: 4, warn: 0, gaps: [g0, g0 + TAU / 3, g0 + (2 * TAU) / 3], gapW: 0.4, col: 'gold' }); }
    return a.t > (a.second ? 2.0 : 1.5);
  },
  charge(e, W, dt, a) {
    if (!a.init) { a.init = true; a.ang = aimP(e, W); W.sfx('telegraph', e.x); e.sightAng = a.ang; }
    if (a.t < 0.85) { a.ang = turnTo(a.ang, aimP(e, W), (a.t < 0.6 ? 3 : 0) * dt); e.sightAng = a.ang; e.charge = a.t / 0.85; return false; }
    e.sightAng = null; e.charge = 0;
    if (!a.go) { a.go = true; W.sfx('dash_enemy', e.x, { pitch: 0.6 }); }
    const sp = 270;
    e.x += Math.cos(a.ang) * sp * dt; e.y += Math.sin(a.ang) * sp * dt;
    a.s -= dt;
    if (a.s <= 0) { a.s = 0.07; for (const sgn of [-1, 1]) W.shoot(e.x, e.y, a.ang + sgn * Math.PI / 2, 45, { spr: 'eb_amber', accel: 20 }); }
    const hitWall = e.x < e.r || e.x > W.aw - e.r || e.y < e.r || e.y > W.ah - e.r;
    if (hitWall) { e.x = clamp(e.x, e.r, W.aw - e.r); e.y = clamp(e.y, e.r, W.ah - e.r); W.shake(8); W.fx('slam', { x: e.x, y: e.y }); W.ring(e.x, e.y, 14, 80, 0, { spr: 'eb_amber' }); W.sfx('kill_big', e.x); return true; }
    return a.t > 3;
  },
  vents(e, W, dt, a) {
    if (a.t < 0.6) { e.charge = a.t / 0.6; return false; }
    e.charge = 0;
    if (!a.done) { a.done = true; for (let i = 0; i < 5 + e.phase; i++) { const ang = W.rng.range(0, TAU); const m = W.addEnemy('mite', e.x + Math.cos(ang) * 20, e.y + Math.sin(ang) * 20, { instant: true, noElite: true }); m.noDrop = true; } W.sfx('spawn', e.x); }
    return a.t > 1.2;
  },

  // --- DREADNOUGHT
  broadside(e, W, dt, a) {
    if (!a.init) { a.init = true; a.gapX = clamp(W.player.x + W.rng.range(-90, 90), 60, W.aw - 60); W.sfx('telegraph', e.x); e.lanes = [{ x: a.gapX, w: 40 }]; }
    if (a.t < 0.7) { e.charge = a.t / 0.7; return false; }
    e.charge = 0;
    const rows = 2 + e.phase;
    if (a.n < rows && a.t > 0.7 + a.n * 0.6) {
      // one corridor per volley; later phases snake it a little
      const g1 = a.gapX + (e.phase >= 1 ? (a.n % 2 ? 1 : -1) * 6 * e.phase : 0);
      for (let x = 8; x < W.aw; x += 18) if (Math.abs(x - g1) > 40) W.shoot(x, e.y + 10, Math.PI / 2, 58 + e.phase * 6, { spr: 'eb_big', r: 3.5 });
      W.sfx('enemy_burst', e.x); W.shake(2); a.n++;
    }
    return a.n >= rows && a.t > 0.7 + rows * 0.6;
  },
  minefield(e, W, dt, a) {
    if (a.t < 0.4) return false;
    if (!a.done) { a.done = true; for (let i = 0; i < 3 + e.phase; i++) { const m = W.addEnemy('mine', W.rng.range(40, W.aw - 40), W.rng.range(W.ah * 0.35, W.ah - 30), { instant: true }); m.noDrop = true; W.fx('blink', { x: m.x, y: m.y }); } W.sfx('mine_arm', e.x); }
    return a.t > 1.0;
  },
  coreSpiral(e, W, dt, a) {
    if (a.t < 0.6) { e.charge = a.t / 0.6; return false; }
    e.charge = 0;
    a.s -= dt;
    if (a.s <= 0) { a.s = 0.11; a.n += 0.25; for (let k = 0; k < 3; k++) W.shoot(e.x, e.y + 8, Math.PI / 2 + Math.sin(a.n) * 1.2 + (k - 1) * 0.5, 95, { spr: 'eb_small' }); }
    return a.t > 3.4;
  },
  dive(e, W, dt, a) {
    if (!a.init) { a.init = true; a.tx = clamp(W.player.x, 60, W.aw - 60); W.sfx('telegraph', e.x); a.z = zone(W, e, a.tx, W.ah * 0.55, 34, 1.0, 0.1, 'boss'); }
    if (a.t < 1.0) { e.x += (a.tx - e.x) * dt * 3; return false; }
    if (a.t < 1.45) { e.y = lerp(e.homeY, W.ah * 0.55, (a.t - 1.0) / 0.45); return false; }
    if (!a.hit) { a.hit = true; W.shake(8); W.fx('slam', { x: e.x, y: e.y }); W.ring(e.x, e.y, 20, 90, 0, { spr: 'eb_amber' }); W.sfx('kill_big', e.x); }
    e.y = lerp(e.y, e.homeY, dt * 2);
    return a.t > 2.6;
  },

  // --- QUEEN
  eggs(e, W, dt, a) {
    if (a.t < 0.5) { e.charge = a.t / 0.5; return false; }
    e.charge = 0;
    if (!a.done) {
      a.done = true;
      for (let i = 0; i < 3 + e.phase; i++) {
        const x = W.rng.range(40, W.aw - 40), y = W.rng.range(40, W.ah - 40);
        const s = W.addEnemy(W.rng.chance(0.5) ? 'spore' : 'mite', x, y, { noElite: true }); s.noDrop = true; s.spawnT = 1.2;
      }
      W.sfx('spawn', e.x);
    }
    return a.t > 1.2;
  },
  queenDash(e, W, dt, a) {
    if (!a.init) { a.init = true; a.ang = aimP(e, W); W.sfx('telegraph', e.x); }
    if (a.t < 0.8) { a.ang = turnTo(a.ang, aimP(e, W), 2.5 * dt); e.sightAng = a.ang; e.charge = a.t / 0.8; return false; }
    e.sightAng = null; e.charge = 0;
    e.x += Math.cos(a.ang) * 240 * dt; e.y += Math.sin(a.ang) * 240 * dt;
    a.s -= dt;
    if (a.s <= 0) { a.s = 0.18; W.ring(e.x, e.y, 6, 40, W.rng.range(0, 1), { spr: 'eb_violet' }); }
    if (e.x < e.r || e.x > W.aw - e.r || e.y < e.r || e.y > W.ah - e.r || a.t > 2.4) { e.x = clamp(e.x, e.r, W.aw - e.r); e.y = clamp(e.y, e.r, W.ah - e.r); W.shake(5); return true; }
    return false;
  },
  petals(e, W, dt, a) {
    if (a.t < 0.6) { e.charge = a.t / 0.6; return false; }
    e.charge = 0;
    const waves = 4;
    if (a.n < waves && a.t > 0.6 + a.n * 0.55) {
      const off = a.n * 0.2;
      for (let i = 0; i < 14; i++) W.shoot(e.x, e.y, off + (i / 14) * TAU, 70, { spr: 'eb_violet', curve: a.n % 2 ? 0.7 : -0.7 });
      W.sfx('enemy_burst', e.x, { pitch: 0.8 }); a.n++;
    }
    return a.n >= waves && a.t > 0.6 + waves * 0.55 + 0.4;
  },

  // --- PRISMATIC
  beams(e, W, dt, a) {
    if (!a.init) {
      a.init = true;
      const n = 3 + Math.min(1, e.phase), off = W.rng.range(0, TAU), dir = W.rng.sign() * (0.35 + e.phase * 0.12);
      for (let i = 0; i < n; i++) laser(W, e, { ang: off + (i / n) * TAU, warn: 1.1, on: 2.6, angVel: dir, w: 7, col: 'violet' });
      W.sfx('laser_warn', e.x);
    }
    return a.t > 3.9;
  },
  sniperBeam(e, W, dt, a) {
    if (!a.init) { a.init = true; a.n = 0; }
    const shots = 2 + e.phase;
    if (a.n < shots && a.t > a.n * 0.75) { laser(W, e, { ang: aimP(e, W), warn: 0.7, on: 0.35, w: 9, col: 'violet' }); W.sfx('laser_warn', e.x); a.n++; }
    return a.t > shots * 0.75 + 1.1;
  },
  shards(e, W, dt, a) {
    if (a.t < 0.45) { e.charge = a.t / 0.45; return false; }
    e.charge = 0;
    const waves = 2 + e.phase;
    if (a.n < waves && a.t > 0.45 + a.n * 0.7) {
      const base = aimP(e, W);
      for (let i = 0; i < 6; i++) {
        const b = W.shoot(e.x, e.y, base + (i / 6) * TAU, 110, { spr: 'eb_big', r: 3.5, life: 0.62 });
        b.onExpire = (b, W) => { for (let k = -1; k <= 1; k++) W.shoot(b.x, b.y, Math.atan2(b.vy, b.vx) + k * 0.5, 120, { spr: 'eb_violet' }); };
      }
      W.sfx('enemy_burst', e.x, { pitch: 1.3 }); a.n++;
    }
    return a.n >= waves && a.t > 0.45 + waves * 0.7 + 0.8;
  },
  blinkCorner(e, W, dt, a) {
    if (!a.init) { a.init = true; const c = [[60, 50], [W.aw - 60, 50], [60, W.ah - 50], [W.aw - 60, W.ah - 50], [W.aw / 2, W.ah / 2]]; let p; do { p = W.rng.pick(c); } while (dist2(p[0], p[1], W.player.x, W.player.y) < 90 * 90 && W.rng.next() < 0.9); a.tx = p[0]; a.ty = p[1]; W.fx('blinkmark', { x: a.tx, y: a.ty, r: e.r }); }
    if (a.t > 0.6 && !a.done) { a.done = true; W.fx('blink', { x: e.x, y: e.y }); e.x = a.tx; e.y = a.ty; e.homeX = a.tx; e.homeY = a.ty; W.fx('blink', { x: e.x, y: e.y }); W.sfx('blink', e.x); W.ring(e.x, e.y, 16, 70, 0, { spr: 'eb_violet' }); }
    return a.t > 1.0;
  },
  pauseRing(e, W, dt, a) {
    if (a.t < 0.5) { e.charge = a.t / 0.5; return false; }
    e.charge = 0;
    if (!a.done) {
      a.done = true;
      for (let i = 0; i < 24; i++) W.shoot(e.x, e.y, (i / 24) * TAU, 110, { spr: 'eb_small', delay: 0, accel: -160, maxSpeed: 200 }).home = true;
      W.sfx('enemy_burst', e.x);
    }
    if (a.t > 1.3 && !a.go) {
      a.go = true; W.sfx('telegraph', e.x, { pitch: 1.4 });
      for (const b of W.eb) if (b.home) { b.home = false; const ang = angTo(b.x, b.y, W.player.x, W.player.y) + W.rng.range(-0.12, 0.12); b.vx = Math.cos(ang) * 30; b.vy = Math.sin(ang) * 30; b.accel = 160; b.maxSpeed = 170 * W.diff.shotMul; }
    }
    return a.t > 2.2;
  },

  // --- TWINS
  twinDash(e, W, dt, a) { return ATK.charge(e, W, dt, a); },
  twinRings(e, W, dt, a) { return ATK.ringBurst(e, W, dt, a); },
  twinCurve(e, W, dt, a) {
    if (a.t < 0.5) { e.charge = a.t / 0.5; return false; }
    e.charge = 0;
    if (a.n < 5 && a.t > 0.5 + a.n * 0.3) { const b = aimP(e, W); for (const c of [-1, 1]) W.fan(e.x, e.y, b + c * 0.9, 3, 0.4, 95, { spr: 'eb_violet', curve: -c * 0.9 }); W.sfx('enemy_shot', e.x); a.n++; }
    return a.n >= 5 && a.t > 2.4;
  },
  link(e, W, dt, a) {
    const m = e.mate && !e.mate.dead ? e.mate : null;
    if (!m) return true;
    if (!a.init) { a.init = true; e.linkT = 0; m.linking = true; W.sfx('laser_warn', e.x); }
    e.linkT += dt;
    // both swing to opposite sides of the arena centre and rotate
    const cx = W.aw / 2, cy = W.ah / 2, R = Math.min(W.aw, W.ah) * 0.38, sp = 0.55 + e.phase * 0.15;
    a.ang = (a.ang ?? angTo(cx, cy, e.x, e.y)) + sp * dt * (a.t > 1.2 ? 1 : 0.3);
    driftTo(e, cx + Math.cos(a.ang) * R, cy + Math.sin(a.ang) * R, dt, 4);
    driftTo(m, cx - Math.cos(a.ang) * R, cy - Math.sin(a.ang) * R, dt, 4);
    e.linkOn = a.t > 1.2 ? 2 : 1; // 1 = warning, 2 = live
    if (e.linkOn === 2) {
      const P = W.player;
      if (P.alive && !(P.inv > 0) && !P.dashing) {
        const dx = m.x - e.x, dy = m.y - e.y, l2 = dx * dx + dy * dy, t = clamp(((P.x - e.x) * dx + (P.y - e.y) * dy) / l2, 0, 1);
        if (dist2(P.x, P.y, e.x + dx * t, e.y + dy * t) < 25) W.hurtPlayer('link');
      }
    }
    if (a.t > 5) { e.linkOn = 0; m.linking = false; return true; }
    return false;
  },

  // --- CHRONOS
  stasis(e, W, dt, a) {
    if (!a.init) {
      a.init = true;
      const P = W.player;
      const spots = [[P.x, P.y], [P.x + W.rng.range(-90, 90), P.y + W.rng.range(-70, 70)], [e.x + W.rng.range(-60, 60), e.y + W.rng.range(30, 80)]];
      for (const [x, y] of spots) W.hazard({ kind: 'stasis', x: clamp(x, 40, W.aw - 40), y: clamp(y, 40, W.ah - 40), r: 42, warn: 0.8, life: 4.6, owner: e, keepOnClear: false });
      W.sfx('telegraph', e.x, { pitch: 0.6 });
    }
    if (a.t > 1.0 && a.n < 5 && a.t > 1.0 + a.n * 0.45) { W.ring(e.x, e.y, 16, 95, a.n * 0.2, { spr: 'eb_small' }); W.sfx('enemy_burst', e.x); a.n++; }
    return a.t > 3.6;
  },
  hands(e, W, dt, a) {
    if (!a.init) {
      a.init = true;
      const base = aimP(e, W) + Math.PI * 0.6;
      laser(W, e, { ang: base, warn: 1.1, on: 5.0, angVel: 0.32 + e.phase * 0.05, w: 6, len: 900 });
      laser(W, e, { ang: base + Math.PI, warn: 1.1, on: 5.0, angVel: 0.32 + e.phase * 0.05, w: 6, len: 900 });
      if (e.phase >= 1) laser(W, e, { ang: base + Math.PI / 2, warn: 1.3, on: 4.8, angVel: -0.6, w: 4, len: 120 });
      W.sfx('laser_warn', e.x);
    }
    if (a.t > 1.5) { a.s -= dt; if (a.s <= 0) { a.s = 0.5; W.ring(e.x, e.y, 12, 60, a.t, { spr: 'eb_violet' }); } }
    return a.t > 6.3;
  },
  ticks(e, W, dt, a) {
    if (a.t < 0.4) { e.charge = a.t / 0.4; return false; }
    e.charge = 0;
    a.s -= dt;
    if (a.s <= 0) { a.s = 0.42; a.n++; W.ring(e.x, e.y, 12, 85, (a.n / 24) * TAU, { spr: 'eb_small' }); W.sfx('ui_move', e.x, { pitch: 0.5, vol: 0.8 }); }
    return a.t > 4.0;
  },
  freezeFall(e, W, dt, a) {
    if (a.t < 0.5) { e.charge = a.t / 0.5; return false; }
    e.charge = 0;
    if (!a.done) {
      a.done = true;
      for (let i = 0; i < 30; i++) { const b = W.shoot(e.x, e.y, (i / 30) * TAU, 120, { spr: 'eb_big', r: 3.5, accel: -200, maxSpeed: 220 }); b.fall = true; }
      W.sfx('enemy_burst', e.x);
    }
    if (a.t > 1.6 && !a.go) {
      a.go = true; W.sfx('telegraph', e.x, { pitch: 1.6 });
      for (const b of W.eb) if (b.fall) { b.fall = false; const ang = angTo(b.x, b.y, W.player.x, W.player.y); b.vx = Math.cos(ang) * 20; b.vy = Math.sin(ang) * 20; b.accel = 150; b.maxSpeed = 150 * W.diff.shotMul; }
    }
    return a.t > 2.6;
  },

  // --- VOID HEART
  heartSummon(e, W, dt, a) {
    if (a.t < 0.6) { e.charge = a.t / 0.6; return false; }
    e.charge = 0;
    if (!a.done) { a.done = true; const pool = ['mite', 'spore', 'blinker', 'razor', 'lancer']; for (let i = 0; i < 4; i++) { const m = W.addEnemy(W.rng.pick(pool), W.rng.range(40, W.aw - 40), W.rng.range(40, W.ah - 40), { noElite: true }); m.noDrop = true; } W.sfx('spawn', e.x); }
    return a.t > 1.3;
  },
  gapWaves(e, W, dt, a) {
    const n = 3 + Math.min(2, e.phase);
    if (a.n < n && a.t > a.n * 1.1) {
      const g = W.rng.range(0, TAU);
      wave(W, e, e.x, e.y, { speed: 105, maxR: 520, w: 4, warn: 0.5, gaps: [g, g + Math.PI], gapW: 0.42, spin: a.n % 2 ? 0.25 : -0.25, col: 'violet' });
      W.sfx('telegraph', e.x, { pitch: 0.7 }); a.n++;
    }
    return a.t > n * 1.1 + 1.0;
  },
  heartBeams(e, W, dt, a) { return ATK.beams(e, W, dt, a); },
  medley(e, W, dt, a) {
    if (!a.pick) a.pick = W.rng.pick(['slam', 'stasis', 'petals', 'pauseRing', 'sniperBeam']);
    return ATK[a.pick](e, W, dt, a);
  },
  hellfire(e, W, dt, a) {
    if (a.t < 0.6) { e.charge = a.t / 0.6; return false; }
    e.charge = 0;
    a.s -= dt;
    if (a.s <= 0) {
      a.s = 0.09; a.n += 0.19;
      for (let k = 0; k < 4; k++) W.shoot(e.x, e.y, a.n + (k / 4) * TAU, 80, { spr: 'eb_violet' });
      for (let k = 0; k < 4; k++) W.shoot(e.x, e.y, -a.n * 1.3 + (k / 4) * TAU + 0.4, 65, { spr: 'eb_small' });
    }
    return a.t > 4.2;
  },
};

// ------------------------------------------------------------ boss setups and drivers
const SETUP = {
  colossus(e, W) {
    e.phases = [0.55, 0.25];
    e.dmgMul = 0.4;
    for (const side of [-1, 1]) {
      const p = W.addEnemy('mite', e.x, e.y, { instant: true, noElite: true });
      Object.assign(p, { type: 'bossarm', bossPart: true, ai: 'arm', parent: e, side, r: 9, hp: 60 * W.diff.hpMul * W.diff.bossHpMul, spr: 'boss_colossus_arm', free: true, noDrop: false, crMul: 3, def: { cr: 4, sector: 1, cost: 0 } });
      p.maxHp = p.hp;
      p.onDeath = (p, W) => { W.fx('explode', { x: p.x, y: p.y, size: 2, sector: 1 }); if (!e.parts.some((q) => !q.dead && q !== p)) { e.dmgMul = 1; W.fx('text', { x: e.x, y: e.y - 30, txt: 'CORE EXPOSED', col: 'gold' }); W.sfx('phase', e.x); } };
      e.parts.push(p);
    }
  },
  dreadnought(e, W) {
    e.phases = [0.5, 0.2]; e.homeY = 46; e.dmgMul = 0.3; e.r = 18;
    const offs = [-38, -16, 16, 38];
    for (const ox of offs) {
      const p = W.addEnemy('mite', e.x + ox, e.y, { instant: true, noElite: true });
      Object.assign(p, { type: 'bossturret', bossPart: true, ai: 'dturret', parent: e, ox, oy: 10, r: 7, hp: 40 * W.diff.hpMul * W.diff.bossHpMul, spr: 'turret_base', free: true, crMul: 2, def: { cr: 3, sector: 1, cost: 0 }, gun: Math.PI / 2, cd: 1 + Math.abs(ox) / 40 });
      p.maxHp = p.hp;
      p.onDeath = (p, W) => { if (!e.parts.some((q) => !q.dead && q !== p)) { e.dmgMul = 1; W.fx('text', { x: e.x, y: e.y + 26, txt: 'HULL BREACHED', col: 'gold' }); W.sfx('phase', e.x); } };
      e.parts.push(p);
    }
  },
  queen(e, W) { e.phases = [0.6, 0.3]; },
  prismatic(e, W) { e.phases = [0.55, 0.25]; },
  twins(e, W) {
    e.phases = [0.5]; e.name = 'SOL'; e.spr = 'boss_sol'; e.hp *= 0.55; e.maxHp = e.hp; e.homeX = W.aw * 0.35;
    const m = W.addBoss('twins_luna', {});
    m.mate = e; e.mate = m;
  },
  twins_luna(e, W) {
    e.ai = 'twins'; e.bossId = 'twins'; e.phases = [0.5]; e.name = 'LUNA'; e.spr = 'boss_luna'; e.hp *= 0.75; e.maxHp = e.hp; e.homeX = W.aw * 0.65; e.x = W.aw * 0.8; e.luna = true;
  },
  chronos(e, W) { e.phases = [0.5, 0.22]; },
  heart(e, W) {
    e.phases = [0.66, 0.33, 0.1]; e.final = true; e.homeY = W.ah * 0.5; e.homeX = W.aw / 2; e.dmgMul = 0.45;
    for (let i = 0; i < 4; i++) {
      const p = W.addEnemy('mite', e.x, e.y, { instant: true, noElite: true });
      Object.assign(p, { type: 'heartsat', bossPart: true, ai: 'sat', parent: e, idx: i, r: 8, hp: 90 * W.diff.hpMul * W.diff.bossHpMul, spr: 'boss_heart_sat', free: true, crMul: 3, def: { cr: 4, sector: 4, cost: 0 }, cd: 1.5 + i * 0.6 });
      p.maxHp = p.hp;
      p.onDeath = (p, W) => { if (!e.parts.some((q) => !q.dead && q !== p)) { e.dmgMul = 1; W.fx('text', { x: e.x, y: e.y - 36, txt: 'SHELL BROKEN', col: 'gold' }); } };
      e.parts.push(p);
    }
  },
};
// twins_luna reuses spawnBoss via a pseudo id
BOSSES.twins_luna = { ...BOSSES.twins, name: 'LUNA', spr: 'boss_luna' };

const TABLE = {
  colossus: [['slam', 'aimedFans', 'slam', 'vents'], ['slam', 'charge', 'aimedFans', 'vents'], ['slam', 'charge', 'aimedFans', 'charge']],
  dreadnought: [['broadside', 'minefield', 'broadside'], ['broadside', 'coreSpiral', 'dive', 'minefield'], ['coreSpiral', 'dive', 'broadside']],
  queen: [['eggs', 'spiral', 'ringBurst'], ['queenDash', 'spiral', 'eggs', 'petals'], ['petals', 'queenDash', 'spiral', 'eggs']],
  prismatic: [['beams', 'shards', 'sniperBeam'], ['blinkCorner', 'beams', 'pauseRing', 'shards'], ['beams', 'pauseRing', 'sniperBeam', 'blinkCorner']],
  sol: [['twinDash', 'aimedFans', 'link'], ['twinDash', 'aimedFans', 'twinDash', 'link']],
  luna: [['twinRings', 'twinCurve', 'spiral'], ['twinCurve', 'spiral', 'twinRings']],
  chronos: [['stasis', 'ticks', 'hands'], ['hands', 'freezeFall', 'stasis', 'ticks'], ['freezeFall', 'hands', 'stasis', 'freezeFall']],
  heart: [['heartSummon', 'spiral', 'heartBeams', 'ringBurst'], ['medley', 'gapWaves', 'heartBeams', 'medley'], ['gapWaves', 'hellfire', 'medley', 'gapWaves'], ['hellfire', 'gapWaves']],
};

export const BOSS_AI = {
  colossus(e, W, dt) {
    if (!base(e, W, dt)) return updParts(e, W, dt);
    // stomp around the upper half, leaning toward the player
    if (!e.atk || e.atk.name !== 'charge') {
      const tx = clamp(W.player.x, 70, W.aw - 70), ty = clamp(W.player.y - 90, 50, W.ah * 0.45);
      driftTo(e, tx, ty, dt, 0.4);
    }
    runAttacks(e, W, dt, TABLE.colossus);
    updParts(e, W, dt);
  },
  arm(p, W, dt) {
    const e = p.parent;
    if (!e || e.dead) { p.dead = true; return; }
    const lift = (p.raise ?? 0) * -8;
    p.x = e.x + p.side * 26; p.y = e.y + 6 + lift + Math.sin(e.t * 3 + p.side) * 2;
    p.invuln = e.st === 'intro' || e.st === 'phase';
    p.cd = (p.cd ?? 1.2 + (p.side > 0 ? 0.6 : 0)) - dt * W.diff.fireMul;
    if (p.cd <= 0 && e.st === 'fight') { p.cd = 2.3; W.fan(p.x, p.y + 6, angTo(p.x, p.y, W.player.x, W.player.y), 2, 0.22, 100, { spr: 'eb_amber' }); W.sfx('enemy_shot', p.x); }
  },
  dreadnought(e, W, dt) {
    if (!base(e, W, dt)) return updParts(e, W, dt);
    if (!e.atk || e.atk.name !== 'dive') { e.x = W.aw / 2 + Math.sin(e.t * 0.35) * (W.aw / 2 - 70); e.y += (e.homeY - e.y) * dt * 2; }
    runAttacks(e, W, dt, TABLE.dreadnought);
    updParts(e, W, dt);
  },
  dturret(p, W, dt) {
    const e = p.parent;
    if (!e || e.dead) { p.dead = true; return; }
    p.x = e.x + p.ox; p.y = e.y + p.oy;
    p.invuln = e.st === 'intro' || e.st === 'phase';
    p.gun = turnTo(p.gun, angTo(p.x, p.y, W.player.x, W.player.y), 2 * dt); p.ang = p.gun;
    p.cd -= dt * W.diff.fireMul;
    p.warn = p.cd < 0.35;
    if (p.cd <= 0 && e.st === 'fight') { p.cd = 2.2 + W.rng.range(0, 0.8); W.fan(p.x, p.y, p.gun, 3, 0.3, 105, { spr: 'eb_small' }); W.sfx('enemy_shot', p.x); }
  },
  queen(e, W, dt) {
    if (!base(e, W, dt)) return;
    if (!e.atk || e.atk.name !== 'queenDash') {
      if (!e.wx || dist2(e.x, e.y, e.wx, e.wy) < 20 * 20 || e.t % 5 < dt) { e.wx = W.rng.range(70, W.aw - 70); e.wy = W.rng.range(50, W.ah - 50); }
      driftTo(e, e.wx, e.wy, dt, 0.5);
    }
    if (e.phase >= 2 && W.t % 3 < dt && W.aliveCount() < 14) { const s = W.addEnemy('spore', e.x, e.y, { noElite: true, instant: true }); s.noDrop = true; }
    runAttacks(e, W, dt, TABLE.queen);
  },
  prismatic(e, W, dt) {
    if (!base(e, W, dt)) return;
    driftTo(e, e.homeX + Math.sin(e.t * 0.7) * 40, e.homeY + Math.cos(e.t * 0.9) * 20, dt, 0.8);
    e.ang = e.t * 0.8;
    runAttacks(e, W, dt, TABLE.prismatic);
  },
  twins(e, W, dt) {
    const mate = e.mate && !e.mate.dead && e.mate.st !== 'dying' ? e.mate : null;
    if (!mate && !e.enraged && e.st !== 'intro' && e.st !== 'dying') {
      e.enraged = true; e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.2); e.gapBase = 0.5;
      W.fx('text', { x: e.x, y: e.y - 24, txt: 'ENRAGED', col: 'hot' }); W.sfx('boss_roar', e.x); W.shake(6);
    }
    if (!base(e, W, dt)) return;
    if (e.linking) return; // the partner drives the link
    if (!e.atk || (e.atk.name !== 'twinDash' && e.atk.name !== 'link')) {
      if (e.luna) driftTo(e, clamp(W.aw - W.player.x, 60, W.aw - 60), clamp(W.ah - W.player.y, 50, W.ah - 50), dt, 0.6);
      else driftTo(e, clamp(W.player.x + Math.sin(e.t) * 80, 60, W.aw - 60), clamp(W.player.y - 80, 40, W.ah - 40), dt, 0.5);
    }
    const table = e.luna ? TABLE.luna : TABLE.sol;
    const mod = e.enraged ? [table[table.length - 1].filter((n) => n !== 'link')] : table;
    runAttacks(e, W, dt, mod);
  },
  chronos(e, W, dt) {
    if (!base(e, W, dt)) return;
    driftTo(e, W.aw / 2 + Math.sin(e.t * 0.4) * 60, W.ah * 0.32 + Math.cos(e.t * 0.5) * 20, dt, 0.8);
    e.ang = e.t * 0.5;
    runAttacks(e, W, dt, TABLE.chronos);
  },
  heart(e, W, dt) {
    if (!base(e, W, dt)) return updParts(e, W, dt);
    driftTo(e, W.aw / 2 + Math.sin(e.t * 0.3) * 50, W.ah / 2 + Math.cos(e.t * 0.37) * 30, dt, 0.6);
    e.ang = e.t * 0.3;
    runAttacks(e, W, dt, TABLE.heart);
    updParts(e, W, dt);
  },
  sat(p, W, dt) {
    const e = p.parent;
    if (!e || e.dead) { p.dead = true; return; }
    const a = e.t * 0.7 + (p.idx / 4) * TAU, R = 46;
    p.x = e.x + Math.cos(a) * R; p.y = e.y + Math.sin(a) * R; p.ang = a;
    p.invuln = e.st === 'intro' || e.st === 'phase';
    p.cd -= dt * W.diff.fireMul;
    p.warn = p.cd < 0.4;
    if (p.cd <= 0 && e.st === 'fight') { p.cd = 2.6 + W.rng.range(0, 0.8); W.fan(p.x, p.y, angTo(p.x, p.y, W.player.x, W.player.y), 3, 0.35, 100, { spr: 'eb_violet' }); W.sfx('enemy_shot', p.x); }
  },
};
function updParts(e, W, dt) { e.parts = e.parts.filter((p) => !p.dead); void dt; }
export { P_ };
