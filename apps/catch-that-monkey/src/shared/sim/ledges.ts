// The ledge rule (SPEC §5, §6.9; decision #82; BUILD_PLAN §8 rev 7 answers Q5): a catch counts when
// the net reaches the monkey and no ledge lies between the net's center and the monkey. Heights are
// never compared, so a ramp never blocks a catch. Plain TS (SPEC §5).
import type { Vec2 } from './geom';
import type { ZooMap } from './map';

const cross = (ax: number, az: number, bx: number, bz: number): number => ax * bz - az * bx;

/** Do segments p1→p2 and q1→q2 touch (end points included)? */
export function segmentsCross(p1: Vec2, p2: Vec2, q1: Vec2, q2: Vec2): boolean {
  const rx = p2.x - p1.x;
  const rz = p2.z - p1.z;
  const sx = q2.x - q1.x;
  const sz = q2.z - q1.z;
  const den = cross(rx, rz, sx, sz);
  const qpx = q1.x - p1.x;
  const qpz = q1.z - p1.z;
  if (Math.abs(den) < 1e-12) {
    // Parallel: only collinear overlaps count.
    if (Math.abs(cross(qpx, qpz, rx, rz)) > 1e-12) return false;
    const rr = rx * rx + rz * rz;
    if (rr < 1e-12) return false;
    const t0 = (qpx * rx + qpz * rz) / rr;
    const t1 = t0 + (sx * rx + sz * rz) / rr;
    return Math.max(t0, t1) >= 0 && Math.min(t0, t1) <= 1;
  }
  const t = cross(qpx, qpz, sx, sz) / den;
  const u = cross(qpx, qpz, rx, rz) / den;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

/** Whether any ledge line of the map crosses the segment a→b (the ledge rule's test). */
export function ledgeBetween(map: ZooMap, a: Vec2, b: Vec2): boolean {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const z0 = Math.min(a.z, b.z);
  const z1 = Math.max(a.z, b.z);
  for (const l of map.def.ledges) {
    for (let i = 1; i < l.line.length; i++) {
      const p = l.line[i - 1]!;
      const q = l.line[i]!;
      if (Math.max(p.x, q.x) < x0 || Math.min(p.x, q.x) > x1) continue;
      if (Math.max(p.z, q.z) < z0 || Math.min(p.z, q.z) > z1) continue;
      if (segmentsCross(a, b, p, q)) return true;
    }
  }
  return false;
}
