// The zoo generator (SPEC §6.5, §6.6, §12.7; decisions #70–#77, #79, #83, #86): one layout
// definition (definition.ts) → `zoo-r2`, `zoo-r3`, `zoo-r4` as `MapDef` v2 data that the sim, the 3D
// scene and the overview all read. Nothing is random (#79); the same call always builds the same map.
//
// Geometry: everything sits on "octagon polar" coordinates (r, θ): the point at angle θ on the rounded
// octagon whose flats lie r meters from the center (#83: rings follow the octagon with rounded
// corners). Ring centerlines are 16 / 28 / 40 / 52 m out with the BALANCE defaults: the water's edge
// plus half a path, then one path plus one row per ring. One quarter (a biome) is built at a time with
// its angle offset by a quarter turn, so the four biomes match exactly (SPEC §6.5).
//
// Walkable: paths, the plaza, ramps, slides and courts; everything else is solid (SPEC §6.5). A block
// sits in the cell between its paths with organic edges; the gaps left round it are path. On a raised
// row (its floor above the ring on its plaza side, #76) the block's low side lies on that ring's edge
// (the ledge) and each ramp fills the whole gap between the blocks either side of its path, so every
// walkable point there takes the ramp's height; a raised court's sides lie on the ramps' edges and
// carry ledges, its upper side stays open.
import { BALANCE } from '../balance';
import { heightAt, type HeightRegion, type Vec2 } from '../../shared/sim/geom';
import { clockwise } from '../../shared/sim/map';
import {
  PLAZA_HEIGHT_STEPS,
  ringHeightSteps,
  rowFloorSteps,
  rowIsRaised,
} from '../../shared/sim/heights';
import {
  BLOCK_INSET_M,
  COURT_ARM_GAP_M,
  COURT_SLIDE_TOP_INSET_M,
  CROSS_BOW_M,
  KEEPER_SPAWNS,
  KIOSK_SIZE_M,
  KIOSKS_BY_ROW,
  MONKEY_SPAWN,
  PLAZA_SLIDE_DEG,
  PLAZA_SLIDE_TOP_INSET_M,
  QUARTER_AVENUES,
  QUARTER_BIOMES,
  QUARTER_CORNERS,
  RING_CORNER_ROUNDING,
  ROWS,
  type RowDef,
  SLIDE_WIDTH_M,
  WALL_THICKNESS_M,
  FOUNTAIN_RADIUS_M,
} from './definition';
import { BLOCK_NAMES } from './names';
import type {
  Biome,
  Block,
  LandmarkKind,
  Ledge,
  MapDef,
  Path,
  Ramp,
  RingCount,
  Slide,
} from './types';

/** The map dimensions the generator reads (SPEC §7; BALANCE at load, so CTM15 can vary them). */
export interface ZooDims {
  pathWidthM: number;
  blockDepthM: number;
  plazaDiameterM: number;
  plazaWaterDiameterM: number;
  heightStepM: number;
}

/** The dimensions in BALANCE now. */
export function balanceDims(): ZooDims {
  return {
    pathWidthM: BALANCE.pathWidthM,
    blockDepthM: BALANCE.blockDepthM,
    plazaDiameterM: BALANCE.plazaDiameterM,
    plazaWaterDiameterM: BALANCE.plazaWaterDiameterM,
    heightStepM: BALANCE.heightStepM,
  };
}

const DEG = Math.PI / 180;
const QUARTER = Math.PI / 2;
const TAN_8TH = Math.tan(Math.PI / 8);
/** Normalized overshoot that pushes a blob past an exact side before it is clamped onto it. */
const OVERSHOOT = 0.35;
/** Ring and outline sampling: points per full turn (a multiple of 8 keeps the symmetry exact). */
const RING_SAMPLES = 144;
/** Radial steps of a cell's side-angle table (an 8 m row → 25 cm steps). */
const CELL_GRID = 32;

/**
 * The rounded octagon with apothem 1 (flats facing east, south-east, … at multiples of 45°) and
 * corner radius `k`: its distance from the center in direction θ (radians).
 */
