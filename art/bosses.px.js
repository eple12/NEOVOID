// Bosses: drawn upright (not rotated by the game), symmetric about the vertical axis.
include("palette.px.js")

// SCRAP COLOSSUS: a hunched foundry body, a furnace core, rivets and hazard stripes.
sprite("boss_colossus", { w: 46, h: 40, selout: "K" }, (c) => {
  c.poly([6, 10, 40, 10, 44, 22, 38, 36, 8, 36, 2, 22], "O")
  c.poly([10, 4, 36, 4, 40, 12, 6, 12], "o")
  c.rect(8, 12, 30, 3, "y")
  for (let x = 9; x < 38; x += 4) c.rect(x, 12, 2, 3, "o")
  c.circ(23, 23, 9, "m"); c.circ(23, 23, 7, "N"); c.circ(23, 23, 5, "R"); c.circ(23, 23, 3, "p"); c.circ(23, 23, 1, "q")
  for (const [x, y] of [[8, 18], [38, 18], [10, 32], [36, 32], [14, 7], [32, 7]]) { c.px(x, y, "Y"); c.px(x + 1, y + 1, "o") }
  c.rect(16, 34, 4, 5, "o"); c.rect(26, 34, 4, 5, "o"); c.rect(17, 34, 2, 4, "O"); c.rect(27, 34, 2, 4, "O")
  c.rect(19, 2, 8, 3, "g"); c.rect(21, 0, 4, 2, "G"); c.px(22, 0, "P"); c.px(23, 0, "P")
  c.shade([0, 26, 46, 14]); c.light([0, 0, 46, 10])
})
sprite("boss_colossus_arm", { w: 18, h: 20, selout: "K" }, (c) => {
  c.rect(5, 0, 8, 8, "o"); c.rect(6, 1, 6, 6, "O")
  c.poly([2, 7, 16, 7, 17, 15, 13, 19, 5, 19, 1, 15], "g"); c.poly([4, 8, 14, 8, 15, 14, 12, 17, 6, 17, 3, 14], "G")
  c.rect(5, 15, 2, 4, "l"); c.rect(8, 16, 2, 4, "l"); c.rect(11, 15, 2, 4, "l")
  c.circ(9, 11, 2, "R"); c.px(9, 11, "P")
  c.light([0, 7, 18, 4])
})

// DREADNOUGHT: a wide battle barge seen from above, bow pointing down.
sprite("boss_dreadnought", { w: 100, h: 36, selout: "K" }, (c) => {
  c.poly([4, 8, 96, 8, 100, 16, 92, 26, 60, 30, 50, 35, 40, 30, 8, 26, 0, 16], "g")
  c.poly([10, 10, 90, 10, 92, 16, 86, 23, 58, 26, 50, 31, 42, 26, 14, 23, 8, 16], "G")
  c.rect(20, 2, 60, 9, "m"); c.rect(24, 0, 52, 4, "g"); c.rect(30, 1, 40, 2, "G")
  for (let x = 24; x < 78; x += 6) c.rect(x, 5, 3, 3, "N")
  c.rect(12, 15, 76, 2, "O"); for (let x = 12; x < 88; x += 6) c.rect(x, 15, 3, 2, "o")
  c.circ(50, 20, 6, "m"); c.circ(50, 20, 4, "N"); c.circ(50, 20, 3, "R"); c.circ(50, 20, 1, "P")
  c.rect(2, 13, 4, 6, "y"); c.rect(94, 13, 4, 6, "y")
  c.shade([0, 22, 100, 14]); c.light([0, 8, 100, 4])
})

// HIVE QUEEN: a violet bloom of chitin around a glowing sac.
sprite("boss_queen", { w: 48, h: 48, selout: "K" }, (c) => {
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2 + 0.2, x = 24 + Math.cos(a) * 15, y = 24 + Math.sin(a) * 15
    c.ellipse(Math.round(x), Math.round(y), 7, 7, "V")
    c.ellipse(Math.round(24 + Math.cos(a) * 17), Math.round(24 + Math.sin(a) * 17), 3, 3, "u")
  }
  c.circ(24, 24, 14, "v"); c.circ(24, 24, 12, "V"); c.circ(24, 24, 9, "u")
  c.circ(24, 25, 6, "r"); c.circ(24, 25, 4, "R"); c.circ(24, 25, 3, "p"); c.circ(23, 24, 1, "q")
  for (const [x, y] of [[15, 15], [33, 15], [15, 33], [33, 33]]) { c.circ(x, y, 2, "U"); c.px(x, y, "w") }
  c.light([0, 0, 48, 18]); c.shade([0, 34, 48, 14])
})

