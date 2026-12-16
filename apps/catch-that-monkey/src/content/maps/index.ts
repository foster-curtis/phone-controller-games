// Map registry (SPEC §6.5, §9 "more maps per player count", §12.7): maps keyed by keeper count, a
// list per count. Append-only (BUILD_PLAN §2): add maps, never reorder or remove. The round machine
// picks from `mapsFor(keepers)`; `?map=<id>` (debug only, SPEC §12.11) picks by id. Until CTMR1's
// `zoo-r2`/`zoo-r3`/`zoo-r4` land, the v2 fixture fills every keeper count (BUILD_PLAN CTMR0).
import { FIXTURE_MAP } from './fixture';
import { KEEPER_COUNTS, type KeeperCount, type MapDef } from './types';

export const MAPS: Readonly<Record<KeeperCount, readonly MapDef[]>> = {
  2: [FIXTURE_MAP],
  3: [FIXTURE_MAP],
  4: [FIXTURE_MAP],
};

/** Debug-only maps, never picked by the round machine (`?map=<id>`, SPEC §12.11). */
export const DEBUG_MAPS: readonly MapDef[] = [FIXTURE_MAP];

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

/** A map by id (registry first, then the debug maps). */
export function mapById(id: string): MapDef | undefined {
  return allMaps().find((m) => m.id === id) ?? DEBUG_MAPS.find((m) => m.id === id);
}

export { FIXTURE_MAP };
export type * from './types';
export { BIOME_IDS, KEEPER_COUNTS } from './types';
