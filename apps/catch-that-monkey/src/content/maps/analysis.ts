// Map layout analysis (SPEC §6.5 "lots of small loops", decision #27 "no dead ends"; BUILD_PLAN CTM8):
// which structures have a walkable loop around them, how far any point is from one, and how many
// small loops a layout has. Used by the map unit tests and the /mapview viewer; plain TS, no DOM.
import { BALANCE } from '../balance';
import { distToShape, type Shape, type Vec2 } from '../../shared/sim/geom';
import { walkColliders, type Layout, type ZooMap } from '../../shared/sim/map';
import {
  buildGrid,
  cellCenter,
  cellIndex,
  components,
  distanceField,
  CELL,
  type NavGrid,
} from '../../shared/sim/nav';

/** A loop must close within this distance of a structure's edge to count as "around" it (m). */
export const LOOP_BAND_M = 4;
/** Structures at least this wide (circle diameter, rect short side) must have a loop (m). */
export const LOOP_MIN_WIDTH_M = 2;

export interface Structure {
  id: string;
  name: string;
  kind: 'landmark' | 'prop' | 'enclosure';
  shape: Shape;
  /** Circle diameter or the rect's short side. */
  widthM: number;
}

export function shapeWidth(s: Shape): number {
  return s.type === 'circle' ? s.r * 2 : Math.min(s.x1 - s.x0, s.z1 - s.z0);
}

/** Everything that stands in the open and can have a loop around it: landmarks, props, enclosure. */
export function structuresOf(def: {
  landmarks: readonly { id: string; name: string; shape: Shape }[];
  props: readonly { shape: Shape }[];
  enclosure: { area: Shape };
}): Structure[] {
  const out: Structure[] = def.landmarks.map((l) => ({
    id: l.id,
    name: l.name,
    kind: 'landmark',
    shape: l.shape,
    widthM: shapeWidth(l.shape),
  }));
  def.props.forEach((p, i) =>
    out.push({
      id: `prop-${i}`,
      name: `prop ${i}`,
      kind: 'prop',
      shape: p.shape,
      widthM: shapeWidth(p.shape),
    }),
  );
  out.push({
    id: 'enclosure',
    name: 'enclosure',
    kind: 'enclosure',
    shape: def.enclosure.area,
    widthM: shapeWidth(def.enclosure.area),
  });
  return out;
}

/** The layout with every gate open and no vines: the map as designed. */
export function allOpen(map: ZooMap): Layout {
  const gates: Layout['gates'] = {};
  for (const g of map.gateSlots) gates[g.id] = 'open';
  return { seed: 0, gates, vines: [], attempts: 0 };
}

/** The keeper-sized walk grid for a layout; the enclosure door is shut (the round's start). */
export function walkGrid(map: ZooMap, layout: Layout): NavGrid {
  return buildGrid(
    map.width,
    map.depth,
    walkColliders(map, layout, false, true),
    BALANCE.keeperRadius,
  );
}

function center(s: Shape): Vec2 {
  return s.type === 'circle' ? { x: s.x, z: s.z } : { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 };
}

/**
 * Is there a walkable cycle around `s` within `band` meters of its edge? Free cells inside the band
 * are the only possible ring; if the blocked space around `s` (8-connected: the dual of the 4-connected
 * walk) cannot reach a cell outside the band or the map's edge, some ring of them closes around it.
 */
export function hasLoop(grid: NavGrid, s: Shape, band: number): boolean {
  const n = grid.cols * grid.rows;
  const seen = new Uint8Array(n);
  const start = cellIndex(grid, center(s));
  const queue: number[] = [start];
  seen[start] = 1;
  // The ring is walkable ground in the band but outside the structure (an enclosure's own floor is part of it).
  const inRing = (i: number) => {
    const d = distToShape(cellCenter(grid, i), s);
    return d > 0 && d <= band;
  };
  while (queue.length) {
    const i = queue.pop()!;
    const c = i % grid.cols;
    const r = Math.floor(i / grid.cols);
    if (c === 0 || r === 0 || c === grid.cols - 1 || r === grid.rows - 1) return false;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dc = -1; dc <= 1; dc++) {
        if (!dr && !dc) continue;
        const k = (r + dr) * grid.cols + (c + dc);
        if (seen[k]) continue;
        // Walkable cells in the band are the ring; everything else is "outside the ring".
        if (grid.free[k] && inRing(k)) continue;
        seen[k] = 1;
        queue.push(k);
      }
    }
  }
  return true;
}

