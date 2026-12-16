// The head start, "GO!" and the frozen phase (SPEC §6.2 steps 5–6, §12.3; rev 7: the keepers stand
// frozen on the plaza with their sticks inert, #81 on), plus what blocks everyone (walls, solid
// blocks), on the open-arena fixture and the v2 fixture map.
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { v } from '../geom';
import { createSim, IDLE } from '../sim';
import { roundClockTicks } from '../stats';
import { FIXTURE_ZOO } from '../zoo';
import { PEN, place, run, stick, tap } from './fixtures';

describe('head start (§6.2 step 5)', () => {
  it('starts with the keepers on their spawns and the monkey on its own', () => {
    const sim = createSim(PEN, 2);
    expect(sim.state.simPhase).toBe('headStart');
    expect(sim.state.phase).toBe('chase');
    expect(sim.state.monkey.pos).toEqual(PEN.spawns.monkey);
    sim.state.keepers.forEach((k, i) => expect(k.pos).toEqual(PEN.spawns.keepers[i]));
  });

  it('keeps the round clock at 0 and the keepers frozen: their sticks do nothing', () => {
    const sim = createSim(PEN, 2);
    const push = [stick(0.3, 1), stick(-0.3, 1)];
    for (let i = 0; i < ticks(BALANCE.headStartS); i++) {
      run(sim, 1, stick(-1, 0.4), push);
      expect(roundClockTicks(sim.state)).toBe(0);
      sim.state.keepers.forEach((k, j) =>
        expect(k.pos, `tick ${i}`).toEqual(PEN.spawns.keepers[j]),
      );
    }
    // The clock never ran out: no time up however long the head start lasts.
    run(sim, ticks(BALANCE.roundS) + 10, IDLE, push);
    expect(sim.state.simPhase).toBe('headStart');
    expect(roundClockTicks(sim.state)).toBe(0);
  });

  it('lets the monkey run free', () => {
    const sim = createSim(PEN, 2);
    run(sim, 60, stick(-1, 0));
    expect(sim.state.monkey.pos.x).toBeLessThan(PEN.spawns.monkey.x - 4);
    expect(sim.state.monkey.distance).toBeGreaterThan(4);
  });

  it('keepers cannot dive during the head start (the DIVE button is disabled, §6.13)', () => {
    const sim = createSim(PEN, 2);
    const events = tap(sim, 0, { x: 0, z: 1 });
    expect(sim.state.keepers[0]!.mode).toBe('run');
    expect(sim.state.keepers[0]!.dives).toBe(0);
    expect(events).toEqual([]);
  });
});

describe('GO! (§6.2 step 6)', () => {
  it('startChase starts the clock and returns go once', () => {
    const sim = createSim(PEN, 2);
    run(sim, 30);
    expect(sim.startChase()).toEqual([{ type: 'go', tick: 30 }]);
    expect(sim.state.simPhase).toBe('chase');
    expect(sim.state.chaseStartTick).toBe(30);
    expect(sim.startChase()).toEqual([]);
    run(sim, 60);
    expect(roundClockTicks(sim.state)).toBe(60);
  });

  it('then the keepers run', () => {
    const sim = createSim(PEN, 2);
    sim.startChase();
    const from = { ...sim.state.keepers[0]!.pos };
    run(sim, 60, IDLE, [stick(0, 1), stick(0, 1)]);
    expect(sim.state.keepers[0]!.pos.z).toBeGreaterThan(from.z + 3);
  });

  it('times up roundTicks after GO!, not after the sim started', () => {
    const sim = createSim(PEN, 2, { roundS: 2 });
    run(sim, 100);
    sim.startChase();
    const events = run(sim, ticks(2));
    expect(events).toEqual([{ type: 'timeUp', tick: 100 + ticks(2) }]);
    expect(sim.state.outcome).toBe('timeUp');
    expect(sim.state.endTick).toBe(100 + ticks(2));
    expect(roundClockTicks(sim.state)).toBe(ticks(2));
  });
});

describe('frozen (§12.3)', () => {
  it('ignores every input after an ending', () => {
    const sim = createSim(PEN, 2);
    sim.startChase();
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
    expect(sim.startChase()).toEqual([]);
  });
});

describe('what blocks (§6.5)', () => {
  it('the wall stops the monkey and the keepers', () => {
    const sim = createSim(PEN, 1);
    sim.startChase();
    place(sim, v(15, 25), [v(25, 15)]);
    run(sim, 180, stick(0, 1), [stick(1, 0)]);
    expect(sim.state.monkey.pos.z).toBeLessThan(30);
    expect(sim.state.keepers[0]!.pos.x).toBeLessThan(30);
  });

  it("a solid block stops a keeper on the fixture map; the court's open floor does not", () => {
    const c = FIXTURE_ZOO.def.center;
    // West: Big Rock spans 14–20 m from the center. East: Snack Court, its kiosk at 16–18 m.
    const rock = createSim(FIXTURE_ZOO, 1);
    rock.startChase();
    place(rock, v(c.x, c.z + 3), [v(c.x - 11, c.z)]);
    run(rock, 120, IDLE, [stick(-1, 0)]);
    expect(rock.state.keepers[0]!.pos.x).toBeGreaterThan(c.x - 14);

    const court = createSim(FIXTURE_ZOO, 1);
    court.startChase();
    place(court, v(c.x, c.z + 3), [v(c.x + 11, c.z + 3)]);
    run(court, 75, IDLE, [stick(1, 0)]);
    expect(court.state.keepers[0]!.pos.x).toBeGreaterThan(c.x + 14);
  });
});
