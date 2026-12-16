// Sim types (SPEC §6.4, §6.5 slides, §6.8, §6.9, §12.3). Frozen at CTMR0 (BUILD_PLAN §3): additive
// changes only; `SimEvent` is append-only. `SimState` is self-contained: every bit of sim state
// (button edges, slides, the phase, the round clock) lives here, so `restoreSim(map, state)` resumes
// a sim exactly where it was. That is what the monkey's prediction does on every snapshot (§12.5). Plain
// TS: no DOM, renderer or net imports (SPEC §5).
import type { Vec2 } from './geom';
import type { ZooMap } from './map';

/** One body's input for one tick (input state, PLATFORM §2). */
export interface StickInput {
  /** World-space stick, length ≤ 1 (longer is clamped: equal top speed, #3). x east, z south. */
  x: number;
  z: number;
  /** DIVE (keepers only; the monkey has no button, #68). Held state; the sim reacts to the edge. */
  button: boolean;
}

/**
 * Inputs for one tick: the monkey, then one per keeper (sim keeper index = array index). v1 has
 * one monkey; nothing else assumes a count (§9 "6+ active players").
 */
export interface Inputs {
  monkey: StickInput;
  keepers: StickInput[];
}

/** Who drives a body (§9 "2-player support"): a phone, a bot, or nobody (a disconnected keeper). */
export type InputSourceKind = 'human' | 'bot' | 'idle';

export interface InputSource {
  readonly kind: InputSourceKind;
  /** This tick's input. Bots read the state; humans return their latest phone input; idle, IDLE. */
  read(state: Readonly<SimState>): StickInput;
}

export type MoveKind = 'slide';

/** A committed slide (§6.5): no steering until the landing. Ticks are absolute sim ticks. */
export interface Move {
  kind: MoveKind;
  id: string;
  from: Vec2;
  to: Vec2;
  start: number;
  end: number;
}

export interface MonkeyState {
  pos: Vec2;
  /** Actual velocity last tick (m/s), for animation. */
  vel: Vec2;
  /** Commanded velocity (accelerates toward the stick). */
  cmd: Vec2;
  facing: number;
  /** The slide in progress, or null. */
  move: Move | null;
  /** The button as held last tick (press edges; the monkey has none in v1, §9 banana peel). */
  prevButton: boolean;
  distance: number;
}

/** `slide`: on a slide (keepers slide too, §6.5); `slide` holds it. */
export type KeeperMode = 'run' | 'dive' | 'down' | 'slide';

export interface KeeperState {
  pos: Vec2;
  vel: Vec2;
  cmd: Vec2;
  facing: number;
  mode: KeeperMode;
  modeStart: number;
  /** Dive: end of the swing. Down: when the keeper can run again. */
  modeEnd: number;
  diveDir: Vec2;
  /** The slide in progress while `mode` is `slide`, else null. */
  slide: Move | null;
  /** DIVE as held last tick (press edges). */
  prevButton: boolean;
  /**
   * This dive's closest gap so far between the net's catch circle and the monkey's body during the
   * catch window (meters, ≥ 0), or -1 until the window opens; feeds `miss.netDistance` (CTM1).
   * Window ticks blocked by a ledge or a slide don't count (CTMR2, decision #82).
   */
  diveGap: number;
  dives: number;
  misses: number;
  distance: number;
}

/**
 * The sim's own phase (§12.3). `headStart`: the round clock is stopped and the keepers stand frozen
 * on the plaza (stick inert, no dive, §6.2 step 5) while the monkey runs; `chase`: the clock runs; `frozen`: an ending happened (`outcome`), every input
 * is ignored. Pauses, intros and results belong to the round machine, which simply stops stepping.
 */
export type SimPhase = 'headStart' | 'chase' | 'frozen';

export type SimOutcome = 'caught' | 'timeUp';

/** The scaffold renderer's combined phase: `caught`/`timeup` = frozen with that outcome. */
export type Phase = 'chase' | 'caught' | 'timeup';

