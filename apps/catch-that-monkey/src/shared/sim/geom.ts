// 2D geometry on the ground plane (x right, z toward the viewer/south), meters, and the height
// lookup (SPEC §5 "height is looked up, not simulated", §6.5 heights, decision #80). Plain TS.
// Frozen at CTMR0 (BUILD_PLAN §3): additive changes only; `Shape` (incl. the polygon) and the
// `heightAt(map, x, z)` signature are contracts (log changes under BUILD_PLAN §8).

export interface Vec2 {
  x: number;
  z: number;
}

/** Axis-aligned box, min/max corners. */
export interface Rect {
  type: 'rect';
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export interface Circle {
  type: 'circle';
  x: number;
  z: number;
  r: number;
}

/**
 * A simple polygon (convex or not, either winding), closed implicitly: block outlines, wall pieces,
 * water, ledges (SPEC §6.5 organic outlines; rev 7 colliders need angled shapes). Build it with
 * `poly`, which fills in the bounding box used for quick rejection.
 */
export interface Poly {
  type: 'poly';
  pts: Vec2[];
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

export type Shape = Rect | Circle | Poly;

export const v = (x: number, z: number): Vec2 => ({ x, z });
export const len = (a: Vec2): number => Math.hypot(a.x, a.z);
export const dist = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);

export function rect(x0: number, z0: number, x1: number, z1: number): Rect {
  return {
    type: 'rect',
    x0: Math.min(x0, x1),
    z0: Math.min(z0, z1),
    x1: Math.max(x0, x1),
    z1: Math.max(z0, z1),
  };
}

export function circle(x: number, z: number, r: number): Circle {
  return { type: 'circle', x, z, r };
}

export function poly(pts: readonly Vec2[]): Poly {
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
  return { type: 'poly', pts: pts.map((p) => ({ x: p.x, z: p.z })), x0, z0, x1, z1 };
}

/** A shape's bounding box (any member). */
export function shapeBounds(s: Shape): { x0: number; z0: number; x1: number; z1: number } {
  if (s.type === 'circle') return { x0: s.x - s.r, z0: s.z - s.r, x1: s.x + s.r, z1: s.z + s.r };
  return { x0: s.x0, z0: s.z0, x1: s.x1, z1: s.z1 };
}

/** Even-odd point-in-polygon test (points on an edge may go either way). */
export function pointInPoly(p: Vec2, pts: readonly Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i]!;
    const b = pts[j]!;
    if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) {
      inside = !inside;
    }
  }
  return inside;
}

/** The point on segment a→b nearest p. */
export function closestOnSegment(p: Vec2, a: Vec2, b: Vec2): Vec2 {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.min(1, Math.max(0, ((p.x - a.x) * dx + (p.z - a.z) * dz) / l2)) : 0;
  return { x: a.x + dx * t, z: a.z + dz * t };
}

