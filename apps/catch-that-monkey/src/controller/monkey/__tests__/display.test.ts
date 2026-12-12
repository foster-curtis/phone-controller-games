// What the monkey's phone draws (SPEC §2, §12.5): keepers between their snapshots with mode timers
// moved onto the predicted tick, the host's state as is after an ending.
import { describe, expect, it } from 'vitest';
import type { KeeperSnap, MonkeySnap, Snapshot } from '../../../shared/viewer/types';
import { displayState, formatClock, interpKeepers, interpMonkey } from '../display';

const monkey = (x: number): MonkeySnap => ({
  pos: { x, z: 0 },
  vel: { x: 0, z: 0 },
  cmd: { x: 0, z: 0 },
  facing: 0,
  move: null,
  cooldownEnd: 0,
  reach: null,
  prevButton: false,
  gatesClimbed: 0,
  vinesSwung: 0,
  distance: 0,
});
const keeper = (x: number, mode: KeeperSnap['mode'] = 'run', modeStart = 0): KeeperSnap => ({
  pos: { x, z: 5 },
  facing: 0,
  mode,
  modeStart,
  connected: true,
});
const snap = (tick: number, k: KeeperSnap, extra: Partial<Snapshot> = {}): Snapshot => ({
  roundId: 1,
  tick,
  phase: 'chase',
  door: 'open',
  clockMs: 60_000,
  ack: 0,
  monkey: monkey(tick / 10),
  keepers: [k],
  outcome: null,
  endTick: -1,
  caughtBy: -1,
  netPos: null,
  ...extra,
});

describe('display state', () => {
  it('interpolates keepers and holds a new mode until its start is drawn', () => {
    const a = snap(100, keeper(0));
    const b = snap(103, keeper(3, 'dive', 102));
    const early = interpKeepers({ a, b, alpha: 0.5 }, 101.5, 10);
    expect(early[0]!.pos.x).toBeCloseTo(1.5);
    expect(early[0]!.mode).toBe('run');
    expect(early[0]!.vel.x).toBeCloseTo(60);
    const late = interpKeepers({ a, b, alpha: 0.9 }, 102.7, 10);
    expect(late[0]!.mode).toBe('dive');
    expect(late[0]!.modeStart).toBe(112);
  });

  it('uses the predicted monkey in play and the host state after an ending', () => {
    const a = snap(100, keeper(0));
    const b = snap(103, keeper(3));
    const live = displayState({
      monkey: monkey(42),
      tick: 110,
      sample: { a, b, alpha: 0.5 },
      renderTick: 101.5,
      newest: b,
      roundTicks: 5400,
    });
    expect(live.monkey.pos.x).toBe(42);
    expect(live.tick).toBe(110);
    expect(live.phase).toBe('chase');
    const caught = snap(106, keeper(4, 'dive', 100), {
      phase: 'frozen',
      outcome: 'caught',
      endTick: 105,
      caughtBy: 0,
      netPos: { x: 5, z: 0 },
    });
    const end = displayState({
      monkey: monkey(42),
      tick: 107,
      sample: { a, b, alpha: 0.5 },
      renderTick: 101.5,
      newest: caught,
      roundTicks: 5400,
    });
    expect(end.phase).toBe('caught');
    expect(end.monkey.pos.x).toBeCloseTo(10.6);
    expect(end.keepers[0]!.pos.x).toBe(4);
    expect(end.netPos).toEqual({ x: 5, z: 0 });
  });

  it('interpolates the monkey with prediction off', () => {
    const m = interpMonkey({ a: snap(100, keeper(0)), b: snap(110, keeper(0)), alpha: 0.5 });
    expect(m.pos.x).toBeCloseTo(10.5);
  });

  it('formats the clock', () => {
    expect(formatClock(90_000)).toBe('1:30');
    expect(formatClock(59_001)).toBe('1:00');
    expect(formatClock(0)).toBe('0:00');
    expect(formatClock(-5)).toBe('0:00');
  });
});
