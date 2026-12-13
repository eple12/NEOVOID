// A run: sector maps, node encounters, rewards, shops, docks, events and the final tally.
import { Rng } from '../core/rng.js';
import { MODS, MOD, RARITY, SECTOR_BOSSES, computeStats } from './data.js';
import { profile } from '../core/save.js';

export function newRun({ ship, heat = 0, seed, mode = 'run' }) {
  seed = seed ?? ((Math.random() * 2 ** 31) | 0);
  const rng = new Rng(seed);
  const upg = profile.upgrades ?? {};
  const run = {
    seed, mode, ship, heat, mods: {}, modOrder: [], credits: 30 * (upg.funding ?? 0), sector: 1, row: -1, node: null,
    maps: {}, rngState: 0, stats: { kills: 0, time: 0, credits: 0, nodes: 0, bosses: [], dmgTaken: {}, grazes: 0, dealt: 0 },
    curse: 0, bossOrder: {}, shopRerolls: 0, upg: { ...upg }, over: false, won: false,
  };
  for (const s of [1, 2, 3]) run.bossOrder[s] = rng.pick(SECTOR_BOSSES[s]);
  run.hp = maxHp(run);
  run.rngState = rng.s;
  genMap(run, 1);
  return run;
}
export function runRng(run) { const r = new Rng(1); r.s = run.rngState; return r; }
export function saveRng(run, r) { run.rngState = r.s; }
export function maxHp(run) { return computeStats(run.ship, run.mods, run.upg).maxHp; }
export function depthOf(run, row = run.row) { return (run.sector - 1) * 6 + Math.max(0, row); }

// ------------------------------------------------------------ map
const TYPES = [
  { t: 'combat', weight: 0.42 }, { t: 'elite', weight: 0.16 }, { t: 'event', weight: 0.2 }, { t: 'shop', weight: 0.12 }, { t: 'cache', weight: 0.1 },
];
export function genMap(run, sector) {
  const rng = runRng(run);
  const rows = [];
  if (sector === 4) {
    rows.push([{ t: 'dock' }]);
    rows.push([{ t: 'boss', boss: 'heart' }]);
  } else {
    rows.push([{ t: 'combat' }]);
    for (let r = 1; r <= 3; r++) {
      const n = rng.int(2, 3), row = [];
      for (let i = 0; i < n; i++) {
        let t;
        do { t = rng.weighted(TYPES).t; } while ((r === 1 && (t === 'elite' || t === 'shop')) || row.some((x) => x.t === t && t !== 'combat'));
        row.push({ t });
      }
      rows.push(row);
    }
    // a shop and an elite somewhere in rows 2-3
    const mid = [...rows[2], ...rows[3]];
    if (!mid.some((x) => x.t === 'shop')) rng.pick(rows[rng.int(2, 3)]).t = 'shop';
    if (![...rows[1], ...rows[2], ...rows[3]].some((x) => x.t === 'elite')) { const row = rows[rng.int(2, 3)]; const c = row.find((x) => x.t === 'combat') ?? row[0]; if (c.t !== 'shop') c.t = 'elite'; }
    rows.push([{ t: 'dock' }]);
    rows.push([{ t: 'boss', boss: run.bossOrder[sector] }]);
  }
  // edges: each node links to the nearest 1-2 nodes of the next row
  for (let r = 0; r < rows.length - 1; r++) {
    const a = rows[r], b = rows[r + 1];
    a.forEach((n, i) => {
      const pos = a.length === 1 ? 0.5 : i / (a.length - 1);
      const near = b.map((m, j) => ({ j, d: Math.abs((b.length === 1 ? 0.5 : j / (b.length - 1)) - pos) })).sort((x, y) => x.d - y.d);
      n.next = [near[0].j];
      if (near[1] && near[1].d < 0.6 && rng.chance(0.55)) n.next.push(near[1].j);
    });
    // every node of the next row must be reachable
    const posA = (i) => (a.length === 1 ? 0.5 : i / (a.length - 1)), posB = (j) => (b.length === 1 ? 0.5 : j / (b.length - 1));
    b.forEach((m, j) => {
      if (a.some((n) => n.next.includes(j))) return;
      let best = 0;
      for (let i = 1; i < a.length; i++) if (Math.abs(posA(i) - posB(j)) < Math.abs(posA(best) - posB(j))) best = i;
      a[best].next.push(j);
    });
    for (const n of a) n.next.sort((x, y) => x - y);
  }
  rows.forEach((row, r) => row.forEach((n, i) => { n.r = r; n.i = i; n.done = false; if (n.t === 'event') n.ev = null; }));
  run.maps[sector] = rows;
  saveRng(run, rng);
}
export function currentMap(run) { return run.maps[run.sector]; }
export function choices(run) {
  const map = currentMap(run);
  if (run.row < 0) return map[0].map((_, i) => i);
  return map[run.row][run.node].next;
}

