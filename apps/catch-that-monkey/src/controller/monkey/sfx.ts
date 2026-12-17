// The monkey phone's sound (SPEC §6.16, §12.9): a few quiet cues of its own (slide, catch, time up),
// ZzFX inside the monkey's lazy chunk. `noopSfx` until CTM14 builds the engine; keeper phones never
// load this file (it lives in the monkey's chunk).
import { noopSfx, type Sfx } from '../../shared/sfx';

/** The monkey phone's `Sfx`. CTM14 replaces the body. */
export function createMonkeySfx(): Sfx {
  return noopSfx;
}
