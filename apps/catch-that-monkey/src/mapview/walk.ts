// Walk mode (BUILD_PLAN CTM8, CTMR0): one body you drive around the zoo to feel its distances. Plain
// kinematics (equal run speed, SPEC decision #3), pushed out of every static collider. CTMR7 moves it
// onto the real sim (ramps, ledges, slides). Pure; the page feeds it a stick.
import { BALANCE } from '../content/balance';
import { dist, pushOut, type Shape, type Vec2 } from '../shared/sim/geom';
import { staticColliders, type ZooMap } from '../shared/sim/map';

export interface WalkBody {
  pos: Vec2;
  /** Meters walked since the last reset. */
  walked: number;
  /** Last move direction (for the facing tick). */
  facing: Vec2;
}

export interface WalkWorld {
  map: ZooMap;
  colliders: Shape[];
}

export function walkWorld(map: ZooMap): WalkWorld {
  return { map, colliders: [...staticColliders(map)] };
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
