// Every input device folded into one set of intentions: move, aim, dash, special, and menu
// actions. Keyboard+mouse, keyboard only (arrows aim), gamepad and touch twin-stick all work at
// once; whichever was used last decides the on-screen prompts.
import { toArt } from '../gfx/present.js';

const keys = new Set();
const pressedQ = new Set();
const ACTIONS = {
  up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'],
  confirm: ['Enter', 'Space', 'NumpadEnter'], back: ['Escape', 'Backspace'], pause: ['Escape', 'KeyP'],
  dash: ['Space', 'ShiftLeft', 'ShiftRight'], special: ['KeyQ', 'KeyE'], codex: ['Tab'],
};

export const input = {
  device: 'kbm', // 'kbm' | 'keys' | 'pad' | 'touch'
  mouse: { x: 0, y: 0, down: false, clicked: false, rclicked: false, moved: false, wheel: 0 },
  move: { x: 0, y: 0 },
  aimDir: { x: 1, y: 0, active: false }, // stick/arrow aim direction (when not using the mouse)
  fireHeld: false,
  touch: { active: false, move: null, buttons: [] },
  anyKey: false,
  textMode: false,
};

let audioUnlock = null;
export function onFirstGesture(fn) { audioUnlock = fn; }
function gesture() { if (audioUnlock) { const f = audioUnlock; audioUnlock = null; f(); } }

export function initInput(canvas) {
  addEventListener('keydown', (e) => {
    gesture();
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'Tab'].includes(e.code)) e.preventDefault();
    if (!e.repeat) pressedQ.add(e.code);
    keys.add(e.code);
    input.anyKey = true;
    if (e.code.startsWith('Arrow') && input.device !== 'pad') input.device = 'keys';
    else if (/^Key[WASD]$/.test(e.code) && input.device === 'touch') input.device = 'kbm';
  });
  addEventListener('keyup', (e) => keys.delete(e.code));
  addEventListener('blur', () => { keys.clear(); input.mouse.down = false; input.blurred = true; });
  canvas.addEventListener('mousemove', (e) => {
    const [x, y] = toArt(e.clientX, e.clientY);
    if (Math.abs(x - input.mouse.x) + Math.abs(y - input.mouse.y) > 0.5) { input.mouse.moved = true; if (input.device !== 'touch') input.device = 'kbm'; }
    input.mouse.x = x; input.mouse.y = y;
  });
  canvas.addEventListener('mousedown', (e) => {
    gesture();
    const [x, y] = toArt(e.clientX, e.clientY);
    input.mouse.x = x; input.mouse.y = y;
    if (e.button === 0) { input.mouse.down = true; input.mouse.clicked = true; }
    if (e.button === 2) { input.mouse.rclicked = true; pressedQ.add('Mouse2'); }
    input.device = 'kbm';
  });
  addEventListener('mouseup', (e) => { if (e.button === 0) input.mouse.down = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => { input.mouse.wheel += Math.sign(e.deltaY); }, { passive: true });

  const tp = (t) => { const [x, y] = toArt(t.clientX, t.clientY); return { id: t.identifier, x, y }; };
  canvas.addEventListener('touchstart', (e) => {
    e.preventDefault(); gesture();
    input.device = 'touch'; input.touch.active = true;
    for (const t of e.changedTouches) {
      const p = tp(t);
      touchStart(p);
    }
  }, { passive: false });
  canvas.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) touchMove(tp(t)); }, { passive: false });
  const end = (e) => { e.preventDefault(); for (const t of e.changedTouches) touchEnd(tp(t)); };
  canvas.addEventListener('touchend', end, { passive: false });
  canvas.addEventListener('touchcancel', end, { passive: false });
  addEventListener('gamepadconnected', () => { input.device = 'pad'; });
}

// ---------------------------------------------------------------- touch
// The game asks for touch buttons each frame via setTouchButtons (rects in art px). A touch on
// the left 45% of the screen that is not on a button becomes the floating move stick.
let touchButtons = [];
const touchHeld = new Map(); // id -> button id | 'stick' | 'tap'
export function setTouchButtons(list) { touchButtons = list; }
function touchStart(p) {
  for (const b of touchButtons) {
    if ((p.x - b.x) ** 2 + (p.y - b.y) ** 2 <= (b.r + 6) ** 2) { touchHeld.set(p.id, b.id); pressedQ.add('Touch_' + b.id); return; }
  }
  if (input.touch.stickZone && p.x < input.touch.stickZone && !input.touch.move) {
    input.touch.move = { id: p.id, ox: p.x, oy: p.y, x: p.x, y: p.y };
    touchHeld.set(p.id, 'stick');
    return;
  }
  // a tap = a click (menus)
  input.mouse.x = p.x; input.mouse.y = p.y; input.mouse.clicked = true; input.mouse.down = true;
  touchHeld.set(p.id, 'tap');
}
function touchMove(p) {
  const what = touchHeld.get(p.id);
  if (what === 'stick' && input.touch.move) { input.touch.move.x = p.x; input.touch.move.y = p.y; }
  else if (what === 'tap') { input.mouse.x = p.x; input.mouse.y = p.y; }
}
function touchEnd(p) {
  const what = touchHeld.get(p.id);
  if (what === 'stick') input.touch.move = null;
  if (what === 'tap') input.mouse.down = false;
  touchHeld.delete(p.id);
}

