// Puts the framebuffer on screen: picks a whole-number pixel scale for the window, uploads the
// colour and light buffers, upscales with nearest-neighbour, then adds bloom made by blurring
// the light buffer through a small mip chain.
import { fb, resizeFb } from './fb.js';

export const screen = { canvas: null, ctx: null, scale: 1, dpr: 1, bloom: 1, onResize: null, cssW: 0, cssH: 0 };
let lo, loX, li, liX, mips = [];

export function initScreen(canvas) {
  screen.canvas = canvas;
  screen.ctx = canvas.getContext('2d', { alpha: false });
  lo = document.createElement('canvas'); loX = lo.getContext('2d');
  li = document.createElement('canvas'); liX = li.getContext('2d');
  addEventListener('resize', resize);
  resize();
}

function resize() {
  const dpr = window.devicePixelRatio || 1, cw = innerWidth, ch = innerHeight;
  const dw = Math.round(cw * dpr), dh = Math.round(ch * dpr);
  // the art height lands near 240-270 px on landscape screens; portrait phones get a tall view
  const s = Math.max(1, Math.floor(Math.min(dw / 360, dh / 216)));
  const W = Math.ceil(dw / s), H = Math.ceil(dh / s);
  screen.canvas.width = dw; screen.canvas.height = dh;
  screen.canvas.style.width = cw + 'px'; screen.canvas.style.height = ch + 'px';
  screen.scale = s; screen.dpr = dpr; screen.cssW = cw; screen.cssH = ch;
  lo.width = W; lo.height = H; li.width = W; li.height = H;
  mips = [];
  for (let k = 2; k <= 16; k *= 2) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.ceil(W / k)); c.height = Math.max(1, Math.ceil(H / k));
    mips.push({ c, x: c.getContext('2d') });
  }
  resizeFb(W, H);
  screen.onResize?.(W, H);
}

// css pixel -> art pixel
export function toArt(cx, cy) { const k = screen.dpr / screen.scale; return [cx * k, cy * k]; }

export function present() {
  const X = screen.ctx, s = screen.scale, W = fb.W, H = fb.H;
  loX.putImageData(fb.img, 0, 0);
  X.imageSmoothingEnabled = false;
  X.globalCompositeOperation = 'source-over';
  X.globalAlpha = 1;
  X.drawImage(lo, 0, 0, W * s, H * s);
  if (screen.bloom <= 0) return;
  liX.putImageData(fb.limg, 0, 0);
  // crisp light on top: emissive pixels get brighter than their palette colour
  X.globalCompositeOperation = 'lighter';
  X.globalAlpha = 0.35 * screen.bloom;
  X.drawImage(li, 0, 0, W * s, H * s);
  // blurred mip chain = bloom
  let src = li;
  for (const m of mips) {
    m.x.imageSmoothingEnabled = true;
    m.x.globalCompositeOperation = 'copy';
    m.x.drawImage(src, 0, 0, m.c.width, m.c.height);
    src = m.c;
  }
  X.imageSmoothingEnabled = true;
  const wts = [0.55, 0.5, 0.45, 0.35];
  for (let i = 0; i < mips.length; i++) {
    X.globalAlpha = wts[i] * screen.bloom;
    const k = (2 << i) * s;
    X.drawImage(mips[i].c, 0, 0, mips[i].c.width * k, mips[i].c.height * k);
  }
  X.globalAlpha = 1;
  X.globalCompositeOperation = 'source-over';
}
