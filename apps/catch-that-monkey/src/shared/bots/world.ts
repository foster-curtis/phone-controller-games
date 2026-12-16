// What the bots know about the zoo (BUILD_PLAN CTM7, CTMR6; SPEC §6.5): the nav over the compiled
// map (walk grid with heights, ledges as walls, ramps walkable, slides as one-way links), cached
// flow fields, and the structures a chase loops round (§6.5 "the loop around a single block"):
// every block (solid ones and shop courts) and the water pieces round the plaza. Built once per
// map and shared by every round on it (a pure function of the map, so seeds still replay). Plain
// TS and deterministic.
import { BALANCE } from '../../content/balance';
import { closestOnSegment, dist, pointInPoly, type Vec2 } from '../sim/geom';
import type { ZooMap } from '../sim/map';
import {
  buildNav,
  cellCenter,
  cellIndex,
  createFieldCache,
  nearestFree,
  pathLength,
  type FieldCache,
  type NavGrid,
} from '../sim/nav';

export type StructureKind = 'solid' | 'court' | 'water' | 'fountain';

/** Something to run round: a block, a water piece or the fountain (its outline and centroid). */
export interface Structure {
  id: string;
  kind: StructureKind;
  center: Vec2;
  outline: readonly Vec2[];
  /** Mean distance from the center to the outline, meters (how big a loop it makes). */
  size: number;
  /** Farthest outline point from the center, meters. */
  reach: number;
}

export interface BotWorld {
  readonly map: ZooMap;
  /** The walk grid (0.5 m cells) every bot steers on, with the slide links. */
  readonly grid: NavGrid;
  /** A 1 m copy for whole-map sweeps (the monkey's flee scoring), with the slide links. */
  readonly coarse: NavGrid;
  /** Cached flow fields on `grid` (toward a point; slides taken where they're the way). */
  readonly fields: FieldCache;
  readonly structures: readonly Structure[];
  /** Structures big enough to loop round (§6.5): a kiosk is too small to hide behind. */
  readonly loops: readonly Structure[];
  /** 1 on coarse cells inside a shop court (the monkey weaves its kiosks, §6.5). */
  readonly courtCells: Uint8Array;
  /** Path meters from p to q (via the cached field toward q), Infinity if unreachable. */
  path(p: Vec2, q: Vec2): number;
  /** p if it is walkable, else the nearest walkable point (or p if none is near). */
  walkable(p: Vec2): Vec2;
  /** `n` walkable points evenly round a structure's outline, `gap` m off its edge, in order. */
  around(s: Structure, gap: number, n: number): Vec2[];
  /** The point at angle `a` (radians, from +x toward +z) round a structure, `gap` m off its edge. */
  ring(s: Structure, a: number, gap: number): Vec2;
}

/** The coarse grid's cell, meters. */
export const COARSE_CELL = 1;

/** Ring clearance round a structure for pincer targets and flee spots (meters off its edge). */
export const RING_GAP = 1.3;
/** The monkey's loop hugs the structure closer, so a chaser has no inside track (meters). */
export const LOOP_GAP = 1;
/** Smallest structure worth a loop: its mean center-to-edge distance (meters). */
export const LOOP_MIN_SIZE = 1.5;

const worlds = new WeakMap<ZooMap, BotWorld>();

/** The bots' world for a map (built on first use, then shared). */
export function createBotWorld(map: ZooMap): BotWorld {
  let w = worlds.get(map);
  if (!w) worlds.set(map, (w = buildWorld(map)));
  return w;
}

function centroid(pts: readonly Vec2[]): Vec2 {
  let a = 0;
  let cx = 0;
  let cz = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const cr = p.x * q.z - q.x * p.z;
    a += cr;
    cx += (p.x + q.x) * cr;
    cz += (p.z + q.z) * cr;
  }
  if (Math.abs(a) < 1e-9) {
    const n = pts.length || 1;
    return {
      x: pts.reduce((s, p) => s + p.x, 0) / n,
      z: pts.reduce((s, p) => s + p.z, 0) / n,
    };
  }
  return { x: cx / (3 * a), z: cz / (3 * a) };
}

function structureOf(id: string, kind: StructureKind, outline: readonly Vec2[]): Structure {
  const center = centroid(outline);
  const size = outline.reduce((s, p) => s + dist(p, center), 0) / (outline.length || 1);
  const reach = outline.reduce((m, p) => Math.max(m, dist(p, center)), 0);
  return { id, kind, center, outline, size, reach };
}

