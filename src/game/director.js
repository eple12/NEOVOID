// The director decides what spawns, where and when. It spends a threat budget that grows
// through a fight, holds back when the arena is already crowded, and throws a telegraphed
// surge twice per fight so the pacing breathes: build, spike, release, clear.
import { TAU, dist2 } from '../core/math.js';
import { ENEMIES, SECTOR_POOL, SECTOR_BOSSES, BOSSES } from './data.js';

export class Director {
  constructor(enc) {
    this.enc = enc; // { kind, sector, depth, duration, bossId, pool }
    this.t = 0; this.budget = 3; this.spawnCd = 0; this.done = false; this.cleared = false;
    this.surges = enc.kind === 'combat' || enc.kind === 'elite' ? [0.42, 0.78] : [];
    this.bossSpawned = false; this.clearT = 0;
    this.survBossT = 150; this.survLevel = 0;
    this.pool = enc.pool ?? SECTOR_POOL[enc.sector] ?? SECTOR_POOL[1];
  }
  get progress() { return this.enc.duration ? Math.min(1, this.t / this.enc.duration) : 0; }

  depth(W) { return this.enc.kind === 'survival' ? Math.min(30, this.t / 38) : this.enc.depth ?? 0; }

  update(W, dt) {
    const enc = this.enc;
    this.t += dt;
    if (this.cleared) return;
    if (enc.kind === 'tutorial') return;
    if (enc.kind === 'boss') return this.updateBoss(W, dt);
    if (enc.kind === 'survival') this.updateSurvival(W, dt);
    if (enc.kind !== 'survival' && this.t >= enc.duration) {
      if (!this.done) { this.done = true; this.doneT = this.t; }
      // leftovers that do not fight (mines) are cleaned up; stragglers warp out after a while
      if (W.enemies.every((e) => e.passive || e.dead) || this.t - this.doneT > 20) this.clear(W);
      return;
    }
    if (this.t < 1.2) return;
    const d = this.depth(W);
    const rate = (1.1 + d * 0.1) * (1 + this.progress * 0.6) * (enc.kind === 'elite' ? 1.05 : 1);
    this.budget += rate * dt;
    // telegraphed surges
    if (this.surges.length && this.progress >= this.surges[0]) {
      this.surges.shift();
      this.budget += 10 + d * 1.6;
      W.fx('banner', { txt: 'INCOMING', sub: 'hostile surge', col: 'hot', t: 1.6 }); W.sfx('warning');
      this.surgeT = 3;
    }
    if (this.surgeT > 0) this.surgeT -= dt;
    const cap = 8 + d * 1.35 + (this.surgeT > 0 ? 9 : 0);
    this.spawnCd -= dt;
    if (this.spawnCd > 0 || W.threat() >= cap) return;
    const type = this.pickType(W);
    const def = ENEMIES[type];
    const groupN = def.group ? W.rng.int(def.group[0], def.group[1]) : 1;
    const cost = def.cost * groupN * (type === 'tether' ? 2 : 1);
    if (this.budget < cost) return;
    this.budget -= cost;
    this.spawnCd = this.surgeT > 0 ? 0.25 : W.rng.range(0.5, 1.1);
    this.spawnGroup(W, type, groupN);
  }

  pickType(W) {
    const s = this.enc.sector ?? 1;
    const weights = this.pool.map((id) => {
      const def = ENEMIES[id];
      let w = def.sector === s ? 1 : 0.45;
      if (id === 'mite') w *= 1.6;
      if (id === 'carrier' || id === 'graviton' || id === 'bulwark') w *= 0.6;
      // the first fight of a run eases in with the simple ones
      if ((this.enc.depth ?? 0) < 1 && this.t < 25 && !['mite', 'rammer', 'splitter', 'turret'].includes(id)) w *= 0.15;
      return { id, weight: w };
    });
    return W.rng.weighted(weights).id;
  }

