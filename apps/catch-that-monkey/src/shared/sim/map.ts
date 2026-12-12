// Zoo map model (SPEC §6.5, §6.6, §12.7): fixed, hand-built data plus each round's gates and vines.
// One source of truth per round: the sim's colliders, the 3D scene and the overview map all come
// from `ZooMap` (compiled from a `MapDef`) + `Layout` through the helpers here.
import type {
  Gate,
  GateState,
  Line,
  LineKind,
  MapDef,
  Prop,
  PropKind,
  RoundLayout,
  VineSlot,
} from '../../content/maps/types';
import { circle, rect, type Rect, type Shape, type Vec2 } from './geom';

// The map data format lives in src/content/maps/types.ts (SPEC §12.7); these names stay for the
// modules that read the compiled map.
export type { GateState, Line, LineKind, Prop, PropKind, VineSlot };
/** A gate's fixed place in a fence or wall line (§6.6, decision #55). */
export type GateSlot = Gate;
/** One round's random part (§6.6). */
export type Layout = RoundLayout;

/**
 * The compiled map every runtime module reads (SPEC §12.7): a `MapDef` with its boundary hedges
 * spelled out and its landmarks merged into `props`. Build one with `toZooMap`.
 */
export interface ZooMap {
  id: string;
  /** Keeper count this map is built for (§6.5). */
  keepers: number;
  width: number;
  depth: number;
  props: Prop[];
  lines: Line[];
  gateSlots: GateSlot[];
  /** How many gates are closed each round, inclusive (`MapDef.closedGates`, §6.6). */
  closedGates: readonly [min: number, max: number];
  vineSlots: VineSlot[];
  /** How many vine slots each round fills, inclusive (`MapDef.vines`, §6.6). */
  vines: readonly [min: number, max: number];
  enclosure: { area: Rect; door: Vec2; doorAxis: 'x' | 'z' };
  spawns: { monkey: Vec2; keepers: Vec2[] };
  /** Loop points for the bots (dev only; never drawn). */
  waypoints: Vec2[];
}

/** Compiles map data into the runtime map (boundary hedges first, then landmarks, then props). */
export function toZooMap(def: MapDef): ZooMap {
  const { width: w, depth: d } = def.boundary;
  const hedge = (a: Vec2, b: Vec2): Line => ({ kind: 'hedge', a, b });
  return {
    id: def.id,
    keepers: def.keepers,
    width: w,
    depth: d,
    props: [...def.landmarks.map((l) => ({ kind: l.kind, shape: l.shape })), ...def.props],
    lines: [
      hedge({ x: 0, z: 0 }, { x: w, z: 0 }),
      hedge({ x: 0, z: d }, { x: w, z: d }),
      hedge({ x: 0, z: 0 }, { x: 0, z: d }),
      hedge({ x: w, z: 0 }, { x: w, z: d }),
      ...def.lines,
    ],
    gateSlots: def.gates,
    closedGates: def.closedGates,
    vineSlots: def.vineSlots,
    vines: def.vines,
    enclosure: {
      area: def.enclosure.area,
      door: def.enclosure.door,
      doorAxis: def.enclosure.doorAxis,
    },
    spawns: { monkey: def.monkeySpawn, keepers: def.enclosure.keeperSpawns },
    waypoints: def.waypoints ?? [],
  };
}

export const LINE_THICKNESS: Record<LineKind, number> = { hedge: 1, wall: 0.6, fence: 0.3 };
export const LINE_HEIGHT: Record<LineKind, number> = { hedge: 1.4, wall: 1.9, fence: 1.5 };
export const GATE_WIDTH = 2.6;
export const DOOR_WIDTH = 2.6;
export const GATE_HEIGHT = 1.9;

export function gateNormal(slot: GateSlot): Vec2 {
  return slot.axis === 'x' ? { x: 0, z: 1 } : { x: 1, z: 0 };
}

function onLine(line: Line, p: Vec2): boolean {
  const eps = 1e-6;
  if (line.a.z === line.b.z) {
    return (
      Math.abs(p.z - line.a.z) < eps &&
      p.x > Math.min(line.a.x, line.b.x) &&
      p.x < Math.max(line.a.x, line.b.x)
    );
  }
  return (
    Math.abs(p.x - line.a.x) < eps &&
    p.z > Math.min(line.a.z, line.b.z) &&
    p.z < Math.max(line.a.z, line.b.z)
  );
}

