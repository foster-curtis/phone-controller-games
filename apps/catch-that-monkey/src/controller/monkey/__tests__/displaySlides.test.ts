// Interpolated keepers on slides (SPEC §6.5, §12.5; BUILD_PLAN §8 rev 7 answers Q6, CTMR3): a keeper
// between two snapshots rides the lane at the drawn tick (never the straight chord), runs to the
// entry point on the way in and on from the bottom on the way out, and its move is shifted onto the
// predicted tick the World draws at.
import { describe, expect, it } from 'vitest';
import { ZOO_R4 } from '../../../content/maps';
import { toZooMap } from '../../../shared/sim/map';
import { slideDir, slidePosAt, startSlide } from '../../../shared/sim/slides';
import type { KeeperSnap, MoveSnap, Snapshot, V2 } from '../../../shared/viewer/types';
import { interpKeepers } from '../display';

const MAP = toZooMap(ZOO_R4);
const SLIDE = ZOO_R4.slides.find((s) => s.kind === 'plaza')!;
const D = slideDir(SLIDE);
/** Entered at tick 101, so the move starts at 100. */
const MOVE: MoveSnap = startSlide(SLIDE, SLIDE.top, 101);

const keeper = (pos: V2, slide: MoveSnap | null, modeStart: number): KeeperSnap => ({
  pos,
  facing: 0,
  mode: slide ? 'slide' : 'run',
  modeStart,
  connected: true,
  slide,
});
const snap = (tick: number, k: KeeperSnap): Snapshot => ({
  roundId: 1,
  tick,
  phase: 'chase',
  clockMs: 60_000,
  ack: 0,
  monkey: {
    pos: { x: 0, z: 0 },
    vel: { x: 0, z: 0 },
    cmd: { x: 0, z: 0 },
    facing: 0,
    move: null,
    prevButton: false,
    distance: 0,
  },
  keepers: [k],
  outcome: null,
  endTick: -1,
  caughtBy: -1,
  netPos: null,
});
const near = (p: V2, q: V2, tol = 1e-6) => {
  expect(Math.abs(p.x - q.x)).toBeLessThan(tol);
  expect(Math.abs(p.z - q.z)).toBeLessThan(tol);
};

describe('keepers on slides (rev 7 Q6)', () => {
  it('rides the lane between two snapshots on the same slide, shifted to the drawn tick', () => {
    const at = (t: number) => slidePosAt(MAP, MOVE, t);
    const a = snap(103, keeper(at(103), MOVE, MOVE.start));
    const b = snap(106, keeper(at(106), { ...MOVE }, MOVE.start));
    const [k] = interpKeepers({ a, b, alpha: 0.5 }, 104.5, 10, MAP);
    expect(k!.mode).toBe('slide');
    near(k!.pos, at(104.5));
    expect(k!.slide!.id).toBe(SLIDE.id);
    expect([k!.slide!.start, k!.slide!.end]).toEqual([MOVE.start + 10, MOVE.end + 10]);
    // The World draws it at the predicted tick with the shifted move: the same lane point.
    near(slidePosAt(MAP, k!.slide!, 114.5), at(104.5));
    // Moving down the lane at slide speed.
    expect(k!.vel.x * D.x + k!.vel.z * D.z).toBeGreaterThan(5);
  });

  it('runs to the entry point first, then rides the lane', () => {
    const before = { x: SLIDE.top.x - D.x * 0.3, z: SLIDE.top.z - D.z * 0.3 };
    const a = snap(98, keeper(before, null, 0));
    const b = snap(102, keeper(slidePosAt(MAP, MOVE, 102), MOVE, MOVE.start));
    const [early] = interpKeepers({ a, b, alpha: 0.25 }, 99, 0, MAP);
    expect(early!.mode).toBe('run');
    expect(early!.slide).toBeNull();
    near(early!.pos, { x: (before.x + MOVE.from.x) / 2, z: (before.z + MOVE.from.z) / 2 });
    const [on] = interpKeepers({ a, b, alpha: 0.75 }, 101, 0, MAP);
    expect(on!.mode).toBe('slide');
    near(on!.pos, slidePosAt(MAP, MOVE, 101));
  });

  it('runs on from the bottom after landing, never cutting the lane', () => {
    const after = { x: MOVE.to.x + D.x * 0.4, z: MOVE.to.z + D.z * 0.4 };
    const a = snap(MOVE.end - 2, keeper(slidePosAt(MAP, MOVE, MOVE.end - 2), MOVE, MOVE.start));
    const b = snap(MOVE.end + 2, keeper(after, null, MOVE.end));
    const [riding] = interpKeepers({ a, b, alpha: 0.25 }, MOVE.end - 1, 0, MAP);
    expect(riding!.mode).toBe('slide');
    near(riding!.pos, slidePosAt(MAP, MOVE, MOVE.end - 1));
    const [off] = interpKeepers({ a, b, alpha: 0.75 }, MOVE.end + 1, 0, MAP);
    expect(off!.mode).toBe('run');
    expect(off!.slide).toBeNull();
    near(off!.pos, { x: (MOVE.to.x + after.x) / 2, z: (MOVE.to.z + after.z) / 2 });
  });
});
