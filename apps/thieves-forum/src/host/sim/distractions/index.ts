// Distractions (SPEC §6.9): the handler list, run in order. Coin toss is v1's only handler (TF13,
// `coinToss.ts`); a noisy distraction is a second handler later (§9 prep).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import type { StepContext } from '../systems';
import { coinToss } from './coinToss';
import type { DistractionHandler } from './types';

export { DISTRACTION_IDS } from './types';
export type { DistractionHandler, DistractionId } from './types';
export { aimOf, coinToss } from './coinToss';
export { TOSS_TUNING } from './tuning';

/** Coin toss first (SPEC §9 prep). Append-only. */
export const DISTRACTIONS: readonly DistractionHandler[] = [coinToss];

export function step(ctx: StepContext): void {
  for (const h of DISTRACTIONS) h.step(ctx);
}
