// Movement, bodies, climbs and the dive (SPEC §6.4, §6.8, §6.9) on a small arena map.
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { circle, dist, v } from '../geom';
import type { Layout, ZooMap } from '../map';
import { createSim, IDLE, type Inputs, type Sim, type StickInput } from '../sim';

// 20 × 20 arena, a fence across z = 10 with one gate slot at x = 10, a pond with a vine over it.
const ARENA: ZooMap = {
  id: 'arena',
  keepers: 2,
  width: 20,
  depth: 20,
  props: [{ kind: 'pond', shape: circle(16, 4, 2) }],
  lines: [
    { kind: 'hedge', a: v(0, 0), b: v(20, 0) },
    { kind: 'hedge', a: v(0, 20), b: v(20, 20) },
    { kind: 'hedge', a: v(0, 0), b: v(0, 20) },
    { kind: 'hedge', a: v(20, 0), b: v(20, 20) },
    { kind: 'fence', a: v(0, 10), b: v(20, 10) },
  ],
  gateSlots: [{ id: 'g', center: v(10, 10), axis: 'x' }],
  closedGates: [0, 1],
  vines: [1, 1],
  vineSlots: [{ id: 'vn', over: 'pond', a: v(16, 1.2), b: v(16, 6.8), trunkSide: 1 }],
  enclosure: {
    area: { type: 'rect', x0: 0, z0: 0, x1: 0, z1: 0 },
    door: v(-10, -10),
    doorAxis: 'x',
  },
  spawns: { monkey: v(5, 5), keepers: [v(5, 15), v(15, 15)] },
  waypoints: [],
};

const layout = (gate: 'open' | 'closed'): Layout => ({
  seed: 1,
  gates: { g: gate },
  vines: ['vn'],
  attempts: 1,
});

/** A sim already past its head start (the door open, the round clock running). */
function chaseSim(l: Layout, keepers: number): Sim {
  const sim = createSim(ARENA, l, keepers);
  sim.openDoor();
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
    const sim = chaseSim(layout('open'), 2);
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
    const sim = chaseSim(layout('open'), 1);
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
    const sim = chaseSim(layout('open'), 1);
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
    const sim = chaseSim(layout('open'), 2);
    place(sim, v(18, 18), [v(4, 5), v(10, 5.3)]);
    run(sim, 120, IDLE, [east, IDLE]);
    const [a, b] = sim.state.keepers;
    expect(dist(a!.pos, b!.pos)).toBeGreaterThanOrEqual(2 * BALANCE.keeperRadius - 1e-6);
    // The glancing keeper slid around and kept going.
    expect(a!.pos.x).toBeGreaterThan(10);
  });
});

