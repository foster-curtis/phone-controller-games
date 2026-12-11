// Economy-harness bot tuning (SPEC §12.9, BUILD_PLAN TF17, TF17-fix-1, TF17-fix-2, TF17-fix-3). Not §7 values: these model how
// a person plays (reaction times, how well they read the merchant's facing, how often they notice a
// theft on the TV, how long they take to tap), so the report shows them as its inputs. Bots never run
// in a real match (SPEC §6.1).

export const BOT_TUNING = {
  /** Stick magnitude for walking (the walk band is 0.4–0.85), for catching up, and for rushing (jog). */
  walkStick: 0.65,
  hurryStick: 0.84,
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
  /** Chance per wind-up, × (1 − skill), that the bot misses it at first and reacts this much later. */
  missWindup: { chance: 0.3, lateMs: 600 },
  /** Standing at a counter before acting, ms (looking at the stall view). */
  browseBeatMs: [500, 1800] as const,
  /** How long a thief waits at a counter for a window before giving up, ms (C4 rules, §6.6). */
  patienceMs: [8000, 20_000] as const,
  /**
   * Reading the merchant's facing on the TV (SPEC §6.6 front arc): the bot judges "he's facing me" with
   * an arc off by up to ± `arcErrDeg` × (1 − skill), drawn once per visit, so an unskilled thief now and
   * then grabs inside his real arc (caught at once) or passes up a safe window.
   */
  arcErrDeg: 40,
  /** Chance per visit that a thief who gets the merchant's dialog asks about a back-shelf item. */
  askChance: 0.6,
  /** Grabs longer than this are skipped (too exposed), ms. */
  maxGrabMs: 3200,
  /**
   * Judging time on the TV (TF17-fix-2, SPEC §6.6, §11 #47): how long until his next glance, read off
   * by up to ± `timeErr` × (1 − skill) of the real time, drawn once per counter visit. A bot starts only a grab its read says finishes in time (some don't).
   */
  timeErr: 0.4,
  /**
   * The Ask about turn-back is rolled per ask in 0.5–3 s (TF17-fix-3, SPEC §11 #48) and nobody can know
   * it: each counter visit the bot bets he turns back at a fraction of that range drawn uniformly in
   * `min` … `max − skillCut × skill` (a skilled player bets more cautiously), and starts only a counter
   * grab that its bet says finishes first. `timeErr` no longer applies to it.
   */
  askGuess: { min: 0.2, max: 0.9, skillCut: 0.3 },
  /** From seeing him turn for the shelf to starting a grab, `max − (max − min) × skill`, ms. */
  askStartMs: { min: 200, max: 600 },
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
  pocketStillWeight: 2,
  /** Where to stand behind a victim, tiles behind their back (reach is 1.1). */
  behindDist: 0.6,
  /**
   * Walking with the victim during a PICKPOCKET hold (C4, SPEC §6.8): the stick asks for the victim's
   * velocity plus `followGain` (+ `followGainSkill` × skill) per second of the gap to the spot behind
   * them, aimed with a jitter of ± `followJitterDeg` × (1 − skill).
   */
  followGain: 1.5,
  followGainSkill: 2,
  followJitterDeg: 25,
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
  /**
   * Coin toss to set up a pickpocket (C4, SPEC §6.9: coins attract shoppers): toss from within
   * `tossFrom` tiles of a shopper, wait up to `tossWaitMs` for a claimant, then pickpocket it while it
   * picks the coin up; with no claimant, pick the coin back up.
   */
  tossFrom: 3.5,
  tossLook: 12,
  tossWaitMs: 5000,
  /** A free bot goes for a lying coin nobody is picking up within this range, with this chance. */
  coinLook: 6,
  coinChance: 0.5,
  pickUpTimeoutMs: 8000,
} as const;
