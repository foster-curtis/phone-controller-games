// Steering (SPEC §12.6, §12.1 known issues): a screen stick plus a yaw becomes a world-space
// direction. Frozen at CTM3 (BUILD_PLAN §3): additive changes only.
// `chase` (the default, CTMR4-fix-2: SPEC §12.12 #47) goes with the camera locked behind the
// character: the yaw it reads is the character's own facing, up runs straight ahead, left and right
// turn the character at a rate that grows with the stick's angle, and down turns it round once.
// The C2 modes stay for `/camlab?steer=`: `live` reads the stick against the camera's yaw every
// frame (with a locked camera that would spin the character on the spot), `frozen` holds the basis
// while the stick is held and re-bases smoothly on release or after a large swing, `fixed` uses one
// world yaw (map north up, with a camera that doesn't turn). Steering only rotates
// the stick: its length is untouched (equal top speed stays the sim's job, decision #3). Pure TS: no
// DOM, three.js or game imports, so the host (keepers) and the monkey's phone both run it.

export type SteerMode = 'frozen' | 'live' | 'fixed' | 'chase';
export const STEER_MODES: readonly SteerMode[] = ['chase', 'live', 'frozen', 'fixed'];
/** The game's steering mode (user, 2026-12-23): the keepers' host wiring and the monkey's phone. */
export const DEFAULT_STEER_MODE: SteerMode = 'chase';

const DEG = Math.PI / 180;

/**
 * `chase` tuning, all of it (rates in rad/s, angles in rad off straight up). At 5.5 m/s a stick held
 * fully sideways turns on a ~2 m radius, so a 90° corner fits a 4 m path at full speed.
 */
export const CHASE_TURN = {
  /** Turn rate with the stick fully sideways (90°); it grows linearly with the stick's angle. */
  sideRate: 160 * DEG,
  /** Top turn rate, for sticks past sideways and the turn-round. */
  maxRate: 220 * DEG,
  /** A stick this close to straight up doesn't turn: a thumb is never exactly at 0°. */
  straightRad: 6 * DEG,
  /** Pulled back past this: one half turn, then straight on… */
  backEnterRad: 150 * DEG,
  /** …until the stick comes back inside this. */
  backLeaveRad: 120 * DEG,
  /** Facing and steering closer than this is wire rounding, not an outside turn. */
  syncRad: 1 * DEG,
  /** Facing jumping by more than this during a turn-round (a slide) ends it. */
  jumpRad: 20 * DEG,
} as const;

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

// Everything past `mode` and `holdMin` drives the debug modes (CTM3); `chase` is in `CHASE_TURN`. The
// lagging debug camera doesn't swing more than ~120° while the character runs (cameras.ts
// `LAG_FOLLOW.backpedalRad`), so in `frozen` a held stick never reaches `swingRad` by itself; only an
// outside swing (a slide, a snap) re-bases while held.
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
  /**
   * The yaw the stick is read against: forward = (sin, cos) on (x, z), as `FollowCam.yaw`. In
   * `chase` it is the heading the character runs along.
   */
  basis: number;
  held: boolean;
  /** Held, after a large swing: easing toward the camera yaw. */
  rebasing: boolean;
  /** `chase`: the yaw a pulled-back stick turns round to, or null while it isn't pulled back. */
  backGoal: number | null;
  /** `chase`: the turn-round has reached `backGoal` and runs straight on. */
  backDone: boolean;
  /** `chase`: the last turn's side (1 right, -1 left); a stick pulled exactly back keeps to it. */
  side: 1 | -1;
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
  return {
    basis: cfg.mode === 'fixed' ? cfg.fixedYaw : cameraYaw,
    held: false,
    rebasing: false,
    backGoal: null,
    backDone: false,
    side: 1,
  };
}

const ease = (from: number, to: number, rate: number, dt: number, maxRate = Infinity): number => {
  const t = Math.max(0, dt);
  const step = wrapAngle(to - from) * (1 - Math.exp(-rate * t));
  if (!Number.isFinite(maxRate)) return from + step;
  const cap = maxRate * t;
  return from + Math.max(-cap, Math.min(cap, step));
};