export function octRadius(theta: number, k = RING_CORNER_ROUNDING): number {
  const sector = Math.PI / 4;
  const phi = Math.abs(theta - Math.round(theta / sector) * sector);
  const a = 1 - k;
  if (Math.tan(phi) <= a * TAN_8TH) return 1 / Math.cos(phi);
  // On the corner arc: centered on the inner octagon's vertex (a, a·tan 22.5°), radius k.
  const dx = Math.cos(phi);
  const dz = Math.sin(phi);
  const vx = a;
  const vz = a * TAN_8TH;
  const dv = dx * vx + dz * vz;
  return dv + Math.sqrt(dv * dv - (vx * vx + vz * vz) + k * k);
}

interface Frame {
  c: Vec2;
  w: number;
}

/** The point at octagon radius r, angle th (radians; 0 = east, π/2 = south since z grows south). */
function polar(f: Frame, r: number, th: number): Vec2 {
  const u = r * octRadius(th);
  return { x: f.c.x + u * Math.cos(th), z: f.c.z + u * Math.sin(th) };
}

/** A full rounded-octagon outline at radius r, starting at east. */
function ringOutline(f: Frame, r: number): Vec2[] {
  return Array.from({ length: RING_SAMPLES }, (_, i) =>
    polar(f, r, (2 * Math.PI * i) / RING_SAMPLES),
  );
}

/** Points along the octagon at radius r from th0 to th1 (ends included), about every `stepM`. */
function arcPts(f: Frame, r: number, th0: number, th1: number, stepM = 1.5): Vec2[] {
  const n = Math.max(1, Math.ceil((Math.abs(th1 - th0) * r * 1.05) / stepM));
  return Array.from({ length: n + 1 }, (_, i) => polar(f, r, th0 + ((th1 - th0) * i) / n));
}

/**
 * The angle that puts a point `half` meters from (r, th) along the octagon at radius r, on the
 * clockwise (`sign` 1) or anticlockwise (−1) side: a path's half-width as an angle. Exact for the
 * straight avenues on the flats.
 */
function halfAngle(f: Frame, r: number, th: number, half: number, sign: 1 | -1): number {
  const p = polar(f, r, th);
  let lo = 0;
  let hi = 1.2;
  // 24 halvings: ~1e-7 rad, far below a millimeter at these radii.
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2;
    const q = polar(f, r, th + sign * mid);
    if (Math.hypot(q.x - p.x, q.z - p.z) < half) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));

/** Which sides of a block's cell its outline follows exactly (the rest are organic). */
interface ExactSides {
  inner: boolean;
  outer: boolean;
  left: boolean;
  right: boolean;
}

/** How far a row ramp's foot reaches into the lower ring past its edge, meters. */
const RAMP_FOOT_TUCK_M = 0.25;
/** Longest edge, in the normalized cell frame, of a block outline lying on an exact side. */
const EXACT_EDGE_STEP = 1 / 16;

/**
 * Clips a closed outline in the normalized cell frame to the half-plane `axis` ≥ `at` (`keep` 1) or
 * ≤ `at` (−1), Sutherland–Hodgman. Points made on the clip line sit on it exactly.
 */
function clipHalf(
  pts: readonly [number, number][],
  axis: 0 | 1,
  at: number,
  keep: 1 | -1,
): [number, number][] {
  const out: [number, number][] = [];
  const inside = (p: readonly [number, number]): boolean => keep * (p[axis] - at) >= 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    const pin = inside(p);
    if (pin) out.push(p);
    if (pin !== inside(q)) {
      const t = (at - p[axis]) / (q[axis] - p[axis]);
      const x: [number, number] = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      x[axis] = at;
      // A crossing right at p (p on the line) is p itself.
      const last = out[out.length - 1];
      if (!last || last[0] !== x[0] || last[1] !== x[1]) out.push(x);
    }
  }
  return out;
}

