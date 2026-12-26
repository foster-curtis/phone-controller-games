// Movement for every body (SPEC §6.10 gaits and player movement, §6.11, §12.3 steps 11–12): one speed
// → gait → pose rule and one acceleration for players and NPCs alike, so movement can't tell them
// apart; integration, walkable-area collision from the layout, and soft separation over the spatial
// hash. Kinematic circles, no physics engine (SPEC §5).
import type { Balance, LayoutDef } from '../../content/types';
import { inRect, pushOutOfRect } from './geometry';
import { walkBox } from './nav';
import { spatialOf } from './derived';
import type { StepContext } from './systems';
import { TUNING } from './tuning';
import type { Body, Character, EntityId, Gait, PoseId, World } from './types';
import { STEP_MS } from './types';

const DT = STEP_MS / 1000;
/** Share of an overlap each separation pass removes (soft, SPEC §5). */
const SEPARATION_STIFFNESS = 0.6;

/** NPC walking speed range (tiles/s): every personality, plain walk to brisk (SPEC §6.10). */
export function npcSpeedRange(b: Balance): { walkMin: number; walkMax: number; max: number } {
  const [lo, hi] = b.npcs.personality.speed;
  return {
    walkMin: b.movement.walk * lo,
    walkMax: b.movement.walk * hi,
    max: b.movement.brisk * hi,
  };
}

/**
 * Stick magnitude → speed (SPEC §6.10 player movement): a slow shuffle, then a walk band inside the
 * NPCs' walking speeds, then a jog faster than any NPC at full tilt.
 */
export function playerSpeed(mag: number, b: Balance): number {
  const { dead, walkFrom } = TUNING.stick;
  const { walkMin, walkMax } = npcSpeedRange(b);
  if (mag < dead) return 0;
  if (mag < walkFrom)
    return b.movement.shuffle + ((walkMin - b.movement.shuffle) * (mag - dead)) / (walkFrom - dead);
  if (mag < b.movement.jogFrom)
    return walkMin + ((walkMax - walkMin) * (mag - walkFrom)) / (b.movement.jogFrom - walkFrom);
  return b.movement.jog;
}

/** One gait rule for every citizen, from speed alone (SPEC §6.11: movement is the disguise). */
export function gaitFor(speed: number, b: Balance): Gait {
  const { walkMin, walkMax, max } = npcSpeedRange(b);
  if (speed < TUNING.idleSpeed) return 'idle';
  if (speed < walkMin - 0.05) return 'shuffle';
  if (speed <= walkMax + 0.05) return 'walk';
  if (speed < (max + b.movement.jog) / 2) return 'brisk';
  if (speed < (b.movement.jog + b.movement.run) / 2) return 'jog';
  return 'run';
}

/** Eases a body's velocity toward (wx, wy) at the shared acceleration. */
export function easeVelocity(body: Body, wx: number, wy: number): void {
  const dx = wx - body.vx;
  const dy = wy - body.vy;
  const d = Math.sqrt(dx * dx + dy * dy);
  const max = TUNING.accel * DT;
  if (d <= max) {
    body.vx = wx;
    body.vy = wy;
  } else {
    body.vx += (dx / d) * max;
    body.vy += (dy / d) * max;
  }
}

/** Keeps a body in the walkable area: the walkable box (x only while on the map) and out of blockers. */
export function collide(
  layout: LayoutDef,
  body: Body,
  onMap: boolean,
  gateOpen = false,
  radius = body.r,
): void {
  const b = walkBox(layout);
  for (let pass = 0; pass < 2; pass++) {
    if (body.y < b.y0 + radius) body.y = b.y0 + radius;
    else if (body.y > b.y1 - radius) body.y = b.y1 - radius;
    if (onMap) {
      if (body.x < b.x0 + radius) body.x = b.x0 + radius;
      else if (body.x > b.x1 - radius) body.x = b.x1 - radius;
    }
    let moved = false;
    for (const r of layout.blockers) {
      if (gateOpen && r === layout.gate.rect) continue;
      if (pushOutOfRect(body, radius, r)) moved = true;
    }
    if (!moved) break;
  }
}

