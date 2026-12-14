// What the bots know about a round's zoo (BUILD_PLAN CTM7; SPEC §6.5, §6.6, §6.8): the walk grid
// with this round's gates and vine trunks, cached flow fields, the structures a chase loops around
// (§6.5 "the small loop around a single structure") and the shortcuts the monkey may take (closed
// gates and this round's vines). Built once per round from the map and layout; never from the
// sim's internals. Plain TS and deterministic.
import { BALANCE } from '../../content/balance';
import { dist, type Vec2 } from '../sim/geom';
import { gateNormal, walkColliders, type Layout, type ZooMap } from '../sim/map';
import {
  buildGrid,
  cellCenter,
  cellIndex,
  createFieldCache,
  nearestFree,
  pathLength,
  type FieldCache,
  type NavGrid,
} from '../sim/nav';

/** Something to run round: a prop, a landmark or the enclosure (center plus an outline). */
export interface Structure {
  center: Vec2;
  /** Circle radius, or the rect's half extents (hx, hz) with r = 0. */
  r: number;
  hx: number;
  hz: number;
}

/** A closed gate or a vine: where the monkey stands to start it, and where it lands from there. */
export interface Shortcut {
  kind: 'gate' | 'vine';
  id: string;
  /** Pairs of [start, landing]: one per side (gate) or end (vine). */
  ends: { start: Vec2; land: Vec2 }[];
}

