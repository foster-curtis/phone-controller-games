// The core rules again on the v2 fixture map (BUILD_PLAN CTMR2 acceptance; SPEC §6.2, §6.4, §6.9,
// §6.11, §12.3): equal top speed and the stick clamp (#3), touching never catches, the dive window,
// the head start (keepers frozen, clock at 0, the monkey free to slide), determinism and restore
// through slides, and a scripted round's events and stats.
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { dist, v } from '../geom';
import { roundClockTicks, survivalTicks, closestForLongest } from '../stats';
import {
  createSim,
  IDLE,
  restoreSim,
  snapshot,
  type Inputs,
  type Sim,
  type SimEvent,
} from '../sim';
import { FIXTURE_ZOO } from '../zoo';
import { place, run, stick, tap } from './fixtures';
import { at, C, chaseSim, DOWNHILL, parkKeepers, SLIDE, SOUTH } from './rev7';

const east = stick(1, 0);
const diveTicks = ticks(BALANCE.diveS);

describe('movement on the fixture (§6.4, #3)', () => {
  it('the monkey and a keeper reach exactly the same top speed', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    place(sim, v(C.x - 8, C.z + 6), [v(C.x - 8, C.z + 7.5)]);
    run(sim, 30, east, [east]);
    const before = [sim.state.monkey.pos.x, sim.state.keepers[0]!.pos.x];
    run(sim, 60, east, [east]);
    expect(sim.state.monkey.pos.x - before[0]!).toBeCloseTo(BALANCE.runSpeed, 6);
    expect(sim.state.keepers[0]!.pos.x - before[1]!).toBeCloseTo(BALANCE.runSpeed, 6);
  });

  it('clamps a long stick to length 1', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    place(sim, v(C.x - 8, C.z + 6), [v(C.x - 8, C.z + 7.5)]);
    run(sim, 60, stick(7, 0), [stick(1, 0)]);
    expect(Math.hypot(sim.state.monkey.vel.x, sim.state.monkey.vel.z)).toBeCloseTo(
      BALANCE.runSpeed,
      6,
    );
    expect(sim.state.monkey.pos.x).toBeCloseTo(sim.state.keepers[0]!.pos.x, 6);
  });
});

describe('the catch on the fixture (§6.9)', () => {
  it('touching never catches: a keeper running into the monkey only blocks', () => {
    const sim = chaseSim(1);
    place(sim, v(C.x, C.z + 6), [v(C.x - 4, C.z + 6)]);
    const events = run(sim, 120, IDLE, [east]);
    expect(events).toEqual([]);
    expect(sim.state.outcome).toBeNull();
    expect(dist(sim.state.monkey.pos, sim.state.keepers[0]!.pos)).toBeGreaterThanOrEqual(
      BALANCE.monkeyRadius + BALANCE.keeperRadius - 1e-6,
    );
  });

  it('a dive catches inside its window only', () => {
    const sim = chaseSim(1);
    place(sim, v(C.x, C.z + 6), [v(C.x - 1.6, C.z + 6)]);
    tap(sim, 0, { x: 1, z: 0 });
    const start = sim.state.keepers[0]!.modeStart;
    const events = run(sim, diveTicks);
    const c = events.find((e) => e.type === 'catch')!;
    expect(c).toBeDefined();
    const f = (c.tick - start) / diveTicks;
    expect(f).toBeGreaterThanOrEqual(BALANCE.catchWindow[0]);
    expect(f).toBeLessThanOrEqual(BALANCE.catchWindow[1]);
  });
});

describe('head start on the fixture (§6.2 step 5, #84)', () => {
  it('keeps keepers still and the clock at 0 while the monkey runs and takes a slide', () => {
    const sim = createSim(FIXTURE_ZOO, 4);
    const spawns = FIXTURE_ZOO.spawns.keepers;
    place(sim, at(22.5, SOUTH));
    const push = [stick(1, 0, true), stick(0, 1), stick(-1, 0, true), stick(0, -1)];
    const events: SimEvent[] = [];
    for (let i = 0; i < ticks(BALANCE.headStartS); i++) {
      events.push(...run(sim, 1, DOWNHILL, push));
      expect(roundClockTicks(sim.state)).toBe(0);
      sim.state.keepers.forEach((k, j) => expect(k.pos).toEqual(spawns[j]));
    }
    expect(sim.state.simPhase).toBe('headStart');
    expect(events.map((e) => e.type)).toEqual(['slideStart', 'slideEnd']);
    expect(sim.state.keepers.every((k) => k.dives === 0 && k.mode === 'run')).toBe(true);
    expect(sim.startChase()).toEqual([{ type: 'go', tick: sim.state.tick }]);
  });
});

