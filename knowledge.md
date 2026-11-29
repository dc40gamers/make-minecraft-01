# Project knowledge

RUNEWRIGHT, a browser voxel game where mining is a spoken spell rather than a swung tool, entered in
make.fun's "Make Minecraft (with a twist!)" bounty. The game is static files under `game/` (HTML + ES
modules on a canvas), served by a tiny Node static server. No `package.json`, no bundler, no install
step, no network requests: Node 22 runs the TypeScript tooling as-is (erasable syntax only).

**Read `AGENT.md` first.** It holds the bounty's rules (recorded Freebuff-only session, original
remix with its own name/blocks/art/sounds, nothing from Minecraft) and the submission procedure;
those rules govern this repo.

## Layout

- `game/index.html` — the only required page: a full-window `<canvas id="game">` plus a module script.
- `game/src/` — the game, one clear job per module:
  - `main.js` — boot, fixed 1/60 s loop, per-frame mouse look, title/play state, `?seed=` and `?shot=`.
  - `config.js` — every tuning number: block ids and names, world size, player box, pocket, camera, render fog.
  - `camera.js` — yaw/pitch, 89 degree pitch clamp, perspective basis and point projection.
  - `raycast.js` — DDA voxel walk from the eye: hit block, face normal, distance, 5 block reach.
  - `world.js` — `Uint8Array` 3D grid plus generation: grass hills, caves, entrance tunnel, cafe, trees,
    mantle rings.
  - `player.js` — 1.8 tall body box, gravity, per-axis AABB collision, camera at 1.62 eye height.
  - `magic.js` — the six-phrase spell grammar (`SPELLS`), CAHAYA light battery, ESENSI purse, dead and
    waiting-for-light state.
  - `gaben.js` — the misspelling creature: spawn ahead, rise, chase, drain light, pop on a BALIK ray.
  - `game.js` — rules: read and pay for the open phrase, dig/place/petrify/tunnel, ceiling collapse,
    pocket filing, mantle recharge, hotbar selection.
  - `render.js` — 3D canvas painter: visible faces only, sorted far to near, 16x16 textured tiles with
    shaded sides and bottoms, distance fog, sky, target outline, crosshair and hotbar.
  - `input.js` — pointer lock, mouse look deltas, yaw-relative WASD, space, mouse buttons, Digit 1-5.
  - `shots.js` — stages the `start`/`play`/`end` screenshot scenes.
  - `random.js` — seeded mulberry32 PRNG (same seed ⇒ same world, for repeatable screenshots).
- `screenshots/` — hand-in images; currently the pre-3D set, re-shoot before handing in.
- `shots.json` — the `?shot=…&seed=…` scene each screenshot was taken from.
- `serve.ts` — dev static server for `game/`, Node standard library only.
- `main.ts` — hand-in script: copies `game/` and `screenshots/` to the output dir and writes `dossier.json`.
- `vendor/makefun-game.ts` — make.fun's dossier builder; **keep unchanged** (its output must match the
  scorer's byte for byte).
- `.makefun/owner.json` — reward wallet id.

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
  consumed once (`takeLook`, `takeSlot`); holding a mouse button repeats dig/place on a timer.
- Runes are pressed into an open phrase (max 3) and resolved by a click: left = dig-side spell, right =
  build-side spell. A click within `RUNE_CLICK_GUARD` of a rune press is held so the rune lands first.
- Plain right click builds without runes; plain left click does nothing, because hands cannot dig.
  Invalid or unaffordable phrases birth a GABEN. Do not delete the cafe or the magic system.
- `camera.sync()` must run after the camera's yaw, pitch or position changes; `game.step` does this
  every step, and the shot staging calls it directly.
- World cells are indexed `(y * depth + z) * width + x`, y up. Outside the grid reads as air; the
  player is clamped inside the world edge.
- Faces are skipped when the neighbouring cell is opaque (glass and flower pots are not), so only
  the visible shell of the world reaches the canvas.
- `?seed=N` fixes the world. `?shot=start|play|end&seed=N` stages a scene, paints twice and sets
  `window.__shotReady`; change `shots.json` when a scene changes.
- Dossier limits: `index.html` ≤ 1 MiB, source text cap ~160 KiB, `game/` ≤ 993 entries and ~48 MiB,
  screenshots 3–4 at ≤ 256 KiB each (JPEG/PNG), paths ≤ 1000 bytes. Never hand-edit `dossier.json`.
- Do not start work before the recording is running, and never use `/new` inside a running Freebuff
  session (such a chat cannot be shown to be Freebuff).
