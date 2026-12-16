// Map data format v2 (SPEC §5, §6.5, §6.6, §6.7, §12.7). Frozen at CTMR0 (BUILD_PLAN §3): additive
// changes only, logged under BUILD_PLAN §8. One octagon zoo layout in three sizes (2, 3 or 4 path
// rings, decision #71): a raised central plaza with a fountain and water, four biomes (#70), rows of
// solid and open blocks (#72), path rings, cross paths and avenues (#69), ramps and ledges where
// heights meet (#75, #76), one-way slides (#77), the octagon wall and the plaza spawns (#78). No
// per-round part (#79): the sim, the 3D scene and the overview map all read one `MapDef`.
//
// Coordinates: meters, x east, z south (north is z = 0), the whole map inside [0, across]² with the
// plaza at `center`. Every outline is a simple polygon, closed implicitly.
import type { HeightRegion, RampEnd, Vec2 } from '../../shared/sim/geom';

/** Keeper counts the registry picks a map for (SPEC §6.5: 3, 4 and 5 players). */
export type KeeperCount = 2 | 3 | 4;
export const KEEPER_COUNTS: readonly KeeperCount[] = [2, 3, 4];

/** Path rings in a map (SPEC §6.5 sizes); a map setting, separate from the keeper count. */
export type RingCount = 2 | 3 | 4;

/** The four biomes, one per corner (SPEC §6.5 table). */
export type BiomeId = 'jungle' | 'arctic' | 'desert' | 'savannah';
export const BIOME_IDS: readonly BiomeId[] = ['jungle', 'arctic', 'desert', 'savannah'];

/** One biome's quarter of the zoo: its ground (tinted pale on the overview, SPEC §6.7). */
export interface Biome {
  id: BiomeId;
  corner: 'nw' | 'ne' | 'sw' | 'se';
  region: Vec2[];
}

/** One path ring round the plaza (1 = innermost). Its centerline is in `paths`. */
export interface Ring {
  index: number;
  /** Centerline distance from `center` on the flats of the octagon, meters. */
  radius: number;
  /** Ground height of the ring path, meters (SPEC §6.5 heights). */
  height: number;
}

/** Exactly two kinds of block (decision #72): solid (enclosure, natural landmark) or open court. */
export type BlockKind = 'solid' | 'court';

/**
 * What a block holds (SPEC §6.5 rows table; added at CTMR1): an animal enclosure or a natural
 * landmark (both `solid`), or a shop court (`court`). The art pass dresses by it.
 */
export type LandmarkKind = 'enclosure' | 'natural' | 'court';

/**
 * One block: a landmark area with paths all round it (SPEC §6.5). Solid blocks are colliders;
 * courts are walkable and hold kiosks. `name` is the callout ("by the penguins!").
 */
export interface Block {
  id: string;
  biome: BiomeId;
  /** Row 1–3, counted from the plaza out. */
  row: number;
  kind: BlockKind;
  outline: Vec2[];
  /** Matches the higher path it touches (#76), meters. */
  floorHeight: number;
  name: string;
  /** Court kiosks: small solid obstacles inside the court (empty for solid blocks). */
  kiosks: Vec2[][];
  /** What the block holds (added at CTMR1; the generated zoos always set it). */
  landmark?: LandmarkKind;
  /** Draft silhouette kind for the art pass, distinct per block (added at CTMR1). */
  silhouette?: string;
}

/** A walkable path: a ring, a cross path between rings, or an avenue from the plaza out. */
export interface Path {
  id: string;
  kind: 'ring' | 'cross' | 'avenue';
  /** Centerline points; a ring's is closed (last joins first). */
  centerline: Vec2[];
  closed: boolean;
  /** Full width, meters (~4 m, BALANCE.pathWidthM). */
  width: number;
}

/** The raised central plaza (SPEC §6.5): a fountain in the middle, water round it. */
export interface Plaza {
  center: Vec2;
  /** Walkable radius, meters (BALANCE.plazaDiameterM / 2). */
  radius: number;
  height: number;
  /** The fountain at the center: solid. */
  fountainRadius: number;
}

/** A ramp (SPEC §6.5): walkable both ways, the height running linearly from `from` to `to`. */
export interface Ramp {
  id: string;
  region: Vec2[];
  from: RampEnd;
  to: RampEnd;
}

/** A ledge (SPEC §6.5): where a higher floor meets a lower one. Blocks everyone, both ways. */
export interface Ledge {
  id: string;
  /** The ledge line, in order. */
  line: Vec2[];
  lowH: number;
  highH: number;
}

/**
 * A one-way slide (SPEC §6.5, decision #77): walking into `top` starts it; the body follows `lane`
 * (top to bottom) and lands at `bottom`. Always downhill (`fromH` > `toH`).
 */
export interface Slide {
  id: string;
  top: Vec2;
  /** Lane centerline, `top` first, `bottom` last. */
  lane: Vec2[];
  bottom: Vec2;
  fromH: number;
  toH: number;
  /** Plaza slides (every size) or row-3 court slides (4 rings only). */
  kind: 'plaza' | 'court';
  /** Lane width, meters (~2 m). */
  width: number;
}

/** The octagon wall nobody leaves (SPEC §6.5): its eight corners and thickness. */
export interface Wall {
  outline: Vec2[];
  thickness: number;
}

/** One zoo (SPEC §6.5): every size is the same layout with outer rings removed. */
export interface MapDef {
  id: string;
  rings: Ring[];
  /** Flat-to-flat size of the octagon wall, meters (BALANCE.mapAcrossM). */
  across: number;
  /** The plaza's center; the octagon's too. */
  center: Vec2;
  biomes: Biome[];
  blocks: Block[];
  paths: Path[];
  plaza: Plaza;
  /** Water outlines (solid): round the plaza, ponds. */
  water: Vec2[][];
  ramps: Ramp[];
  ledges: Ledge[];
  slides: Slide[];
  wall: Wall;
  /** Where the keepers stand at the escape intro, on the plaza (one per keeper, ≥ 4). */
  keeperSpawns: Vec2[];
  /** Where the monkey starts its head start, on the plaza (§6.2 steps 4–5). */
  monkeySpawn: Vec2;
  /**
   * Ground heights (SPEC §5): `base`, then flat regions in painter's order; `ramps` override them.
   * `heightAt(map, x, z)` (src/shared/sim/geom.ts) reads it.
   */
  heightField: { base: number; regions: HeightRegion[] };
  /** Optional loop points for bots and the harness (dev only; never drawn). */
  waypoints?: Vec2[];
}
