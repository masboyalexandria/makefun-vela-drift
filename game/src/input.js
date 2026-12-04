// Keyboard and pointer input for the survey ship. Held keys give a thrust vector; one-shot
// presses (scan, refuel, upgrades, restart, pause) are queued as bit flags and taken once by
// the loop, so a press between two frames is never lost and never counted twice. Pointer
// presses are queued with their logical canvas position so the loop can tell a HUD button
// from a click on the star chart (which sets a waypoint).

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_SCAN = 4;
export const ACTION_REFUEL = 8;
export const ACTION_RESTART = 16;
export const ACTION_CLEAR_WAYPOINT = 32;
export const ACTION_UPGRADE_1 = 64;
export const ACTION_UPGRADE_2 = 128;
export const ACTION_UPGRADE_3 = 256;

const LEFT = new Set(['ArrowLeft', 'KeyA']);
const RIGHT = new Set(['ArrowRight', 'KeyD']);
const UP = new Set(['ArrowUp', 'KeyW']);
const DOWN = new Set(['ArrowDown', 'KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);

/**
 * Wire input on the canvas. `toLogical(clientX, clientY)` converts a pointer position to
 * logical canvas coordinates (the renderer owns the scale), so clicks land where they look.
 */
export function createInput(target, toLogical) {
  const held = { left: false, right: false, up: false, down: false };
  let actions = 0;
  const clicks = [];
  let wheelDelta = 0;

  window.addEventListener('keydown', (event) => {
    if (LEFT.has(event.code)) held.left = true;
    else if (RIGHT.has(event.code)) held.right = true;
    else if (UP.has(event.code)) held.up = true;
    else if (DOWN.has(event.code)) held.down = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (event.code === 'KeyE') {
      if (!event.repeat) actions |= ACTION_SCAN;
    } else if (event.code === 'KeyF') {
      if (!event.repeat) actions |= ACTION_REFUEL;
    } else if (event.code === 'KeyR') {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (event.code === 'KeyX') {
      if (!event.repeat) actions |= ACTION_CLEAR_WAYPOINT;
    } else if (event.code === 'Digit1') {
      if (!event.repeat) actions |= ACTION_UPGRADE_1;
    } else if (event.code === 'Digit2') {
      if (!event.repeat) actions |= ACTION_UPGRADE_2;
    } else if (event.code === 'Digit3') {
      if (!event.repeat) actions |= ACTION_UPGRADE_3;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT.has(event.code)) held.left = false;
    else if (RIGHT.has(event.code)) held.right = false;
    else if (UP.has(event.code)) held.up = false;
    else if (DOWN.has(event.code)) held.down = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    held.left = false;
    held.right = false;
    held.up = false;
    held.down = false;
  });
  target.addEventListener('pointerdown', (event) => {
    const point = toLogical(event.clientX, event.clientY);
    clicks.push(point);
  });
  target.addEventListener('wheel', (event) => {
    wheelDelta += event.deltaY;
    event.preventDefault();
  }, { passive: false });

  return {
    /** The manual thrust vector: mx/my in [-1, 1], manual true while any thrust key is held. */
    control() {
      const mx = (held.right ? 1 : 0) - (held.left ? 1 : 0);
      const my = (held.down ? 1 : 0) - (held.up ? 1 : 0);
      return { mx, my, manual: mx !== 0 || my !== 0 };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
    /** Pointer presses since the last call, in logical canvas coordinates. */
    takeClicks() {
      return clicks.splice(0, clicks.length);
    },
    /** Accumulated wheel movement since the last call (for scrolling the log). */
    takeWheel() {
      const taken = wheelDelta;
      wheelDelta = 0;
      return taken;
    },
  };
}
