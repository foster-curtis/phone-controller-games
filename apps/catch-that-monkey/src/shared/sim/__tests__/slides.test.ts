// Slides (SPEC §6.5 "Slides", §7; decisions #81, #85; BUILD_PLAN §8 rev 7 answers Q1, Q6) on the
// v2 fixture map: walking into the top commits the slide, nothing steers it, everyone slides at
// the same speed, the monkey is never catchable on it, sliders aren't solid, there is no cooldown,
// and nobody goes up one.
import { describe, expect, it } from 'vitest';
import { BALANCE, TICK_S, ticks } from '../../../content/balance';
import { dist, v } from '../geom';
import { IDLE, type SimEvent } from '../sim';
import { place, run, stick, tap } from './fixtures';
import {
  at,
  chaseSim,
  DOWNHILL,
  parkKeepers,
  radius,
  SLIDE,
  slideSpeed,
  SOUTH,
  UPHILL,
  LEDGE_R,
} from './rev7';

const ofType = <T extends SimEvent['type']>(es: SimEvent[], t: T) =>
  es.filter((e): e is Extract<SimEvent, { type: T }> => e.type === t);

/** Steps the monkey downhill from ring 2 until its slide starts; returns that tick's events. */
function intoSlide(sim: ReturnType<typeof chaseSim>, keepers: (typeof IDLE)[] = []): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < 60 && !sim.state.monkey.move; i++)
    out.push(...run(sim, 1, DOWNHILL, keepers));
  return out;
}

