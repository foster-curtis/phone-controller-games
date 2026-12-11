// Viewer formats (SPEC §2, §12.5): the monkey's private live view. Frozen at CTM0 (BUILD_PLAN §3):
// additive changes only, logged under BUILD_PLAN §8 and in SPEC §12.5. No game imports: these
// shapes mirror the sim's structurally (a test checks they stay assignable), so the folder can move
// into @pcg/net-client once a second game streams live snapshots (BUILD_PLAN §8).

export interface V2 {
  x: number;
  z: number;
}

/** The sim's own phase (§12.3). */
export type SnapshotPhase = 'headStart' | 'chase' | 'frozen';

/** A committed climb or swing; ticks are absolute sim ticks. */
export interface MoveSnap {
  kind: 'gate' | 'vine';
  id: string;
  from: V2;
  to: V2;
  start: number;
  end: number;
}

/**
 * The monkey's full sim state: everything prediction needs to resume the sim from it (§12.5).
 * Mirrors `MonkeyState` in src/shared/sim/types.ts.
 */
export interface MonkeySnap {
  pos: V2;
  vel: V2;
  cmd: V2;
  facing: number;
  move: MoveSnap | null;
  cooldownEnd: number;
  reach: { kind: 'gate' | 'vine'; id: string; to: V2 } | null;
  prevButton: boolean;
  gatesClimbed: number;
  vinesSwung: number;
  distance: number;
}

/** What the monkey's phone draws of a keeper (interpolated) and collides with (prediction). */
export interface KeeperSnap {
  pos: V2;
  facing: number;
  mode: 'run' | 'dive' | 'down';
  /** Sim tick the mode started (dive and get-up progress). */
  modeStart: number;
  /** False while the keeper's phone is away (§6.14): the body stands still and still blocks. */
  connected: boolean;
}

/** One host → monkey snapshot (§12.5), sent latest-only at BALANCE.snapshotHz. */
export interface Snapshot {
  /** Round it belongs to (`RoundSetup.roundId`): the phone drops another round's snapshots. */
  roundId: number;
  tick: number;
  phase: SnapshotPhase;
  door: 'locked' | 'open';
  /** Round clock left (ms); the head-start countdown left while `phase` is headStart. */
  clockMs: number;
  /** The last monkey input `seq` the host applied (prediction replays everything after it). */
  ack: number;
  monkey: MonkeySnap;
  keepers: KeeperSnap[];
  /** The ending, once there is one: the catch cam and the dance on the phone (§6.9, §6.10). */
  outcome: 'caught' | 'timeUp' | null;
  endTick: number;
  caughtBy: number;
  netPos: V2 | null;
}

/** A keeper as the monkey's phone draws it (the corner map dot and the 3D model). */
export interface KeeperSetup {
  name: string;
  /** Player color id (SPEC §6.0). */
  color: string;
  look: 'man' | 'woman';
}

/**
 * Sent once per round to the monkey only, before its first snapshot (§12.5). Explicit, never
 * re-rolled on the phone: a validator change can't make the phone's zoo differ (BUILD_PLAN §8).
 */
export interface RoundSetup {
  roundId: number;
  mapId: string;
  layout: { seed: number; gates: Record<string, 'open' | 'closed'>; vines: string[] };
  /** Sim keeper index order. */
  keepers: KeeperSetup[];
  seed: number;
  /** Round length in ticks (a `?timeScale=` debug round may differ). */
  roundTicks: number;
}

/** The wire form (`HostMsg` `snap`): a compact JSON array, numbers rounded (§12.5). */
export type SnapshotWire = unknown[];

/** Snapshot → wire. Must stay under SNAPSHOT_BUDGET_BYTES as JSON for 4 keepers. */
export type EncodeSnapshot = (s: Snapshot) => SnapshotWire;
/** Wire → snapshot; null for anything malformed (the phone drops it). */
export type DecodeSnapshot = (wire: unknown) => Snapshot | null;

/** Upper bound for one encoded snapshot as JSON text, bytes (relay max payload is 16 KB). */
export const SNAPSHOT_BUDGET_BYTES = 2048;

/** Two snapshots around a render time and how far between them (0..1). */
export interface InterpSample {
  a: Snapshot;
  b: Snapshot;
  alpha: number;
}

/**
 * Keeps the latest snapshots and samples them `BALANCE.interpDelayMs` in the past (§12.5). The
 * implementation takes its clock at creation; `push` stamps arrival with it.
 */
export interface InterpBuffer {
  push(snapshot: Snapshot): void;
  /** Null until two snapshots of the current round are in (one: a = b, alpha 0). */
  sample(now: number): InterpSample | null;
  clear(): void;
}

/** The monkey's local stick for one sim tick (world space, as the sim reads it). */
export interface PredictInput {
  x: number;
  z: number;
  button: boolean;
}

/**
 * The monkey's client-side prediction (§2, decision #34, §12.5). Runs the shared sim for the monkey
 * against static geometry plus keepers at their latest snapshot positions; on each snapshot, takes
 * the host's monkey, replays every unacked input, and eases the drawn position toward the result
 * (snapping above BALANCE.predictSnapM). The host still decides every catch.
 */
export interface Predictor {
  /** Applies one local input now (one sim tick) and remembers it until acked. */
  input(stick: PredictInput, seq: number): void;
  reconcile(snapshot: Snapshot): void;
  /** The monkey to draw at `now` (predicted, with the correction eased in). */
  sample(now: number): MonkeySnap;
  /** The correction still being eased in, meters (debug overlay, spike numbers). */
  error(): number;
}