// ---------------------------------------------------------------- per-tick
const padPrev = {};
function padButtons() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  for (const gp of pads) {
    if (!gp || !gp.connected) continue;
    const b = (i) => gp.buttons[i]?.pressed;
    const map = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, Back: 8, Start: 9, Up: 12, Down: 13, Left: 14, Right: 15 };
    let any = false;
    for (const [n, i] of Object.entries(map)) {
      const now = !!b(i);
      if (now && !padPrev[n]) { pressedQ.add('Pad' + n); any = true; }
      padPrev[n] = now;
    }
    const ax = gp.axes;
    const dz = (v) => (Math.abs(v) < 0.2 ? 0 : v);
    const lx = dz(ax[0] ?? 0), ly = dz(ax[1] ?? 0), rx = dz(ax[2] ?? 0), ry = dz(ax[3] ?? 0);
    // left stick as menu arrows (edge-triggered)
    const dir = Math.abs(lx) > Math.abs(ly) ? (lx > 0.6 ? 'R' : lx < -0.6 ? 'L' : '') : ly > 0.6 ? 'D' : ly < -0.6 ? 'U' : '';
    if (dir && padPrev.stick !== dir) pressedQ.add('PadStick' + dir);
    padPrev.stick = dir;
    if (any || lx || ly || rx || ry) input.device = 'pad';
    return { lx, ly, rx, ry, b, gp };
  }
  return null;
}

let pressed = new Set();
export function pollInput() {
  pressed = new Set(pressedQ);
  pressedQ.clear();
  const pad = padButtons();
  for (const k of pressedQ) pressed.add(k); // pad edges found this poll
  pressedQ.clear();
  // movement
  let mx = 0, my = 0;
  const arrowsAim = input.device === 'keys';
  if (keys.has('KeyA') || (!arrowsAim && keys.has('ArrowLeft'))) mx -= 1;
  if (keys.has('KeyD') || (!arrowsAim && keys.has('ArrowRight'))) mx += 1;
  if (keys.has('KeyW') || (!arrowsAim && keys.has('ArrowUp'))) my -= 1;
  if (keys.has('KeyS') || (!arrowsAim && keys.has('ArrowDown'))) my += 1;
  // keyboard-only: arrows aim, WASD move
  let ax = 0, ay = 0;
  if (arrowsAim) {
    if (keys.has('ArrowLeft')) ax -= 1; if (keys.has('ArrowRight')) ax += 1;
    if (keys.has('ArrowUp')) ay -= 1; if (keys.has('ArrowDown')) ay += 1;
  }
  if (pad) {
    if (pad.lx || pad.ly) { mx = pad.lx; my = pad.ly; }
    if (pad.rx || pad.ry) { ax = pad.rx; ay = pad.ry; }
    if (pad.b(12)) my = -1; if (pad.b(13)) my = 1; if (pad.b(14)) mx = -1; if (pad.b(15)) mx = 1;
  }
  if (input.touch.move) {
    const t = input.touch.move, dx = t.x - t.ox, dy = t.y - t.oy, d = Math.hypot(dx, dy), R = 22;
    if (d > R) { t.ox = t.x - (dx / d) * R; t.oy = t.y - (dy / d) * R; }
    if (d > 2) { mx = dx / Math.max(d, R); my = dy / Math.max(d, R); }
  }
  const ml = Math.hypot(mx, my);
  if (ml > 1) { mx /= ml; my /= ml; }
  input.move.x = mx; input.move.y = my;
  const al = Math.hypot(ax, ay);
  input.aimDir.active = al > 0.3;
  if (al > 0.3) { input.aimDir.x = ax / al; input.aimDir.y = ay / al; }
  input.fireHeld = input.mouse.down || keys.has('KeyJ') || !!(pad && (pad.b(7) && false));
}

export function endTick() {
  pressed.clear();
  input.mouse.clicked = false; input.mouse.rclicked = false; input.mouse.wheel = 0; input.mouse.moved = false;
  input.anyKey = false;
}

export function hit(action) {
  switch (action) {
    case 'up': return has(['KeyW', 'ArrowUp', 'PadUp', 'PadStickU']);
    case 'down': return has(['KeyS', 'ArrowDown', 'PadDown', 'PadStickD']);
    case 'left': return has(['KeyA', 'ArrowLeft', 'PadLeft', 'PadStickL']);
    case 'right': return has(['KeyD', 'ArrowRight', 'PadRight', 'PadStickR']);
    case 'confirm': return has(['Enter', 'NumpadEnter', 'Space', 'PadA']);
    case 'back': return has(['Escape', 'Backspace', 'PadB']);
    case 'pause': return has(['Escape', 'KeyP', 'PadStart', 'Touch_pause']);
    case 'dash': return has(['Space', 'ShiftLeft', 'ShiftRight', 'PadA', 'PadRB', 'PadLT', 'Touch_dash']);
    case 'special': return has(['KeyQ', 'KeyE', 'Mouse2', 'PadX', 'PadLB', 'PadRT', 'Touch_special']);
    default: return has(ACTIONS[action] ?? [action]);
  }
}
const has = (list) => list.some((k) => pressed.has(k));
export const held = (code) => keys.has(code);
export function clearPresses() { pressed.clear(); pressedQ.clear(); }
