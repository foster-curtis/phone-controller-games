// TF13 build tuning for the economy (SPEC §6.4, §6.17): the numbers §7 and `balance` don't give, kept in
// one place. Not frozen; starting values judged at C5. Move them into `src/content/balance.ts` when its
// owner next edits it (BUILD_PLAN §8 [TF13]). Units: tiles, fractions.

export const ECONOMY_TUNING = {
  /** SELL applies within this distance of an NPC shopper, tiles (SPEC §6.17 "beside a shopper"). */
  sellReach: 1.5,
  /** An open sell sheet stays open while its buyer is within this distance, tiles. */
  sellKeep: 2.5,
  /** A roll in the top quarter of its range is "Lucky!" (SPEC §6.4 gold-edged toast). */
  luckyFrom: 0.75,
} as const;