/** Walking on or off through an entry: the only time a citizen may stand outside the map's x range. */
export function offMapAllowed(c: Character): boolean {
  return c.activity.k === 'entering' || c.activity.k === 'leaving';
}

/**
 * Pose overrides later subsystems register (TF14 contract+): the first non-null wins over the speed →
 * pose rule, so a pose a subsystem sets (an NPC's glance or point-and-shout, a pickpocket's reach) isn't
 * overwritten here. Each reads only the character, so a player and an NPC doing the same thing look
 * the same (SPEC §6.11).
 */
export const POSE_OVERRIDES: ((c: Character) => PoseId | null)[] = [];

/**
 * What an NPC shopper's turn has to pass before it is drawn (TF14-fix-7 contract+, SPEC §6.8, §11 #51):
 * called with its new `facing` once this step's turns are in; a hook may put the old facing back and
 * stop it (a pickpocket victim warns before it turns onto the thief). NPCs only: a player's character,
 * walk-ons and takeovers included, is never passed in, so nothing here can delay or turn one.
 */
export const TURN_HOOKS: ((ctx: StepContext, c: Character) => void)[] = [];

/** Where a customer at a counter faces (the same heading the merchants step gives a browsing player). */
const FACE_COUNTER = -Math.PI / 2;

/**
 * A character holding GRAB that would be browsing if it weren't: at a counter with its stick still, the
 * rule a browsing player is held to (`autoBrowse` in merchants/). With the stick on (a press while
 * walking, which breaks the hold on the next step) it isn't, and it walks on like anyone (SPEC §6.6,
 * §6.11: browsing and stealing look identical; TF2-fix-5).
 */
function grabbing(ctx: StepContext, c: Character): boolean {
  const a = c.activity;
  if (a.k !== 'holding' || c.browseAt == null || c.control.k === 'npc') return false;
  const h = ctx.world.holds.find((x) => x.id === a.hold);
  if (h?.target.k !== 'item') return false;
  const move = ctx.inputs.get(c.control.playerId)?.move;
  return !move || (move.x === 0 && move.y === 0);
}

function poseFor(c: Character, speed: number, grab: boolean): PoseId {
  for (const o of POSE_OVERRIDES) {
    const p = o(c);
    if (p !== null) return p;
  }
  if (grab) return 'browse';
  switch (c.activity.k) {
    case 'browsing':
      return 'browse';
    case 'handsUp':
      return 'handsUp';
    case 'stocks':
      return 'stocks';
    case 'caught':
      return 'caught';
    case 'tossing':
      return 'throw'; // the throw is a tell on the TV (SPEC §6.9)
    default:
      if (speed < TUNING.idleSpeed) return 'idle';
      return c.gait === 'jog' || c.gait === 'run' ? 'run' : 'walk';
  }
}

/** Step 11: integrate velocities, keep bodies walkable, then gait, facing and pose from the result. */
export function stepMovement(ctx: StepContext): void {
  const { world, content } = ctx;
  const layout = content.layout;
  const b = content.balance;
  for (const c of world.characters) {
    c.x += c.vx * DT;
    c.y += c.vy * DT;
    // The stocks slots sit inside the stocks blocker; catches pins their occupants (TF9 hook).
    if (c.activity.k !== 'stocks') collide(layout, c, !offMapAllowed(c));
    let speed = Math.sqrt(c.vx * c.vx + c.vy * c.vy);
    const grab = grabbing(ctx, c);
    // It came to a stop with the hold already on: it turns to the counter as a browser does.
    if (grab && c.pose !== 'browse') c.facing = FACE_COUNTER;
    if (speed > TUNING.idleSpeed * 2) c.facing = Math.atan2(c.vy, c.vx);
    if (c.control.k === 'npc') {
      for (const hook of TURN_HOOKS) hook(ctx, c);
      speed = Math.sqrt(c.vx * c.vx + c.vy * c.vy); // a hook may have stopped it
    }
    c.gait = gaitFor(speed, b);
    c.pose = poseFor(c, speed, grab);
  }
  for (const m of world.merchants) {
    m.x += m.vx * DT;
    m.y += m.vy * DT;
  }
  for (const gd of world.guards) {
    // Alleys slow guards (SPEC §6.3, §6.12).
    const slow = layout.alleys.some((a) => inRect(gd.x, gd.y, a.rect)) ? b.guards.alleySpeed : 1;
    gd.x += gd.vx * DT * slow;
    gd.y += gd.vy * DT * slow;
    // A reinforcement walks the gate aisle, off the walkable box (TF9 hook).
    if (gd.mode.k !== 'enter') collide(layout, gd, true, world.gateOpen);
  }
}

