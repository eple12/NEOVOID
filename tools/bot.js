// A simple autopilot used by the balance sim (and the attract-mode demo). It dodges shots it can
// see coming, keeps a working distance from hostiles, aims at the nearest one with a little lead,
// dashes through danger and fires its special into crowds and bosses.
import { dist2, angTo } from '../src/core/math.js';

let seenSeed = 1;
const hashSeen = () => { seenSeed = (seenSeed * 16807) % 2147483647; return seenSeed / 2147483647; };
export function botControl(W, skill = 1) {
  const P = W.player;
  let mx = 0, my = 0, danger = 0;
  for (const b of W.eb) {
    // a less skilled pilot simply does not notice some shots
    if (skill < 1 && (b.seen ??= W.rng ? hashSeen(b) : 0) > skill) continue;
    const dx = P.x - b.x, dy = P.y - b.y, d2 = dx * dx + dy * dy;
    if (d2 > 80 * 80) continue;
    // will it pass close?
    const vx = b.vx, vy = b.vy, sp2 = vx * vx + vy * vy || 1;
    const t = Math.max(0, (dx * vx + dy * vy) / sp2);
    if (t > 0.9) continue;
    const cx = b.x + vx * t - P.x, cy = b.y + vy * t - P.y, miss2 = cx * cx + cy * cy;
    if (miss2 > 18 * 18) continue;
    const w = (1 - Math.sqrt(miss2) / 18) * (1 - t / 0.9) * 3;
    const ml = Math.sqrt(miss2) || 1;
    mx -= (cx / ml) * w; my -= (cy / ml) * w;
    if (t < 0.12 * skill && miss2 < 6 * 6) danger++;
  }
  for (const h of W.hazards) {
    if (h.kind === 'zone' && dist2(P.x, P.y, h.x, h.y) < (h.r + 14) ** 2) { const a = angTo(h.x, h.y, P.x, P.y); mx += Math.cos(a) * 3; my += Math.sin(a) * 3; }
    if (h.kind === 'laser') {
      const ex = h.x + Math.cos(h.ang) * h.len, ey = h.y + Math.sin(h.ang) * h.len;
      const dx = ex - h.x, dy = ey - h.y, l2 = dx * dx + dy * dy, t = Math.max(0, Math.min(1, ((P.x - h.x) * dx + (P.y - h.y) * dy) / l2));
      const qx = h.x + dx * t, qy = h.y + dy * t, d = Math.hypot(P.x - qx, P.y - qy);
      if (d < 26) { mx += ((P.x - qx) / (d || 1)) * 3; my += ((P.y - qy) / (d || 1)) * 3; if (d < 8 && h.t > h.warn - 0.1) danger++; }
    }
    if (h.kind === 'wave') {
      const r = h.r0 + (h.t - (h.warn ?? 0)) * h.speed, d = Math.sqrt(dist2(P.x, P.y, h.x, h.y));
      if (d - r > 0 && d - r < 14) danger++;
      // slide around the ring toward the nearest gap while it is still coming
      if (h.gaps && d - r > -4 && d - r < 70 && r < h.maxR) {
        const a = angTo(h.x, h.y, P.x, P.y); let best = null, bd = 9;
        for (const g of h.gaps) { const ga = g + (h.spin ?? 0) * h.t, da = Math.atan2(Math.sin(ga - a), Math.cos(ga - a)); if (Math.abs(da) < Math.abs(bd)) { bd = da; best = ga; } }
        if (best != null && Math.abs(bd) > h.gapW * 0.4) { const tg = a + Math.PI / 2 * Math.sign(bd); mx += Math.cos(tg) * 2.2; my += Math.sin(tg) * 2.2; }
      }
    }
  }
  let near = null, nd = 1e9;
  for (const e of W.enemies) {
    if (e.dead || e.spawnT > 0 || e.passive) continue;
    const d2 = dist2(P.x, P.y, e.x, e.y);
    // a front shield facing us is not a target: circle around it instead
    const shielded = e.frontShield && Math.cos(e.ang - angTo(e.x, e.y, P.x, P.y)) > 0.4;
    if (shielded && d2 < 200 * 200) { const a = angTo(e.x, e.y, P.x, P.y) + Math.PI / 2; mx += Math.cos(a) * 0.9; my += Math.sin(a) * 0.9; }
    const score = d2 * (shielded ? 9 : 1) * (e.invuln ? 20 : 1) * (e.dmgMul && e.dmgMul < 1 ? 6 : 1) * (e.bossPart ? 0.5 : 1);
    if (score < nd) { nd = score; near = e; }
    const want = (e.boss ? 90 : 55) + e.r;
    if (d2 < want * want) { const d = Math.sqrt(d2) || 1, w = (1 - d / want) * 2.5; mx += ((P.x - e.x) / d) * w; my += ((P.y - e.y) / d) * w; }
  }
  // drift toward the middle, and toward credits when calm
  mx += (W.aw / 2 - P.x) * 0.004; my += (W.ah / 2 - P.y) * 0.004;
  if (Math.abs(mx) + Math.abs(my) < 0.5) {
    let c = null, cd = 1e9;
    for (const p of W.pickups) { const d = dist2(P.x, P.y, p.x, p.y); if (d < cd) { cd = d; c = p; } }
    if (c) { const a = angTo(P.x, P.y, c.x, c.y); mx += Math.cos(a) * 0.8; my += Math.sin(a) * 0.8; }
    else if (near && dist2(P.x, P.y, near.x, near.y) > 150 * 150) { const a = angTo(P.x, P.y, near.x, near.y); mx += Math.cos(a) * 0.6; my += Math.sin(a) * 0.6; }
  }
  // step out of a boss's charge line
  for (const b of W.bosses) if (b.sightAng != null) {
    const cx = Math.cos(b.sightAng), cy = Math.sin(b.sightAng), px = P.x - b.x, py = P.y - b.y, along = px * cx + py * cy, side = px * -cy + py * cx;
    if (along > 0 && Math.abs(side) < b.r + 18) { const sg = side >= 0 ? 1 : -1; mx += -cy * sg * 3; my += cx * sg * 3; }
  }
  // keep off a live tether between paired bosses
  for (const b of W.bosses) if (b.linkOn && b.mate && !b.mate.dead) {
    const m = b.mate, dx = m.x - b.x, dy = m.y - b.y, l2 = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((P.x - b.x) * dx + (P.y - b.y) * dy) / l2));
    const qx = b.x + dx * t, qy = b.y + dy * t, d = Math.hypot(P.x - qx, P.y - qy);
    if (d < 30) { mx += ((P.x - qx) / (d || 1)) * 3; my += ((P.y - qy) / (d || 1)) * 3; }
  }
  // read wall telegraphs: head for the marked safe lane
  for (const b of W.bosses) if (b.lanes) for (const l of b.lanes) { const dx = l.x - P.x; if (Math.abs(dx) > l.w * 0.5) mx += Math.sign(dx) * 1.6; }
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  let aim = P.ang;
  if (near) {
    const d = Math.sqrt(dist2(P.x, P.y, near.x, near.y)), t = d / 330;
    aim = angTo(P.x, P.y, near.x + (near.vx ?? 0) * t, near.y + (near.vy ?? 0) * t);
  }
  const crowd = W.enemies.filter((e) => !e.dead && dist2(e.x, e.y, P.x, P.y) < 150 * 150).length;
  const special = P.charge >= P.ship.specialCost && (crowd >= 6 || W.bosses.length > 0 || danger > 2);
  return { mx, my, aim, fire: true, dash: danger > 0 && P.dashCd <= 0 && (skill >= 1 || hashSeen() < skill * 0.5), special };
}