/** The closest missed dive of the round (§6.11 "Sam missed by 0.4 m"). */
export interface NearMiss {
  keeper: number;
  /** Net catch circle to the monkey's body, meters (the miss event's `netDistance`). */
  distance: number;
  tick: number;
}

/**
 * Round stats the sim records itself (§6.11), beside the per-body counters in `MonkeyState`
 * (distance) and `KeeperState` (distance, dives, misses).
 */
export interface SimStats {
  /** Chase ticks each keeper was the nearest keeper to the monkey ("closest for longest"). */
  nearestTicks: number[];
  /** The miss whose net came nearest the monkey, or null with no misses. */
  nearMiss: NearMiss | null;
}

export interface SimState {
  tick: number;
  /** Combined phase the scaffold renderer reads; kept in step with `simPhase` and `outcome`. */
  phase: Phase;
  simPhase: SimPhase;
  outcome: SimOutcome | null;
  /** Tick the round clock started ("GO!"); the clock runs `roundTicks` from there. */
  chaseStartTick: number;
  roundTicks: number;
  /** Tick of the ending, or -1. */
  endTick: number;
  /** Keeper index that made the catch, or -1. */
  caughtBy: number;
  /** Where the net came down. */
  netPos: Vec2 | null;
  monkey: MonkeyState;
  keepers: KeeperState[];
  /** §6.11 stats beyond the per-body counters (CTM1). */
  stats: SimStats;
}

/** What happened in a tick, for sound, stats and presentation (§6.11, §6.16). Append-only. */
export type SimEvent =
  | { type: 'diveStart'; tick: number; keeper: number; dir: Vec2 }
  | { type: 'catch'; tick: number; keeper: number; at: Vec2 }
  /** A dive's swing ended with no catch. `netDistance`: closest gap between the net's catch circle
   * and the monkey's body during the swing, meters, ≥ 0 (the "missed by 0.4 m" stat). `blocked`
   * (CTMR2, additive): on every catch-window tick a ledge lay between the net's center and the
   * monkey, or the monkey was on a slide, so the near-miss stat skips this dive (decision #82). */
  | { type: 'miss'; tick: number; keeper: number; netDistance: number; blocked?: boolean }
  | { type: 'timeUp'; tick: number }
  /** "GO!" (§6.2 step 6): `startChase()` ends the head start and starts the round clock. */
  | { type: 'go'; tick: number }
  /** A body started or finished a slide. `body`: -1 the monkey, else the keeper index. */
  | { type: 'slideStart'; tick: number; body: number; id: string }
  | { type: 'slideEnd'; tick: number; body: number; id: string };

export interface Sim {
  readonly map: ZooMap;
  readonly state: SimState;
  /** One fixed step. Returns this tick's events (CTM1 emits them; empty before). */
  step(inputs: Inputs): readonly SimEvent[];
  /** Whether the net could take the monkey this tick (never while it is on a slide, §6.5). */
  monkeyCatchable(): boolean;
  /** Debug (`?catch=1`): the nearest keeper nets the monkey on the spot. */
  forceCatch(): void;
  /**
   * "GO!" (§6.2 step 6, the round machine's `startChase` effect): ends the head start and starts
   * the round clock (`headStart → chase`). Returns the `go` event; a no-op ([]) in any other phase.
   */
  startChase(): readonly SimEvent[];
  /**
   * Puts a keeper `down` for `seconds` (no movement, no dive; then they run again): the missed
   * dive's get-up, and the generic state a v2 banana peel reuses (§9). Cancels a dive in progress
   * without counting a miss.
   */
  knockDown(keeper: number, seconds: number): void;
}

/**
 * Resumes a sim from a state (a snapshot or the monkey's reconciled state): the same map plus
 * `state` give the same future as the sim that produced it. The state is copied.
 */
export type RestoreSim = (map: ZooMap, state: SimState) => Sim;
