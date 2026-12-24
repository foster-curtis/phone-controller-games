// Block-out terrain (SPEC §5 "height is looked up", §6.5 heights, ledges and ramps, §12.8; BUILD_PLAN
// CTMR4): one vertex-colored mesh built from the map's height field. Each flat region and ramp shows
// only where it wins in `heightAt`'s order (ramps first, then the last region holding a point, then
// the base), cut into convex pieces along the other shapes' edges; wherever two neighbors differ in
// height a vertical ledge face fills the step, and a coping strip marks each ledge's top edge. Ground
// is the pale biome tint; the plaza and ramps take their feature colors.
import type { BiomeId, MapDef } from '../../../content/maps/types';
import { pointInPoly, type Vec2 } from '../../sim/geom';
import { groundLookup } from '../ground';
import { BIOME_COLORS, FEATURE_COLORS } from './colors';
import type { GeoBuilder } from './mesh';
import {
  band,
  centroid,
  circlePts,
  fillPieces,
  isInside,
  refine,
  splitBySegment,
  subtract,
} from './poly';

/** Ground drawn this far past the map square, so views over the wall see land (m). */
export const TERRAIN_MARGIN_M = 30;
/** Height steps smaller than this get no ledge face (m). */
const STEP_MIN = 0.02;
/** The ledge coping: a strip this wide along the top of each ledge, on the high side (m). */
const COPING_M = 0.35;

interface Surface {
  outline: Vec2[];
  kind: 'ramp' | 'flat';
  h: (p: Vec2) => number;
  /** A ramp's height stops changing past its two ends: pieces are cut along these lines. */
  creases?: [Vec2, Vec2][];
}

/** The line through `at`, square to the axis a→b, as a long segment. */
function crease(at: Vec2, ax: number, az: number): [Vec2, Vec2] {
  const l = Math.hypot(ax, az) || 1;
  const nx = (-az / l) * 1e4;
  const nz = (ax / l) * 1e4;
  return [
    { x: at.x - nx, z: at.z - nz },
    { x: at.x + nx, z: at.z + nz },
  ];
}

function rampHeight(r: MapDef['ramps'][number]): (p: Vec2) => number {
  const ax = r.to.at.x - r.from.at.x;
  const az = r.to.at.z - r.from.at.z;
  const l2 = ax * ax + az * az;
  return (p) => {
    const t =
      l2 > 1e-12
        ? Math.min(1, Math.max(0, ((p.x - r.from.at.x) * ax + (p.z - r.from.at.z) * az) / l2))
        : 0;
    return r.from.h + (r.to.h - r.from.h) * t;
  };
}

/** Surfaces in `heightAt`'s priority: ramps in order, then regions last to first, then the base. */
function surfaces(map: MapDef): Surface[] {
  const out: Surface[] = map.ramps.map((r) => {
    const ax = r.to.at.x - r.from.at.x;
    const az = r.to.at.z - r.from.at.z;
    return {
      outline: r.region,
      kind: 'ramp' as const,
      h: rampHeight(r),
      creases: [crease(r.from.at, ax, az), crease(r.to.at, ax, az)],
    };
  });
  const regions = map.heightField.regions;
  for (let i = regions.length - 1; i >= 0; i--) {
    const g = regions[i]!;
    out.push({ outline: g.outline, kind: 'flat', h: () => g.h });
  }
  const m = TERRAIN_MARGIN_M;
  const a = map.across;
  const base = map.heightField.base;
  out.push({
    outline: [
      { x: -m, z: -m },
      { x: a + m, z: -m },
      { x: a + m, z: a + m },
      { x: -m, z: a + m },
    ],
    kind: 'flat',
    h: () => base,
  });
  return out;
}

/** The biome a ground point belongs to: its region, else the corner it lies toward. */
export function biomeAt(map: MapDef, p: Vec2): BiomeId {
  for (const b of map.biomes) if (pointInPoly(p, b.region)) return b.id;
  const corner = `${p.z < map.center.z ? 'n' : 's'}${p.x < map.center.x ? 'w' : 'e'}`;
  return map.biomes.find((b) => b.corner === corner)?.id ?? 'jungle';
}

export interface TerrainStats {
  pieces: number;
  ledgeFaces: number;
}