// Reused per-step buffers.
const near: EntityId[] = [];
const byId = new Map<EntityId, Body>();

/** Rebuilds the world's spatial hash from characters and guards. */
export function rebuildSpatial(world: World): void {
  const h = spatialOf(world);
  h.clear();
  for (const c of world.characters) h.insert(c.id, c.x, c.y, c.r);
  for (const g of world.guards) h.insert(g.id, g.x, g.y, g.r);
}

/**
 * Whether `a` and `o` are passing in an alley: one walks along it and the other the opposite way, or
 * not at all. True until they part, so nobody is shoved once level. From position and velocity alone, so
 * everyone is treated alike (SPEC §6.11).
 */
function passingInAlley(layout: LayoutDef, a: Body, o: Body): boolean {
  const { moving } = TUNING.alley;
  if (a.vy * o.vy > 0 || (Math.abs(a.vy) < moving && Math.abs(o.vy) < moving)) return false;
  return layout.alleys.some(({ rect: r }) => inRect(a.x, a.y, r) && inRect(o.x, o.y, r));
}

/**
 * Step 12: soft separation between characters and guards (they never hard-block, SPEC §5). An alley is
 * too narrow for two abreast, so a pair meeting in one would push against each other for as long as both
 * walk: they turn aside and squeeze past instead (TF2-fix-5).
 */
export function stepSeparation(ctx: StepContext): void {
  const { world, content } = ctx;
  rebuildSpatial(world);
  const h = spatialOf(world);
  byId.clear();
  for (const c of world.characters) byId.set(c.id, c);
  for (const g of world.guards) byId.set(g.id, g);
  const pass = (a: Body) => {
    h.query(a.x, a.y, a.r + 0.5, near);
    for (const id of near) {
      if (id <= a.id) continue;
      const o = byId.get(id)!;
      let dx = o.x - a.x;
      let dy = o.y - a.y;
      let rr = a.r + o.r;
      const d2 = dx * dx + dy * dy;
      if (d2 >= rr * rr) continue;
      let d = Math.sqrt(d2);
      if (d < 1e-6) {
        // Exactly on top of each other: split along x by id (deterministic).
        dx = 1;
        dy = 0;
        d = 1;
      }
      if (d2 > 1e-12 && passingInAlley(content.layout, a, o)) {
        const { squeeze, squeezeGap } = TUNING.alley;
        const side = dx < 0 ? -1 : 1; // `o` to this side of `a`; face to face, the later id goes right
        const across = Math.min(1, Math.abs(dx) / squeezeGap);
        if (across < 1) {
          a.x -= side * squeeze * DT;
          o.x += side * squeeze * DT;
        }
        // The further aside, the closer they may pass (gradually, so nobody is shoved).
        rr += (squeezeGap - rr) * across;
        if (d2 >= rr * rr) continue;
      }
      const push = ((rr - Math.sqrt(d2)) * SEPARATION_STIFFNESS) / 2;
      a.x -= (dx / d) * push;
      a.y -= (dy / d) * push;
      o.x += (dx / d) * push;
      o.y += (dy / d) * push;
    }
  };
  for (const c of world.characters) pass(c);
  for (const g of world.guards) pass(g);
  for (const c of world.characters) collide(content.layout, c, !offMapAllowed(c));
}
