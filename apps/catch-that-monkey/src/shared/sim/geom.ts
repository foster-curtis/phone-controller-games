// 2D geometry on the ground plane (x right, z toward the viewer/south), meters. Plain TS (SPEC §5).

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

export type Shape = Rect | Circle;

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
