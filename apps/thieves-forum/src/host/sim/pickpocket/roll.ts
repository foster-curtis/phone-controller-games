// Low-weighted luck roll (SPEC §6.4 "Luck", §12.3 "Luck rolls"): `min + (max − min) × r^skew`, rounded
// down (the result is money). A small local copy for the pickpocket take: TF13 builds the shared
// `lowRoll` in `sim/economy/` in parallel; this one can be swapped for it after merge (BUILD_PLAN §8).
import type { Rng } from '@pcg/game-kit';

/** One roll in [min, max), weighted toward `min` by `skew` (2 = the §7 luck exponent). */
export function lowRoll(rng: Rng, [min, max]: readonly [number, number], skew: number): number {
  const r = rng.next();
  return Math.floor(min + (max - min) * Math.pow(r, skew));
}

/** The top quarter of the range: the phone's gold-edged "Lucky!" toast (SPEC §6.4). */
export const isLuckyRoll = (value: number, [min, max]: readonly [number, number]): boolean =>
  value >= min + 0.75 * (max - min);
