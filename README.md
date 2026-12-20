# makefun-flight-game-1220

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/karistbgooss/makefun-flight-game-1220/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/karistbgooss/makefun-flight-game-1220/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**Dawn Canyon Run** — a complete, original flight game: fly a small prop plane through a dawn canyon, thread 8 glowing rings, then land on the valley runway before the timer runs out. Pure static files, zero network requests; all art is drawn in code and all sound is synthesised.

## Run it

```sh
python3 -m http.server 8000 --directory game
```

Then open http://localhost:8000 in desktop Chrome — or just double-click `game/index.html` (no server needed, the game makes zero network requests).

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>

## How to play

Fly the canyon at dawn. Thread the 8 glowing numbered rings in order (each is worth 100 points; missing one costs 10 seconds), then land on the valley runway before the 2-minute timer runs out. Landing earns a time bonus plus a landing-quality bonus for a centreline, soft touchdown.

**Controls**

- **Arrow keys / WASD** — pitch and bank
- **Shift / Ctrl** — throttle up / down
- **Space** — airbrake
- **Mouse** — nudge the plane
- **P** — pause · **R** — restart · **M** — sound on/off · **Enter** — start

**HUD** — altitude (ft), airspeed (kt), heading (compass strip), artificial horizon, throttle bar, ring counter, countdown timer and score, plus a lit instrument cluster at the bottom (altimeter, airspeed, compass dials with glowing needles).

## Screenshots

Real renders of the game's own code, under `screenshots/`:

1. `01-title.png` — plane on the runway at dawn, title screen
2. `02-ring.png` — mid-flight, glowing ring dead ahead
3. `03-low.png` — low canyon pass past the lakeside village
4. `04-approach.png` — final approach to the runway

## Tech

- `game/index.html` + `game/game.js` + `game/style.css` — Canvas 2D pseudo-3D chase view, deterministic seeded terrain (mulberry32, seed 1337) so every run and screenshot is reproducible.
- WebAudio synth only (engine hum, wind, ring chime, fanfare) — no audio files.
- `main.ts` (Node 22) copies the game and screenshots to the output and writes `dossier.json` via the kit's `vendor/makefun-game.ts` library.
- License: MIT.
