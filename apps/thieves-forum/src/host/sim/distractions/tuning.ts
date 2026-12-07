// TF13 build tuning for the coin toss (SPEC §6.9, §6.10 technique 5): the numbers §7 and `balance.toss`
// don't give, kept in one place. Not frozen; starting values judged at C5. Move them into
// `src/content/balance.ts` when its owner next edits it (BUILD_PLAN §8 [TF13]). Units: ms, tiles.

export const TOSS_TUNING = {
  /** The thrower stands still for the throw (wind-back, forward swing), ms. */
  throwMs: 600,
  /** A landed coin nobody claimed is picked up by whoever is nearest after this long, ms. */
  coinLifeMs: 6000,
  /** NPCs within this distance of a landed coin may chase it (`npcs.coinChaseChance`), tiles. */
  chaseRadius: 4,
  /** An NPC this close to an unclaimed coin picks it up, tiles. */
  pickReach: 0.5,
  /** The coin's radius when it lands (kept out of stall footprints), tiles. */
  coinRadius: 0.15,
  /** A stick shorter than this aims by the character's facing instead (SPEC §6.9). */
  aimDeadZone: 0.1,
} as const;
