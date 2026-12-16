// Map viewer model (BUILD_PLAN CTM8, CTMR0, CTMR7; SPEC §6.5–§6.6, §12.7): one map's compiled form,
// the size numbers and the CTMR1 map-check results the side panel shows. Rev 7 maps have no
// per-round roll, so there is no seed. Pure, no DOM.
import { BALANCE } from '../content/balance';
import {
  bridges,
  degrees,
  ledgeFindings,
  longestJunctionGap,
  pathGraph,
  pathWalk,
  quarterTurnMisfits,
  slideFindings,
  unreachable,
} from '../content/maps/checks';
import type { MapDef } from '../content/maps';
import type { Vec2 } from '../shared/sim/geom';
import { toZooMap, type ZooMap } from '../shared/sim/map';

/** Junction spacing limit: the top of the 2–3 s band at run speed, +20% (BUILD_PLAN §8 Q3/Q4). */
export const MAX_JUNCTION_GAP_M = BALANCE.junctionSpacingS[1] * BALANCE.runSpeed * 1.2;

export interface CheckRow {
  id: string;
  label: string;
  ok: boolean;
  detail: string;
}

export interface SizeStats {
  /** Flat-to-flat size of the octagon wall, meters. */
  across: number;
  ringRadii: number[];
  ringHeights: number[];
  blocks: number;
  slides: number;
  ramps: number;
  ledges: number;
  /** Junctions (path-graph nodes) and the spacing between neighbours along a path, meters. */
  junctions: number;
  junctionMin: number;
  junctionMax: number;
  junctionLimit: number;
  /** Highest ground (floors, rings, plaza), meters. */
  maxHeight: number;
}

export interface MapStats {
  def: MapDef;
  map: ZooMap;
  areaM2: number;
  size: SizeStats;
  checks: CheckRow[];
  /** Junction positions (path-graph nodes; node 0 is the plaza), for the dots. */
  junctions: Vec2[];
}

function sizeStats(def: MapDef): SizeStats {
  const g = pathGraph(def);
  const deg = degrees(g);
  let min = Infinity;
  let max = 0;
  for (const e of g.edges) {
    if (deg[e.a]! < 3 || deg[e.b]! < 3) continue;
    min = Math.min(min, e.len);
    max = Math.max(max, e.len);
  }
  const heights = [
    def.plaza.height,
    ...def.rings.map((r) => r.height),
    ...def.blocks.map((b) => b.floorHeight),
  ];
  return {
    across: def.across,
    ringRadii: def.rings.map((r) => r.radius),
    ringHeights: def.rings.map((r) => r.height),
    blocks: def.blocks.length,
    slides: def.slides.length,
    ramps: def.ramps.length,
    ledges: def.ledges.length,
    junctions: g.nodes.length,
    junctionMin: Number.isFinite(min) ? min : 0,
    junctionMax: max,
    junctionLimit: MAX_JUNCTION_GAP_M,
    maxHeight: Math.max(0, ...heights),
  };
}

const list = (xs: readonly (string | number)[]): string =>
  xs.slice(0, 4).join(', ') + (xs.length > 4 ? ` +${xs.length - 4}` : '');

/** The CTMR1 map-check functions on one map, each as a row (a throw is a failed row). */
export function mapChecks(def: MapDef, map: ZooMap): CheckRow[] {
  const rows: CheckRow[] = [];
  const add = (id: string, label: string, run: () => { ok: boolean; detail: string }) => {
    try {
      rows.push({ id, label, ...run() });
    } catch (e) {
      rows.push({ id, label, ok: false, detail: `threw: ${(e as Error).message}` });
    }
  };
  const g = pathGraph(def);
  add('reach', 'every path reachable on foot', () => {
    const u = unreachable(g);
    return {
      ok: u.length === 0,
      detail: u.length ? `unreachable nodes ${list(u)}` : `${g.nodes.length} junctions`,
    };
  });
  add('deadend', 'no dead end (2-edge-connected)', () => {
    const b = bridges(g);
    const minDeg = Math.min(...degrees(g));
    return {
      ok: b.length === 0 && minDeg >= 3,
      detail: b.length ? `${b.length} bridge edges` : `min degree ${minDeg}`,
    };
  });
  add('gap', `junction at least every ${MAX_JUNCTION_GAP_M.toFixed(1)} m`, () => {
    const w = longestJunctionGap(g);
    return {
      ok: w.len <= MAX_JUNCTION_GAP_M,
      detail: `longest ${w.len.toFixed(1)} m on ${w.path || 'none'}`,
    };
  });
  add('walk', 'paths clear of colliders, no height step', () => {
    const w = pathWalk(map);
    const ok = w.minClearance > BALANCE.keeperRadius && w.maxJump < 0.15;
    return {
      ok,
      detail: `clearance ${w.minClearance.toFixed(2)} m, max step ${w.maxJump.toFixed(2)} m (${w.at})`,
    };
  });
  add('ledges', 'ledges separate two heights, never cut a path', () => {
    const f = ledgeFindings(def);
    return {
      ok: f.length === 0,
      detail: f.length
        ? list(f.map((x) => `${x.id}: ${x.problem}`))
        : `${def.ledges.length} ledges`,
    };
  });
  add('slides', 'slides downhill, land on a path', () => {
    const f = slideFindings(map, BALANCE.keeperRadius);
    return { ok: f.length === 0, detail: f.length ? list(f) : `${def.slides.length} slides` };
  });
  add('symmetry', 'quarter-turn symmetry', () => {
    const f = quarterTurnMisfits(def);
    return { ok: f.length === 0, detail: f.length ? list(f) : 'every biome alike' };
  });
  return rows;
}

const statsCache = new Map<string, MapStats>();

export function mapStats(def: MapDef): MapStats {
  const hit = statsCache.get(def.id);
  if (hit) return hit;
  const map = toZooMap(def);
  const stats: MapStats = {
    def,
    map,
    areaM2: def.across * def.across,
    size: sizeStats(def),
    checks: mapChecks(def, map),
    junctions: pathGraph(def).nodes,
  };
  statsCache.set(def.id, stats);
  return stats;
}