function buildWorld(map: ZooMap): BotWorld {
  // One grid for everyone at the larger radius: a path a keeper fits through fits the monkey too.
  const grid = buildNav(map, BALANCE.keeperRadius);
  // 1 m cells: a 4 m path still opens, at a quarter of the cost per field.
  const coarse = buildNav(map, BALANCE.keeperRadius, COARSE_CELL);
  const fields = createFieldCache(grid, 2, 640);

  const structures: Structure[] = [];
  for (const b of map.def.blocks)
    structures.push(structureOf(b.id, b.kind === 'court' ? 'court' : 'solid', b.outline));
  map.def.water.forEach((w, i) => structures.push(structureOf(`water${i}`, 'water', w)));
  const pz = map.def.plaza;
  const fountain = Array.from({ length: 16 }, (_, i) => ({
    x: pz.center.x + Math.cos((i / 16) * 2 * Math.PI) * pz.fountainRadius,
    z: pz.center.z + Math.sin((i / 16) * 2 * Math.PI) * pz.fountainRadius,
  }));
  structures.push(structureOf('fountain', 'fountain', fountain));

  const courtCells = new Uint8Array(coarse.cols * coarse.rows);
  const courts = map.def.blocks.filter((b) => b.kind === 'court');
  for (let i = 0; i < courtCells.length; i++) {
    if (!coarse.free[i]) continue;
    const c = cellCenter(coarse, i);
    if (courts.some((b) => pointInPoly(c, b.outline))) courtCells[i] = 1;
  }

  function walkable(p: Vec2): Vec2 {
    const i = nearestFree(grid, p, 6);
    if (i < 0) return p;
    return i === cellIndex(grid, p) ? p : cellCenter(grid, i);
  }

  function ring(s: Structure, ang: number, gap: number): Vec2 {
    const c = Math.cos(ang);
    const sn = Math.sin(ang);
    // The farthest crossing of the ray with the outline, then `gap` beyond it.
    let t = 0;
    const o = s.outline;
    for (let i = 0; i < o.length; i++) {
      const a = o[i]!;
      const b = o[(i + 1) % o.length]!;
      const ex = b.x - a.x;
      const ez = b.z - a.z;
      const den = c * ez - sn * ex;
      if (Math.abs(den) < 1e-12) continue;
      const ax = a.x - s.center.x;
      const az = a.z - s.center.z;
      const tt = (ax * ez - az * ex) / den;
      const u = (ax * sn - az * c) / den;
      if (tt > t && u >= 0 && u <= 1) t = tt;
    }
    return { x: s.center.x + c * (t + gap), z: s.center.z + sn * (t + gap) };
  }

  return {
    map,
    grid,
    coarse,
    fields,
    structures,
    loops: structures.filter((st) => st.size >= LOOP_MIN_SIZE && st.kind !== 'fountain'),
    courtCells,
    path(p, q) {
      if (dist(p, q) < 0.01) return 0;
      const f = fields.to(q);
      return f ? pathLength(grid, f, p) : Infinity;
    },
    walkable,
    around(st, gap, n) {
      const out: Vec2[] = [];
      for (let i = 0; i < n; i++) out.push(walkable(ring(st, (i / n) * 2 * Math.PI, gap)));
      return out;
    },
    ring,
  };
}

/** Distance from p to a structure's edge (0 inside). */
export function edgeDistance(s: Structure, p: Vec2): number {
  const o = s.outline;
  if (pointInPoly(p, o as Vec2[])) return 0;
  let best = Infinity;
  for (let i = 0; i < o.length; i++) {
    const q = closestOnSegment(p, o[i]!, o[(i + 1) % o.length]!);
    best = Math.min(best, dist(p, q));
  }
  return best;
}

/** Angle of p round a center (radians, from +x toward +z). */
export function angleAround(c: Vec2, p: Vec2): number {
  return Math.atan2(p.z - c.z, p.x - c.x);
}

/** a − b wrapped to (−π, π]. */
export function angleDiff(a: number, b: number): number {
  let d = (a - b) % (2 * Math.PI);
  if (d > Math.PI) d -= 2 * Math.PI;
  if (d <= -Math.PI) d += 2 * Math.PI;
  return d;
}

/** The structure whose edge is nearest p, within `max` meters, or null. */
export function nearestStructure(
  structures: readonly Structure[],
  p: Vec2,
  max: number,
): Structure | null {
  let best: Structure | null = null;
  let bestD = max;
  for (const s of structures) {
    // Cheap reject: an edge can't be nearer than (center distance − farthest outline point).
    if (dist(s.center, p) - s.reach > bestD) continue;
    const d = edgeDistance(s, p);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}
