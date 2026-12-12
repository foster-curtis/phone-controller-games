// Host side: a sim state → a `Snapshot` (SPEC §12.5). Structural input types mirror the sim's
// `SimState` without importing it (the viewer stays free of game imports, BUILD_PLAN §8); the host
// passes its sim state as is. Deep-copies what it keeps, so the sim can step on.
import type { KeeperSnap, MonkeySnap, Snapshot, SnapshotPhase, V2 } from './types';

/** The parts of the sim's `SimState` a snapshot reads. */
export interface SimLike {
  tick: number;
  simPhase: SnapshotPhase;
  outcome: 'caught' | 'timeUp' | null;
  door: 'locked' | 'open';
  chaseStartTick: number;
  roundTicks: number;
  endTick: number;
  caughtBy: number;
  netPos: V2 | null;
  monkey: MonkeySnap;
  keepers: readonly Omit<KeeperSnap, 'connected'>[];
}

export interface SnapshotMeta {
  roundId: number;
  /** The last monkey input `seq` the host applied. */
  ack: number;
  /** One sim tick, ms. */
  tickMs: number;
  /** Head start: ms left before the door opens (the round clock is stopped). */
  headStartLeftMs?: number;
  /** Per keeper (sim index); default every keeper connected. */
  connected?: readonly boolean[];
}

const v2 = (p: V2): V2 => ({ x: p.x, z: p.z });

export function snapshotOf(s: SimLike, meta: SnapshotMeta): Snapshot {
  const m = s.monkey;
  const clockMs =
    s.simPhase === 'headStart'
      ? (meta.headStartLeftMs ?? 0)
      : Math.max(
          0,
          (s.chaseStartTick + s.roundTicks - (s.endTick >= 0 ? s.endTick : s.tick)) * meta.tickMs,
        );
  return {
    roundId: meta.roundId,
    tick: s.tick,
    phase: s.simPhase,
    door: s.door,
    clockMs,
    ack: meta.ack,
    monkey: {
      pos: v2(m.pos),
      vel: v2(m.vel),
      cmd: v2(m.cmd),
      facing: m.facing,
      move: m.move ? { ...m.move, from: v2(m.move.from), to: v2(m.move.to) } : null,
      cooldownEnd: m.cooldownEnd,
      reach: m.reach ? { ...m.reach, to: v2(m.reach.to) } : null,
      prevButton: m.prevButton,
      gatesClimbed: m.gatesClimbed,
      vinesSwung: m.vinesSwung,
      distance: m.distance,
    },
    keepers: s.keepers.map((k, i) => ({
      pos: v2(k.pos),
      facing: k.facing,
      mode: k.mode,
      modeStart: k.modeStart,
      connected: meta.connected?.[i] ?? true,
    })),
    outcome: s.outcome,
    endTick: s.endTick,
    caughtBy: s.caughtBy,
    netPos: s.netPos ? v2(s.netPos) : null,
  };
}
