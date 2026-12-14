// Map viewer model (BUILD_PLAN CTM8, SPEC §6.5–§6.6, §12.7): one map + one seed's roll, with the
// validator's verdict and the layout analysis the side panel shows. Pure, no DOM.
import {
  allOpen,
  countLoops,
  runToLoop,
  structuresOf,
  walkableArea,
  walkGrid,
  type RunReport,
  type Structure,
} from '../content/maps/analysis';
import type { MapDef, RoundLayout } from '../content/maps';
import { generateLayout, validateLayout, type Validation } from '../shared/sim/layout';
import { toZooMap, type ZooMap } from '../shared/sim/map';
import type { NavGrid } from '../shared/sim/nav';

/** What never changes for a map: its compiled form and the all-gates-open analysis. */
export interface MapStats {
  def: MapDef;
  map: ZooMap;
  structures: Structure[];
  /** Every gate open, no vines: the map as designed. */
  open: RunReport;
  loopsOpen: number;
  areaM2: number;
  walkableM2: number;
}

export interface RollView {
  stats: MapStats;
  seed: number;
  layout: RoundLayout;
  validation: Validation;
  /** Loops with this roll's closed gates and vine trunks standing. */
  loops: number;
  /** Per structure id: the tightest loop band (m) this roll, or null. */
  bands: Map<string, number | null>;
  /** The walk grid for this roll (a keeper's body, enclosure door shut): the walkable space. */
  grid: NavGrid;
}

const statsCache = new Map<string, MapStats>();

export function mapStats(def: MapDef): MapStats {
  const hit = statsCache.get(def.id);
  if (hit) return hit;
  const map = toZooMap(def);
  const structures = structuresOf(def);
  const layout = allOpen(map);
  const stats: MapStats = {
    def,
    map,
    structures,
    open: runToLoop(map, structures, layout),
    loopsOpen: countLoops(walkGrid(map, layout)),
    areaM2: def.boundary.width * def.boundary.depth,
    walkableM2: walkableArea(map, layout),
  };
  statsCache.set(def.id, stats);
  return stats;
}

/** One seed's roll on a map: deterministic (SPEC §6.6), validated, analysed. */
export function rollView(def: MapDef, seed: number): RollView {
  const stats = mapStats(def);
  const layout = generateLayout(stats.map, seed);
  const validation = validateLayout(stats.map, layout);
  const grid = walkGrid(stats.map, layout);
  // The analysis for the roll covers the named landmarks and the enclosure: what the panel lists.
  const named = stats.structures.filter((s) => s.kind !== 'prop');
  const report = runToLoop(stats.map, named, layout);
  return {
    stats,
    seed,
    layout,
    validation,
    loops: countLoops(grid),
    bands: report.perStructure,
    grid,
  };
}
