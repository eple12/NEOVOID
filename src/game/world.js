// The combat simulation. Pure logic, no DOM: the renderer reads its state and drains its
// event queue (W.ev) for sounds and effects, and tools/sim.mjs runs it headless with a bot.
import { Rng } from '../core/rng.js';
import { TAU, clamp, dist2, angTo, wrapAng } from '../core/math.js';
import { SHIPS, ENEMIES, computeStats } from './data.js';
import { AI, spawnEnemy } from './enemies.js';
import { BOSS_AI, spawnBoss } from './bosses.js';

let nextId = 1;
const CELL = 32;

export class World {
  constructor(o) {
    this.o = o;
    this.rng = new Rng(o.seed ?? 1);
    this.aw = o.arenaW ?? 560; this.ah = o.arenaH ?? 320;
    this.t = 0;
    this.diff = { hpMul: 1, shotMul: 1, fireMul: 1, eliteChance: 0.04, bossHpMul: 1, bossRage: 0, ...(o.diff ?? {}) };
    this.sector = o.sector ?? 1;
    this.enemies = []; this.pb = []; this.eb = []; this.pickups = []; this.hazards = []; this.trails = [];
    this.ev = []; // { k: 'sfx'|'fx'|'shake'|'stop'|..., ... }
    this.grid = new Map();
    this.stats = { kills: 0, dmgTaken: {}, credits: 0, dealt: 0, hits: 0, grazes: 0, time: 0, killsBy: {} };
    this.result = null; // 'clear' | 'dead'
    this.hitstop = 0;
    this.bosses = [];
    this.bossTotal = 0;
    this.slowField = 1;
    this.density = o.density ?? 1; this.densAcc = 0;
    this.mods = o.mods ?? {};
    this.s = computeStats(o.ship, this.mods, o.upg ?? {});
    const ship = SHIPS[o.ship];
    this.player = {
      x: this.aw / 2, y: this.ah / 2, vx: 0, vy: 0, r: 2.5, ang: -Math.PI / 2, ship, hp: Math.min(o.hp ?? this.s.maxHp, this.s.maxHp),
      inv: 1.2, dashT: 0, dashCd: 0, dashX: 0, dashY: 0, fireCd: 0, barrel: 0, charge: o.charge ?? 0, specialT: 0, specialKind: ship.special,
      aegisCd: 0, aegisUp: this.s.aegis > 0, slowT: 0, latched: null, orbA: 0, drones: [], alive: true, hitT: 0, grazeCd: 0, wakeT: 0,
      dashing: false, moveX: 0, moveY: 0, lastHurtBy: null,
    };
    for (let i = 0; i < this.s.drones; i++) this.player.drones.push({ x: this.player.x, y: this.player.y, cd: i * 0.15, ang: 0 });
    this.director = o.director ?? null;
    this.history = []; // player positions for ECHO
    this.assist = !!o.assist;
  }

  // ------------------------------------------------------------ event helpers
  sfx(id, x, o) { this.ev.push({ k: 'sfx', id, x, o }); }
  fx(kind, d) { d.k = 'fx'; d.kind = kind; this.ev.push(d); }
  shake(a) { this.ev.push({ k: 'shake', a }); }
  stop(t) { this.hitstop = Math.max(this.hitstop, t); }

  // ------------------------------------------------------------ spawning
  addEnemy(type, x, y, o = {}) {
    const e = spawnEnemy(this, type, x, y, o);
    e.id = nextId++;
    this.enemies.push(e);
    return e;
  }
  addBoss(id, o = {}) {
    const b = spawnBoss(this, id, o);
    this.bosses.push(b);
    this.bossTotal++;
    return b;
  }
  // hostile shot. ang radians, speed px/s
  shoot(x, y, ang, speed, o = {}) {
    // density < 1 thins out hostile fire (boss fights in early sectors); rings and fans thin
    // themselves evenly, loose shots drop on an accumulator
    if (this.density < 1 && !o.dense) { this.densAcc += this.density; if (this.densAcc < 1) return { dummy: true }; this.densAcc -= 1; }
    const k = this.diff.shotMul * Math.pow(0.88, this.s.chrono) * (this.assist ? 0.8 : 1);
    const b = {
      x, y, vx: Math.cos(ang) * speed * k, vy: Math.sin(ang) * speed * k, r: o.r ?? 2.5, spr: o.spr ?? 'eb_small', life: o.life ?? 9,
      accel: o.accel ?? 0, curve: o.curve ?? 0, delay: o.delay ?? 0, then: o.then ?? null, t: 0, grazed: false, ang, spin: o.spin ?? 0,
      maxSpeed: (o.maxSpeed ?? 9999) * k, freezable: true, frozen: 0,
    };
    this.eb.push(b);
    return b;
  }
  ring(x, y, n, speed, off = 0, o = {}) {
    n = Math.max(3, Math.round(n * this.density));
    for (let i = 0; i < n; i++) this.shoot(x, y, off + (i / n) * TAU, speed, { ...o, dense: true });
  }
  fan(x, y, ang, n, spread, speed, o = {}) {
    if (n > 2) { const m = Math.max(2, Math.round(n * this.density)); spread *= (m - 1) / (n - 1); n = m; }
    if (n === 1) return this.shoot(x, y, ang, speed, { ...o, dense: true });
    for (let i = 0; i < n; i++) this.shoot(x, y, ang - spread / 2 + (spread * i) / (n - 1), speed, { ...o, dense: true });
  }
  hazard(h) { h.t = 0; this.hazards.push(h); return h; }
  dropCredits(x, y, n) {
    n = Math.max(0, Math.round(n * this.s.creditMul));
    while (n > 0) {
      const v = n >= 10 ? 5 : 1; n -= v;
      const a = this.rng.range(0, TAU), sp = this.rng.range(20, 70);
      this.pickups.push({ kind: 'credit', x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, val: v, t: 0, life: 14 });
    }
  }
  dropRepair(x, y) { this.pickups.push({ kind: 'repair', x, y, vx: 0, vy: 0, val: 1, t: 0, life: 18 }); }

