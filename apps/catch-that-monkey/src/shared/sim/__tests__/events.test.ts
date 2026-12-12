// Sim events and round stats (SPEC §6.11, §12.3) against scripted rounds on the pen fixture:
// every event at its tick, and every stat the results screen shows.
import { describe, expect, it } from 'vitest';
import { BALANCE, TICK_S, ticks } from '../../../content/balance';
import { dist, v } from '../geom';
import { createSim, IDLE, type SimEvent } from '../sim';
import { closestForLongest, survivalTicks } from '../stats';
import { PEN, penLayout, place, run, stick, tap } from './fixtures';

const diveTicks = ticks(BALANCE.diveS);
const reach = BALANCE.netRadius + BALANCE.monkeyRadius;
/** Where the net's center is at the catch window's last tick of a dive east from x0. */
const netXAtWindowEnd = (x0: number) =>
  x0 +
  BALANCE.netReach +
  (BALANCE.diveDistance / BALANCE.diveS) * TICK_S * Math.round(BALANCE.catchWindow[1] * diveTicks);

describe('events (§12.3)', () => {
  it('climbStart and climbLand bracket a gate climb and a vine swing', () => {
    const sim = createSim(PEN, penLayout('closed'), 1);
    sim.openDoor();
    place(sim, v(6, 21.2), [v(28, 28)]);
    run(sim, 1);
    const start = tap(sim, 'monkey');
    expect(start).toEqual([{ type: 'climbStart', tick: sim.state.tick, kind: 'gate', id: 'w' }]);
    const t0 = sim.state.tick;
    const during = run(sim, ticks(BALANCE.gateClimbS));
    expect(during).toEqual([
      { type: 'climbLand', tick: t0 + ticks(BALANCE.gateClimbS), kind: 'gate', id: 'w' },
    ]);
    expect(sim.state.monkey.gatesClimbed).toBe(1);
    expect(sim.state.monkey.pos.z).toBeLessThan(20);

    const swing = createSim(PEN, penLayout('open'), 1);
    swing.openDoor();
    place(swing, v(25, 1.9), [v(2, 28)]);
    run(swing, 1);
    expect(tap(swing, 'monkey')).toMatchObject([{ type: 'climbStart', kind: 'vine', id: 'vp' }]);
    const land = run(swing, ticks(BALANCE.vineSwingS));
    expect(land).toMatchObject([{ type: 'climbLand', kind: 'vine', id: 'vp' }]);
    expect(swing.state.monkey.vinesSwung).toBe(1);
  });

  it('swings are committed: the stick does nothing until the landing', () => {
    const sim = createSim(PEN, penLayout('open'), 1);
    sim.openDoor();
    place(sim, v(25, 1.9), [v(2, 28)]);
    run(sim, 1);
    tap(sim, 'monkey');
    run(sim, ticks(BALANCE.vineSwingS), stick(0, -1, true));
    expect(dist(sim.state.monkey.pos, v(25, 8.2))).toBeLessThan(0.6);
  });

  it('diveStart, then miss with the closest net gap of the window', () => {
    const sim = createSim(PEN, penLayout('open'), 1);
    sim.openDoor();
    const x0 = 3;
    const gap = 0.5;
    const mx = netXAtWindowEnd(x0) + reach + gap;
    place(sim, v(mx, 25), [v(x0, 25)]);
    const start = tap(sim, 0, { x: 1, z: 0 });
    expect(start).toEqual([
      { type: 'diveStart', tick: sim.state.tick, keeper: 0, dir: { x: 1, z: 0 } },
    ]);
    const t0 = sim.state.tick;
    const rest = run(sim, diveTicks);
    expect(rest).toHaveLength(1);
    const miss = rest[0] as Extract<SimEvent, { type: 'miss' }>;
    expect(miss.type).toBe('miss');
    expect(miss.tick).toBe(t0 + diveTicks);
    expect(miss.keeper).toBe(0);
    expect(miss.netDistance).toBeCloseTo(gap, 6);
    expect(sim.state.stats.nearMiss).toEqual({
      keeper: 0,
      distance: miss.netDistance,
      tick: miss.tick,
    });
    expect(sim.state.keepers[0]!.mode).toBe('down');
  });

  it('a dive catches only inside its window: a net that reaches the monkey after it misses', () => {
    const sim = createSim(PEN, penLayout('open'), 1);
    sim.openDoor();
    const x0 = 3;
    // 0.1 m short at the window's end; the rest of the swing carries the net onto the monkey.
    place(sim, v(netXAtWindowEnd(x0) + reach + 0.1, 25), [v(x0, 25)]);
    tap(sim, 0, { x: 1, z: 0 });
    const k = sim.state.keepers[0]!;
    let overlappedLate = false;
    const events: SimEvent[] = [];
    for (let i = 0; i < diveTicks; i++) {
      events.push(...run(sim, 1));
      const net = { x: k.pos.x + k.diveDir.x * BALANCE.netReach, z: k.pos.z };
      if (dist(net, sim.state.monkey.pos) <= reach) overlappedLate = true;
    }
    expect(overlappedLate).toBe(true);
    expect(sim.state.outcome).toBeNull();
    expect(events.map((e) => e.type)).toEqual(['miss']);
  });

  it('catch ends the round: one catch event, the net where the monkey is, then nothing', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    sim.openDoor();
    place(sim, v(5, 25), [v(28, 28), v(5 - 1.6, 25)]);
    tap(sim, 1, { x: 1, z: 0 });
    const events = run(sim, diveTicks);
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({ type: 'catch', keeper: 1 });
    const c = events[0] as Extract<SimEvent, { type: 'catch' }>;
    expect(c.at).toEqual(sim.state.netPos);
    expect(c.tick).toBe(sim.state.endTick);
    expect(sim.state.caughtBy).toBe(1);
    expect(survivalTicks(sim.state)).toBe(c.tick - sim.state.chaseStartTick);
  });
});

