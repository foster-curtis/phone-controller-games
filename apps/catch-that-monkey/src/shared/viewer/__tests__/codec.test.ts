// Snapshot codec (SPEC §12.5): size budget with worst-case values, round trip within quantization,
// malformed input → null. Wire v2 (CTMR0): no door, cooldown, reach or gate/vine counts; keepers
// carry their slide.
import { describe, expect, it } from 'vitest';
import { decodeSnapshot, encodeSnapshot, wireBytes } from '../codec';
import { SNAPSHOT_BUDGET_BYTES, type KeeperSnap, type Snapshot } from '../types';

/** Every field set, the longest numbers the game can produce, long ids, 4 keepers. */
function worstCase(): Snapshot {
  const big = -123456.789;
  const keeper = (i: number): KeeperSnap => ({
    pos: { x: big - i, z: big },
    facing: -Math.PI + 0.0001,
    mode: 'down',
    modeStart: 9_999_999,
    connected: i % 2 === 0,
    slide: {
      kind: 'slide',
      id: 'a-rather-long-slide-id-0001',
      from: { x: big, z: big },
      to: { x: big, z: big },
      start: 9_999_999,
      end: 9_999_999,
    },
  });
  return {
    roundId: 9_999_999,
    tick: 9_999_999,
    phase: 'frozen',
    clockMs: 9_999_999,
    ack: 99_999_999,
    monkey: {
      pos: { x: big, z: big },
      vel: { x: big, z: big },
      cmd: { x: big, z: big },
      facing: -3.14159,
      move: {
        kind: 'slide',
        id: 'a-rather-long-slide-id-0001',
        from: { x: big, z: big },
        to: { x: big, z: big },
        start: 9_999_999,
        end: 9_999_999,
      },
      prevButton: true,
      distance: 99_999.99,
    },
    keepers: [0, 1, 2, 3].map(keeper),
    outcome: 'caught',
    endTick: 9_999_999,
    caughtBy: 3,
    netPos: { x: big, z: big },
  };
}

function plain(): Snapshot {
  return {
    roundId: 2,
    tick: 1234,
    phase: 'chase',
    clockMs: 61_250,
    ack: 812,
    monkey: {
      pos: { x: 32.123456, z: 18.987654 },
      vel: { x: 5.4321, z: -0.0049 },
      cmd: { x: 5.5, z: 0 },
      facing: 1.23456,
      move: null,
      prevButton: false,
      distance: 123.456,
    },
    keepers: [
      {
        pos: { x: 10.001, z: 20.009 },
        facing: -2.5,
        mode: 'run',
        modeStart: 0,
        connected: true,
        slide: null,
      },
      {
        pos: { x: 40, z: 5 },
        facing: 0.5,
        mode: 'slide',
        modeStart: 1220,
        connected: false,
        slide: {
          kind: 'slide',
          id: 'slide-s',
          from: { x: 27, z: 48.5 },
          to: { x: 27, z: 39 },
          start: 1220,
          end: 1260,
        },
      },
    ],
    outcome: null,
    endTick: -1,
    caughtBy: -1,
    netPos: null,
  };
}

describe('snapshot codec (§12.5)', () => {
  it('fits a worst-case 4-keeper snapshot in the budget and its relay envelope in 16 KB', () => {
    const wire = encodeSnapshot(worstCase());
    expect(wireBytes(wire)).toBeLessThan(SNAPSHOT_BUDGET_BYTES);
    const envelope = JSON.stringify({ t: 'send', to: 'p1', data: { t: 'snap', s: wire } });
    expect(envelope.length).toBeLessThan(16384);
  });

  it('round-trips within quantization (1 cm, 1 mrad)', () => {
    for (const s of [plain(), worstCase()]) {
      const back = decodeSnapshot(JSON.parse(JSON.stringify(encodeSnapshot(s))));
      expect(back).not.toBeNull();
      const b = back!;
      const near = (a: number, c: number, tol: number) =>
        expect(Math.abs(a - c)).toBeLessThanOrEqual(tol);
      near(b.monkey.pos.x, s.monkey.pos.x, 0.005);
      near(b.monkey.pos.z, s.monkey.pos.z, 0.005);
      near(b.monkey.vel.x, s.monkey.vel.x, 0.005);
      near(b.monkey.facing, s.monkey.facing, 0.0005);
      near(b.monkey.distance, s.monkey.distance, 0.005);
      expect(b.monkey.move?.id ?? null).toBe(s.monkey.move?.id ?? null);
      expect(b.monkey.prevButton).toBe(s.monkey.prevButton);
      expect(b.keepers).toHaveLength(s.keepers.length);
      b.keepers.forEach((k, i) => {
        const o = s.keepers[i]!;
        near(k.pos.x, o.pos.x, 0.005);
        near(k.pos.z, o.pos.z, 0.005);
        near(k.facing, o.facing, 0.0005);
        expect([k.mode, k.modeStart, k.connected]).toEqual([o.mode, o.modeStart, o.connected]);
        expect(k.slide?.id ?? null).toBe(o.slide?.id ?? null);
        expect(k.slide?.end ?? null).toBe(o.slide?.end ?? null);
      });
      expect(b).not.toHaveProperty('door');
      expect([b.roundId, b.tick, b.phase, b.clockMs, b.ack]).toEqual([
        s.roundId,
        s.tick,
        s.phase,
        s.clockMs,
        s.ack,
      ]);
      expect([b.outcome, b.endTick, b.caughtBy]).toEqual([s.outcome, s.endTick, s.caughtBy]);
      expect(b.netPos === null).toBe(s.netPos === null);
    }
  });

  it('keeps a plain chase snapshot small', () => {
    expect(wireBytes(encodeSnapshot(plain()))).toBeLessThan(300);
  });

  it('rejects malformed input', () => {
    const good = encodeSnapshot(plain());
    const variants: unknown[] = [
      null,
      'x',
      {},
      [],
      good.slice(0, 11),
      [1, ...good.slice(1)],
      good.map((v, i) => (i === 3 ? 9 : v)),
      good.map((v, i) => (i === 2 ? 'tick' : v)),
      good.map((v, i) => (i === 7 ? [1, 2, 3] : v)),
      good.map((v, i) => (i === 6 ? [1] : v)),
      good.map((v, i) => (i === 5 ? Number.NaN : v)),
    ];
    for (const v of variants) expect(decodeSnapshot(v)).toBeNull();
  });
});
