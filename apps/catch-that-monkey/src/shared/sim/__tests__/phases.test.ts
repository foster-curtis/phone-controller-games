// The door, the head start and the frozen phase (SPEC §6.2 steps 5–6, §6.6, §6.8, §12.3), plus
// what nobody can climb and what blocks everyone (#31, #56), on the pen fixture.
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { dist, v } from '../geom';
import { createSim, IDLE } from '../sim';
import { roundClockTicks } from '../stats';
import { PEN, penLayout, place, run, stick, tap } from './fixtures';

const inside = (p: { x: number; z: number }) =>
  p.x > PEN.enclosure.area.x0 &&
  p.x < PEN.enclosure.area.x1 &&
  p.z > PEN.enclosure.area.z0 &&
  p.z < PEN.enclosure.area.z1;

describe('head start (§6.2 step 5)', () => {
  it('starts with the door locked, the keepers inside and the monkey just outside the door', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    expect(sim.state.simPhase).toBe('headStart');
    expect(sim.state.door).toBe('locked');
    expect(sim.state.phase).toBe('chase');
    expect(sim.state.monkey.pos).toEqual(PEN.spawns.monkey);
    expect(inside(sim.state.monkey.pos)).toBe(false);
    expect(dist(sim.state.monkey.pos, PEN.enclosure.door)).toBeLessThan(4);
    for (const k of sim.state.keepers) expect(inside(k.pos)).toBe(true);
  });

  it('keeps the round clock at 0 and the keepers inside, rattling the locked door', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    const toDoor = [stick(0.3, 1), stick(-0.3, 1)];
    for (let i = 0; i < ticks(BALANCE.headStartS); i++) {
      run(sim, 1, stick(-1, 0.4), toDoor);
      expect(roundClockTicks(sim.state)).toBe(0);
      for (const k of sim.state.keepers) expect(inside(k.pos), `tick ${i}`).toBe(true);
    }
    // The clock never ran out: no time up however long the head start lasts.
    run(sim, ticks(BALANCE.roundS) + 10, IDLE, toDoor);
    expect(sim.state.simPhase).toBe('headStart');
    expect(roundClockTicks(sim.state)).toBe(0);
  });

  it('lets the monkey run free', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    run(sim, 60, stick(-1, 0));
    expect(sim.state.monkey.pos.x).toBeLessThan(PEN.spawns.monkey.x - 4);
    expect(sim.state.monkey.distance).toBeGreaterThan(4);
  });

  it('keepers cannot dive during the head start (the DIVE button is disabled, §6.13)', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    const events = tap(sim, 0, { x: 0, z: 1 });
    expect(sim.state.keepers[0]!.mode).toBe('run');
    expect(sim.state.keepers[0]!.dives).toBe(0);
    expect(events).toEqual([]);
  });

  it('the locked door blocks the monkey too and cannot be climbed', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    place(sim, v(15, 11.2));
    run(sim, 2);
    expect(sim.state.monkey.reach).toBeNull();
    tap(sim, 'monkey');
    run(sim, 120, stick(0, -1));
    expect(sim.state.monkey.pos.z).toBeGreaterThan(10);
    expect(sim.state.monkey.move).toBeNull();
  });
});

describe('the gate-open beat (§6.2 step 6)', () => {
  it('openDoor unlocks the door, starts the clock and returns doorOpen once', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    run(sim, 30);
    expect(sim.openDoor()).toEqual([{ type: 'doorOpen', tick: 30 }]);
    expect(sim.state.simPhase).toBe('chase');
    expect(sim.state.door).toBe('open');
    expect(sim.state.chaseStartTick).toBe(30);
    expect(sim.openDoor()).toEqual([]);
    run(sim, 60);
    expect(roundClockTicks(sim.state)).toBe(60);
  });

  it('then the keepers pour out through the door', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    sim.openDoor();
    place(sim, v(2, 25), [v(15, 7), v(15, 4)]);
    run(sim, 120, IDLE, [stick(0, 1), stick(0, 1)]);
    expect(inside(sim.state.keepers[0]!.pos)).toBe(false);
    expect(sim.state.keepers[0]!.pos.z).toBeGreaterThan(12);
  });

  it('times up roundTicks after the door opened, not after the sim started', () => {
    const sim = createSim(PEN, penLayout('open'), 2, { roundS: 2 });
    run(sim, 100);
    sim.openDoor();
    const events = run(sim, ticks(2));
    expect(events).toEqual([{ type: 'timeUp', tick: 100 + ticks(2) }]);
    expect(sim.state.outcome).toBe('timeUp');
    expect(sim.state.endTick).toBe(100 + ticks(2));
    expect(roundClockTicks(sim.state)).toBe(ticks(2));
  });
});