// PRISMATIC: a faceted crystal with a burning heart.
sprite("boss_prism", { w: 36, h: 40, selout: "K" }, (c) => {
  c.poly([18, 0, 34, 14, 28, 36, 18, 40, 8, 36, 2, 14], "V")
  c.poly([18, 0, 18, 40, 8, 36, 2, 14], "u")
  c.poly([18, 4, 30, 15, 18, 22], "U"); c.poly([18, 4, 6, 15, 18, 22], "w")
  c.poly([6, 15, 18, 22, 10, 33], "u"); c.poly([30, 15, 18, 22, 26, 33], "V")
  c.circ(18, 21, 4, "r"); c.circ(18, 21, 3, "p"); c.circ(18, 21, 1, "q")
  c.line(18, 22, 18, 38, "v")
})

// SOL and LUNA: twin hulls, one sun-forged, one moon-cut.
sprite("boss_sol", { w: 32, h: 32, selout: "K" }, (c) => {
  for (let i = 0; i < 8; i++) { const a = (i / 8) * Math.PI * 2; c.line(16, 16, Math.round(16 + Math.cos(a) * 15), Math.round(16 + Math.sin(a) * 15), "O", 3) }
  c.circ(16, 16, 11, "O"); c.circ(16, 16, 9, "y"); c.circ(16, 16, 6, "Y"); c.circ(16, 16, 4, "R"); c.circ(16, 16, 2, "p"); c.px(16, 16, "q")
  c.light([0, 0, 32, 12])
})
sprite("boss_luna", { w: 32, h: 32, selout: "K" }, (c) => {
  c.circ(16, 16, 14, "V"); c.circ(16, 16, 12, "u"); c.circ(21, 12, 10, "_")
  c.circ(16, 16, 6, "v"); c.circ(16, 16, 4, "R"); c.circ(16, 16, 2, "p"); c.px(16, 16, "q")
  for (const [x, y] of [[6, 20], [10, 26], [18, 28]]) c.px(x, y, "U")
})

// CHRONOS: a brass-and-void clock face.
sprite("boss_chronos", { w: 48, h: 48, selout: "K" }, (c) => {
  c.circ(24, 24, 23, "o"); c.circ(24, 24, 21, "O"); c.circ(24, 24, 19, "N"); c.circ(24, 24, 17, "n")
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.px(Math.round(24 + Math.cos(a) * 15), Math.round(24 + Math.sin(a) * 15), i % 3 ? "G" : "Y") }
  for (let i = 0; i < 4; i++) { const a = (i / 4) * Math.PI * 2 + Math.PI / 4; c.circ(Math.round(24 + Math.cos(a) * 22), Math.round(24 + Math.sin(a) * 22), 3, "y") }
  c.circ(24, 24, 6, "m"); c.circ(24, 24, 4, "R"); c.circ(24, 24, 3, "p"); c.circ(24, 24, 1, "q")
  c.light([0, 0, 48, 14]); c.shade([0, 36, 48, 12])
})

// VOID HEART: a black star with a hot core, bound in a cracked shell.
sprite("boss_heart", { w: 60, h: 60, selout: "K" }, (c) => {
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; c.line(30, 30, Math.round(30 + Math.cos(a) * 29), Math.round(30 + Math.sin(a) * 29), i % 2 ? "N" : "m", 3) }
  c.circ(30, 30, 22, "K"); c.circ(30, 30, 20, "n"); c.circ(30, 30, 17, "k")
  c.ring(30, 30, 20, "m"); c.ring(30, 30, 14, "V")
  c.circ(30, 30, 10, "r"); c.circ(30, 30, 8, "R"); c.circ(30, 30, 6, "p"); c.circ(30, 30, 4, "P"); c.circ(30, 30, 2, "q"); c.px(30, 30, "w")
  for (const [x0, y0, x1, y1] of [[14, 18, 20, 22], [44, 16, 39, 21], [16, 44, 21, 39], [45, 42, 40, 38]]) c.line(x0, y0, x1, y1, "u")
})
sprite("boss_heart_sat", { mx: "c", my: "c", selout: "K" }, `
  ....NN
  ..NNmm
  .NmgGl
  .NmgNN
  NmgNrp
  NmlNpq`)
