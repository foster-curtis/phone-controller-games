// Navigation and line of sight from the layout (SPEC §6.3, §12.3): a small waypoint graph (lane
// points, alley and passage mouths, entries, stall customer spots) plus straight-line shortcuts when
// the way is clear. Steering (npc/) walks the path; this module only says which points to aim for.
// Line of sight is a segment test against the blocker rectangles (stalls, the stocks, the closed gate);
// guards (TF9) build their view cones on it. Everything is derived from `LayoutDef`, never constants
// (BUILD_PLAN §3 "Layout is config"), and cached per layout.
import type { LayoutDef, Rect, StallId, Vec2 } from '../../../content/types';
import { dist, inflate, inRect, rectDist, segmentHitsRect } from '../geometry';

export interface NavGraph {
  layout: LayoutDef;
  nodes: Vec2[];
  /** Adjacency: neighbour index and edge length. */
  edges: { to: number; d: number }[][];
  /** Blockers grown by the walking clearance. */
  padded: Rect[];
  /** The body radius the graph is for (a body can touch a blocker, inside its padding). */
  radius: number;
  /** Where a body's centre may be (walkable bounding box shrunk by the body radius). */
  bounds: { x0: number; y0: number; x1: number; y1: number };
}

/** Clearance a path keeps from blockers (body radius plus a margin), tiles. */
export const NAV_PAD = 0.5;
/** Lane points are spaced at most this far apart, tiles. */
const LANE_STEP = 4;
/** Graph edges are at most this long (keeps the graph small), tiles. */
const MAX_EDGE = 14;

const cache = new WeakMap<LayoutDef, NavGraph>();
const boxes = new WeakMap<LayoutDef, { x0: number; y0: number; x1: number; y1: number }>();

/** The walkable bounding box of the layout (its lanes, alleys and passages). */
export function walkBox(layout: LayoutDef): { x0: number; y0: number; x1: number; y1: number } {
  const hit = boxes.get(layout);
  if (hit) return hit;
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  for (const poly of layout.walkable)
    for (const p of poly) {
      x0 = Math.min(x0, p.x);
      y0 = Math.min(y0, p.y);
      x1 = Math.max(x1, p.x);
      y1 = Math.max(y1, p.y);
    }
  const box = { x0, y0, x1, y1 };
  boxes.set(layout, box);
  return box;
}

/** Line of sight between two ground points: no blocker rectangle in the way (SPEC §6.3, §6.12). */
export function lineOfSight(layout: LayoutDef, a: Vec2, b: Vec2, gateOpen = false): boolean {
  for (const r of layout.blockers) {
    if (gateOpen && r === layout.gate.rect) continue;
    if (segmentHitsRect(a.x, a.y, b.x, b.y, r)) return false;
  }
  return true;
}

/** Can a body walk straight from a to b (blockers grown by the clearance, inside the walkable box)? */
export function clearPath(g: NavGraph, a: Vec2, b: Vec2): boolean {
  const { y0, y1 } = g.bounds;
  if (a.y < y0 - 1e-6 || a.y > y1 + 1e-6 || b.y < y0 - 1e-6 || b.y > y1 + 1e-6) return false;
  for (const r of g.padded) if (segmentHitsRect(a.x, a.y, b.x, b.y, r)) return false;
  return true;
}

/** Customer spot `i` of `n` along a stall's counter (SPEC §6.6 browse points). */
export function customerSpot(layout: LayoutDef, stall: StallId, i: number, n: number): Vec2 {
  const c = layout.stalls[stall]!.customer;
  return { x: c.x0 + ((i + 0.5) * (c.x1 - c.x0)) / n, y: c.y };
}

/** Queue place `k` (0 = first) behind a stall's customer line, in the lane (technique 5). */
export function queueSpot(layout: LayoutDef, stall: StallId, k: number, gap: number): Vec2 {
  const s = layout.stalls[stall]!;
  const cx = (s.customer.x0 + s.customer.x1) / 2;
  return { x: cx + (k % 2 === 0 ? -0.6 : 0.6), y: s.customer.y + gap * (k + 1) };
}

