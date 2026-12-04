// VELA DRIFT — Atlas Survey: every tuning number, colour and HUD rectangle in one place.
//
// The playfield is a fixed 1280x720 logical canvas; the renderer scales it to the window, so no
// rule below depends on the screen size. The star chart itself is larger than the canvas: the
// camera follows the survey ship across a 4400x3200 world and the minimap shows the whole chart.

export const VIEW = { width: 1280, height: 720 };
export const WORLD = { width: 4400, height: 3200, margin: 160 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SYSTEMS = {
  count: 12,          // chart every one of these to complete the atlas and win
  minSeparation: 620, // seeded placement keeps star systems at least this far apart
  edge: 340,          // systems stay this far inside the world edge
  planetsMin: 1,
  planetsMax: 3,
};

export const SHIP = {
  thrust: 240,        // px/s^2 of manual thrust at engine level 0
  thrustPerEngine: 26,
  maxSpeed: 300,
  maxSpeedPerEngine: 22,
  damping: 0.42,      // velocity kept per second is exp(-damping*dt): gentle drift, not ice
  brakeDamping: 1.9,  // extra damping while the autopilot brakes near a waypoint
  radius: 14,
  startFuel: 100,
  startHull: 100,
};

export const FUEL = {
  thrustPerSecond: 1.15,   // fuel burned at full thrust, before engine savings
  engineSaving: 0.09,      // each engine level cuts burn by this fraction
  perHe3: 26,              // fuel gained by converting one unit of helium-3 (key F)
  perAlloyBatch: 16,       // fuel synthesized from a batch of alloys when no helium-3 is held
  alloyBatch: 3,
  depotTopUp: 100,         // a fuel depot refills the tank to full
};

export const SCAN = {
  range: 150,              // px from a planet's centre at scanner level 0
  rangePerLevel: 42,
  seconds: 3.4,            // seconds in range to finish a scan at scanner level 0
  secondsPerLevel: 0.5,
  minSeconds: 1.1,
  decayPerSecond: 0.35,    // progress lost per second while out of range
};

export const HAZARD = {
  asteroidFields: 3,
  asteroidRadius: 210,
  asteroidDamage: 4.5,     // hull per second inside an asteroid field
  storms: 2,
  stormRadius: 240,
  stormDamage: 7.5,        // hull per second inside a solar storm
  stormSpeed: 26,          // px/s the storm centres drift
  warnDistance: 130,       // HUD warns when a hazard edge is this close
};

export const DEPOTS = { count: 3, range: 120 };

/** Upgrade tracks. Costs grow with level; index 0/1/2 is keys 1/2/3 and the HUD rows. */
export const UPGRADES = [
  { id: 'scanner', name: 'Scanner Array', key: '1', resource: 'data', baseCost: 7, maxLevel: 5,
    blurb: 'Faster, wider planet scans' },
  { id: 'engine', name: 'Ion Engine', key: '2', resource: 'alloys', baseCost: 6, maxLevel: 5,
    blurb: 'More thrust, less fuel burn' },
  { id: 'hull', name: 'Hull + Tank', key: '3', resource: 'alloys', baseCost: 8, maxLevel: 5,
    blurb: '+25 hull, +20 fuel tank, repairs 25' },
];
export const HULL_PER_LEVEL = 25;
export const TANK_PER_LEVEL = 20;
export const REPAIR_PER_LEVEL = 25;

/** Score weights: the atlas is the prize, discoveries and efficient flying add to it. */
export const SCORE = { system: 500, discovery: 250, planet: 100, resource: 4, perSecond: 1 };

export const TOAST_SECONDS = 6;
export const LOG_MAX = 48;
export const TRAIL_MAX = 90;

/** Original system names for the Vela Drift survey (seeded order is shuffled per run). */
export const SYSTEM_NAMES = [
  'Vela Prime', 'Orison Reach', 'Tessell Drift', 'Marisol Deep', 'Kestrel Hollow',
  'Aurelia Shoals', 'Brinewell', 'Cinder Vale', 'Hallowmere', 'Sable Junction',
  'Threnody', 'Pale Meridian', 'Ostara Veil', 'Gloam Anchorage',
];

/** Planet kinds: colours, yield ranges and whether they can feed the fuel tank. */
export const PLANET_KINDS = [
  { id: 'rocky', label: 'Rocky world', colors: ['#c98f5f', '#8a5a38', '#e8b98a'],
    he3: [0, 1], alloys: [3, 6], data: [3, 5] },
  { id: 'ocean', label: 'Ocean world', colors: ['#4f9fd8', '#2b5f9e', '#9fd8f2'],
    he3: [0, 1], alloys: [1, 3], data: [5, 8] },
  { id: 'gas', label: 'Gas giant', colors: ['#e0b46a', '#b57e3e', '#f6ddae'],
    he3: [4, 7], alloys: [0, 2], data: [3, 5], gasGiant: true },
  { id: 'ice', label: 'Ice world', colors: ['#cfeaf5', '#7fb6cc', '#ffffff'],
    he3: [1, 3], alloys: [1, 3], data: [4, 6] },
  { id: 'volcanic', label: 'Volcanic world', colors: ['#e06a4a', '#8f3325', '#ffb08a'],
    he3: [0, 2], alloys: [4, 7], data: [2, 4] },
  { id: 'verdant', label: 'Verdant world', colors: ['#6fc46a', '#39734a', '#b8e6a3'],
    he3: [0, 1], alloys: [1, 3], data: [6, 9] },
];

/** Discoveries a scan can turn up. Each carries a data bonus and a line for the log. */
export const DISCOVERIES = [
  { id: 'ruins', title: 'Ancient Ruins', data: 6,
    text: 'Weathered arches under the dust. Someone charted this sky long before us.' },
  { id: 'life', title: 'Life Signs', data: 8,
    text: 'Chlorophyll blooms in the shallows. The atlas marks this world ALIVE.' },
  { id: 'derelict', title: 'Derelict Freighter', data: 5,
    text: 'A silent hull, cargo intact. Salvage crews will fight over this one.' },
  { id: 'vents', title: 'Crystal Vents', data: 6,
    text: 'Singing crystals vent helium-rich gas in perfect thirds.' },
  { id: 'signal', title: 'Repeating Signal', data: 7,
    text: 'A patient pulse, prime-numbered. Logged, triangulated, unanswered.' },
  { id: 'reef', title: 'Orbital Reef', data: 5,
    text: 'A ring of fused ice and bone-white coral, older than the star.' },
  { id: 'geyser', title: 'Methane Geysers', data: 4,
    text: 'Plumes a kilometre tall, timed like a slow heartbeat.' },
  { id: 'monolith', title: 'Black Monolith', data: 9,
    text: 'Perfectly black, perfectly still. The instruments refuse to agree on it.' },
];

export const PALETTE = {
  space: '#05070f',
  panel: 'rgba(10, 18, 34, 0.88)',
  panelEdge: '#2c4a73',
  panelEdgeSoft: 'rgba(90, 140, 200, 0.35)',
  text: '#eef4ff',
  muted: '#9db4d4',
  faint: '#63779c',
  cyan: '#5fe3e0',
  cyanDim: '#2b7f8c',
  amber: '#ffc857',
  green: '#7ee787',
  red: '#ff7b72',
  violet: '#b392f0',
  fuel: '#ffc857',
  hull: '#7ee787',
  chart: 'rgba(95, 227, 224, 0.55)',
  waypoint: '#ffc857',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif';
export const FONT_MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';

/** HUD rectangles in logical canvas coordinates. Render draws them; main hit-tests clicks. */
export const HUD = {
  status: { x: 14, y: 12, w: 296, h: 118 },
  resources: { x: 952, y: 12, w: 314, h: 150 },
  log: { x: 952, y: 172, w: 314, h: 252 },
  upgrades: { x: 14, y: 500, w: 296, h: 206 },
  minimap: { x: 1046, y: 540, w: 220, h: 166 },
  scanButton: { x: 548, y: 636, w: 184, h: 48 },
  prompt: { x: 400, y: 592, w: 480, h: 34 },
  toast: { x: 390, y: 64, w: 500, h: 86 },
  warning: { x: 440, y: 14, w: 400, h: 38 },
  titlePanel: { x: 56, y: 64, w: 560, h: 592 },
  titleButton: { x: 120, y: 540, w: 300, h: 54 },
  endPanel: { x: 290, y: 84, w: 700, h: 552 },
  endButton: { x: 490, y: 566, w: 300, h: 50 },
};

/** One upgrade row's rectangle, shared by the renderer and the click hit-test. */
export function upgradeRowRect(index) {
  return { x: HUD.upgrades.x + 10, y: HUD.upgrades.y + 44 + index * 52, w: HUD.upgrades.w - 20, h: 46 };
}

/** True when a logical point falls inside a HUD rectangle. */
export function insideRect(rect, x, y) {
  return x >= rect.x && x <= rect.x + rect.w && y >= rect.y && y <= rect.y + rect.h;
}
