// Map registry (SPEC §6.5, §9 "more maps per player count", §12.7): maps keyed by keeper count, a
// list per count. Append-only (BUILD_PLAN §2): add maps, never reorder or remove. The round machine
// picks from `mapsFor(keepers)`; `?map=<id>` (debug only, SPEC §12.11) picks by id.
import { TEST_ZOO_MAP } from './testZoo';
import { KEEPER_COUNTS, type KeeperCount, type MapDef } from './types';

export const MAPS: Readonly<Record<KeeperCount, readonly MapDef[]>> = {
  // CTM8 adds zoo2, zoo3 and zoo4; the test zoo serves every count until then.
  2: [TEST_ZOO_MAP],
  3: [TEST_ZOO_MAP],
  4: [TEST_ZOO_MAP],
};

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

export function mapById(id: string): MapDef | undefined {
  return allMaps().find((m) => m.id === id);
}

export { TEST_ZOO_MAP };
export type * from './types';
export { KEEPER_COUNTS } from './types';
