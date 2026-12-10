// Balance sheet (SPEC §7): every tuning number the spike's sim uses, in seconds and meters.
// The build moves this to src/content/balance.ts; names stay, values are tuned in playtesting.

export const BALANCE = {
  /** Sim rate. The loop is fixed-step (game-kit createFixedStep). */
  tickHz: 60,
  /** Round clock (SPEC §6.2). */
  roundS: 90,

  /** Equal top speed for every body (decision #3). m/s. */
  runSpeed: 5.5,
  /** How fast velocity reaches the stick's target, m/s². Same for everyone. */
  accel: 40,
  /** Stick dead zone (length). */
  deadZone: 0.12,

  /** Body radii (circle bodies, §6.4). One character length = 2 × keeperRadius ≈ 1 m. */
  monkeyRadius: 0.45,
  keeperRadius: 0.5,

  /** Dive (§6.9): ~1.25 character lengths of travel over ~0.5 s. */
  diveS: 0.5,
  diveDistance: 1.3,
  /** Net center ahead of the keeper's body, and the net's catch radius. */
  netReach: 1.15,
  netRadius: 0.7,
  /** Catch window: the middle ~60% of the swing (fractions of diveS). */
  catchWindow: [0.2, 0.8] as const,
  /** Missed-dive recovery: down on the ground, the last part of it is the get-up. */
  missRecoveryS: 1.0,
  getUpS: 0.3,

  /** Climbs and swings (§6.8). */
  gateClimbS: 1.25,
  vineSwingS: 1.5,
  /** Catchable at the start and landing of a climb or swing. */
  climbCatchableS: 0.3,
  climbCooldownS: 2.0,
  /** How close the monkey must be to a closed gate or a vine end for CLIMB to light up. */
  climbReach: 1.5,
  /** Where a gate climb lands, from the gate's center line. */
  gateLandOffset: 1.2,

  /** Per-round randomization (§6.6, §7), test map sizes. */
  gatesPerRound: [5, 7] as const,
  closedFraction: [1 / 3, 1 / 2] as const,
  vinesPerRound: [2, 2] as const,

  /** Distance meter colors (§7): blue at ≥ far, red at ≤ near. */
  meterFar: 25,
  meterNear: 5,

  /** Ending shots (§7). */
  catchCamS: 2.5,
  victoryDanceS: 3,
} as const;

export const TICK_S = 1 / BALANCE.tickHz;

/** Seconds → whole ticks (at least 1). */
export function ticks(seconds: number): number {
  return Math.max(1, Math.round(seconds * BALANCE.tickHz));
}