/** The point a customer faces while browsing: the middle of the counter front. */
export function counterPoint(layout: LayoutDef, stall: StallId): Vec2 {
  const s = layout.stalls[stall]!;
  return { x: s.footprint.x + s.footprint.w / 2, y: s.counterY };
}

export function navGraph(layout: LayoutDef, radius: number): NavGraph {
  const hit = cache.get(layout);
  if (hit) return hit;
  const box = walkBox(layout);
  const pad = Math.max(NAV_PAD, radius + 0.1);
  const bounds = {
    x0: box.x0 + radius,
    y0: box.y0 + radius,
    x1: box.x1 - radius,
    y1: box.y1 - radius,
  };
  const padded = layout.blockers.map((r) => inflate(r, pad - 0.05));
  const nodes: Vec2[] = [];
  // Lane centre points, plus points near the lane edges by every stall row.
  for (const lane of Object.values(layout.lanes)) {
    const n = Math.ceil((box.x1 - box.x0 - 2) / LANE_STEP);
    for (let i = 0; i <= n; i++) {
      const x = box.x0 + 1 + ((box.x1 - box.x0 - 2) * i) / n;
      nodes.push({ x, y: lane.y });
    }
  }
  // Alley and passage mouths on both sides, and their middles.
  for (const r of [...layout.alleys.map((a) => a.rect), ...layout.passages.map((p) => p.rect)]) {
    const cx = r.x + r.w / 2;
    nodes.push({ x: cx, y: r.y - pad - 0.3 });
    nodes.push({ x: cx, y: r.y + r.h / 2 });
    nodes.push({ x: cx, y: r.y + r.h + pad + 0.3 });
  }
  for (const e of layout.entries) nodes.push({ x: e.at.x, y: e.at.y });
  for (const s of layout.stalls)
    nodes.push({ x: (s.customer.x0 + s.customer.x1) / 2, y: s.customer.y + 0.6 });
  // Behind the stocks, a strip no lane point sees (TF2-fix-5): its two far corners.
  const st = layout.stocks.rect;
  const behind = (st.y + st.h + pad + bounds.y1) / 2;
  nodes.push({ x: (st.x - pad + bounds.x0) / 2, y: behind });
  nodes.push({ x: st.x + st.w + pad + 0.3, y: behind });
  const g: NavGraph = { layout, nodes, edges: nodes.map(() => []), padded, radius, bounds };
  for (let i = 0; i < nodes.length; i++)
    for (let j = i + 1; j < nodes.length; j++) {
      const a = nodes[i]!;
      const b = nodes[j]!;
      const d = dist(a.x, a.y, b.x, b.y);
      if (d > MAX_EDGE || !clearPath(g, a, b)) continue;
      g.edges[i]!.push({ to: j, d });
      g.edges[j]!.push({ to: i, d });
    }
  cache.set(layout, g);
  return g;
}

/** How far past a padded edge a freed point is put (a touching segment counts as a hit), tiles. */
const CLEAR = 0.01;

/** `p` when no padded blocker holds it, else the nearest point beside them that none does. */
function freed(g: NavGraph, p: Vec2): Vec2 {
  const y = Math.min(Math.max(p.y, g.bounds.y0), g.bounds.y1);
  const isFree = (q: Vec2) => !g.padded.some((r) => inRect(q.x, q.y, r));
  if (isFree({ x: p.x, y })) return y === p.y ? p : { x: p.x, y };
  // The nearest free point lies straight out of a blocker or in a corner between two.
  const xs = [p.x];
  const ys = [y];
  for (const r of g.padded) {
    xs.push(r.x - CLEAR, r.x + r.w + CLEAR);
    ys.push(r.y - CLEAR, r.y + r.h + CLEAR);
  }
  const { x0, y0, x1, y1 } = g.bounds;
  let best = p;
  let bd = Infinity;
  for (const qx of xs) {
    if (qx !== p.x && (qx < x0 || qx > x1)) continue;
    for (const qy of ys) {
      const d = dist(p.x, p.y, qx, qy);
      if (d >= bd || qy < y0 || qy > y1 || !isFree({ x: qx, y: qy })) continue;
      bd = d;
      best = { x: qx, y: qy };
    }
  }
  return best;
}

