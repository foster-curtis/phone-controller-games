// The one zoo layout definition (SPEC §6.5, decisions #70–#77, #83, #86): the skeleton every size
// and every biome shares, drawn from the user's 4-keeper reference maps (reference/maps/). The
// generator (generate.ts) turns it into `zoo-r2`, `zoo-r3` and `zoo-r4`; dimensions (path width,
// row depth, plaza, water, height step) come from BALANCE at load, not from here.
//
// Angles are degrees inside one biome's quarter, clockwise from the quarter's first avenue (the
// generator builds the south-east quarter and turns it three times). Rings are added from the
// outside: a zoo with R rings has rows 1..R-1.
import type { BiomeId, LandmarkKind } from './types';

export interface RowDef {
  row: number;
  /** Blocks clockwise inside one quarter (SPEC §6.5 rows table). */
  blocks: readonly LandmarkKind[];
  /** Cross-path angles between those blocks; the quarter's two avenues bound the row. */
  cross: readonly number[];
}

/**
 * Rows per biome. Cross paths are staggered from row to row (never in line), and courts sit in rows 1
 * and 3 in different columns (row 1's court spans 30–60°, row 3's 16–35°). Row 3's cross paths are
 * spread so ring 4's junction gaps stay under the spacing limit (SPEC §7).
 */
export const ROWS: readonly RowDef[] = [
  { row: 1, blocks: ['enclosure', 'court', 'enclosure'], cross: [30, 60] },
  { row: 2, blocks: ['enclosure', 'natural', 'enclosure', 'natural'], cross: [22.5, 45, 67.5] },
  {
    row: 3,
    blocks: ['enclosure', 'court', 'natural', 'enclosure', 'natural'],
    cross: [16, 35, 55, 74],
  },
];

/** Biomes by quarter: the quarter starting at east (0°), south, west, north (clockwise, z south). */
export const QUARTER_BIOMES: readonly BiomeId[] = ['savannah', 'desert', 'jungle', 'arctic'];
export const QUARTER_CORNERS = ['se', 'sw', 'nw', 'ne'] as const;
/** The avenue each quarter starts at (east, south, west, north). */
export const QUARTER_AVENUES = ['e', 's', 'w', 'n'] as const;

/** Rings follow the octagon with rounded corners (#83): corner radius as a fraction of the radius. */
export const RING_CORNER_ROUNDING = 0.25;

/** How far a cross path bows sideways at its middle, meters (paths curve, SPEC §6.5). */
export const CROSS_BOW_M = 1.5;

/** Plaza slides run into the middle of each biome (SPEC §6.5): the quarter's diagonal. */
export const PLAZA_SLIDE_DEG = 45;
/** A plaza slide's top sits this far inside the plaza edge, meters. */
export const PLAZA_SLIDE_TOP_INSET_M = 1;
/** A court slide's top sits this far inside the court's low (plaza-side) edge, meters. */
export const COURT_SLIDE_TOP_INSET_M = 1.5;
/** A raised court's side ledges stop where the ramp beside them is this close to its floor, meters. */
export const COURT_ARM_GAP_M = 0.15;
/** Slide lane width, meters (~2 m, #83). */
export const SLIDE_WIDTH_M = 2;

/** Organic block edges sit this far inside their cell on open sides, meters (min, max). */
export const BLOCK_INSET_M = [0.3, 1.2] as const;

/** Octagon wall thickness, meters. The wall's inner face sits on the outer ring's outer edge. */
export const WALL_THICKNESS_M = 0.5;

/** Court kiosks: centers in the cell's normalized frame (a: plaza side 0 → out 1; b: clockwise). */
export const KIOSKS_BY_ROW: Readonly<Record<number, readonly (readonly [number, number])[]>> = {
  1: [
    [0.35, 0.3],
    [0.35, 0.7],
    [0.68, 0.5],
  ],
  3: [
    [0.5, 0.25],
    [0.5, 0.75],
    [0.72, 0.5],
  ],
};
/** Kiosk footprint, a square this many meters a side. */
export const KIOSK_SIZE_M = 1.6;

/** Plaza spawns (SPEC §6.2): keepers round the fountain, the monkey just south of it. */
export const KEEPER_SPAWNS = { radiusM: 5.5, degrees: [22.5, 112.5, 202.5, 292.5] } as const;
export const MONKEY_SPAWN = { radiusM: 3.5, degree: 90 } as const;

/** The fountain in the middle of the plaza (solid), meters. */
export const FOUNTAIN_RADIUS_M = 1.5;
