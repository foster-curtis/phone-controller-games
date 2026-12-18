// Walkability grid over the zoo: free cells are where a body's center may stand. Used by the
// layout validator (§6.6: reachability and dead ends) and by the spike's bots (flow fields).
import { distToShape, type Shape, type Vec2 } from './geom';

export const CELL = 0.5;

export interface NavGrid {
  cols: number;
  rows: number;
  /** 1 = a body of the grid's radius fits here. Row-major. */
  free: Uint8Array;
}

export function buildGrid(
  width: number,
  depth: number,
  colliders: readonly Shape[],
  radius: number,
): NavGrid {
  const cols = Math.ceil(width / CELL);
  const rows = Math.ceil(depth / CELL);
  const free = new Uint8Array(cols * rows).fill(1);
  // Rasterize each shape over its own bounding box (grown by the radius) only.
  for (const s of colliders) {
    const x0 = (s.type === 'rect' ? s.x0 : s.x - s.r) - radius;
    const x1 = (s.type === 'rect' ? s.x1 : s.x + s.r) + radius;
    const z0 = (s.type === 'rect' ? s.z0 : s.z - s.r) - radius;
    const z1 = (s.type === 'rect' ? s.z1 : s.z + s.r) + radius;
    const c0 = Math.max(0, Math.floor(x0 / CELL));
    const c1 = Math.min(cols - 1, Math.floor(x1 / CELL));
    const r0 = Math.max(0, Math.floor(z0 / CELL));
    const r1 = Math.min(rows - 1, Math.floor(z1 / CELL));
    for (let r = r0; r <= r1; r++) {
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c;
        if (free[i] && distToShape({ x: (c + 0.5) * CELL, z: (r + 0.5) * CELL }, s) < radius)
          free[i] = 0;
      }
    }
  }
  return { cols, rows, free };
}

export function cellIndex(g: NavGrid, p: Vec2): number {
  const c = Math.min(g.cols - 1, Math.max(0, Math.floor(p.x / CELL)));
  const r = Math.min(g.rows - 1, Math.max(0, Math.floor(p.z / CELL)));
  return r * g.cols + c;
}

export function cellCenter(g: NavGrid, i: number): Vec2 {
  return { x: ((i % g.cols) + 0.5) * CELL, z: (Math.floor(i / g.cols) + 0.5) * CELL };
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

/**
 * Path distance field (in cells, 8-neighbour, no corner cutting) from the source cells.
 * Unreachable cells are Infinity.
 */
export function distanceField(g: NavGrid, sources: readonly number[]): Float32Array {
  const n = g.cols * g.rows;
  const cost10 = new Int32Array(n).fill(0x7fffffff);
  // Dial's algorithm with integer costs 10 (straight) and 14 (diagonal).
  const buckets: number[][] = [];
  const push = (i: number, cost: number) => {
    (buckets[cost] ??= []).push(i);
  };
  for (const s of sources) {
    if (s < 0 || !g.free[s]) continue;
    cost10[s] = 0;
    push(s, 0);
  }
  for (let cost = 0; cost < buckets.length; cost++) {
    const bucket = buckets[cost];
    if (!bucket) continue;
    for (const i of bucket) {
      if (cost10[i]! < cost) continue;
      const c = i % g.cols;
      const r = Math.floor(i / g.cols);
      for (const [dc, dr] of DIRS) {
        const nc = c + dc;
        const nr = r + dr;
        if (nc < 0 || nr < 0 || nc >= g.cols || nr >= g.rows) continue;
        const k = nr * g.cols + nc;
        if (!g.free[k]) continue;
        const diag = dc !== 0 && dr !== 0;
        if (diag && (!g.free[r * g.cols + nc] || !g.free[nr * g.cols + c])) continue;
        const nCost = cost + (diag ? 14 : 10);
        if (nCost < cost10[k]!) {
          cost10[k] = nCost;
          push(k, nCost);
        }
      }
    }
  }
  const d = new Float32Array(n);
  for (let i = 0; i < n; i++) d[i] = cost10[i] === 0x7fffffff ? Infinity : cost10[i]! / 10;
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
