// Abilities come from roles.ts (SPEC §6.9, §9 prep): the sim asks the role data whether a keeper may
// dive, so a second animal is data, not a sim rewrite. Here the data is swapped for keepers that
// cannot dive.
import { describe, expect, it, vi } from 'vitest';
import type * as Roles from '../../../content/roles';
import { v } from '../geom';
import { createSim } from '../sim';
import { PEN, place, tap } from './fixtures';

vi.mock('../../../content/roles', async (orig) => {
  const real = await orig<typeof Roles>();
  const ROLES = {
    monkey: real.ROLES.monkey,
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
  it('a keeper without the dive ability cannot dive', () => {
    const sim = createSim(PEN, 1);
    sim.startChase();
    place(sim, v(28, 28), [v(3, 25)]);
    expect(tap(sim, 0, { x: 1, z: 0 })).toEqual([]);
    expect(sim.state.keepers[0]!.mode).toBe('run');
  });
});
