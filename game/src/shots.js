// The screenshot scenes behind ?shot=title|play|scan|win. Each one plays the real rules
// forward from a fresh world, steered by a survey autopilot (set a waypoint to a planet,
// fly there on the ship's own physics, scan it, refuel when low, keep clear of hazards),
// so every frame is what a real survey looks like and the same seed always gives the same
// frame. Nothing is teleported or faked: resources, log entries and chart lines in the
// screenshots were earned by the simulation.

import { STEP } from './config.js';
import { SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';

const IDLE = { mx: 0, my: 0, manual: false };

function distanceTo(state, x, y) {
  return Math.hypot(state.ship.x - x, state.ship.y - y);
}

/** Step the world n times with the autopilot in charge, refuelling whenever it can help. */
function fly(world, steps, onStep) {
  const state = world.state;
  for (let i = 0; i < steps && !state.over; i++) {
    if (state.fuel < 26) world.refuel();
    steerClearOfHazards(world);
    world.step(STEP, IDLE);
    if (onStep) onStep();
  }
}

/** Nudge the waypoint away from any hazard the ship is drifting into. */
function steerClearOfHazards(world) {
  const state = world.state;
  if (!state.waypoint) return;
  for (const hazard of state.hazards) {
    const d = distanceTo(state, hazard.x, hazard.y);
    if (d < hazard.radius + 60) {
      const away = Math.atan2(state.ship.y - hazard.y, state.ship.x - hazard.x);
      world.setWaypoint(
        state.ship.x + Math.cos(away) * (hazard.radius + 140),
        state.ship.y + Math.sin(away) * (hazard.radius + 140),
      );
      return;
    }
  }
}

/** Fly to a planet and scan it to completion. Returns false if the survey ended first. */
function surveyPlanet(world, planet) {
  const state = world.state;
  world.setWaypoint(planet.x, planet.y);
  let guard = 0;
  while (!planet.scanned && !state.over && guard < 60 * 90) {
    guard++;
    if (state.fuel < 26) world.refuel();
    if (distanceTo(state, planet.x, planet.y) > world.scanRange() + planet.radius - 10) {
      world.setWaypoint(planet.x, planet.y);
      steerClearOfHazards(world);
    } else if (!state.scanning) {
      world.clearWaypoint();
      world.toggleScan();
    }
    world.step(STEP, IDLE);
  }
  return planet.scanned;
}

/** The nearest unscanned planet, optionally restricted to one system. */
function nextTarget(world, systemId = null) {
  const state = world.state;
  let best = null;
  let bestDist = Infinity;
  for (const planet of state.planets) {
    if (planet.scanned) continue;
    if (systemId && planet.systemId !== systemId) continue;
    const d = distanceTo(state, planet.x, planet.y);
    if (d < bestDist) {
      best = planet;
      bestDist = d;
    }
  }
  return best;
}

/** Spend early earnings the way a player would: scanner first, then the engine. */
function spendEarnings(world) {
  if (!world.buyUpgrade(0)) world.buyUpgrade(1);
}

function stageTitle(world) {
  // A short drift toward the home system's first planet so the title frame shows the ship
  // under way among real planets, with the panel explaining the survey beside it.
  const home = world.state.systems[0];
  const first = home.planets[0];
  world.setWaypoint(first.x, first.y);
  fly(world, 60 * 3);
  world.clearWaypoint();
  // Nudge the camera so the ship sits clear of the title panel, among the home planets.
  world.state.camera.x -= 150;
  world.state.camera.y -= 24;
  return { screen: SCREEN_TITLE, best: 0, logScroll: 0 };
}

function stagePlay(world) {
  // Mid-survey: keep scanning the nearest worlds until two systems are charted and at
  // least one discovery is in the log, fit an upgrade, then head for the next world —
  // resources, log entries and chart lines all earned by flying.
  const state = world.state;
  for (let i = 0; i < 8; i++) {
    if (state.chartedCount >= 2 && state.discoveries.length >= 1) break;
    const target = nextTarget(world);
    if (!target) break;
    surveyPlanet(world, target);
  }
  spendEarnings(world);
  const next = nextTarget(world);
  if (next) {
    world.setWaypoint(next.x, next.y);
    fly(world, 60 * 2 + 30);
  }
  // Let the last toast expire so the frame reads as steady exploration, not a popup.
  if (state.toast) state.toast.timer = Math.min(state.toast.timer, 0.01);
  fly(world, 30);
  return { screen: SCREEN_PLAY, best: 0, logScroll: 0 };
}

function stageScan(world) {
  // A scan in progress with the progress ring and beam on show, moments after a discovery
  // toast: survey worlds until one turns up a find, then start scanning the nearest
  // unscanned planet while the discovery toast is still on screen.
  const state = world.state;
  for (let i = 0; i < 8 && state.discoveries.length === 0; i++) {
    const target = nextTarget(world);
    if (!target) break;
    surveyPlanet(world, target);
  }
  const second = nextTarget(world);
  if (second) {
    world.setWaypoint(second.x, second.y);
    let guard = 0;
    while (!state.over && guard < 60 * 60) {
      guard++;
      if (state.fuel < 26) world.refuel();
      const inRange = distanceTo(state, second.x, second.y) <= world.scanRange() + second.radius - 10;
      if (inRange && !state.scanning) {
        world.clearWaypoint();
        world.toggleScan();
      }
      world.step(STEP, IDLE);
      if (state.scanning && second.scanProgress >= 0.55) break;
    }
  }
  return { screen: SCREEN_PLAY, best: 0, logScroll: 0 };
}

function stageWin(world) {
  // The whole survey flown for real: chart every system by scanning one planet in each,
  // refuelling and upgrading along the way, until the world itself declares the win.
  const state = world.state;
  let guard = 0;
  while (!state.over && guard < 40) {
    guard++;
    const uncharted = state.systems.find((s) => !s.charted);
    if (!uncharted) break;
    const target = uncharted.planets.find((p) => !p.scanned) ?? uncharted.planets[0];
    surveyPlanet(world, target);
    spendEarnings(world);
    if (state.hull < 45) world.buyUpgrade(2);
  }
  return { screen: SCREEN_WIN, best: 0, logScroll: 0 };
}

/** Stage one screenshot scene on a fresh world and say which screen to paint. */
export function stageShot(name, world) {
  world.reset();
  if (name === 'title') return stageTitle(world);
  if (name === 'scan') return stageScan(world);
  if (name === 'win') return stageWin(world);
  return stagePlay(world);
}
