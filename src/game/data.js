// Every tunable number in one place: ships, mods, hostiles, bosses, sectors, events, heat.
// The balance sim (tools/sim.mjs) reads the same tables.

// ---------------------------------------------------------------- ships
export const SHIPS = {
  vanguard: {
    id: 'vanguard', name: 'VANGUARD', role: 'INTERCEPTOR', spr: 'ship_vanguard', cost: 0,
    blurb: 'Twin pulse blasters and a balanced frame.\nSPECIAL: NOVA - wipes nearby shots and\nblasts everything around you.',
    hp: 5, speed: 118, weapon: 'pulse', special: 'nova', specialCost: 100,
    w: { dmg: 1, rate: 7.2, speed: 330, range: 260, spread: 0.1 },
  },
  halberd: {
    id: 'halberd', name: 'HALBERD', role: 'BRAWLER', spr: 'ship_halberd', cost: 250,
    blurb: 'A scatter cannon that shreds up close.\nSPECIAL: RAM - a shielded charge that\nreflects shots and crushes on contact.',
    hp: 6, speed: 112, weapon: 'scatter', special: 'ram', specialCost: 90,
    w: { dmg: 0.85, rate: 2.4, speed: 300, range: 150, spread: 0.5, pellets: 6 },
  },
  prism: {
    id: 'prism', name: 'PRISM', role: 'LANCE', spr: 'ship_prism', cost: 500,
    blurb: 'A rail lance that pierces every target\nin its line. Slow, devastating.\nSPECIAL: OVERCHARGE - rapid split rails.',
    hp: 4, speed: 124, weapon: 'rail', special: 'overcharge', specialCost: 100,
    w: { dmg: 4.2, rate: 1.7, speed: 0, range: 420, spread: 0.06 },
  },
  warden: {
    id: 'warden', name: 'WARDEN', role: 'CARRIER', spr: 'ship_warden', cost: 800,
    blurb: 'Light guns, two escort drones that\nhunt on their own.\nSPECIAL: SWARM - a homing missile storm.',
    hp: 5, speed: 114, weapon: 'carrier', special: 'swarm', specialCost: 100,
    w: { dmg: 0.6, rate: 6, speed: 310, range: 240, spread: 0.08, drones: 2, droneDmg: 0.65, droneRate: 3.6 },
  },
};
export const SHIP_ORDER = ['vanguard', 'halberd', 'prism', 'warden'];

