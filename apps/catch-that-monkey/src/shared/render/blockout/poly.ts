// 2D polygon helpers for the block-out (SPEC §6.5 organic outlines, §12.8; BUILD_PLAN CTMR4): convex
// pieces cut along other shapes' edges, so the terrain can show each height region only where it wins
// (painter's order, `heightAt`) without a polygon-boolean library. Plain math on the ground plane.
import * as THREE from 'three';
import { pointInPoly, type Vec2 } from '../../sim/geom';

const EPS = 1e-7;

/** Signed area (positive when the points run counter-clockwise in x/z). */
export function signedArea(pts: readonly Vec2[]): number {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
    a += pts[j]!.x * pts[i]!.z - pts[i]!.x * pts[j]!.z;
  return a / 2;
}

/** Area centroid (falls back to the vertex mean for a degenerate outline). */
export function centroid(pts: readonly Vec2[]): Vec2 {
  const a = signedArea(pts);
  if (Math.abs(a) < 1e-9) {
    let x = 0;
    let z = 0;
    for (const p of pts) {
      x += p.x;
      z += p.z;
    }
    return { x: x / pts.length, z: z / pts.length };
  }
  let cx = 0;
  let cz = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const f = pts[j]!.x * pts[i]!.z - pts[i]!.x * pts[j]!.z;
    cx += (pts[j]!.x + pts[i]!.x) * f;
    cz += (pts[j]!.z + pts[i]!.z) * f;
  }
  return { x: cx / (6 * a), z: cz / (6 * a) };
}

/** The outline shrunk toward its centroid by factor `k` (0..1): an enclosure's core. */
export function inset(pts: readonly Vec2[], k: number): Vec2[] {
  const c = centroid(pts);
  return pts.map((p) => ({ x: c.x + (p.x - c.x) * k, z: c.z + (p.z - c.z) * k }));
}

/** Triangles of a simple polygon (earcut through three.js), as convex 3-point pieces. */
export function triangulate(pts: readonly Vec2[]): Vec2[][] {
  if (pts.length < 3) return [];
  const contour = pts.map((p) => new THREE.Vector2(p.x, p.z));
  return THREE.ShapeUtils.triangulateShape(contour, []).map((f) => f.map((i) => pts[i]!));
}

