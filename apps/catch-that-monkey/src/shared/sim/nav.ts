// Walkability grid over the zoo: free cells are where a body's center may stand. Used by the
// layout validator (§6.6: reachability and dead ends) and by the bots' flow fields (CTM7: a cache
// of fields keyed by a coarse target cell, path lengths in meters, straight-line checks).
import { distToShape, type Shape, type Vec2 } from './geom';

export const CELL = 0.5;

export interface NavGrid {
  cols: number;
  rows: number;
  /** Cell size in meters (CELL when absent; the bots also keep a coarse 1 m grid, CTM7). */
  cell?: number;
  /** 1 = a body of the grid's radius fits here. Row-major. */
  free: Uint8Array;
}

export function buildGrid(
  width: number,
  depth: number,
  colliders: readonly Shape[],
  radius: number,
  cell: number = CELL,
): NavGrid {
  const cols = Math.ceil(width / cell);
  const rows = Math.ceil(depth / cell);
  const free = new Uint8Array(cols * rows).fill(1);
  // Rasterize each shape over its own bounding box (grown by the radius) only.
  for (const s of colliders) {
    const x0 = (s.type === 'rect' ? s.x0 : s.x - s.r) - radius;
    const x1 = (s.type === 'rect' ? s.x1 : s.x + s.r) + radius;
    const z0 = (s.type === 'rect' ? s.z0 : s.z - s.r) - radius;
    const z1 = (s.type === 'rect' ? s.z1 : s.z + s.r) + radius;
    const c0 = Math.max(0, Math.floor(x0 / cell));
    const c1 = Math.min(cols - 1, Math.floor(x1 / cell));
    const r0 = Math.max(0, Math.floor(z0 / cell));
    const r1 = Math.min(rows - 1, Math.floor(z1 / cell));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c;
        if (free[i] && distToShape({ x: (c + 0.5) * cell, z: (r + 0.5) * cell }, s) < radius)
          free[i] = 0;
      }
    }
  }
  return cell === CELL ? { cols, rows, free } : { cols, rows, free, cell };
}

export function cellIndex(g: NavGrid, p: Vec2): number {
  const cs = g.cell ?? CELL;
  const c = Math.min(g.cols - 1, Math.max(0, Math.floor(p.x / cs)));
  const r = Math.min(g.rows - 1, Math.max(0, Math.floor(p.z / cs)));
  return r * g.cols + c;
}

export function cellCenter(g: NavGrid, i: number): Vec2 {
  const cs = g.cell ?? CELL;
  return { x: ((i % g.cols) + 0.5) * cs, z: (Math.floor(i / g.cols) + 0.5) * cs };
}

/** The nearest free cell to p (spiral search), or -1. */
export function nearestFree(g: NavGrid, p: Vec2, maxRing = 6): number {
  const i0 = cellIndex(g, p);
  if (g.free[i0]) return i0;
  const c0 = i0 % g.cols;
  const r0 = Math.floor(i0 / g.cols);
  for (let ring = 1; ring <= maxRing; ring++) {
    let best = -1;
    let bestD = Infinity;
    for (let dr = -ring; dr <= ring; dr++) {
      for (let dc = -ring; dc <= ring; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== ring) continue;
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= g.rows || c >= g.cols) continue;
        const i = r * g.cols + c;
        if (!g.free[i]) continue;
        const d = dr * dr + dc * dc;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    if (best >= 0) return best;
  }
  return -1;
}

/** Connected components of free cells (4-neighbour). -1 for blocked cells. */
export function components(g: NavGrid): { label: Int32Array; sizes: number[] } {
  const label = new Int32Array(g.cols * g.rows).fill(-1);
  const sizes: number[] = [];
  const stack: number[] = [];
  for (let i = 0; i < label.length; i++) {
    if (!g.free[i] || label[i]! >= 0) continue;
    const id = sizes.length;
    let size = 0;
    label[i] = id;
    stack.push(i);
    while (stack.length) {
      const j = stack.pop()!;
      size++;
      const c = j % g.cols;
      const nb = [c > 0 ? j - 1 : -1, c < g.cols - 1 ? j + 1 : -1, j - g.cols, j + g.cols];
      for (const k of nb) {
        if (k < 0 || k >= label.length || !g.free[k] || label[k]! >= 0) continue;
        label[k] = id;
        stack.push(k);
      }
    }
    sizes.push(size);
  }
  return { label, sizes };
}

const DIRS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

const DIR_DC = Int8Array.from(DIRS, (d) => d[0]);
const DIR_DR = Int8Array.from(DIRS, (d) => d[1]);

/**
 * Path distance field (in cells, 8-neighbour, no corner cutting) from the source cells.
 * Unreachable cells are Infinity.
 */
