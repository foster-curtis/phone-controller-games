// What the monkey's phone draws this frame (SPEC §2, §12.5): the monkey from the predictor (or,
// with prediction off, interpolated like everyone else) and the keepers interpolated from the
// snapshot pair, as one sim-shaped state for the shared World renderer (rendering only reads
// snapshots, SPEC §5). Keeper mode timers are moved onto the monkey's (predicted) tick so dive and
// get-up progress play at the right speed. After an ending everything comes from the newest
// snapshot, so the catch looks the same as on the TV. Plain TS: no DOM, no three.js.
import { lerp, lerpAngle } from '@pcg/game-kit';
import { BALANCE, ticks } from '../../content/balance';
import type { KeeperState, Phase, SimState } from '../../shared/sim/types';
import type { InterpSample, KeeperSnap, MonkeySnap, Snapshot } from '../../shared/viewer/types';

const DOWN_TICKS = ticks(BALANCE.missRecoveryS);

export interface DisplayInput {
  /** The monkey to draw and the tick it is at (predicted tick, or the interpolated one). */
  monkey: MonkeySnap;
  tick: number;
  /** The keepers' snapshot pair and the host tick it stands for. */
  sample: InterpSample;
  renderTick: number;
  newest: Snapshot;
  roundTicks: number;
}

function legacyPhase(s: Snapshot): Phase {
  return s.outcome === 'caught' ? 'caught' : s.outcome === 'timeUp' ? 'timeup' : 'chase';
}

function keeperState(k: KeeperSnap, vel: { x: number; z: number }, shift: number): KeeperState {
  return {
    pos: { ...k.pos },
    vel,
    cmd: { x: 0, z: 0 },
    facing: k.facing,
    mode: k.mode,
    modeStart: k.modeStart + shift,
    modeEnd: k.modeStart + shift + DOWN_TICKS,
    diveDir: { x: Math.sin(k.facing), z: Math.cos(k.facing) },
    slide: k.slide ? { ...k.slide, from: { ...k.slide.from }, to: { ...k.slide.to } } : null,
    prevButton: false,
    diveGap: -1,
    dives: 0,
    misses: 0,
    distance: 0,
  };
}

/** The keepers between `a` and `b` at `alpha`, their timers moved by `shift` ticks. */
export function interpKeepers(s: InterpSample, renderTick: number, shift: number): KeeperState[] {
  const { a, b, alpha } = s;
  const dtS = Math.max(1, b.tick - a.tick) / BALANCE.tickHz;
  return b.keepers.map((kb, i) => {
    const ka = a.keepers[i] ?? kb;
    // A new mode shows once the drawn time reaches its start (a dive never plays early).
    const mode = renderTick >= kb.modeStart ? kb : ka;
    const k: KeeperSnap = {
      ...mode,
      pos: { x: lerp(ka.pos.x, kb.pos.x, alpha), z: lerp(ka.pos.z, kb.pos.z, alpha) },
      facing: lerpAngle(ka.facing, kb.facing, alpha),
    };
    const vel = { x: (kb.pos.x - ka.pos.x) / dtS, z: (kb.pos.z - ka.pos.z) / dtS };
    return keeperState(k, vel, shift);
  });
}

/** The monkey between two snapshots (prediction off, `?predict=0`). */
export function interpMonkey(s: InterpSample): MonkeySnap {
  const { a, b, alpha } = s;
  return {
    ...b.monkey,
    pos: {
      x: lerp(a.monkey.pos.x, b.monkey.pos.x, alpha),
      z: lerp(a.monkey.pos.z, b.monkey.pos.z, alpha),
    },
    facing: lerpAngle(a.monkey.facing, b.monkey.facing, alpha),
  };
}

export function displayState(d: DisplayInput): SimState {
  const n = d.newest;
  const ended = n.outcome !== null;
  const keepers = ended
    ? n.keepers.map((k) => keeperState(k, { x: 0, z: 0 }, 0))
    : interpKeepers(d.sample, d.renderTick, d.tick - d.renderTick);
  return {
    tick: d.tick,
    phase: legacyPhase(n),
    simPhase: n.phase,
    outcome: n.outcome,
    chaseStartTick: 0,
    roundTicks: d.roundTicks,
    endTick: n.endTick,
    caughtBy: n.caughtBy,
    netPos: n.netPos ? { ...n.netPos } : null,
    monkey: ended ? { ...n.monkey } : d.monkey,
    keepers,
    stats: { nearestTicks: keepers.map(() => 0), nearMiss: null },
  };
}

/** m:ss, rounded up (the clock shows 0:01 until it really is over). */
export function formatClock(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
