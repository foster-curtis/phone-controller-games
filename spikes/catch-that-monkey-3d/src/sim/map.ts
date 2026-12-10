// Zoo map model (SPEC §6.5, §6.6): fixed, hand-built data plus each round's gates and vines.
// One source of truth per round: the sim's colliders, the 3D scene and the overview map all come
// from `ZooMap` + `Layout` through the helpers here.
import { circle, rect, type Rect, type Shape, type Vec2 } from './geom';

/** Landmarks and props. Every prop blocks walking (fixed, never moves). */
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

export interface Prop {
  kind: PropKind;
  shape: Shape;
}

/** Straight, axis-aligned barriers. None is climbable (decision #31). */
export type LineKind = 'hedge' | 'wall' | 'fence';

export interface Line {
  kind: LineKind;
  a: Vec2;
  b: Vec2;
}

/** A slot in a fence or wall line where a gate may go (§6.6). `axis` is the line's direction. */
export interface GateSlot {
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

export interface ZooMap {
  id: string;
  /** Keeper count this map is built for (§6.5). */
  keepers: number;
  width: number;
  depth: number;
  props: Prop[];
  lines: Line[];
  gateSlots: GateSlot[];
  vineSlots: VineSlot[];
  enclosure: { area: Rect; door: Vec2; doorAxis: 'x' | 'z' };
  spawns: { monkey: Vec2; keepers: Vec2[] };
  /** Loop points for the bots (spike only; not part of the shipped map format). */
  waypoints: Vec2[];
}

export const LINE_THICKNESS: Record<LineKind, number> = { hedge: 1, wall: 0.6, fence: 0.3 };
export const LINE_HEIGHT: Record<LineKind, number> = { hedge: 1.4, wall: 1.9, fence: 1.5 };
export const GATE_WIDTH = 2.6;
export const DOOR_WIDTH = 2.6;
export const GATE_HEIGHT = 1.9;

export type GateState = 'open' | 'closed';

/** One round's random part (§6.6). Slots without a gate are filled with plain fence. */
export interface Layout {
  seed: number;
  gates: Record<string, GateState>;
  vines: string[];
  /** Re-rolls it took to pass validation. */
  attempts: number;
}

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
 * Walking colliders for one round: the static ones, plus every slot that isn't an open gate
 * (closed gates, and slots filled with fence). `allSlotsClosed` treats every slot as blocked
 * (the validator's region split).
 */
export function walkColliders(map: ZooMap, layout: Layout | null, allSlotsClosed = false): Shape[] {
  const out = staticColliders(map);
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
