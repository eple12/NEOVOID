// Boot and the main loop: fixed 60 Hz simulation, one draw per simulated frame.
import { initScreen, present, screen } from './gfx/present.js';
import { loadAtlas, warmRotations } from './gfx/sprites.js';
import { initInput, pollInput, endTick, onFirstGesture, input } from './core/input.js';
import { initAudio, applyVolumes } from './audio/audio.js';
import { resumePending } from './audio/music.js';
import { loadProfile, profile } from './core/save.js';
import { go, updateScene, drawScene, S } from './scenes/manager.js';
import { G } from './scenes/common.js';
import { text } from './gfx/font.js';
import { C } from './gfx/palette.js';
import { fb, clear } from './gfx/fb.js';
import './scenes/all.js';

const canvas = document.getElementById('game');
const STEP = 1 / 60;

async function boot() {
  loadProfile();
  initScreen(canvas);
  initInput(canvas);
  clear(C.k); text('LOADING', fb.W / 2, fb.H / 2, { align: 'c', color: C.G }); present();
  await loadAtlas('assets/atlas.png', 'assets/atlas.json');
  warmRotations(['ship_vanguard', 'ship_halberd', 'ship_prism', 'ship_warden', 'mite', 'rammer', 'lancer', 'leech', 'bulwark', 'minelayer', 'carrier', 'pb_pulse', 'pb_pellet', 'pb_missile', 'pb_drone', 'drone', 'eb_needle', 'turret_gun']);
  applySettings();
  onFirstGesture(() => { initAudio(); applySettings(); setTimeout(resumePending, 50); });
  go('title', {}, true);
  requestAnimationFrame(loop);
}

export function applySettings() {
  const s = profile.settings;
  applyVolumes({ master: s.master, music: s.music, sfx: s.sfx });
  screen.bloom = s.bloom;
}

let last = performance.now(), acc = 0, fpsT = 0, fpsN = 0, fps = 60;
function loop(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  acc += dt;
  let stepped = 0;
  while (acc >= STEP && stepped < 5) {
    pollInput();
    updateScene(STEP);
    endTick();
    acc -= STEP; stepped++;
  }
  if (stepped === 5) acc = 0;
  if (stepped) {
    drawScene(STEP * stepped);
    if (profile.settings.showFps) { fb.tx = 0; fb.ty = 0; text(fps + ' FPS', fb.W - 4, fb.H - 8, { align: 'r', color: C.g, shadow: C.k }); }
    present();
    fpsN++;
  }
  fpsT += dt;
  if (fpsT >= 1) { fps = fpsN; fpsN = 0; fpsT = 0; }
  requestAnimationFrame(loop);
}

// a hook for automated tests: run the game synchronously for n frames
window.__neovoid = {
  step(n = 1) { for (let i = 0; i < n; i++) { pollInput(); updateScene(STEP); endTick(); } drawScene(STEP); present(); },
  get scene() { return S.name; }, S, input, profile: () => profile, go, G,
};

boot().catch((e) => { console.error(e); document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f58;position:fixed;top:8px;left:8px">${e.stack ?? e}</pre>`); });