describe('slides (§6.5)', () => {
  it('walking into the top starts the slide, which then ignores every input to the bottom', () => {
    const sim = chaseSim(1);
    parkKeepers(sim);
    place(sim, at(22.5, SOUTH));
    const start = intoSlide(sim);
    expect(ofType(start, 'slideStart')).toEqual([
      { type: 'slideStart', tick: sim.state.tick, body: -1, id: SLIDE.id },
    ]);
    const m = sim.state.monkey;
    expect(m.move).toMatchObject({ kind: 'slide', id: SLIDE.id, to: SLIDE.bottom });
    // No steering, stopping or turning back: uphill, sideways, a button, nothing changes the ride.
    const wild = [UPHILL, stick(1, 0, true), IDLE, stick(-1, 1)];
    const events: SimEvent[] = [];
    let steps = 0;
    while (m.move && steps < 200) {
      const before = { ...m.pos };
      const end = m.move.end;
      events.push(...run(sim, 1, wild[steps % wild.length]!));
      steps++;
      // Exactly slide speed along the lane every tick (the landing tick may be shorter).
      if (sim.state.tick < end) expect(dist(before, m.pos)).toBeCloseTo(slideSpeed * TICK_S, 6);
      expect(m.pos.x).toBeCloseTo(SLIDE.top.x, 6);
    }
    expect(m.pos).toEqual(SLIDE.bottom);
    expect(ofType(events, 'slideEnd')).toEqual([
      { type: 'slideEnd', tick: sim.state.tick, body: -1, id: SLIDE.id },
    ]);
    // Off the slide, the stick works again.
    run(sim, 30, stick(1, 0));
    expect(m.pos.x).toBeGreaterThan(SLIDE.bottom.x + 1);
  });

  it('keepers slide too, at the same speed: a chase gap stays the same down the lane', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    place(sim, at(22.5, SOUTH), [at(24.5, SOUTH)]);
    const m = sim.state.monkey;
    const k = sim.state.keepers[0]!;
    const events: SimEvent[] = [];
    const gaps: number[] = [];
    for (let i = 0; i < 200 && events.filter((e) => e.type === 'slideEnd').length < 2; i++) {
      events.push(...run(sim, 1, DOWNHILL, [DOWNHILL]));
      if (m.move && k.mode === 'slide') gaps.push(dist(m.pos, k.pos));
    }
    expect(ofType(events, 'slideStart').map((e) => e.body)).toEqual([-1, 0]);
    expect(ofType(events, 'slideEnd').map((e) => e.body)).toEqual([-1, 0]);
    expect(gaps.length).toBeGreaterThan(30);
    for (const g of gaps) expect(g).toBeCloseTo(gaps[0]!, 6);
    expect(k.mode).toBe('run');
    expect(k.slide).toBeNull();
  });

  it('the monkey is never catchable on a slide, even with a net right on it', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    place(sim, at(22.5, SOUTH));
    intoSlide(sim);
    const m = sim.state.monkey;
    while (m.pos.z > SLIDE.top.z - 2.5) {
      expect(sim.monkeyCatchable()).toBe(false);
      run(sim, 1);
    }
    // A keeper beside the lane dives west with the net centered on the sliding monkey every tick.
    const beside = () => place(sim, null, [v(m.pos.x + BALANCE.netReach, m.pos.z)]);
    beside();
    const events: SimEvent[] = [...tap(sim, 0, { x: -1, z: 0 })];
    for (let i = 0; i < ticks(BALANCE.diveS); i++) {
      expect(m.move).not.toBeNull();
      expect(sim.monkeyCatchable()).toBe(false);
      beside();
      events.push(...run(sim, 1));
    }
    expect(sim.state.outcome).toBeNull();
    expect(events.map((e) => e.type)).toEqual(['diveStart', 'miss']);
    // Every window tick was on the slide: the near-miss stat skips this dive (rev 7 answers Q5).
    expect(ofType(events, 'miss')[0]!.blocked).toBe(true);
    expect(sim.state.stats.nearMiss).toBeNull();
  });

  it('a keeper waiting at the bottom nets the monkey the tick it lands, not before', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    const wait = v(SLIDE.bottom.x, SLIDE.bottom.z - 1.6);
    place(sim, at(22.5, SOUTH), [wait]);
    const events: SimEvent[] = [...intoSlide(sim)];
    const land = sim.state.monkey.move!.end;
    while (sim.state.tick < land - 11) events.push(...run(sim, 1));
    events.push(...tap(sim, 0, { x: 0, z: 1 })); // diveStart at land - 10
    while (sim.state.outcome === null && sim.state.tick < land + 30) events.push(...run(sim, 1));
    expect(events.map((e) => e.type)).toEqual(['slideStart', 'diveStart', 'slideEnd', 'catch']);
    expect(ofType(events, 'slideEnd')[0]!.tick).toBe(land);
    expect(ofType(events, 'catch')[0]).toMatchObject({ tick: land, keeper: 0 });
    expect(sim.state.netPos).toEqual(SLIDE.bottom);
  });

  it('sliding bodies are not solid: a slider passes through a keeper standing on the lane', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    const onLane = v(SLIDE.top.x, SLIDE.top.z - 4);
    place(sim, at(22.5, SOUTH), [onLane]);
    intoSlide(sim);
    const m = sim.state.monkey;
    let overlapped = false;
    while (m.move) {
      run(sim, 1);
      if (dist(m.pos, onLane) < 0.5) overlapped = true;
    }
    expect(overlapped).toBe(true);
    expect(sim.state.keepers[0]!.pos).toEqual(onLane);
    expect(m.pos).toEqual(SLIDE.bottom);
  });

  it('landing on someone separates softly: both end apart, nobody stuck', () => {
    const sim = chaseSim(2);
    parkKeepers(sim, 1);
    place(sim, at(22.5, SOUTH), [v(SLIDE.bottom.x + 0.2, SLIDE.bottom.z)]);
    intoSlide(sim);
    while (sim.state.monkey.move) run(sim, 1);
    run(sim, 1);
    const k = sim.state.keepers[0]!;
    expect(dist(sim.state.monkey.pos, k.pos)).toBeGreaterThanOrEqual(
      BALANCE.monkeyRadius + BALANCE.keeperRadius - 1e-6,
    );
    // Soft: each yields about half, the keeper isn't shoved a body length.
    expect(dist(k.pos, v(SLIDE.bottom.x + 0.2, SLIDE.bottom.z))).toBeLessThan(0.6);
  });

  it('there is no cooldown: a slide can be taken again at once', () => {
    const sim = chaseSim(1);
    parkKeepers(sim);
    place(sim, at(22.5, SOUTH));
    const events: SimEvent[] = [...intoSlide(sim)];
    while (sim.state.monkey.move) events.push(...run(sim, 1));
    const landed = sim.state.tick;
    place(sim, at(22, SOUTH));
    events.push(...intoSlide(sim));
    const starts = ofType(events, 'slideStart');
    expect(starts).toHaveLength(2);
    expect(starts[1]!.tick - landed).toBeLessThanOrEqual(10);
  });

  it('only own run movement enters: a dive or a downed keeper stops at the top', () => {
    const sim = chaseSim(1);
    place(sim, v(40, 8));
    const top = v(SLIDE.top.x, SLIDE.top.z + 0.9);
    place(sim, null, [top]);
    const events: SimEvent[] = [...tap(sim, 0, { x: 0, z: -1 })];
    events.push(...run(sim, ticks(BALANCE.diveS) + 5, IDLE, [DOWNHILL]));
    const k = sim.state.keepers[0]!;
    expect(k.mode).toBe('down');
    expect(k.pos.z).toBeGreaterThan(SLIDE.top.z);
    // Down: pushing downhill does nothing until the get-up is over.
    events.push(...run(sim, ticks(BALANCE.missRecoveryS) - 10, IDLE, [DOWNHILL]));
    expect(ofType(events, 'slideStart')).toEqual([]);
    expect(k.pos.z).toBeGreaterThan(SLIDE.top.z);
    // Up again and running: now the same push takes the slide.
    events.push(...run(sim, 30, IDLE, [DOWNHILL]));
    expect(ofType(events, 'slideStart')).toEqual([
      expect.objectContaining({ body: 0, id: SLIDE.id }),
    ]);
    expect(k.mode).toBe('slide');
  });

  it('a sliding keeper cannot dive', () => {
    const sim = chaseSim(1);
    place(sim, v(40, 8), [at(22.5, SOUTH)]);
    for (let i = 0; i < 60 && sim.state.keepers[0]!.mode !== 'slide'; i++)
      run(sim, 1, IDLE, [DOWNHILL]);
    const events = [...tap(sim, 0, { x: 0, z: -1 }), ...run(sim, 5, IDLE, [stick(0, -1, true)])];
    expect(events.filter((e) => e.type === 'diveStart')).toEqual([]);
    expect(sim.state.keepers[0]!.dives).toBe(0);
  });

  it('nobody goes up a slide: running up the lane from the bottom stays low', () => {
    const sim = chaseSim(1);
    parkKeepers(sim);
    place(sim, SLIDE.bottom);
    const events = run(sim, ticks(3), UPHILL);
    expect(ofType(events, 'slideStart')).toEqual([]);
    expect(radius(sim.state.monkey.pos)).toBeLessThan(LEDGE_R);
  });
});
