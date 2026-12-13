// Hostile spawning and behaviour. Each AI is a small state machine; every attack has a
// readable wind-up (a flash, a sight line, a marker) before it can hurt.
import { TAU, clamp, dist2, angTo, turnTo, wrapAng } from '../core/math.js';
import { ENEMIES, AFFIXES } from './data.js';
import { segDist2 } from './world.js';

const AFFIX_IDS = Object.keys(AFFIXES);

export function spawnEnemy(W, type, x, y, o = {}) {
  const def = ENEMIES[type];
  const e = {
    type, def, x, y, vx: 0, vy: 0, r: def.r, hp: 1, maxHp: 1, ang: angTo(x, y, W.player.x, W.player.y), t: 0, st: 'init', tm: 0,
    flash: 0, spawnT: o.instant ? 0 : 0.75, elite: false, affix: null, shield: 0, spd: def.speed, fire: W.diff.fireMul, kx: 0, ky: 0,
  };
  let hp = def.hp * W.diff.hpMul * (o.hpK ?? 1);
  if (!o.noElite && def.sector > 0 && W.rng.chance(o.eliteChance ?? W.diff.eliteChance)) {
    e.elite = true; hp *= 3; e.r = Math.round(def.r * 1.25);
    e.affix = W.rng.pick(AFFIX_IDS);
    if (e.affix === 'swift') { e.spd *= 1.45; e.fire *= 1.3; }
    if (e.affix === 'shielded') e.shield = hp * 0.6;
  }
  if (o.elite) { e.elite = true; hp *= o.elite === true ? 3 : o.elite; e.r = Math.round(def.r * 1.25); e.affix = o.affix ?? W.rng.pick(AFFIX_IDS); if (e.affix === 'shielded') e.shield = hp * 0.6; if (e.affix === 'swift') { e.spd *= 1.45; e.fire *= 1.3; } }
  e.hp = e.maxHp = hp;
  if (type === 'bulwark') e.frontShield = true;
  if (type === 'mine') { e.noContact = true; e.passive = true; e.noDrop = true; }
  if (type === 'echo') { e.noDrop = false; e.intangibleT = 0; }
  if (o.vx != null) { e.vx = o.vx; e.vy = o.vy; }
  if (type === 'tether' && !o.mate) {
    const m = W.addEnemy('tether', x + 40, y, { ...o, mate: e, noElite: true, instant: o.instant });
    m.mate = e; e.mate = m; m.spawnT = e.spawnT; m.hp = m.maxHp = e.maxHp; m.elite = e.elite; m.affix = e.affix; m.shield = e.shield; m.r = e.r;
    e.lead = true;
  }
  if (o.mate) e.mate = o.mate;
  W.sfx('spawn', x, { vol: 0.4 });
  return e;
}

// ------------------------------------------------------------ helpers
function steer(e, tx, ty, speed, dt, turn = 5) {
  const want = angTo(e.x, e.y, tx, ty);
  e.ang = turnTo(e.ang, want, turn * dt);
  e.vx = Math.cos(e.ang) * speed; e.vy = Math.sin(e.ang) * speed;
  e.x += e.vx * dt; e.y += e.vy * dt;
}
function separate(e, W, dt, k = 60) {
  W.near(e.x, e.y, e.r * 2 + 4, (o) => {
    if (o === e || o.boss || o.passive) return;
    const dx = e.x - o.x, dy = e.y - o.y, d2 = dx * dx + dy * dy, m = e.r + o.r;
    if (d2 < m * m && d2 > 0.01) { const d = Math.sqrt(d2), f = ((m - d) / m) * k * dt; e.x += (dx / d) * f; e.y += (dy / d) * f; }
  });
}
const pAng = (e, W) => angTo(e.x, e.y, W.player.x, W.player.y);
const pDist = (e, W) => Math.sqrt(dist2(e.x, e.y, W.player.x, W.player.y));
function keepRange(e, W, dt, want, speed, orbitDir = 1) {
  const P = W.player, d = pDist(e, W), a = pAng(e, W);
  let mx = 0, my = 0;
  if (d > want + 15) { mx += Math.cos(a); my += Math.sin(a); }
  else if (d < want - 15) { mx -= Math.cos(a); my -= Math.sin(a); }
  mx += Math.cos(a + (Math.PI / 2) * orbitDir) * 0.7; my += Math.sin(a + (Math.PI / 2) * orbitDir) * 0.7;
  // stay away from walls
  if (e.x < 30) mx += 1; if (e.x > W.aw - 30) mx -= 1; if (e.y < 30) my += 1; if (e.y > W.ah - 30) my -= 1;
  const l = Math.hypot(mx, my) || 1;
  e.vx += ((mx / l) * speed - e.vx) * Math.min(1, dt * 3); e.vy += ((my / l) * speed - e.vy) * Math.min(1, dt * 3);
  e.x += e.vx * dt; e.y += e.vy * dt;
  void P;
}

