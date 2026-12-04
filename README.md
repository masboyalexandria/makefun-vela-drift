# VELA DRIFT — Atlas Survey

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/masboyalexandria/makefun-vela-drift/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/masboyalexandria/makefun-vela-drift/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

An entry in make.fun's [best space exploration game](https://make.fun/bounty/best-space-exploration-game-20261204-1200) competition.

A space-exploration game for desktop Chrome. Pilot the survey ship **SS Vela** across an
uncharted drift of twelve star systems, scan planets for resources and discoveries, and
complete the atlas before fuel, hull, or luck runs out.

Static files only — no build step, no network requests, no assets. Every sound is
synthesized with WebAudio; every planet is drawn with canvas gradients.

## How to play

- **Fly**: `WASD` / arrow keys thrust with inertia. Click anywhere on the star chart to
  set a course waypoint — the autopilot steers there, and manual thrust overrides it.
  `X` clears the waypoint.
- **Scan**: fly near a planet (amber beacon = unscanned) and press `E` or the SCAN button.
  Hold in range for a few seconds while the progress ring fills. A finished scan pays out
  **helium-3**, **alloys** and **survey data**, and some planets hide discoveries —
  ruins, life signs, derelicts, crystal vents — written into the discovery log.
- **Chart**: scanning any planet charts its whole system. Chart all **12 systems** to
  complete the atlas and win. Dashed cyan lines trace your charted route on the map.
- **Fuel**: thrust burns fuel. Press `F` to refuel — free at a fuel depot (amber squares),
  or by burning 1 helium-3 (+26 fuel), or synthesizing from 3 alloys (+16). Gas giants
  are the rich helium-3 sources.
- **Hull**: asteroid fields and drifting solar storms damage the hull while you are inside
  them; the HUD warns as you approach. Hull at zero ends the survey.
- **Upgrades**: spend survey data and alloys with keys `1`/`2`/`3` or by clicking the
  upgrade rows — Scanner Array (faster, wider scans), Ion Engine (more thrust, less fuel
  burn), Hull + Tank (+25 hull, +20 fuel capacity, repairs 25). Five levels each.
- **Lose**: hull destroyed, or stranded — out of fuel with no way to make more.
- **Score**: systems charted, discoveries, planets scanned and resources gathered, minus
  a small time pressure. `R` starts a new survey; `P` / `Esc` pauses. The mouse wheel
  scrolls the discovery log.

## Strategy

- **Chart wide first, scan deep second.** One scanned planet charts a whole system, so
  hop system to system early; return for extra planets when you need alloys or data.
- **Gas giants are fuel stations.** Their helium-3 converts at 26 fuel per unit — far
  better than synthesizing from alloys. Keep one He-3 in reserve for the trip home.
- **Scanner first.** Survey data piles up fastest, and a level-2 scanner finishes scans
  in about 2.4 seconds from much further away, which keeps you out of hazard zones.
- **Route around the red.** Storms drift; the minimap shows them moving. A waypoint
  through a storm costs hull the whole way — plot two shorter hops instead.
- **Depots refill free.** The three amber depots top the tank to full with `F`. If fuel
  drops under a quarter with no He-3 aboard, head for the nearest square on the chart.
- **Discoveries pay in data.** A find adds its bonus straight to the scan payout, so
  ocean and verdant worlds (data-rich) are worth scanning even in charted systems.

## Screenshots

`screenshots/` holds four real renders staged by `?shot=` scenes (`shots.json` lists
them): the title over the home system, mid-survey exploration with the log filling up, a
scan in progress moments after a discovery, and the atlas-complete verdict. Each scene
is flown by the autopilot in `game/src/shots.js` under the game's own rules — nothing
is posed by hand.

## Run it

```sh
node serve.ts            # serves game/ on http://localhost:8080
node serve.ts --port 8091
```

Add `?seed=N` for a different star chart, or `?shot=title|play|scan|win&seed=1` for the
staged screenshot scenes (each one is flown for real by an autopilot in `game/src/shots.js`).

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

`main.ts` verifies the entry first (offline-only sources, screenshots inside the caps,
vendored library present), copies `game/` and `screenshots/` to the output directory,
writes `dossier.json` with the vendored make.fun library, and checks the dossier parses.

## Layout

- `game/index.html` — the page (canvas + screen-reader status line)
- `game/src/config.js` — tuning, palette, planet kinds, discoveries, HUD rectangles
- `game/src/random.js` — seeded RNG (mulberry32) so charts and screenshots repeat
- `game/src/world.js` — chart generation, ship physics, scanning, hazards, upgrades, score
- `game/src/input.js` — keyboard thrust + one-shot actions, pointer clicks, log scrolling
- `game/src/audio.js` — WebAudio synth: engine hum, scan ping, discovery chime, alarms
- `game/src/render.js` — star chart, planets, ship, HUD, log, minimap, screens
- `game/src/shots.js` — deterministic screenshot scenes flown by a survey autopilot
- `game/src/main.js` — the loop, screen flow, click routing, announcements
- `main.ts` — verification + hand-in program; `vendor/makefun-game.ts` — kit library (unchanged)
