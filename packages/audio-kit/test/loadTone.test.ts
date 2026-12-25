// The real Tone import (SPEC §6.10.6): Tone's own AudioContext is closed once, never a bound one.
import { expect, it, vi } from 'vitest';
import { loadTone } from '../src/music/loadTone';

const dispose = vi.hoisted(() => vi.fn());
vi.mock('tone', () => ({ getContext: () => ({ dispose }) }));

it('closes the AudioContext Tone makes on import, once', async () => {
  const first = await loadTone();
  const second = await loadTone();
  expect(second).toBe(first);
  expect(dispose).toHaveBeenCalledTimes(1);
});
