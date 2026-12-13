// Hostiles. All face RIGHT. Every hostile carries a hot-pink "eye" so it reads as a threat
// against any background. Sector 1 = rusted scrap machines, sector 2 = violet nebula organisms,
// sector 3 = black void constructs.
include("palette.px.js")

// ---------------- SECTOR 1: SCRAPYARD BELT ----------------
sprite("mite", { my: "c", selout: "K" }, `
  .O..O....
  ..OyO....
  .OOgGp...
  OoGGlPq..`)

sprite("rammer", { my: "c", selout: "K" }, `
  .oo............
  .oOOo..........
  ..oOyOo........
  .ooOOOOgg......
  oOOyOOgGGlg....
  oOOOomgGlllGg..
  ooOmNpPmGllllGl`)

sprite("turret_base", { mx: "c", my: "c", selout: "K" }, `
  ....oooo
  ..ooOOOO
  .oOOyOOO
  .oOOOmmm
  oOOOmNNN
  oOyOmNrr
  oOOOmNrp
  oOOOmNrp`)
sprite("turret_gun", { my: "c", selout: "K" }, `
  ..ggg.....
  .gGlGgggg.
  .GlpGGGlGg`)

sprite("splitter", { mx: "c", my: "c", selout: "K" }, `
  ..oooo.o
  .oOOyO.O
  oOOOOO.O
  oOymmm.m
  oOOmNN.N
  oOOmNrrp
  .......p
  oOOmNppq`)

sprite("bulwark", { my: "c", selout: "K" }, `
  ....ooooo.......
  ..ooOOOOOoo.....
  .oOOyOOOOOOo....
  .oOOOOmmmOOOo...
  oOOOOmNNNmOOOo..
  oOyOOmNrrrmOOo..
  oOOOOmNrpprmOOo.
  oOOOOmNrpPqrmOo.
  oOOOOmNrpqwrmOo.`)

sprite("minelayer", { my: "c", selout: "K" }, `
  ..oo.....oo....
  .oOyo...oOyo...
  ..oOOoooOOo....
  ..oOOOOOOOOo...
  .ooOgmmmmgOOo..
  oOOgGmNrpmgOoo.
  oOOgGmNpqPmGgG.`)

anim("mine", { fps: 6, w: 7, h: 7 }, (c) => {
  c.circ(3, 3, 3, "K"); c.circ(3, 3, 2, "o"); c.px(3, 0, "O"); c.px(0, 3, "O"); c.px(6, 3, "O"); c.px(3, 6, "O")
  c.circ(3, 3, 1, c.frame % 2 ? "p" : "R"); if (c.frame % 2) c.px(3, 3, "q")
}, frame(), frame())

// ---------------- SECTOR 2: VIOLET NEBULA ----------------
sprite("spore", { mx: "c", my: "c", selout: "K" }, `
  ...v.v
  ..vVuV
  .vVuUu
  vVuuVV
  .VuVrp
  vuUVpq`)

sprite("lancer", { my: "c", selout: "K" }, `
  .vv..............
  .vVVv............
  ..vVuVVvvv.......
  .vVuuuVVuUuVvvv..
  vVuUmNrpPuuUUUlww`)

sprite("mender", { mx: "c", my: "c", selout: "K" }, `
  ....vVv
  ....VuV
  ..vvVuV
  ..VuuUu
  vVuuEhE
  VuuUhHH
  vVuuEhH`)

sprite("blinker", { mx: "c", my: "c", selout: "K" }, `
  .....v
  ....vV
  ...vVu
  ..vVuU
  .vVuNN
  vVuNrp`)

sprite("tether", { mx: "c", my: "c", selout: "K" }, `
  ..vVV
  .vVuu
  vVuNr
  VuNrp
  VuNpq`)

sprite("leech", { my: "c", selout: "K" }, `
  .v.v.v.v.....
  vVvVvVvVVv...
  VuVuVuVuuUVr.
  VuUuUuUuuUPpq`)