// ------------------------------------------------------------ behaviours
export const AI = {
  mite(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.wob = W.rng.range(0, TAU); e.wobS = W.rng.range(2, 4); }
    const P = W.player, a = pAng(e, W) + Math.sin(e.t * e.wobS + e.wob) * 0.7;
    const sp = e.spd * (1 + 0.15 * Math.sin(e.t * 3 + e.wob));
    e.ang = turnTo(e.ang, a, 4.5 * dt);
    e.vx = Math.cos(e.ang) * sp; e.vy = Math.sin(e.ang) * sp;
    e.x += e.vx * dt; e.y += e.vy * dt;
    separate(e, W, dt, 40);
    void P;
  },
  shard(e, W, dt) {
    if (e.st === 'init') { e.st = 'burst'; e.tm = 0.35; }
    if (e.st === 'burst') { e.x += e.vx * dt; e.y += e.vy * dt; e.vx *= 0.92; e.vy *= 0.92; e.tm -= dt; if (e.tm <= 0) e.st = 'go'; return; }
    steer(e, W.player.x, W.player.y, e.spd, dt, 3.5);
    separate(e, W, dt, 40);
  },
  rammer(e, W, dt) {
    if (e.st === 'init') { e.st = 'stalk'; e.tm = W.rng.range(1.2, 2.2); }
    if (e.st === 'stalk') {
      const d = pDist(e, W);
      steer(e, W.player.x, W.player.y, d > 110 ? e.spd : e.spd * 0.3, dt, 3);
      separate(e, W, dt);
      e.tm -= dt * e.fire;
      if (e.tm <= 0 && d < 230) { e.st = 'wind'; e.tm = 0.7; W.sfx('telegraph', e.x, { vol: 0.6 }); }
    } else if (e.st === 'wind') {
      e.ang = turnTo(e.ang, pAng(e, W), 6 * dt);
      e.lock = e.ang;
      e.x += Math.cos(e.ang) * -10 * dt; e.y += Math.sin(e.ang) * -10 * dt; // rears back
      e.tm -= dt;
      if (e.tm <= 0) { e.st = 'charge'; e.tm = 0.55; W.sfx('dash_enemy', e.x); W.fx('dashline', { e }); }
    } else if (e.st === 'charge') {
      const sp = 310 * (e.affix === 'swift' ? 1.25 : 1);
      e.x += Math.cos(e.lock) * sp * dt; e.y += Math.sin(e.lock) * sp * dt;
      e.tm -= dt;
      if (W.t % 0.04 < dt) W.fx('trail', { x: e.x, y: e.y, col: 'rust' });
      if (e.tm <= 0 || e.x <= e.r + 1 || e.x >= W.aw - e.r - 1 || e.y <= e.r + 1 || e.y >= W.ah - e.r - 1) {
        if (e.tm > 0) { W.shake(2); W.fx('spark', { x: e.x, y: e.y, a: e.lock + Math.PI, n: 6 }); }
        e.st = 'recover'; e.tm = 0.7;
      }
    } else if (e.st === 'recover') { e.tm -= dt; if (e.tm <= 0) { e.st = 'stalk'; e.tm = W.rng.range(1.4, 2.4); } }
  },
  turret(e, W, dt) {
    if (e.st === 'init') { e.st = 'idle'; e.tm = W.rng.range(1.0, 2.0); e.gun = pAng(e, W); }
    e.gun = turnTo(e.gun, pAng(e, W), 2.2 * dt);
    e.ang = e.gun;
    e.tm -= dt * e.fire;
    if (e.st === 'idle' && e.tm <= 0.45) e.st = 'warn';
    if (e.st === 'warn' && e.tm <= 0) { e.st = 'burst'; e.shots = 3; e.tm = 0; }
    if (e.st === 'burst') {
      e.tm -= dt;
      if (e.tm <= 0) {
        e.tm = 0.13; e.shots--;
        W.shoot(e.x + Math.cos(e.gun) * 8, e.y + Math.sin(e.gun) * 8, e.gun, 120, { spr: 'eb_small' });
        W.sfx('enemy_shot', e.x); W.fx('emuzzle', { x: e.x + Math.cos(e.gun) * 9, y: e.y + Math.sin(e.gun) * 9 });
        if (e.shots <= 0) { e.st = 'idle'; e.tm = W.rng.range(2.4, 3.0); }
      }
    }
  },
  splitter(e, W, dt) {
    steer(e, W.player.x, W.player.y, e.spd, dt, 2);
    separate(e, W, dt);
    if (!e.onDeath) e.onDeath = (e, W) => {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + W.rng.range(0, 1), c = W.addEnemy('shard', e.x, e.y, { instant: true, noElite: true, vx: Math.cos(a) * 140, vy: Math.sin(a) * 140 });
        c.ang = a;
      }
    };
  },
  bulwark(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.tm = W.rng.range(2, 3); }
    e.ang = turnTo(e.ang, pAng(e, W), 1.0 * dt * (e.affix === 'swift' ? 1.6 : 1));
    const d = pDist(e, W);
    if (d > 60) { e.x += Math.cos(e.ang) * e.spd * dt; e.y += Math.sin(e.ang) * e.spd * dt; }
    separate(e, W, dt);
    e.tm -= dt * e.fire;
    if (e.tm < 0.4 && !e.warned) { e.warned = true; }
    if (e.tm <= 0) {
      e.warned = false; e.tm = W.rng.range(3, 3.8);
      const n = W.sector >= 2 ? 3 : 1;
      W.fan(e.x + Math.cos(e.ang) * 10, e.y + Math.sin(e.ang) * 10, e.ang, n, 0.5, 75, { spr: 'eb_big', r: 3.5 });
      W.sfx('enemy_burst', e.x);
    }
  },
  minelayer(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.tm = 1.5; pickWaypoint(e, W); e.mines = []; }
    if (dist2(e.x, e.y, e.wx, e.wy) < 20 * 20) pickWaypoint(e, W);
    steer(e, e.wx, e.wy, e.spd, dt, 2.5);
    separate(e, W, dt);
    e.tm -= dt * e.fire;
    e.mines = e.mines.filter((m) => !m.dead);
    if (e.tm <= 0) {
      e.tm = 2.3;
      if (e.mines.length < (e.elite ? 6 : 4)) { e.mines.push(W.addEnemy('mine', e.x - Math.cos(e.ang) * 8, e.y - Math.sin(e.ang) * 8, { instant: true, noElite: true })); W.sfx('mine_arm', e.x); }
    }
  },
  mine(e, W, dt) {
    if (e.st === 'init') { e.st = 'arming'; e.tm = 0.9; e.life = 8; }
    e.life -= dt;
    if (e.st === 'arming') { e.tm -= dt; if (e.tm <= 0) e.st = 'armed'; return; }
    if (e.st === 'armed') {
      if (dist2(e.x, e.y, W.player.x, W.player.y) < 26 * 26 || e.life <= 0) { e.st = 'fuse'; e.tm = 0.35; W.sfx('mine_arm', e.x, { pitch: 1.5 }); }
    } else if (e.st === 'fuse') {
      e.tm -= dt;
      if (e.tm <= 0) {
        W.ring(e.x, e.y, 8, 85, W.rng.range(0, 1), { spr: 'eb_amber' });
        W.fx('boom', { x: e.x, y: e.y, size: 1, col: 'gold' }); W.sfx('kill_small', e.x);
        e.dead = true;
      }
    }
    if (!e.onDeath) e.onDeath = () => {};
  },
  spore(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.wob = W.rng.range(0, TAU); }
    const a = pAng(e, W) + Math.sin(e.t * 1.3 + e.wob) * 0.9;
    e.ang = a;
    e.x += Math.cos(a) * e.spd * dt; e.y += Math.sin(a) * e.spd * dt + Math.sin(e.t * 2 + e.wob) * 6 * dt;
    separate(e, W, dt);
    if (!e.onDeath) e.onDeath = (e, W) => { W.ring(e.x, e.y, e.elite ? 12 : 8, 52, W.rng.range(0, 1), { spr: 'eb_violet' }); };
  },
  lancer(e, W, dt) {
    if (e.st === 'init') { e.st = 'move'; e.tm = W.rng.range(1.5, 2.5); e.orbit = W.rng.sign(); }
    if (e.st === 'move') {
      keepRange(e, W, dt, 170, e.spd, e.orbit);
      e.ang = turnTo(e.ang, pAng(e, W), 4 * dt);
      e.tm -= dt * e.fire;
      if (e.tm <= 0) { e.st = 'aim'; e.tm = 0.95; W.sfx('laser_warn', e.x, { vol: 0.5 }); }
    } else if (e.st === 'aim') {
      e.tm -= dt;
      if (e.tm > 0.28) e.ang = turnTo(e.ang, pAng(e, W), 3 * dt);
      e.sight = true;
      if (e.tm <= 0) {
        e.sight = false;
        W.shoot(e.x + Math.cos(e.ang) * 9, e.y + Math.sin(e.ang) * 9, e.ang, 300, { spr: 'eb_needle', r: 2.2 });
        if (e.elite) { W.shoot(e.x, e.y, e.ang + 0.18, 280, { spr: 'eb_needle', r: 2.2 }); W.shoot(e.x, e.y, e.ang - 0.18, 280, { spr: 'eb_needle', r: 2.2 }); }
        W.sfx('shot_rail', e.x, { vol: 0.35, pitch: 0.7 });
        e.st = 'move'; e.tm = W.rng.range(2.4, 3.2); e.orbit = W.rng.sign();
      }
    }
  },
  mender(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.orbit = W.rng.sign(); }
    let best = null, bd = 120 * 120;
    for (const o of W.enemies) {
      if (o === e || o.dead || o.spawnT > 0 || o.passive || o.boss) continue;
      if (o.hp >= o.maxHp) continue;
      const d = dist2(e.x, e.y, o.x, o.y);
      if (d < bd) { bd = d; best = o; }
    }
    e.healTarget = best;
    if (best) {
      best.hp = Math.min(best.maxHp, best.hp + (3.2 + best.maxHp * 0.04) * dt * (e.elite ? 2 : 1));
      if (W.t % 0.5 < dt) W.sfx('heal_beam', e.x, { vol: 0.4 });
    }
    keepRange(e, W, dt, 150, e.spd, e.orbit);
    e.ang = pAng(e, W);
  },
  blinker(e, W, dt) {
    if (e.st === 'init') { e.st = 'wait'; e.tm = W.rng.range(1.0, 1.8); }
    e.ang = pAng(e, W);
    if (e.st === 'wait') {
      e.x += Math.sin(e.t * 2) * 8 * dt;
      e.tm -= dt * e.fire;
      if (e.tm <= 0) {
        const P = W.player;
        let tx, ty, tries = 0;
        do { const a = W.rng.range(0, TAU), d = W.rng.range(75, 105); tx = P.x + Math.cos(a) * d; ty = P.y + Math.sin(a) * d; tries++; }
        while ((tx < 20 || ty < 20 || tx > W.aw - 20 || ty > W.ah - 20) && tries < 12);
        e.tx = clamp(tx, 20, W.aw - 20); e.ty = clamp(ty, 20, W.ah - 20);
        e.st = 'warn'; e.tm = 0.6;
      }
    } else if (e.st === 'warn') {
      e.tm -= dt;
      if (e.tm <= 0) {
        W.fx('blink', { x: e.x, y: e.y }); W.sfx('blink', e.x);
        e.x = e.tx; e.y = e.ty; W.fx('blink', { x: e.x, y: e.y });
        e.st = 'fire'; e.tm = 0.3;
      }
    } else if (e.st === 'fire') {
      e.tm -= dt;
      if (e.tm <= 0) {
        W.fan(e.x, e.y, pAng(e, W), e.elite ? 7 : 5, 0.9, 100, { spr: 'eb_violet' });
        W.sfx('enemy_burst', e.x);
        e.st = 'wait'; e.tm = W.rng.range(2.2, 2.8);
      }
    }
  },
  tether(e, W, dt) {
    const m = e.mate && !e.mate.dead ? e.mate : null;
    if (e.st === 'init') { e.st = 'go'; e.ph = e.lead ? 0 : Math.PI; e.beamT = 0; }
    if (m) {
      if (e.lead) {
        // the lead moves the pair's centre; both orbit it
        e.cx = e.cx ?? (e.x + m.x) / 2; e.cy = e.cy ?? (e.y + m.y) / 2;
        const a = angTo(e.cx, e.cy, W.player.x, W.player.y);
        e.cx += Math.cos(a) * e.spd * dt; e.cy += Math.sin(a) * e.spd * dt;
        e.cx = clamp(e.cx, 40, W.aw - 40); e.cy = clamp(e.cy, 40, W.ah - 40);
        e.spin = (e.spin ?? 0) + dt * 0.9;
        const R = 34 + Math.sin(e.t * 0.8) * 12;
        e.x = e.cx + Math.cos(e.spin) * R; e.y = e.cy + Math.sin(e.spin) * R;
        m.x = e.cx - Math.cos(e.spin) * R; m.y = e.cy - Math.sin(e.spin) * R;
        e.beamT += dt;
        e.beamOn = e.beamT > 1.0;
        m.beamOn = e.beamOn;
        const P = W.player;
        if (e.beamOn && P.alive && !(P.inv > 0) && !P.dashing && segDist2(P.x, P.y, e.x, e.y, m.x, m.y) < (P.r + 2) ** 2) W.hurtPlayer('tether');
      }
    } else {
      e.beamOn = false;
      steer(e, W.player.x, W.player.y, e.spd * 1.8, dt, 3);
    }
  },
  leech(e, W, dt) {
    const P = W.player;
    if (e.latch) {
      if (P.latched !== e) { e.latch = null; e.cool = 2; return; }
      e.x = P.x + Math.cos(e.t * 6) * 5; e.y = P.y + Math.sin(e.t * 6) * 5;
      e.latchT = (e.latchT ?? 0) + dt; P.slowT = Math.max(P.slowT, 0.2);
      P.charge = Math.max(0, P.charge - 4 * dt);
      if (e.latchT > 3) { e.latch = null; P.latched = null; e.latchT = 0; e.cool = 2.2; const a = W.rng.range(0, TAU); e.x += Math.cos(a) * 30; e.y += Math.sin(a) * 30; }
      return;
    }
    if (e.cool > 0) { e.cool -= dt; e.x += Math.cos(e.ang + Math.PI) * 40 * dt; e.y += Math.sin(e.ang + Math.PI) * 40 * dt; return; }
    const wob = Math.sin(e.t * 9) * 0.5;
    steer(e, P.x, P.y, e.spd, dt, 3.2);
    e.ang += wob * dt;
    separate(e, W, dt);
  },
  mirror(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.tm = W.rng.range(1.2, 2); }
    const tx = W.aw - W.player.x, ty = W.ah - W.player.y;
    const d = Math.sqrt(dist2(e.x, e.y, tx, ty));
    if (d > 2) { const a = angTo(e.x, e.y, tx, ty), sp = Math.min(150 * (e.affix === 'swift' ? 1.3 : 1), d * 3); e.x += Math.cos(a) * sp * dt; e.y += Math.sin(a) * sp * dt; }
    e.ang = pAng(e, W);
    e.tm -= dt * e.fire;
    if (e.tm < 0.35) e.warn = true;
    if (e.tm <= 0) {
      e.warn = false; e.tm = W.rng.range(1.7, 2.2);
      W.fan(e.x, e.y, e.ang, e.elite ? 3 : 2, 0.16, 115, { spr: 'eb_small' });
      W.sfx('enemy_shot', e.x);
    }
  },
  graviton(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.tm = 3; }
    steer(e, W.player.x, W.player.y, e.spd, dt, 1);
    separate(e, W, dt, 30);
    const P = W.player, d2 = dist2(e.x, e.y, P.x, P.y), R = 120;
    e.pulling = d2 < R * R;
    if (e.pulling && P.alive && !P.dashing) {
      const d = Math.sqrt(d2) || 1, f = 46 * (1 - d / R) * (e.elite ? 1.4 : 1);
      P.x += ((e.x - P.x) / d) * f * dt; P.y += ((e.y - P.y) / d) * f * dt;
    }
    e.tm -= dt * e.fire;
    if (e.tm <= 0) { e.tm = 4.2; W.ring(e.x, e.y, 12, 48, W.rng.range(0, 1), { spr: 'eb_violet' }); W.sfx('enemy_burst', e.x, { pitch: 0.6 }); }
  },
  carrier(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.tm = 1.5; e.kids = []; }
    if (dist2(e.x, e.y, W.player.x, W.player.y) > 140 * 140) steer(e, W.player.x, W.player.y, e.spd, dt, 0.8);
    else e.ang = turnTo(e.ang, pAng(e, W), 0.8 * dt);
    separate(e, W, dt, 30);
    e.kids = e.kids.filter((k) => !k.dead);
    e.tm -= dt * e.fire;
    if (e.tm < 0.5) e.warn = true;
    if (e.tm <= 0) {
      e.warn = false; e.tm = 3.4;
      const max = e.elite ? 9 : 6;
      for (let i = 0; i < 2 && e.kids.length < max; i++) {
        const a = e.ang + Math.PI + W.rng.range(-0.6, 0.6);
        const k = W.addEnemy('mite', e.x + Math.cos(a) * 12, e.y + Math.sin(a) * 12, { instant: true, noElite: true, hpK: 1 });
        k.noDrop = true; k.ang = a; e.kids.push(k);
      }
      W.sfx('spawn', e.x);
    }
  },
  echo(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.life = 12; e.lag = 120; }
    const h = W.history, i = Math.max(0, h.length - 2 - e.lag * 2);
    if (h.length > 4) {
      const tx = h[i], ty = h[i + 1];
      const a = angTo(e.x, e.y, tx, ty), d = Math.sqrt(dist2(e.x, e.y, tx, ty));
      e.x += Math.cos(a) * Math.min(d, 200 * dt); e.y += Math.sin(a) * Math.min(d, 200 * dt);
      if (d > 0.5) e.ang = a;
    }
    e.life -= dt;
    if (e.life <= 0) {
      W.ring(e.x, e.y, 10, 70, 0, { spr: 'eb_small' }); W.fx('boom', { x: e.x, y: e.y, size: 1 }); W.sfx('kill_small', e.x);
      e.noDrop = true; e.dead = true;
    }
  },
  weaver(e, W, dt) {
    if (e.st === 'init') { e.st = 'go'; e.tm = 2; pickWaypoint(e, W); e.spinA = W.rng.range(0, TAU); e.cycle = 0; }
    if (dist2(e.x, e.y, e.wx, e.wy) < 20 * 20) pickWaypoint(e, W);
    steer(e, e.wx, e.wy, e.spd, dt, 1.5);
    separate(e, W, dt);
    e.cycle += dt * e.fire;
    const on = e.cycle % 5.2 > 2.0;
    e.warn = e.cycle % 5.2 > 1.5 && !on;
    if (on) {
      e.tm -= dt;
      if (e.tm <= 0) {
        e.tm = 0.24;
        e.spinA += 0.33;
        const arms = e.elite ? 4 : 3;
        for (let k = 0; k < arms; k++) W.shoot(e.x, e.y, e.spinA + (k / arms) * TAU, 62, { spr: 'eb_violet' });
        if (W.t % 0.5 < dt) W.sfx('enemy_shot', e.x, { vol: 0.5, pitch: 1.3 });
      }
    }
  },
  razor(e, W, dt) {
    if (e.st === 'init') {
      e.st = 'go';
      const a = pAng(e, W) + W.rng.range(-0.5, 0.5); e.vx = Math.cos(a) * e.spd; e.vy = Math.sin(a) * e.spd; e.warmup = 0.6;
    }
    if (e.warmup > 0) { e.warmup -= dt; e.warn = true; return; }
    e.warn = false;
    e.x += e.vx * dt; e.y += e.vy * dt;
    let bounced = false;
    if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx); bounced = true; }
    if (e.x > W.aw - e.r) { e.x = W.aw - e.r; e.vx = -Math.abs(e.vx); bounced = true; }
    if (e.y < e.r) { e.y = e.r; e.vy = Math.abs(e.vy); bounced = true; }
    if (e.y > W.ah - e.r) { e.y = W.ah - e.r; e.vy = -Math.abs(e.vy); bounced = true; }
    if (bounced) {
      const sp = Math.min(175, Math.hypot(e.vx, e.vy) * 1.04), a = Math.atan2(e.vy, e.vx) + W.rng.range(-0.15, 0.15);
      e.vx = Math.cos(a) * sp; e.vy = Math.sin(a) * sp;
      W.fx('spark', { x: e.x, y: e.y, a, n: 5 }); W.sfx('hit_armor', e.x, { vol: 0.4, pitch: 0.7 });
    }
    e.ang = e.t * 14;
  },
};
AI.shard = AI.shard;

function pickWaypoint(e, W) {
  const P = W.player;
  for (let i = 0; i < 8; i++) {
    const x = W.rng.range(30, W.aw - 30), y = W.rng.range(30, W.ah - 30);
    if (dist2(x, y, P.x, P.y) > 100 * 100 || i === 7) { e.wx = x; e.wy = y; return; }
  }
}
export { wrapAng };
