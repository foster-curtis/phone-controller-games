// Round clock and §6.11 stats read from sim state (SPEC §6.2, §6.11, §12.3). The sim records the
// raw counters as it steps (per-body distance, dives, misses, gates climbed, vines swung, the
// nearest-keeper ticks and the closest miss); these helpers derive the rest. Plain TS (SPEC §5).
import type { SimState } from './types';

/** Round clock elapsed, in ticks: 0 through the head start, then from "GO!" to the ending. */
export function roundClockTicks(s: Readonly<SimState>): number {
  if (s.simPhase === 'headStart' || s.chaseStartTick < 0) return 0;
  const now = s.endTick >= 0 ? s.endTick : s.tick;
  return Math.min(s.roundTicks, Math.max(0, now - s.chaseStartTick));
}

/** Monkey survival time (§6.11): from "GO!" to the catch, or the full round. Ticks. */
export function survivalTicks(s: Readonly<SimState>): number {
  return roundClockTicks(s);
}

/**
 * "Closest for longest" (§6.11): the keeper who was the nearest keeper to the monkey for the most
 * chase ticks; the lower index on a tie, -1 before anyone was.
 */
export function closestForLongest(s: Readonly<SimState>): number {
  let best = -1;
  let bestTicks = 0;
  s.stats.nearestTicks.forEach((t, i) => {
    if (t > bestTicks) {
      best = i;
      bestTicks = t;
    }
  });
  return best;
}
