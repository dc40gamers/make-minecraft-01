# make-minecraft-01

[![make.fun competition](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![make.fun rank](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![make.fun reward](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01)

**VEINLIGHT** is a 2D block-mining sandbox that runs entirely in a desktop browser. You are a digger
in an underground mine, after six gems and a way back to open sky. Every cell is drawn on a canvas:
no framework, no build step, no external assets.

The twist is that the mine answers every block you take. Your lamp is the only light down there.
Digging burns it, deeper rock burns it faster, and the shallow band near the surface is the only
place it recovers. The same empty space also weakens the roof: the more cells you leave open under a
ceiling cell, the more load it carries. Ceilings close to their limit show cracks, then give way, and
a falling block that lands on you ends the run under the rubble.

You win by carrying six gems back to the surface before the lamp dies. You lose to the dark (`The
lamp went dark`) or to the roof (`Buried under the roof`), each with its own end screen and colour.
The HUD keeps the lamp meter, depth in tiles, gems collected and the worst nearby roof risk in view
while you decide whether one more block is worth it.

## Run it

Node 22 and a desktop browser are all you need; there is nothing to install or build.

```sh
node serve.ts
```

Open <http://localhost:8080> in a desktop browser.

- **A / D** or **left / right** move
- **W**, **Up** or **Space** jump
- **Left click** dig, **right click** build
- **P** or **Escape** pause
- **Space** or **Enter** starts, restarts and confirms

To build the hand-in bundle instead:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into the output directory and writes `dossier.json` beside
them.
