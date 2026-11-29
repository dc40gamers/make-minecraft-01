# Project knowledge

A browser block/voxel sandbox game entered in make.fun's "Make Minecraft (with a twist!)" bounty.
The game is static files under `game/` (HTML + ES modules on a canvas), served by a tiny Node static
server. No `package.json`, no bundler, no install step, no network requests: Node 22 runs the
TypeScript tooling as-is (erasable syntax only).

**Read `AGENT.md` first.** It holds the bounty's rules (recorded Freebuff-only session, original
remix with its own name/blocks/art/sounds, nothing from Minecraft) and the submission procedure;
those rules govern this repo.

## Layout

- `game/index.html` — the only required page: a full-window `<canvas id="game">` plus a module script.
- `game/src/` — the game, one clear job per module:
  - `main.js` — boot, fixed 1/60 s loop, title/play/paused/won/lost modes, `?seed=` and `?shot=`.
  - `config.js` — every tuning number: block ids, player, and the LAMP/AMBIENT/ORE/ROOF tables.
  - `lamp.js` — pure light model (`lampState`, `depthTier`, `darknessAt`), no timers or state.
  - `world.js` — `Uint8Array` grid plus `roofStrengthAt`/`stressAt` (load from empty cells below).
  - `roof.js` — deterministic collapse: `roofLimitAt`, `roofRatioAt`, `unstableRoofCells`, `collapseRoof`.
  - `game.js` — the rules: dig/place, falls, per-step roof check, win and the two loss reasons.
  - `render.js` — canvas only: world, roof cracks, HUD, title/end overlays.
  - `shots.js` — `stageShot(name, game)` stages the `start`/`play`/`end` screenshot scenes.
  - `player.js` — player box: movement, per-axis collision, reach and overlap tests.
  - `input.js` — keyboard/mouse; held state plus one-shot action bit flags.
  - `random.js` — seeded mulberry32 PRNG (same seed ⇒ same world, for repeatable screenshots).
- `screenshots/` — hand-in images, 3–4 real renders, first by name is the cover.
- `shots.json` — the `?shot=…&seed=…` scene each screenshot was taken from.
- `serve.ts` — dev static server for `game/`, Node standard library only.
- `main.ts` — hand-in script: copies `game/` and `screenshots/` to the output dir and writes `dossier.json`.
- `vendor/makefun-game.ts` — make.fun's dossier builder; **keep unchanged** (its output must match the
  scorer's byte for byte).
- `.makefun/owner.json` — reward wallet id.

Working-tree note: `README.md` and `main.ts` are still missing (the game is being rebuilt round by
round), but every `game/src/` module the page imports now exists, so `node serve.ts` can run the
game. Run `git status` before assuming a file exists; the images in `screenshots/` predate the
current build until they are re-shot.

## Commands

```bash
node serve.ts                    # play at http://localhost:8080 (--port N for another port)
node --check game/src/main.js    # syntax-check one module
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # hand-in; writes out/dossier.json
```

There is no test suite, linter or build. Verify by playing in a desktop browser and checking
`window.__shotReady` scenes via the `?shot=` URLs.

## Conventions & gotchas

- ES modules only, relative `./` specifiers. Any library goes under `game/vendor/` as its `*.min.js`
  build (files under a `vendor/` dir or named `*.min.js` are classified "vendored", not "source").
- Name files for their one job and keep declarations clear: the judge's outline lists file names and
  declarations.
- Simulation runs in fixed `STEP` (1/60 s) steps; rendering is separate. Input is read per frame and
  consumed once (`takeActions`, `takeClicks`, `takeSlot`).
- `?seed=N` fixes the world. `?shot=start|play|end&seed=N` stages a scene, paints twice and sets
  `window.__shotReady`; screenshots are reproduced this way, so change `shots.json` when a scene changes.
- Dossier limits: `index.html` ≤ 1 MiB, source text cap ~160 KiB, `game/` ≤ 993 entries and ~48 MiB,
  screenshots 3–4 at ≤ 256 KiB each (JPEG/PNG), paths ≤ 1000 bytes. Never hand-edit `dossier.json`.
- Build in rounds: write, run the game, then revise. Files should evolve across messages.
- Do not start work before the recording is running, and never use `/new` inside a running Freebuff
  session (such a chat cannot be shown to be Freebuff).
