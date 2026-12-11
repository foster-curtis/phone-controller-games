// Map data format (SPEC §6.5, §6.6, §12.7). Frozen at CTM0 (BUILD_PLAN §3): additive changes only.
// A map is fixed, hand-built data: buildings, walls, fences and every gate's position never change.
// Each round only sets every gate open or closed and fills some vine slots (`RoundLayout`). The sim,
// the 3D scene and the overview map all come from one `MapDef` + one `RoundLayout` (§6.5).
import type { Rect, Shape, Vec2 } from '../../shared/sim/geom';

/** Keeper counts with a map of their own (SPEC §6.5: 3, 4 and 5 players). */
export type KeeperCount = 2 | 3 | 4;
export const KEEPER_COUNTS: readonly KeeperCount[] = [2, 3, 4];

/** Landmarks and props. Every one blocks walking (fixed, never moves). */
export type PropKind =
  | 'giftShop'
  | 'snackStand'
  | 'fountain'
  | 'aviary'
  | 'pond'
  | 'tree'
  | 'planter'
  | 'rock'
  | 'barrels';

/** An unnamed blocker (trees, planters, rocks): part of the layout, never called out. */
export interface Prop {
  kind: PropKind;
  shape: Shape;
}

/**
 * A named structure players call out ("by the gift shop!", §6.5): a blocker with a distinct
 * silhouette. `name` is the callout text; the art agent builds one look per `kind`.
 */
export interface Landmark {
  id: string;
  kind: PropKind;
  name: string;
  shape: Shape;
}

/** Straight, axis-aligned barriers. None is climbable (decision #31). */
export type LineKind = 'hedge' | 'wall' | 'fence';

export interface Line {
  kind: LineKind;
  a: Vec2;
  b: Vec2;
}

/**
 * A gate, placed by hand in a fence or wall line (decision #55). It is always there; each round
 * only sets it open or closed. `axis` is the line's direction.
 */
export interface Gate {
  id: string;
  center: Vec2;
  axis: 'x' | 'z';
}

/** A vine candidate: a swing between two walkable ends across an obstacle (§6.6). */
export interface VineSlot {
  id: string;
  /** What it spans; two vines never share one. */
  over: string;
  a: Vec2;
  b: Vec2;
  /** Which side of the swing line its two trunks stand on (1 left of a→b, -1 right). */
  trunkSide: 1 | -1;
}

/** The monkey enclosure: the round's start (§6.2), one lockable door, may be a dead end (#57). */
export interface Enclosure {
  area: Rect;
  /** Center of the door gap in the enclosure wall. */
  door: Vec2;
  /** Direction of the wall the door sits in. */
  doorAxis: 'x' | 'z';
  /** Where the keepers stand at the escape intro, inside the enclosure (one per keeper, ≥ 4). */
  keeperSpawns: Vec2[];
}

/** One zoo (SPEC §6.5): a complete, self-contained map for one keeper count. */
export interface MapDef {
  id: string;
  /** The keeper count it is built for. */
  keepers: KeeperCount;
  /** The outer boundary: a hedge around [0, width] × [0, depth] that nobody leaves. North is z = 0. */
  boundary: { width: number; depth: number };
  /** Named structures, in draw and collision order (before `props`). */
  landmarks: Landmark[];
  /** Unnamed blockers (trees, planters, rocks, barrels). */
  props: Prop[];
  /** Interior walls, fences and hedges (the boundary hedge comes from `boundary`). */
  lines: Line[];
  /** Every gate, all placed (decision #55). */
  gates: Gate[];
  /** How many gates are closed each round, inclusive (§7: about a third to half). */
  closedGates: readonly [min: number, max: number];
  /** Candidate vine places (§6.6). */
  vineSlots: VineSlot[];
  /** How many vines each round, inclusive (§7: ~2–4, scaled with map size). */
  vines: readonly [min: number, max: number];
  enclosure: Enclosure;
  /** The monkey's head-start spawn, just outside the enclosure door (§6.2 step 5). */
  monkeySpawn: Vec2;
  /** Optional loop points for bots and the harness (dev only; never drawn). */
  waypoints?: Vec2[];
}

export type GateState = 'open' | 'closed';

/** One round's random part (§6.6): every gate's state and the filled vine slots. */
export interface RoundLayout {
  seed: number;
  /** Gate id → state. */
  gates: Record<string, GateState>;
  /** Filled vine slot ids. */
  vines: string[];
  /** Rolls it took to pass validation. */
  attempts: number;
}
