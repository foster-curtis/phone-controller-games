// Ground dressing (SPEC §6.5, §6.17): plank lines across every ramp, so ramps read as "walk here" at
// a glance next to ledges, and the plaza's fountain. Looks only: heights and footprints are the map's.
import type * as THREE from 'three';
import type { MapDef } from '../../../content/maps/types';
import type { Vec2 } from '../../sim/geom';
import { theme } from '../../theme';
import type { GeoBuilder } from '../blockout/mesh';
import { band } from '../blockout/poly';
import { Kit, PALETTE as P } from '../kit';
import { mix } from './dress';

const Z = theme.zoo;
/** One plank seam every this many meters along a ramp. */
const PLANK_M = 0.75;

/** Where the line through `p` along (dx, dz) leaves the outline, either way from `p`. */
function chord(pts: readonly Vec2[], p: Vec2, dx: number, dz: number): [number, number] | null {
  let lo = -Infinity;
  let hi = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[j]!;
    const ex = pts[i]!.x - a.x;
    const ez = pts[i]!.z - a.z;
    const det = dx * ez - dz * ex;
    if (Math.abs(det) < 1e-9) continue;
    const t = ((a.x - p.x) * ez - (a.z - p.z) * ex) / det;
    const u = ((a.x - p.x) * dz - (a.z - p.z) * dx) / det;
    if (u < 0 || u > 1) continue;
    if (t < 0) lo = Math.max(lo, t);
    else hi = Math.min(hi, t);
  }
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
}

export function addRampPlanks(map: MapDef, b: GeoBuilder): number {
  const color = mix(Z.ramp.num, Z.woodDark.num, 0.5);
  let n = 0;
  for (const r of map.ramps) {
    const ax = r.to.at.x - r.from.at.x;
    const az = r.to.at.z - r.from.at.z;
    const len = Math.hypot(ax, az);
    if (len < 0.5) continue;
    const ux = ax / len;
    const uz = az / len;
    const y = (p: Vec2) => {
      const t = ((p.x - r.from.at.x) * ux + (p.z - r.from.at.z) * uz) / len;
      return r.from.h + (r.to.h - r.from.h) * Math.min(1, Math.max(0, t)) + 0.025;
    };
    const count = Math.max(2, Math.round(len / PLANK_M));
    for (let i = 0; i <= count; i++) {
      const s = 0.06 + ((len - 0.12) * i) / count;
      const p = { x: r.from.at.x + ux * s, z: r.from.at.z + uz * s };
      const c = chord(r.region, p, -uz, ux);
      if (!c) continue;
      const end = (t: number): Vec2 => ({ x: p.x - uz * t, z: p.z + ux * t });
      b.convex(band(end(c[0] * 0.97), end(c[1] * 0.97), i % count ? 0.1 : 0.18), y, color);
      n++;
    }
  }
  return n;
}

/** The plaza's fountain: an eight-sided basin, a stem, an upper bowl and falling water. */
export function fountainGeometry(map: MapDef): THREE.BufferGeometry {
  const { center, height, fountainRadius: r } = map.plaza;
  const k = new Kit();
  const stone = Z.stone.num;
  const light = mix(stone, P.white, 0.45);
  k.cyl(r * 0.94, r, 0.62, stone, { y: -0.05 }, 8);
  k.cyl(r, r, 0.16, light, { y: 0.56 }, 8);
  k.cyl(r * 0.84, r * 0.84, 0.03, Z.pool.num, { y: 0.72 }, 8);
  k.cyl(0.2, 0.34, 1.1, stone, { y: 0.6 }, 8);
  k.cyl(0.82, 0.3, 0.3, light, { y: 1.55 }, 8);
  k.cyl(0.7, 0.7, 0.03, Z.pool.num, { y: 1.85 }, 8);
  k.cyl(0.1, 0.16, 0.45, stone, { y: 1.8 }, 6);
  k.ball(0.2, P.gold, { y: 2.35 }, 1);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    const at = { x: Math.cos(a) * 0.86, z: Math.sin(a) * 0.86 };
    k.cyl(0.05, 0.09, 1.05, mix(Z.pool.num, P.white, 0.45), { ...at, y: 0.74 }, 5);
    k.ball(0.14, P.white, { ...at, y: 0.76, sy: 0.4 }, 0);
  }
  const g = k.build();
  g.translate(center.x, height, center.z);
  return g;
}