/** Adds the terrain of `map` to `b`. */
export function buildTerrain(map: MapDef, b: GeoBuilder): TerrainStats {
  // One lookup for the whole build: thousands of height queries (ground.ts).
  const ground = groundLookup(map);
  const list = surfaces(map);
  const plaza = circlePts(map.plaza.center, map.plaza.radius, 40);
  // Every corner of a height shape: where a step along a piece's edge can begin or end.
  const corners = list.flatMap((s) => s.outline);
  let pieces = 0;
  let ledgeFaces = 0;
  for (let k = 0; k < list.length; k++) {
    const s = list[k]!;
    let parts = fillPieces(s.outline);
    for (let j = 0; j < k; j++) parts = subtract(parts, list[j]!.outline);
    // A ramp's height is flat past its ends: cut there so each piece is one linear slope.
    for (const [a, e] of s.creases ?? [])
      parts = parts.flatMap((p) => splitBySegment(p, a, e) ?? [p]);
    if (!parts.length) continue;
    // Color: ramps in the ramp color; flat ground split at the plaza's edge and the biome borders.
    const colored: { piece: Vec2[]; color: number }[] = [];
    if (s.kind === 'ramp')
      for (const p of parts) colored.push({ piece: p, color: FEATURE_COLORS.ramp });
    else {
      let cut = refine(parts, plaza);
      for (const bio of map.biomes) cut = refine(cut, bio.region);
      for (const p of cut) {
        const color = isInside(p, plaza)
          ? FEATURE_COLORS.plaza
          : BIOME_COLORS[biomeAt(map, centroid(p))].ground;
        colored.push({ piece: p, color });
      }
    }
    for (const { piece, color } of colored) {
      pieces++;
      b.convex(piece, s.h, color);
      ledgeFaces += stepFaces(ground, piece, s.h, corners, b);
    }
  }
  for (const l of map.ledges) addCoping(ground, l.line, l.highH, b);
  return { pieces, ledgeFaces };
}

/**
 * Ledge faces for one piece: along every edge where the ground just outside is lower than this
 * piece, a vertical face from that ground up to this piece's edge (the higher side draws it, so
 * each step is drawn once). An edge can run on past the corner of the shape that made it, so it is
 * first cut at every shape corner lying on it: the step is then the same along each part.
 */
function stepFaces(
  ground: (x: number, z: number) => number,
  piece: Vec2[],
  h: (p: Vec2) => number,
  corners: readonly Vec2[],
  b: GeoBuilder,
): number {
  const c = centroid(piece);
  let n = 0;
  for (let i = 0; i < piece.length; i++) {
    const a = piece[i]!;
    const e = piece[(i + 1) % piece.length]!;
    const dx = e.x - a.x;
    const dz = e.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) continue;
    const ux = dx / len;
    const uz = dz / len;
    // Outward normal: away from the (convex) piece's centroid.
    let nx = -uz;
    let nz = ux;
    if (((a.x + e.x) / 2 - c.x) * nx + ((a.z + e.z) / 2 - c.z) * nz < 0) {
      nx = -nx;
      nz = -nz;
    }
    const cuts = [0, 1];
    for (const q of corners) {
      const t = ((q.x - a.x) * ux + (q.z - a.z) * uz) / len;
      if (t <= 1e-6 || t >= 1 - 1e-6) continue;
      if (Math.abs((q.x - a.x) * nx + (q.z - a.z) * nz) < 1e-5) cuts.push(t);
    }
    cuts.sort((x, y) => x - y);
    for (let k = 1; k < cuts.length; k++) {
      const t0 = cuts[k - 1]!;
      const t1 = cuts[k]!;
      const seg = (t1 - t0) * len;
      if (seg < 1e-4) continue;
      const p0 = { x: a.x + dx * t0, z: a.z + dz * t0 };
      const p1 = { x: a.x + dx * t1, z: a.z + dz * t1 };
      const inset = Math.min(0.01, seg * 0.01);
      const off = 0.01;
      const o0 = ground(p0.x + ux * inset + nx * off, p0.z + uz * inset + nz * off);
      const o1 = ground(p1.x - ux * inset + nx * off, p1.z - uz * inset + nz * off);
      const h0 = h(p0);
      const h1 = h(p1);
      if (h0 - o0 < STEP_MIN && h1 - o1 < STEP_MIN) continue;
      b.wall(p0, p1, Math.min(o0, h0), Math.min(o1, h1), h0, h1, FEATURE_COLORS.ledge);
      n++;
    }
  }
  return n;
}

/** A strip along the ledge's top edge, on the high side, so ledges read from above. */
function addCoping(
  ground: (x: number, z: number) => number,
  line: Vec2[],
  highH: number,
  b: GeoBuilder,
): void {
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!;
    const e = line[i]!;
    const len = Math.hypot(e.x - a.x, e.z - a.z);
    if (len < 1e-4) continue;
    const nx = -(e.z - a.z) / len;
    const nz = (e.x - a.x) / len;
    const mx = (a.x + e.x) / 2;
    const mz = (a.z + e.z) / 2;
    const s = ground(mx + nx * 0.5, mz + nz * 0.5) >= ground(mx - nx * 0.5, mz - nz * 0.5) ? 1 : -1;
    const shift = (p: Vec2): Vec2 => ({
      x: p.x + nx * s * (COPING_M / 2),
      z: p.z + nz * s * (COPING_M / 2),
    });
    b.convex(band(shift(a), shift(e), COPING_M), () => highH + 0.02, FEATURE_COLORS.ledge);
  }
}
