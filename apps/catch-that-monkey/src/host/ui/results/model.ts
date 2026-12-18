// Results view model (SPEC §6.11, BUILD_PLAN CTM13): everything the screen shows, derived from a
// `RoundRecord` as plain data so the stat rules are testable without the DOM.
import { PLAYER_COLOR_IDS, type PlayerColorId } from '../../../shared/theme';
import type { RoundRecord } from '../../round/types';

export const HEADLINE_KEEPERS = 'KEEPERS WIN!';
export const HEADLINE_MONKEY = 'THE MONKEY ESCAPES!';

export interface KeeperResult {
  id: string;
  name: string;
  color: PlayerColorId;
  distanceM: number;
  dives: number;
  misses: number;
  /** Made the catch (caught rounds only). */
  catcher: boolean;
  /** The nearest keeper to the monkey for the most time. */
  closest: boolean;
}

export interface ResultsModel {
  outcome: RoundRecord['outcome'];
  headline: string;
  survivalMs: number;
  monkey: { id: string; name: string; distanceM: number };
  keepers: KeeperResult[];
  /** "Sam missed by 0.4 m", or null when nobody missed. */
  nearMiss: string | null;
}

/** The keeper with the most nearest-to-monkey time (ties: the first; none if nobody was nearest). */
export function closestForLongestId(record: RoundRecord, keeperIds: string[]): string | null {
  let best: string | null = null;
  let bestMs = 0;
  for (const id of keeperIds) {
    const ms = record.stats[id]?.nearestMs ?? 0;
    if (ms > bestMs) {
      best = id;
      bestMs = ms;
    }
  }
  return best;
}

/** "0.4 m": one decimal, never rounding a miss down to "0.0". */
export const formatMiss = (m: number): string =>
  `${Math.max(0.1, Math.round(m * 10) / 10).toFixed(1)} m`;

export function resultsModel(
  record: RoundRecord,
  names: Record<string, string>,
  colors: Record<string, PlayerColorId> = {},
): ResultsModel {
  const caught = record.outcome === 'caught';
  const keeperIds = Object.keys(record.stats).filter((id) => id !== record.monkeyId);
  const closestId = closestForLongestId(record, keeperIds);
  const keepers = keeperIds.map((id, i): KeeperResult => {
    const s = record.stats[id];
    return {
      id,
      name: names[id] ?? 'Keeper',
      color: colors[id] ?? PLAYER_COLOR_IDS[i % PLAYER_COLOR_IDS.length]!,
      distanceM: s?.distanceM ?? 0,
      dives: s?.dives ?? 0,
      misses: s?.misses ?? 0,
      catcher: caught && record.catcherId === id,
      closest: id === closestId,
    };
  });
  const anyMiss = keepers.some((k) => k.misses > 0);
  const nm = record.nearMiss;
  return {
    outcome: record.outcome,
    headline: caught ? HEADLINE_KEEPERS : HEADLINE_MONKEY,
    survivalMs: record.survivalMs,
    monkey: {
      id: record.monkeyId,
      name: names[record.monkeyId] ?? 'Monkey',
      distanceM: record.stats[record.monkeyId]?.distanceM ?? 0,
    },
    keepers,
    nearMiss:
      nm && anyMiss
        ? `${names[nm.keeperId] ?? 'A keeper'} missed by ${formatMiss(nm.distanceM)}`
        : null,
  };
}