// ------------------------------------------------------------ encounters
export function diffFor(run, depth) {
  const h = run.heat;
  return {
    hpMul: (1 + depth * 0.075) * (h >= 1 ? 1.15 : 1) * (1 + run.curse * 0.15),
    shotMul: (1 + depth * 0.004) * (h >= 3 ? 1.12 : 1),
    fireMul: 1 + depth * 0.008,
    eliteChance: (0.03 + depth * 0.004) * (h >= 2 ? 2 : 1),
    bossHpMul: h >= 5 ? 1.25 : 1,
    bossRage: h >= 5 ? 1 : 0,
  };
}
export function encounterFor(run, node) {
  const depth = depthOf(run, node.r);
  if (node.t === 'boss') return { kind: 'boss', sector: run.sector, depth, bossId: node.boss, duration: 0 };
  return { kind: node.t === 'elite' ? 'elite' : 'combat', sector: run.sector, depth, duration: Math.round(48 + Math.min(18, depth * 1.3)) };
}

// ------------------------------------------------------------ mods
export function modAvailable(id) {
  const m = MOD[id];
  return !m.pack || profile.unlockedMods.includes(m.pack);
}
export function rollMods(run, rng, n, w = { C: 0.62, R: 0.3, E: 0.08 }, exclude = []) {
  const out = [];
  for (let k = 0; k < n; k++) {
    const pool = MODS.filter((m) => modAvailable(m.id) && (run.mods[m.id] ?? 0) < m.max && !out.includes(m) && !exclude.includes(m.id));
    if (!pool.length) break;
    const rar = rng.weighted([{ r: 'C', weight: w.C }, { r: 'R', weight: w.R }, { r: 'E', weight: w.E }]).r;
    let sub = pool.filter((m) => m.rar === rar);
    if (!sub.length) sub = pool;
    out.push(rng.pick(sub));
  }
  return out;
}
export function addMod(run, id) {
  const before = maxHp(run);
  run.mods[id] = (run.mods[id] ?? 0) + 1;
  run.modOrder.push(id);
  const after = maxHp(run);
  if (id === 'plating') run.hp += 1;
  run.hp = Math.min(after, Math.max(1, run.hp + Math.min(0, after - before)));
}
export function removeMod(run, id) {
  if (!run.mods[id]) return;
  run.mods[id]--; if (!run.mods[id]) delete run.mods[id];
  const i = run.modOrder.lastIndexOf(id); if (i >= 0) run.modOrder.splice(i, 1);
  run.hp = Math.min(maxHp(run), run.hp);
}
export const rewardWeights = (kind) => (kind === 'boss' ? { C: 0, R: 0.45, E: 0.55 } : kind === 'elite' ? { C: 0.25, R: 0.5, E: 0.25 } : kind === 'cache' ? { C: 0.35, R: 0.5, E: 0.15 } : { C: 0.62, R: 0.3, E: 0.08 });
export function priceOf(run, m) { return Math.round(RARITY[m.rar].price * (run.heat >= 4 ? 1.25 : 1)); }

// ------------------------------------------------------------ shop / dock
export function makeShop(run) {
  const rng = runRng(run);
  const items = rollMods(run, rng, 3, { C: 0.5, R: 0.38, E: 0.12 }).map((m) => ({ mod: m, price: priceOf(run, m), sold: false }));
  saveRng(run, rng);
  return { items, repair: { price: run.heat >= 4 ? 40 : 30 }, reroll: 15 + run.shopRerolls * 10 };
}

