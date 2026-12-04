// Boot and the one loop for VELA DRIFT — Atlas Survey: input is read every frame, the world
// advances in fixed 1/60 s steps (several in a slow frame, none in a fast one), and the
// renderer paints what is there. The game moves between title, play, paused, atlas-complete
// and survey-lost screens. Clicks are sorted here: HUD buttons act, clicks on the chart set
// a waypoint, and manual thrust always overrides the autopilot.
//
// ?seed=N fixes the star chart. ?shot=title|play|scan|win (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.

import { HUD, STEP, insideRect, upgradeRowRect } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_CHARTED, EVENT_DISCOVERY, EVENT_HAZARD, EVENT_LOSE, EVENT_REFUEL, EVENT_SCAN_DONE,
  EVENT_SCAN_START, EVENT_UPGRADE, EVENT_WIN, createWorld,
} from './world.js';
import {
  ACTION_CLEAR_WAYPOINT, ACTION_CONFIRM, ACTION_PAUSE, ACTION_REFUEL, ACTION_RESTART,
  ACTION_SCAN, ACTION_UPGRADE_1, ACTION_UPGRADE_2, ACTION_UPGRADE_3, createInput,
} from './input.js';
import { createAudio } from './audio.js';
import { SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN, createRenderer } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;
const BEST_KEY = 'vela-drift.best';

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed), seed);
const renderer = createRenderer(canvas);
const audio = createAudio();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world, scene.screen, { best: scene.best, logScroll: scene.logScroll });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas, renderer.toLogical);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let logScroll = 0;
  let accumulator = 0;
  let last = performance.now();

  // Screen readers (and anyone watching the page's text) hear the survey's turning points.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    logScroll = 0;
    accumulator = 0;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Survey begun. Chart all twelve systems. Click the chart to set a course.');
  }

  function endGame(won) {
    screen = won ? SCREEN_WIN : SCREEN_OVER;
    if (world.score() > best) {
      best = world.score();
      saveBest(best);
    }
    if (won) {
      audio.win();
      announce(`Atlas complete. Score ${world.score()}.`);
    } else {
      audio.lose();
      announce(`Survey lost. ${world.state.loseReason} Score ${world.score()}.`);
    }
  }

  function handleEvents(events) {
    if (events & EVENT_SCAN_START) announce('Scanning.');
    if (events & EVENT_DISCOVERY) {
      audio.discovery();
      const find = world.state.discoveries[world.state.discoveries.length - 1];
      if (find) announce(`Discovery: ${find.title} at ${find.planetName}.`);
    } else if (events & EVENT_SCAN_DONE) {
      audio.scanDone();
    }
    if (events & EVENT_CHARTED) {
      audio.charted();
      announce(`System charted. ${world.state.chartedCount} of 12.`);
    }
    if (events & EVENT_REFUEL) audio.refuel();
    if (events & EVENT_UPGRADE) audio.upgrade();
    if (events & EVENT_HAZARD) audio.alarm(world.state.time);
    if (events & EVENT_WIN) endGame(true);
    else if (events & EVENT_LOSE) endGame(false);
  }

  function handleClick(point) {
    audio.unlock();
    if (screen === SCREEN_TITLE) {
      if (insideRect(HUD.titleButton, point.x, point.y)) startGame();
      return;
    }
    if (screen === SCREEN_WIN || screen === SCREEN_OVER) {
      if (insideRect(HUD.endButton, point.x, point.y)) startGame();
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (insideRect(HUD.scanButton, point.x, point.y)) {
      const events = world.toggleScan();
      if (events) handleEvents(events);
      else audio.denied();
      return;
    }
    for (let i = 0; i < 3; i++) {
      if (insideRect(upgradeRowRect(i), point.x, point.y)) {
        const events = world.buyUpgrade(i);
        if (events) handleEvents(events);
        else audio.denied();
        return;
      }
    }
    // Panels swallow their own clicks; anywhere else on the chart sets a course.
    if (insideRect(HUD.status, point.x, point.y) || insideRect(HUD.resources, point.x, point.y)
      || insideRect(HUD.log, point.x, point.y) || insideRect(HUD.upgrades, point.x, point.y)
      || insideRect(HUD.minimap, point.x, point.y) || insideRect(HUD.prompt, point.x, point.y)) {
      return;
    }
    const cam = world.state.camera;
    world.setWaypoint(point.x + cam.x, point.y + cam.y);
  }

  function handleActions() {
    const actions = input.takeActions();
    for (const point of input.takeClicks()) handleClick(point);
    const wheel = input.takeWheel();
    if (wheel !== 0 && screen === SCREEN_PLAY) {
      logScroll = Math.max(0, Math.min(world.state.log.length - 1, logScroll + (wheel > 0 ? 1 : -1)));
    }
    if (actions & (ACTION_CONFIRM | ACTION_SCAN | ACTION_REFUEL)) audio.unlock();
    if ((actions & ACTION_CONFIRM && screen === SCREEN_TITLE)
      || (actions & ACTION_RESTART && (screen === SCREEN_WIN || screen === SCREEN_OVER || screen === SCREEN_PLAY))) {
      startGame();
      return;
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Survey resumed.');
      }
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_SCAN) {
      const events = world.toggleScan();
      if (events) handleEvents(events);
      else audio.denied();
    }
    if (actions & ACTION_REFUEL) {
      const events = world.refuel();
      if (events) handleEvents(events);
      else audio.denied();
    }
    if (actions & ACTION_CLEAR_WAYPOINT) world.clearWaypoint();
    if (actions & ACTION_UPGRADE_1) handleEvents(world.buyUpgrade(0) || (audio.denied(), 0));
    if (actions & ACTION_UPGRADE_2) handleEvents(world.buyUpgrade(1) || (audio.denied(), 0));
    if (actions & ACTION_UPGRADE_3) handleEvents(world.buyUpgrade(2) || (audio.denied(), 0));
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      const control = input.control();
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        const events = world.step(STEP, control);
        if (events) handleEvents(events);
        accumulator -= STEP;
      }
      if (world.state.scanning) audio.scanPing(world.state.time);
      audio.setThrust(world.state.ship.thrustLevel);
    } else if (screen === SCREEN_TITLE) {
      // The title screen drifts gently over the home system so the chart feels alive.
      world.state.pulse += Math.min(accumulator, MAX_FRAME);
      accumulator = 0;
      audio.setThrust(0);
    } else {
      accumulator = 0;
      audio.setThrust(0);
    }
    renderer.draw(world, screen, { best, logScroll });
  }

  // Leaving the tab pauses a running survey rather than letting storms drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Vela Drift, Atlas Survey. Press Enter or click Begin Survey to start.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
