# RUNEWRIGHT

[![make.fun competition](https://make.fun/badge/make-minecraft-01.svg)](https://make.fun/bounty/make-minecraft-01)
[![make.fun rank](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/rank.svg)](https://make.fun/bounty/make-minecraft-01)
[![make.fun reward](https://make.fun/badge/make-minecraft-01/dc40gamers/make-minecraft-01/reward.svg)](https://make.fun/bounty/make-minecraft-01)

RUNEWRIGHT is a first-person voxel game about a wizard who has no pickaxe. The world is a 96 x 64 x 96
grid of textured 16x16 blocks — grass hills, dirt and stone, a cave system under the rock, a few trees
and a small timber cafe on a levelled lawn. You can walk through all of it, but you cannot swing a hand
at it. Digging is a spell: you press one to three runes, and the click closes the phrase. Get the phrase
right and the cube comes apart in sparks. Get it wrong and something small and dark comes looking for
you.

No framework, no build step, no assets, no network requests. Plain ES modules on a canvas, served by a
tiny Node script.

## Why magic instead of hands

Mining is the one verb a voxel game normally gives you for free, and it is the first thing every clone
copies. RUNEWRIGHT takes it away. Your hands can still put a block down — a plain right click builds
from your pocket, no runes, no cost — but they cannot take one back. To remove anything from the world
you have to say what you mean, and what you mean has to be one of six phrases the world understands.

That single trade changes how the game is played. A hole is not a hole; it is a sentence you paid for.
Light is not a torch timer; it is the budget your vocabulary runs on. And a mistake is not a wasted
click; it is a creature with eyes, walking toward you out of the floor.

## The four runes

The runes are Indonesian words, and each one is a small instruction.

| Rune | Key | Colour | Meaning |
| --- | --- | --- | --- |
| **BALIK** | `Q` | teal | return, give back — the unmaking word |
| **KUKUH** | `Shift`+`W` | amber | firm, sturdy — hold the stone together |
| **SULAP** | `E` | violet | conjure, sleight of hand — do it several times at once |
| **JADI** | `R` | coral | become — turn the cube into something else |

`W` stays walk-forward, so KUKUH needs `Shift` to be read as a rune instead of a step. `Escape`
cancels the open phrase.

## The grammar

A phrase is one to three runes in the order you press them, closed with a click. The click picks the side:
**left** closes a phrase that works on taking, **right** closes one that works on building. Only these
six exact phrases are words in the language. Anything else is a misspelling.

| Phrase | Click | What happens | CAHAYA |
| --- | --- | --- | --- |
| `BALIK` | left | take one cube — the ordinary dig | 8 |
| `SULAP` `BALIK` | left | take three cubes in a line, a tunnel in one cast | 16 |
| `KUKUH` `BALIK` | left | take one cube and hold the ceiling up (no cave-in) | 16 |
| `JADI` `BALIK` | left | petrify the cube under the crosshair into stone, without taking it | 16 |
| `JADI` | right | place one cube from your pocket, spending no stock | 8 |
| `SULAP` | right | place three cubes in a line from the selected stack | 8 |

Two useful consequences fall out of the table. `BALIK` alone is cheap, so a careful wizard can dig for a
long time; `SULAP BALIK` is fast, so a hasty one runs dry. And because a dig can shake the ceiling loose
(about a 28% chance the rock above drops into the hole, up to two blocks deep), `KUKUH BALIK` is the
phrase you learn right after your first cave-in.

## Light and essence

**CAHAYA** (light) is the battery. It starts at 100, and every rune in a phrase costs 8, so the budget is
spent in units of vocabulary rather than time. At zero the screen goes black, the body freezes and only a
slow trickle (2.5 a second) creeps back until there is enough light to move again at 8. The HUD shows the
number, a bar that turns amber and then red as it empties, and the price of the phrase currently in your
hand.

**ESENSI** (essence) is the purse. Every cube you take out pays 1, and the rare materials — glass, black
wool, a flower pot — pay 2. Essence does not refill light by itself; it is the currency you feed to the
three **mantel** rings that lie on the ground around the map (radius 1.7 blocks, drawn as double glowing
circles). Standing in one trades 1 essence a second for 6 light a second, which is the only fast recharge
in the game. Falling off the world costs half your purse and gives the light back.

The loop is therefore a small economy: dig for essence, stand in a circle to turn essence into light,
spend light to dig. You cannot grind light directly; you convert work into words.

## GABEN

A GABEN is a small dark-violet cube with two bright eyes and a halo. It is born whenever you misspeak:
a phrase outside the grammar, or a correct phrase the battery cannot pay for. It rises out of the floor
three to four blocks ahead and a little off-centre, so you see the whole creature rather than a smudge
on the lens, then drifts toward you. While it is touching you it eats 4 light a second, and it never
touches your essence — it is not after your purse, it is after your spellbook. Up to ten can exist at
once, which is what happens when someone panics and holds the wrong button.

A GABEN has no voxel body, so the terrain never stops it. The way out is the same as the way in: aim a
`BALIK` spell through it, within reach, and it pops into violet sparks. Any successful dig-side phrase
clears the ones on your aim line, so `SULAP BALIK` can take three of them with one sentence.

## The cafe

A short gravel path leads from the spawn point to a timber cafe: plank walls on a wood frame, glass
windows, a black-and-white wool awning, a pergola with a hanging glass lantern, planters, two benches
and flower pots by the door. It is entirely made of the same blocks you can take apart, and nothing in
it floats — the roof sits on the walls, the awning on the wall, the bench back on the seat.

The cafe is there to make one promise before the player has learned anything: built things in this world
are just blocks, stacked honestly. Whatever you can see, you can unmake, and whatever you unmake, you can
carry. It is also the landmark you respawn in front of, so the first thing you see is proof that building
works.

## Controls

- **W A S D** / arrow keys — walk
- **Mouse** — look (pitch stops at 89 degrees)
- **Space** — jump
- **1-5** — pick a pocket stack
- **Q / Shift+W / E / R** — press BALIK / KUKUH / SULAP / JADI into the open phrase
- **Left click** — close the phrase as a digging spell
- **Right click** — close the phrase as a building spell, or build plainly if no runes are held
- **Escape** — cancel the phrase, and release the mouse (which pauses the world)

## Run it

Node 22 and a desktop browser are all you need; there is nothing to install or build.

```sh
node serve.ts
```

Open <http://localhost:8080>, click the page to capture the mouse, and press `Q` before your first
left click.

To build the hand-in bundle instead:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into the output directory and writes `dossier.json` beside them.

## Files

- `game/index.html` — the page: one canvas and a module script.
- `game/src/main.js` — boot, the fixed 1/60 s loop, mouse look, title/play state, `?seed=` / `?shot=`.
- `game/src/config.js` — every tuning number: blocks, world size, player box, pocket, camera, render fog,
  and the rune/light/essence/gaben/mantle tables.
- `game/src/magic.js` — the spell grammar (`SPELLS`), light and essence, the dead-and-waiting state.
- `game/src/gaben.js` — spawning, rising, chasing, light drain and popping the creatures.
- `game/src/world.js` — the voxel grid and its generation: hills, caves, entrance tunnel, cafe, trees,
  mantle rings.
- `game/src/raycast.js` — DDA voxel walk from the eye: hit cube, face normal, distance, 5 block reach.
- `game/src/player.js` — 1.8 m body box, gravity, per-axis collisions, eye at 1.62.
- `game/src/game.js` — the rules: read the phrase, pay for it, dig/place/petrify/tunnel, collapse the
  ceiling, pocket the loot, keep the seals and sparks, reset and fall death.
- `game/src/camera.js` — yaw/pitch, pitch clamp, perspective basis and point projection.
- `game/src/render.js` — the canvas painter: visible faces only, sorted far to near, fog, sky, mantle
  rings, seals, particles, GABEN, CAHAYA/ESENSI HUD, phrase row, hotbar, title card.
- `game/src/input.js` — pointer lock, mouse deltas, yaw-relative walking, rune keys.
- `game/src/shots.js` — stages the `start` / `play` / `end` screenshot scenes.
- `game/src/random.js` — seeded mulberry32 PRNG, so a seed always builds the same world.
- `serve.ts` — the dev static server for `game/` (Node standard library only).
- `main.ts` — the hand-in script: copies the game and screenshots, writes `dossier.json`.
- `shots.json` — the `?shot=…&seed=…` URL each screenshot was taken from.
- `screenshots/` — the hand-in images.
- `vendor/makefun-game.ts` — make.fun's dossier builder, kept unchanged.
- `AGENT.md` / `knowledge.md` — the bounty rules and the project's working notes.

## The twist, and why it is there

The genre's twist here is not a physical rule; it is an economic one. RUNEWRIGHT removes the free verb
and makes the world's material loop run through a language. That is deliberate:

- **Digging costs a sentence.** The six-phrase grammar is small enough to memorize in a minute, so the
  skill is not typing but *budgeting*: which phrase, in which order, on which click.
- **Light is a vocabulary budget.** Because each rune costs 8, a longer phrase is not just stronger, it
  is more expensive. Cheap and slow versus fast and poor is a decision every few seconds.
- **Essence makes the world pay you back.** Digging is the only income, and the only way to convert
  income into light is to stand still in a ring — so the game builds in a rhythm of work and rest
  instead of one endless drain.
- **Misspelling has a body.** The GABEN turns a typo into a pursuer. The cost of a wrong phrase is not a
  beep; it is a few seconds of your light walking toward you.

And the cafe is the thesis statement. It was built by the same rules you are about to use, out of the
same blocks, and it is standing there at spawn to say: the only difference between the world and your
build is who said the words.
