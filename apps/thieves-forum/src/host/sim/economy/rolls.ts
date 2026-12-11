// Low-weighted money rolls (SPEC §6.4 "Luck", §12.3 "Luck rolls"): `min + (max − min) × r^k` with `r`
// uniform in [0, 1) from a seeded stream, so the median lands at ¼ of the range (k = 2) and the top
// quarter comes up ~13% of the time. A roll in the top quarter of its range is "Lucky!".
import type { Rng } from '@pcg/game-kit';
import type { Range } from '../../../content/types';
import { ECONOMY_TUNING } from './tuning';

/** `min + (max − min) × r^k` (SPEC §6.4); callers floor money. */
export function lowRoll(rng: Rng, min: number, max: number, k: number): number {
  return min + (max - min) * rng.next() ** k;
}

/** True when `value` sits in the top quarter of `range` (SPEC §6.4 "Lucky! +18 d"). */
export function isLucky(value: number, [min, max]: Range): boolean {
  return value >= min + (max - min) * ECONOMY_TUNING.luckyFrom;
}
