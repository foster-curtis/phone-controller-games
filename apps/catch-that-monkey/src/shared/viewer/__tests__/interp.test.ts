// Interpolation buffer (SPEC §12.5): draws behind the newest snapshot, never past it, drops stale and
// other-round snapshots, and stays smooth through network jitter and loss.
import { describe, expect, it } from 'vitest';
import { createInterpBuffer } from '../interp';
import { createNetSim } from '../netsim';
import type { Snapshot } from '../types';

const TICK_MS = 1000 / 60;

const snap = (tick: number, roundId = 1): Snapshot => ({
  roundId,
  tick,
  phase: 'chase',
  door: 'open',
  clockMs: 0,
  ack: 0,
  monkey: {
    pos: { x: 0, z: 0 },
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
  },
  // A keeper walking east at 6 m/s.
  keepers: [
    { pos: { x: (tick / 60) * 6, z: 0 }, facing: 0, mode: 'run', modeStart: 0, connected: true },
  ],
  outcome: null,
  endTick: -1,
  caughtBy: -1,
  netPos: null,
});

describe('interpolation buffer (§12.5)', () => {
  it('returns null empty, the one snapshot alone, then blends', () => {
    let now = 0;
    const buf = createInterpBuffer({ delayMs: 100, tickMs: TICK_MS, now: () => now });
    expect(buf.sample(0)).toBeNull();
    buf.push(snap(0));
    expect(buf.sample(0)).toMatchObject({ alpha: 0 });
    now = 50;
    buf.push(snap(3));
    now = 100;
    buf.push(snap(6));
    // 100 ms behind tick 6's arrival → around tick 0..6.
    const s = buf.sample(150)!;
    expect(s.a.tick).toBeLessThanOrEqual(s.b.tick);
    expect(s.alpha).toBeGreaterThanOrEqual(0);
    expect(s.alpha).toBeLessThanOrEqual(1);
  });

  it('drops older ticks and older rounds; a newer round replaces the buffer', () => {
    let now = 0;
    const buf = createInterpBuffer({ delayMs: 100, tickMs: TICK_MS, now: () => now });
    buf.push(snap(10, 2));
    now = 50;
    buf.push(snap(7, 2));
    buf.push(snap(10, 2));
    buf.push(snap(30, 1));
    expect(buf.size).toBe(1);
    buf.push(snap(1, 3));
    expect(buf.size).toBe(1);
    expect(buf.newest()!.roundId).toBe(3);
  });

  it('never draws past the newest snapshot, through 60 ± 30 ms jitter and 5% loss', () => {
    const net = createNetSim<Snapshot>({ latency: 60, jitter: 30, loss: 0.05, seed: 3 });
    let now = 0;
    const buf = createInterpBuffer({ delayMs: 100, tickMs: TICK_MS, now: () => now });
    let worstAhead = -Infinity;
    let maxStep = 0;
    let prevX: number | null = null;
    let tick = 0;
    for (now = 0; now < 20_000; now += 1) {
      if (now >= tick * TICK_MS) {
        if (tick % 3 === 0) net.send(now, snap(tick));
        tick++;
      }
      for (const s of net.receive(now)) buf.push(s);
      if (now % 16 !== 0) continue;
      const s = buf.sample(now);
      if (!s) continue;
      const newest = buf.newest()!;
      const drawnTick = s.a.tick + (s.b.tick - s.a.tick) * s.alpha;
      // Ticks drawn beyond the newest snapshot (≤ 0: never extrapolated).
      worstAhead = Math.max(worstAhead, drawnTick - newest.tick);
      const x = s.a.keepers[0]!.pos.x + (s.b.keepers[0]!.pos.x - s.a.keepers[0]!.pos.x) * s.alpha;
      if (prevX !== null) maxStep = Math.max(maxStep, Math.abs(x - prevX));
      prevX = x;
    }
    expect(worstAhead).toBeLessThanOrEqual(0);
    // 6 m/s over a 16 ms frame is 0.1 m; allow catching up after a lost snapshot, never a leap.
    expect(maxStep).toBeLessThan(0.35);
  });
});