// ---------------- SECTOR 3: THE HOLLOW ----------------
sprite("mirror", { mx: "c", my: "c", selout: "K" }, `
  ...NNNN
  ..NmglG
  .NmglGl
  NmglGlw
  NmgNNNN
  NmgNrpP
  NmgNpqw`)

sprite("graviton", { mx: "c", my: "c", selout: "K" }, `
  .....NNN
  ...NNmmm
  ..NmmgGG
  .NmgGkkk
  .NmGkkkk
  NmgGkkVu
  NmgkkVuP
  NmGkkuPq
  NmGkkuqw`)

sprite("carrier", { my: "c", selout: "K" }, `
  ...NNNNN...............
  ..NmmmmmNNN............
  .NmgGGGgmmmNNN.........
  .NmgGllGgmmmmNNNN......
  NmmgGGGgmNNNNmmmmNNN...
  NmmmgggmNkkkkNmgGGgmN..
  NmgGmmmNkrRRrkNmgGlGgm.
  NmgGlmmNkRpPRkNmmGllGGl
  NmgGlmmNkRPqpkNmmGllGlw`)

sprite("weaver", { mx: "c", my: "c", selout: "K" }, `
  ......N
  .....Nm
  N...Nmg
  mN.NmgG
  gmNNmGN
  GgmmNNr
  NNNNrpP`)

anim("razor", { fps: 16, w: 15, h: 15, frames: 2 }, (c) => {
  c.circ(7, 7, 6, "m"); c.circ(7, 7, 4, "g"); c.circ(7, 7, 2, "N"); c.circ(7, 7, 1, "p"); c.px(7, 7, "q")
  const o = c.frame ? 1 : 0
  const teeth = [[7, 0], [12, 2], [14, 7], [12, 12], [7, 14], [2, 12], [0, 7], [2, 2]]
  for (const [x, y] of teeth) c.px(x, y, "l")
  c.px(7 + (o ? 2 : -2), 1, "G"); c.px(13, 7 + (o ? 2 : -2), "G"); c.px(7 + (o ? -2 : 2), 13, "G"); c.px(1, 7 + (o ? -2 : 2), "G")
}, frame(), frame())

// ---------------- BULLETS ----------------
sprite("eb_small", `
  .KKK.
  KpPpK
  KPwPK
  KpPpK
  .KKK.`)
sprite("eb_big", `
  ..KKK..
  .KpPpK.
  KpPqPpK
  KPqwqPK
  KpPqPpK
  .KpPpK.
  ..KKK..`)
sprite("eb_amber", `
  .KKK.
  KyYyK
  KYzYK
  KyYyK
  .KKK.`)
sprite("eb_needle", `
  .KKKKKK.
  KpPPqqwK
  .KKKKKK.`)
sprite("eb_violet", `
  .KKK.
  KuUuK
  KUwUK
  KuUuK
  .KKK.`)
sprite("pb_pulse", `
  bcCCw
  bcCCw`)
sprite("pb_pellet", `
  .C.
  CwC
  .C.`)
sprite("pb_rail", `
  cCCwww`)
sprite("pb_missile", `
  gGlCw
  gGlCw`)
sprite("pb_drone", `
  cCw`)

// ---------------- PICKUPS ----------------
anim("credit", { fps: 10, w: 5, h: 5 }, `
  ..y..
  .yYy.
  yYzYy
  .yYy.
  ..y..`,
  frame(), frame(grid(0, 0, "..y..\n.yYy.\n.YzY.\n.yYy.\n..y..")), frame(grid(0, 0, "..y..\n..Y..\n..z..\n..Y..\n..y..")),
  frame(grid(0, 0, "..y..\n.yYy.\n.YzY.\n.yYy.\n..y..")))
sprite("repair", { selout: "K" }, `
  ..EE..
  ..hH..
  EhHHhE
  EhHHhE
  ..hH..
  ..EE..`)
