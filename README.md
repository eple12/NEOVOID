# NEOVOID

A pixel-art roguelite twin-stick shooter that runs in the browser. Plain ES modules, no build step.

## Play

```
npm run serve        # http://localhost:8123
```

Any static server works; open `index.html`. The original jam version lives in `classic/index.html`.

## Modes

- **Run**: three sectors of branching nodes (fights, elites, events, trader, dock), a guardian at the end of each, then the Void Heart. Mods stack into builds; scrap from every run buys ships and upgrades in the Hangar. Heat levels unlock as you win.
- **Survival**: endless waves with a level-up pick every few credits.
- **Daily**: one seeded run per day, same for everyone.
- **Boss Rush**: all seven guardians back to back.

## Controls

Mouse + WASD (aim with the mouse), keyboard only (arrows aim), gamepad, or touch. Dash makes you untouchable for a moment; the special charges as you fight.

## Development

```
npm run art          # rebuild assets/atlas.png from art/*.px.js (needs pxl, see tools/build-art.mjs)
npm run sim -- fights --n 4 --skill 0.8
npm run sim -- bosses --n 6
npm run sim -- runs --n 10 --skill 0.8
```

`tools/sim.mjs` plays the game headlessly with an autopilot (`tools/bot.js`) for balance checks. `--skill` below 1 makes the pilot miss some shots.

- `src/game`: deterministic simulation (world, enemies, bosses, director, run structure)
- `src/gfx`: CPU framebuffer renderer with bloom, sprites, effects, backdrops
- `src/audio`: synthesized sound effects and music
- `src/scenes`: title, select, map, combat, stops, hangar, codex, results
- `art`: sprite sources in the pxl DSL
