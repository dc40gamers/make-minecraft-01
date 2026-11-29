# Pocket Quarry — project knowledge

A no-build, no-dependency browser voxel/block sandbox game entered in make.fun's "Make Minecraft (with a twist!)"
bounty. The whole game is static files under `game/`, served by a tiny Node static server. There is no
`package.json`, no bundler and no install step: Node 22 runs the TypeScript files as-is (erasable syntax only).

Read `AGENT.md` first: it holds the bounty's rules and the hand-in procedure, and those rules govern this repo.
In short — sessions must be recorded, run in Freebuff with `CODEBUFF_TRACE=1`, and the game must be an original
remix (own name, blocks, art, sounds; nothing taken from Minecraft).

## Layout

- `game/index.html` — the only required page; a full-window `<canvas id="game">` and a module script.
- `game/src/main.js` — boot, fixed-timestep loop, title/play/paused/won/lost modes, `?seed=` and `?shot=`.
- `game/src/player.js` — the player box: movement, per-axis collision, reach/overlap tests.
- `game/src/input.js` — keyboard/mouse; held state plus one-shot action bit flags.
- `game/src/random.js` — seeded mulberry32 PRNG (same seed ⇒ same world, for repeatable screenshots).
- `main.js` also imports `game/src/config.js`, `game.js`, `render.js` and `shots.js`.
  **These files are currently missing from the repo**, so the game does not load as committed.
- `screenshots/` — the hand-in images (`1-start.jpg` is the cover); 3–4 real renders required.
- `shots.json` — the `?shot=…&seed=…` scene each screenshot came from.
- `serve.ts` — development static server for `game/` (Node standard library only).
- `vendor/makefun-game.ts` — make.fun's dossier builder; **keep unchanged**.
- `AGENT.md` — bounty brief, rules and submission steps.
- `.makefun/owner.json` — reward wallet id.

`README.md` and `main.ts` exist in `HEAD` but are currently deleted in the working tree. `main.ts` is the
hand-in script that copies `game/` and `screenshots/` to the output directory and writes `dossier.json`.

## Commands

```bash
node serve.ts              # play at http://localhost:8080 (optionally --port N)
node --check game/src/main.js   # syntax check a single module
```

Hand-in (once `main.ts` is restored):

```bash
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts   # writes out/dossier.json
```

There is no test suite, linter or build. Verify by loading the game in a desktop browser.

## Conventions & gotchas

- **ES modules only**, relative `./` specifiers, no network requests, no libraries unless vendored as
  `game/vendor/*.min.js` (a `.min.js` under `vendor/` is classified as vendored, not source).
- One clear job per file, named for what it does: the judge reads the dossier's file names and declarations.
- Simulation runs in fixed 1/60 s steps (`STEP`); render separately. Input is read per frame and consumed once.
- `?seed=N` fixes the world; `?shot=start|play|end&seed=N` stages a scene, paints twice, sets
  `window.__shotReady` — this is how screenshots are reproduced, so a scene change must update `shots.json`.
- Dossier limits: `index.html` ≤ 1 MiB; source text cap ~160 KiB; `game/` ≤ 993 entries and ~48 MiB;
  screenshots 3–4, ≤ 256 KiB each, JPEG/PNG only. Paths ≤ 1000 bytes.
- `buildDossier` output must be byte-identical to what the scorer produces; do not hand-edit `dossier.json`.
- Best win time is stored in `localStorage` (`BEST_KEY`); storage errors are swallowed on purpose.
- Build in rounds and revise files across multiple messages — the transcript gate expects revisions.
- Do not use `/new` in a running Freebuff session, and do not start work before recording is running.
