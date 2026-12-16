// What the monkey's phone draws this frame (SPEC §2, §12.5): the monkey from the predictor (or,
// with prediction off, interpolated like everyone else) and the keepers interpolated from the
// snapshot pair, as one sim-shaped state for the shared World renderer (rendering only reads
// snapshots, SPEC §5). Keeper mode timers are moved onto the monkey's (predicted) tick so dive and
// get-up progress play at the right speed. After an ending everything comes from the newest
// snapshot, so the catch looks the same as on the TV. A keeper on a slide follows the lane
// (`slidePosAt` at the drawn tick, rev 7 answers Q6, decision #85): into the slide it runs to the
// entry point, on it it rides the lane, off it it runs on from the bottom, never cutting a corner
// between two snapshots. Plain TS: no DOM, no three.js.
import { lerp, lerpAngle } from '@pcg/game-kit';
import { BALANCE, ticks } from '../../content/balance';
import type { ZooMap } from '../../shared/sim/map';
import { slidePosAt } from '../../shared/sim/slides';
import type { KeeperState, Phase, SimState } from '../../shared/sim/types';
import type {
  InterpSample,
  KeeperSnap,
  MonkeySnap,
  MoveSnap,
  Snapshot,
  V2,
} from '../../shared/viewer/types';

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
  /** The round's map: keepers on a slide ride its lane (without it, a straight blend). */
  map?: ZooMap;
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

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerpV = (p: V2, q: V2, t: number): V2 => ({ x: lerp(p.x, q.x, t), z: lerp(p.z, q.z, t) });
const shiftMove = (m: MoveSnap, shift: number): MoveSnap => ({
  ...m,
  from: { ...m.from },
  to: { ...m.to },
  start: m.start + shift,
  end: m.end + shift,
});

const sameMove = (p: MoveSnap, q: MoveSnap | null): boolean =>
  q !== null && p.id === q.id && p.start === q.start;

/** Where a slider is at `tick` on the map's lane, or on the straight from→to line without a map. */
function onSlide(map: ZooMap | undefined, m: MoveSnap, tick: number): V2 {
  if (map) return slidePosAt(map, m, tick);
  return lerpV(m.from, m.to, clamp01((tick - m.start) / Math.max(1, m.end - m.start)));
}

/**
 * The keepers between `a` and `b` at `alpha` (drawn host tick `renderTick`), their timers moved by
 * `shift` ticks onto the tick the World draws at (the predicted tick). Slides follow the lane.
 */
export function interpKeepers(
  s: InterpSample,
  renderTick: number,
  shift: number,
  map?: ZooMap,
): KeeperState[] {
  const { a, b, alpha } = s;
  const dtS = Math.max(1, b.tick - a.tick) / BALANCE.tickHz;
  const r = renderTick;
  return b.keepers.map((kb, i) => {
    const ka = a.keepers[i] ?? kb;
    // A new mode shows once the drawn time reaches its start (a dive never plays early).
    const mode = r >= kb.modeStart ? kb : ka;
    let pos = lerpV(ka.pos, kb.pos, alpha);
    let vel = { x: (kb.pos.x - ka.pos.x) / dtS, z: (kb.pos.z - ka.pos.z) / dtS };
    let slide: MoveSnap | null = null;
    const riding = [kb.slide, ka.slide].find((m) => m && r >= m.start && r < m.end) ?? null;
    if (riding) {
      // On the lane at the drawn tick; the World carries it along with the shifted move.
      slide = riding;
      pos = onSlide(map, riding, r);
      const next = onSlide(map, riding, r + 1);
      vel = { x: (next.x - pos.x) * BALANCE.tickHz, z: (next.z - pos.z) * BALANCE.tickHz };
    } else if (kb.slide && !sameMove(kb.slide, ka.slide) && r < kb.slide.start) {
      // Running into the top: toward the entry point, reached at the slide's start tick.
      pos = lerpV(
        ka.pos,
        kb.slide.from,
        clamp01((r - a.tick) / Math.max(1, kb.slide.start - a.tick)),
      );
    } else if (ka.slide && !sameMove(ka.slide, kb.slide) && r >= ka.slide.end) {
      // Off the bottom: from the landing spot on to where `b` has it.
      pos = lerpV(
        ka.slide.to,
        kb.pos,
        clamp01((r - ka.slide.end) / Math.max(1, b.tick - ka.slide.end)),
      );
    }
    const k: KeeperSnap = {
      ...mode,
      mode: slide ? 'slide' : mode.mode === 'slide' ? 'run' : mode.mode,
      modeStart: slide ? slide.start : mode.modeStart,
      slide,
      pos,
      facing: lerpAngle(ka.facing, kb.facing, alpha),
    };
    const out = keeperState(k, vel, shift);
    if (slide) out.slide = shiftMove(slide, shift);
    return out;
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
    : interpKeepers(d.sample, d.renderTick, d.tick - d.renderTick, d.map);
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