export interface BotWorld {
  readonly map: ZooMap;
  readonly layout: Layout;
  /** The walk grid (0.5 m cells) every bot steers on. */
  readonly grid: NavGrid;
  /** A 1 m copy for whole-map sweeps (the monkey's flee scoring): a quarter of the cells. */
  readonly coarse: NavGrid;
  /** Cached flow fields on `grid`. */
  readonly fields: FieldCache;
  readonly structures: readonly Structure[];
  /** Structures big enough to loop round (§6.5): a tree is too small to hide behind. */
  readonly loops: readonly Structure[];
  readonly shortcuts: readonly Shortcut[];
  /** Path meters from p to q (via the cached field toward q), Infinity if unreachable. */
  path(p: Vec2, q: Vec2): number;
  /** Inside the monkey enclosure: a dead end with one door (#57), so a trap for the monkey. */
  inEnclosure(p: Vec2): boolean;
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
export const LOOP_GAP = 0.8;
/** Smallest structure worth a loop: radius, or the smaller half extent of a rect (meters). */
export const LOOP_MIN_SIZE = 1.5;

export function createBotWorld(map: ZooMap, layout: Layout): BotWorld {
  // One grid for everyone at the larger radius: a path a keeper fits through fits the monkey too.
  const colliders = walkColliders(map, layout);
  const grid = buildGrid(map.width, map.depth, colliders, BALANCE.keeperRadius);
  // 1 m cells: a gap or gate (2.6 m) still opens, at a quarter of the cost per field.
  const coarse = buildGrid(map.width, map.depth, colliders, BALANCE.keeperRadius, COARSE_CELL);
  const fields = createFieldCache(grid, 2);

  const structures: Structure[] = [];
  for (const p of map.props) {
    const s = p.shape;
    if (s.type === 'circle') structures.push({ center: { x: s.x, z: s.z }, r: s.r, hx: 0, hz: 0 });
    else
      structures.push({
        center: { x: (s.x0 + s.x1) / 2, z: (s.z0 + s.z1) / 2 },
        r: 0,
        hx: (s.x1 - s.x0) / 2,
        hz: (s.z1 - s.z0) / 2,
      });
  }
  const a = map.enclosure.area;
  structures.push({
    center: { x: (a.x0 + a.x1) / 2, z: (a.z0 + a.z1) / 2 },
    r: 0,
    hx: (a.x1 - a.x0) / 2,
    hz: (a.z1 - a.z0) / 2,
  });

  const shortcuts: Shortcut[] = [];
  for (const g of map.gateSlots) {
    if (layout.gates[g.id] !== 'closed') continue;
    const n = gateNormal(g);
    const at = (s: number, d: number): Vec2 => ({
      x: g.center.x + n.x * s * d,
      z: g.center.z + n.z * s * d,
    });
    shortcuts.push({
      kind: 'gate',
      id: g.id,
      ends: [-1, 1].map((s) => ({ start: at(s, 0.9), land: at(-s, BALANCE.gateLandOffset) })),
    });
  }
  for (const vn of map.vineSlots) {
    if (!layout.vines.includes(vn.id)) continue;
    shortcuts.push({
      kind: 'vine',
      id: vn.id,
      ends: [
        { start: vn.a, land: vn.b },
        { start: vn.b, land: vn.a },
      ],
    });
  }

  function walkable(p: Vec2): Vec2 {
    const i = nearestFree(grid, p, 6);
    if (i < 0) return p;
    return i === cellIndex(grid, p) ? p : cellCenter(grid, i);
  }

  return {
    map,
    layout,
    grid,
    coarse,
    fields,
    structures,
    loops: structures.filter((st) => (st.r > 0 ? st.r : Math.min(st.hx, st.hz)) >= LOOP_MIN_SIZE),
    shortcuts,
    path(p, q) {
      if (dist(p, q) < 0.01) return 0;
      const f = fields.to(q);
      return f ? pathLength(grid, f, p) : Infinity;
    },
    walkable,
    around(st, gap, n) {
      const out: Vec2[] = [];
      if (st.r > 0) {
        for (let i = 0; i < n; i++) {
          const ang = (i / n) * 2 * Math.PI;
          out.push(
            walkable({
              x: st.center.x + Math.cos(ang) * (st.r + gap),
              z: st.center.z + Math.sin(ang) * (st.r + gap),
            }),
          );
        }
        return out;
      }
      // Rect: evenly by length along the grown outline, clockwise from the north-west corner.
      const x0 = st.center.x - st.hx - gap;
      const x1 = st.center.x + st.hx + gap;
      const z0 = st.center.z - st.hz - gap;
      const z1 = st.center.z + st.hz + gap;
      const w = x1 - x0;
      const h = z1 - z0;
      const per = 2 * (w + h);
      for (let i = 0; i < n; i++) {
        let t = (i / n) * per;
        let p: Vec2;
        if (t < w) p = { x: x0 + t, z: z0 };
        else if ((t -= w) < h) p = { x: x1, z: z0 + t };
        else if ((t -= h) < w) p = { x: x1 - t, z: z1 };
        else p = { x: x0, z: z1 - (t - w) };
        out.push(walkable(p));
      }
      return out;
    },
    inEnclosure: (p) => p.x > a.x0 && p.x < a.x1 && p.z > a.z0 && p.z < a.z1,
    ring(s, ang, gap) {
      const c = Math.cos(ang);
      const sn = Math.sin(ang);
      if (s.r > 0) return { x: s.center.x + c * (s.r + gap), z: s.center.z + sn * (s.r + gap) };
      // Rect: walk out along the angle to the grown outline.
      const hx = s.hx + gap;
      const hz = s.hz + gap;
      const t = Math.min(
        Math.abs(c) > 1e-9 ? hx / Math.abs(c) : Infinity,
        Math.abs(sn) > 1e-9 ? hz / Math.abs(sn) : Infinity,
      );
      return { x: s.center.x + c * t, z: s.center.z + sn * t };
    },
  };
}

/** Distance from p to a structure's edge (0 inside). */
export function edgeDistance(s: Structure, p: Vec2): number {
  if (s.r > 0) return Math.max(0, dist(p, s.center) - s.r);
  const dx = Math.max(0, Math.abs(p.x - s.center.x) - s.hx);
  const dz = Math.max(0, Math.abs(p.z - s.center.z) - s.hz);
  return Math.hypot(dx, dz);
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
    const d = edgeDistance(s, p);
    if (d < bestD) {
      bestD = d;
      best = s;
    }
  }
  return best;
}
