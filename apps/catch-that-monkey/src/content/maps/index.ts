// Map registry (SPEC §6.5, §9 "more maps per player count", §12.7): maps keyed by keeper count, a
// list per count. Append-only (BUILD_PLAN §2): add maps, never reorder or remove. The round machine
// picks from `mapsFor(keepers)`; `?map=<id>` (debug only, SPEC §12.11) picks by id.
import { TEST_ZOO_MAP } from './testZoo';
import { ZOO2_MAP } from './zoo2';
import { ZOO3_MAP } from './zoo3';
import { ZOO4_MAP } from './zoo4';
import { KEEPER_COUNTS, type KeeperCount, type MapDef } from './types';

export const MAPS: Readonly<Record<KeeperCount, readonly MapDef[]>> = {
  // CTM8: one zoo per keeper count. The test zoo (`test-zoo-4`) stays registered for `?map=test`.
  2: [ZOO2_MAP],
  3: [ZOO3_MAP],
  4: [ZOO4_MAP],
};

/**
 * Debug-only maps, never picked by the round machine: the spike's test zoo, reachable by `?map=test`
 * (or its id) so old checks and the camera lab keep a fixed map (SPEC §12.11).
 */
export const DEBUG_MAPS: readonly MapDef[] = [TEST_ZOO_MAP];

/** Every distinct map in the registry, in registry order. */
export function allMaps(): MapDef[] {
  const out: MapDef[] = [];
  for (const n of KEEPER_COUNTS) for (const m of MAPS[n]) if (!out.includes(m)) out.push(m);
  return out;
}

/** The maps for a keeper count; [] outside 2–4. */
export function mapsFor(keepers: number): readonly MapDef[] {
  return (KEEPER_COUNTS as readonly number[]).includes(keepers) ? MAPS[keepers as KeeperCount] : [];
}

/** A map by id (registry first, then the debug maps; `test` is the test zoo's alias). */
export function mapById(id: string): MapDef | undefined {
  const key = id === 'test' ? TEST_ZOO_MAP.id : id;
  return allMaps().find((m) => m.id === key) ?? DEBUG_MAPS.find((m) => m.id === key);
}

export { TEST_ZOO_MAP, ZOO2_MAP, ZOO3_MAP, ZOO4_MAP };
export type * from './types';
export { KEEPER_COUNTS } from './types';