/** The point on a polygon's boundary nearest p. */
function closestOnPoly(p: Vec2, pts: readonly Vec2[]): Vec2 {
  let best: Vec2 = pts[0]!;
  let bestD = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const c = closestOnSegment(p, pts[j]!, pts[i]!);
    const d = (c.x - p.x) ** 2 + (c.z - p.z) ** 2;
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

/** Yaw (radians) whose forward vector is (sin, cos): three.js convention for +z forward at 0. */
export function yawOf(d: Vec2): number {
  return Math.atan2(d.x, d.z);
}

export function dirOf(yaw: number): Vec2 {
  return { x: Math.sin(yaw), z: Math.cos(yaw) };
}

/** Distance from a point to a shape's boundary region (0 inside). */
export function distToShape(p: Vec2, s: Shape): number {
  if (s.type === 'circle') return Math.max(0, Math.hypot(p.x - s.x, p.z - s.z) - s.r);
  if (s.type === 'poly') {
    if (pointInPoly(p, s.pts)) return 0;
    return dist(p, closestOnPoly(p, s.pts));
  }
  const dx = Math.max(s.x0 - p.x, 0, p.x - s.x1);
  const dz = Math.max(s.z0 - p.z, 0, p.z - s.z1);
  return Math.hypot(dx, dz);
}

/**
 * Pushes a circle body (center p, radius r) out of a static shape. Mutates p; returns true if it
 * moved. Only the penetration is removed, so a body sliding along a wall keeps its tangent motion.
 */
export function pushOut(p: Vec2, r: number, s: Shape): boolean {
  if (s.type === 'circle') {
    const dx = p.x - s.x;
    const dz = p.z - s.z;
    const d = Math.hypot(dx, dz);
    const min = r + s.r;
    if (d >= min) return false;
    if (d < 1e-9) {
      p.x = s.x + min;
      return true;
    }
    p.x = s.x + (dx / d) * min;
    p.z = s.z + (dz / d) * min;
    return true;
  }
  if (s.type === 'poly') {
    if (p.x < s.x0 - r || p.x > s.x1 + r || p.z < s.z0 - r || p.z > s.z1 + r) return false;
    const c = closestOnPoly(p, s.pts);
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const d = Math.hypot(dx, dz);
    if (pointInPoly(p, s.pts)) {
      // Center inside: leave through the nearest edge, out to r past it.
      if (d < 1e-9) return false;
      p.x = c.x - (dx / d) * r;
      p.z = c.z - (dz / d) * r;
      return true;
    }
    if (d >= r) return false;
    if (d < 1e-9) return false;
    p.x = c.x + (dx / d) * r;
    p.z = c.z + (dz / d) * r;
    return true;
  }
  const cx = Math.min(Math.max(p.x, s.x0), s.x1);
  const cz = Math.min(Math.max(p.z, s.z0), s.z1);
  const dx = p.x - cx;
  const dz = p.z - cz;
  const d2 = dx * dx + dz * dz;
  if (d2 >= r * r) return false;
  if (d2 > 1e-12) {
    const d = Math.sqrt(d2);
    p.x = cx + (dx / d) * r;
    p.z = cz + (dz / d) * r;
    return true;
  }
  // Center inside the box: leave by the nearest side.
  const left = p.x - s.x0;
  const right = s.x1 - p.x;
  const top = p.z - s.z0;
  const bottom = s.z1 - p.z;
  const m = Math.min(left, right, top, bottom);
  if (m === left) p.x = s.x0 - r;
  else if (m === right) p.x = s.x1 + r;
  else if (m === top) p.z = s.z0 - r;
  else p.z = s.z1 + r;
  return true;
}

/** Does segment a→b pass through the shape (grown by `pad`)? Sampled; fine for short map rays. */
export function segmentHits(a: Vec2, b: Vec2, s: Shape, pad = 0): boolean {
  const n = Math.max(2, Math.ceil(dist(a, b) / 0.2));
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    if (distToShape({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t }, s) <= pad) return true;
  }
  return false;
}

// ---- Heights (SPEC §5, §6.5; decision #80): one height per ground point, looked up ----

/** A flat region of the height field: every point inside it stands at `h` meters. */
export interface HeightRegion {
  outline: Vec2[];
  h: number;
}

/** One end of a ramp: the middle of its edge and that edge's height. */
export interface RampEnd {
  at: Vec2;
  h: number;
}

/** Anything `heightAt` can read: a map's height field plus its ramps (`MapDef`, `ZooMap`). */
export interface HeightSource {
  /**
   * `base` everywhere, then each region in painter's order (the last region that holds a point
   * wins), so rings can stack as nested outlines (SPEC §6.5 "height belongs to the rings").
   */
  heightField: { base: number; regions: HeightRegion[] };
  /** Ramps override the flat regions: the height runs linearly from `from` to `to`. */
  ramps: { region: Vec2[]; from: RampEnd; to: RampEnd }[];
}

/**
 * The ground height at (x, z), meters (SPEC §5: looked up, never simulated). A point on a ramp
 * blends between its ends along the from→to axis; anywhere else the last flat region holding it,
 * else the base.
 */
export function heightAt(map: HeightSource, x: number, z: number): number {
  const p = { x, z };
  for (const r of map.ramps) {
    if (!pointInPoly(p, r.region)) continue;
    const ax = r.to.at.x - r.from.at.x;
    const az = r.to.at.z - r.from.at.z;
    const l2 = ax * ax + az * az;
    const t =
      l2 > 1e-12
        ? Math.min(1, Math.max(0, ((x - r.from.at.x) * ax + (z - r.from.at.z) * az) / l2))
        : 0;
    return r.from.h + (r.to.h - r.from.h) * t;
  }
  const regions = map.heightField.regions;
  for (let i = regions.length - 1; i >= 0; i--) {
    const g = regions[i]!;
    if (pointInPoly(p, g.outline)) return g.h;
  }
  return map.heightField.base;
}
