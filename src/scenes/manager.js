// Scene stack with dithered transitions. A scene is { enter(args), update(dt), draw(dt), exit() }.
import { fadeAll, fb } from '../gfx/fb.js';
import { C } from '../gfx/palette.js';
import { clearPresses, setTouchButtons, input } from '../core/input.js';

export const SCENES = {};
export const S = { cur: null, name: '', next: null, fade: 0, dir: 0, t: 0 };

export function register(name, scene) { SCENES[name] = scene; }

// switch scenes with a short dither fade (instant=true skips it)
export function go(name, args, instant = false) {
  if (!SCENES[name]) throw new Error('no scene ' + name);
  if (instant || !S.cur) { swap(name, args); S.fade = instant ? 0 : 1; S.dir = instant ? 0 : -1; return; }
  if (S.next) return; // already transitioning
  S.next = { name, args }; S.dir = 1;
}
function swap(name, args) {
  S.cur?.exit?.();
  setTouchButtons([]); input.touch.stickZone = 0;
  S.cur = SCENES[name]; S.name = name; S.t = 0;
  clearPresses();
  S.cur.enter?.(args ?? {});
}

export function updateScene(dt) {
  if (S.dir > 0) {
    S.fade += dt * 6;
    if (S.fade >= 1) { S.fade = 1; const n = S.next; S.next = null; swap(n.name, n.args); S.dir = -1; }
    return; // freeze input while fading out
  }
  if (S.dir < 0) { S.fade -= dt * 5; if (S.fade <= 0) { S.fade = 0; S.dir = 0; } }
  S.t += dt;
  S.cur?.update?.(dt);
}
export function drawScene(dt) {
  S.cur?.draw?.(dt);
  if (S.fade > 0) { fb.tx = 0; fb.ty = 0; fadeAll(C.k, S.fade); }
}
export const transitioning = () => !!S.next;