interface Bounds {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

function bounds(pts: readonly Vec2[]): Bounds {
  let x0 = Infinity;
  let z0 = Infinity;
  let x1 = -Infinity;
  let z1 = -Infinity;
  for (const p of pts) {
    x0 = Math.min(x0, p.x);
    z0 = Math.min(z0, p.z);
    x1 = Math.max(x1, p.x);
    z1 = Math.max(z1, p.z);
  }
  return { x0, z0, x1, z1 };
}

const overlap = (a: Bounds, b: Bounds): boolean =>
  a.x0 <= b.x1 + EPS && b.x0 <= a.x1 + EPS && a.z0 <= b.z1 + EPS && b.z0 <= a.z1 + EPS;

/** Which side of the line a→b a point lies on (cross product; > 0 left). */
const side = (a: Vec2, b: Vec2, p: Vec2): number =>
  (b.x - a.x) * (p.z - a.z) - (b.z - a.z) * (p.x - a.x);

/**
 * Splits a convex polygon by the segment a→b: only when the segment itself crosses the piece's
 * interior (not just its infinite line), so pieces away from a shape's boundary stay whole.
 * Returns the two halves, or null when the segment misses the interior.
 */
export function splitBySegment(piece: readonly Vec2[], a: Vec2, b: Vec2): [Vec2[], Vec2[]] | null {
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  if (len < EPS) return null;
  const tol = 1e-6 * len;
  const sides = piece.map((p) => side(a, b, p));
  if (!sides.some((s) => s > tol) || !sides.some((s) => s < -tol)) return null;
  // The chord of the infinite line through the piece, as parameters along a→b.
  const ux = (b.x - a.x) / len;
  const uz = (b.z - a.z) / len;
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  let tMin = Infinity;
  let tMax = -Infinity;
  const track = (p: Vec2) => {
    const t = ((p.x - a.x) * ux + (p.z - a.z) * uz) / len;
    tMin = Math.min(tMin, t);
    tMax = Math.max(tMax, t);
  };
  for (let i = 0; i < piece.length; i++) {
    const p = piece[i]!;
    const q = piece[(i + 1) % piece.length]!;
    const sp = sides[i]!;
    const sq = sides[(i + 1) % piece.length]!;
    if (sp >= -tol) left.push(p);
    if (sp <= tol) right.push(p);
    if (Math.abs(sp) <= tol) track(p);
    if ((sp > tol && sq < -tol) || (sp < -tol && sq > tol)) {
      const k = sp / (sp - sq);
      const x = { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k };
      left.push(x);
      right.push(x);
      track(x);
    }
  }
  // The segment must overlap the chord, else this edge of the shape passes the piece by.
  if (Math.min(tMax, 1) - Math.max(tMin, 0) <= 1e-6) return null;
  if (left.length < 3 || right.length < 3) return null;
  return [left, right];
}

/**
 * Cuts convex pieces along `shape`'s edges until no edge crosses a piece, so every returned piece
 * lies wholly inside or wholly outside the shape (tell which with `isInside`).
 */
export function refine(pieces: readonly Vec2[][], shape: readonly Vec2[]): Vec2[][] {
  const sb = bounds(shape);
  const out: Vec2[][] = [];
  for (const start of pieces) {
    if (!overlap(bounds(start), sb)) {
      out.push(start);
      continue;
    }
    let work: { p: Vec2[]; b: Bounds }[] = [{ p: start, b: bounds(start) }];
    for (let i = 0, j = shape.length - 1; i < shape.length; j = i++) {
      const a = shape[j]!;
      const e = shape[i]!;
      const eb = bounds([a, e]);
      const next: { p: Vec2[]; b: Bounds }[] = [];
      for (const w of work) {
        const halves = overlap(w.b, eb) ? splitBySegment(w.p, a, e) : null;
        if (halves) for (const h of halves) next.push({ p: h, b: bounds(h) });
        else next.push(w);
      }
      work = next;
    }
    for (const w of work) out.push(w.p);
  }
  return out.filter((p) => Math.abs(signedArea(p)) > 1e-6);
}

/** Is this piece (from `refine`) inside the shape? Tested at its centroid. */
export function isInside(piece: readonly Vec2[], shape: readonly Vec2[]): boolean {
  return pointInPoly(centroid(piece), shape);
}

/**
 * Convex pieces covering exactly the even-odd inside of an outline, as `pointInPoly` (and so
 * `heightAt`) reads it: works for self-touching or self-crossing outlines, which earcut does not.
 */
export function fillPieces(pts: readonly Vec2[]): Vec2[][] {
  if (pts.length < 3) return [];
  const b = bounds(pts);
  const box = [
    { x: b.x0 - 1, z: b.z0 - 1 },
    { x: b.x1 + 1, z: b.z0 - 1 },
    { x: b.x1 + 1, z: b.z1 + 1 },
    { x: b.x0 - 1, z: b.z1 + 1 },
  ];
  return refine([box], pts).filter((p) => isInside(p, pts));
}

/** Pieces minus a shape. */
export function subtract(pieces: readonly Vec2[][], shape: readonly Vec2[]): Vec2[][] {
  return refine(pieces, shape).filter((p) => !isInside(p, shape));
}

/** A regular polygon approximating a circle. */
export function circlePts(c: Vec2, r: number, n: number): Vec2[] {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
  });
}

/** A segment a→b as a quad `t` wide (walls, ledge copings). */
export function band(a: Vec2, b: Vec2, t: number): Vec2[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (t / 2);
  const nz = (dx / l) * (t / 2);
  return [
    { x: a.x + nx, z: a.z + nz },
    { x: b.x + nx, z: b.z + nz },
    { x: b.x - nx, z: b.z - nz },
    { x: a.x - nx, z: a.z - nz },
  ];
}
