// Camera lab input (BUILD_PLAN CTM3; SPEC §6.12 couch controls, §6.13 monkey screen): keyboard and
// gamepad for the TV view, the controller-kit floating joystick and a CLIMB button for the phone
// view. Every source gives a screen stick (x right, y down, length ≤ 1) plus one button.
import { STICK_SCALE, createJoystick } from '@pcg/controller-kit';
import type { ScreenStick } from '../shared/input/steering';

export interface LabInput {
  stick(): ScreenStick;
  button(): boolean;
  destroy(): void;
}

const KEYS = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight'],
  button: ['Space', 'Enter', 'KeyJ'],
} as const;
const PAD_DEADZONE = 0.15;

/** Keyboard (WASD / arrows, Space) and the first gamepad (left stick, A). */
export function createKeyboardPadInput(target: Window = window): LabInput {
  const down = new Set<string>();
  const onDown = (e: KeyboardEvent) => {
    down.add(e.code);
    if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
  };
  const onUp = (e: KeyboardEvent) => down.delete(e.code);
  const onBlur = () => down.clear();
  target.addEventListener('keydown', onDown);
  target.addEventListener('keyup', onUp);
  target.addEventListener('blur', onBlur);
  const any = (codes: readonly string[]) => codes.some((c) => down.has(c));
  const pad = () => target.navigator.getGamepads?.().find((p) => p?.connected) ?? null;
  return {
    stick() {
      let x = (any(KEYS.right) ? 1 : 0) - (any(KEYS.left) ? 1 : 0);
      let y = (any(KEYS.down) ? 1 : 0) - (any(KEYS.up) ? 1 : 0);
      const p = pad();
      if (p && x === 0 && y === 0) {
        const px = p.axes[0] ?? 0;
        const py = p.axes[1] ?? 0;
        if (Math.hypot(px, py) >= PAD_DEADZONE) {
          x = px;
          y = py;
        }
      }
      const len = Math.hypot(x, y);
      return len > 1 ? { x: x / len, y: y / len } : { x, y };
    },
    button: () => any(KEYS.button) || Boolean(pad()?.buttons[0]?.pressed),
    destroy() {
      target.removeEventListener('keydown', onDown);
      target.removeEventListener('keyup', onUp);
      target.removeEventListener('blur', onBlur);
    },
  };
}

/** The monkey's phone controls: a floating joystick in `stickZone`, a hold button `button`. */
export function createTouchInput(stickZone: HTMLElement, button: HTMLElement): LabInput {
  let held = false;
  const joy = createJoystick(stickZone, { onChange: () => {} });
  const press = (on: boolean) => (e: PointerEvent) => {
    held = on;
    button.classList.toggle('pressed', on);
    e.preventDefault();
  };
  const onDown = press(true);
  const onUp = press(false);
  button.addEventListener('pointerdown', onDown);
  button.addEventListener('pointerup', onUp);
  button.addEventListener('pointercancel', onUp);
  button.addEventListener('pointerleave', onUp);
  return {
    stick() {
      const [x, y] = joy.value();
      return { x: x / STICK_SCALE, y: y / STICK_SCALE };
    },
    button: () => held,
    destroy() {
      joy.destroy();
      button.removeEventListener('pointerdown', onDown);
      button.removeEventListener('pointerup', onUp);
      button.removeEventListener('pointercancel', onUp);
      button.removeEventListener('pointerleave', onUp);
    },
  };
}

/** Both sources at once: whichever is in use wins (the phone view also takes the keyboard). */
export function mergeInputs(a: LabInput, b: LabInput): LabInput {
  return {
    stick() {
      const s = a.stick();
      return s.x !== 0 || s.y !== 0 ? s : b.stick();
    },
    button: () => a.button() || b.button(),
    destroy() {
      a.destroy();
      b.destroy();
    },
  };
}
