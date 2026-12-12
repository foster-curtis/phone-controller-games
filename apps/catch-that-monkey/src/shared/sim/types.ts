// Sim types (SPEC §6.4, §6.8, §6.9, §12.3). Frozen at CTM0 (BUILD_PLAN §3): additive changes only;
// `SimEvent` is append-only. `SimState` is self-contained: every bit of sim state (button edges, the
// door, the phase, the round clock) lives here, so `restoreSim(map, layout, state)` resumes a sim
// exactly where it was. That is what the monkey's prediction does on every snapshot (§12.5). Plain
// TS: no DOM, renderer or net imports (SPEC §5).
import type { Vec2 } from './geom';
import type { Layout, ZooMap } from './map';

/** One body's input for one tick (input state, PLATFORM §2). */
export interface StickInput {
  /** World-space stick, length ≤ 1 (longer is clamped: equal top speed, #3). x east, z south. */
  x: number;
  z: number;
  /** CLIMB for the monkey, DIVE for a keeper. Held state; the sim reacts to the press edge. */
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

export type MoveKind = 'gate' | 'vine';

/** A committed climb or swing (§6.8). Ticks are absolute sim ticks. */
export interface Move {
  kind: MoveKind;
  id: string;
  from: Vec2;
  to: Vec2;
  start: number;
  end: number;
}

export interface ClimbTarget {
  kind: MoveKind;
  id: string;
  to: Vec2;
}

export interface MonkeyState {
  pos: Vec2;
  /** Actual velocity last tick (m/s), for animation. */
  vel: Vec2;
  /** Commanded velocity (accelerates toward the stick). */
  cmd: Vec2;
  facing: number;
  move: Move | null;
  cooldownEnd: number;
  /** What CLIMB would do right now (lit button), ignoring the cooldown. */
  reach: ClimbTarget | null;
  /** CLIMB as held last tick (press edges). */
  prevButton: boolean;
  gatesClimbed: number;
  vinesSwung: number;
  distance: number;
}

export type KeeperMode = 'run' | 'dive' | 'down';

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
  /** DIVE as held last tick (press edges). */
  prevButton: boolean;
  /**
   * This dive's closest gap so far between the net's catch circle and the monkey's body during the
   * catch window (meters, ≥ 0), or -1 until the window opens; feeds `miss.netDistance` (CTM1).
   */
  diveGap: number;
  dives: number;
  misses: number;
  distance: number;
}

/**
 * The sim's own phase (§12.3). `headStart`: the round clock is stopped and the keepers are locked
 * in the enclosure; `chase`: the clock runs; `frozen`: an ending happened (`outcome`), every input
 * is ignored. Pauses, intros and results belong to the round machine, which simply stops stepping.
 */
export type SimPhase = 'headStart' | 'chase' | 'frozen';

export type SimOutcome = 'caught' | 'timeUp';

/** The enclosure door (§6.2): locked through the head start, open from the gate-open beat on. */
export type DoorState = 'locked' | 'open';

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
 * (distance, gates climbed, vines swung) and `KeeperState` (distance, dives, misses).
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
  door: DoorState;
  /** Tick the round clock started (the door opened); the clock runs `roundTicks` from there. */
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
   * and the monkey's body during the swing, meters, ≥ 0 (the "missed by 0.4 m" stat). */
  | { type: 'miss'; tick: number; keeper: number; netDistance: number }
  | { type: 'climbStart'; tick: number; kind: MoveKind; id: string }
  | { type: 'climbLand'; tick: number; kind: MoveKind; id: string }
  | { type: 'doorOpen'; tick: number }
  | { type: 'timeUp'; tick: number };

export interface Sim {
  readonly map: ZooMap;
  readonly layout: Layout;
  readonly state: SimState;
  /** One fixed step. Returns this tick's events (CTM1 emits them; empty before). */
  step(inputs: Inputs): readonly SimEvent[];
  /** Whether the net could take the monkey this tick (§6.8: not mid-climb). */
  monkeyCatchable(): boolean;
  /** Debug (`?catch=1`): the nearest keeper nets the monkey on the spot. */
  forceCatch(): void;
  /**
   * The gate-open beat (§6.2 step 6, the round machine's `openDoor` effect): unlocks the door and
   * starts the round clock (`headStart → chase`). Returns the `doorOpen` event; a no-op ([]) in
   * any other phase.
   */
  openDoor(): readonly SimEvent[];
  /**
   * Puts a keeper `down` for `seconds` (no movement, no dive; then they run again): the missed
   * dive's get-up, and the generic state a v2 banana peel reuses (§9). Cancels a dive in progress
   * without counting a miss.
   */
  knockDown(keeper: number, seconds: number): void;
}

/**
 * Resumes a sim from a state (a snapshot or the monkey's reconciled state): the same map and
 * layout plus `state` give the same future as the sim that produced it. The state is copied.
 */
export type RestoreSim = (map: ZooMap, layout: Layout, state: SimState) => Sim;