// ---------------------------------------------------------------- mods
// rar: C common, R rare, E epic. `pack` = locked until bought in the hangar.
export const MODS = [
  { id: 'overclock', name: 'OVERCLOCK', rar: 'C', max: 4, desc: '+15% fire rate', icon: 'rate' },
  { id: 'heavy', name: 'HEAVY ROUNDS', rar: 'C', max: 4, desc: '+20% damage', icon: 'dmg' },
  { id: 'thrusters', name: 'THRUSTERS', rar: 'C', max: 3, desc: '+10% move speed', icon: 'speed' },
  { id: 'plating', name: 'HULL PLATING', rar: 'C', max: 3, desc: '+1 max hull\nand repair 1', icon: 'hull' },
  { id: 'capacitor', name: 'CAPACITOR', rar: 'C', max: 3, desc: 'special charges\n25% faster', icon: 'special' },
  { id: 'tractor', name: 'TRACTOR BEAM', rar: 'C', max: 2, desc: '+60% pickup range', icon: 'magnet' },
  { id: 'velocity', name: 'VELOCITY', rar: 'C', max: 3, desc: '+25% shot speed\n+20% range', icon: 'velocity' },
  { id: 'coils', name: 'PHASE COILS', rar: 'C', max: 3, desc: 'dash recharges\n25% faster', icon: 'dash' },
  { id: 'salvager', name: 'SALVAGER', rar: 'C', max: 2, desc: '+30% credits', icon: 'credit' },
  { id: 'twin', name: 'TWIN LINK', rar: 'R', max: 3, desc: '+1 projectile', icon: 'multi' },
  { id: 'pierce', name: 'PIERCING', rar: 'R', max: 3, desc: 'shots pierce\n+1 more foe', icon: 'pierce' },
  { id: 'ricochet', name: 'RICOCHET', rar: 'R', max: 2, desc: 'shots bounce\noff the walls', icon: 'bounce' },
  { id: 'seeker', name: 'SEEKER', rar: 'R', max: 2, desc: 'shots curve\ntoward foes', icon: 'homing' },
  { id: 'arc', name: 'ARC CONDUIT', rar: 'R', max: 3, desc: 'kills arc lightning\nto 2 nearby foes', icon: 'arc' },
  { id: 'blade', name: 'ORBITAL BLADE', rar: 'R', max: 3, desc: 'a blade circles\nyour ship', icon: 'blade' },
  { id: 'aegis', name: 'AEGIS SHELL', rar: 'R', max: 1, desc: 'blocks one hit,\nrecharges in 25s', icon: 'shield' },
  { id: 'nanites', name: 'REPAIR NANITES', rar: 'R', max: 2, desc: 'repair 1 hull\nafter each fight', icon: 'repair' },
  { id: 'crit', name: 'CRIT MATRIX', rar: 'R', max: 3, desc: '+12% chance to\ncrit for 2.5x', icon: 'crit', pack: 'arsenal1' },
  { id: 'volatile', name: 'VOLATILE PAYLOAD', rar: 'R', max: 2, desc: 'foes burst into\nshrapnel on death', icon: 'boom', pack: 'arsenal1' },
  { id: 'wake', name: 'STATIC WAKE', rar: 'R', max: 2, desc: 'dashing leaves\na shocking trail', icon: 'wake', pack: 'arsenal1' },
  { id: 'nova', name: 'NOVA REACTOR', rar: 'E', max: 1, desc: 'special also fires\na ring of 24 shots', icon: 'ring' },
  { id: 'overdrive', name: 'OVERDRIVE CORE', rar: 'E', max: 2, desc: 'special lasts 50%\nlonger, charges 20%\nfaster', icon: 'special' },
  { id: 'glass', name: 'GLASS CANNON', rar: 'E', max: 1, desc: '+60% damage\n-2 max hull', icon: 'glass' },
  { id: 'echo', name: 'PHASE ECHO', rar: 'E', max: 1, desc: 'each dash releases\na ring of shots', icon: 'ring', pack: 'arsenal2' },
  { id: 'chrono', name: 'CHRONO FIELD', rar: 'E', max: 2, desc: 'hostile shots\nmove 12% slower', icon: 'time', pack: 'arsenal2' },
  { id: 'fractal', name: 'FRACTAL SHOT', rar: 'E', max: 2, desc: 'shots split in two\nwhen they hit', icon: 'multi', pack: 'arsenal2' },
  { id: 'executioner', name: 'EXECUTIONER', rar: 'E', max: 2, desc: '+40% damage to\nelites and bosses', icon: 'skull', pack: 'arsenal3' },
  { id: 'adrenaline', name: 'ADRENALINE', rar: 'E', max: 1, desc: '+12% damage for\neach missing hull', icon: 'dmg', pack: 'arsenal3' },
];
export const MOD = Object.fromEntries(MODS.map((m) => [m.id, m]));
export const RARITY = { C: { name: 'COMMON', price: 45 }, R: { name: 'RARE', price: 80 }, E: { name: 'EPIC', price: 135 } };

