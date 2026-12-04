// Drawing only: the world and the current screen in, pixels out. The 1280x720 logical canvas
// is scaled to fit the window and centred; inside it, a camera follows the survey ship across
// the star chart. Everything is canvas shapes and text — nebula gradients, glowing planets
// with rings, a ship with an engine trail, chart lines between charted systems, and a HUD with
// resource figures, fuel and hull bars, the discovery log, upgrades and a minimap.

import {
  FONT, FONT_MONO, HUD, PALETTE, SYSTEMS, UPGRADES, VIEW, WORLD, upgradeRowRect,
} from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_OVER = 'over';

const LOG_KIND_COLORS = {
  mission: '#5fe3e0',
  scan: '#9fd8f2',
  discovery: '#ffc857',
  chart: '#7ee787',
  resource: '#ffd27d',
  upgrade: '#b392f0',
  danger: '#ff7b72',
  info: '#9db4d4',
};

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function roundedRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function wrapText(ctx, text, maxWidth) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0, ratio: 1 };

  function resize() {
    view.ratio = window.devicePixelRatio || 1;
    canvas.width = Math.round(window.innerWidth * view.ratio);
    canvas.height = Math.round(window.innerHeight * view.ratio);
    view.scale = Math.min(window.innerWidth / VIEW.width, window.innerHeight / VIEW.height);
    view.x = (window.innerWidth - VIEW.width * view.scale) / 2;
    view.y = (window.innerHeight - VIEW.height * view.scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  /** A pointer position in logical canvas coordinates (what the HUD rectangles use). */
  function toLogical(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (clientX - rect.left - view.x) / view.scale,
      y: (clientY - rect.top - view.y) / view.scale,
    };
  }

  function panel(rect, edge = PALETTE.panelEdge) {
    roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fillStyle = PALETTE.panel;
    ctx.fill();
    ctx.strokeStyle = edge;
    ctx.lineWidth = 1.5;
    ctx.stroke();
  }

  function text(str, x, y, size, color, align = 'left', weight = '400', font = FONT) {
    ctx.font = `${weight} ${size}px ${font}`;
    ctx.fillStyle = color;
    ctx.textAlign = align;
    ctx.textBaseline = 'alphabetic';
    ctx.fillText(str, x, y);
  }

  function bar(x, y, w, h, fraction, color, danger) {
    roundedRect(ctx, x, y, w, h, h / 2);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fill();
    const filled = Math.max(0, Math.min(1, fraction)) * w;
    if (filled > 2) {
      roundedRect(ctx, x, y, filled, h, h / 2);
      ctx.fillStyle = danger ? PALETTE.red : color;
      ctx.fill();
    }
    roundedRect(ctx, x, y, w, h, h / 2);
    ctx.strokeStyle = PALETTE.panelEdgeSoft;
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // ------------------------------------------------------------------ the star chart

  function drawBackdrop(state) {
    ctx.fillStyle = PALETTE.space;
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const cam = state.camera;
    for (const nebula of state.nebulae) {
      const x = nebula.x - cam.x;
      const y = nebula.y - cam.y;
      if (x < -nebula.r || y < -nebula.r || x > VIEW.width + nebula.r || y > VIEW.height + nebula.r) continue;
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, nebula.r);
      gradient.addColorStop(0, `${nebula.color}55`);
      gradient.addColorStop(0.55, `${nebula.color}22`);
      gradient.addColorStop(1, `${nebula.color}00`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, nebula.r, 0, Math.PI * 2);
      ctx.fill();
    }
    for (const star of state.stars) {
      const x = star.x - cam.x;
      const y = star.y - cam.y;
      if (x < -4 || y < -4 || x > VIEW.width + 4 || y > VIEW.height + 4) continue;
      const twinkle = 0.55 + 0.45 * Math.sin(state.pulse * 1.7 + star.tw);
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = star.warm ? '#ffe9b0' : '#dbeafe';
      ctx.beginPath();
      ctx.arc(x, y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    // World edge: a faint survey boundary so the chart's limits read at a glance.
    ctx.strokeStyle = 'rgba(95, 227, 224, 0.18)';
    ctx.setLineDash([10, 8]);
    ctx.strokeRect(-cam.x, -cam.y, WORLD.width, WORLD.height);
    ctx.setLineDash([]);
  }

  function drawChartLines(state) {
    const charted = state.systems.filter((s) => s.charted).sort((a, b) => a.chartOrder - b.chartOrder);
    if (charted.length < 2) return;
    ctx.strokeStyle = PALETTE.chart;
    ctx.lineWidth = 1.6;
    ctx.setLineDash([7, 6]);
    ctx.beginPath();
    charted.forEach((system, i) => {
      const x = system.x - state.camera.x;
      const y = system.y - state.camera.y;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawWaypoint(state) {
    if (!state.waypoint) return;
    const sx = state.ship.x - state.camera.x;
    const sy = state.ship.y - state.camera.y;
    const wx = state.waypoint.x - state.camera.x;
    const wy = state.waypoint.y - state.camera.y;
    ctx.strokeStyle = 'rgba(255, 200, 87, 0.65)';
    ctx.lineWidth = 1.6;
    ctx.setLineDash([5, 6]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(wx, wy);
    ctx.stroke();
    ctx.setLineDash([]);
    const pulse = 7 + Math.sin(state.pulse * 4) * 2;
    ctx.strokeStyle = PALETTE.waypoint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(wx, wy, pulse, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(wx, wy, 2.4, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.waypoint;
    ctx.fill();
  }

  function drawDepot(state, depot) {
    const x = depot.x - state.camera.x;
    const y = depot.y - state.camera.y;
    if (x < -80 || y < -80 || x > VIEW.width + 80 || y > VIEW.height + 80) return;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 46);
    glow.addColorStop(0, 'rgba(255, 200, 87, 0.28)');
    glow.addColorStop(1, 'rgba(255, 200, 87, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 46, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(state.pulse * 0.4);
    ctx.strokeStyle = PALETTE.amber;
    ctx.lineWidth = 2;
    ctx.strokeRect(-11, -11, 22, 22);
    ctx.rotate(Math.PI / 4);
    ctx.strokeRect(-8, -8, 16, 16);
    ctx.restore();
    ctx.fillStyle = PALETTE.amber;
    ctx.beginPath();
    ctx.arc(x, y, 3.4, 0, Math.PI * 2);
    ctx.fill();
    text(depot.name.toUpperCase(), x, y + 34, 11, PALETTE.amber, 'center', '700');
  }

  function drawHazard(state, hazard) {
    const x = hazard.x - state.camera.x;
    const y = hazard.y - state.camera.y;
    if (x < -hazard.radius - 60 || y < -hazard.radius - 60 || x > VIEW.width + hazard.radius + 60 || y > VIEW.height + hazard.radius + 60) return;
    if (hazard.kind === 'storm') {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, hazard.radius);
      gradient.addColorStop(0, 'rgba(255, 123, 114, 0.20)');
      gradient.addColorStop(0.7, 'rgba(255, 160, 90, 0.10)');
      gradient.addColorStop(1, 'rgba(255, 123, 114, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, hazard.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255, 150, 110, 0.32)';
      ctx.lineWidth = 1.6;
      for (let arm = 0; arm < 3; arm++) {
        ctx.beginPath();
        for (let t = 0; t <= 1.001; t += 0.08) {
          const angle = hazard.phase + arm * 2.1 + t * 3.4 + state.pulse * 0.55;
          const r = 18 + t * (hazard.radius - 30);
          const px = x + Math.cos(angle) * r;
          const py = y + Math.sin(angle) * r;
          if (t === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.stroke();
      }
      text('SOLAR STORM', x, y - hazard.radius - 8, 11, '#ffab9d', 'center', '700');
    } else {
      const gradient = ctx.createRadialGradient(x, y, 0, x, y, hazard.radius);
      gradient.addColorStop(0, 'rgba(180, 150, 110, 0.10)');
      gradient.addColorStop(1, 'rgba(180, 150, 110, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.arc(x, y, hazard.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(210, 180, 130, 0.4)';
      ctx.setLineDash([4, 7]);
      ctx.beginPath();
      ctx.arc(x, y, hazard.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      for (const rock of hazard.rocks) {
        const rx = rock.x - state.camera.x;
        const ry = rock.y - state.camera.y;
        ctx.save();
        ctx.translate(rx, ry);
        ctx.rotate(rock.spin + state.pulse * 0.15);
        ctx.fillStyle = '#8d7a63';
        ctx.beginPath();
        ctx.moveTo(-rock.r, rock.r * 0.4);
        ctx.lineTo(-rock.r * 0.3, -rock.r);
        ctx.lineTo(rock.r * 0.8, -rock.r * 0.5);
        ctx.lineTo(rock.r, rock.r * 0.6);
        ctx.lineTo(0, rock.r);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
      text('ASTEROID FIELD', x, y - hazard.radius - 8, 11, '#d8c49a', 'center', '700');
    }
  }

  function drawStar(state, system) {
    const x = system.x - state.camera.x;
    const y = system.y - state.camera.y;
    if (x < -160 || y < -160 || x > VIEW.width + 160 || y > VIEW.height + 160) return;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, 120);
    glow.addColorStop(0, `${system.starColor}66`);
    glow.addColorStop(0.35, `${system.starColor}22`);
    glow.addColorStop(1, `${system.starColor}00`);
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(x, y, 120, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = system.starColor;
    ctx.beginPath();
    ctx.arc(x, y, system.starRadius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath();
    ctx.arc(x - system.starRadius * 0.25, y - system.starRadius * 0.25, system.starRadius * 0.45, 0, Math.PI * 2);
    ctx.fill();
    // Orbit rings make the system read as a place with planets worth reaching.
    ctx.strokeStyle = 'rgba(157, 180, 212, 0.16)';
    ctx.lineWidth = 1;
    for (const planet of system.planets) {
      ctx.beginPath();
      ctx.arc(x, y, planet.orbit, 0, Math.PI * 2);
      ctx.stroke();
    }
    const labelColor = system.charted ? PALETTE.cyan : PALETTE.muted;
    text(system.name.toUpperCase(), x, y - system.starRadius - 14, 13, labelColor, 'center', '700');
    if (system.charted) text('CHARTED', x, y + system.starRadius + 22, 10, PALETTE.cyan, 'center', '700');
  }

  function drawPlanet(state, planet) {
    const x = planet.x - state.camera.x;
    const y = planet.y - state.camera.y;
    if (x < -90 || y < -90 || x > VIEW.width + 90 || y > VIEW.height + 90) return;
    const [base, dark, light] = planet.kind.colors;
    const halo = ctx.createRadialGradient(x, y, planet.radius * 0.4, x, y, planet.radius * 2.1);
    halo.addColorStop(0, `${base}44`);
    halo.addColorStop(1, `${base}00`);
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(x, y, planet.radius * 2.1, 0, Math.PI * 2);
    ctx.fill();
    if (planet.ring) {
      ctx.strokeStyle = 'rgba(230, 220, 190, 0.55)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y, planet.radius * 1.75, planet.radius * 0.5, -0.35, Math.PI, Math.PI * 2);
      ctx.stroke();
    }
    const body = ctx.createRadialGradient(
      x - planet.radius * 0.35, y - planet.radius * 0.35, planet.radius * 0.15,
      x, y, planet.radius * 1.05,
    );
    body.addColorStop(0, light);
    body.addColorStop(0.55, base);
    body.addColorStop(1, dark);
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.arc(x, y, planet.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.save();
    ctx.beginPath();
    ctx.arc(x, y, planet.radius, 0, Math.PI * 2);
    ctx.clip();
    if (planet.kind.gasGiant) {
      ctx.globalAlpha = 0.35;
      for (let band = -2; band <= 2; band++) {
        ctx.fillStyle = band % 2 === 0 ? dark : light;
        ctx.fillRect(x - planet.radius, y + band * planet.radius * 0.34 - 3, planet.radius * 2, 6);
      }
      ctx.globalAlpha = 1;
    } else {
      ctx.globalAlpha = 0.28;
      ctx.fillStyle = dark;
      for (let i = 0; i < 4; i++) {
        const cx = x + Math.sin(planet.bandSeed + i * 2.3) * planet.radius * 0.55;
        const cy = y + Math.cos(planet.bandSeed * 1.7 + i * 1.9) * planet.radius * 0.5;
        ctx.beginPath();
        ctx.arc(cx, cy, planet.radius * (0.14 + (i % 3) * 0.05), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    if (planet.ring) {
      ctx.strokeStyle = 'rgba(240, 230, 200, 0.75)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.ellipse(x, y, planet.radius * 1.75, planet.radius * 0.5, -0.35, 0, Math.PI);
      ctx.stroke();
    }
    const isTarget = state.scanning && state.scanTargetId === planet.id;
    if (planet.scanned) {
      ctx.strokeStyle = PALETTE.cyan;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, planet.radius + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.cyan;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(x + planet.radius * 0.45, y - planet.radius - 10);
      ctx.lineTo(x + planet.radius * 0.62, y - planet.radius - 3);
      ctx.lineTo(x + planet.radius * 0.95, y - planet.radius - 15);
      ctx.stroke();
    } else if (isTarget || planet.scanProgress > 0) {
      ctx.strokeStyle = 'rgba(95, 227, 224, 0.35)';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(x, y, planet.radius + 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.cyan;
      ctx.beginPath();
      ctx.arc(x, y, planet.radius + 11, -Math.PI / 2, -Math.PI / 2 + planet.scanProgress * Math.PI * 2);
      ctx.stroke();
      const ringPulse = planet.radius + 18 + ((state.scanPulse * 30) % 26);
      ctx.strokeStyle = 'rgba(95, 227, 224, 0.4)';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, ringPulse, 0, Math.PI * 2);
      ctx.stroke();
      text(`SCANNING ${Math.floor(planet.scanProgress * 100)}%`, x, y - planet.radius - 24, 12, PALETTE.cyan, 'center', '700');
    } else {
      // An unscanned planet advertises itself with a soft amber beacon.
      const beacon = 0.5 + 0.5 * Math.sin(state.pulse * 2.4 + planet.bandSeed);
      ctx.globalAlpha = 0.35 + beacon * 0.4;
      ctx.fillStyle = PALETTE.amber;
      ctx.beginPath();
      ctx.arc(x, y - planet.radius - 12, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }
    const shipDist = Math.hypot(state.ship.x - planet.x, state.ship.y - planet.y);
    if (shipDist < 520 || isTarget) {
      text(planet.name, x, y + planet.radius + 20, 12, planet.scanned ? PALETTE.cyan : PALETTE.text, 'center', '600');
      text(planet.kind.label, x, y + planet.radius + 36, 10, PALETTE.muted, 'center');
    }
  }

  function drawScanBeam(state) {
    if (!state.scanning || !state.scanTargetId) return;
    const planet = state.planets.find((p) => p.id === state.scanTargetId);
    if (!planet) return;
    const sx = state.ship.x - state.camera.x;
    const sy = state.ship.y - state.camera.y;
    const px = planet.x - state.camera.x;
    const py = planet.y - state.camera.y;
    ctx.strokeStyle = 'rgba(95, 227, 224, 0.75)';
    ctx.lineWidth = 2;
    ctx.setLineDash([3, 5]);
    ctx.beginPath();
    ctx.moveTo(sx, sy);
    ctx.lineTo(px, py);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  function drawShip(state) {
    const ship = state.ship;
    for (const puff of state.trail) {
      const x = puff.x - state.camera.x;
      const y = puff.y - state.camera.y;
      ctx.globalAlpha = Math.max(0, puff.life) * 0.35;
      ctx.fillStyle = '#7dd3fc';
      ctx.beginPath();
      ctx.arc(x, y, 3 + (1 - puff.life) * 5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    const x = ship.x - state.camera.x;
    const y = ship.y - state.camera.y;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(ship.angle);
    if (ship.thrusting) {
      const flame = 16 + Math.sin(state.pulse * 26) * 4 + ship.thrustLevel * 10;
      const gradient = ctx.createLinearGradient(-12, 0, -12 - flame, 0);
      gradient.addColorStop(0, '#fff7cc');
      gradient.addColorStop(0.4, '#ffb35c');
      gradient.addColorStop(1, 'rgba(255, 110, 60, 0)');
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(-11, -4.5);
      ctx.lineTo(-12 - flame, 0);
      ctx.lineTo(-11, 4.5);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = '#dbeafe';
    ctx.strokeStyle = '#5fe3e0';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(20, 0);
    ctx.lineTo(-6, -5);
    ctx.lineTo(-14, -13);
    ctx.lineTo(-10, 0);
    ctx.lineTo(-14, 13);
    ctx.lineTo(-6, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#2b7f8c';
    ctx.beginPath();
    ctx.arc(5, 0, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#e0fbff';
    ctx.beginPath();
    ctx.arc(6.4, -1.2, 1.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    text('SS VELA', x, y + 30, 10, 'rgba(219, 234, 254, 0.85)', 'center', '700');
  }

  // ------------------------------------------------------------------ HUD

  function drawStatusPanel(world) {
    const state = world.state;
    panel(HUD.status);
    text('VELA DRIFT — ATLAS SURVEY', HUD.status.x + 14, HUD.status.y + 26, 13, PALETTE.cyan, 'left', '800');
    text(`Systems charted  ${state.chartedCount}/${SYSTEMS.count}`, HUD.status.x + 14, HUD.status.y + 56, 19, PALETTE.text, 'left', '700');
    // Atlas progress pips: one per system, filled as each is charted.
    for (let i = 0; i < SYSTEMS.count; i++) {
      const px = HUD.status.x + 14 + i * 22;
      const py = HUD.status.y + 68;
      ctx.fillStyle = i < state.chartedCount ? PALETTE.cyan : 'rgba(255,255,255,0.12)';
      ctx.beginPath();
      ctx.arc(px + 6, py + 6, 6, 0, Math.PI * 2);
      ctx.fill();
    }
    text(`Score ${world.score().toLocaleString('en-US')}`, HUD.status.x + 14, HUD.status.y + 104, 15, PALETTE.amber, 'left', '700', FONT_MONO);
    text(`Time ${formatTime(state.time)}`, HUD.status.x + 168, HUD.status.y + 104, 15, PALETTE.muted, 'left', '600', FONT_MONO);
  }

  function resourceRow(label, value, color, y, icon) {
    const x = HUD.resources.x + 16;
    ctx.fillStyle = color;
    if (icon === 'circle') {
      ctx.beginPath();
      ctx.arc(x + 8, y - 6, 7, 0, Math.PI * 2);
      ctx.fill();
    } else if (icon === 'diamond') {
      ctx.beginPath();
      ctx.moveTo(x + 8, y - 14);
      ctx.lineTo(x + 16, y - 6);
      ctx.lineTo(x + 8, y + 2);
      ctx.lineTo(x, y - 6);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.fillRect(x + 1, y - 13, 14, 14);
    }
    text(label, x + 26, y, 15, PALETTE.muted, 'left', '600');
    text(String(value), HUD.resources.x + HUD.resources.w - 16, y, 22, color, 'right', '800', FONT_MONO);
  }

  function drawResourcesPanel(state) {
    panel(HUD.resources);
    text('SURVEY STORES', HUD.resources.x + 16, HUD.resources.y + 24, 12, PALETTE.cyan, 'left', '800');
    resourceRow('Helium-3', state.resources.he3, PALETTE.amber, HUD.resources.y + 50, 'circle');
    resourceRow('Alloys', state.resources.alloys, '#c9d6e8', HUD.resources.y + 78, 'diamond');
    resourceRow('Survey data', state.resources.data, PALETTE.cyan, HUD.resources.y + 106, 'square');
    const fuelFraction = state.fuel / state.maxFuel;
    const hullFraction = state.hull / state.maxHull;
    text('FUEL', HUD.resources.x + 16, HUD.resources.y + 128, 11, PALETTE.fuel, 'left', '700');
    bar(HUD.resources.x + 58, HUD.resources.y + 118, 170, 11, fuelFraction, PALETTE.fuel, fuelFraction < 0.18);
    text(`${Math.ceil(state.fuel)}/${state.maxFuel}`, HUD.resources.x + HUD.resources.w - 16, HUD.resources.y + 128, 12, PALETTE.text, 'right', '700', FONT_MONO);
    text('HULL', HUD.resources.x + 16, HUD.resources.y + 146, 11, PALETTE.hull, 'left', '700');
    bar(HUD.resources.x + 58, HUD.resources.y + 136, 170, 11, hullFraction, PALETTE.hull, hullFraction < 0.25);
    text(`${Math.ceil(state.hull)}/${state.maxHull}`, HUD.resources.x + HUD.resources.w - 16, HUD.resources.y + 146, 12, PALETTE.text, 'right', '700', FONT_MONO);
  }

  function drawLogPanel(state, logScroll) {
    panel(HUD.log);
    text('DISCOVERY LOG', HUD.log.x + 16, HUD.log.y + 24, 12, PALETTE.cyan, 'left', '800');
    text(`${state.discoveries.length} finds`, HUD.log.x + HUD.log.w - 16, HUD.log.y + 24, 12, PALETTE.amber, 'right', '700');
    ctx.strokeStyle = PALETTE.panelEdgeSoft;
    ctx.beginPath();
    ctx.moveTo(HUD.log.x + 12, HUD.log.y + 34);
    ctx.lineTo(HUD.log.x + HUD.log.w - 12, HUD.log.y + 34);
    ctx.stroke();
    const entries = state.log.slice().reverse();
    const start = Math.max(0, Math.min(logScroll, Math.max(0, entries.length - 1)));
    let y = HUD.log.y + 56;
    ctx.save();
    ctx.beginPath();
    ctx.rect(HUD.log.x + 8, HUD.log.y + 38, HUD.log.w - 16, HUD.log.h - 46);
    ctx.clip();
    for (let i = start; i < entries.length && y < HUD.log.y + HUD.log.h - 14; i++) {
      const entry = entries[i];
      const color = LOG_KIND_COLORS[entry.kind] ?? PALETTE.muted;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(HUD.log.x + 22, y - 4, 3.4, 0, Math.PI * 2);
      ctx.fill();
      text(entry.title, HUD.log.x + 34, y, 13.5, color, 'left', '700');
      text(formatTime(entry.time), HUD.log.x + HUD.log.w - 16, y, 11, PALETTE.faint, 'right', '400', FONT_MONO);
      ctx.font = `400 12px ${FONT}`;
      const lines = wrapText(ctx, entry.text, HUD.log.w - 52).slice(0, 2);
      y += 16;
      for (const line of lines) {
        text(line, HUD.log.x + 34, y, 12, PALETTE.muted);
        y += 15;
      }
      y += 8;
    }
    ctx.restore();
  }

  function drawUpgradesPanel(world) {
    const state = world.state;
    panel(HUD.upgrades);
    text('UPGRADES — KEYS 1 · 2 · 3', HUD.upgrades.x + 14, HUD.upgrades.y + 26, 12, PALETTE.cyan, 'left', '800');
    UPGRADES.forEach((track, index) => {
      const rect = upgradeRowRect(index);
      const cost = world.upgradeCost(index);
      const affordable = cost && state.resources[cost.resource] >= cost.amount;
      roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 7);
      ctx.fillStyle = affordable ? 'rgba(95, 227, 224, 0.10)' : 'rgba(255,255,255,0.03)';
      ctx.fill();
      ctx.strokeStyle = affordable ? PALETTE.cyanDim : PALETTE.panelEdgeSoft;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      text(`[${track.key}] ${track.name}`, rect.x + 10, rect.y + 19, 13.5, PALETTE.text, 'left', '700');
      for (let pip = 0; pip < track.maxLevel; pip++) {
        ctx.fillStyle = pip < state.upgrades[track.id] ? PALETTE.violet : 'rgba(255,255,255,0.14)';
        ctx.beginPath();
        ctx.arc(rect.x + 12 + pip * 15, rect.y + 35, 4.4, 0, Math.PI * 2);
        ctx.fill();
      }
      const costText = cost ? `${cost.amount} ${cost.resource === 'data' ? 'data' : 'alloys'}` : 'MAX';
      text(costText, rect.x + rect.w - 10, rect.y + 19, 13, affordable ? PALETTE.green : PALETTE.muted, 'right', '800', FONT_MONO);
      text(track.blurb, rect.x + 92, rect.y + 38, 10.5, PALETTE.muted);
    });
  }

  function drawMinimap(state) {
    panel(HUD.minimap);
    text('STAR CHART', HUD.minimap.x + 12, HUD.minimap.y + 20, 11, PALETTE.cyan, 'left', '800');
    const mx = HUD.minimap.x + 12;
    const my = HUD.minimap.y + 28;
    const mw = HUD.minimap.w - 24;
    const mh = HUD.minimap.h - 40;
    const sx = (wx) => mx + (wx / WORLD.width) * mw;
    const sy = (wy) => my + (wy / WORLD.height) * mh;
    ctx.fillStyle = 'rgba(5, 10, 22, 0.85)';
    ctx.fillRect(mx, my, mw, mh);
    for (const hazard of state.hazards) {
      ctx.fillStyle = hazard.kind === 'storm' ? 'rgba(255,123,114,0.30)' : 'rgba(210,180,130,0.25)';
      ctx.beginPath();
      ctx.arc(sx(hazard.x), sy(hazard.y), (hazard.radius / WORLD.width) * mw, 0, Math.PI * 2);
      ctx.fill();
    }
    const charted = state.systems.filter((s) => s.charted).sort((a, b) => a.chartOrder - b.chartOrder);
    if (charted.length > 1) {
      ctx.strokeStyle = PALETTE.chart;
      ctx.lineWidth = 1;
      ctx.beginPath();
      charted.forEach((system, i) => {
        if (i === 0) ctx.moveTo(sx(system.x), sy(system.y));
        else ctx.lineTo(sx(system.x), sy(system.y));
      });
      ctx.stroke();
    }
    for (const system of state.systems) {
      if (system.charted) {
        ctx.fillStyle = PALETTE.cyan;
        ctx.beginPath();
        ctx.arc(sx(system.x), sy(system.y), 3.2, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.strokeStyle = PALETTE.amber;
        ctx.lineWidth = 1.2;
        ctx.beginPath();
        ctx.arc(sx(system.x), sy(system.y), 3.2, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    for (const depot of state.depots) {
      ctx.fillStyle = PALETTE.amber;
      ctx.fillRect(sx(depot.x) - 2.5, sy(depot.y) - 2.5, 5, 5);
    }
    if (state.waypoint) {
      ctx.strokeStyle = PALETTE.waypoint;
      ctx.beginPath();
      ctx.moveTo(sx(state.waypoint.x) - 4, sy(state.waypoint.y));
      ctx.lineTo(sx(state.waypoint.x) + 4, sy(state.waypoint.y));
      ctx.moveTo(sx(state.waypoint.x), sy(state.waypoint.y) - 4);
      ctx.lineTo(sx(state.waypoint.x), sy(state.waypoint.y) + 4);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(238, 244, 255, 0.4)';
    ctx.strokeRect(sx(state.camera.x), sy(state.camera.y), (VIEW.width / WORLD.width) * mw, (VIEW.height / WORLD.height) * mh);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(sx(state.ship.x), sy(state.ship.y), 3, 0, Math.PI * 2);
    ctx.fill();
  }

  function promptText(world) {
    const state = world.state;
    if (state.scanning) {
      const target = state.planets.find((p) => p.id === state.scanTargetId);
      const pct = target ? Math.floor(target.scanProgress * 100) : 0;
      return `Scanning ${target ? target.name : ''}… ${pct}% — hold position`;
    }
    const scannable = world.nearestScannable();
    if (scannable) return `E / SCAN — scan ${scannable.name} (${scannable.kind.label})`;
    const { depot, dist } = world.nearestDepot();
    if (depot && dist <= 120) return `F — refuel at ${depot.name}`;
    if (state.fuel < 22) {
      const option = world.refuelOption();
      if (option === 'he3') return 'Fuel low — F burns 1 He-3 for +26 fuel';
      if (option === 'alloys') return 'Fuel low — F synthesizes fuel from 3 alloys';
      return 'Fuel critical — reach a depot (amber squares on the chart)';
    }
    if (state.waypoint) {
      const d = Math.round(Math.hypot(state.waypoint.x - state.ship.x, state.waypoint.y - state.ship.y));
      return `Course set — ${d} to waypoint · X clears · WASD overrides`;
    }
    const { planet, dist: planetDist } = world.nearestPlanet();
    if (planet && planetDist < 900 && !planet.scanned) return `Nearest world: ${planet.name} — click it to set a course`;
    return 'Click the chart to set a course · WASD / arrows to fly';
  }

  function drawPromptAndScanButton(world) {
    const state = world.state;
    panel(HUD.prompt);
    text(promptText(world), HUD.prompt.x + HUD.prompt.w / 2, HUD.prompt.y + 23, 14.5, PALETTE.text, 'center', '600');
    const scannable = world.nearestScannable();
    const active = state.scanning;
    roundedRect(ctx, HUD.scanButton.x, HUD.scanButton.y, HUD.scanButton.w, HUD.scanButton.h, 10);
    ctx.fillStyle = active ? 'rgba(95, 227, 224, 0.30)' : scannable ? 'rgba(95, 227, 224, 0.16)' : 'rgba(255,255,255,0.05)';
    ctx.fill();
    ctx.strokeStyle = active || scannable ? PALETTE.cyan : PALETTE.panelEdgeSoft;
    ctx.lineWidth = 2;
    ctx.stroke();
    const label = active ? 'SCANNING…' : scannable ? '◉  SCAN  [E]' : 'SCAN — NO TARGET';
    text(label, HUD.scanButton.x + HUD.scanButton.w / 2, HUD.scanButton.y + 31, 16, active || scannable ? PALETTE.cyan : PALETTE.faint, 'center', '800');
  }

  function drawWarning(state) {
    if (!state.hazardWarning) return;
    const danger = state.inHazard;
    roundedRect(ctx, HUD.warning.x, HUD.warning.y, HUD.warning.w, HUD.warning.h, 8);
    ctx.fillStyle = danger ? 'rgba(120, 24, 20, 0.88)' : 'rgba(90, 64, 10, 0.85)';
    ctx.fill();
    ctx.strokeStyle = danger ? PALETTE.red : PALETTE.amber;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    const blink = danger && Math.sin(state.pulse * 7) > 0.2;
    text(`⚠ ${state.hazardWarning}`, HUD.warning.x + HUD.warning.w / 2, HUD.warning.y + 25, 14.5, blink ? '#ffd7d4' : '#ffe9b0', 'center', '800');
  }

  function drawToast(state) {
    if (!state.toast) return;
    const rect = HUD.toast;
    const alpha = Math.min(1, state.toast.timer / 0.6);
    ctx.save();
    ctx.globalAlpha = alpha;
    roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 10);
    ctx.fillStyle = 'rgba(8, 20, 38, 0.94)';
    ctx.fill();
    ctx.strokeStyle = state.toast.kind === 'discovery' ? PALETTE.amber : PALETTE.cyan;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(state.toast.kind === 'discovery' ? '★ DISCOVERY' : state.toast.kind === 'upgrade' ? '⬆ UPGRADE' : '◉ SCAN COMPLETE',
      rect.x + 16, rect.y + 24, 11.5, state.toast.kind === 'discovery' ? PALETTE.amber : PALETTE.cyan, 'left', '800');
    text(state.toast.title, rect.x + 16, rect.y + 48, 16.5, PALETTE.text, 'left', '700');
    ctx.font = `400 13px ${FONT}`;
    const lines = wrapText(ctx, state.toast.text, rect.w - 32).slice(0, 2);
    lines.forEach((line, i) => text(line, rect.x + 16, rect.y + 68 + i * 16, 13, PALETTE.muted));
    ctx.restore();
  }

  // ------------------------------------------------------------------ screens

  function drawTitle(world, best) {
    const state = world.state;
    ctx.fillStyle = 'rgba(3, 6, 14, 0.42)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const rect = HUD.titlePanel;
    panel(rect, PALETTE.cyanDim);
    text('VELA DRIFT', rect.x + 36, rect.y + 84, 54, PALETTE.text, 'left', '800');
    text('A T L A S   S U R V E Y', rect.x + 38, rect.y + 118, 17, PALETTE.cyan, 'left', '700');
    ctx.font = `400 15px ${FONT}`;
    const intro = wrapText(ctx,
      `Pilot the survey ship SS Vela across an uncharted drift. Scan planets, gather helium-3, alloys and survey data, and chart all ${SYSTEMS.count} star systems to complete the atlas.`,
      rect.w - 72);
    intro.forEach((line, i) => text(line, rect.x + 36, rect.y + 152 + i * 21, 15, PALETTE.muted));
    const rows = [
      ['WASD / Arrows', 'Thrust (manual flight overrides the autopilot)'],
      ['Mouse click', 'Set a course waypoint on the star chart'],
      ['E or SCAN', 'Scan a nearby planet — hold in range to finish'],
      ['F', 'Refuel: depot, helium-3, or synthesized alloys'],
      ['1 · 2 · 3', 'Upgrade scanner, engine, hull + fuel tank'],
      ['X / P', 'Clear waypoint / pause'],
    ];
    let y = rect.y + 238;
    for (const [key, meaning] of rows) {
      text(key, rect.x + 36, y, 14.5, PALETTE.amber, 'left', '700', FONT_MONO);
      text(meaning, rect.x + 196, y, 14.5, PALETTE.text);
      y += 26;
    }
    y += 8;
    ctx.font = `400 14px ${FONT}`;
    const caution = wrapText(ctx,
      'Asteroid fields and solar storms eat your hull. Run out of fuel with no way to refuel and the survey is lost.',
      rect.w - 72);
    caution.forEach((line, i) => text(line, rect.x + 36, y + i * 20, 14, PALETTE.red));
    const button = HUD.titleButton;
    roundedRect(ctx, button.x, button.y, button.w, button.h, 10);
    ctx.fillStyle = 'rgba(95, 227, 224, 0.18)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 2;
    ctx.stroke();
    text('▶  BEGIN SURVEY', button.x + button.w / 2, button.y + 35, 19, PALETTE.cyan, 'center', '800');
    if (best > 0) text(`Best score ${best.toLocaleString('en-US')}`, button.x + button.w + 24, button.y + 35, 14, PALETTE.amber, 'left', '700');
    // A small legend on the open chart side so the first frame teaches the map.
    const legend = { x: 852, y: 560, w: 392, h: 132 };
    panel(legend);
    text('CHART LEGEND', legend.x + 16, legend.y + 26, 12, PALETTE.cyan, 'left', '800');
    text('Amber beacon — unscanned planet', legend.x + 16, legend.y + 52, 13, PALETTE.text);
    text('Cyan ring — scanned · dashed line — charted route', legend.x + 16, legend.y + 76, 13, PALETTE.text);
    text('Amber square — fuel depot · red swirl — solar storm', legend.x + 16, legend.y + 100, 13, PALETTE.text);
    void state;
  }

  function statGrid(world, x, y, w) {
    const state = world.state;
    const stats = [
      ['Systems charted', `${state.chartedCount}/${SYSTEMS.count}`],
      ['Planets scanned', String(state.planetsScanned)],
      ['Discoveries', String(state.discoveries.length)],
      ['Survey time', formatTime(state.time)],
      ['He-3 gathered', String(state.gathered.he3)],
      ['Alloys gathered', String(state.gathered.alloys)],
      ['Data gathered', String(state.gathered.data)],
      ['Hull remaining', `${Math.ceil(state.hull)}/${state.maxHull}`],
    ];
    const colW = w / 2;
    stats.forEach(([label, value], i) => {
      const cx = x + (i % 2) * colW;
      const cy = y + Math.floor(i / 2) * 30;
      text(label, cx, cy, 13.5, PALETTE.muted);
      text(value, cx + colW - 24, cy, 15, PALETTE.text, 'right', '700', FONT_MONO);
    });
    return y + Math.ceil(stats.length / 2) * 30;
  }

  function drawEndScreen(world, won, best) {
    const state = world.state;
    ctx.fillStyle = 'rgba(3, 6, 14, 0.62)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const rect = HUD.endPanel;
    // Near-opaque: the verdict panel must read cleanly over the HUD behind it.
    roundedRect(ctx, rect.x, rect.y, rect.w, rect.h, 12);
    ctx.fillStyle = 'rgba(6, 12, 24, 0.97)';
    ctx.fill();
    ctx.strokeStyle = won ? PALETTE.cyan : PALETTE.red;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(won ? '★ ATLAS COMPLETE' : 'SURVEY LOST', rect.x + rect.w / 2, rect.y + 58, 40, won ? PALETTE.cyan : PALETTE.red, 'center', '800');
    text(won ? 'Every system in the Vela Drift is charted.' : state.loseReason,
      rect.x + rect.w / 2, rect.y + 86, 15, PALETTE.muted, 'center');
    text(`SCORE  ${world.score().toLocaleString('en-US')}`, rect.x + rect.w / 2, rect.y + 124, 26, PALETTE.amber, 'center', '800', FONT_MONO);
    if (best > 0) text(`Best ${best.toLocaleString('en-US')}`, rect.x + rect.w / 2, rect.y + 146, 13, PALETTE.muted, 'center');
    const afterStats = statGrid(world, rect.x + 48, rect.y + 182, rect.w - 96);
    let y = afterStats + 22;
    text('DISCOVERIES IN THIS SURVEY', rect.x + 48, y, 12, PALETTE.cyan, 'left', '800');
    y += 22;
    if (state.discoveries.length === 0) {
      text('None — the drift kept its secrets this time.', rect.x + 48, y, 13.5, PALETTE.muted);
      y += 20;
    } else {
      for (const find of state.discoveries.slice(0, 4)) {
        text(`★ ${find.title}`, rect.x + 48, y, 14, PALETTE.amber, 'left', '700');
        text(find.planetName, rect.x + rect.w - 48, y, 13, PALETTE.muted, 'right');
        y += 20;
      }
      if (state.discoveries.length > 4) {
        text(`…and ${state.discoveries.length - 4} more in the log`, rect.x + 48, y, 12.5, PALETTE.muted);
        y += 19;
      }
    }
    y += 8;
    text('LAST LOG ENTRIES', rect.x + 48, y, 12, PALETTE.cyan, 'left', '800');
    y += 21;
    for (const entry of state.log.slice(-2)) {
      text(`${formatTime(entry.time)}  ${entry.title}`, rect.x + 48, y, 13, PALETTE.text, 'left', '600', FONT_MONO);
      y += 18;
    }
    const button = HUD.endButton;
    roundedRect(ctx, button.x, button.y, button.w, button.h, 10);
    ctx.fillStyle = 'rgba(95, 227, 224, 0.18)';
    ctx.fill();
    ctx.strokeStyle = PALETTE.cyan;
    ctx.lineWidth = 2;
    ctx.stroke();
    text('↻  NEW SURVEY  [R]', button.x + button.w / 2, button.y + 33, 18, PALETTE.cyan, 'center', '800');
  }

  function drawPaused() {
    ctx.fillStyle = 'rgba(3, 6, 14, 0.5)';
    ctx.fillRect(0, 0, VIEW.width, VIEW.height);
    const rect = { x: 490, y: 300, w: 300, h: 120 };
    panel(rect);
    text('PAUSED', rect.x + rect.w / 2, rect.y + 52, 26, PALETTE.text, 'center', '800');
    text('P or Esc to resume', rect.x + rect.w / 2, rect.y + 84, 14, PALETTE.muted, 'center');
  }

  function drawChart(world) {
    const state = world.state;
    drawBackdrop(state);
    drawChartLines(state);
    for (const depot of state.depots) drawDepot(state, depot);
    for (const hazard of state.hazards) drawHazard(state, hazard);
    for (const system of state.systems) drawStar(state, system);
    for (const planet of state.planets) drawPlanet(state, planet);
    drawWaypoint(state);
    drawScanBeam(state);
    drawShip(state);
  }

  function drawHud(world, ui, showToast = true) {
    drawStatusPanel(world);
    drawResourcesPanel(world.state);
    drawLogPanel(world.state, ui.logScroll);
    drawUpgradesPanel(world);
    drawMinimap(world.state);
    drawPromptAndScanButton(world);
    drawWarning(world.state);
    if (showToast) drawToast(world.state);
  }

  /** Paint one frame: the chart always, the HUD in play, and the screen's overlay on top. */
  function draw(world, screen, ui = { best: 0, logScroll: 0 }) {
    ctx.setTransform(view.ratio, 0, 0, view.ratio, 0, 0);
    ctx.fillStyle = '#02040a';
    ctx.fillRect(0, 0, window.innerWidth, window.innerHeight);
    ctx.setTransform(view.ratio * view.scale, 0, 0, view.ratio * view.scale, view.ratio * view.x, view.ratio * view.y);
    drawChart(world);
    if (screen === SCREEN_TITLE) {
      drawTitle(world, ui.best);
    } else if (screen === SCREEN_WIN) {
      drawHud(world, ui, false);
      drawEndScreen(world, true, ui.best);
    } else if (screen === SCREEN_OVER) {
      drawHud(world, ui, false);
      drawEndScreen(world, false, ui.best);
    } else {
      drawHud(world, ui);
      if (screen === SCREEN_PAUSED) drawPaused();
    }
  }

  return { draw, toLogical };
}
