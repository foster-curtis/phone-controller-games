// Movement, bodies and the dive (SPEC §6.4, §6.9) on a small open arena (v2 map shape).
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { dist, v } from '../geom';
import { createSim, IDLE, type Inputs, type Sim, type StickInput } from '../sim';
import { openArena } from './fixtures';

// 20 × 20 open arena.
const ARENA = openArena(20, v(5, 5), [v(5, 15), v(15, 15), v(10, 15), v(12, 15)]);

/** A sim already past its head start (the chase on, the round clock running). */
function chaseSim(keepers: number): Sim {
  const sim = createSim(ARENA, keepers);
  sim.startChase();
  return sim;
}

function place(
  sim: Sim,
  monkey: { x: number; z: number },
  keepers: { x: number; z: number }[],
): void {
  sim.state.monkey.pos = { ...monkey };
  keepers.forEach((p, i) => (sim.state.keepers[i]!.pos = { ...p }));
}

function run(sim: Sim, n: number, monkey: StickInput = IDLE, keepers: StickInput[] = []): void {
  for (let i = 0; i < n; i++) {
    const inputs: Inputs = { monkey, keepers: sim.state.keepers.map((_, k) => keepers[k] ?? IDLE) };
    sim.step(inputs);
  }
}

const east: StickInput = { x: 1, z: 0, button: false };
const tap = (sim: Sim, who: 'monkey' | number, stick = { x: 0, z: 0 }) => {
  const press = { ...stick, button: true };
  if (who === 'monkey') run(sim, 1, press);
  else
    run(
      sim,
      1,
      IDLE,
      sim.state.keepers.map((_, i) => (i === who ? press : IDLE)),
    );
};

describe('movement (§6.4)', () => {
  it('gives the monkey and every keeper the same top speed', () => {
    const sim = chaseSim(2);
    place(sim, v(2, 3), [v(2, 13), v(2, 17)]);
    run(sim, 30, east, [east, east]); // reach top speed
    const before = [sim.state.monkey.pos.x, ...sim.state.keepers.map((k) => k.pos.x)];
    run(sim, 60, east, [east, east]);
    const moved = [sim.state.monkey.pos.x, ...sim.state.keepers.map((k) => k.pos.x)].map(
      (x, i) => x - before[i]!,
    );
    for (const d of moved) expect(d).toBeCloseTo(BALANCE.runSpeed, 5);
  });

  it('clamps a stick longer than 1 to the same top speed', () => {
    const sim = chaseSim(1);
    place(sim, v(2, 3), [v(2, 13)]);
    run(sim, 90, { x: 5, z: 0, button: false }, [east]);
    expect(Math.hypot(sim.state.monkey.vel.x, sim.state.monkey.vel.z)).toBeCloseTo(
      BALANCE.runSpeed,
      5,
    );
    expect(sim.state.monkey.pos.x).toBeCloseTo(sim.state.keepers[0]!.pos.x, 5);
  });
});

describe('solid bodies (§6.4)', () => {
  it('a keeper running into the monkey is blocked and does not shove it', () => {
    const sim = chaseSim(1);
    place(sim, v(10, 5), [v(4, 5)]);
    run(sim, 120, IDLE, [east]);
    const k = sim.state.keepers[0]!;
    const m = sim.state.monkey;
    expect(dist(k.pos, m.pos)).toBeGreaterThanOrEqual(
      BALANCE.keeperRadius + BALANCE.monkeyRadius - 1e-6,
    );
    expect(dist(m.pos, v(10, 5))).toBeLessThan(0.05);
    expect(k.pos.x).toBeLessThan(10);
  });

  it('keepers block each other and slide off when the hit is glancing', () => {
    const sim = chaseSim(2);
    place(sim, v(18, 18), [v(4, 5), v(10, 5.3)]);
    run(sim, 120, IDLE, [east, IDLE]);
    const [a, b] = sim.state.keepers;
    expect(dist(a!.pos, b!.pos)).toBeGreaterThanOrEqual(2 * BALANCE.keeperRadius - 1e-6);
    // The glancing keeper slid around and kept going.
    expect(a!.pos.x).toBeGreaterThan(10);
  });
});

describe('the dive and the catch (§6.9)', () => {
  const diveTicks = ticks(BALANCE.diveS);

  it('catches a monkey inside the net during the catch window, never before it', () => {
    const sim = chaseSim(1);
    place(sim, v(10, 5), [v(10 - 1.6, 5)]);
    tap(sim, 0, { x: 1, z: 0 });
    const start = sim.state.keepers[0]!.modeStart;
    let caughtAt = -1;
    for (let i = 0; i < diveTicks + 2 && caughtAt < 0; i++) {
      run(sim, 1);
      if (sim.state.phase === 'caught') caughtAt = sim.state.tick;
    }
    expect(caughtAt).toBeGreaterThan(0);
    const f = (caughtAt - start) / diveTicks;
    expect(f).toBeGreaterThanOrEqual(BALANCE.catchWindow[0]);
    expect(f).toBeLessThanOrEqual(BALANCE.catchWindow[1]);
    expect(sim.state.caughtBy).toBe(0);
  });

  it('touching the monkey never catches it', () => {
    const sim = chaseSim(1);
    place(sim, v(10, 5), [v(6, 5)]);
    run(sim, 120, IDLE, [east]);
    expect(sim.state.phase).toBe('chase');
  });

  it('a miss puts the keeper down for ~1 s, then they run again', () => {
    const sim = chaseSim(1);
    place(sim, v(18, 18), [v(5, 5)]);
    tap(sim, 0, { x: 1, z: 0 });
    run(sim, diveTicks);
    const k = sim.state.keepers[0]!;
    expect(k.mode).toBe('down');
    expect(k.misses).toBe(1);
    const at = { ...k.pos };
    run(sim, ticks(BALANCE.missRecoveryS) - 2, IDLE, [east]);
    expect(dist(k.pos, at)).toBe(0);
    run(sim, 30, IDLE, [east]);
    expect(k.mode).toBe('run');
    expect(k.pos.x).toBeGreaterThan(at.x + 0.5);
  });

  it('dives along the facing direction when the stick is idle', () => {
    const sim = chaseSim(1);
    place(sim, v(18, 18), [v(5, 5)]);
    run(sim, 10, IDLE, [{ x: 0, z: 1, button: false }]);
    tap(sim, 0);
    expect(sim.state.keepers[0]!.diveDir.z).toBeCloseTo(1, 5);
  });
});

describe('round end', () => {
  it('times up 90 s after the chase starts, without a catch', () => {
    const sim = chaseSim(1);
    run(sim, ticks(BALANCE.roundS) - 1);
    expect(sim.state.simPhase).toBe('chase');
    run(sim, 1);
    expect(sim.state.phase).toBe('timeup');
    expect(sim.state.simPhase).toBe('frozen');
    expect(sim.state.outcome).toBe('timeUp');
  });

  it('forceCatch nets the monkey with the nearest keeper', () => {
    const sim = chaseSim(2);
    place(sim, v(10, 5), [v(4, 15), v(12, 6)]);
    sim.forceCatch();
    expect(sim.state.phase).toBe('caught');
    expect(sim.state.caughtBy).toBe(1);
  });
});