/** Whether a body can stand at `p`: it may touch a blocker, not overlap it. */
function standable(g: NavGraph, p: Vec2): boolean {
  if (p.y < g.bounds.y0 - 1e-6 || p.y > g.bounds.y1 + 1e-6) return false;
  return !g.layout.blockers.some((r) => rectDist(p.x, p.y, r) < g.radius - 1e-6);
}

/**
 * Waypoints from `from` to `to` (the goal last; `from` excluded). A clear straight line is one
 * waypoint; otherwise Dijkstra over the graph from every node `from` can see to every node that can
 * see `to`. `avoid` (TF2-fix-1, additive) is an area the route must not cross, such as a busy alley; it
 * is ignored when nothing else leads there (`findRoute` says so instead).
 *
 * TF2-fix-5: a body or goal touching a blocker (a customer pressed to a counter) is inside the
 * clearance, where nothing sees it, so the route is planned from the nearest point clear of it. Every
 * place a body can stand has a route; for a goal nobody can stand at (inside a stall) it ends at the
 * nearest place one can, instead of pushing into the wall.
 */
export function findPath(g: NavGraph, from: Vec2, to: Vec2, avoid?: Rect): Vec2[] {
  return (
    (avoid && findRoute(g, from, to, avoid)) ?? findRoute(g, from, to) ?? [{ x: to.x, y: to.y }]
  );
}

/** `findPath`, or null when no route exists (that keeps out of `avoid`). TF2-fix-5, additive. */
export function findRoute(g: NavGraph, from: Vec2, to: Vec2, avoid?: Rect): Vec2[] | null {
  const a = freed(g, from);
  const b = freed(g, to);
  const path = route(g, a, b, avoid);
  if (!path) return null;
  // The freed points themselves are left out when the body or goal only touches the blocker: the line
  // to it stays within that touch of a clear one. A body deeper in steps out first.
  if (b !== to && standable(g, to)) path[path.length - 1] = { x: to.x, y: to.y };
  if (a !== from && !standable(g, from)) path.unshift({ x: a.x, y: a.y });
  return path;
}

function route(g: NavGraph, from: Vec2, to: Vec2, avoid?: Rect): Vec2[] | null {
  const open = (a: Vec2, b: Vec2) =>
    clearPath(g, a, b) && !(avoid && segmentHitsRect(a.x, a.y, b.x, b.y, avoid));
  if (open(from, to)) return [{ x: to.x, y: to.y }];
  const n = g.nodes.length;
  const best = new Float64Array(n).fill(Infinity);
  const prev = new Int32Array(n).fill(-1);
  const done = new Uint8Array(n);
  const goalCost = new Float64Array(n).fill(Infinity);
  for (let i = 0; i < n; i++) {
    const p = g.nodes[i]!;
    if (open(from, p)) best[i] = dist(from.x, from.y, p.x, p.y);
    if (open(p, to)) goalCost[i] = dist(p.x, p.y, to.x, to.y);
  }
  let bestEnd = -1;
  let bestTotal = Infinity;
  for (;;) {
    let u = -1;
    let ud = Infinity;
    for (let i = 0; i < n; i++)
      if (!done[i] && best[i]! < ud) {
        ud = best[i]!;
        u = i;
      }
    if (u < 0 || ud >= bestTotal) break;
    done[u] = 1;
    if (ud + goalCost[u]! < bestTotal) {
      bestTotal = ud + goalCost[u]!;
      bestEnd = u;
    }
    for (const e of g.edges[u]!) {
      if (avoid && !open(g.nodes[u]!, g.nodes[e.to]!)) continue;
      const nd = ud + e.d;
      if (nd < best[e.to]!) {
        best[e.to] = nd;
        prev[e.to] = u;
      }
    }
  }
  if (bestEnd < 0) return null;
  const path: Vec2[] = [{ x: to.x, y: to.y }];
  for (let i = bestEnd; i >= 0; i = prev[i]!) path.push({ ...g.nodes[i]! });
  return path.reverse();
}
