// Balance sheet (SPEC §7, §12): every tuning number, in seconds, meters and Hz unless named otherwise.
// Frozen at CTM0 (BUILD_PLAN §3): the key names are frozen (new keys additive, logged); the values
// are tuning and change freely here. Started from the spike's values; tuned in playtesting (C6).
// The player range is not here: it comes from game.meta.ts (PLATFORM decision #9).

export const BALANCE = {
  /** Sim rate. The loop is fixed-step (game-kit createFixedStep). */
  tickHz: 60,

  // ---- Round flow (§6.2) ----
  /** Escape intro, scripted (§6.2 step 4). */
  escapeIntroS: 3,
  /** Head start: keepers locked in, the round clock not yet running (§6.2 step 5). */
  headStartS: 10,
  /** Gate-open beat: spare keys, the door swings, "GO!" (§6.2 step 6). */
  gateOpenBeatS: 1,
  /** Round clock (§6.2). */
  roundS: 90,
  /** The chase loop speeds up at these seconds left (§6.16). */
  musicSpeedUpsS: [60, 30] as const,

  // ---- Movement and bodies (§6.4) ----
  /** Equal top speed for every body (decision #3). m/s. */
  runSpeed: 5.5,
  /** How fast velocity reaches the stick's target, m/s². Same for everyone. */
  accel: 40,
  /** Stick dead zone (length). */
  deadZone: 0.12,
  /** Body radii (circle bodies, §6.4). One character length = 2 × keeperRadius ≈ 1 m. */
  monkeyRadius: 0.45,
  keeperRadius: 0.5,

  // ---- The dive and the catch (§6.9) ----
  /** Dive: ~1.25 character lengths of travel over ~0.5 s. */
  diveS: 0.5,
  diveDistance: 1.3,
  /** Net center ahead of the keeper's body, and the net's catch radius. */
  netReach: 1.15,
  netRadius: 0.7,
  /** Catch window: the middle ~60% of the swing (fractions of diveS). */
  catchWindow: [0.2, 0.8] as const,
  /** Missed-dive recovery: the get-up plays over all of it (decision #63). */
  missRecoveryS: 1.0,

  // ---- Climbs and swings (§6.8) ----
  gateClimbS: 1.25,
  vineSwingS: 1.5,
  /** Catchable at the start and landing of a climb or swing. */
  climbCatchableS: 0.3,
  climbCooldownS: 2.0,
  /** How close the monkey must be to a closed gate or a vine end for CLIMB to light up. */
  climbReach: 1.5,
  /** Where a gate climb lands, from the gate's center line. */
  gateLandOffset: 1.2,

  // ---- Per-round randomization (§6.6, §7) ----
  /** Gates a map places by hand (map validator bound; each map lists its own). */
  gatesPerMap: [4, 8] as const,
  /** Closed gates per round as a fraction of the map's gates (each map's `closedGates` follows). */
  closedFraction: [1 / 3, 1 / 2] as const,
  /** Vines per round (each map's `vines` range follows, scaled with map size). */
  vinesPerRound: [2, 2] as const,
  /** Scaffold roll only: gates placed per round from the slots. CTM1 rolls every fixed gate. */
  gatesPerRound: [5, 7] as const,

  // ---- Overview map and distance meter (§6.7, §6.9) ----
  /** TV overview map height, fraction of the TV's height (~15–20%). */
  overviewTvHeight: 0.18,
  /** Phone overview map size, fraction of the phone's short side (~¼). */
  overviewPhoneSize: 0.25,
  /** Distance meter: the numbers glow red under this (decision #58). Meters. */
  meterGlowM: 15,
  /** Distance meter: brighter glow and shake under this (decision #58). Meters. */
  meterShakeM: 7,

  // ---- Maps (§6.5, CTM8) ----
  /** Map check: no walkable point is farther than this (path, m) from a loop around a structure. */
  maxRunToLoopM: 12,

  // ---- Endings and results (§6.9–§6.11) ----
  /** Catch cam, including the catcher getting up and gloating. */
  catchCamS: 3,
  /** The catcher's get-up before the gloat. */
  catchGetUpS: 0.8,
  victoryDanceS: 3,
  /** Results stay up until Continue or this long. */
  resultsS: 10,

  // ---- Lobby and disconnects (§6.14) ----
  /** Monkey reconnect window before the round is called off (decision #46). */
  monkeyReconnectS: 15,
  /** Countdown after the monkey comes back. */
  resumeCountdownS: 3,
  /** No monkey input for this long counts as a monkey drop (BUILD_PLAN §8). Milliseconds. */
  monkeyStallMs: 1500,

  // ---- Viewer (§2, §12.5) ----
  /** Snapshots per second to the monkey's phone (~15–20 Hz, latest-only). */
  snapshotHz: 20,
  /** How far behind the newest snapshot the phone draws the keepers. Milliseconds. */
  interpDelayMs: 100,
  /** A prediction error above this snaps instead of easing (meters). */
  predictSnapM: 1.5,
  /** Small prediction errors shrink by this fraction per second (exponential ease). */
  predictCorrectRate: 10,

  // ---- Quality defaults (§3, §12.8; CTM16 adds tiers). Phone values: tested at C1 (§12.1) ----
  /** Device pixel ratio cap on the TV and on the monkey's phone. */
  tvPixelRatio: 1.5,
  phonePixelRatio: 1.5,
  /** Real shadows on the TV; blob shadows on the phone. */
  tvShadows: true,
  phoneShadows: false,
  /** The monkey phone camera's far plane (meters). */
  phoneDrawDistanceM: 60,
  /** The monkey phone's frame cap (fps); 0 renders at the display's own rate. */
  phoneFpsCap: 0,
} as const;

export const TICK_S = 1 / BALANCE.tickHz;

/** Seconds → whole ticks (at least 1). */
export function ticks(seconds: number): number {
  return Math.max(1, Math.round(seconds * BALANCE.tickHz));
}