/** `chase` turn rate (rad/s, ≥ 0) for a stick `angle` off straight up. */
export function chaseTurnRate(angle: number): number {
  const t = CHASE_TURN;
  const past = Math.max(0, Math.abs(angle) - t.straightRad);
  return Math.min(t.maxRate, (t.sideRate * past) / (Math.PI / 2 - t.straightRad));
}

/**
 * One step of `chase`. It turns on from `facing` (where the character really faces) every step, so
 * whatever else turned the character (a slide, a dive, a new round, a reconnect) is picked up at
 * once and nothing builds up while it can't turn. Yaw falls when turning right.
 */
function chase(
  state: SteerState,
  stick: ScreenStick,
  held: boolean,
  facing: number,
  dt: number,
): SteerState {
  const t = CHASE_TURN;
  let { backGoal, backDone, side } = state;
  if (!held) return { basis: facing, held, rebasing: false, backGoal: null, backDone: false, side };
  const off = Math.abs(wrapAngle(facing - state.basis));
  let basis = off > t.syncRad ? facing : state.basis;
  const angle = Math.atan2(stick.x, -stick.y);
  const back = Math.abs(angle);
  if (backGoal === null ? back >= t.backEnterRad : back >= t.backLeaveRad) {
    if (backGoal === null) {
      if (Math.PI - back > 2 * DEG) side = angle > 0 ? 1 : -1;
      backGoal = wrapAngle(basis + Math.PI);
      backDone = false;
    } else if (off > t.jumpRad) backDone = true;
    if (!backDone) {
      // What is left of the half turn, always the same way round, so ±180° can't dither.
      const turn = 2 * Math.PI;
      const left = (((side * (basis - backGoal)) % turn) + turn) % turn;
      const step = t.maxRate * Math.max(0, dt);
      backDone = left <= step || left > 1.5 * Math.PI;
      basis = backDone ? backGoal : basis - side * step;
    }
  } else {
    backGoal = null;
    backDone = false;
    const rate = chaseTurnRate(angle);
    if (rate > 0) side = angle > 0 ? 1 : -1;
    basis -= side * rate * Math.max(0, dt);
  }
  return { basis: wrapAngle(basis), held, rebasing: false, backGoal, backDone, side };
}

/**
 * One frame of steering: the new state and the stick in world space. Pure. In `chase`, `cameraYaw`
 * is the character's facing (see `steerYaw`) and the world stick points along its new heading.
 */
export function steer(
  state: SteerState,
  stick: ScreenStick,
  cameraYaw: number,
  dt: number,
  cfg: SteerConfig = STEER_DEFAULTS,
): { state: SteerState; world: WorldStick } {
  const len = Math.hypot(stick.x, stick.y);
  const held = Number.isFinite(len) && len >= cfg.holdMin;
  if (cfg.mode === 'chase') {
    const next = chase(state, stick, held, cameraYaw, dt);
    const go = Number.isFinite(len) ? len : 0;
    return { state: next, world: basisToWorld({ x: 0, y: -go }, next.basis) };
  }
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
  return { state: { ...state, basis, held, rebasing }, world };
}

/**
 * The yaw `update` wants: the character's own facing in `chase` (the sim's, not the drawn one, so
 * the turn rate doesn't depend on the frame rate), else the camera's.
 */
export function steerYaw(steering: Steering, facing: number, cameraYaw: number): number {
  return steering.config.mode === 'chase' ? facing : cameraYaw;
}

/** A stateful wrapper for one player's stick (one per keeper on the host, one on the monkey's phone). */
export interface Steering {
  update(stick: ScreenStick, cameraYaw: number, dt: number): WorldStick;
  readonly state: Readonly<SteerState>;
  readonly config: Readonly<SteerConfig>;
  /** Back to this yaw (as `update` takes it), released (a new round, a camera snap). */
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
