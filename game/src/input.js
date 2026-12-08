// Keyboard + mouse input. Keys drive the controlled player; a click on the
// pitch passes toward that point (or to the teammate standing there).
// Actions are edge-triggered: takeActions() returns what was pressed since
// the last call, so a tap shoots once and a held key keeps moving.
export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;
export const ACTION_SWITCH = 16;

const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'sprint', ShiftRight: 'sprint',
};

export function createInput(canvas) {
  const held = new Set();
  let actions = 0;
  let passPoint = null;
  let passKeyQueued = false;
  let shootQueued = false;

  function keyDown(e) {
    if (e.repeat) return;
    const dir = KEYMAP[e.code];
    if (dir) {
      held.add(dir);
      e.preventDefault();
      return;
    }
    if (e.code === 'Space' || e.code === 'KeyJ') { shootQueued = true; e.preventDefault(); }
    if (e.code === 'KeyK' || e.code === 'KeyX') { passKeyQueued = true; }
    if (e.code === 'Enter') actions |= ACTION_CONFIRM;
    if (e.code === 'KeyP') actions |= ACTION_PAUSE;
    if (e.code === 'KeyR') actions |= ACTION_RESTART;
    if (e.code === 'KeyM') actions |= ACTION_MUTE;
    if (e.code === 'KeyQ') actions |= ACTION_SWITCH;
  }
  function keyUp(e) {
    const dir = KEYMAP[e.code];
    if (dir) held.delete(dir);
  }
  function mouseDown(e) {
    const rect = canvas.getBoundingClientRect();
    passPoint = {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  window.addEventListener('keydown', keyDown);
  window.addEventListener('keyup', keyUp);
  canvas.addEventListener('mousedown', mouseDown);

  function direction() {
    return {
      dx: (held.has('right') ? 1 : 0) - (held.has('left') ? 1 : 0),
      dy: (held.has('down') ? 1 : 0) - (held.has('up') ? 1 : 0),
      sprint: held.has('sprint'),
    };
  }

  /** The one-shot actions queued since the last call, plus pass/shoot/tackle. */
  function takeControl() {
    const d = direction();
    const control = {
      dx: d.dx, dy: d.dy, sprint: d.sprint,
      pass: passPoint, passKey: passKeyQueued,
      // J shoots when the controlled player has the ball and tackles when
      // the other team has it; the world ignores the half that cannot apply.
      shoot: shootQueued, tackle: shootQueued,
    };
    passPoint = null;
    passKeyQueued = false;
    shootQueued = false;
    return control;
  }

  function takeActions() {
    const a = actions;
    actions = 0;
    return a;
  }

  return { direction, takeControl, takeActions };
}
