# Lantern Loop Grand Prix

[![make.fun · best-kart-racer-game-20261222-1600](https://make.fun/badge/best-kart-racer-game-20261222-1600.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![rank](https://make.fun/badge/best-kart-racer-game-20261222-1600/gboy60134-ai/lantern-loop-grand-prix/rank.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)
[![reward](https://make.fun/badge/best-kart-racer-game-20261222-1600/gboy60134-ai/lantern-loop-grand-prix/reward.svg)](https://make.fun/bounty/best-kart-racer-game-20261222-1600?utm_source=github&utm_medium=readme&utm_campaign=best-kart-racer-game-20261222-1600)

Bounty: https://make.fun/bounty/best-kart-racer-game-20261222-1600

A complete original dusk-festival kart racer in the browser. Eight racers,
three circuits, three-tier drift boosts, slipstream tows, sector splits,
item crates and a championship crown — all drawn procedurally on canvas
with synthesised WebAudio sound. No images, no fonts, no network
requests: static files only.

## The circuits

- **Lantern Loop** — sunset festival streets under strings of paper
  lanterns, bamboo groves and grandstands.
- **Frostpine Pass** — aurora dusk over snow pines, snowmen and a frozen
  mountain pass.
- **Coral Coast** — teal sea, palm shade and a striped lighthouse.

Each race is 3 laps against 7 AI rivals (Mira, Kaito, Pippa, Rocco, Suki,
Barnaby and Noor), each with their own livery, skill, aggression and
racing line. Play a single race or the 3-circuit Championship, where
points (15-12-10-8-6-4-2-1) decide the crown.

## Controls

| Input | Action |
| --- | --- |
| W / ↑ | Accelerate |
| S / ↓ | Brake and reverse |
| A D / ← → | Steer (or hold the mouse to steer) |
| SHIFT + steer | Drift — blue, orange, then violet sparks; release for a mini-turbo |
| Tail a rival | Slipstream charge builds in their tow, then fires a boost |
| SPACE / click | Use item |
| R | Reset to the track |
| P | Pause |
| M | Mute |

## Items

Drive through the glowing crates to spin the item roulette. Odds are
position-weighted: leaders get defence, trailers get comebacks.

- **Turbo Pepper** — a fiery burst of speed.
- **Triple Peppers** — three boosts, fired one at a time.
- **Bubble Shield** — blocks one hit or slick.
- **Slick Pod** — drops a slippery pod behind you.
- **Seeker Spark** — homes in on the kart ahead and spins it out.

Boost pads, oil slicks, rubber-banding AI that drifts the bends with
smoke and sparks, live standings with gaps to the leader, a minimap with
rival dots, lap timing with best-lap tracking (saved locally) and
three-sector split deltas against your personal best, countdown grid
starts under a chequered gantry, fireworks and sky lanterns over every
circuit, crowd rows and market stalls lining the verges, and a confetti
finish complete the package.

## Run it

Serve the `game/` folder with any static file server and open it in a
desktop browser:

```sh
cd game
python3 -m http.server 8000
# then open http://localhost:8000/
```

Or package the entry the way the grader does (Node 22+):

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into `out/` and writes
`out/dossier.json`.

## Source layout

- `game/src/palette.js` — visual identity tokens, racer and item data.
- `game/src/tracks.js` — circuit definitions and road-segment building.
- `game/src/sprites.js` — all procedural art: karts, scenery, crates.
- `game/src/race.js` — simulation: AI, drift, items, laps, positions.
- `game/src/render.js` — pseudo-3D road projection and scene painting.
- `game/src/hud.js` — HUD, minimap, menus, results.
- `game/src/audio.js` — synthesised engine, effects and music loop.
- `game/src/main.js` — state machine, input, championship flow.

See `DESIGN.md` for the visual identity system.
