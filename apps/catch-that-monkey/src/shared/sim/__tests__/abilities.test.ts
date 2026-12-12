// Abilities come from roles.ts (SPEC §6.8, §6.9, §9 prep): the sim asks the role data what the
// monkey may climb and whether a keeper may dive, so a second animal is data, not a sim rewrite.
// Here the data is swapped for a monkey that only swings and keepers that cannot dive.
import { describe, expect, it, vi } from 'vitest';
import type * as Roles from '../../../content/roles';
import { v } from '../geom';
import { createSim } from '../sim';
import { PEN, penLayout, place, run, tap } from './fixtures';

vi.mock('../../../content/roles', async (orig) => {
  const real = await orig<typeof Roles>();
  const ROLES = {
    monkey: { ...real.ROLES.monkey, climb: ['vine'] },
    keeper: { ...real.ROLES.keeper, abilities: ['move', 'meter'] },
  };
  return {
    ...real,
    ROLES,
    hasAbility: (role: 'monkey' | 'keeper', a: string) =>
      (ROLES[role].abilities as readonly string[]).includes(a),
  };
});

describe('abilities from roles.ts', () => {
  it('a monkey without gate climbing gets no CLIMB at a closed gate, but still swings', () => {
    const sim = createSim(PEN, penLayout('closed'), 1);
    sim.openDoor();
    place(sim, v(6, 21.2), [v(28, 28)]);
    run(sim, 2);
    expect(sim.state.monkey.reach).toBeNull();
    place(sim, v(25, 1.9));
    run(sim, 1);
    expect(sim.state.monkey.reach?.kind).toBe('vine');
  });

  it('a keeper without the dive ability cannot dive', () => {
    const sim = createSim(PEN, penLayout('open'), 1);
    sim.openDoor();
    place(sim, v(28, 28), [v(3, 25)]);
    expect(tap(sim, 0, { x: 1, z: 0 })).toEqual([]);
    expect(sim.state.keepers[0]!.mode).toBe('run');
  });
});
