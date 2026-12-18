// Round machine constants (SPEC §6.2, §6.15, §7): phase lengths come from BALANCE; only the How to
// play card count is the round machine's own (the six cards of §6.15, howto1–howto6 in the 2D
// asset manifest).
import { BALANCE } from '../../content/balance';

/** How to play: one card per §6.15 outline item. */
export const RULES_CARDS = 6;

/** Phase timer lengths in ms at timeScale 1 (SPEC §7). */
export const PHASE_MS = {
  intro: BALANCE.escapeIntroS * 1000,
  headStart: BALANCE.headStartS * 1000,
  go: BALANCE.goBeatS * 1000,
  catchCam: BALANCE.catchCamS * 1000,
  victoryDance: BALANCE.victoryDanceS * 1000,
  results: BALANCE.resultsS * 1000,
  /** The monkey's reconnect window (§6.14, decision #46). */
  monkeyWindow: BALANCE.monkeyReconnectS * 1000,
  /** "Back in… 3" after the pause (§6.14). */
  resume: BALANCE.resumeCountdownS * 1000,
  /** "Round called off" before the lobby (a presentation beat, BUILD_PLAN §8 [CTM11]). */
  calledOff: 3000,
} as const;