  // ------------------------------------------------------------ main tick
  update(dt, ctl) {
    this.ev.length = this.ev.length > 600 ? 0 : this.ev.length; // the renderer drains it; safety in headless
    if (this.hitstop > 0) { this.hitstop -= dt; return; }
    this.t += dt; this.stats.time += dt;
    const P = this.player;
    this.slowField = 1;
    if (P.alive) this.updatePlayer(dt, ctl);
    this.history.push(P.x, P.y);
    if (this.history.length > 2 * 150) this.history.splice(0, 2);
    this.rebuildGrid();
    this.director?.update(this, dt);
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i];
      if (!e) continue;
      this.updateEnemy(e, dt);
    }
    for (let i = this.enemies.length - 1; i >= 0; i--) if (this.enemies[i].dead) this.enemies.splice(i, 1);
    this.bosses = this.bosses.filter((b) => !b.dead);
    this.updateHazards(dt);
    this.updatePlayerBullets(dt);
    this.updateEnemyBullets(dt);
    this.updatePickups(dt);
    if (P.alive) this.updateOrbitals(dt);
  }

  rebuildGrid() {
    const g = this.grid; g.clear();
    for (const e of this.enemies) {
      if (e.spawnT > 0 || e.dead || e.intangible) continue;
      const cx0 = Math.floor((e.x - e.r) / CELL), cx1 = Math.floor((e.x + e.r) / CELL), cy0 = Math.floor((e.y - e.r) / CELL), cy1 = Math.floor((e.y + e.r) / CELL);
      for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
        const k = cy * 4096 + cx;
        let l = g.get(k); if (!l) g.set(k, (l = [])); l.push(e);
      }
    }
  }
  near(x, y, r, fn) {
    const cx0 = Math.floor((x - r) / CELL), cx1 = Math.floor((x + r) / CELL), cy0 = Math.floor((y - r) / CELL), cy1 = Math.floor((y + r) / CELL);
    for (let cy = cy0; cy <= cy1; cy++) for (let cx = cx0; cx <= cx1; cx++) {
      const l = this.grid.get(cy * 4096 + cx);
      if (l) for (const e of l) if (!e.dead && fn(e) === true) return true;
    }
    return false;
  }
  nearestEnemy(x, y, maxR = 9999, filter) {
    let best = null, bd = maxR * maxR;
    for (const e of this.enemies) {
      if (e.dead || e.spawnT > 0 || e.intangible || e.untargetable) continue;
      if (filter && !filter(e)) continue;
      const d = dist2(x, y, e.x, e.y);
      if (d < bd) { bd = d; best = e; }
    }
    return best;
  }

  // ------------------------------------------------------------ player
  updatePlayer(dt, c) {
    const P = this.player, s = this.s;
    P.inv = Math.max(0, P.inv - dt); P.dashCd = Math.max(0, P.dashCd - dt); P.slowT = Math.max(0, P.slowT - dt);
    P.hitT = Math.max(0, P.hitT - dt); P.grazeCd = Math.max(0, P.grazeCd - dt);
    if (!P.aegisUp && s.aegis) { P.aegisCd -= dt; if (P.aegisCd <= 0) { P.aegisUp = true; this.sfx('repair', P.x); this.fx('aegis_up', { x: P.x, y: P.y }); } }
    // aim
    if (c.aim != null) P.ang = c.aim;
    // dash
    if (c.dash && P.dashCd <= 0 && P.dashT <= 0) {
      let dx = c.mx, dy = c.my;
      if (Math.hypot(dx, dy) < 0.2) { dx = Math.cos(P.ang); dy = Math.sin(P.ang); }
      const l = Math.hypot(dx, dy); P.dashX = dx / l; P.dashY = dy / l;
      P.dashT = 0.17; P.dashCd = s.dashCd; P.inv = Math.max(P.inv, 0.24);
      if (P.latched) { P.latched.latch = null; P.latched = null; P.slowT = 0; }
      this.sfx('dash', P.x); this.fx('dash', { x: P.x, y: P.y, dx: P.dashX, dy: P.dashY });
      if (s.echo) for (let i = 0; i < 14; i++) this.firePB(P.x, P.y, (i / 14) * TAU, 0.8, { spr: 'pb_pellet', speed: 240, life: 0.7, pierce: 1 });
    }
    let spd = s.speed * (P.slowT > 0 ? 0.55 : 1) * (P.specialKind === 'ram' && P.specialT > 0 ? 1.65 : 1);
    if (P.dashT > 0) {
      P.dashT -= dt; P.dashing = true;
      P.vx = P.dashX * 390; P.vy = P.dashY * 390;
      if (s.wake) { P.wakeT -= dt; if (P.wakeT <= 0) { P.wakeT = 0.025; this.trails.push({ x: P.x, y: P.y, life: 1.6 + 0.6 * s.wake, cd: 0 }); } }
    } else {
      P.dashing = false;
      const tx = c.mx * spd, ty = c.my * spd, k = Math.min(1, dt * 16);
      P.vx += (tx - P.vx) * k; P.vy += (ty - P.vy) * k;
    }
    P.moveX = c.mx; P.moveY = c.my;
    P.x = clamp(P.x + P.vx * dt, 6, this.aw - 6); P.y = clamp(P.y + P.vy * dt, 6, this.ah - 6);
    // special
    const cost = P.ship.specialCost;
    if (P.specialT > 0) { P.specialT -= dt; if (P.specialT <= 0) this.fx('special_end', { x: P.x, y: P.y }); }
    if (c.special && P.charge >= cost && P.specialT <= 0) this.useSpecial();
    // fire
    const rateMul = P.specialKind === 'overcharge' && P.specialT > 0 ? 2.6 : 1;
    P.fireCd -= dt;
    if (c.fire && P.fireCd <= 0) { this.fireWeapon(); P.fireCd += 1 / (s.rate * rateMul); if (P.fireCd < -0.05) P.fireCd = 0; }
    if (!c.fire && P.fireCd < 0) P.fireCd = 0;
    // drones
    for (let i = 0; i < P.drones.length; i++) {
      const d = P.drones[i], oa = this.t * 1.6 + (i / P.drones.length) * TAU;
      const tx = P.x + Math.cos(oa) * 18, ty = P.y + Math.sin(oa) * 18;
      d.x += (tx - d.x) * Math.min(1, dt * 10); d.y += (ty - d.y) * Math.min(1, dt * 10);
      d.cd -= dt * (P.specialKind === 'swarm' && P.specialT > 0 ? 2 : 1);
      const tgt = this.nearestEnemy(d.x, d.y, 210);
      if (tgt) d.ang = angTo(d.x, d.y, tgt.x, tgt.y);
      if (d.cd <= 0 && tgt) {
        d.cd = 1 / s.droneRate;
        this.firePB(d.x, d.y, d.ang, s.droneDmg / s.dmg, { spr: 'pb_drone', speed: 340, life: 0.7, pierce: 0, noFractal: true });
        this.sfx('shot_drone', d.x, { vol: 0.5 });
      }
    }
    // trails (static wake)
    for (let i = this.trails.length - 1; i >= 0; i--) {
      const tr = this.trails[i]; tr.life -= dt; tr.cd -= dt;
      if (tr.life <= 0) { this.trails.splice(i, 1); continue; }
      if (tr.cd <= 0) {
        tr.cd = 0.25;
        this.near(tr.x, tr.y, 10, (e) => { if (dist2(tr.x, tr.y, e.x, e.y) < (e.r + 6) ** 2) this.hurtEnemy(e, s.dmg * 0.9 * this.s.wake, tr.x, tr.y, 'wake'); });
      }
    }
    // ram special: crush on contact, reflect shots
    if (P.specialKind === 'ram' && P.specialT > 0) {
      this.near(P.x, P.y, 20, (e) => { if (dist2(P.x, P.y, e.x, e.y) < (e.r + 12) ** 2) { e.ramCd = (e.ramCd ?? 0) - dt; if (e.ramCd <= 0) { e.ramCd = 0.12; this.hurtEnemy(e, 4.5 * this.dmgScale(), P.x, P.y, 'ram'); } } });
    }
  }

  dmgScale() { return this.s.dmg / this.player.ship.w.dmg; }

  useSpecial() {
    const P = this.player, s = this.s, k = P.specialKind;
    P.charge = 0;
    const dur = s.specialDur;
    this.stop(0.05);
    if (k === 'nova') {
      this.sfx('special_nova', P.x); this.shake(7);
      this.fx('nova', { x: P.x, y: P.y, r: 150 });
      let cleared = 0;
      for (const b of this.eb) if (dist2(b.x, b.y, P.x, P.y) < 150 * 150) { b.life = 0; cleared++; this.fx('bulletpop', { x: b.x, y: b.y }); }
      for (const e of [...this.enemies]) if (!e.dead && e.spawnT <= 0 && dist2(e.x, e.y, P.x, P.y) < (135 + e.r) ** 2) this.hurtEnemy(e, 22 * this.dmgScale(), P.x, P.y, 'nova');
      P.inv = Math.max(P.inv, 1.0 * dur);
      P.specialT = 0.01;
    } else if (k === 'ram') {
      this.sfx('special_ram', P.x); this.shake(5);
      P.specialT = 2.6 * dur; P.inv = Math.max(P.inv, P.specialT + 0.2);
      this.fx('ram', { x: P.x, y: P.y });
    } else if (k === 'overcharge') {
      this.sfx('special_overcharge', P.x);
      P.specialT = 4 * dur;
      this.fx('overcharge', { x: P.x, y: P.y });
    } else if (k === 'swarm') {
      this.sfx('special_swarm', P.x);
      P.specialT = 4 * dur;
      for (let i = 0; i < 14; i++) {
        const a = P.ang + Math.PI + this.rng.range(-1.4, 1.4);
        this.firePB(P.x, P.y, a, 3.2, { spr: 'pb_missile', speed: 140, life: 2.6, homing: 4, missile: true, accel: 260, pierce: 0, noFractal: true, delay: i * 0.03 });
      }
    }
    if (s.nova) for (let i = 0; i < 24; i++) this.firePB(P.x, P.y, (i / 24) * TAU, 1.2, { spr: 'pb_pulse', speed: 260, life: 1.0, pierce: 1 });
    this.fx('special', { x: P.x, y: P.y, kind: k });
  }

  fireWeapon() {
    const P = this.player, s = this.s, w = P.ship.weapon, a = P.ang;
    const over = P.specialKind === 'overcharge' && P.specialT > 0;
    if (w === 'pulse' || w === 'carrier') {
      const n = 1 + s.multi, spread = s.spread * 1.6;
      P.barrel ^= 1;
      const off = (P.barrel ? 3 : -3), ox = -Math.sin(a) * off, oy = Math.cos(a) * off;
      for (let i = 0; i < n; i++) {
        const aa = a + (n > 1 ? -spread / 2 + (spread * i) / (n - 1) : 0) + this.rng.range(-0.03, 0.03);
        this.firePB(P.x + ox + Math.cos(a) * 6, P.y + oy + Math.sin(a) * 6, aa, 1, { spr: 'pb_pulse' });
      }
      this.sfx('shot_pulse', P.x, { vol: w === 'carrier' ? 0.6 : 0.85 });
      this.fx('muzzle', { x: P.x + Math.cos(a) * 9 + ox, y: P.y + Math.sin(a) * 9 + oy, a });
    } else if (w === 'scatter') {
      const n = s.pellets + s.multi * 2, spread = s.spread + s.multi * 0.08;
      for (let i = 0; i < n; i++) {
        const aa = a - spread / 2 + (spread * (i + this.rng.range(0.1, 0.9))) / n;
        this.firePB(P.x + Math.cos(a) * 7, P.y + Math.sin(a) * 7, aa, 1, { spr: 'pb_pellet', speed: s.shotSpeed * this.rng.range(0.85, 1.1), falloff: true });
      }
      P.vx -= Math.cos(a) * 30; P.vy -= Math.sin(a) * 30;
      this.sfx('shot_scatter', P.x); this.shake(1.2);
      this.fx('muzzle', { x: P.x + Math.cos(a) * 10, y: P.y + Math.sin(a) * 10, a, big: true });
    } else if (w === 'rail') {
      const n = 1 + s.multi + (over ? 2 : 0), spread = over ? 0.22 : 0.08;
      for (let i = 0; i < n; i++) this.fireRail(P.x + Math.cos(a) * 9, P.y + Math.sin(a) * 9, a + (n > 1 ? -spread / 2 + (spread * i) / (n - 1) : 0), s.dmg * (over ? 0.8 : 1));
      this.sfx('shot_rail', P.x); this.shake(2);
      this.fx('muzzle', { x: P.x + Math.cos(a) * 11, y: P.y + Math.sin(a) * 11, a, big: true, rail: true });
    }
  }

  firePB(x, y, ang, dmgK, o = {}) {
    const s = this.s, sp = o.speed ?? s.shotSpeed;
    const life = o.life ?? s.range / sp;
    this.pb.push({
      x, y, vx: Math.cos(ang) * sp, vy: Math.sin(ang) * sp, ang, sp, dmg: s.dmg * dmgK, life, life0: life,
      pierce: o.pierce ?? s.pierce, bounce: o.bounce ?? s.bounce, homing: o.homing ?? s.homing, spr: o.spr ?? 'pb_pulse',
      hit: [], falloff: !!o.falloff, missile: !!o.missile, accel: o.accel ?? 0, noFractal: !!o.noFractal, delay: o.delay ?? 0, r: o.r ?? 3, gen: o.gen ?? 0,
    });
  }

  fireRail(x, y, ang, dmg) {
    const s = this.s;
    let bounces = s.bounce, cx = x, cy = y, a = ang, left = s.range;
    const segs = [];
    const hitIds = new Set();
    while (left > 0) {
      const dx = Math.cos(a), dy = Math.sin(a);
      // distance to wall
      let tw = left;
      if (dx > 0) tw = Math.min(tw, (this.aw - cx) / dx); else if (dx < 0) tw = Math.min(tw, -cx / dx);
      if (dy > 0) tw = Math.min(tw, (this.ah - cy) / dy); else if (dy < 0) tw = Math.min(tw, -cy / dy);
      const ex = cx + dx * tw, ey = cy + dy * tw;
      // collect hits along the segment, sorted by distance
      const hits = [];
      let blockedAt = tw;
      for (const e of this.enemies) {
        if (e.dead || e.spawnT > 0 || e.intangible || hitIds.has(e.id)) continue;
        const px = e.x - cx, py = e.y - cy, along = px * dx + py * dy;
        if (along < -e.r || along > tw + e.r) continue;
        const perp = Math.abs(px * dy - py * dx);
        if (perp > e.r + 2.5) continue;
        if (e.frontShield && this.shieldBlocks(e, dx, dy)) { if (along < blockedAt) blockedAt = along; continue; }
        hits.push({ e, along });
      }
      for (const h of hits) if (h.along <= blockedAt) { hitIds.add(h.e.id); this.hurtEnemy(h.e, dmg, h.e.x - dx * 4, h.e.y - dy * 4, 'rail', dx, dy); }
      if (blockedAt < tw) {
        segs.push([cx, cy, cx + dx * blockedAt, cy + dy * blockedAt]);
        this.fx('spark', { x: cx + dx * blockedAt, y: cy + dy * blockedAt, a: a + Math.PI, n: 8 }); this.sfx('hit_armor', cx);
        break;
      }
      segs.push([cx, cy, ex, ey]);
      left -= tw;
      if (left <= 1 || bounces <= 0) break;
      bounces--;
      cx = ex; cy = ey;
      if (ex <= 0.5 || ex >= this.aw - 0.5) a = Math.PI - a; else a = -a;
      cx = clamp(cx, 0.6, this.aw - 0.6); cy = clamp(cy, 0.6, this.ah - 0.6);
      this.fx('spark', { x: ex, y: ey, a, n: 4, col: 'cyan' });
    }
    this.fx('rail', { segs });
    // eat hostile shots along the first segment? no: rails are a precision tool, shots pass.
  }

  shieldBlocks(e, dx, dy) {
    // shot travelling (dx,dy) hits e's front if it comes from the side e faces
    const fx = Math.cos(e.ang), fy = Math.sin(e.ang);
    return -(dx * fx + dy * fy) > 0.42;
  }

  updatePlayerBullets(dt) {
    const s = this.s;
    for (let i = this.pb.length - 1; i >= 0; i--) {
      const b = this.pb[i];
      if (!b) continue;
      if (b.delay > 0) { b.delay -= dt; if (b.delay > 0) { b.x = this.player.x; b.y = this.player.y; continue; } }
      b.life -= dt;
      if (b.life <= 0) { this.pb[i] = this.pb[this.pb.length - 1]; this.pb.pop(); continue; }
      if (b.homing) {
        const t = this.nearestEnemy(b.x, b.y, 150);
        if (t) {
          const want = angTo(b.x, b.y, t.x, t.y), cur = Math.atan2(b.vy, b.vx), turn = (b.missile ? 5 : 2.2 * b.homing) * dt;
          const na = cur + clamp(wrapAng(want - cur), -turn, turn), sp = Math.hypot(b.vx, b.vy);
          b.vx = Math.cos(na) * sp; b.vy = Math.sin(na) * sp;
        }
      }
      if (b.accel) { const sp = Math.hypot(b.vx, b.vy), ns = Math.min(420, sp + b.accel * dt); b.vx *= ns / sp; b.vy *= ns / sp; }
      // graviton bending
      for (const e of this.enemies) if (e.type === 'graviton' && e.spawnT <= 0) {
        const d2 = dist2(b.x, b.y, e.x, e.y);
        if (d2 < 60 * 60 && d2 > 16) { const d = Math.sqrt(d2), f = 9000 / d2; b.vx += ((e.x - b.x) / d) * f * dt; b.vy += ((e.y - b.y) / d) * f * dt; }
      }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.ang = Math.atan2(b.vy, b.vx);
      // walls
      if (b.x < 0 || b.x > this.aw || b.y < 0 || b.y > this.ah) {
        if (b.bounce > 0) {
          b.bounce--;
          if (b.x < 0 || b.x > this.aw) b.vx = -b.vx;
          if (b.y < 0 || b.y > this.ah) b.vy = -b.vy;
          b.x = clamp(b.x, 0, this.aw); b.y = clamp(b.y, 0, this.ah);
          b.life = Math.max(b.life, b.life0 * 0.6);
          this.fx('spark', { x: b.x, y: b.y, a: Math.atan2(b.vy, b.vx), n: 3, col: 'cyan' });
        } else { this.fx('wallhit', { x: clamp(b.x, 0, this.aw), y: clamp(b.y, 0, this.ah) }); this.pb[i] = this.pb[this.pb.length - 1]; this.pb.pop(); continue; }
      }
      // enemies
      let dead = false;
      this.near(b.x, b.y, b.r + 12, (e) => {
        if (e.spawnT > 0 || b.hit.includes(e.id)) return;
        if (dist2(b.x, b.y, e.x, e.y) > (e.r + b.r) ** 2) return;
        const sp = Math.hypot(b.vx, b.vy) || 1;
        if (e.frontShield && this.shieldBlocks(e, b.vx / sp, b.vy / sp)) {
          this.fx('spark', { x: b.x, y: b.y, a: b.ang + Math.PI, n: 4 }); this.sfx('hit_armor', b.x, { vol: 0.6 });
          dead = true; return true;
        }
        let dmg = b.dmg;
        if (b.falloff) dmg *= 0.45 + 0.55 * (b.life / b.life0);
        this.hurtEnemy(e, dmg, b.x, b.y, b.missile ? 'missile' : 'shot', b.vx / sp, b.vy / sp);
        if (b.missile) { this.explodeAt(b.x, b.y, 18, b.dmg * 0.6); this.fx('boom', { x: b.x, y: b.y, size: 1 }); }
        if (s.fractal && !b.noFractal && b.gen < 1) {
          for (const da of [-0.6, 0.6]) this.firePB(b.x, b.y, b.ang + da, 0.5 * (b.dmg / s.dmg), { spr: 'pb_pellet', speed: sp * 0.8, life: 0.5, pierce: 0, bounce: 0, homing: 0, gen: 1 });
        }
        b.hit.push(e.id);
        if (b.pierce > 0) { b.pierce--; return; }
        dead = true; return true;
      });
      if (dead) { let j = this.pb[i] === b ? i : this.pb.indexOf(b); if (j >= 0) { this.pb[j] = this.pb[this.pb.length - 1]; this.pb.pop(); } }
    }
  }

  explodeAt(x, y, r, dmg, skip, src = 'splash') {
    const list = [];
    this.near(x, y, r + 10, (e) => { if (e !== skip && dist2(x, y, e.x, e.y) < (r + e.r) ** 2 && !list.includes(e)) list.push(e); });
    for (const e of list) this.hurtEnemy(e, dmg, x, y, src);
  }

  updateEnemyBullets(dt) {
    const P = this.player, s = this.s;
    const pr2 = (P.r + 0) ** 2;
    const rm = (i, b) => { if (this.eb[i] !== b) { i = this.eb.indexOf(b); if (i < 0) return; } this.eb[i] = this.eb[this.eb.length - 1]; this.eb.pop(); };
    for (let i = this.eb.length - 1; i >= 0; i--) {
      const b = this.eb[i];
      if (!b) continue;
      b.t += dt;
      let k = 1;
      // chronos fields freeze shots
      for (const h of this.hazards) if (h.kind === 'stasis' && h.t > h.warn && dist2(b.x, b.y, h.x, h.y) < h.r * h.r) { k = 0.06; b.frozen = 1; }
      if (k === 1 && b.frozen) { b.frozen = 0; if (b.onRelease) b.onRelease(b, this); }
      if (b.delay > 0) { b.delay -= dt; if (b.delay <= 0 && b.then) { b.then(b, this); b.then = null; } k = 0; }
      b.life -= dt;
      if (b.curve) { const sp = Math.hypot(b.vx, b.vy), a = Math.atan2(b.vy, b.vx) + b.curve * dt; b.vx = Math.cos(a) * sp; b.vy = Math.sin(a) * sp; }
      if (b.accel) { const sp = Math.hypot(b.vx, b.vy), ns = Math.max(10, Math.min(b.maxSpeed, sp + b.accel * dt)); b.vx *= ns / sp; b.vy *= ns / sp; }
      b.x += b.vx * dt * k; b.y += b.vy * dt * k;
      if (b.life <= 0 || b.x < -20 || b.y < -20 || b.x > this.aw + 20 || b.y > this.ah + 20) {
        if (b.life <= 0 && b.onExpire) { const f = b.onExpire; b.onExpire = null; f(b, this); }
        rm(i, b);
        continue;
      }
      if (!P.alive) continue;
      const d2 = dist2(b.x, b.y, P.x, P.y);
      // ram reflects
      if (P.specialKind === 'ram' && P.specialT > 0 && d2 < 16 * 16) {
        this.firePB(b.x, b.y, angTo(P.x, P.y, b.x, b.y), 1.4, { spr: 'pb_pellet', speed: 280, life: 1, pierce: 0 });
        this.fx('bulletpop', { x: b.x, y: b.y }); rm(i, b); continue;
      }
      if (d2 < (b.r + P.r) ** 2) {
        if (P.inv > 0 || P.dashing) continue;
        this.hurtPlayer('shot');
        rm(i, b); continue;
      }
      // graze: a near miss feeds the special
      if (!b.grazed && d2 < (b.r + 11) ** 2 && P.inv <= 0) {
        b.grazed = true;
        P.charge = Math.min(P.ship.specialCost, P.charge + 1.6 * s.specialRate);
        this.stats.grazes++;
        if (P.grazeCd <= 0) { P.grazeCd = 0.06; this.fx('graze', { x: (b.x + P.x) / 2, y: (b.y + P.y) / 2 }); }
      }
    }
    void pr2;
  }

  updateOrbitals(dt) {
    const P = this.player, s = this.s, n = s.orbitals;
    if (!n) return;
    P.orbA += dt * 3.6;
    for (let i = 0; i < n; i++) {
      const a = P.orbA + (i / n) * TAU, x = P.x + Math.cos(a) * 24, y = P.y + Math.sin(a) * 24;
      this.near(x, y, 14, (e) => {
        if (dist2(x, y, e.x, e.y) < (e.r + 5) ** 2) { e.bladeCd = (e.bladeCd ?? 0); if (this.t > e.bladeCd) { e.bladeCd = this.t + 0.22; this.hurtEnemy(e, s.dmg * 1.1, x, y, 'blade'); } }
      });
      for (let j = this.eb.length - 1; j >= 0; j--) {
        const b = this.eb[j];
        if (dist2(x, y, b.x, b.y) < 36) { this.fx('bulletpop', { x: b.x, y: b.y }); this.eb[j] = this.eb[this.eb.length - 1]; this.eb.pop(); }
      }
    }
  }

  updatePickups(dt) {
    const P = this.player, mag = this.s.magnet * (this.vacuum ? 50 : 1);
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt; p.life -= this.vacuum ? 0 : dt;
      if (p.life <= 0) { this.pickups.splice(i, 1); continue; }
      const d2 = dist2(p.x, p.y, P.x, P.y);
      if (P.alive && d2 < mag * mag && p.t > 0.25) {
        const d = Math.sqrt(d2) || 1, f = this.vacuum ? 900 : 520;
        p.vx += ((P.x - p.x) / d) * f * dt; p.vy += ((P.y - p.y) / d) * f * dt;
      } else { p.vx *= 1 - Math.min(1, dt * 3); p.vy *= 1 - Math.min(1, dt * 3); }
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.x = clamp(p.x, 3, this.aw - 3); p.y = clamp(p.y, 3, this.ah - 3);
      if (P.alive && d2 < 10 * 10 && p.t > 0.25) {
        if (p.kind === 'credit') { this.stats.credits += p.val; this.sfx('credit', p.x, { pitch: 1 + Math.min(0.5, (this.creditStreak = (this.creditStreak ?? 0) + 0.02)) }); this.fx('pickup', { x: p.x, y: p.y, col: 'gold' }); }
        else if (p.kind === 'repair') { P.hp = Math.min(this.s.maxHp, P.hp + 1); this.sfx('repair', p.x); this.fx('pickup', { x: p.x, y: p.y, col: 'green', big: true }); this.fx('text', { x: P.x, y: P.y - 12, txt: '+1 HULL', col: 'green' }); }
        this.pickups.splice(i, 1);
      }
    }
    if (this.creditStreak) this.creditStreak = Math.max(0, this.creditStreak - dt * 0.3);
  }

  updateHazards(dt) {
    const P = this.player;
    for (let i = this.hazards.length - 1; i >= 0; i--) {
      const h = this.hazards[i];
      h.t += dt;
      if (h.owner && h.owner.dead && !h.keep) { this.hazards.splice(i, 1); continue; }
      if (h.update) h.update(h, this, dt);
      if (h.t >= h.life) { this.hazards.splice(i, 1); continue; }
      if (!P.alive || P.inv > 0 || P.dashing) continue;
      if (h.kind === 'laser' && h.t > h.warn) {
        const ex = h.x + Math.cos(h.ang) * h.len, ey = h.y + Math.sin(h.ang) * h.len;
        if (segDist2(P.x, P.y, h.x, h.y, ex, ey) < (h.w / 2 + P.r) ** 2) this.hurtPlayer('laser');
      } else if (h.kind === 'wave' && h.t > (h.warn ?? 0)) {
        const r = h.r0 + (h.t - (h.warn ?? 0)) * h.speed, d = Math.sqrt(dist2(P.x, P.y, h.x, h.y));
        if (Math.abs(d - r) < h.w && r < h.maxR) {
          const a = angTo(h.x, h.y, P.x, P.y);
          if (!h.gaps || !h.gaps.some((g) => Math.abs(wrapAng(a - g - (h.spin ?? 0) * h.t)) < h.gapW)) this.hurtPlayer('wave');
        }
      } else if (h.kind === 'zone' && h.t > h.warn && dist2(P.x, P.y, h.x, h.y) < h.r * h.r) {
        this.hurtPlayer(h.src ?? 'zone');
      }
      if (h.kind === 'stasis' && h.t > h.warn && dist2(P.x, P.y, h.x, h.y) < h.r * h.r) P.slowT = Math.max(P.slowT, 0.1);
    }
  }

  // ------------------------------------------------------------ damage
  hurtEnemy(e, dmg, x, y, src, dx = 0, dy = 0) {
    if (e.dead || e.spawnT > 0) return;
    if (e.invuln) { this.fx('spark', { x, y, a: angTo(e.x, e.y, x, y), n: 3, col: 'grey' }); if (this.t - (e.invSfx ?? 0) > 0.1) { e.invSfx = this.t; this.sfx('hit_armor', x, { vol: 0.5 }); } return; }
    const s = this.s, P = this.player;
    let crit = false;
    if (src !== 'wake' && src !== 'blade' && this.rng.next() < s.crit) { dmg *= s.critMul; crit = true; }
    if ((e.elite || e.boss) && s.execute) dmg *= 1 + 0.4 * s.execute;
    if (s.adrenaline) dmg *= 1 + 0.12 * Math.max(0, s.maxHp - P.hp);
    if (e.dmgMul) dmg *= e.dmgMul;
    if (e.shield > 0) {
      const a = Math.min(e.shield, dmg); e.shield -= a; dmg -= a;
      if (e.shield <= 0) { this.fx('shieldpop', { x: e.x, y: e.y, r: e.r + 4 }); this.sfx('shield_break', e.x, { vol: 0.5 }); }
    }
    e.hp -= dmg; e.flash = 0.07; e.hurtT = this.t;
    if ((dx || dy) && !e.boss && !e.bossPart) { e.kx = (e.kx ?? 0) + dx * (e.boss ? 0.3 : 2); e.ky = (e.ky ?? 0) + dy * (e.boss ? 0.3 : 2); }
    this.stats.dealt += dmg;
    P.charge = Math.min(P.ship.specialCost, P.charge + dmg * 0.95 * s.specialRate * (P.specialT > 0 ? 0 : 1));
    if (P.charge >= P.ship.specialCost && !P.readyAnnounced) { P.readyAnnounced = true; this.sfx('special_ready', P.x); this.fx('special_ready', { x: P.x, y: P.y }); }
    if (P.charge < P.ship.specialCost) P.readyAnnounced = false;
    this.fx('hit', { x, y, crit, boss: !!e.boss, a: Math.atan2(dy, dx) });
    this.sfx(e.boss ? 'hit_boss' : 'hit', x, { vol: e.boss ? 0.7 : 0.55 });
    if (crit) this.fx('text', { x, y: y - 6, txt: 'CRIT', col: 'gold', small: true });
    if (e.onHurt) e.onHurt(e, this, dmg);
    if (e.hp <= 0) this.killEnemy(e, src);
  }

  killEnemy(e, src) {
    if (e.dead) return;
    if (e.onDying && e.onDying(e, this) === false) return; // bosses run their own death
    e.dead = true;
    const s = this.s;
    this.stats.kills++;
    this.stats.killsBy[e.type] = (this.stats.killsBy[e.type] ?? 0) + 1;
    const big = e.boss ? 3 : e.r >= 9 || e.elite ? 2 : 1;
    this.fx('explode', { x: e.x, y: e.y, size: big, type: e.type, sector: e.def?.sector ?? this.sector, elite: e.elite });
    this.sfx(big === 3 ? 'kill_big' : big === 2 ? 'kill_mid' : 'kill_small', e.x);
    this.shake(big === 3 ? 9 : big === 2 ? 3 : 1.2);
    if (big >= 2) this.stop(big === 3 ? 0.12 : 0.03);
    if (!e.noDrop) {
      this.dropCredits(e.x, e.y, (e.def?.cr ?? 1) * (e.elite ? 4 : 1) * (e.crMul ?? 1));
      if (e.elite && this.rng.chance(0.3)) this.dropRepair(e.x, e.y);
    }
    if (e.onDeath) e.onDeath(e, this);
    // affixes
    if (e.affix === 'splitting') for (let i = 0; i < 2; i++) { const c = this.addEnemy(e.type === 'splitter' ? 'shard' : e.type, e.x + this.rng.range(-8, 8), e.y + this.rng.range(-8, 8), { noElite: true, instant: true, hpK: 0.4 }); c.noDrop = true; }
    if (e.affix === 'volatile') { this.ring(e.x, e.y, 10, 70, this.rng.range(0, 1), { spr: 'eb_small' }); this.fx('boom', { x: e.x, y: e.y, size: 1 }); }
    // player mods
    if (s.chain && src !== 'arc') {
      let from = e, n = 1 + s.chain, chained = [e.id];
      for (let k = 0; k < n; k++) {
        const t = this.nearestEnemy(from.x, from.y, 80, (x) => !chained.includes(x.id));
        if (!t) break;
        chained.push(t.id);
        this.fx('arc', { x1: from.x, y1: from.y, x2: t.x, y2: t.y });
        this.hurtEnemy(t, s.dmg * 1.4, t.x, t.y, 'arc');
        from = t;
      }
      if (chained.length > 1) this.sfx('hit_armor', e.x, { pitch: 1.6, vol: 0.4 });
    }
    if (s.volatile && src !== 'volatile') {
      this.explodeAt(e.x, e.y, 18 + 6 * s.volatile, s.dmg * 1.2 * s.volatile, e, 'volatile');
      this.fx('boom', { x: e.x, y: e.y, size: 1, col: 'cyan' });
    }
  }

  hurtPlayer(src) {
    const P = this.player;
    if (!P.alive || P.inv > 0 || P.dashing) return;
    if (this.godMode) return;
    if (P.aegisUp) {
      P.aegisUp = false; P.aegisCd = 25; P.inv = 1.0;
      this.sfx('shield_break', P.x); this.fx('shieldpop', { x: P.x, y: P.y, r: 14, player: true }); this.shake(4); this.stop(0.06);
      this.clearShotsNear(P.x, P.y, 50);
      return;
    }
    P.hp -= 1; P.hitT = 0.5; P.lastHurtBy = src;
    this.stats.dmgTaken[src] = (this.stats.dmgTaken[src] ?? 0) + 1;
    P.inv = this.assist ? 2.0 : 1.5;
    this.clearShotsNear(P.x, P.y, 70);
    this.shake(8); this.stop(0.12);
    this.sfx('hurt', P.x); this.fx('playerhit', { x: P.x, y: P.y });
    if (P.hp <= 0) {
      P.alive = false; this.result = 'dead';
      this.sfx('death', P.x); this.fx('playerdeath', { x: P.x, y: P.y }); this.shake(14); this.stop(0.3);
    }
  }
  clearShotsNear(x, y, r) {
    for (let i = this.eb.length - 1; i >= 0; i--) { const b = this.eb[i]; if (dist2(b.x, b.y, x, y) < r * r) { this.fx('bulletpop', { x: b.x, y: b.y }); this.eb.splice(i, 1); } }
  }
  clearAllShots() { for (const b of this.eb) this.fx('bulletpop', { x: b.x, y: b.y }); this.eb.length = 0; this.hazards = this.hazards.filter((h) => h.keepOnClear); }

  // ------------------------------------------------------------ enemies
  updateEnemy(e, dt) {
    const P = this.player;
    e.t += dt;
    e.flash = Math.max(0, (e.flash ?? 0) - dt);
    if (e.spawnT > 0) { e.spawnT -= dt; if (e.spawnT <= 0) { e.spawnT = 0; this.fx('spawned', { x: e.x, y: e.y, r: e.r }); } return; }
    // knockback decay
    if (e.kx || e.ky) { e.x += e.kx * dt * 30; e.y += e.ky * dt * 30; e.kx *= 0.8; e.ky *= 0.8; if (Math.abs(e.kx) + Math.abs(e.ky) < 0.05) e.kx = e.ky = 0; }
    if (e.affix === 'regen' && e.hp < e.maxHp) e.hp = Math.min(e.maxHp, e.hp + e.maxHp * 0.03 * dt);
    const fn = e.boss || e.bossPart ? BOSS_AI[e.ai] : AI[e.type];
    if (fn) fn(e, this, dt);
    if (!e.free || (e.boss && e.st !== 'intro')) { e.x = clamp(e.x, e.r, this.aw - e.r); e.y = clamp(e.y, e.r, this.ah - e.r); }
    // contact
    if (P.alive && !e.noContact && !e.dead && dist2(e.x, e.y, P.x, P.y) < (e.r * 0.8 + P.r + 2) ** 2) {
      if (P.specialKind === 'ram' && P.specialT > 0) return;
      if (e.type === 'leech' && !P.latched && !(P.inv > 0) && !P.dashing) { e.latch = P; P.latched = e; P.slowT = 1.8; this.sfx('hit_armor', P.x, { pitch: 0.5 }); return; }
      if (e.type !== 'leech') this.hurtPlayer(e.boss ? 'boss' : e.type);
    }
  }

  aliveCount() { let n = 0; for (const e of this.enemies) if (!e.dead && !e.passive) n++; return n; }
  threat() { let t = 0; for (const e of this.enemies) if (!e.dead && !e.passive) t += (e.def?.cost ?? 1) * (e.elite ? 2.5 : 1); return t; }
}

export function segDist2(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
  let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
  t = clamp(t, 0, 1);
  return dist2(px, py, x1 + dx * t, y1 + dy * t);
}
export { ENEMIES };
