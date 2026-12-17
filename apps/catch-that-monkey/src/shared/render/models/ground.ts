// Ground dressing (SPEC §6.5, §6.17): plank lines across every ramp, so ramps read as "walk here" at
// a glance next to ledges, and the outer wall's trim. Looks only: heights and footprints are the map's.
import type { MapDef } from '../../../content/maps/types';
import type { Vec2 } from '../../sim/geom';
import { theme } from '../../theme';
import { PALETTE as P } from '../kit';
import type { GeoBuilder } from '../blockout/mesh';
import { band } from '../blockout/poly';
import { biomeAt } from '../blockout/terrain';
import { mix, TONES } from './common';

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

/** The zoo wall's trim: a coping in each biome's color, and a capped pillar every few meters. */
export function addWallTrim(map: MapDef, b: GeoBuilder, topAt: (i: number) => number): void {
  const w = map.wall.outline;
  const t = map.wall.thickness;
  const inward = (p: Vec2): Vec2 => ({
    x: p.x + (map.center.x - p.x) * 0.05,
    z: p.z + (map.center.z - p.z) * 0.05,
  });
  w.forEach((a, i) => {
    const e = w[(i + 1) % w.length]!;
    const len = Math.hypot(e.x - a.x, e.z - a.z);
    const top = topAt(i);
    const n = Math.max(2, 2 * Math.round(len / 14));
    const at = (s: number): Vec2 => ({ x: a.x + (e.x - a.x) * s, z: a.z + (e.z - a.z) * s });
    for (let j = 0; j < n; j++) {
      const p = at(j / n);
      const q = at((j + 1) / n);
      const mid = at((j + 0.5) / n);
      const color = TONES[biomeAt(map, inward(mid))].accent;
      b.prism(band(p, q, t + 0.24), top, top + 0.24, color, mix(color, P.white, 0.15));
      const u = { x: (e.x - a.x) / len, z: (e.z - a.z) / len };
      const post = (half: number): Vec2[] =>
        band(
          { x: p.x - u.x * half, z: p.z - u.z * half },
          { x: p.x + u.x * half, z: p.z + u.z * half },
          half * 2,
        );
      b.prism(post(t / 2 + 0.2), top - 0.6, top + 0.6, Z.stone.num, Z.stone.num);
      b.prism(post(t / 2 + 0.3), top + 0.6, top + 0.8, P.white, P.white);
    }
  });
}
