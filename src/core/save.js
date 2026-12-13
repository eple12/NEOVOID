// Persistent profile: meta progression, settings, records. One versioned JSON blob.
const KEY = 'neovoid2_profile';

const DEFAULTS = () => ({
  v: 1,
  scrap: 0, scrapTotal: 0,
  ships: ['vanguard'],
  unlockedMods: [], // mods outside the starter pool that have been bought
  upgrades: {}, // hangar upgrades: id -> level
  heatUnlocked: 0, // highest heat level available
  wins: 0, runs: 0, bestSector: 0,
  winsByShip: {},
  seen: {}, // codex: enemy / boss ids encountered
  kills: {}, // codex kill counts
  survivalBest: 0, survivalBestTime: 0,
  bossRushBest: 0,
  daily: {}, // date -> best score
  introSeen: false, tutorialDone: false,
  settings: { master: 0.8, music: 0.7, sfx: 0.8, shake: 1, flash: 1, bloom: 1, assist: false, autofire: true, aimAssist: true, showFps: false },
  lastShip: 'vanguard', lastHeat: 0,
  activeRun: null, // a run in progress (between nodes) so closing the tab is not fatal
});

export let profile = DEFAULTS();

export function loadProfile() {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const p = JSON.parse(raw), d = DEFAULTS();
      profile = { ...d, ...p, settings: { ...d.settings, ...(p.settings ?? {}) } };
    }
  } catch { profile = DEFAULTS(); }
  return profile;
}

let pending = null;
export function saveProfile(now = false) {
  const write = () => { pending = null; try { localStorage.setItem(KEY, JSON.stringify(profile)); } catch { /* storage full or blocked */ } };
  if (now) { clearTimeout(pending); write(); return; }
  if (!pending) pending = setTimeout(write, 250);
}

export function resetProfile() { profile = DEFAULTS(); saveProfile(true); }
