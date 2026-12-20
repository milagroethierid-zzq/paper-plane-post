// Keyboard and mouse controls. Keys: W/S or Up/Down pitch, A/D or Left/Right bank,
// Shift boost, Space air brake. Mouse: hold the left button and drag to steer like a stick,
// hold the right button to boost. Menu keys are passed on as one-shot presses.

import { clamp } from './math3d.js';

const HELD = {
  pitchUp: ['KeyW', 'ArrowUp'],
  pitchDown: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  boost: ['ShiftLeft', 'ShiftRight'],
  brake: ['Space'],
};

export function createControls(target) {
  const down = new Set();
  const pressed = [];
  const stick = { active: false, ox: 0, oy: 0, x: 0, y: 0 };
  let mouseBoost = false;
  let invertPitch = false;

  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
    if (!e.repeat) pressed.push(e.code);
    down.add(e.code);
  });
  window.addEventListener('keyup', (e) => down.delete(e.code));
  window.addEventListener('blur', () => down.clear());

  target.addEventListener('contextmenu', (e) => e.preventDefault());
  target.addEventListener('mousedown', (e) => {
    if (e.button === 0) {
      stick.active = true;
      stick.ox = stick.x = e.clientX;
      stick.oy = stick.y = e.clientY;
      pressed.push('MouseLeft');
    } else if (e.button === 2) mouseBoost = true;
  });
  window.addEventListener('mousemove', (e) => {
    stick.x = e.clientX;
    stick.y = e.clientY;
  });
  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) stick.active = false;
    else if (e.button === 2) mouseBoost = false;
  });

  const any = (codes) => codes.some((c) => down.has(c));

  return {
    stick,

    toggleInvert() {
      invertPitch = !invertPitch;
      return invertPitch;
    },

    get inverted() {
      return invertPitch;
    },

    /** One-shot presses since the last call (key codes, plus 'MouseLeft'). */
    takePresses() {
      return pressed.splice(0, pressed.length);
    },

    /** The flying input this frame: { pitch, turn, boost, brake, fromMouse }. */
    read() {
      let pitch = (any(HELD.pitchUp) ? 1 : 0) - (any(HELD.pitchDown) ? 1 : 0);
      let turn = (any(HELD.right) ? 1 : 0) - (any(HELD.left) ? 1 : 0);
      let fromMouse = false;
      if (stick.active) {
        const dx = (stick.x - stick.ox) / 110;
        const dy = (stick.y - stick.oy) / 110;
        if (Math.abs(dx) > 0.05 || Math.abs(dy) > 0.05) fromMouse = true;
        turn = clamp(turn + dx, -1, 1);
        // Drag up (towards the top of the screen) to climb.
        pitch = clamp(pitch - dy, -1, 1);
      }
      if (invertPitch) pitch = -pitch;
      return { pitch, turn, boost: any(HELD.boost) || mouseBoost, brake: any(HELD.brake), fromMouse };
    },

    clear() {
      down.clear();
      stick.active = false;
      mouseBoost = false;
      pressed.length = 0;
    },
  };
}