describe('stats (§6.11)', () => {
  it('a scripted round: distance, dives, misses, near-miss, nearest-keeper time, survival', () => {
    const sim = createSim(PEN, penLayout('open'), 2, { roundS: 6 });
    const all: SimEvent[] = [];
    // Head start: 2 s. The monkey runs west; nobody's nearest-keeper clock runs yet.
    all.push(...run(sim, 120, stick(-1, 0)));
    expect(sim.state.stats.nearestTicks).toEqual([0, 0]);
    expect(sim.state.monkey.distance).toBeGreaterThan(5);
    all.push(...sim.openDoor());

    // Chase: put everyone south of the fence. Keeper 1 waits near the monkey; keeper 0 far away.
    place(sim, v(15, 25), [v(28, 28), v(11, 25)]);
    const m0 = sim.state.monkey.distance;
    const k0 = sim.state.keepers[0]!.distance;
    // Keeper 1 misses twice (once wide, once close), keeper 0 once (far).
    all.push(...tap(sim, 1, { x: 0, z: 1 })); // straight south: wide miss
    all.push(...run(sim, diveTicks + ticks(BALANCE.missRecoveryS) + 2));
    all.push(...tap(sim, 0, { x: -1, z: 0 })); // keeper 0, far from everything
    all.push(...run(sim, diveTicks + 2));
    const kx = sim.state.keepers[1]!.pos.x;
    sim.state.monkey.pos = v(netXAtWindowEnd(kx) + reach + 0.3, sim.state.keepers[1]!.pos.z);
    all.push(...tap(sim, 1, { x: 1, z: 0 })); // close: 0.3 m short
    all.push(...run(sim, diveTicks + 2));
    // The monkey jogs north for 1 s (up to the fence), staying nearest keeper 1.
    const before = { ...sim.state.monkey.pos };
    all.push(...run(sim, 60, stick(0, -1)));
    // Then everyone lets go (the monkey slows to a stop) until time up.
    while (sim.state.simPhase === 'chase') all.push(...run(sim, 1));
    const jog = dist(before, sim.state.monkey.pos);
    expect(jog).toBeGreaterThan(3);

    const types = all.map((e) => e.type);
    expect(types.filter((t) => t === 'diveStart')).toHaveLength(3);
    expect(types.filter((t) => t === 'miss')).toHaveLength(3);
    expect(types.filter((t) => t === 'doorOpen')).toHaveLength(1);
    expect(types.at(-1)).toBe('timeUp');
    expect(sim.state.keepers.map((k) => [k.dives, k.misses])).toEqual([
      [1, 1],
      [2, 2],
    ]);
    const misses = all.filter((e): e is Extract<SimEvent, { type: 'miss' }> => e.type === 'miss');
    const closest = misses.reduce((a, b) => (b.netDistance < a.netDistance ? b : a));
    expect(closest.keeper).toBe(1);
    expect(closest.netDistance).toBeCloseTo(0.3, 6);
    expect(sim.state.stats.nearMiss).toEqual({
      keeper: 1,
      distance: closest.netDistance,
      tick: closest.tick,
    });
    // Keeper 1 was nearest the whole chase; the ticks add up to the round clock.
    expect(sim.state.stats.nearestTicks[0]).toBe(0);
    expect(sim.state.stats.nearestTicks[1]).toBe(ticks(6));
    expect(closestForLongest(sim.state)).toBe(1);
    expect(survivalTicks(sim.state)).toBe(ticks(6));
    // Distance counts real movement only (the jog), never teleports from `place`.
    expect(sim.state.monkey.distance - m0).toBeCloseTo(jog, 6);
    expect(sim.state.keepers[0]!.distance - k0).toBeGreaterThan(0);
  });

  it('with no keeper closer than another, the earlier one wins ties; none at all gives -1', () => {
    const sim = createSim(PEN, penLayout('open'), 2, { roundS: 1 });
    expect(closestForLongest(sim.state)).toBe(-1);
    sim.openDoor();
    place(sim, v(15, 25), [v(12, 25), v(18, 25)]);
    run(sim, ticks(1), IDLE);
    expect(sim.state.stats.nearestTicks).toEqual([ticks(1), 0]);
    expect(closestForLongest(sim.state)).toBe(0);
    expect(sim.state.stats.nearMiss).toBeNull();
  });
});

describe('the generic down state (§9 prep)', () => {
  it('knockDown stops a running keeper for its time, then they run again', () => {
    const sim = createSim(PEN, penLayout('open'), 1);
    sim.openDoor();
    place(sim, v(28, 28), [v(3, 25)]);
    sim.knockDown(0, 0.5);
    const k = sim.state.keepers[0]!;
    expect(k.mode).toBe('down');
    const at = { ...k.pos };
    run(sim, ticks(0.5) - 1, IDLE, [stick(1, 0, true)]);
    expect(k.pos).toEqual(at);
    expect(k.dives).toBe(0);
    run(sim, 30, IDLE, [stick(1, 0)]);
    expect(k.mode).toBe('run');
    expect(k.pos.x).toBeGreaterThan(at.x + 0.5);
  });

  it('cancels a dive without counting a miss', () => {
    const sim = createSim(PEN, penLayout('open'), 1);
    sim.openDoor();
    place(sim, v(28, 28), [v(3, 25)]);
    tap(sim, 0, { x: 1, z: 0 });
    sim.knockDown(0, 1);
    const events = run(sim, diveTicks + 2);
    expect(events).toEqual([]);
    expect(sim.state.keepers[0]!.misses).toBe(0);
    expect(sim.state.keepers[0]!.mode).toBe('down');
  });
});
