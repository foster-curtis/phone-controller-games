// The predictor (SPEC §2, §12.5) against a tiny injected sim: a point moving at the stick × 0.1 m per
// tick. Checks the replay after an ack, the ease, the snap, the resync after a gap, and the snap when
// the two sides disagree on a slide (CTMR3).
import { describe, expect, it } from 'vitest';
import { createPredictor } from '../predictor';
import type { MonkeySnap, Snapshot } from '../types';

interface Point {
  x: number;
  tick: number;
}

const monkeyAt = (x: number): MonkeySnap => ({
  pos: { x, z: 0 },
  vel: { x: 0, z: 0 },
  cmd: { x: 0, z: 0 },
  facing: 0,
  move: null,
  prevButton: false,
  distance: 0,
});

const snap = (tick: number, x: number, ack: number, extra: Partial<Snapshot> = {}): Snapshot => ({
  roundId: 1,
  tick,
  phase: 'chase',
  clockMs: 0,
  ack,
  monkey: monkeyAt(x),
  keepers: [],
  outcome: null,
  endTick: -1,
  caughtBy: -1,
  netPos: null,
  ...extra,
});

function setup() {
  let now = 0;
  const steps: number[] = [];
  const p = createPredictor<Point>({
    restore: (s) => ({ x: s.monkey.pos.x, tick: s.tick }),
    step: (sim, input) => {
      sim.x += input.x * 0.1;
      sim.tick++;
      steps.push(input.x);
    },
    monkey: (sim) => monkeyAt(sim.x),
    tick: (sim) => sim.tick,
    correction: { snapM: 1.5, rate: 10 },
    now: () => now,
  });
  return {
    p,
    steps,
    at: (t: number) => {
      now = t;
    },
  };
}

describe('predictor (§12.5)', () => {
  it('waits for a first snapshot, then replays only unacked inputs', () => {
    const { p, steps } = setup();
    for (let seq = 1; seq <= 5; seq++) p.input({ x: 1, z: 0, button: false }, seq);
    expect(steps).toHaveLength(0);
    expect(p.tick()).toBe(-1);
    p.reconcile(snap(100, 0, 3));
    // Inputs 4 and 5 replayed on top of the host's monkey at 0.
    expect(p.pending()).toBe(2);
    expect(steps).toHaveLength(2);
    expect(p.sample(0).pos.x).toBeCloseTo(0.2);
    expect(p.tick()).toBe(102);
  });

  it('drops acked inputs on every reconcile', () => {
    const { p, at } = setup();
    p.reconcile(snap(0, 0, 0));
    for (let seq = 1; seq <= 10; seq++) p.input({ x: 1, z: 0, button: false }, seq);
    expect(p.pending()).toBe(10);
    at(50);
    p.reconcile(snap(6, 0.6, 6));
    expect(p.pending()).toBe(4);
    at(100);
    p.reconcile(snap(10, 1.0, 10));
    expect(p.pending()).toBe(0);
    expect(p.error()).toBeCloseTo(0);
  });

  it('eases a small error out and snaps a big one', () => {
    const { p, at } = setup();
    p.reconcile(snap(0, 0, 0));
    for (let seq = 1; seq <= 5; seq++) p.input({ x: 1, z: 0, button: false }, seq);
    at(50);
    // The host says the monkey is 0.3 m behind where the phone has it.
    p.reconcile(snap(5, 0.2, 5));
    expect(p.error()).toBeCloseTo(0.3);
    expect(p.sample(50).pos.x).toBeCloseTo(0.5); // nothing moved on screen
    expect(p.sample(150).pos.x).toBeCloseTo(0.2 + 0.3 * Math.exp(-1), 5);
    // Then a 2 m disagreement snaps.
    at(200);
    p.reconcile(snap(6, 2.5, 5));
    expect(p.error()).toBe(0);
    expect(p.sample(200).pos.x).toBeCloseTo(2.5);
    expect(p.snaps).toBe(1);
  });

  it('resyncs (snaps) after a gap longer than 500 ms', () => {
    const { p, at } = setup();
    p.reconcile(snap(0, 0, 0));
    p.input({ x: 1, z: 0, button: false }, 1);
    p.sample(0);
    at(800);
    p.reconcile(snap(48, 0.5, 1));
    expect(p.error()).toBe(0);
    expect(p.sample(800).pos.x).toBeCloseTo(0.5);
  });

  it('shows an ending exactly, without replaying, and starts a new round fresh', () => {
    const { p, at } = setup();
    p.reconcile(snap(0, 0, 0));
    for (let seq = 1; seq <= 3; seq++) p.input({ x: 1, z: 0, button: false }, seq);
    at(50);
    p.reconcile(snap(3, 0.1, 1, { phase: 'frozen', outcome: 'caught', endTick: 3, caughtBy: 0 }));
    expect(p.sample(50).pos.x).toBeCloseTo(0.1);
    expect(p.error()).toBe(0);
    at(100);
    p.reconcile({ ...snap(0, 5, 3), roundId: 2 });
    expect(p.sample(100).pos.x).toBeCloseTo(5);
    // A late snapshot from the old round is ignored.
    p.reconcile(snap(10, 9, 3));
    expect(p.sample(110).pos.x).toBeCloseTo(5);
  });

  it('snaps, however small the gap, when the host disagrees about a slide (CTMR3)', () => {
    // A point that "slides" (a committed move) when its button is down.
    let now = 0;
    const lane = { kind: 'slide' as const, id: 'lane', from: { x: 0, z: 0 }, to: { x: 9, z: 0 } };
    const p = createPredictor<Point & { move: boolean }>({
      restore: (s) => ({ x: s.monkey.pos.x, tick: s.tick, move: s.monkey.move !== null }),
      step: (sim, input) => {
        if (input.button) sim.move = true;
        sim.x += input.x * 0.1;
        sim.tick++;
      },
      monkey: (sim) => ({
        ...monkeyAt(sim.x),
        move: sim.move ? { ...lane, start: 0, end: 90 } : null,
      }),
      tick: (sim) => sim.tick,
      correction: { snapM: 1.5, rate: 10 },
      now: () => now,
    });
    p.reconcile(snap(0, 0, 0));
    p.input({ x: 1, z: 0, button: true }, 1);
    expect(p.sample(0).move?.id).toBe('lane');
    now = 50;
    // The host applied that input but never started the slide, 5 cm short of the phone.
    p.reconcile(snap(1, 0.05, 1));
    expect(p.error()).toBe(0);
    expect(p.sample(50).move).toBeNull();
    expect(p.sample(50).pos.x).toBeCloseTo(0.05);
    expect(p.snaps).toBe(1);
    // And the other way: the host is on it, the phone wasn't.
    now = 100;
    p.reconcile(
      snap(2, 0.15, 1, { monkey: { ...monkeyAt(0.15), move: { ...lane, start: 1, end: 90 } } }),
    );
    expect(p.error()).toBe(0);
    expect(p.sample(100).move?.id).toBe('lane');
    expect(p.snaps).toBe(2);
  });
});
