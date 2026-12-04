// The survey's rules and state, with no drawing and no browser in it: a seeded star chart of
// twelve systems, the ship's drift physics, waypoint autopilot, planet scanning, resources,
// fuel and hull, moving hazards, upgrades, the discovery log and the win/lose verdicts.
// step() advances one fixed step and returns what happened as event flags, so the caller can
// react (sound, announcements) without the world knowing about screens or audio.

import {
  DEPOTS, DISCOVERIES, FUEL, HAZARD, HULL_PER_LEVEL, LOG_MAX, PLANET_KINDS, REPAIR_PER_LEVEL,
  SCAN, SCORE, SHIP, SYSTEM_NAMES, SYSTEMS, TANK_PER_LEVEL, TOAST_SECONDS, TRAIL_MAX, UPGRADES,
  VIEW, WORLD,
} from './config.js';
import { chance, intRange, pick, range, shuffled } from './random.js';

export const EVENT_SCAN_DONE = 1;
export const EVENT_DISCOVERY = 2;
export const EVENT_CHARTED = 4;
export const EVENT_HAZARD = 8;
export const EVENT_REFUEL = 16;
export const EVENT_UPGRADE = 32;
export const EVENT_WIN = 64;
export const EVENT_LOSE = 128;
export const EVENT_SCAN_START = 256;

const STAR_COLORS = ['#ffe9b0', '#ffd27d', '#bfe3ff', '#ffc4a3', '#e8f4ff', '#ffdf8a'];
const NEBULA_COLORS = ['#1d3a6e', '#3a2a6e', '#14424f', '#4f2a4a', '#27406e'];
const LETTERS = ['b', 'c', 'd', 'e'];

