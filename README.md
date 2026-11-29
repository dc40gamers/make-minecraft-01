# make-minecraft-01

[![make.fun competition](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![make.fun rank](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![make.fun reward](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01)

**VEINLIGHT** is a first-person voxel sandbox that runs entirely in a desktop browser. You wake on a
grass lawn beside a small timber cafe, with rolling hills, trees, a cave mouth and a deep rock layer under
all of it. Dig any block into your five-slot pocket, then build with what you carry: planks and logs,
glass, white and black wool, leaves and flower pots. No framework, no build step, no external assets.

The world is a three-dimensional grid of textured 16x16 blocks. A DDA ray from the eye finds the cube
under the crosshair and the face it was hit on, so left click digs that cube and right click places the
selected block against that face. The camera is free to look up and down, the player is a proper body
box with gravity and collisions, and every frame draws only the faces the camera can see, far to
near, fading into a bright hazy sky.

## Run it

Node 22 and a desktop browser are all you need; there is nothing to install or build.

```sh
node serve.ts
```

Open <http://localhost:8080> in a desktop browser and click the page to capture the mouse.

- **W A S D** or **arrow keys** walk relative to the view
- **Space** jump
- **Mouse** look around (pitch stops at 89 degrees)
- **Left click** dig the highlighted block
- **Right click** place the selected block on the highlighted face
- **1-5** pick a pocket stack
- **Escape** release the mouse and pause

To build the hand-in bundle instead:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into the output directory and writes `dossier.json` beside
them. The screenshots in `screenshots/` predate the 3D rebuild; re-shoot them through
`?shot=start|play|end&seed=7` before handing in.
