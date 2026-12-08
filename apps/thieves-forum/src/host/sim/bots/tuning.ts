// Economy-harness bot tuning (SPEC §12.9, BUILD_PLAN TF17). Not §7 values: these model how a person
// plays (reaction times, how often they notice a theft on the TV, how long they take to tap), so the
// report shows them as its inputs. Bots never run in a real match (SPEC §6.1).

export const BOT_TUNING = {
  /** Stick magnitude for walking (the walk band is 0.4–0.85) and for rushing (jog). */
  walkStick: 0.65,
  rushStick: 1,
  /** Close enough to a goal to stop, tiles. */
  arrive: 0.25,
  /** Re-plan a path at least this often, ticks; or when the goal moves this far, tiles. */
  replanTicks: 90,
  replanMove: 0.6,
  /**
   * Reaction to a glance wind-up aimed at the bot's steal, ms: `max − (max − min) × skill`, plus a
   * uniform jitter of ± `reactJitterMs`. Wind-ups are 700 ms (balance), so skill 0.5 mostly lets go.
   */
  reactMs: { min: 250, max: 950 },
  reactJitterMs: 150,
  /** Standing at a counter before acting, ms (looking at the stall view). */
  browseBeatMs: [500, 1800] as const,
  /** A careful bot waits for one glance to pass before grabbing, up to this long, ms. */
  carefulWaitMs: 6000,
  /** Grabs longer than this are skipped (too exposed), ms. */
  maxGrabMs: 3200,
  /** After a grab at a stall, the chance to try another item there. */
  againChance: 0.35,
  /** Task time-outs, ms. */
  walkTimeoutMs: 20_000,
  pocketTimeoutMs: 12_000,
  catchTimeoutMs: 4000,
  /** Pickpocket targets: within this distance, tiles; a player victim's weight vs an NPC's 1. */
  pocketRange: 20,
  pocketPlayerWeight: 0.25,
  /** Standing NPCs are easier marks: their weight is multiplied by this. */
  pocketStillWeight: 3,
  /** Where to stand behind a victim, tiles behind their back. */
  behindDist: 0.7,
  /**
   * Chance to notice a steal on the TV, `base + perSkill × skill`. A grab looks like browsing (SPEC
   * §6.7), so it is rarely spotted; the pickpocket reach is a visible pose (SPEC §6.21).
   */
  noticeGrab: { base: 0.05, perSkill: 0.25 },
  noticePocket: { base: 0.15, perSkill: 0.45 },
  /** A wrong suspicion (someone merely browsing): chance per second × (1 − skill). */
  falseSuspectPerS: 0.03,
  /** A suspect is acted on only while fresh, ms. */
  suspectFreshMs: 2500,
  /** In-person Catch! only when the suspect is this close at the decision, tiles. */
  catchRange: 3.5,
  /** Tip sheet: time to find and tap the suspect, `max − (max − min) × skill`, ms. */
  tipTapMs: { min: 1200, max: 3500 },
  /** Sell to a nearby NPC that wants a pack item: look this far, tiles. */
  sellLook: 15,
  /** Pack weight at which a thief frees room at the pawnbroker. */
  pawnFrom: 12,
  /** Pawn down to this weight. */
  pawnTo: 8,
  /** Idle beat between tasks, ms; wander legs for bots with nothing to do, ms. */
  idleMs: [300, 1500] as const,
  wanderMs: [3000, 8000] as const,
  /** Coin toss: wait this long for the merchant to step out before grabbing the counter, ms. */
  tossWaitMs: 4000,
} as const;