  spawnPoint(W, minD = 110) {
    const P = W.player;
    for (let i = 0; i < 20; i++) {
      const x = W.rng.range(24, W.aw - 24), y = W.rng.range(24, W.ah - 24);
      if (dist2(x, y, P.x, P.y) > minD * minD) return [x, y];
    }
    return [P.x < W.aw / 2 ? W.aw - 30 : 30, P.y < W.ah / 2 ? W.ah - 30 : 30];
  }

  spawnGroup(W, type, n) {
    const [cx, cy] = this.spawnPoint(W, type === 'turret' || type === 'mirror' ? 90 : 120);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU, r = n > 1 ? 10 + n * 1.5 : 0;
      W.addEnemy(type, cx + Math.cos(a) * r, cy + Math.sin(a) * r, { eliteChance: W.diff.eliteChance * (this.enc.kind === 'elite' ? 1.6 : 1) });
    }
  }

  // ------------------------------------------------------------ elite nodes open with a champion
  start(W) {
    const enc = this.enc;
    if (enc.kind === 'elite') {
      const pool = this.pool.filter((id) => ENEMIES[id].sector === enc.sector && !['mite', 'spore'].includes(id));
      const type = W.rng.pick(pool);
      const [x, y] = this.spawnPoint(W, 140);
      const e = W.addEnemy(type, x, y, { elite: 5, noElite: true });
      e.champion = true; e.crMul = 2.5;
      W.fx('banner', { txt: 'ELITE CONTACT', sub: e.def.name + ' - ' + (e.affix ?? '').toUpperCase(), col: 'gold', t: 2.2 });
    }
  }

  // ------------------------------------------------------------ bosses
  updateBoss(W, dt) {
    const enc = this.enc;
    if (!this.bossSpawned && this.t > 1.4) {
      this.bossSpawned = true;
      const ids = enc.bossIds ?? [enc.bossId];
      // early guardians fire thinner patterns; the last ones fight at full density
      W.density = BOSSES[enc.bossId]?.dens ?? { 1: 0.55, 2: 0.72, 3: 0.82, 4: 0.86 }[W.bosses.length ? 4 : enc.bossId === 'heart' ? 4 : enc.sector] ?? 1;
      // guardians toughen more slowly with depth than the swarm does
      if (!this.bossScaled) { this.bossScaled = true; const d = enc.depth ?? 0; W.diff.bossHpMul *= (1 + d * 0.045) / (1 + d * 0.075); }
      for (const id of ids) W.addBoss(id);
    }
    if (this.bossSpawned && W.bosses.length === 0) this.clear(W);
  }

  // ------------------------------------------------------------ survival
  updateSurvival(W, dt) {
    const d = this.depth(W);
    this.enc.sector = 1 + (Math.floor(this.t / 180) % 3);
    this.pool = SECTOR_POOL[this.enc.sector];
    W.sector = this.enc.sector;
    W.diff.hpMul = (this.enc.baseHp ?? 1) * (1 + d * 0.09);
    W.diff.eliteChance = 0.03 + d * 0.006;
    this.survBossT -= dt;
    if (this.survBossT <= 0 && W.bosses.length === 0) {
      this.survBossT = 150;
      const id = W.rng.pick(SECTOR_BOSSES[this.enc.sector]);
      W.diff.bossHpMul = 0.6 + d * 0.05;
      W.addBoss(id);
      W.fx('banner', { txt: 'WARNING', sub: 'a guardian approaches', col: 'hot', t: 2.4 });
    }
  }

  clear(W) {
    if (this.cleared) return;
    this.cleared = true;
    for (const e of W.enemies) if (!e.dead) { e.dead = true; W.fx('explode', { x: e.x, y: e.y, size: 1, sector: e.def?.sector ?? 1 }); }
    W.clearAllShots();
    W.vacuum = true;
    W.result = 'clear';
  }
}
