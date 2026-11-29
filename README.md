# SPANSMITH — Build it, break it, build it better

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/xenopatijaya/best-physics-sandbox-game-20261129-v1/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/xenopatijaya/best-physics-sandbox-game-20261129-v1/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

Entry for [make.fun — "Make the best physics sandbox game"](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300) (`best-physics-sandbox-game-20261129-0300`, $100, top 50 paid).

## What it is

**SPANSMITH** is a 2D build-and-break physics sandbox. You build structures
from beams across gaps and towers, then test them: a truck drives across, a
wrecking ball swings, an earthquake shakes. Structures hold (stars + score)
or collapse (dust, slow motion, rebuild cheaper and stronger).

- **5 challenge levels** — span gaps of 6–9.5 m on a budget, build a tower
  that survives a quake, carry a heavy hauler, cross while the ground shakes.
  Star rating for surviving under budget; best cost tracked per level.
- **Free sandbox** — unlimited budget, all tools, wrecking ball and quake
  on demand, no fail state.
- **Hand-written verlet physics** — point masses + distance constraints with
  break thresholds. No library, no network, pure canvas 2D.
- **Three materials** — wood (cheap, weak), steel (strong, expensive),
  cable (tension only, goes slack under compression).
- **Feel** — beams glow green → red under load, creaks rise in pitch as
  strain nears breaking, dust and screen shake on collapse, slow motion on
  the first break, WebAudio synth sounds (no audio files).
- **Precise placement** — snap to grid and joints, arrow-key nudge (1 px,
  Shift = 10 px), live ghost beam with cost preview, undo, erase with refund.

## How to run

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Open http://localhost:8080 in a desktop browser. No build step, no network:
the game is plain static files (`game/index.html` + ES modules).

## Controls

- **Mouse** — drag to place a beam, click a beam to select, Del / right-click
  to erase, drag the wrecking ball, wheel to zoom, middle-drag to pan.
- **Keyboard** — `1` wood, `2` steel, `3` cable, `E` erase, `Space` test,
  `R` restart level, `P` pause, `M` mute, `Ctrl+Z` undo, `Q` quake,
  `B` wrecking ball, `F` free sandbox, `L` next level, `Esc` menu.

## Source layout

| File | Job |
| --- | --- |
| `game/index.html` | Canvas + DOM toolbar / HUD / menu |
| `game/src/physics.js` | Verlet engine: points, breakable constraints, truck, ball, quake |
| `game/src/levels.js` | 5 level definitions + free sandbox preset, stars and scoring |
| `game/src/world.js` | Materials, structure state, budget, undo, best costs |
| `game/src/render.js` | Canvas rendering: textures, stress colour, particles, shake |
| `game/src/audio.js` | WebAudio synth: creaks, thuds, fanfare, engine hum |
| `game/src/input.js` | Mouse / keyboard, placement, snap, nudge, camera |
| `game/src/main.js` | Game loop, build/test modes, HUD wiring, level flow |
| `main.ts` | Hands the entry in: copies game/ + screenshots/ to /output, writes dossier.json |
| `serve.ts` | Tiny static server for local play |

## License

MIT — see `LICENSE`.
