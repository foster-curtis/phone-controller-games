// The round record (SPEC §6.11, §9 "scored matches"): a tally of the host sim's events during the
// round (dives, misses and their net gaps, finished climbs and swings, the door opening, the
// ending), finished with the sim's end-of-round totals (distance, nearest-keeper time) that no
// event carries. Kept in room state (`Room.lastRecord`) for v2 scored matches.
import { BALANCE } from '../../content/balance';
import type { SimEvent } from '../../shared/sim/types';
import type { ActiveRound, PlayerStats, RoundRecord } from './types';

/** What the sim knows at the round's end that its events don't carry (read once, at the ending). */
export interface SimTotals {
  monkeyDistanceM: number;
  /** Sim keeper index order. */
  keeperDistanceM: readonly number[];
  /** Time each keeper was the nearest keeper to the monkey, ms (closest for longest). */
  keeperNearestMs: readonly number[];
}

export interface Tally {
  doorTick: number | null;
  gatesClimbed: number;
  vinesSwung: number;
  dives: number[];
  misses: number[];
  closestMiss: (number | null)[];
}

export function createTally(keepers: number): Tally {
  return {
    doorTick: null,
    gatesClimbed: 0,
    vinesSwung: 0,
    dives: Array<number>(keepers).fill(0),
    misses: Array<number>(keepers).fill(0),
    closestMiss: Array<number | null>(keepers).fill(null),
  };
}

/** Counts one stats event; endings are handled by the round machine. */
export function tallyEvent(t: Tally, e: SimEvent): void {
  switch (e.type) {
    case 'doorOpen':
      t.doorTick ??= e.tick;
      return;
    case 'diveStart':
      if (e.keeper in t.dives) t.dives[e.keeper]!++;
      return;
    case 'miss': {
      if (!(e.keeper in t.misses)) return;
      t.misses[e.keeper]!++;
      const prev = t.closestMiss[e.keeper];
      if (prev === null || prev === undefined || e.netDistance < prev) {
        t.closestMiss[e.keeper] = e.netDistance;
      }
      return;
    }
    case 'climbLand':
      // Counted on landing, as the sim's own counters do: a monkey caught mid-climb didn't make it.
      if (e.kind === 'gate') t.gatesClimbed++;
      else t.vinesSwung++;
      return;
    default:
      return;
  }
}

const tickMs = (ticks: number) => (ticks * 1000) / BALANCE.tickHz;

export type Ending =
  { outcome: 'caught'; tick: number; keeper: number } | { outcome: 'timeUp'; tick: number };

export function finishRecord(
  round: ActiveRound,
  roundTicks: number,
  t: Tally,
  ending: Ending,
  totals: SimTotals,
): RoundRecord {
  const fullMs = tickMs(roundTicks);
  const survivalMs =
    ending.outcome === 'timeUp'
      ? fullMs
      : Math.min(fullMs, Math.max(0, tickMs(ending.tick - (t.doorTick ?? ending.tick))));
  const blank = (): PlayerStats => ({
    distanceM: 0,
    dives: 0,
    misses: 0,
    nearestMs: 0,
    closestMissM: null,
    gatesClimbed: 0,
    vinesSwung: 0,
  });
  const stats: Record<string, PlayerStats> = {
    [round.monkey]: {
      ...blank(),
      distanceM: totals.monkeyDistanceM,
      gatesClimbed: t.gatesClimbed,
      vinesSwung: t.vinesSwung,
    },
  };
  let longest: { id: string; ms: number } | null = null;
  let nearMiss: RoundRecord['nearMiss'] = null;
  round.keepers.forEach((id, i) => {
    const nearestMs = totals.keeperNearestMs[i] ?? 0;
    const closestMissM = t.closestMiss[i] ?? null;
    stats[id] = {
      ...blank(),
      distanceM: totals.keeperDistanceM[i] ?? 0,
      dives: t.dives[i] ?? 0,
      misses: t.misses[i] ?? 0,
      nearestMs,
      closestMissM,
    };
    // Ties keep the lower keeper index (strict comparisons).
    if (nearestMs > 0 && (!longest || nearestMs > longest.ms)) longest = { id, ms: nearestMs };
    if (closestMissM !== null && (!nearMiss || closestMissM < nearMiss.distanceM)) {
      nearMiss = { keeperId: id, distanceM: closestMissM };
    }
  });
  return {
    roundId: round.roundId,
    mapId: round.mapId,
    monkeyId: round.monkey,
    outcome: ending.outcome,
    survivalMs,
    catcherId: ending.outcome === 'caught' ? (round.keepers[ending.keeper] ?? null) : null,
    stats,
    closestForLongestId: (longest as { id: string } | null)?.id ?? null,
    nearMiss,
  };
}
