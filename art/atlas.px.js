// The game atlas: every exported asset in one sheet (+ JSON frame rects).
include("ships.px.js")
include("enemies.px.js")
include("bosses.px.js")
include("icons.px.js")
sheet("atlas", ["*"], { pad: 1 })
