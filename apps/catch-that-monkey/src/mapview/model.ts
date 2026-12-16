// Map viewer model (BUILD_PLAN CTM8, CTMR0; SPEC §6.5–§6.6, §12.7): one map's compiled form and the
// numbers the side panel shows. Rev 7 maps have no per-round roll, so there is no seed. CTMR7
// rebuilds the viewer (map checks, junctions, heights). Pure, no DOM.
import type { MapDef } from '../content/maps';
import { toZooMap, type ZooMap } from '../shared/sim/map';

export interface MapStats {
  def: MapDef;
  map: ZooMap;
  areaM2: number;
}

const statsCache = new Map<string, MapStats>();

export function mapStats(def: MapDef): MapStats {
  const hit = statsCache.get(def.id);
  if (hit) return hit;
  const stats: MapStats = { def, map: toZooMap(def), areaM2: def.across * def.across };
  statsCache.set(def.id, stats);
  return stats;
}