describe('gates and climbs (§6.6, §6.8)', () => {
  it('a closed gate blocks a keeper', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(18, 2), [v(10, 13)]);
    run(sim, 120, IDLE, [{ x: 0, z: -1, button: false }]);
    expect(sim.state.keepers[0]!.pos.z).toBeGreaterThan(10);
  });

  it('an open gate lets a keeper through', () => {
    const sim = chaseSim(layout('open'), 1);
    place(sim, v(18, 2), [v(10, 13)]);
    run(sim, 120, IDLE, [{ x: 0, z: -1, button: false }]);
    expect(sim.state.keepers[0]!.pos.z).toBeLessThan(10);
  });

  it('a climbing monkey goes over a closed gate', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(10, 11.2), [v(2, 18)]);
    run(sim, 2);
    expect(sim.state.monkey.reach?.kind).toBe('gate');
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.gateClimbS) + 2);
    expect(sim.state.monkey.pos.z).toBeLessThan(10);
    expect(sim.state.monkey.gatesClimbed).toBe(1);
  });

  it('CLIMB is not lit beside an open gate or a plain fence', () => {
    const open = chaseSim(layout('open'), 1);
    place(open, v(10, 11.2), [v(2, 18)]);
    run(open, 2);
    expect(open.state.monkey.reach).toBeNull();
    const fence = chaseSim(layout('closed'), 1);
    place(fence, v(4, 11.2), [v(2, 18)]);
    run(fence, 2);
    expect(fence.state.monkey.reach).toBeNull();
  });

  it('climbs are committed: the stick does nothing until the landing', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(10, 11.2), [v(2, 18)]);
    run(sim, 1);
    tap(sim, 'monkey');
    run(sim, 20, { x: 0, z: 1, button: false }); // pull back hard
    run(sim, ticks(BALANCE.gateClimbS), { x: 0, z: 1, button: false });
    expect(sim.state.monkey.gatesClimbed).toBe(1);
  });

  it('a climb is catchable only in its start and landing windows', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(10, 11.2), [v(2, 18)]);
    run(sim, 1);
    tap(sim, 'monkey');
    const dur = ticks(BALANCE.gateClimbS);
    const win = ticks(BALANCE.climbCatchableS);
    const seen: boolean[] = [];
    for (let i = 0; i < dur; i++) {
      seen.push(sim.monkeyCatchable());
      run(sim, 1);
    }
    // seen[i] is at elapsed i ticks.
    expect(seen.slice(0, win).every(Boolean)).toBe(true);
    expect(seen.slice(win, dur - win).some(Boolean)).toBe(false);
    expect(seen.slice(dur - win + 1).every(Boolean)).toBe(true);
  });

  it('swings across a vine, and keepers cannot use it', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(16, 1.4), [v(13, 2)]);
    run(sim, 1);
    expect(sim.state.monkey.reach?.kind).toBe('vine');
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.vineSwingS) + 2);
    expect(dist(sim.state.monkey.pos, v(16, 6.8))).toBeLessThan(0.6);
    expect(sim.state.monkey.vinesSwung).toBe(1);
    // A keeper pressing DIVE at the vine just dives.
    tap(sim, 0, { x: 0, z: 1 });
    expect(sim.state.keepers[0]!.mode).toBe('dive');
  });

  it('enforces the 2 s cooldown after a landing', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(10, 11.2), [v(2, 18)]);
    run(sim, 1);
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.gateClimbS) + 1);
    expect(sim.state.monkey.gatesClimbed).toBe(1);
    // Landed on the north side, still beside the gate: CLIMB is lit but cooling down.
    run(sim, 1);
    expect(sim.state.monkey.reach?.kind).toBe('gate');
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.gateClimbS) + 2);
    expect(sim.state.monkey.gatesClimbed).toBe(1);
    run(sim, ticks(BALANCE.climbCooldownS));
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.gateClimbS) + 2);
    expect(sim.state.monkey.gatesClimbed).toBe(2);
  });
});

describe('the dive and the catch (§6.9)', () => {
  const diveTicks = ticks(BALANCE.diveS);

  it('catches a monkey inside the net during the catch window, never before it', () => {
    const sim = chaseSim(layout('open'), 1);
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
    const sim = chaseSim(layout('open'), 1);
    place(sim, v(10, 5), [v(6, 5)]);
    run(sim, 120, IDLE, [east]);
    expect(sim.state.phase).toBe('chase');
  });

  it('a mid-climb monkey cannot be netted', () => {
    const sim = chaseSim(layout('closed'), 1);
    place(sim, v(10, 11.2), [v(12.2, 10.6)]);
    run(sim, 1);
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.climbCatchableS) + 2);
    tap(sim, 0, { x: -1, z: 0 });
    run(sim, diveTicks - 4);
    expect(sim.state.phase).toBe('chase');
  });

  it('a miss puts the keeper down for ~1 s, then they run again', () => {
    const sim = chaseSim(layout('open'), 1);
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
    const sim = chaseSim(layout('open'), 1);
    place(sim, v(18, 18), [v(5, 5)]);
    run(sim, 10, IDLE, [{ x: 0, z: 1, button: false }]);
    tap(sim, 0);
    expect(sim.state.keepers[0]!.diveDir.z).toBeCloseTo(1, 5);
  });
});

describe('round end', () => {
  it('times up 90 s after the door opens, without a catch', () => {
    const sim = chaseSim(layout('open'), 1);
    run(sim, ticks(BALANCE.roundS) - 1);
    expect(sim.state.simPhase).toBe('chase');
    run(sim, 1);
    expect(sim.state.phase).toBe('timeup');
    expect(sim.state.simPhase).toBe('frozen');
    expect(sim.state.outcome).toBe('timeUp');
  });

  it('forceCatch nets the monkey with the nearest keeper', () => {
    const sim = chaseSim(layout('open'), 2);
    place(sim, v(10, 5), [v(4, 15), v(12, 6)]);
    sim.forceCatch();
    expect(sim.state.phase).toBe('caught');
    expect(sim.state.caughtBy).toBe(1);
  });
});
