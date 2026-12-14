// Camera-relative steering (SPEC §12.6, §12.1 known issues): a screen stick plus the camera's yaw
// becomes a world-space direction. Frozen at CTM3 (BUILD_PLAN §3): additive changes only.
// `live` (the default, chosen at C2: SPEC §12.6, decision log §12.12) reads the stick against the
// camera's yaw every frame. `frozen` holds the basis while the stick is held and re-bases smoothly on
// release or after a large swing; `fixed` uses one world yaw (map north up, with a camera that doesn't
// turn). Both stay as debug modes (`/camlab?steer=`). Steering only rotates
// the stick: its length is untouched (equal top speed stays the sim's job, decision #3). Pure TS: no
// DOM, three.js or game imports, so the host (keepers) and the monkey's phone both run it.

export type SteerMode = 'frozen' | 'live' | 'fixed';
export const STEER_MODES: readonly SteerMode[] = ['frozen', 'live', 'fixed'];
/** The game's steering mode (C2, 2026-12-14): what the keepers' host wiring and the monkey's phone use. */
export const DEFAULT_STEER_MODE: SteerMode = 'live';

/** A screen stick: x right, y **down** (the joystick's and the wire tuple's convention), length ≤ 1. */
export interface ScreenStick {
  x: number;
  y: number;
}

/** A world-space direction on the ground: x east, z south (the sim's frame). */
export interface WorldStick {
  x: number;
  z: number;
}

export interface SteerConfig {
  mode: SteerMode;
  /** `fixed` mode's basis yaw (π: the camera looks north, so "up" is north on the map). */
  fixedYaw: number;
  /** Stick length at or above which the stick counts as held (the joystick's dead zone). */
  holdMin: number;
  /** Released: the basis eases to the camera yaw at this rate (1/s, exponential). */
  releaseRate: number;
  /** Held: a camera swing larger than this (radians) from the frozen basis starts a re-base. */
  swingRad: number;
  /** Held, re-basing after a large swing: ease rate toward the camera yaw (1/s)… */
  swingRate: number;
  /** …capped at this turn speed (rad/s), so the character never whips round. */
  swingMaxRate: number;
  /** A re-base ends (the basis freezes again) once within this of the camera yaw (radians). */
  settleRad: number;
}

// Tuning (CTM3; `live` chosen at C2, the rest drives the `frozen` debug mode). The follow cameras don't swing more than ~120° while the
// character runs (cameras.ts `backpedalRad`), so a held stick never reaches `swingRad` by itself;
// only an outside swing (a climb, a swing, a snap) re-bases while held.
export const STEER_DEFAULTS: SteerConfig = {
  mode: DEFAULT_STEER_MODE,
  fixedYaw: Math.PI,
  holdMin: 0.12,
  releaseRate: 8,
  swingRad: (150 * Math.PI) / 180,
  swingRate: 1.5,
  swingMaxRate: (120 * Math.PI) / 180,
  settleRad: (3 * Math.PI) / 180,
};

export interface SteerState {
  /** The yaw the stick is read against: forward = (sin, cos) on (x, z), as `FollowCam.yaw`. */
  basis: number;
  held: boolean;
  /** Held, after a large swing: easing toward the camera yaw. */
  rebasing: boolean;
}

/** Wraps an angle to (−π, π]. */
export function wrapAngle(a: number): number {
  const t = (a + Math.PI) % (2 * Math.PI);
  return (t <= 0 ? t + 2 * Math.PI : t) - Math.PI;
}

/** A screen stick read against `yaw` → world. "Up" (y < 0) is along the yaw's forward. */
export function basisToWorld(stick: ScreenStick, yaw: number): WorldStick {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  const up = -stick.y;
  // Right of a camera looking along f (y up) is (−f.z, f.x).
  const x = fx * up - fz * stick.x;
  const z = fz * up + fx * stick.x;
  // `+ 0` folds −0 into 0 so a zero stick is exactly { 0, 0 }.
  return { x: x + 0, z: z + 0 };
}

export function initialSteer(cameraYaw: number, cfg: SteerConfig = STEER_DEFAULTS): SteerState {
  return { basis: cfg.mode === 'fixed' ? cfg.fixedYaw : cameraYaw, held: false, rebasing: false };
}

const ease = (from: number, to: number, rate: number, dt: number, maxRate = Infinity): number => {
  const t = Math.max(0, dt);
  const step = wrapAngle(to - from) * (1 - Math.exp(-rate * t));
  if (!Number.isFinite(maxRate)) return from + step;
  const cap = maxRate * t;
  return from + Math.max(-cap, Math.min(cap, step));
};

/** One frame of steering: the new state and the stick in world space. Pure. */
export function steer(
  state: SteerState,
  stick: ScreenStick,
  cameraYaw: number,
  dt: number,
  cfg: SteerConfig = STEER_DEFAULTS,
): { state: SteerState; world: WorldStick } {
  const len = Math.hypot(stick.x, stick.y);
  const held = Number.isFinite(len) && len >= cfg.holdMin;
  let { basis, rebasing } = state;
  if (cfg.mode === 'fixed') {
    basis = cfg.fixedYaw;
    rebasing = false;
  } else if (cfg.mode === 'live') {
    basis = cameraYaw;
    rebasing = false;
  } else if (!held) {
    basis = ease(basis, cameraYaw, cfg.releaseRate, dt);
    rebasing = false;
  } else {
    if (!rebasing && Math.abs(wrapAngle(cameraYaw - basis)) > cfg.swingRad) rebasing = true;
    if (rebasing) {
      basis = ease(basis, cameraYaw, cfg.swingRate, dt, cfg.swingMaxRate);
      if (Math.abs(wrapAngle(cameraYaw - basis)) < cfg.settleRad) rebasing = false;
    }
  }
  basis = wrapAngle(basis);
  // Below `holdMin` the stick still turns (the sim's own dead zone decides); NaN reads as zero.
  const world = Number.isFinite(len) && len > 0 ? basisToWorld(stick, basis) : { x: 0, z: 0 };
  return { state: { basis, held, rebasing }, world };
}

/** A stateful wrapper for one player's stick (one per keeper on the host, one on the monkey's phone). */
export interface Steering {
  update(stick: ScreenStick, cameraYaw: number, dt: number): WorldStick;
  readonly state: Readonly<SteerState>;
  readonly config: Readonly<SteerConfig>;
  /** Back to the camera yaw, released (a new round, a camera snap). */
  reset(cameraYaw: number): void;
}

export function createSteering(cameraYaw: number, overrides: Partial<SteerConfig> = {}): Steering {
  const cfg: SteerConfig = { ...STEER_DEFAULTS, ...overrides };
  let state = initialSteer(cameraYaw, cfg);
  return {
    update(stick, yaw, dt) {
      const r = steer(state, stick, yaw, dt, cfg);
      state = r.state;
      return r.world;
    },
    get state() {
      return state;
    },
    config: cfg,
    reset(yaw) {
      state = initialSteer(yaw, cfg);
    },
  };
}
