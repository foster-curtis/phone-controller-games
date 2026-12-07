// Pickpocket build tuning the §7 sheet doesn't give (SPEC §6.8): when in the hold an NPC victim's glance
// may start, and how long it points and shouts. Kept here because `src/content/` is not TF14's to grow
// (BUILD_PLAN §8 [TF14]); move into `balance.npcGlance` when its owner next edits it.
export const PICKPOCKET_TUNING = {
  /** Earliest wind-up start, as a share of the hold ("partway through the hold"). */
  glanceFrom: 0.15,
  /** The look must start at least this share of the hold before it completes. */
  glanceMargin: 0.1,
  /** The NPC points and shouts "THIEF!" this long (the merchant's shout, MERCHANT_TUNING.shoutMs). */
  shoutMs: 2500,
} as const;
