// Self-contained sim state (SPEC §12.3): restoring a snapshot gives exactly the same future.
import { describe, expect, it } from 'vitest';
import { generateLayout } from '../layout';
import { createSim, restoreSim, snapshot, type Inputs, type Sim, type SimEvent } from '../sim';
import { TEST_ZOO } from '../zoo';

/** Deterministic busy inputs: every body moves and presses its button now and then. */
function inputsAt(tick: number, keepers: number): Inputs {
  const t = tick / 60;
  const stick = (k: number) => ({
    x: Math.sin(t * (0.7 + k * 0.3)),
    z: Math.cos(t * (0.5 + k * 0.2)),
    button: (tick + k * 13) % 41 < 3,
  });
  return { monkey: stick(9), keepers: Array.from({ length: keepers }, (_, k) => stick(k)) };
}

/** The round machine's gate-open beat comes at this tick in these tests. */
const DOOR_AT = 200;

/** One tick as the host would run it: the door opens at DOOR_AT, then the step. */
function tick(sim: Sim, i: number, keepers: number): SimEvent[] {
  const events = i === DOOR_AT ? [...sim.openDoor()] : [];
  return [...events, ...sim.step(inputsAt(i, keepers))];
}

describe('restoreSim (§12.3)', () => {
  it.each([0, 37, 199, 200, 400, 1500])(
    'resumes at tick %i and matches 120 steps of the original',
    (at) => {
      const layout = generateLayout(TEST_ZOO, 11);
      const original = createSim(TEST_ZOO, layout, 4);
      for (let i = 0; i < at; i++) tick(original, i, 4);
      const restored = restoreSim(TEST_ZOO, layout, snapshot(original.state));
      for (let i = at; i < at + 120; i++) {
        expect(tick(restored, i, 4)).toEqual(tick(original, i, 4));
      }
      expect(restored.state).toEqual(original.state);
    },
  );

  it('same seed → same layout and the same state after 600 steps (and the same events)', () => {
    const play = () => {
      const layout = generateLayout(TEST_ZOO, 2024);
      const sim = createSim(TEST_ZOO, layout, 4);
      const events: SimEvent[] = [];
      for (let i = 0; i < 600; i++) events.push(...tick(sim, i, 4));
      return { layout, state: sim.state, events };
    };
    const a = play();
    const b = play();
    expect(b.layout).toEqual(a.layout);
    expect(b.state).toEqual(a.state);
    expect(b.events).toEqual(a.events);
    expect(a.events.some((e) => e.type === 'doorOpen')).toBe(true);
  });

  it('copies the state it is given', () => {
    const layout = generateLayout(TEST_ZOO, 3);
    const sim = createSim(TEST_ZOO, layout, 2);
    const s = snapshot(sim.state);
    const restored = restoreSim(TEST_ZOO, layout, s);
    restored.step(inputsAt(0, 2));
    expect(s.tick).toBe(0);
    expect(restored.state.tick).toBe(1);
  });

  it('keeps the round clock and button edges in the state', () => {
    const layout = generateLayout(TEST_ZOO, 5);
    const sim = createSim(TEST_ZOO, layout, 2, { roundS: 2 });
    sim.openDoor();
    sim.step({ monkey: { x: 0, z: 0, button: true }, keepers: [] });
    expect(sim.state.monkey.prevButton).toBe(true);
    const restored = restoreSim(TEST_ZOO, layout, sim.state);
    for (let i = 0; i < 130 && restored.state.simPhase === 'chase'; i++)
      restored.step(inputsAt(1000, 0));
    expect(restored.state.simPhase).toBe('frozen');
    expect(restored.state.outcome).toBe('timeUp');
    expect(restored.state.phase).toBe('timeup');
    expect(restored.state.endTick).toBe(120);
  });
});