// ------------------------------------------------------------ events
const pctHp = (run) => run.hp;
export const EVENT_DEFS = {
  derelict: { title: 'DERELICT CRUISER', text: 'A gutted cruiser drifts across the lane.\nIts cargo hold still reads as sealed.', choices: [
    { label: 'BOARD IT', hint: 'a rare mod... or an ambush', go: (run, rng) => (rng.chance(0.6) ? { text: 'The hold is intact. You salvage something rare.', reward: 'rare' } : { text: 'Hostiles were nesting inside! They wake.', fight: 'elite', reward: 'rare' }) },
    { label: 'STRIP THE HULL', hint: '+35 credits', go: (run) => { run.credits += 35; return { text: 'You cut away plating worth 35 credits.' }; } },
  ] },
  market: { title: 'SMUGGLER', text: '"Hull for hardware, pilot.\nI deal in things the fleet forgot."', choices: [
    { label: 'TRADE 1 HULL', hint: 'gain an epic mod', need: (run) => pctHp(run) > 1, go: (run) => { run.hp -= 1; return { text: 'The smuggler pries off a plate and hands you a crate.', reward: 'epic' }; } },
    { label: 'BUY: 70 CR', hint: 'gain a rare mod', need: (run) => run.credits >= 70, go: (run) => { run.credits -= 70; return { text: 'Payment received. No questions.', reward: 'rare' }; } },
    { label: 'LEAVE', hint: '', go: () => ({ text: 'You keep flying.' }) },
  ] },
  beacon: { title: 'DISTRESS BEACON', text: 'A beacon pulses on an old fleet channel.\nSurvivors. Or bait.', choices: [
    { label: 'ANSWER IT', hint: 'a fight, then a big reward', go: () => ({ text: 'Bait. Hostiles converge on the signal.', fight: 'combat', reward: 'rare', credits: 40 }) },
    { label: 'IGNORE IT', hint: '', go: () => ({ text: 'The beacon fades behind you.' }) },
  ] },
  storm: { title: 'ION STORM', text: 'An ion storm churns across the route.\nCharged particles would fetch a price.', choices: [
    { label: 'FLY THROUGH', hint: '-1 hull, +75 credits', need: (run) => run.hp > 1, go: (run) => { run.hp -= 1; run.credits += 75; return { text: 'Your hull screams. Your collectors fill.' }; } },
    { label: 'SKIM THE EDGE', hint: '50%: +40 credits or -1 hull', go: (run, rng) => { if (rng.chance(0.5)) { run.credits += 40; return { text: 'A clean pass. +40 credits.' }; } run.hp = Math.max(1, run.hp - 1); return { text: 'A bolt clips you. -1 hull.' }; } },
    { label: 'GO AROUND', hint: '', go: () => ({ text: 'Slow and safe.' }) },
  ] },
  signal: { title: 'THE SIGNAL', text: 'A voice with no source offers you power.\nIt wants something in return.', choices: [
    { label: 'ACCEPT', hint: 'epic mod; hostiles +15% hull', go: (run) => { run.curse += 1; return { text: 'Power floods your systems. Something out there grows stronger too.', reward: 'epic' }; } },
    { label: 'REFUSE', hint: '', go: () => ({ text: 'The voice laughs, and is gone.' }) },
  ] },
  scrapfield: { title: 'SCRAP FIELD', text: 'Wreckage spins in a slow, glittering cloud.', choices: [
    { label: 'SALVAGE', hint: '+45 credits', go: (run) => { run.credits += 45; return { text: 'You haul in 45 credits of salvage.' }; } },
    { label: 'DIG DEEP', hint: '+90 credits, 50%: -1 hull', go: (run, rng) => { run.credits += 90; if (rng.chance(0.5) && run.hp > 1) { run.hp -= 1; return { text: '+90 credits, but debris cracks your hull.' }; } return { text: '+90 credits, and not a scratch.' }; } },
  ] },
  drone: { title: 'LOST DRONE', text: 'A small repair drone chirps at your hull.\nIt seems to want a home.', choices: [
    { label: 'LET IT WORK', hint: 'repair 2 hull', go: (run) => { run.hp = Math.min(maxHp(run), run.hp + 2); return { text: 'It patches your plating and flies off happy.' }; } },
    { label: 'INSTALL IT', hint: '+1 max hull', go: (run) => { run.mods.plating = (run.mods.plating ?? 0); addMod(run, 'plating'); return { text: 'It nests in your hull. You feel sturdier.' }; } },
  ] },
  gambler: { title: 'THE GAMBLER', text: '"One coin, pilot. Heads, you double.\nTails, I keep it."', choices: [
    { label: 'BET 40 CR', hint: '50%: win 100', need: (run) => run.credits >= 40, go: (run, rng) => { run.credits -= 40; if (rng.chance(0.5)) { run.credits += 100; return { text: 'Heads. +100 credits.' }; } return { text: 'Tails. The gambler smiles.' }; } },
    { label: 'BET A MOD', hint: 'lose a random mod, gain an epic', need: (run) => run.modOrder.length > 0, go: (run, rng) => { const id = rng.pick(run.modOrder); removeMod(run, id); return { text: 'Your ' + MOD[id].name + ' is gone. The prize is yours.', reward: 'epic' }; } },
    { label: 'WALK AWAY', hint: '', go: () => ({ text: '"Coward," it says, fondly.' }) },
  ] },
  relic: { title: 'ANCIENT CORE', text: 'A relic of the old empire hums in the dark.\nIt could remake one of your systems.', choices: [
    { label: 'ABSORB', hint: 'a common mod becomes better', need: (run) => run.modOrder.some((id) => MOD[id].rar === 'C'), go: (run, rng) => { const id = rng.pick(run.modOrder.filter((x) => MOD[x].rar === 'C')); removeMod(run, id); return { text: 'Your ' + MOD[id].name + ' dissolves into something greater.', reward: 'rare+' }; } },
    { label: 'SELL IT', hint: '+55 credits', go: (run) => { run.credits += 55; return { text: 'A collector will pay well for this.' }; } },
  ] },
  convoy: { title: 'REFUGEE CONVOY', text: 'Civilian haulers, fleeing the Void.\nThey are short on everything.', choices: [
    { label: 'GIVE 40 CR', hint: '+60 scrap for the hangar', need: (run) => run.credits >= 40, go: (run) => { run.credits -= 40; run.bonusScrap = (run.bonusScrap ?? 0) + 60; return { text: 'They transmit fleet blueprints in thanks. (+60 scrap)' }; } },
    { label: 'ESCORT THEM', hint: 'a fight; they repair you', go: () => ({ text: 'Raiders drop out of warp to hit the convoy!', fight: 'combat', heal: 2, credits: 20 }) },
    { label: 'PASS BY', hint: '', go: () => ({ text: 'You cannot save everyone.' }) },
  ] },
};
export function pickEvent(run) {
  const rng = runRng(run);
  const seen = run.seenEvents ?? (run.seenEvents = []);
  let ids = Object.keys(EVENT_DEFS).filter((id) => !seen.includes(id));
  if (!ids.length) { run.seenEvents = []; ids = Object.keys(EVENT_DEFS); }
  const id = rng.pick(ids);
  seen.push(id);
  saveRng(run, rng);
  return id;
}

// ------------------------------------------------------------ scoring
export function scrapFor(run) {
  const s = run.stats;
  let v = s.credits * 0.35 + s.nodes * 6 + s.bosses.length * 40 + (run.won ? 150 : 0) + (run.bonusScrap ?? 0);
  if (run.mode === 'daily') v *= 0.8;
  return Math.round(v * (1 + run.heat * 0.2));
}
export function scoreFor(run) {
  const s = run.stats;
  return Math.round(s.kills * 10 + s.credits * 5 + s.nodes * 250 + s.bosses.length * 2000 + (run.won ? 10000 : 0) + run.sector * 500);
}
