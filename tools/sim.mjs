// Headless balance sim: runs encounters with the autopilot and reports clear times, deaths and
// what dealt the damage. Usage:
//   node tools/sim.mjs fights [--n 20] [--ship vanguard]       every sector's combat/elite at early/late depth
//   node tools/sim.mjs bosses [--n 10] [--mods 6]               each boss with a typical build
//   node tools/sim.mjs runs [--n 10] [--ship vanguard]          whole runs with random reward picks
import { World } from '../src/game/world.js';
import { Director } from '../src/game/director.js';
import { BOSSES, SECTOR_BOSSES, SHIP_ORDER } from '../src/game/data.js';
import { newRun, encounterFor, diffFor, rollMods, addMod, runRng, saveRng, rewardWeights, genMap, choices, currentMap, maxHp } from '../src/game/run.js';
import { Rng } from '../src/core/rng.js';
import { botControl } from './bot.js';

const args = process.argv.slice(2), cmd = args[0] ?? 'fights';
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const N = +opt('n', 10), SHIP = opt('ship', 'vanguard'), MODN = +opt('mods', 0), SKILL = +opt('skill', 1);
const DT = 1 / 60;

function fight({ ship, mods, hp, enc, diff, seed, maxT = 400 }) {
  const dir = new Director(enc);
  const W = new World({ ship, mods, hp, seed, diff, sector: enc.sector, director: dir });
  dir.start(W);
  let t = 0;
  while (!W.result && t < maxT) { W.update(DT, botControl(W, SKILL)); W.ev.length = 0; t += DT; }
  if (W.result === 'clear') for (let k = 0; k < 90; k++) W.update(DT, botControl(W, SKILL)); // vacuum
  return { W, t, result: W.result ?? 'timeout' };
}
function randomBuild(rng, ship, n) {
  const run = { mods: {}, modOrder: [], ship, upg: {}, hp: 5 };
  for (let i = 0; i < n; i++) { const m = rollMods(run, rng, 3); if (m.length) addMod(run, rng.pick(m).id); }
  return run.mods;
}
const fmt = (x, d = 1) => (typeof x === 'number' ? x.toFixed(d) : x);
function summarize(label, rs) {
  const clears = rs.filter((r) => r.result === 'clear'), deaths = rs.filter((r) => r.result === 'dead');
  const hpLost = rs.reduce((s, r) => s + Object.values(r.W.stats.dmgTaken).reduce((a, b) => a + b, 0), 0) / rs.length;
  const by = {};
  for (const r of rs) for (const [k, v] of Object.entries(r.W.stats.dmgTaken)) by[k] = (by[k] ?? 0) + v;
  const top = Object.entries(by).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}:${v}`).join(' ');
  const avgT = clears.length ? clears.reduce((s, r) => s + r.t, 0) / clears.length : 0;
  console.log(`${label.padEnd(30)} clear ${clears.length}/${rs.length}  dead ${deaths.length}  t ${fmt(avgT)}s  hpLost ${fmt(hpLost, 2)}  kills ${fmt(rs.reduce((s, r) => s + r.W.stats.kills, 0) / rs.length, 0)}  cr ${fmt(rs.reduce((s, r) => s + r.W.stats.credits, 0) / rs.length, 0)}  | ${top}`);
}

if (cmd === 'fights') {
  for (const sector of [1, 2, 3]) for (const row of [0, 3]) for (const kind of ['combat', 'elite']) {
    if (row === 0 && kind === 'elite') continue;
    const depth = (sector - 1) * 6 + row, rs = [];
    for (let i = 0; i < N; i++) {
      const rng = new Rng(1000 + i * 7 + depth);
      const mods = randomBuild(rng, SHIP, MODN || Math.round(depth * 0.9));
      const run = { heat: 0, curse: 0 };
      const enc = { kind, sector, depth, duration: Math.round(48 + Math.min(26, depth * 1.6)) };
      rs.push(fight({ ship: SHIP, mods, hp: 99, enc, diff: diffFor(run, depth), seed: 50 + i }));
    }
    summarize(`S${sector} d${depth} ${kind}`, rs);
  }
} else if (cmd === 'bosses') {
  for (const id of Object.keys(BOSSES).filter((b) => b !== 'twins_luna')) {
    const def = BOSSES[id], sector = def.sector, depth = Math.min(17, sector * 6 - 1), rs = [];
    for (let i = 0; i < N; i++) {
      const rng = new Rng(77 + i);
      const mods = randomBuild(rng, SHIP, MODN || Math.round(depth * 0.9));
      rs.push(fight({ ship: SHIP, mods, hp: 99, enc: { kind: 'boss', sector, depth, bossId: id }, diff: diffFor({ heat: 0, curse: 0 }, depth), seed: 300 + i, maxT: 600 }));
    }
    summarize(`${id} (d${depth})`, rs);
  }
} else if (cmd === 'runs') {
  const results = [];
  for (let i = 0; i < N; i++) {
    const run = newRun({ ship: SHIP, seed: 9000 + i });
    let alive = true, log = [];
    outer: while (alive) {
      const map = currentMap(run);
      const opts = choices(run);
      const rng = runRng(run);
      const pick = rng.pick(opts); saveRng(run, rng);
      run.row = run.row < 0 ? 0 : run.row + 1; run.node = pick;
      const node = map[run.row][pick];
      if (['combat', 'elite', 'boss'].includes(node.t)) {
        const enc = encounterFor(run, node);
        const r = fight({ ship: run.ship, mods: run.mods, hp: run.hp, enc, diff: diffFor(run, enc.depth), seed: run.seed + run.row * 13 + run.sector * 101 });
        run.stats.kills += r.W.stats.kills; run.credits += r.W.stats.credits; run.stats.credits += r.W.stats.credits;
        for (const [k, v] of Object.entries(r.W.stats.dmgTaken)) run.stats.dmgTaken[k] = (run.stats.dmgTaken[k] ?? 0) + v;
        log.push(`${run.sector}.${run.row}:${node.t === "boss" ? node.boss : node.t}${r.result === 'clear' ? '' : '!'}(${Math.round(r.t)}s,hp${r.W.player.hp})`);
        if (r.result !== 'clear') { alive = false; break; }
        run.hp = r.W.player.hp;
        if (run.mods.nanites) run.hp = Math.min(maxHp(run), run.hp + run.mods.nanites);
        const rr = runRng(run); const m = rollMods(run, rr, 3, rewardWeights(node.t)); saveRng(run, rr);
        if (m.length) addMod(run, m[0].id);
        if (node.t === 'boss') {
          run.stats.bosses.push(node.boss);
          if (run.sector === 4) { run.won = true; break outer; }
          run.sector++; run.row = -1; run.node = null; run.hp = Math.min(maxHp(run), run.hp + 1); genMap(run, run.sector);
          continue;
        }
      } else if (node.t === 'dock') { run.hp = Math.min(maxHp(run), run.hp + 2); log.push(`${run.sector}.${run.row}:dock`); }
      else if (node.t === 'shop') { let rp = 30; while (run.hp <= 2 && run.credits >= rp && run.hp < maxHp(run)) { run.credits -= rp; run.hp++; rp += 10; } while (run.credits >= 80) { const rr = runRng(run); const m = rollMods(run, rr, 1, { C: 0.5, R: 0.4, E: 0.1 }); saveRng(run, rr); if (!m.length) break; addMod(run, m[0].id); run.credits -= 80; } log.push(`${run.sector}.${run.row}:shop`); }
      else { const rr = runRng(run); const m = rollMods(run, rr, 1); saveRng(run, rr); if (m.length) addMod(run, m[0].id); log.push(`${run.sector}.${run.row}:${node.t}`); }
    }
    results.push(run);
    console.log(`run ${i}: ${run.won ? 'WIN ' : 'dead'} sector ${run.sector} mods ${run.modOrder.length}  ${log.join(" ")}${run.won ? "" : "  [" + run.modOrder.join(",") + "]"}`);
  }
  console.log(`wins ${results.filter((r) => r.won).length}/${N}`);
}
