// Walk mode (BUILD_PLAN CTM8): one body you drive around the zoo to feel its distances. Plain
// kinematics (equal run speed, SPEC decision #3), pushed out of every blocker; closed gates and
// vine trunks stand as in the roll. Space climbs the nearest closed gate or swings the nearest vine
// end, as the monkey would (SPEC §6.8). Pure; the page feeds it a stick and a button.
import { BALANCE } from '../content/balance';
import { dist, pushOut, type Shape, type Vec2 } from '../shared/sim/geom';
import { gateNormal, walkColliders, vineTrunks, type Layout, type ZooMap } from '../shared/sim/map';

export interface WalkBody {
  pos: Vec2;
  /** Meters walked since the last reset. */
  walked: number;
  /** Last move direction (for the facing tick). */
  facing: Vec2;
}

export interface WalkWorld {
  map: ZooMap;
  layout: Layout;
  /** The enclosure door stands open here, so you can wander in and out. */
  colliders: Shape[];
}

export function walkWorld(map: ZooMap, layout: Layout): WalkWorld {
  return { map, layout, colliders: walkColliders(map, layout, false, false) };
}

export function newBody(map: ZooMap): WalkBody {
  return { pos: { ...map.spawns.monkey }, walked: 0, facing: { x: 0, z: 1 } };
}

/** Moves the body one frame: `stick` is x right, z down (length ≤ 1). Returns the distance moved. */
export function stepWalk(body: WalkBody, world: WalkWorld, stick: Vec2, dt: number): number {
  const len = Math.hypot(stick.x, stick.z);
  if (len < BALANCE.deadZone) return 0;
  const k = Math.min(1, len) / len;
  const from = { ...body.pos };
  body.pos.x += stick.x * k * BALANCE.runSpeed * dt;
  body.pos.z += stick.z * k * BALANCE.runSpeed * dt;
  for (let pass = 0; pass < 3; pass++) {
    let moved = false;
    for (const s of world.colliders) moved = pushOut(body.pos, BALANCE.keeperRadius, s) || moved;
    if (!moved) break;
  }
  const moved = dist(from, body.pos);
  body.walked += moved;
  body.facing = { x: stick.x / len, z: stick.z / len };
  return moved;
}

export type ClimbKind = 'gate' | 'vine';

/**
 * The climb button: hops over the nearest closed gate or swings the nearest filled vine end within
 * reach (§6.8, `BALANCE.climbReach`). Returns what it did, or null when nothing is in reach.
 */
export function walkClimb(body: WalkBody, world: WalkWorld): ClimbKind | null {
  const reach = BALANCE.climbReach;
  let best: { kind: ClimbKind; to: Vec2; d: number } | null = null;
  for (const slot of world.map.gateSlots) {
    if (world.layout.gates[slot.id] !== 'closed') continue;
    const d = dist(body.pos, slot.center);
    if (d > reach || (best && d >= best.d)) continue;
    const n = gateNormal(slot);
    const side =
      (body.pos.x - slot.center.x) * n.x + (body.pos.z - slot.center.z) * n.z >= 0 ? -1 : 1;
    best = {
      kind: 'gate',
      d,
      to: {
        x: slot.center.x + n.x * side * BALANCE.gateLandOffset,
        z: slot.center.z + n.z * side * BALANCE.gateLandOffset,
      },
    };
  }
  for (const id of world.layout.vines) {
    const slot = world.map.vineSlots.find((s) => s.id === id);
    if (!slot) continue;
    for (const [from, to] of [
      [slot.a, slot.b],
      [slot.b, slot.a],
    ] as const) {
      const d = dist(body.pos, from);
      if (d <= reach && (!best || d < best.d)) best = { kind: 'vine', d, to: { ...to } };
    }
  }
  if (!best) return null;
  body.walked += dist(body.pos, best.to);
  body.pos = best.to;
  return best.kind;
}

/** Where the filled vines' trunks stand (the viewer draws them). */
export function layoutTrunks(map: ZooMap, layout: Layout): Vec2[] {
  const out: Vec2[] = [];
  for (const id of layout.vines) {
    const slot = map.vineSlots.find((s) => s.id === id);
    if (slot) out.push(...vineTrunks(slot));
  }
  return out;
}