// derived player stats from ship + mods
export function computeStats(ship, mods, profileUpg = {}) {
  const S = SHIPS[ship], w = S.w;
  const s = {
    dmg: w.dmg, rate: w.rate, shotSpeed: w.speed, range: w.range, spread: w.spread, pellets: w.pellets ?? 1,
    multi: 0, pierce: 0, bounce: 0, homing: 0, crit: 0.04, critMul: 2.5,
    speed: S.speed, dashCd: 0.85, maxHp: S.hp + (profileUpg.reserve ?? 0), magnet: 26, specialRate: 1, specialDur: 1,
    creditMul: 1, chain: 0, orbitals: 0, wake: 0, aegis: 0, nanites: 0, volatile: 0,
    nova: 0, echo: 0, glass: 0, chrono: 0, fractal: 0, execute: 0, adrenaline: 0,
    drones: w.drones ?? 0, droneDmg: w.droneDmg ?? 0, droneRate: w.droneRate ?? 0,
  };
  const n = (id) => mods[id] ?? 0;
  s.rate *= Math.pow(1.15, n('overclock'));
  s.dmg *= Math.pow(1.2, n('heavy'));
  s.speed *= Math.pow(1.1, n('thrusters'));
  s.maxHp += n('plating');
  s.specialRate *= Math.pow(1.25, n('capacitor')) * Math.pow(1.2, n('overdrive'));
  s.specialDur *= Math.pow(1.5, n('overdrive'));
  s.magnet *= Math.pow(1.6, n('tractor'));
  s.shotSpeed *= Math.pow(1.25, n('velocity')); s.range *= Math.pow(1.2, n('velocity'));
  s.dashCd *= Math.pow(0.75, n('coils'));
  s.creditMul *= Math.pow(1.3, n('salvager'));
  s.multi += n('twin'); s.pierce += n('pierce'); s.bounce += n('ricochet'); s.homing += n('seeker');
  s.chain += n('arc'); s.orbitals += n('blade'); s.aegis = n('aegis'); s.nanites = n('nanites');
  s.crit += 0.12 * n('crit'); s.volatile = n('volatile'); s.wake = n('wake');
  s.nova = n('nova'); s.echo = n('echo'); s.chrono = n('chrono'); s.fractal = n('fractal'); s.execute = n('executioner'); s.adrenaline = n('adrenaline');
  if (n('glass')) { s.dmg *= 1.6; s.maxHp -= 2; }
  s.maxHp = Math.max(1, s.maxHp);
  s.droneDmg *= Math.pow(1.2, n('heavy')) * (n('glass') ? 1.6 : 1);
  s.droneRate *= Math.pow(1.15, n('overclock'));
  return s;
}

