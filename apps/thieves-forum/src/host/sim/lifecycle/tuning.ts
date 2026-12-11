// Lifecycle build values (SPEC §6.14, §6.18) the §7 sheet doesn't give: the walk-on's NPC-driven time
// on screen, how close a guard may be to a walk-on's entry, and the round-transition rush's beats. Kept
// beside the system (BUILD_PLAN §8 [TF16]); move into `balance.ts` when its owner next edits it.
export const LIFECYCLE_TUNING = {
  walkOn: {
    /** NPC behavior drives the joiner this long once on screen, then the phone takes over (~1.5 s). */
    onScreenMs: 1500,
    /** An entry with a guard this close (tiles) to its first on-screen point isn't chosen. */
    guardClear: 8,
  },
  rush: {
    /** Players start running this long after the main guard's "!" (a beat to see it). */
    reactMs: 400,
    /** Gate guards burst in one behind another, this far apart (tiles) in the gate aisle. */
    gateGap: 1.2,
    /** A player stops this far (tiles) past the lane end, out of sight. */
    offMap: 2.5,
    /** A runner drops a waypoint within this distance (tiles). */
    waypoint: 0.4,
  },
} as const;
