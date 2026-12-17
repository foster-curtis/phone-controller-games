// Map registry (SPEC §6.5, §9 "more maps per player count", §12.7): maps keyed by keeper count, a
// list per count. Append-only (BUILD_PLAN §2): add maps, never reorder or remove. The round machine
// picks from `mapsFor(keepers)`; `?map=<id>` (debug only, SPEC §12.11) picks by id, so any ring count
// plays with any keeper count (#71). The generated zoos `zoo-r2`/`zoo-r3`/`zoo-r4` (CTMR1) replace
// the v2 fixture, which stays reachable by id. Since C3 (CTMR1-fix-2) no keeper count picks `zoo-r2`;
// it stays in `allMaps()` so `mapById` and the viewers still find it.
import { BALANCE } from '../balance';
import { FIXTURE_MAP } from './fixture';
import { generateZoo } from './generate';
import { KEEPER_COUNTS, type KeeperCount, type MapDef, type RingCount } from './types';

/** The three zoo sizes, built once at load from the layout definition and BALANCE (SPEC §6.5). */
export const ZOO_R2: MapDef = generateZoo(2);
export const ZOO_R3: MapDef = generateZoo(3);
export const ZOO_R4: MapDef = generateZoo(4);
const ZOOS: Readonly<Record<RingCount, MapDef>> = { 2: ZOO_R2, 3: ZOO_R3, 4: ZOO_R4 };

export const MAPS: Readonly<Record<KeeperCount, readonly MapDef[]>> = {
  2: [ZOOS[BALANCE.ringsByKeepers[2]]],
  3: [ZOOS[BALANCE.ringsByKeepers[3]]],
  4: [ZOOS[BALANCE.ringsByKeepers[4]]],
};

/** Debug-only maps, never picked by the round machine (`?map=<id>`, SPEC §12.11). */
export const DEBUG_MAPS: readonly MapDef[] = [FIXTURE_MAP];

/** Every distinct map in the registry: the three zoos by ring count, then any others by keeper count. */
export function allMaps(): MapDef[] {
  const out: MapDef[] = [ZOO_R2, ZOO_R3, ZOO_R4];
  for (const n of KEEPER_COUNTS) for (const m of MAPS[n]) if (!out.includes(m)) out.push(m);
  return out;
}

/** The maps for a keeper count; [] outside 2–4. */
export function mapsFor(keepers: number): readonly MapDef[] {
  return (KEEPER_COUNTS as readonly number[]).includes(keepers) ? MAPS[keepers as KeeperCount] : [];
}

/** A map by id (registry first, then the debug maps). */
export function mapById(id: string): MapDef | undefined {
  return allMaps().find((m) => m.id === id) ?? DEBUG_MAPS.find((m) => m.id === id);
}

export { FIXTURE_MAP };
export { generateZoo, balanceDims, type ZooDims } from './generate';
export type * from './types';
export { BIOME_IDS, KEEPER_COUNTS } from './types';
