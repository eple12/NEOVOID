// Run flow: what happens between scenes (node choice, fights, rewards, sector changes, the end).
import { go } from './manager.js';
import { G } from './common.js';
import { profile, saveProfile } from '../core/save.js';
import { newRun, genMap, currentMap, encounterFor, pickEvent, makeShop, maxHp, scrapFor, scoreFor, depthOf } from '../game/run.js';
import { BOSSES, SHIP_ORDER } from '../game/data.js';
import { hashStr } from '../core/rng.js';

export const RUSH = ['colossus', 'dreadnought', 'queen', 'prismatic', 'twins', 'chronos', 'heart'];

export function todayKey() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }

export function startRun({ ship, heat = 0, mode = 'run' }) {
  let seed;
  if (mode === 'daily') { seed = hashStr('neovoid-daily-' + todayKey()); ship = SHIP_ORDER[seed % SHIP_ORDER.length]; heat = 1; }
  const run = newRun({ ship, heat, seed, mode });
  run.label = mode === 'daily' ? 'DAILY ' + todayKey() : mode === 'bossrush' ? 'BOSS RUSH' : heat ? 'HEAT ' + heat : '';
  if (mode === 'bossrush') { run.rushIdx = 0; run.credits += 60; }
  G.run = run;
  profile.runs++; if (mode === 'run') { profile.lastShip = ship; profile.lastHeat = heat; }
  saveProfile();
  if (mode === 'bossrush') return nextRushBoss();
  if (!profile.tutorialDone && mode === 'run') return go('combat', { tutorial: true });
  saveRun();
  go('map', { intro: true });
}

export function saveRun() {
  const run = G.run;
  if (!run || run.mode === 'bossrush') return;
  profile.activeRun = JSON.parse(JSON.stringify(run));
  saveProfile();
}
export function continueRun() {
  if (!profile.activeRun) return;
  G.run = JSON.parse(JSON.stringify(profile.activeRun));
  go('map', {});
}

export function chooseNode(i) {
  const run = G.run, map = currentMap(run);
  run.row = run.row < 0 ? 0 : run.row + 1; run.node = i;
  const node = map[run.row][i];
  run.pending = null;
  switch (node.t) {
    case 'combat': case 'elite': case 'boss': return go('combat', { enc: encounterFor(run, node) });
    case 'event': return go('event', { id: pickEvent(run) });
    case 'shop': return go('shop', { shop: makeShop(run) });
    case 'cache': return go('reward', { kind: 'cache', title: 'SUPPLY CACHE', sub: 'a sealed crate drifts in the dark' });
    case 'dock': return go('dock', {});
  }
}
export const curNode = () => { const run = G.run; return run.row >= 0 ? currentMap(run)?.[run.row]?.[run.node] : null; };

// a fight that an event started
export function eventFight(kind, after) {
  const run = G.run;
  run.pending = after;
  const depth = depthOf(run);
  go('combat', { enc: { kind, sector: run.sector, depth, duration: Math.round(40 + Math.min(20, depth * 1.4)) } });
}

// called by the combat scene
export function combatWon(W, enc) {
  const run = G.run;
  run.hp = W.player.hp;
  run.credits += W.stats.credits; run.stats.credits += W.stats.credits; run.stats.kills += W.stats.kills; run.stats.time += W.stats.time; run.stats.grazes += W.stats.grazes;
  for (const [k, v] of Object.entries(W.stats.killsBy)) profile.kills[k] = (profile.kills[k] ?? 0) + v;
  run.stats.nodes++;
  const s = W.s;
  if (s.nanites) run.hp = Math.min(maxHp(run), run.hp + s.nanites);
  const summary = { credits: W.stats.credits, kills: W.stats.kills, time: W.stats.time };
  if (run.mode === 'bossrush') {
    run.stats.bosses.push(enc.bossId);
    run.rushIdx++;
    if (run.rushIdx >= RUSH.length) return finishRun(true);
    run.hp = Math.min(maxHp(run), run.hp + 1);
    return go('reward', { kind: 'boss', title: BOSSES[enc.bossId].name + ' DESTROYED', summary, next: 'rush' });
  }
  if (enc.kind === 'boss') {
    run.stats.bosses.push(enc.bossId);
    if (!profile.seen['boss_' + enc.bossId + '_kill']) profile.seen['boss_' + enc.bossId + '_kill'] = 1;
    if (run.sector >= 4) return finishRun(true);
    return go('reward', { kind: 'boss', title: 'GUARDIAN DESTROYED', summary });
  }
  const p = run.pending;
  if (p) {
    run.pending = null;
    if (p.credits) run.credits += p.credits;
    if (p.heal) run.hp = Math.min(maxHp(run), run.hp + p.heal);
    if (p.reward) return go('reward', { kind: p.reward, title: 'VICTORY', summary });
    return go('reward', { kind: 'combat', title: 'VICTORY', summary });
  }
  go('reward', { kind: enc.kind, title: enc.kind === 'elite' ? 'ELITE DESTROYED' : 'SECTOR SWEPT', summary });
}
export function combatLost(W) {
  const run = G.run;
  run.credits += W.stats.credits; run.stats.credits += W.stats.credits; run.stats.kills += W.stats.kills; run.stats.time += W.stats.time;
  for (const [k, v] of Object.entries(W.stats.killsBy)) profile.kills[k] = (profile.kills[k] ?? 0) + v;
  run.killedBy = W.player.lastHurtBy;
  finishRun(false);
}

// after a reward / shop / event / dock
export function nodeDone() {
  const run = G.run;
  if (run.mode === 'bossrush') return nextRushBoss();
  const node = curNode();
  if (node) node.done = true;
  if (node && node.t === 'boss') {
    run.sector++; run.row = -1; run.node = null;
    // a guardian's wreck is salvage: patch one hull on the way out
    run.repaired = run.hp < maxHp(run) ? 1 : 0; run.hp = Math.min(maxHp(run), run.hp + 1);
    genMap(run, run.sector);
    profile.bestSector = Math.max(profile.bestSector, run.sector);
    saveRun();
    return go('map', { intro: true });
  }
  saveRun();
  go('map', {});
}

function nextRushBoss() {
  const run = G.run, id = RUSH[run.rushIdx];
  run.sector = BOSSES[id].sector;
  go('combat', { enc: { kind: 'boss', sector: run.sector, depth: Math.min(23, run.rushIdx * 3 + 2), bossId: id } });
}

export function finishRun(won) {
  const run = G.run;
  run.won = won; run.over = true;
  const scrap = scrapFor(run), score = scoreFor(run);
  profile.scrap += scrap; profile.scrapTotal += scrap;
  profile.activeRun = null;
  const rec = { new: false };
  if (run.mode === 'run' && won) {
    profile.wins++;
    profile.winsByShip[run.ship] = (profile.winsByShip[run.ship] ?? 0) + 1;
    if (run.heat >= profile.heatUnlocked && profile.heatUnlocked < 5) { profile.heatUnlocked = run.heat + 1; rec.heat = profile.heatUnlocked; }
  }
  if (run.mode === 'daily') { const k = todayKey(); if (score > (profile.daily[k] ?? 0)) { profile.daily[k] = score; rec.new = true; } }
  if (run.mode === 'bossrush') { if (run.rushIdx > (profile.bossRushBest ?? 0)) { profile.bossRushBest = run.rushIdx; rec.new = true; } }
  profile.bestSector = Math.max(profile.bestSector, run.sector);
  saveProfile(true);
  go(won && run.mode === 'run' ? 'ending' : 'results', { won, scrap, score, rec });
}