/** Inputs that send the monkey and keeper 0 down the slide first, then run busy patterns. */
function inputsAt(tick: number, keepers: number): Inputs {
  if (tick < 150) {
    return {
      monkey: DOWNHILL,
      keepers: Array.from({ length: keepers }, (_, k) => (k === 0 ? DOWNHILL : IDLE)),
    };
  }
  const t = tick / 60;
  const s = (k: number) => ({
    x: Math.sin(t * (0.7 + k * 0.3)),
    z: Math.cos(t * (0.5 + k * 0.2)),
    button: (tick + k * 13) % 41 < 3,
  });
  return { monkey: s(9), keepers: Array.from({ length: keepers }, (_, k) => s(k)) };
}

function fresh(): Sim {
  const sim = createSim(FIXTURE_ZOO, 4);
  sim.startChase();
  place(sim, at(22.5, SOUTH), [at(24.5, SOUTH)]);
  return sim;
}

describe('determinism through slides (§12.3)', () => {
  it('the same inputs give the same state and events after 600 steps', () => {
    const play = () => {
      const sim = fresh();
      const events: SimEvent[] = [];
      for (let i = 0; i < 600; i++) events.push(...sim.step(inputsAt(i, 4)));
      return { state: sim.state, events };
    };
    const a = play();
    const b = play();
    expect(b.state).toEqual(a.state);
    expect(b.events).toEqual(a.events);
    const slides = a.events.filter((e) => e.type === 'slideStart').map((e) => e.body);
    expect(slides).toEqual(expect.arrayContaining([-1, 0]));
  });

  it('restoring mid-slide gives the same future', () => {
    const original = fresh();
    let i = 0;
    while (!(original.state.monkey.move && original.state.keepers[0]!.mode === 'slide')) {
      original.step(inputsAt(i++, 4));
      expect(i).toBeLessThan(150);
    }
    const restored = restoreSim(FIXTURE_ZOO, snapshot(original.state));
    for (let j = i; j < i + 240; j++) {
      expect(restored.step(inputsAt(j, 4))).toEqual(original.step(inputsAt(j, 4)));
    }
    expect(restored.state).toEqual(original.state);
  });
});

describe('a scripted round on the fixture (§6.11, §12.3)', () => {
  it('events and stats: GO!, a slide, a ledge-blocked miss, a catch at the bottom', () => {
    const sim = createSim(FIXTURE_ZOO, 2);
    const all: SimEvent[] = [];
    all.push(...run(sim, 60, stick(0, 1))); // head start: the monkey jogs south
    const headStartRun = sim.state.monkey.distance;
    expect(headStartRun).toBeGreaterThan(3);
    all.push(...sim.startChase());
    const go = sim.state.tick;

    // Keeper 1 on ring 2 dives across the ledge at a monkey below it: blocked, not a near miss.
    place(sim, at(20.3, 45), [v(SLIDE.bottom.x, SLIDE.bottom.z - 1.6), at(23.5, 45)]);
    all.push(...tap(sim, 1, { x: -Math.SQRT1_2, z: -Math.SQRT1_2 }));
    all.push(...run(sim, diveTicks));
    expect(sim.state.stats.nearMiss).toBeNull();

    // The monkey goes up to ring 2, takes the slide; keeper 0 waits at the bottom and nets it.
    place(sim, at(22.5, SOUTH));
    const d0 = sim.state.monkey.distance;
    while (!sim.state.monkey.move) all.push(...run(sim, 1, DOWNHILL));
    const land = sim.state.monkey.move.end;
    while (sim.state.tick < land - 11) all.push(...run(sim, 1));
    all.push(...tap(sim, 0, { x: 0, z: 1 }));
    while (sim.state.outcome === null) all.push(...run(sim, 1));

    expect(all.map((e) => e.type)).toEqual([
      'go',
      'diveStart',
      'miss',
      'slideStart',
      'diveStart',
      'slideEnd',
      'catch',
    ]);
    expect(all.find((e) => e.type === 'miss')).toMatchObject({ keeper: 1, blocked: true });
    expect(all.filter((e) => e.type.startsWith('slide'))).toEqual([
      expect.objectContaining({ body: -1, id: SLIDE.id }),
      expect.objectContaining({ body: -1, id: SLIDE.id, tick: land }),
    ]);
    expect(sim.state.outcome).toBe('caught');
    expect(sim.state.caughtBy).toBe(0);
    expect(survivalTicks(sim.state)).toBe(land - go);
    expect(sim.state.keepers.map((k) => [k.dives, k.misses])).toEqual([
      [1, 0],
      [1, 1],
    ]);
    // Distance counts the head-start jog and the slide, never teleports.
    // The run to the top and the slide down lie on one straight line here.
    expect(sim.state.monkey.distance - d0).toBeCloseTo(dist(at(22.5, SOUTH), SLIDE.bottom), 6);
    const ticksTotal = sim.state.stats.nearestTicks.reduce((a, b) => a + b, 0);
    expect(ticksTotal).toBe(land - go);
    expect(closestForLongest(sim.state)).toBeGreaterThanOrEqual(0);
  });
});