// ---------------------------------------------------------------- hostiles
// hp is at depth 0; cost = threat points the director spends; cr = credits dropped
export const ENEMIES = {
  mite: { name: 'MITE', sector: 1, hp: 2, r: 4, speed: 78, cr: 1, cost: 1, spr: 'mite', group: [5, 8], desc: 'Scrap drones that swarm\nin flocks. Weak alone.' },
  rammer: { name: 'RAMMER', sector: 1, hp: 7, r: 6, speed: 46, cr: 3, cost: 4, spr: 'rammer', desc: 'Winds up, flashes,\nthen charges in a line.\nStep aside.' },
  turret: { name: 'TURRET POD', sector: 1, hp: 12, r: 7, speed: 0, cr: 3, cost: 5, spr: 'turret_base', desc: 'Anchored gun pod. Fires\naimed bursts of three.' },
  splitter: { name: 'SPLITTER', sector: 1, hp: 10, r: 7, speed: 34, cr: 3, cost: 4, spr: 'splitter', desc: 'Breaks into three\nshards when destroyed.' },
  bulwark: { name: 'BULWARK', sector: 1, hp: 18, r: 8, speed: 30, cr: 5, cost: 7, spr: 'bulwark', desc: 'Its front plate blocks\nall shots. Get behind it.' },
  minelayer: { name: 'MINELAYER', sector: 1, hp: 9, r: 7, speed: 52, cr: 4, cost: 5, spr: 'minelayer', desc: 'Seeds mines that burst\ninto shrapnel rings.' },
  spore: { name: 'SPORE', sector: 2, hp: 6, r: 5, speed: 32, cr: 2, cost: 3, spr: 'spore', group: [2, 4], desc: 'Pops into a ring of slow\nshots when it dies.\nDo not kill it point-blank.' },
  lancer: { name: 'LANCER', sector: 2, hp: 9, r: 6, speed: 60, cr: 4, cost: 6, spr: 'lancer', desc: 'Keeps its distance.\nAims a laser sight,\nthen fires a fast bolt.' },
  mender: { name: 'MENDER', sector: 2, hp: 14, r: 6, speed: 42, cr: 5, cost: 6, spr: 'mender', desc: 'Repairs nearby hostiles.\nKill it first.' },
  blinker: { name: 'BLINKER', sector: 2, hp: 7, r: 5, speed: 0, cr: 4, cost: 5, spr: 'blinker', desc: 'Teleports beside you and\nfires a fan of shots.' },
  tether: { name: 'TETHER PAIR', sector: 2, hp: 7, r: 4, speed: 40, cr: 3, cost: 6, spr: 'tether', desc: 'Two nodes joined by a\nburning beam. Break one\nto cut the link.' },
  leech: { name: 'LEECH', sector: 2, hp: 6, r: 5, speed: 104, cr: 3, cost: 4, spr: 'leech', desc: 'Fast. Latches on and\nslows you. Dash to\nshake it off.' },
  mirror: { name: 'MIRROR', sector: 3, hp: 12, r: 6, speed: 0, cr: 5, cost: 6, spr: 'mirror', desc: 'Mirrors your position\nacross the arena and\nfires back at you.' },
  graviton: { name: 'GRAVITON', sector: 3, hp: 22, r: 8, speed: 22, cr: 6, cost: 8, spr: 'graviton', desc: 'A gravity well. Pulls\nyou in and bends\nyour shots.' },
  carrier: { name: 'CARRIER', sector: 3, hp: 30, r: 10, speed: 20, cr: 8, cost: 10, spr: 'carrier', desc: 'Launches mites until\nit is destroyed.' },
  echo: { name: 'ECHO', sector: 3, hp: 8, r: 6, speed: 0, cr: 4, cost: 5, spr: 'ship_vanguard', desc: 'Retraces your path two\nseconds behind you.\nKeep moving.' },
  weaver: { name: 'WEAVER', sector: 3, hp: 12, r: 6, speed: 40, cr: 5, cost: 7, spr: 'weaver', desc: 'Spins out slow spirals\nof shots as it drifts.' },
  razor: { name: 'RAZOR', sector: 3, hp: 16, r: 7, speed: 120, cr: 5, cost: 6, spr: 'razor', desc: 'A saw that ricochets off\nthe walls. Read its angle.' },
  // spawned only
  shard: { name: 'SHARD', sector: 0, hp: 2, r: 4, speed: 92, cr: 1, cost: 0, spr: 'mite' },
  mine: { name: 'MINE', sector: 0, hp: 3, r: 4, speed: 0, cr: 0, cost: 0, spr: 'mine' },
};
export const SECTOR_POOL = {
  1: ['mite', 'rammer', 'turret', 'splitter', 'bulwark', 'minelayer'],
  2: ['spore', 'lancer', 'mender', 'blinker', 'tether', 'leech', 'mite', 'rammer', 'turret'],
  3: ['mirror', 'graviton', 'carrier', 'echo', 'weaver', 'razor', 'spore', 'lancer', 'bulwark', 'blinker'],
};
export const AFFIXES = {
  swift: { name: 'SWIFT', col: 'C', desc: 'faster' },
  shielded: { name: 'SHIELDED', col: 'U', desc: 'absorbs damage first' },
  splitting: { name: 'SPLITTING', col: 'y', desc: 'splits on death' },
  volatile: { name: 'VOLATILE', col: 'P', desc: 'bursts on death' },
  regen: { name: 'REGEN', col: 'h', desc: 'repairs itself' },
};

// ---------------------------------------------------------------- bosses
export const BOSSES = {
  colossus: { name: 'SCRAP COLOSSUS', title: 'THE BELT TYRANT', sector: 1, hp: 340, r: 22, spr: 'boss_colossus', song: 'boss', desc: 'A walking foundry stitched\nfrom a hundred wrecks.\nBreak its arms to bare the core.' },
  dreadnought: { name: 'DREADNOUGHT', title: 'GUNS OF THE BELT', sector: 1, hp: 330, r: 20, spr: 'boss_dreadnought', song: 'boss', desc: 'A battle barge bristling\nwith turrets. Silence its\nguns, then crack the hull.' },
  queen: { name: 'HIVE QUEEN', title: 'MOTHER OF SPORES', sector: 2, hp: 950, r: 20, spr: 'boss_queen', song: 'boss', desc: 'She seeds the nebula.\nHer brood never stops\ncoming while she lives.' },
  prismatic: { name: 'PRISMATIC', title: 'THE LIVING LENS', sector: 2, hp: 880, dens: 0.9, r: 16, spr: 'boss_prism', song: 'boss', desc: 'A crystal that bends\nlight into blades.\nWatch the sight lines.' },
  twins: { name: 'SOL & LUNA', title: 'THE BOUND PAIR', sector: 3, hp: 1000, r: 14, spr: 'boss_sol', song: 'boss', desc: 'Two hulls, one mind.\nKill one and the other\nloses its restraint.' },
  chronos: { name: 'CHRONOS', title: 'KEEPER OF THE HOLLOW', sector: 3, hp: 1500, dens: 1, r: 20, spr: 'boss_chronos', song: 'boss', desc: 'It stops time in pockets.\nShots freeze, then fall\nupon you all at once.' },
  heart: { name: 'VOID HEART', title: 'THE END OF ALL LIGHT', sector: 4, hp: 2500, r: 26, spr: 'boss_heart', song: 'final', desc: 'The thing that ate the\nstars. It remembers every\nguardian you destroyed.' },
};
export const SECTOR_BOSSES = { 1: ['colossus', 'dreadnought'], 2: ['queen', 'prismatic'], 3: ['twins', 'chronos'] };

