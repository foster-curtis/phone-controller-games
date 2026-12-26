// TF9 build tuning for guards and catches (SPEC §6.12, §6.13): the numbers §7 doesn't give, kept in one
// place beside the code (src/content/ isn't TF9's; BUILD_PLAN §8). Not frozen; starting values judged at
// C2. Every §7 value stays in src/content/balance.ts. Units: ms and tiles.

export const GUARD_TUNING = {
  /** How long the red "!" shows over a guard after a spot (SPEC §6.12). */
  bangMs: 1200,
  /** A guard counts as at a patrol point (or the stocks front) within this distance. */
  arrive: 0.3,
  /** The caught beat (starburst, catch pose) before the march starts or the thief is let go. */
  caughtMs: 900,
  /**
   * Last resort: the march locks the thief in from wherever they are after this long. The longest walk
   * on the map takes about 22 s, so only a real jam reaches it.
   */
  marchMaxMs: 30_000,
  /** The second of the pair walks this far behind the first on the march. */
  marchGap: 0.8,
  /** The first of the pair stops for the second when they are further apart than this. */
  marchWait: 1.6,
  /** Where a thief stands to be locked in or let out: this far in front of the stocks. */
  stocksFront: 0.7,
} as const;
