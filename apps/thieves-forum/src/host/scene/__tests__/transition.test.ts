// The transition's fade (SPEC §6.14; scene/transition.ts): black rises over the end of the rush and is
// full just before the next round, and the scene's mirrored timings match the match and the sim.
import { describe, expect, it } from 'vitest';
import { MATCH_TUNING } from '../../match/tuning';
import { STEP_MS } from '../../sim/types';
import { FADE_END_BEFORE_MS, FADE_MS, fadeAlpha, TICK_MS, TRANSITION_MS } from '../transition';

describe('transition fade (SPEC §6.14)', () => {
  it('mirrors the match transition and the sim step', () => {
    expect(TRANSITION_MS).toBe(MATCH_TUNING.transitionMs);
    expect(TICK_MS).toBe(STEP_MS);
  });

  it('is clear through the rush, then fades to black before the round ends', () => {
    const fullAt = TRANSITION_MS - FADE_END_BEFORE_MS;
    expect(fadeAlpha(0)).toBe(0);
    expect(fadeAlpha(fullAt - FADE_MS)).toBe(0);
    expect(fadeAlpha(fullAt - FADE_MS / 2)).toBeCloseTo(0.5);
    expect(fadeAlpha(fullAt)).toBe(1);
    expect(fadeAlpha(TRANSITION_MS + 1000)).toBe(1);
  });
});