// ---------------------------------------------------------------- sectors
export const SECTORS = {
  1: { name: 'SCRAPYARD BELT', song: 'sector1', tint: 'O', bg: 'scrap', lines: ['The belt is a graveyard of fleets.', 'Their guns still fire on their own.'] },
  2: { name: 'VIOLET NEBULA', song: 'sector2', tint: 'u', bg: 'nebula', lines: ['Something is growing in the gas.', 'It has learned to hunt light.'] },
  3: { name: 'THE HOLLOW', song: 'sector3', tint: 'p', bg: 'hollow', lines: ['No stars here. Only the Void', 'and the things it built.'] },
  4: { name: 'VOID HEART', song: 'final', tint: 'w', bg: 'heart', lines: ['This is where the light went.'] },
};

// ---------------------------------------------------------------- heat (after the first win)
export const HEAT = [
  { name: 'STANDARD', desc: 'The intended challenge.' },
  { name: 'HEAT 1', desc: 'Hostiles have +15% hull.' },
  { name: 'HEAT 2', desc: 'Elites appear twice as often.' },
  { name: 'HEAT 3', desc: 'Hostile shots fly 12% faster.' },
  { name: 'HEAT 4', desc: 'Docks repair less. Shops cost more.' },
  { name: 'HEAT 5', desc: 'Bosses have +25% hull and rage sooner.' },
];

// ---------------------------------------------------------------- hangar (meta)
export const HANGAR = [
  { id: 'ship_halberd', kind: 'ship', ship: 'halberd', name: 'HALBERD', desc: 'Unlock the brawler.', cost: 250 },
  { id: 'ship_prism', kind: 'ship', ship: 'prism', name: 'PRISM', desc: 'Unlock the lance.', cost: 500 },
  { id: 'ship_warden', kind: 'ship', ship: 'warden', name: 'WARDEN', desc: 'Unlock the carrier.', cost: 800 },
  { id: 'arsenal1', kind: 'pack', name: 'ARSENAL I', desc: 'Adds CRIT MATRIX, VOLATILE\nPAYLOAD and STATIC WAKE.', cost: 200 },
  { id: 'arsenal2', kind: 'pack', name: 'ARSENAL II', desc: 'Adds PHASE ECHO, CHRONO\nFIELD and FRACTAL SHOT.', cost: 450 },
  { id: 'arsenal3', kind: 'pack', name: 'ARSENAL III', desc: 'Adds EXECUTIONER and\nADRENALINE.', cost: 650 },
  { id: 'reserve', kind: 'upg', name: 'RESERVE HULL', desc: '+1 starting max hull.', cost: [180, 360, 600], max: 3 },
  { id: 'funding', kind: 'upg', name: 'WAR CHEST', desc: 'Start runs with +30 credits.', cost: [120, 240, 400], max: 3 },
  { id: 'insight', kind: 'upg', name: 'TACTICAL AI', desc: 'Reward screens offer\n4 mods instead of 3.', cost: [550], max: 1 },
  { id: 'reroll', kind: 'upg', name: 'REROLL CHIP', desc: 'One free reroll on\nevery reward screen.', cost: [300], max: 1 },
];

// ---------------------------------------------------------------- events
// choices: { label, need?(run) -> bool, go(run, rng) -> { text, fight?, reward? } }
export const EVENTS = ['derelict', 'market', 'beacon', 'storm', 'signal', 'scrapfield', 'drone', 'gambler', 'relic', 'convoy'];