export function distanceField(g: NavGrid, sources: readonly number[]): Float32Array {
  const n = g.cols * g.rows;
  const INF = 0x7fffffff;
  const cost10 = new Int32Array(n).fill(INF);
  // Dial's algorithm with integer costs 10 (straight) and 14 (diagonal), on a circular queue of
  // 15 buckets (an edge never costs more than 14), reused stacks: no allocation per cost level.
  const RING = 15;
  const buckets: number[][] = Array.from({ length: RING }, () => []);
  let pending = 0;
  for (const s of sources) {
    if (s < 0 || !g.free[s] || cost10[s] === 0) continue;
    cost10[s] = 0;
    buckets[0]!.push(s);
    pending++;
  }
  const cols = g.cols;
  const rows = g.rows;
  const free = g.free;
  for (let cost = 0; pending > 0; cost++) {
    const bucket = buckets[cost % RING]!;
    // Pop until empty (entries pushed at this same cost never happen: edges cost ≥ 10).
    while (bucket.length) {
      const i = bucket.pop()!;
      pending--;
      if (cost10[i]! !== cost) continue; // stale entry
      const c = i % cols;
      const r = (i - c) / cols;
      for (let d = 0; d < 8; d++) {
        const nc = c + DIR_DC[d]!;
        const nr = r + DIR_DR[d]!;
        if (nc < 0 || nr < 0 || nc >= cols || nr >= rows) continue;
        const k = nr * cols + nc;
        if (!free[k]) continue;
        const diag = d >= 4;
        if (diag && (!free[r * cols + nc] || !free[nr * cols + c])) continue;
        const nCost = cost + (diag ? 14 : 10);
        if (nCost < cost10[k]!) {
          cost10[k] = nCost;
          buckets[nCost % RING]!.push(k);
          pending++;
        }
      }
    }
  }
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = cost10[i] === INF ? Infinity : cost10[i]! / 10;
  return d;
}

/**
 * Steering direction down a distance field from p: toward the lowest-valued free cell within two
 * cells (smoother than one-cell steps). Null at the source or when unreachable.
 */
export function downhill(g: NavGrid, field: Float32Array, p: Vec2): Vec2 | null {
  const i0 = nearestFree(g, p);
  if (i0 < 0) return null;
  let best = i0;
  let bestV = field[i0]!;
  if (!Number.isFinite(bestV)) return null;
  const c0 = i0 % g.cols;
  const r0 = Math.floor(i0 / g.cols);
  for (let dr = -2; dr <= 2; dr++) {
    for (let dc = -2; dc <= 2; dc++) {
      const r = r0 + dr;
      const c = c0 + dc;
      if (r < 0 || c < 0 || r >= g.rows || c >= g.cols) continue;
      const k = r * g.cols + c;
      // Only cells we can reach in a straight line through free cells (check the midpoint).
      const mid = Math.round(r0 + dr / 2) * g.cols + Math.round(c0 + dc / 2);
      if (!g.free[k] || !g.free[mid]) continue;
      const val = field[k]! + Math.hypot(dr, dc) * 0.01;
      if (val < bestV) {
        bestV = val;
        best = k;
      }
    }
  }
  if (best === i0) {
    const center = cellCenter(g, i0);
    const dx = center.x - p.x;
    const dz = center.z - p.z;
    const l = Math.hypot(dx, dz);
    return l > 0.05 ? { x: dx / l, z: dz / l } : null;
  }
  const t = cellCenter(g, best);
  const dx = t.x - p.x;
  const dz = t.z - p.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

/** Path length in meters from p to the field's source, or Infinity (p off the grid's free space). */
export function pathLength(g: NavGrid, field: Float32Array, p: Vec2): number {
  const i = nearestFree(g, p, 3);
  if (i < 0) return Infinity;
  return field[i]! * (g.cell ?? CELL);
}

/** Whether the straight segment a→b stays on free cells (sampled every half cell). */
export function lineClear(g: NavGrid, a: Vec2, b: Vec2): boolean {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  const n = Math.max(1, Math.ceil(d / ((g.cell ?? CELL) / 2)));
  for (let s = 0; s <= n; s++) {
    const t = s / n;
    if (!g.free[cellIndex(g, { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t })]) return false;
  }
  return true;
}

/**
 * Flow fields toward points, cached by a coarse target cell (`quantum` meters): bots ask for a
 * field every replan, and nearby targets share one, so a round computes a few hundred, not
 * thousands. Bounded: the cache empties when it reaches `max` fields.
 */
export interface FieldCache {
  readonly grid: NavGrid;
  /** Field toward the free cell nearest p (snapped to the quantum), or null if none is near. */
  to(p: Vec2): Float32Array | null;
  /** Fields computed so far (for tests and the harness). */
  readonly computed: number;
}

export function createFieldCache(g: NavGrid, quantum = 1, max = 512): FieldCache {
  const cache = new Map<number, Float32Array | null>();
  let computed = 0;
  return {
    grid: g,
    get computed() {
      return computed;
    },
    to(p) {
      const q = {
        x: (Math.floor(p.x / quantum) + 0.5) * quantum,
        z: (Math.floor(p.z / quantum) + 0.5) * quantum,
      };
      const ip = nearestFree(g, p, 6);
      if (ip < 0) return null;
      // Snap to the quantum unless that crosses a wall or a fence (a different side); then use p.
      const iq = nearestFree(g, q, 1);
      const i = iq >= 0 && lineClear(g, cellCenter(g, ip), cellCenter(g, iq)) ? iq : ip;
      const hit = cache.get(i);
      if (hit !== undefined) return hit;
      if (cache.size >= max) cache.clear();
      const f = distanceField(g, [i]);
      computed++;
      cache.set(i, f);
      return f;
    },
  };
}
