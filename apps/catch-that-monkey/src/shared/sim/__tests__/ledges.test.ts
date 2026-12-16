// Ledges, ramps and the ledge rule (SPEC §5, §6.5 heights, §6.9; decision #82; BUILD_PLAN §8 rev 7
// answers Q5) on the v2 fixture map: ledges block everyone both ways, ramps change height, and a
// dive catches when the net reaches the monkey with no ledge between the net's center and it,
// whatever the two heights are.
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { dist, heightAt, type Vec2 } from '../geom';
import { ledgeBetween } from '../ledges';
import type { Sim, SimEvent } from '../sim';
import { FIXTURE_ZOO } from '../zoo';
import { place, run, tap } from './fixtures';
import { at, chaseSim, LEDGE_R, NORTH, parkKeepers, radial, radius } from './rev7';

const diveTicks = ticks(BALANCE.diveS);
const reach = BALANCE.netRadius + BALANCE.monkeyRadius;
const h = (p: Vec2) => heightAt(FIXTURE_ZOO, p.x, p.z);

/** Keeper 0 dives along `dir` from `keeper` at a monkey standing at `monkey`; returns all events. */
function dive(
  sim: Sim,
  monkey: Vec2,
  keeper: Vec2,
  dir: Vec2,
): { events: SimEvent[]; inReach: boolean } {
  place(sim, monkey, [keeper]);
  const events: SimEvent[] = [...tap(sim, 0, dir)];
  const k = sim.state.keepers[0]!;
  let inReach = false;
  for (let i = 0; i < diveTicks && sim.state.outcome === null; i++) {
    events.push(...run(sim, 1));
    const net = {
      x: k.pos.x + k.diveDir.x * BALANCE.netReach,
      z: k.pos.z + k.diveDir.z * BALANCE.netReach,
    };
    if (dist(net, sim.state.monkey.pos) <= reach) inReach = true;
  }
  return { events, inReach };
}

const dirAt = (a: number, sign: 1 | -1): Vec2 => {
  const s = radial(a, sign);
  return { x: s.x, z: s.z };
};

describe('ledges block everyone, both ways (§6.5)', () => {
  it('from below: the monkey and a keeper running out stop at the ledge', () => {
    const sim = chaseSim(2);
    place(sim, at(18, 45), [at(18, 135), at(17, 60)]);
    run(sim, ticks(3), radial(45, 1), [radial(135, 1), radial(60, 1)]);
    expect(radius(sim.state.monkey.pos)).toBeLessThan(LEDGE_R);
    expect(radius(sim.state.keepers[0]!.pos)).toBeLessThan(LEDGE_R);
    expect(radius(sim.state.keepers[1]!.pos)).toBeLessThan(LEDGE_R);
  });

  it('from above: running in from ring 2 stops at the ledge', () => {
    const sim = chaseSim(1);
    place(sim, at(23, 45), [at(23, 120)]);
    run(sim, ticks(3), radial(45, -1), [radial(120, -1)]);
    expect(radius(sim.state.monkey.pos)).toBeGreaterThan(LEDGE_R);
    expect(radius(sim.state.keepers[0]!.pos)).toBeGreaterThan(LEDGE_R);
    expect(h(sim.state.monkey.pos)).toBe(1);
  });

  it('the ramp changes height both ways', () => {
    const sim = chaseSim(1);
    parkKeepers(sim);
    place(sim, at(12, NORTH));
    run(sim, ticks(2.5), radial(NORTH, 1));
    expect(radius(sim.state.monkey.pos)).toBeGreaterThan(LEDGE_R + 1);
    expect(h(sim.state.monkey.pos)).toBe(1);
    run(sim, ticks(2.5), radial(NORTH, -1));
    expect(radius(sim.state.monkey.pos)).toBeLessThan(13);
    expect(h(sim.state.monkey.pos)).toBe(0);
  });
});

describe('the ledge rule (§6.9, decision #82)', () => {
  it('finds a ledge between two points only when the segment crosses one', () => {
    expect(ledgeBetween(FIXTURE_ZOO, at(20, 45), at(22, 45))).toBe(true);
    expect(ledgeBetween(FIXTURE_ZOO, at(22, 45), at(20, 45))).toBe(true);
    expect(ledgeBetween(FIXTURE_ZOO, at(19, 45), at(20.5, 45))).toBe(false);
    // The ramp is the ledge's gap.
    expect(ledgeBetween(FIXTURE_ZOO, at(19, NORTH), at(23, NORTH))).toBe(false);
  });

  it('rejects a catch across a ledge, and the near-miss stat skips that dive', () => {
    const sim = chaseSim(1);
    // The keeper on ring 2 dives in at the monkey hugging the ledge from below: the net reaches
    // it, but its center stays on the high side.
    const { events, inReach } = dive(sim, at(20.3, 45), at(23.5, 45), dirAt(45, -1));
    expect(inReach).toBe(true);
    expect(sim.state.outcome).toBeNull();
    expect(events.map((e) => e.type)).toEqual(['diveStart', 'miss']);
    const miss = events[1] as Extract<SimEvent, { type: 'miss' }>;
    expect(miss.blocked).toBe(true);
    expect(sim.state.stats.nearMiss).toBeNull();
    expect(sim.state.keepers[0]!.misses).toBe(1);
  });

  it('a net reaching over a ledge onto the low side still catches (only its center counts)', () => {
    const sim = chaseSim(1);
    // The keeper stands at the ledge's top; the net's center lands below the ledge, by the monkey.
    const { events } = dive(sim, at(19.5, 45), at(22.2, 45), dirAt(45, -1));
    expect(events.map((e) => e.type)).toEqual(['diveStart', 'catch']);
  });

  it('catches on a ramp with the keeper and the monkey at different heights', () => {
    const sim = chaseSim(1);
    const monkey = at(16.7, NORTH);
    const keeper = at(14, NORTH);
    expect(h(monkey) - h(keeper)).toBeGreaterThan(0.3);
    const { events } = dive(sim, monkey, keeper, dirAt(NORTH, 1));
    expect(events.map((e) => e.type)).toEqual(['diveStart', 'catch']);
  });

  it("catches at a ramp's top: a keeper on ring 2 nets the monkey just down the ramp", () => {
    const sim = chaseSim(1);
    const monkey = at(20, NORTH);
    const keeper = at(22.6, NORTH);
    expect(h(keeper)).toBe(1);
    expect(h(monkey)).toBeLessThan(1);
    const { events } = dive(sim, monkey, keeper, dirAt(NORTH, -1));
    expect(events.map((e) => e.type)).toEqual(['diveStart', 'catch']);
  });

  it("catches at a ramp's bottom: a keeper on ring 1 nets the monkey just up the ramp", () => {
    const sim = chaseSim(1);
    const monkey = at(14, NORTH);
    const keeper = at(11.5, NORTH);
    expect(h(keeper)).toBe(0);
    expect(h(monkey)).toBeGreaterThan(0);
    const { events } = dive(sim, monkey, keeper, dirAt(NORTH, 1));
    expect(events.map((e) => e.type)).toEqual(['diveStart', 'catch']);
  });
});