/** A line's solid pieces once gate slots and the enclosure door are cut out of it. */
export function lineSegments(map: ZooMap, line: Line): { a: Vec2; b: Vec2 }[] {
  const horizontal = line.a.z === line.b.z;
  const lo = horizontal ? Math.min(line.a.x, line.b.x) : Math.min(line.a.z, line.b.z);
  const hi = horizontal ? Math.max(line.a.x, line.b.x) : Math.max(line.a.z, line.b.z);
  const gaps: [number, number][] = [];
  for (const s of map.gateSlots) {
    if (onLine(line, s.center)) {
      const c = horizontal ? s.center.x : s.center.z;
      gaps.push([c - GATE_WIDTH / 2, c + GATE_WIDTH / 2]);
    }
  }
  if (onLine(line, map.enclosure.door)) {
    const c = horizontal ? map.enclosure.door.x : map.enclosure.door.z;
    gaps.push([c - DOOR_WIDTH / 2, c + DOOR_WIDTH / 2]);
  }
  gaps.sort((p, q) => p[0] - q[0]);
  const out: { a: Vec2; b: Vec2 }[] = [];
  let cur = lo;
  const fixed = horizontal ? line.a.z : line.a.x;
  const mk = (t: number): Vec2 => (horizontal ? { x: t, z: fixed } : { x: fixed, z: t });
  for (const [g0, g1] of gaps) {
    if (g0 > cur) out.push({ a: mk(cur), b: mk(g0) });
    cur = Math.max(cur, g1);
  }
  if (hi > cur) out.push({ a: mk(cur), b: mk(hi) });
  return out;
}

function segmentRect(a: Vec2, b: Vec2, thickness: number): Rect {
  const h = thickness / 2;
  return a.z === b.z ? rect(a.x, a.z - h, b.x, a.z + h) : rect(a.x - h, a.z, a.x + h, b.z);
}

/** The footprint of a gate slot (closed gate or fence filler). */
export function slotRect(slot: GateSlot): Rect {
  const h = LINE_THICKNESS.fence / 2;
  const w = GATE_WIDTH / 2;
  return slot.axis === 'x'
    ? rect(slot.center.x - w, slot.center.z - h, slot.center.x + w, slot.center.z + h)
    : rect(slot.center.x - h, slot.center.z - w, slot.center.x + h, slot.center.z + w);
}

/**
 * The enclosure door's footprint (§6.2, §12.3): solid for everyone while the door is locked, never
 * climbable. The door gap is cut out of the enclosure wall; this fills it at the wall's thickness.
 */
export function doorRect(map: ZooMap): Rect {
  const h = LINE_THICKNESS.wall / 2;
  const w = DOOR_WIDTH / 2;
  const d = map.enclosure.door;
  return map.enclosure.doorAxis === 'x'
    ? rect(d.x - w, d.z - h, d.x + w, d.z + h)
    : rect(d.x - h, d.z - w, d.x + h, d.z + w);
}

/** The door's normal (across the doorway), like `gateNormal`. */
export function doorNormal(map: ZooMap): Vec2 {
  return map.enclosure.doorAxis === 'x' ? { x: 0, z: 1 } : { x: 1, z: 0 };
}

/** Everything that never moves: props and the solid pieces of every line. */
export function staticColliders(map: ZooMap): Shape[] {
  const out: Shape[] = map.props.map((p) => p.shape);
  for (const line of map.lines) {
    for (const seg of lineSegments(map, line))
      out.push(segmentRect(seg.a, seg.b, LINE_THICKNESS[line.kind]));
  }
  return out;
}

/**
 * Walking colliders for one round: the static ones, plus every gate that isn't open (closed gates)
 * and the trunks of the round's vines (#56). `allSlotsClosed` treats every gate as blocked (the
 * validator's region split); `doorShut` adds the enclosure door (locked, or the validator's split).
 */
export function walkColliders(
  map: ZooMap,
  layout: Layout | null,
  allSlotsClosed = false,
  doorShut = false,
): Shape[] {
  const out = staticColliders(map);
  if (doorShut) out.push(doorRect(map));
  for (const slot of map.gateSlots) {
    if (allSlotsClosed || layout?.gates[slot.id] !== 'open') out.push(slotRect(slot));
  }
  for (const id of layout?.vines ?? []) {
    const slot = map.vineSlots.find((s) => s.id === id);
    if (slot) for (const t of vineTrunks(slot)) out.push(circle(t.x, t.z, VINE_TRUNK_RADIUS));
  }
  return out;
}

export const VINE_TRUNK_RADIUS = 0.3;

/** A vine hangs between two trunks that stand beside its ends (solid, like any tree). */
export function vineTrunks(slot: VineSlot): [Vec2, Vec2] {
  const dx = slot.b.x - slot.a.x;
  const dz = slot.b.z - slot.a.z;
  const l = Math.hypot(dx, dz);
  // Perpendicular, 1 m off the swing line, so the ends stay clear to stand on.
  const px = (-dz / l) * slot.trunkSide;
  const pz = (dx / l) * slot.trunkSide;
  return [
    { x: slot.a.x + px, z: slot.a.z + pz },
    { x: slot.b.x + px, z: slot.b.z + pz },
  ];
}
