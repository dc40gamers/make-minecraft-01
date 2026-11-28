# make-minecraft-01

[![make.fun · make-minecraft-01](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![rank](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)
[![reward](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01?utm_source=github&utm_medium=readme&utm_campaign=make-minecraft-01)

Pocket Quarry is a small 2D block sandbox in one HTML canvas: dig through a generated underground, stack the
blocks you dug back into walls, watch sand fall when nothing holds it up, and bring six gems back to the surface.
Its twist is **VEINLIGHT**: your lamp is the only light down there. Every block you break spends it, the dark deep
down eats what is left, and a ceiling you cut out loads up over the hole until it caves in on you. Running out of
light is a loss, so is being buried by your own roof.

## Run it

Needs Node 22 (it runs TypeScript directly, no install) and a desktop browser.

```sh
node serve.ts
```

Then open <http://localhost:8080> and play with `A`/`D` or the arrow keys, `W`/`Space` to jump, left click to dig,
right click to place, `1`–`4` for the hotbar, `P` to pause, `R` to restart. Any other port: `node serve.ts --port 3000`.

To see the exact scenes the screenshots were taken from, open `?shot=start&seed=7`, `?shot=play&seed=7` or
`?shot=end&seed=7` (see `shots.json`). The game is plain ES modules with no dependency and no network request, so
opening `game/index.html` from a local server is all it takes.

Hand-in: `MAKEFUN_OUTPUT_DIR=out node main.ts` copies `game/` and `screenshots/` to the output directory and writes
`dossier.json` with `vendor/makefun-game.ts`.