function distance(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

/** One planet: kind, yields and an optional discovery, all rolled from the seeded generator. */
function makePlanet(random, system, index, discoveriesLeft) {
  const kind = pick(random, PLANET_KINDS);
  const angle = range(random, 0, Math.PI * 2);
  const orbit = 120 + index * 85 + range(random, -18, 18);
  const hasDiscovery = discoveriesLeft.length > 0 && chance(random, 0.42);
  const discovery = hasDiscovery ? discoveriesLeft.pop() : null;
  return {
    id: `${system.id}-${index}`,
    systemId: system.id,
    name: `${system.name} ${LETTERS[index] ?? 'x'}`,
    kind,
    x: system.x + Math.cos(angle) * orbit,
    y: system.y + Math.sin(angle) * orbit,
    orbit,
    angle,
    radius: kind.gasGiant ? range(random, 34, 44) : range(random, 17, 30),
    ring: kind.gasGiant ? chance(random, 0.7) : chance(random, 0.18),
    bandSeed: random() * 100,
    scanned: false,
    scanProgress: 0,
    yields: {
      he3: intRange(random, kind.he3[0], kind.he3[1]),
      alloys: intRange(random, kind.alloys[0], kind.alloys[1]),
      data: intRange(random, kind.data[0], kind.data[1]) + (discovery ? discovery.data : 0),
    },
    discovery,
  };
}

/** Twelve systems on a jittered grid: spread out, reachable, and never overlapping. */
function placeSystems(random) {
  const names = shuffled(random, SYSTEM_NAMES).slice(0, SYSTEMS.count);
  const cols = 4;
  const rows = 3;
  const cellW = (WORLD.width - SYSTEMS.edge * 2) / cols;
  const cellH = (WORLD.height - SYSTEMS.edge * 2) / rows;
  const cells = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push([c, r]);
  const order = shuffled(random, cells);
  const systems = [];
  for (let i = 0; i < SYSTEMS.count; i++) {
    const [c, r] = order[i];
    const x = SYSTEMS.edge + cellW * (c + 0.5) + range(random, -cellW * 0.24, cellW * 0.24);
    const y = SYSTEMS.edge + cellH * (r + 0.5) + range(random, -cellH * 0.24, cellH * 0.24);
    systems.push({
      id: `sys-${i}`,
      name: names[i],
      x: clamp(x, SYSTEMS.edge, WORLD.width - SYSTEMS.edge),
      y: clamp(y, SYSTEMS.edge, WORLD.height - SYSTEMS.edge),
      starColor: pick(random, STAR_COLORS),
      starRadius: range(random, 16, 24),
      charted: false,
      chartOrder: -1,
      planets: [],
    });
  }
  return systems;
}

/** The nearest system to a point (used to keep hazards and depots off the stars). */
function nearestSystemDistance(systems, x, y) {
  let best = Infinity;
  for (const system of systems) best = Math.min(best, distance(x, y, system.x, system.y));
  return best;
}

export function createWorld(random, seed = 1) {
  const state = {
    seed,
    time: 0,
    over: false,
    won: false,
    loseReason: '',
    systems: [],
    planets: [],
    depots: [],
    hazards: [],
    stars: [],
    nebulae: [],
    ship: { x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, thrustLevel: 0 },
    camera: { x: 0, y: 0 },
    waypoint: null,
    resources: { he3: 2, alloys: 4, data: 0 },
    gathered: { he3: 0, alloys: 0, data: 0 },
    fuel: SHIP.startFuel,
    maxFuel: SHIP.startFuel,
    hull: SHIP.startHull,
    maxHull: SHIP.startHull,
    upgrades: { scanner: 0, engine: 0, hull: 0 },
    scanning: false,
    scanTargetId: null,
    chartedCount: 0,
    planetsScanned: 0,
    discoveries: [],
    log: [],
    toast: null,
    hazardWarning: '',
    inHazard: false,
    trail: [],
    pulse: 0,
    scanPulse: 0,
  };

  function addLog(title, text, kind = 'info') {
    state.log.push({ time: state.time, title, text, kind });
    if (state.log.length > LOG_MAX) state.log.splice(0, state.log.length - LOG_MAX);
  }

  function showToast(title, text, kind = 'discovery') {
    state.toast = { title, text, kind, timer: TOAST_SECONDS };
  }

  /** Rebuild the whole chart from the seed and put the ship back at the home system. */
  function reset() {
    // A fresh generator per reset would need the seed; the caller re-creates the world for a
    // new seed, and reset() replays this world's own generation by re-seeding a local copy.
    const gen = makeGenerator();
    state.time = 0;
    state.over = false;
    state.won = false;
    state.loseReason = '';
    state.systems = placeSystems(gen);
    state.planets = [];
    const discoveriesLeft = shuffled(gen, DISCOVERIES);
    for (const system of state.systems) {
      // The home system always has three planets so the first minutes teach scanning fast.
      const count = system === state.systems[0]
        ? 3
        : intRange(gen, SYSTEMS.planetsMin, SYSTEMS.planetsMax);
      for (let i = 0; i < count; i++) {
        const planet = makePlanet(gen, system, i, discoveriesLeft);
        system.planets.push(planet);
        state.planets.push(planet);
      }
    }
    state.depots = [];
    for (let i = 0; i < DEPOTS.count; i++) {
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 40; tries++) {
        x = range(gen, 300, WORLD.width - 300);
        y = range(gen, 300, WORLD.height - 300);
        if (nearestSystemDistance(state.systems, x, y) > 380) break;
      }
      state.depots.push({ id: `depot-${i}`, x, y, name: `Fuel Depot ${i + 1}` });
    }
    state.hazards = [];
    for (let i = 0; i < HAZARD.asteroidFields; i++) {
      let x = 0;
      let y = 0;
      for (let tries = 0; tries < 40; tries++) {
        x = range(gen, 260, WORLD.width - 260);
        y = range(gen, 260, WORLD.height - 260);
        if (nearestSystemDistance(state.systems, x, y) > HAZARD.asteroidRadius + 160) break;
      }
      const rocks = [];
      for (let r = 0; r < 26; r++) {
        const a = range(gen, 0, Math.PI * 2);
        const d = Math.sqrt(gen()) * (HAZARD.asteroidRadius - 24);
        rocks.push({ x: x + Math.cos(a) * d, y: y + Math.sin(a) * d, r: range(gen, 4, 13), spin: range(gen, 0, 6) });
      }
      state.hazards.push({ id: `ast-${i}`, kind: 'asteroid', x, y, vx: 0, vy: 0, radius: HAZARD.asteroidRadius, rocks, phase: range(gen, 0, 6) });
    }
    for (let i = 0; i < HAZARD.storms; i++) {
      const x = range(gen, 400, WORLD.width - 400);
      const y = range(gen, 400, WORLD.height - 400);
      const a = range(gen, 0, Math.PI * 2);
      state.hazards.push({
        id: `storm-${i}`, kind: 'storm', x, y,
        vx: Math.cos(a) * HAZARD.stormSpeed, vy: Math.sin(a) * HAZARD.stormSpeed,
        radius: HAZARD.stormRadius, rocks: [], phase: range(gen, 0, 6),
      });
    }
    state.stars = [];
    for (let i = 0; i < 900; i++) {
      state.stars.push({
        x: range(gen, 0, WORLD.width), y: range(gen, 0, WORLD.height),
        r: range(gen, 0.6, 2.1), tw: range(gen, 0, Math.PI * 2), warm: chance(gen, 0.25),
      });
    }
    state.nebulae = [];
    for (let i = 0; i < 11; i++) {
      state.nebulae.push({
        x: range(gen, 0, WORLD.width), y: range(gen, 0, WORLD.height),
        r: range(gen, 320, 720), color: pick(gen, NEBULA_COLORS),
      });
    }
    const home = state.systems[0];
    state.ship.x = home.x - 190;
    state.ship.y = home.y + 150;
    state.ship.vx = 0;
    state.ship.vy = 0;
    state.ship.angle = -0.6;
    state.ship.thrusting = false;
    state.waypoint = null;
    state.resources = { he3: 2, alloys: 4, data: 0 };
    state.gathered = { he3: 0, alloys: 0, data: 0 };
    state.fuel = SHIP.startFuel;
    state.maxFuel = SHIP.startFuel;
    state.hull = SHIP.startHull;
    state.maxHull = SHIP.startHull;
    state.upgrades = { scanner: 0, engine: 0, hull: 0 };
    state.scanning = false;
    state.scanTargetId = null;
    state.chartedCount = 0;
    state.planetsScanned = 0;
    state.discoveries = [];
    state.log = [];
    state.toast = null;
    state.hazardWarning = '';
    state.inHazard = false;
    state.trail = [];
    addLog('Survey begun', `Chart all ${SYSTEMS.count} systems. First stop: ${home.name}.`, 'mission');
    addLog('Helm ready', 'Click the chart to set a course, or fly with WASD / arrows.', 'mission');
    updateCamera(1);
  }

  // The generation generator is re-created from the seed on every reset so restart replays
  // the identical chart; the injected `random` only seeds the very first build.
  let generationSeed = seed;
  function makeGenerator() {
    let a = generationSeed | 0;
    return function gen() {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function updateCamera(snap = 0) {
    const tx = clamp(state.ship.x - VIEW.width / 2, -WORLD.margin, WORLD.width - VIEW.width + WORLD.margin);
    const ty = clamp(state.ship.y - VIEW.height / 2, -WORLD.margin, WORLD.height - VIEW.height + WORLD.margin);
    if (snap) {
      state.camera.x = tx;
      state.camera.y = ty;
    } else {
      state.camera.x += (tx - state.camera.x) * 0.08;
      state.camera.y += (ty - state.camera.y) * 0.08;
    }
  }

  function scanRange() {
    return SCAN.range + state.upgrades.scanner * SCAN.rangePerLevel;
  }

  function scanSeconds() {
    return Math.max(SCAN.minSeconds, SCAN.seconds - state.upgrades.scanner * SCAN.secondsPerLevel);
  }

  function planetById(id) {
    return state.planets.find((p) => p.id === id) ?? null;
  }

  /** The nearest unscanned planet inside scan range, or null. */
  function nearestScannable() {
    let best = null;
    let bestDist = Infinity;
    for (const planet of state.planets) {
      if (planet.scanned) continue;
      const d = distance(state.ship.x, state.ship.y, planet.x, planet.y);
      if (d <= scanRange() + planet.radius && d < bestDist) {
        best = planet;
        bestDist = d;
      }
    }
    return best;
  }

  /** The nearest planet of any kind (for labels and the context prompt). */
  function nearestPlanet() {
    let best = null;
    let bestDist = Infinity;
    for (const planet of state.planets) {
      const d = distance(state.ship.x, state.ship.y, planet.x, planet.y);
      if (d < bestDist) {
        best = planet;
        bestDist = d;
      }
    }
    return { planet: best, dist: bestDist };
  }

  function nearestDepot() {
    let best = null;
    let bestDist = Infinity;
    for (const depot of state.depots) {
      const d = distance(state.ship.x, state.ship.y, depot.x, depot.y);
      if (d < bestDist) {
        best = depot;
        bestDist = d;
      }
    }
    return { depot: best, dist: bestDist };
  }

  function setWaypoint(x, y) {
    state.waypoint = {
      x: clamp(x, 20, WORLD.width - 20),
      y: clamp(y, 20, WORLD.height - 20),
    };
  }

  function clearWaypoint() {
    state.waypoint = null;
  }

  /** Toggle the scanner. Returns an event flag when a scan actually starts. */
  function toggleScan() {
    if (state.scanning) {
      state.scanning = false;
      state.scanTargetId = null;
      return 0;
    }
    const target = nearestScannable();
    if (!target) return 0;
    state.scanning = true;
    state.scanTargetId = target.id;
    return EVENT_SCAN_START;
  }

  /** What the next press of F would do: 'depot', 'he3', 'alloys' or null. */
  function refuelOption() {
    const { dist } = nearestDepot();
    if (dist <= DEPOTS.range) return 'depot';
    if (state.resources.he3 > 0) return 'he3';
    if (state.resources.alloys >= FUEL.alloyBatch) return 'alloys';
    return null;
  }

  /** Refuel from a depot, helium-3 or synthesized alloys. Returns an event flag on success. */
  function refuel() {
    const option = refuelOption();
    if (!option || state.fuel >= state.maxFuel) return 0;
    if (option === 'depot') {
      state.fuel = state.maxFuel;
      addLog('Refuelled', 'Depot umbilical connected. Tank full.', 'resource');
    } else if (option === 'he3') {
      state.resources.he3 -= 1;
      state.fuel = Math.min(state.maxFuel, state.fuel + FUEL.perHe3);
      addLog('Helium-3 burned', `+${FUEL.perHe3} fuel from one unit of He-3.`, 'resource');
    } else {
      state.resources.alloys -= FUEL.alloyBatch;
      state.fuel = Math.min(state.maxFuel, state.fuel + FUEL.perAlloyBatch);
      addLog('Fuel synthesized', `+${FUEL.perAlloyBatch} fuel from ${FUEL.alloyBatch} alloys.`, 'resource');
    }
    return EVENT_REFUEL;
  }

  /** The current cost of an upgrade track, or null when it is maxed out. */
  function upgradeCost(index) {
    const track = UPGRADES[index];
    const level = state.upgrades[track.id];
    if (level >= track.maxLevel) return null;
    return { resource: track.resource, amount: track.baseCost + level * track.baseCost, level };
  }

  /** Buy one level of an upgrade track. Returns an event flag on success. */
  function buyUpgrade(index) {
    const track = UPGRADES[index];
    const cost = upgradeCost(index);
    if (!cost || state.resources[cost.resource] < cost.amount) return 0;
    state.resources[cost.resource] -= cost.amount;
    state.upgrades[track.id] += 1;
    if (track.id === 'hull') {
      state.maxHull += HULL_PER_LEVEL;
      state.maxFuel += TANK_PER_LEVEL;
      state.hull = Math.min(state.maxHull, state.hull + REPAIR_PER_LEVEL);
    }
    addLog('Upgrade fitted', `${track.name} is now level ${state.upgrades[track.id]}.`, 'upgrade');
    showToast(`${track.name} — Level ${state.upgrades[track.id]}`, track.blurb, 'upgrade');
    return EVENT_UPGRADE;
  }

  function completeScan(planet) {
    let events = EVENT_SCAN_DONE;
    planet.scanned = true;
    planet.scanProgress = 1;
    state.scanning = false;
    state.scanTargetId = null;
    state.planetsScanned += 1;
    const y = planet.yields;
    state.resources.he3 += y.he3;
    state.resources.alloys += y.alloys;
    state.resources.data += y.data;
    state.gathered.he3 += y.he3;
    state.gathered.alloys += y.alloys;
    state.gathered.data += y.data;
    const gains = [];
    if (y.he3) gains.push(`+${y.he3} He-3`);
    if (y.alloys) gains.push(`+${y.alloys} alloys`);
    if (y.data) gains.push(`+${y.data} data`);
    addLog(`Scanned ${planet.name}`, `${planet.kind.label}. ${gains.join(', ')}.`, 'scan');
    const system = state.systems.find((s) => s.id === planet.systemId);
    if (system && !system.charted) {
      system.charted = true;
      system.chartOrder = state.chartedCount;
      state.chartedCount += 1;
      events |= EVENT_CHARTED;
      addLog('System charted', `${system.name} joins the atlas (${state.chartedCount}/${SYSTEMS.count}).`, 'chart');
    }
    if (planet.discovery) {
      events |= EVENT_DISCOVERY;
      state.discoveries.push({ ...planet.discovery, planetName: planet.name });
      addLog(planet.discovery.title, `${planet.name}: ${planet.discovery.text}`, 'discovery');
      showToast(`${planet.discovery.title} — ${planet.name}`, planet.discovery.text, 'discovery');
    } else {
      showToast(`Scan complete — ${planet.name}`, `${planet.kind.label}. ${gains.join(', ')}.`, 'scan');
    }
    if (state.chartedCount >= SYSTEMS.count) {
      state.over = true;
      state.won = true;
      events |= EVENT_WIN;
      addLog('Atlas complete', 'Every system charted. The Vela Drift is yours.', 'chart');
    }
    return events;
  }

  function lose(reason) {
    state.over = true;
    state.won = false;
    state.loseReason = reason;
    addLog('Survey lost', reason, 'danger');
    return EVENT_LOSE;
  }

  /** The live score: atlas progress first, then finds, resources and a small time pressure. */
  function score() {
    const resources = state.gathered.he3 + state.gathered.alloys + state.gathered.data;
    const raw = state.chartedCount * SCORE.system
      + state.discoveries.length * SCORE.discovery
      + state.planetsScanned * SCORE.planet
      + resources * SCORE.resource
      - Math.floor(state.time) * SCORE.perSecond;
    return Math.max(0, raw);
  }

  /**
   * Advance the survey by dt. `control` is {mx, my, manual}: a manual thrust vector in
   * [-1, 1]^2, or manual=false to let the waypoint autopilot steer. Returns event flags.
   */
  function step(dt, control) {
    if (state.over) return 0;
    let events = 0;
    state.time += dt;
    state.pulse += dt;
    const ship = state.ship;
    const engineLevel = state.upgrades.engine;
    const thrust = SHIP.thrust + engineLevel * SHIP.thrustPerEngine;
    const maxSpeed = SHIP.maxSpeed + engineLevel * SHIP.maxSpeedPerEngine;

    // --- steering: manual thrust overrides the autopilot while keys are held
    let ax = 0;
    let ay = 0;
    let braking = false;
    if (control && control.manual && (control.mx !== 0 || control.my !== 0)) {
      const len = Math.hypot(control.mx, control.my) || 1;
      ax = (control.mx / len) * thrust;
      ay = (control.my / len) * thrust;
    } else if (state.waypoint) {
      const dx = state.waypoint.x - ship.x;
      const dy = state.waypoint.y - ship.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 26 && Math.hypot(ship.vx, ship.vy) < 40) {
        state.waypoint = null;
      } else {
        // Desired velocity shrinks near the waypoint so the ship settles instead of orbiting.
        const desiredSpeed = clamp(dist * 0.55, 24, maxSpeed);
        const dvx = (dx / (dist || 1)) * desiredSpeed - ship.vx;
        const dvy = (dy / (dist || 1)) * desiredSpeed - ship.vy;
        const dv = Math.hypot(dvx, dvy) || 1;
        const push = Math.min(thrust, dv * 2.2);
        ax = (dvx / dv) * push;
        ay = (dvy / dv) * push;
        braking = dist < 180;
      }
    }
    const thrustLevel = Math.hypot(ax, ay) / thrust;
    ship.thrusting = thrustLevel > 0.05 && state.fuel > 0;
    ship.thrustLevel = ship.thrusting ? thrustLevel : 0;
    if (ship.thrusting) {
      ship.vx += ax * dt;
      ship.vy += ay * dt;
      const burn = FUEL.thrustPerSecond * (1 - engineLevel * FUEL.engineSaving) * thrustLevel;
      state.fuel = Math.max(0, state.fuel - burn * dt);
    }
    const damp = Math.exp(-(braking ? SHIP.brakeDamping : SHIP.damping) * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    const speed = Math.hypot(ship.vx, ship.vy);
    if (speed > maxSpeed) {
      ship.vx = (ship.vx / speed) * maxSpeed;
      ship.vy = (ship.vy / speed) * maxSpeed;
    }
    ship.x = clamp(ship.x + ship.vx * dt, 24, WORLD.width - 24);
    ship.y = clamp(ship.y + ship.vy * dt, 24, WORLD.height - 24);
    if (speed > 8) {
      const targetAngle = Math.atan2(ship.vy, ship.vx);
      let diff = targetAngle - ship.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      ship.angle += diff * Math.min(1, dt * 6);
    }
    state.trail.push({ x: ship.x - Math.cos(ship.angle) * 16, y: ship.y - Math.sin(ship.angle) * 16, life: 1 });
    if (state.trail.length > TRAIL_MAX) state.trail.splice(0, state.trail.length - TRAIL_MAX);
    for (const puff of state.trail) puff.life -= dt * 1.4;
    state.trail = state.trail.filter((puff) => puff.life > 0);

    // --- hazards drift, then bite
    state.inHazard = false;
    state.hazardWarning = '';
    for (const hazard of state.hazards) {
      if (hazard.kind === 'storm') {
        hazard.x += hazard.vx * dt;
        hazard.y += hazard.vy * dt;
        if (hazard.x < hazard.radius || hazard.x > WORLD.width - hazard.radius) hazard.vx *= -1;
        if (hazard.y < hazard.radius || hazard.y > WORLD.height - hazard.radius) hazard.vy *= -1;
        hazard.x = clamp(hazard.x, hazard.radius, WORLD.width - hazard.radius);
        hazard.y = clamp(hazard.y, hazard.radius, WORLD.height - hazard.radius);
      }
      const d = distance(ship.x, ship.y, hazard.x, hazard.y);
      if (d < hazard.radius) {
        state.inHazard = true;
        const damage = hazard.kind === 'storm' ? HAZARD.stormDamage : HAZARD.asteroidDamage;
        state.hull -= damage * dt;
        state.hazardWarning = hazard.kind === 'storm' ? 'SOLAR STORM — HULL TAKING DAMAGE' : 'ASTEROID FIELD — HULL TAKING DAMAGE';
      } else if (d < hazard.radius + HAZARD.warnDistance && !state.hazardWarning) {
        state.hazardWarning = hazard.kind === 'storm' ? 'Solar storm nearby' : 'Asteroid field nearby';
      }
    }
    if (state.inHazard) events |= EVENT_HAZARD;
    if (state.hull <= 0) {
      state.hull = 0;
      return events | lose('The hull gave way. The survey ship broke up among the stars.');
    }

    // --- scanning
    if (state.scanning) {
      let target = planetById(state.scanTargetId);
      if (!target || target.scanned) {
        state.scanning = false;
        state.scanTargetId = null;
      } else {
        // Re-acquire: if the locked planet has fallen out of range but another unscanned
        // planet is in range, switch to it instead of stalling on a target left behind.
        if (distance(ship.x, ship.y, target.x, target.y) > scanRange() + target.radius) {
          const alternative = nearestScannable();
          if (alternative && alternative.id !== target.id) {
            target = alternative;
            state.scanTargetId = alternative.id;
            events |= EVENT_SCAN_START;
          }
        }
        const d = distance(ship.x, ship.y, target.x, target.y);
        if (d <= scanRange() + target.radius) {
          state.scanPulse += dt;
          target.scanProgress += dt / scanSeconds();
          if (target.scanProgress >= 1) events |= completeScan(target);
        } else {
          target.scanProgress = Math.max(0, target.scanProgress - SCAN.decayPerSecond * dt);
        }
      }
    }

    // --- stranded check: no fuel, no way to make more, and no momentum left
    if (state.fuel <= 0 && speed < 6 && !refuelOption()) {
      return events | lose('Out of fuel and drifting. The atlas will have to wait for another ship.');
    }

    if (state.toast) {
      state.toast.timer -= dt;
      if (state.toast.timer <= 0) state.toast = null;
    }
    updateCamera();
    return events;
  }

  reset();
  return {
    state,
    reset,
    step,
    score,
    setWaypoint,
    clearWaypoint,
    toggleScan,
    refuel,
    refuelOption,
    buyUpgrade,
    upgradeCost,
    nearestScannable,
    nearestPlanet,
    nearestDepot,
    scanRange,
    scanSeconds,
    setSeed(nextSeed) {
      generationSeed = nextSeed;
    },
  };
}