/**
 * A block's outline in its cell's normalized frame (a: 0 on the plaza side → 1 outside; b: 0 on the
 * anticlockwise side → 1 clockwise): a squarish superellipse with a wavy inset on organic sides,
 * pushed past exact sides and clipped onto them (CTMR1-fix-1: clipped, not clamped point by point,
 * which folded the outline back along the side). Stretches on an exact side get points at least
 * every `EXACT_EDGE_STEP`, so they follow the ring or path edge once mapped to the world. `s1`, `s2`
 * vary the waves per block. Simple: the raw curve is star-shaped round the cell's middle, and so is
 * its clip to the cell.
 */
function blobOutline(
  exact: ExactSides,
  depthM: number,
  widthM: number,
  s1: number,
  s2: number,
): [number, number][] {
  let raw: [number, number][] = [];
  const n = 96;
  const mid = (BLOCK_INSET_M[0] + BLOCK_INSET_M[1]) / 2;
  const amp = (BLOCK_INSET_M[1] - BLOCK_INSET_M[0]) / 2;
  for (let i = 0; i < n; i++) {
    const phi = (2 * Math.PI * i) / n;
    const cx = Math.cos(phi);
    const sx = Math.sin(phi);
    // Superellipse with exponent 4: squarish with round corners.
    const ex = Math.sign(cx) * Math.sqrt(Math.abs(cx));
    const ey = Math.sign(sx) * Math.sqrt(Math.abs(sx));
    const m = mid + amp * (0.65 * Math.sin(3 * phi + s1) + 0.35 * Math.sin(5 * phi + s2));
    const ha = (ex < 0 ? exact.inner : exact.outer) ? 0.5 + OVERSHOOT : 0.5 - m / depthM;
    const hb = (ey < 0 ? exact.left : exact.right) ? 0.5 + OVERSHOOT : 0.5 - m / widthM;
    raw.push([0.5 + ex * ha, 0.5 + ey * hb]);
  }
  raw = clipHalf(raw, 0, 0, 1);
  raw = clipHalf(raw, 0, 1, -1);
  raw = clipHalf(raw, 1, 0, 1);
  raw = clipHalf(raw, 1, 1, -1);
  const onSide = (p: [number, number], q: [number, number]): boolean =>
    (p[0] === q[0] && (p[0] === 0 || p[0] === 1)) || (p[1] === q[1] && (p[1] === 0 || p[1] === 1));
  const out: [number, number][] = [];
  for (let i = 0; i < raw.length; i++) {
    const p = raw[i]!;
    const q = raw[(i + 1) % raw.length]!;
    const last = out[out.length - 1];
    if (!last || Math.hypot(p[0] - last[0], p[1] - last[1]) > 1e-6) out.push(p);
    if (!onSide(p, q)) continue;
    const k = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / EXACT_EDGE_STEP);
    for (let j = 1; j < k; j++) {
      const x: [number, number] = [p[0] + ((q[0] - p[0]) * j) / k, p[1] + ((q[1] - p[1]) * j) / k];
      // Keep the side coordinate exact (the ledge finds the low side by a === 0).
      if (p[0] === q[0]) x[0] = p[0];
      else x[1] = p[1];
      out.push(x);
    }
  }
  const first = out[0]!;
  const end = out[out.length - 1]!;
  if (out.length > 1 && Math.hypot(first[0] - end[0], first[1] - end[1]) <= 1e-6) out.pop();
  return out;
}

/** A square kiosk `size` meters a side, centered on p, turned to face the center. */
function kiosk(c: Vec2, p: Vec2, size: number): Vec2[] {
  const l = Math.hypot(p.x - c.x, p.z - c.z) || 1;
  const dx = ((p.x - c.x) / l) * (size / 2);
  const dz = ((p.z - c.z) / l) * (size / 2);
  return [
    { x: p.x - dx - dz, z: p.z - dz + dx },
    { x: p.x + dx - dz, z: p.z + dz + dx },
    { x: p.x + dx + dz, z: p.z + dz - dx },
    { x: p.x - dx + dz, z: p.z - dz - dx },
  ];
}

/**
 * The outline's lateral extent at normalized depth a: its largest b (`side` 1) or smallest (−1), or
 * undefined where the outline doesn't reach that deep.
 */