/** The tightest band (m, in 0.5 m steps) that closes a loop around `s`, or null within `LOOP_BAND_M`. */
export function loopBand(grid: NavGrid, s: Shape, max = LOOP_BAND_M): number | null {
  for (let band = 0.5; band <= max + 1e-9; band += 0.5) if (hasLoop(grid, s, band)) return band;
  return null;
}

/** The main walkable area: the component the monkey's spawn stands in (the door is shut). */
export function mainRegion(map: ZooMap, grid: NavGrid): { label: Int32Array; id: number } {
  const { label } = components(grid);
  return { label, id: label[cellIndex(grid, map.spawns.monkey)]! };
}

export interface RunReport {
  /** Loop cells: walkable cells in the loop band of a structure that has one. */
  loopCells: number;
  /** The farthest any walkable point is from a loop cell, by path (m). */
  maxRunToLoopM: number;
  where: Vec2;
  perStructure: Map<string, number | null>;
}

/** Loop bands per structure, and the longest run from any walkable point to a loop (m). */
export function runToLoop(
  map: ZooMap,
  structures: readonly Structure[],
  layout: Layout,
): RunReport {
  const grid = walkGrid(map, layout);
  const main = mainRegion(map, grid);
  const perStructure = new Map<string, number | null>();
  const isLoop = new Uint8Array(grid.cols * grid.rows);
  for (const s of structures) {
    const band = loopBand(grid, s.shape);
    perStructure.set(s.id, band);
    if (band === null) continue;
    for (let i = 0; i < isLoop.length; i++) {
      if (
        grid.free[i] &&
        main.label[i] === main.id &&
        distToShape(cellCenter(grid, i), s.shape) <= band
      )
        isLoop[i] = 1;
    }
  }
  const sources: number[] = [];
  for (let i = 0; i < isLoop.length; i++) if (isLoop[i]) sources.push(i);
  const field = distanceField(grid, sources);
  let worst = 0;
  let where: Vec2 = { x: 0, z: 0 };
  for (let i = 0; i < field.length; i++) {
    if (!grid.free[i] || main.label[i] !== main.id) continue;
    const d = field[i]!;
    if (d * CELL > worst) {
      worst = d * CELL;
      where = cellCenter(grid, i);
    }
  }
  return { loopCells: sources.length, maxRunToLoopM: worst, where, perStructure };
}

/**
 * How many small loops the walkable space has: blocked islands (8-connected) that do not touch the
 * map's edge, each one a thing you can run around. The enclosure counts once (its door is shut).
 */
export function countLoops(grid: NavGrid): number {
  const n = grid.cols * grid.rows;
  const seen = new Uint8Array(n);
  let loops = 0;
  for (let s = 0; s < n; s++) {
    if (grid.free[s] || seen[s]) continue;
    let touchesEdge = false;
    const stack = [s];
    seen[s] = 1;
    while (stack.length) {
      const i = stack.pop()!;
      const c = i % grid.cols;
      const r = Math.floor(i / grid.cols);
      if (c === 0 || r === 0 || c === grid.cols - 1 || r === grid.rows - 1) touchesEdge = true;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          const nc = c + dc;
          const nr = r + dr;
          if ((!dr && !dc) || nc < 0 || nr < 0 || nc >= grid.cols || nr >= grid.rows) continue;
          const k = nr * grid.cols + nc;
          if (grid.free[k] || seen[k]) continue;
          seen[k] = 1;
          stack.push(k);
        }
      }
    }
    if (!touchesEdge) loops++;
  }
  return loops;
}

/** Walkable area of the main region (m²), for "map area grows with keeper count". */
export function walkableArea(map: ZooMap, layout: Layout): number {
  const grid = walkGrid(map, layout);
  const main = mainRegion(map, grid);
  let cells = 0;
  for (let i = 0; i < grid.free.length; i++) if (grid.free[i] && main.label[i] === main.id) cells++;
  return cells * CELL * CELL;
}