describe('frozen (§12.3)', () => {
  it('ignores every input after an ending', () => {
    const sim = createSim(PEN, penLayout('open'), 2);
    sim.openDoor();
    place(sim, v(5, 25), [v(5 - 1.6, 25), v(25, 25)]);
    tap(sim, 0, { x: 1, z: 0 });
    run(sim, ticks(BALANCE.diveS));
    expect(sim.state.outcome).toBe('caught');
    const frozen = structuredClone(sim.state);
    const events = run(sim, 120, stick(1, 1, true), [stick(-1, 0, true), stick(0, -1, true)]);
    expect(events).toEqual([]);
    expect(sim.state.monkey.pos).toEqual(frozen.monkey.pos);
    expect(sim.state.keepers.map((k) => k.pos)).toEqual(frozen.keepers.map((k) => k.pos));
    expect(sim.state.keepers.map((k) => k.dives)).toEqual(frozen.keepers.map((k) => k.dives));
    expect(sim.openDoor()).toEqual([]);
  });
});

describe('what blocks and what climbs (§6.5, §6.6, #31, #56)', () => {
  it('the monkey cannot climb a fence or a wall', () => {
    const sim = createSim(PEN, penLayout('closed'), 2);
    sim.openDoor();
    for (const p of [v(15, 21.2), v(15, 1.2), v(8.8, 6)]) {
      place(sim, p);
      run(sim, 2);
      expect(sim.state.monkey.reach, `beside ${p.x},${p.z}`).toBeNull();
    }
    // Beside the closed gate it can.
    place(sim, v(6, 21.2));
    run(sim, 2);
    expect(sim.state.monkey.reach?.kind).toBe('gate');
  });

  it('vine trunks block the monkey and the keepers; without the vine the ground is open', () => {
    // The trunk at (6, 12): the monkey runs into it from the north, a keeper from the south.
    const monkey = createSim(PEN, penLayout('open', ['vt']), 1);
    monkey.openDoor();
    place(monkey, v(6, 8.5), [v(28, 28)]);
    run(monkey, 120, stick(0, 1));
    expect(monkey.state.monkey.pos.z).toBeLessThan(12);

    const keeper = createSim(PEN, penLayout('open', ['vt']), 1);
    keeper.openDoor();
    place(keeper, v(28, 28), [v(6, 16)]);
    run(keeper, 120, IDLE, [stick(0, -1)]);
    expect(keeper.state.keepers[0]!.pos.z).toBeGreaterThan(12);

    const without = createSim(PEN, penLayout('open', []), 1);
    without.openDoor();
    place(without, v(28, 28), [v(6, 16)]);
    run(without, 120, IDLE, [stick(0, -1)]);
    expect(without.state.keepers[0]!.pos.z).toBeLessThan(12);
  });

  it('a closed gate stops a keeper; an open one lets them through', () => {
    const closed = createSim(PEN, penLayout('closed'), 1);
    closed.openDoor();
    place(closed, v(28, 28), [v(6, 23)]);
    run(closed, 120, IDLE, [stick(0, -1)]);
    expect(closed.state.keepers[0]!.pos.z).toBeGreaterThan(20);
    const open = createSim(PEN, penLayout('open'), 1);
    open.openDoor();
    place(open, v(28, 28), [v(6, 23)]);
    run(open, 120, IDLE, [stick(0, -1)]);
    expect(open.state.keepers[0]!.pos.z).toBeLessThan(20);
  });
});
