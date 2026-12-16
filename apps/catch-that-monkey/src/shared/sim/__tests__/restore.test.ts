// Self-contained sim state (SPEC §12.3): restoring a snapshot gives exactly the same future, on the
// v2 fixture map.
import { describe, expect, it } from 'vitest';
import { createSim, restoreSim, snapshot, type Inputs, type Sim, type SimEvent } from '../sim';
import { FIXTURE_ZOO } from '../zoo';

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

/** The round machine's GO! comes at this tick in these tests. */
const GO_AT = 200;

/** One tick as the host would run it: GO! at GO_AT, then the step. */
function tick(sim: Sim, i: number, keepers: number): SimEvent[] {
  const events = i === GO_AT ? [...sim.startChase()] : [];
  return [...events, ...sim.step(inputsAt(i, keepers))];
}

describe('restoreSim (§12.3)', () => {
  it.each([0, 37, 199, 200, 400, 1500])(
    'resumes at tick %i and matches 120 steps of the original',
    (at) => {
      const original = createSim(FIXTURE_ZOO, 4);
      for (let i = 0; i < at; i++) tick(original, i, 4);
      const restored = restoreSim(FIXTURE_ZOO, snapshot(original.state));
      for (let i = at; i < at + 120; i++) {
        expect(tick(restored, i, 4)).toEqual(tick(original, i, 4));
      }
      expect(restored.state).toEqual(original.state);
    },
  );

  it('the same inputs give the same state after 600 steps (and the same events)', () => {
    const play = () => {
      const sim = createSim(FIXTURE_ZOO, 4);
      const events: SimEvent[] = [];
      for (let i = 0; i < 600; i++) events.push(...tick(sim, i, 4));
      return { state: sim.state, events };
    };
    const a = play();
    const b = play();
    expect(b.state).toEqual(a.state);
    expect(b.events).toEqual(a.events);
    expect(a.events.some((e) => e.type === 'go')).toBe(true);
  });

  it('copies the state it is given', () => {
    const sim = createSim(FIXTURE_ZOO, 2);
    const s = snapshot(sim.state);
    const restored = restoreSim(FIXTURE_ZOO, s);
    restored.step(inputsAt(0, 2));
    expect(s.tick).toBe(0);
    expect(restored.state.tick).toBe(1);
  });

  it('keeps the round clock and button edges in the state', () => {
    const sim = createSim(FIXTURE_ZOO, 2, { roundS: 2 });
    sim.startChase();
    sim.step({ monkey: { x: 0, z: 0, button: true }, keepers: [] });
    expect(sim.state.monkey.prevButton).toBe(true);
    const restored = restoreSim(FIXTURE_ZOO, sim.state);
    for (let i = 0; i < 130 && restored.state.simPhase === 'chase'; i++)
      restored.step(inputsAt(1000, 0));
    expect(restored.state.simPhase).toBe('frozen');
    expect(restored.state.outcome).toBe('timeUp');
    expect(restored.state.phase).toBe('timeup');
    expect(restored.state.endTick).toBe(120);
  });
});