function latExtent(pts: readonly [number, number][], a: number, side: 1 | -1): number | undefined {
  let best: number | undefined;
  const take = (b: number): void => {
    if (best === undefined || side * b > side * best) best = b;
  };
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i]!;
    const q = pts[(i + 1) % pts.length]!;
    if (p[0] === a) take(p[1]);
    if ((p[0] < a && q[0] > a) || (p[0] > a && q[0] < a)) {
      take(p[1] + ((q[1] - p[1]) * (a - p[0])) / (q[0] - p[0]));
    }
  }
  return best;
}

/** A cross path's or avenue's angle at radius r inside its quarter (radians, quarter offset added). */
type Course = (r: number) => number;

/**
 * Generates one zoo size (SPEC §6.5): `rings` path rings round the plaza, rows 1..rings-1 between
 * them. The 2- and 3-ring zoos are the 4-ring layout with the outer rings and rows removed.
 */
export function generateZoo(rings: RingCount, dims: ZooDims = balanceDims()): MapDef {
  const w = dims.pathWidthM;
  const step = dims.heightStepM;
  const plazaR = dims.plazaDiameterM / 2;
  const waterR = dims.plazaWaterDiameterM / 2;
  /** Ring k's centerline radius. */
  const ringR = (k: number): number => waterR + w / 2 + (k - 1) * (w + dims.blockDepthM);
  const ringH = (k: number): number => ringHeightSteps(k) * step;
  const rowH = (k: number): number => rowFloorSteps(k) * step;
  const plazaH = PLAZA_HEIGHT_STEPS * step;
  const outerR = ringR(rings);
  const across = 2 * (outerR + w / 2 + WALL_THICKNESS_M);
  const c: Vec2 = { x: across / 2, z: across / 2 };
  const f: Frame = { c, w };

  const biomes: Biome[] = [];
  const blocks: Block[] = [];
  const crossPaths: Path[] = [];
  const avenues: Path[] = [];
  const water: Vec2[][] = [];
  const plazaRamps: Ramp[] = [];
  const rowRamps: Ramp[] = [];
  const ledges: Ledge[] = [];
  const plazaSlides: Slide[] = [];
  const courtSlides: Slide[] = [];

  const sharp = (apothem: number, th: number): Vec2 => ({
    x: c.x + (apothem / Math.cos(Math.PI / 8)) * Math.cos(th),
    z: c.z + (apothem / Math.cos(Math.PI / 8)) * Math.sin(th),
  });

  /** A course's two edges at radius r (anticlockwise side, clockwise side). */
  const edges = (course: Course, r: number): [number, number] => {
    const th = course(r);
    return [th - halfAngle(f, r, th, w / 2, -1), th + halfAngle(f, r, th, w / 2, 1)];
  };

  /** A path corridor between r0 and r1 as a polygon (anticlockwise edge out, clockwise edge back). */
  const corridor = (course: Course, r0: number, r1: number, n = 8): Vec2[] => {
    const rs = Array.from({ length: n + 1 }, (_, i) => r0 + ((r1 - r0) * i) / n);
    const left = rs.map((r) => polar(f, r, edges(course, r)[0]));
    const right = rs.map((r) => polar(f, r, edges(course, r)[1])).reverse();
    return [...left, ...right];
  };

  /** One cell of a row: its normalized frame → world mapping, its block outline and kind. */
  interface Cell {
    at: (a: number, b: number) => Vec2;
    blob: [number, number][];
    landmark: LandmarkKind;
    court: boolean;
    widthM: number;
  }

  /** A row's courses (avenue, cross paths, next avenue) and cells inside quarter q. */
  const cellCache = new Map<string, { courses: Course[]; cells: Cell[] }>();
  const rowCells = (q: number, rowDef: RowDef): { courses: Course[]; cells: Cell[] } => {
    const key = `${q}-${rowDef.row}`;
    const hit = cellCache.get(key);
    if (hit) return hit;
    const th0 = q * QUARTER;
    const k = rowDef.row;
    const rk = ringR(k);
    const rk1 = ringR(k + 1);
    const rIn = rk + w / 2;
    const rOut = rk1 - w / 2;
    const raised = rowIsRaised(k);
    const courses: Course[] = [() => th0];
    rowDef.cross.forEach((deg, i) => {
      const sign = (i + k) % 2 === 0 ? 1 : -1;
      courses.push(
        (r) =>
          th0 +
          deg * DEG +
          sign * (CROSS_BOW_M / r) * Math.sin(Math.PI * clamp01((r - rk) / (rk1 - rk))),
      );
    });
    courses.push(() => th0 + QUARTER);
    const cells = rowDef.blocks.map((landmark, j): Cell => {
      const left = courses[j]!;
      const right = courses[j + 1]!;
      // The cell's side angles on a fine radial grid (edges() is a bisection: too slow per point).
      const ls: number[] = [];
      const rs: number[] = [];
      for (let i = 0; i <= CELL_GRID; i++) {
        const r = rIn + (i / CELL_GRID) * (rOut - rIn);
        ls.push(edges(left, r)[1]);
        rs.push(edges(right, r)[0]);
      }
      const at = (a: number, b: number): Vec2 => {
        const x = clamp01(a) * CELL_GRID;
        const i = Math.min(CELL_GRID - 1, Math.floor(x));
        const u = x - i;
        const l = ls[i]! + (ls[i + 1]! - ls[i]!) * u;
        const rr = rs[i]! + (rs[i + 1]! - rs[i]!) * u;
        return polar(f, rIn + a * (rOut - rIn), l + b * (rr - l));
      };
      const court = landmark === 'court';
      // Level rows: organic all round. Raised rows: the low side lies on the ring's edge (the
      // ledge); a court's sides lie on the ramps' edges too (they get ledges).
      const exact: ExactSides = {
        inner: raised,
        outer: false,
        left: raised && court,
        right: raised && court,
      };
      const m0 = at(0.5, 0);
      const m1 = at(0.5, 1);
      const widthM = Math.hypot(m1.x - m0.x, m1.z - m0.z);
      const blob = blobOutline(exact, rOut - rIn, widthM, 1.3 * k + 2.1 * j, 0.7 * j + 1.9 * k);
      return { at, blob, landmark, court, widthM };
    });
    const out = { courses, cells };
    cellCache.set(key, out);
    return out;
  };

  /**
   * The ramp on course i of a raised row in quarter q (0 = the quarter's avenue): it fills the whole
   * gap between the blocks either side (a court's side is the path edge). The height runs along the
   * path from ring to ring; its ends sit where the region's low and high edges are fully reached
   * (heightAt clamps past them), so a wide ramp on a curved stretch meets the ring and the row floor
   * without a step.
   */
  /**
   * One side of a row ramp, from the lower ring's edge (a = 0) to the upper one (a = 1): along the
   * block's outline on the ramp's side (`side` 1: its clockwise extent, −1: anticlockwise), or along
   * the path edge beside a court. Past the block's far side it steps over the block's top and runs
   * up the middle of the cell, so the ramp keeps the gap above the block as before without cutting
   * back across the block's corner (CTMR1-fix-1: that diagonal made the outline cross itself).
   */
  const rampSide = (cell: Cell, side: 1 | -1, n: number): Vec2[] => {
    const out: Vec2[] = [];
    if (cell.court) {
      for (let s = 0; s <= n; s++) out.push(cell.at(s / n, side === 1 ? 1 : 0));
      return out;
    }
    const aMax = Math.max(...cell.blob.map(([a]) => a));
    let last: number | undefined;
    for (let s = 0; s <= n; s++) {
      const a = s / n;
      const b = latExtent(cell.blob, a, side);
      if (b === undefined && last !== undefined) {
        // Up past the block's far side, then over to the middle of the cell.
        const over = (aMax + a) / 2;
        out.push(cell.at(over, last), cell.at(over, 0.5));
        last = undefined;
      }
      if (b !== undefined) last = b;
      out.push(cell.at(a, b ?? 0.5));
    }
    return out;
  };

  /** Points along the octagon at radius r strictly between p and q (both on it), the short way. */
  const arcBetween = (r: number, p: Vec2, q: Vec2): Vec2[] => {
    const tp = Math.atan2(p.z - c.z, p.x - c.x);
    let tq = Math.atan2(q.z - c.z, q.x - c.x);
    while (tq - tp > Math.PI) tq -= 2 * Math.PI;
    while (tq - tp < -Math.PI) tq += 2 * Math.PI;
    return arcPts(f, r, tp, tq, 0.5).slice(1, -1);
  };

  const rampCache = new Map<string, Ramp>();
  const rowRamp = (q: number, rowDef: RowDef, i: number): Ramp => {
    const key = `${q}-${rowDef.row}-${i}`;
    const hit = rampCache.get(key);
    if (hit) return hit;
    const k = rowDef.row;
    const { courses, cells } = rowCells(q, rowDef);
    const prev = rowCells((q + 3) % 4, rowDef).cells;
    const rIn = ringR(k) + w / 2;
    const rOut = ringR(k + 1) - w / 2;
    const l = i === 0 ? prev[prev.length - 1]! : cells[i - 1]!;
    const r = cells[i]!;
    const n = 16;
    const lEdge = rampSide(l, 1, n);
    const rEdge = rampSide(r, -1, n);
    const course = courses[i]!;
    const A = polar(f, rIn, course(rIn));
    const B = polar(f, rOut, course(rOut));
    const ax = B.x - A.x;
    const az = B.z - A.z;
    const l2 = ax * ax + az * az;
    const t = (p: Vec2): number => ((p.x - A.x) * ax + (p.z - A.z) * az) / l2;
    const tFrom = Math.max(t(lEdge[0]!), t(rEdge[0]!));
    const tTo = Math.min(t(lEdge[lEdge.length - 1]!), t(rEdge[rEdge.length - 1]!));
    // Close the top along the upper ring's edge, not with a straight chord: across two half cells
    // the chord cut inside the curved edge and crossed the ramp's own sides (CTMR1-fix-1). The foot
    // tucks RAMP_FOOT_TUCK_M into the lower ring (the ramp is at its `from` height there), so no
    // sliver of row floor is left between the ramp, the block corners and the ring's sampled edge.
    const top = arcBetween(rOut, lEdge[lEdge.length - 1]!, rEdge[rEdge.length - 1]!);
    const tuck = (p: Vec2): Vec2 =>
      polar(f, rIn - RAMP_FOOT_TUCK_M, Math.atan2(p.z - c.z, p.x - c.x));
    const foot = [tuck(rEdge[0]!), tuck(lEdge[0]!)];
    const ramp: Ramp = {
      id: i === 0 ? `ramp-${QUARTER_AVENUES[q]}-r${k}` : `${QUARTER_BIOMES[q]}-ramp-r${k}-${i}`,
      region: clockwise([...lEdge, ...top, ...rEdge.reverse(), ...foot]),
      from: { at: { x: A.x + ax * tFrom, z: A.z + az * tFrom }, h: ringH(k) },
      to: { at: { x: A.x + ax * tTo, z: A.z + az * tTo }, h: rowH(k) },
    };
    rampCache.set(key, ramp);
    return ramp;
  };

  for (let q = 0; q < 4; q++) {
    const th0 = q * QUARTER;
    const biome = QUARTER_BIOMES[q]!;
    const dir = QUARTER_AVENUES[q]!;
    const avenue: Course = () => th0;

    const wallA = across / 2;
    biomes.push({
      id: biome,
      corner: QUARTER_CORNERS[q]!,
      region: clockwise([
        { ...c },
        sharp(wallA * Math.cos(Math.PI / 8), th0),
        sharp(wallA, th0 + Math.PI / 8),
        sharp(wallA, th0 + (3 * Math.PI) / 8),
        sharp(wallA * Math.cos(Math.PI / 8), th0 + QUARTER),
      ]),
    });

    // The avenue from the plaza out to the last ring, along this quarter's anticlockwise border.
    avenues.push({
      id: `avenue-${dir}`,
      kind: 'avenue',
      centerline: [polar(f, plazaR - 1.5, th0), polar(f, outerR, th0)],
      closed: false,
      width: w,
    });
    // Its plaza ramp, down across the water to ring 1.
    plazaRamps.push({
      id: `ramp-plaza-${dir}`,
      region: clockwise(corridor(avenue, plazaR, waterR, 1)),
      from: { at: polar(f, plazaR, th0), h: plazaH },
      to: { at: polar(f, waterR, th0), h: ringH(1) },
    });
    // The water between this avenue's ramp and the next one.
    const [, wIn0] = edges(avenue, plazaR);
    const [, wOut0] = edges(avenue, waterR);
    const wIn1 = th0 + QUARTER - (wIn0 - th0);
    const wOut1 = th0 + QUARTER - (wOut0 - th0);
    water.push(clockwise([...arcPts(f, waterR, wOut0, wOut1), ...arcPts(f, plazaR, wIn1, wIn0)]));
    // The plaza slide into the middle of the biome, over the water, down to ring 1.
    const ths = th0 + PLAZA_SLIDE_DEG * DEG;
    const plazaTop = polar(f, plazaR - PLAZA_SLIDE_TOP_INSET_M, ths);
    const plazaBottom = polar(f, ringR(1), ths);
    plazaSlides.push({
      id: `slide-plaza-${biome}`,
      top: plazaTop,
      lane: [plazaTop, plazaBottom],
      bottom: plazaBottom,
      fromH: plazaH,
      toH: ringH(1),
      kind: 'plaza',
      width: SLIDE_WIDTH_M,
    });

    for (const rowDef of ROWS) {
      const k = rowDef.row;
      if (k >= rings) break;
      const { courses, cells } = rowCells(q, rowDef);
      const raised = rowIsRaised(k);

      rowDef.cross.forEach((_, i) => {
        const course = courses[i + 1]!;
        const rk = ringR(k);
        const rk1 = ringR(k + 1);
        const n = 8;
        crossPaths.push({
          id: `${biome}-x${k}-${i + 1}`,
          kind: 'cross',
          centerline: Array.from({ length: n + 1 }, (_, j) => {
            const r = rk + ((rk1 - rk) * j) / n;
            return polar(f, r, course(r));
          }),
          closed: false,
          width: w,
        });
      });

      // Ramps where this row's paths climb from the lower ring (#76): the avenue and each cross
      // path, filling the whole gap between the blocks either side (a court's side is the path edge).
      if (raised) {
        for (let i = 0; i < courses.length - 1; i++) rowRamps.push(rowRamp(q, rowDef, i));
      }

      cells.forEach((cell, j) => {
        const named = BLOCK_NAMES[biome][k - 1]?.[j];
        if (!named || named.landmark !== cell.landmark) {
          throw new Error(`names.ts: no ${cell.landmark} name for ${biome} row ${k} slot ${j + 1}`);
        }
        const id = `${biome}-r${k}-${j + 1}`;
        blocks.push({
          id,
          biome,
          row: k,
          kind: cell.court ? 'court' : 'solid',
          outline: clockwise(cell.blob.map(([a, b]) => cell.at(a, b))),
          floorHeight: rowH(k),
          name: named.name,
          kiosks: cell.court
            ? (KIOSKS_BY_ROW[k] ?? []).map(([a, b]) =>
                clockwise(kiosk(c, cell.at(a, b), KIOSK_SIZE_M)),
              )
            : [],
          landmark: cell.landmark,
          silhouette: named.silhouette,
        });

        if (!raised) return;
        // The ledge along the block's low side (#76): where its outline lies on the lower ring's
        // edge. A raised court's sides along the ramps too, so nobody climbs in from below (§6.5).
        const onEdge = cell.blob.filter(([a]) => a === 0).map(([, b]) => b);
        const b0 = Math.min(...onEdge);
        const b1 = Math.max(...onEdge);
        const nIn = Math.max(2, Math.ceil((cell.widthM * (b1 - b0)) / 2));
        const inner = Array.from({ length: nIn + 1 }, (_, i) =>
          cell.at(0, b0 + ((b1 - b0) * i) / nIn),
        );
        // The arms run up the court's sides while the ramp beside them is still clearly below the
        // court floor (it reaches the floor before the top on a curved stretch).
        const arm = (b: number): Vec2[] => {
          const beside =
            b === 0
              ? rowRamp(q, rowDef, j)
              : j + 1 < cells.length
                ? rowRamp(q, rowDef, j + 1)
                : rowRamp((q + 1) % 4, rowDef, 0);
          const src = { heightField: { base: rowH(k), regions: [] }, ramps: [beside] };
          const course = b === 0 ? courses[j]! : courses[j + 1]!;
          let top = 0;
          for (let s = 1; s <= 16; s++) {
            const r = ringR(k) + w / 2 + (s / 16) * (ringR(k + 1) - ringR(k) - w);
            const p = polar(f, r, course(r));
            if (heightAt(src, p.x, p.z) > rowH(k) - COURT_ARM_GAP_M) break;
            top = s / 16;
          }
          return Array.from({ length: 5 }, (_, i) => cell.at((top * (4 - i)) / 4, b));
        };
        ledges.push({
          id: `${id}-ledge`,
          line: cell.court ? [...arm(0), ...inner.slice(1, -1), ...arm(1).reverse()] : inner,
          lowH: ringH(k),
          highH: rowH(k),
        });
        if (cell.court) {
          // The court slide, out the back down to the ring below (row 3 courts, SPEC §6.5).
          const depth = ringR(k + 1) - ringR(k) - w;
          const top = cell.at(COURT_SLIDE_TOP_INSET_M / depth, 0.5);
          const th = Math.atan2(top.z - c.z, top.x - c.x);
          const bottom = polar(f, ringR(k), th);
          courtSlides.push({
            id: `slide-${id}`,
            top,
            lane: [top, bottom],
            bottom,
            fromH: rowH(k),
            toH: ringH(k),
            kind: 'court',
            width: SLIDE_WIDTH_M,
          });
        }
      });
    }
  }

  const ringPaths: Path[] = [];
  for (let k = 1; k <= rings; k++) {
    ringPaths.push({
      id: `ring-${k}`,
      kind: 'ring',
      centerline: ringOutline(f, ringR(k)),
      closed: true,
      width: w,
    });
  }

  // Heights (SPEC §6.5 table): nested outlines, outermost first; inner ones paint over.
  const regions: HeightRegion[] = [
    {
      outline: Array.from({ length: 8 }, (_, i) =>
        sharp(across / 2 + 1, Math.PI / 8 + i * (Math.PI / 4)),
      ),
      h: ringH(rings),
    },
  ];
  for (let k = rings - 1; k >= 1; k--) {
    regions.push({ outline: ringOutline(f, ringR(k + 1) - w / 2), h: rowH(k) });
    regions.push({ outline: ringOutline(f, ringR(k) + w / 2), h: ringH(k) });
  }
  regions.push({ outline: ringOutline(f, plazaR), h: plazaH });

  const waypoints: Vec2[] = [];
  for (let k = 1; k <= rings; k++) {
    for (let i = 0; i < 8; i++) waypoints.push(polar(f, ringR(k), (22.5 + 45 * i) * DEG));
  }

  return {
    id: `zoo-r${rings}`,
    rings: Array.from({ length: rings }, (_, i) => ({
      index: i + 1,
      radius: ringR(i + 1),
      height: ringH(i + 1),
    })),
    across,
    center: c,
    biomes,
    blocks,
    paths: [...ringPaths, ...avenues, ...crossPaths],
    plaza: { center: { ...c }, radius: plazaR, height: plazaH, fountainRadius: FOUNTAIN_RADIUS_M },
    water,
    ramps: [...plazaRamps, ...rowRamps],
    ledges,
    slides: [...plazaSlides, ...courtSlides],
    wall: {
      outline: Array.from({ length: 8 }, (_, i) =>
        sharp(outerR + w / 2 + WALL_THICKNESS_M / 2, Math.PI / 8 + i * (Math.PI / 4)),
      ),
      thickness: WALL_THICKNESS_M,
    },
    keeperSpawns: KEEPER_SPAWNS.degrees.map((d) => polar(f, KEEPER_SPAWNS.radiusM, d * DEG)),
    monkeySpawn: polar(f, MONKEY_SPAWN.radiusM, MONKEY_SPAWN.degree * DEG),
    heightField: { base: ringH(1), regions },
    waypoints,
  };
}
