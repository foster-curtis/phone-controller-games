// Block-out map features (SPEC §6.5 plaza, slides and the outer wall; BUILD_PLAN CTMR4): the
// fountain block on the plaza, the water, the slide lanes with their direction chevrons and side
// rails, and the octagon wall. Plain vertex-colored geometry in the brand's feature colors.
import type { MapDef, Slide } from '../../../content/maps/types';
import { heightAt, type Vec2 } from '../../sim/geom';
import { FEATURE_COLORS } from './colors';
import type { GeoBuilder } from './mesh';
import { band, centroid, circlePts } from './poly';

export const FEATURE_SIZES = {
  /** The fountain's rim above the plaza (m). */
  fountainM: 0.8,
  /** Water sits this far over the ground under it (m). */
  waterLiftM: 0.04,
  /** A slide lane rides this far over the ground at its ends (m). */
  laneLiftM: 0.06,
  /** Side rails above the lane (m). */
  railM: 0.25,
  /** A chevron every this many meters along the lane. */
  chevronEveryM: 1.6,
  /** The octagon wall's height above the highest ground beside it (m). */
  wallM: 2.2,
} as const;

/** The fountain: a round block on the plaza, its top the water's color. */
export function addFountain(map: MapDef, b: GeoBuilder): void {
  const p = map.plaza;
  b.prism(
    circlePts(p.center, p.fountainRadius, 16),
    p.height - 0.05,
    p.height + FEATURE_SIZES.fountainM,
    FEATURE_COLORS.ledge,
    FEATURE_COLORS.water,
  );
}

/** Water outlines, flat just over the ground at their centers. */
export function addWater(map: MapDef, b: GeoBuilder): void {
  for (const w of map.water) {
    const c = centroid(w);
    b.flat(w, heightAt(map, c.x, c.z) + FEATURE_SIZES.waterLiftM, FEATURE_COLORS.water);
  }
}

interface LanePoint {
  p: Vec2;
  /** Distance along the lane from the top (m). */
  s: number;
}

function lanePoints(sl: Slide): { pts: LanePoint[]; length: number } {
  const pts: LanePoint[] = [];
  let s = 0;
  sl.lane.forEach((p, i) => {
    if (i) s += Math.hypot(p.x - sl.lane[i - 1]!.x, p.z - sl.lane[i - 1]!.z);
    pts.push({ p, s });
  });
  return { pts, length: s };
}

/** The lane's height `s` meters from its top: a straight run from `fromH` down to `toH`. */
export function laneHeight(sl: Slide, s: number, length: number): number {
  const t = length > 1e-6 ? Math.min(1, Math.max(0, s / length)) : 0;
  return sl.fromH + (sl.toH - sl.fromH) * t;
}

/** A point `t` (0..1) along a slide's lane by length, and the lane's direction there. */
export function lanePoint(sl: Slide, t: number): { p: Vec2; dir: Vec2 } {
  const { pts, length } = lanePoints(sl);
  const target = Math.min(1, Math.max(0, t)) * length;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const e = pts[i]!;
    if (target <= e.s || i === pts.length - 1) {
      const seg = e.s - a.s;
      const k = seg > 1e-9 ? Math.min(1, Math.max(0, (target - a.s) / seg)) : 0;
      const dx = e.p.x - a.p.x;
      const dz = e.p.z - a.p.z;
      const l = Math.hypot(dx, dz) || 1;
      return { p: { x: a.p.x + dx * k, z: a.p.z + dz * k }, dir: { x: dx / l, z: dz / l } };
    }
  }
  return { p: sl.top, dir: { x: 0, z: 1 } };
}

/** One slide: the lane strip, chevrons pointing downhill, and rails down to the ground. */
export function addSlide(map: MapDef, sl: Slide, b: GeoBuilder): number {
  const { pts, length } = lanePoints(sl);
  const half = sl.width / 2;
  const lift = FEATURE_SIZES.laneLiftM;
  const y = (s: number) => laneHeight(sl, s, length) + lift;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1]!;
    const e = pts[i]!;
    const dx = e.p.x - a.p.x;
    const dz = e.p.z - a.p.z;
    const l = Math.hypot(dx, dz);
    if (l < 1e-4) continue;
    const nx = (-dz / l) * half;
    const nz = (dx / l) * half;
    const al = { x: a.p.x + nx, z: a.p.z + nz };
    const ar = { x: a.p.x - nx, z: a.p.z - nz };
    const el = { x: e.p.x + nx, z: e.p.z + nz };
    const er = { x: e.p.x - nx, z: e.p.z - nz };
    const ya = y(a.s);
    const ye = y(e.s);
    b.quad(
      { x: al.x, y: ya, z: al.z },
      { x: el.x, y: ye, z: el.z },
      { x: er.x, y: ye, z: er.z },
      { x: ar.x, y: ya, z: ar.z },
      FEATURE_COLORS.slide,
    );
    // Rails: from the ground (or the lane, if lower) up past the lane edge, so the chute reads.
    for (const [p, q] of [
      [al, el],
      [ar, er],
    ] as const) {
      const ga = Math.min(heightAt(map, p.x, p.z), ya) - 0.02;
      const ge = Math.min(heightAt(map, q.x, q.z), ye) - 0.02;
      b.wall(
        p,
        q,
        ga,
        ge,
        ya + FEATURE_SIZES.railM,
        ye + FEATURE_SIZES.railM,
        FEATURE_COLORS.slide,
      );
    }
  }
  // Chevrons pointing down the lane (SPEC §6.7 arrows; the 3D lane carries them too).
  let n = 0;
  for (let s = FEATURE_SIZES.chevronEveryM / 2; s < length; s += FEATURE_SIZES.chevronEveryM) {
    const { p, dir } = lanePoint(sl, s / length);
    const nx = -dir.z;
    const nz = dir.x;
    const tip = { x: p.x + dir.x * 0.35, z: p.z + dir.z * 0.35 };
    const cy = y(s) + 0.02;
    for (const k of [-1, 1]) {
      const tail = {
        x: p.x - dir.x * 0.35 + nx * k * half * 0.6,
        z: p.z - dir.z * 0.35 + nz * k * half * 0.6,
      };
      b.convex(band(tail, tip, 0.2), () => cy, FEATURE_COLORS.chevron);
    }
    n++;
  }
  return n;
}

/** The octagon wall: a band per side, up past the highest ground beside it. */
export function addWall(map: MapDef, b: GeoBuilder): void {
  const w = map.wall.outline;
  for (let i = 0; i < w.length; i++) {
    const a = w[i]!;
    const e = w[(i + 1) % w.length]!;
    const piece = band(a, e, map.wall.thickness);
    const hs = [a, e, { x: (a.x + e.x) / 2, z: (a.z + e.z) / 2 }].map((p) => {
      // Sample just inside the wall, toward the map center.
      const dx = map.center.x - p.x;
      const dz = map.center.z - p.z;
      const l = Math.hypot(dx, dz) || 1;
      const k = map.wall.thickness;
      return heightAt(map, p.x + (dx / l) * k, p.z + (dz / l) * k);
    });
    const lo = Math.min(...hs, map.heightField.base) - 0.5;
    b.prism(
      piece,
      lo,
      Math.max(...hs) + FEATURE_SIZES.wallM,
      FEATURE_COLORS.ledge,
      FEATURE_COLORS.ledge,
    );
  }
}
