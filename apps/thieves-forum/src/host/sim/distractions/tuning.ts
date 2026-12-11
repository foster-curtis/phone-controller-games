// TF13 build tuning for the coin toss (SPEC §6.9, §6.10 technique 5): the numbers §7 and `balance.toss`
// don't give, kept in one place. Not frozen; starting values judged at C5. Move them into
// `src/content/balance.ts` when its owner next edits it (BUILD_PLAN §8 [TF13]). Units: ms, tiles.

export const TOSS_TUNING = {
  /** The thrower stands still for the throw (wind-back, forward swing), ms. */
  throwMs: 600,
  /** The coin's radius when it lands (kept out of stall footprints), tiles. */
  coinRadius: 0.15,
  /** A stick shorter than this aims by the character's facing instead (SPEC §6.9). */
  aimDeadZone: 0.1,
} as const;

// TF13-fix-1 build tuning for coins on the ground (SPEC §6.9, §6.10, §7; §11 #40, #41, #46): the
// numbers `balance.coins` doesn't give. Not frozen; move them into `balance.coins` when its owner next
// edits it (BUILD_PLAN §8 [TF13-fix-1]). Units: ms, tiles, chances 0..1.
export const COIN_TUNING = {
  /**
   * A passing NPC that sees a coin someone already claimed also goes for it with this chance (one
   * extra claimant at most), so NPCs race NPCs too and losing a race is no player tell (§11 #46).
   */
  secondClaimChance: 0.25,
  /** At most this many NPCs walk to one coin at once (the claimant plus a second, §11 #46). */
  maxNpcClaimants: 2,
  /** A Pick up walk (or an NPC walk) counts as arrived at the side spot within this, tiles. */
  arrive: 0.15,
  /** A player's Pick up walk slows down inside this distance of the spot, like an NPC's, tiles. */
  slowRadius: 0.6,
  /** A Pick up walk that hasn't arrived after this long gives up (blocked), ms. */
  walkGiveUpMs: 5000,
  /** A dropped coin lands this far behind the walker's heel, tiles. */
  dropBehind: 0.3,
  /** Only an NPC walking at least this fast drops a coin (it never notices), tiles/s. */
  dropMinSpeed: 0.3,
} as const;
