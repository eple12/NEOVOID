// The master palette (mirrors art/palette.px.js) as packed colours for code-drawn pixels.
import { hex } from './fb.js';

const P = {
  k: '#07060f', K: '#110e20', n: '#1b1733', N: '#29234a', m: '#3c3462',
  g: '#5a567d', G: '#8786a9', l: '#c0c3db', w: '#f6f6ff',
  a: '#0f3550', b: '#176fa0', c: '#2db4df', C: '#86f3ff',
  r: '#470f2f', R: '#8c1744', p: '#d72b5c', P: '#ff5f88', q: '#ffb0c3',
  o: '#5c2a13', O: '#b4561c', y: '#ff9b2f', Y: '#ffd34b', z: '#fff4b3',
  e: '#0e4838', E: '#1d905f', h: '#53e390', H: '#c3ffd8',
  v: '#2a1350', V: '#5526a5', u: '#9a5eff', U: '#d7b9ff',
  t: '#14303a', T: '#25606a', s: '#3fa7a0', S: '#9ff0d8',
};
export const C = {};
for (const [k, v] of Object.entries(P)) C[k] = hex(v);

// named roles
export const COL = {
  void: C.k, ink: C.K, panel: C.n, panel2: C.N, line: C.m, dim: C.g, mid: C.G, text: C.l, white: C.w,
  player: C.C, player2: C.c, player3: C.b,
  hot: C.p, hot2: C.P, hot3: C.q, hotDark: C.R,
  gold: C.Y, gold2: C.y, goldDark: C.O, cream: C.z,
  heal: C.h, heal2: C.H, healDark: C.E,
  void1: C.u, void2: C.U, voidDark: C.V,
  teal: C.s, teal2: C.S,
};

// ramps for particles (dark -> light)
export const RAMP = {
  fire: [C.R, C.p, C.y, C.Y, C.z, C.w],
  hot: [C.r, C.R, C.p, C.P, C.q, C.w],
  cyan: [C.a, C.b, C.c, C.C, C.w],
  gold: [C.o, C.O, C.y, C.Y, C.z],
  violet: [C.v, C.V, C.u, C.U, C.w],
  green: [C.e, C.E, C.h, C.H],
  grey: [C.N, C.m, C.g, C.G, C.l, C.w],
  rust: [C.o, C.O, C.y],
  teal: [C.t, C.T, C.s, C.S],
};
