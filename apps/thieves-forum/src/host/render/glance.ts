// Glances aimed at a theft (SPEC §6.6 merchant glance, §6.8 NPC glance at a pickpocket, §12.2;
// TF1-fix-2, user C1 follow-up): from the glancer's body facing and the direction to the thief, the
// steps a rig plays. Wind-up: the head alone turns a quarter turn toward the target (a side head on a
// front/back body, toward the side the target is on; a front head on a side body, never the back of
// the head). Look: body and head together face the target. Then `resolveGlance`: caught → point and
// shout at the target from the look facing; clear → body and head turn back to the original facing,
// and the caller resumes what it was doing. Pure, so tests and the gallery sample it headless.
// TF1-fix-3 (user C2 notes: the wind-up must clearly aim at the player, for merchants and NPCs
// alike): the wind-up freezes for a beat, then the head snaps over the shoulder on the target's side
// (a side head over a front/back body; over a side body a front head, or the side head turned back
// when the target is behind him) and the arm on that side lifts; `plan.aim` carries the screen angle
// for the directional swoosh arc. Stage durations come from `src/content/balance.ts`.
import { balance } from '../../content/balance';
import type { Vec2 } from '../../content/types';
import { GROUND_FACTOR } from './camera';
import { viewForFacing } from './rigMath';
import type {
  Facing4,
  GlanceAim,
  GlanceOutcome,
  GlancePlan,
  GlanceRig,
  GlanceStep,
  RigInstance,
  ViewId,
} from './types';

/** The turn back after a clear glance, ms (render-only; the sim has no settle stage). */
export const GLANCE_SETTLE_MS = 400;
/** The wind-up's opening beat, ms: whatever he's doing freezes before the head snaps round. */
export const GLANCE_FREEZE_MS = 120;

/**
 * Stage durations per glancing rig (TF1-fix-3): wind-up and look from the balance (merchants:
 * `merchants.windupMs`/`lookMs`; NPCs: `npcGlance.windupMs`/`lookMs`), the settle from render.
 */
export function glanceTiming(rig: GlanceRig): { windup: number; look: number; settle: number } {
  const b = rig === 'merchant' ? balance.merchants : balance.npcGlance;
  return { windup: b.windupMs, look: b.lookMs, settle: GLANCE_SETTLE_MS };
}

/** A target this close to the body's forward axis (|lateral| / |dir|) counts as dead ahead/behind. */
const DEAD_ON = 0.1;

/** Unit forward vector of a facing, in world tiles (y down the screen, SPEC §12.2). */
export const FACING_VEC: Readonly<Record<Facing4, Vec2>> = {
  front: { x: 0, y: 1 },
  back: { x: 0, y: -1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

/** The rig view and mirror that draw a facing (side views face +x unmirrored). */
export function facingView(f: Facing4): { view: ViewId; mirror: boolean } {
  if (f === 'left' || f === 'right') return { view: 'side', mirror: f === 'left' };
  return { view: f, mirror: false };
}

/** The facing a rig's view and mirror show. */
export function facingOf(view: ViewId, mirror: boolean): Facing4 {
  return view === 'side' ? (mirror ? 'left' : 'right') : view;
}

/** The facing for a sim facing in radians (0 = +x, y down), as `RigInstance.face` picks it. */
export function facingForRadians(radians: number): Facing4 {
  const { view, mirror } = viewForFacing(radians);
  return facingOf(view, mirror);
}

/**
 * The facing toward a world direction: the same 4-view rule as `RigInstance.face` (up/down win
 * within ±45°), so a glancer looks at the thief in the view it would show walking to him.
 */
export function facingToward(dir: Vec2): Facing4 {
  // Straight from the vector (no trig round-off): exact diagonals go to the side, as in `face`.
  if (Math.abs(dir.y) > Math.abs(dir.x)) return dir.y < 0 ? 'back' : 'front';
  return dir.x < 0 ? 'left' : 'right';
}

/**
 * The glance from `facing` (a 4-way facing, or the sim's facing in radians) toward `dir` (target −
 * glancer, world tiles). `seed` (e.g. the glancer's entity id) picks the head's side for a target
 * dead ahead or dead behind a front/back body: even → right, odd → left (default right).
 */
export function planGlance(
  rig: GlanceRig,
  facing: Facing4 | number,
  dir: Vec2,
  opts: { seed?: number } = {},
): GlancePlan {
  const from = typeof facing === 'number' ? facingForRadians(facing) : facing;
  const body = facingView(from);
  const toward = facingToward(dir);
  const ms = glanceTiming(rig);
  const len = Math.hypot(dir.x, dir.y);
  const sideOf = (x: number): 'left' | 'right' => (x < 0 ? 'left' : 'right');
  let headSide: 'left' | 'right' | null;
  let head: ViewId;
  let arm: string;
  let flip: boolean;
  if (body.view !== 'side') {
    // Front/back body: a side head toward the target's screen side (world x = screen x); dead
    // ahead/behind picks a seeded side.
    headSide =
      len > 0 && Math.abs(dir.x) > DEAD_ON * len
        ? sideOf(dir.x)
        : (opts.seed ?? 0) % 2 !== 0
          ? 'left'
          : 'right';
    head = 'side';
    // `-l`/`-r` are viewer-relative in front and back views: the arm on that screen side lifts.
    arm = headSide === 'left' ? 'arm-l' : 'arm-r';
    // The unflipped side head faces the rig's +x; a mirrored rig flips the screen side.
    flip = (headSide === 'left') !== body.mirror;
  } else {
    // Side body: a target behind him (against his facing) → the side head turned back over his
    // shoulder; anywhere else → the front head (never the back of the head). The near arm lifts.
    const fwd = body.mirror ? -1 : 1;
    const behind = len > 0 && dir.x * fwd < -DEAD_ON * len;
    headSide = behind ? sideOf(dir.x) : null;
    head = behind ? 'side' : 'front';
    arm = 'arm-r';
    flip = behind;
  }
  const back = FACING_VEC[from];
  const aim: GlanceAim = {
    dir: { x: dir.x, y: dir.y },
    angle:
      len > 0
        ? Math.atan2(dir.y * GROUND_FACTOR, dir.x)
        : Math.atan2(-back.y * GROUND_FACTOR, -back.x),
    head,
    arm,
  };
  const look = facingView(toward);
  return {
    rig,
    facing: from,
    toward,
    headSide,
    windup: {
      stage: 'windup',
      ...body,
      clip: flip ? 'glanceShoulderFlip' : 'glanceShoulder',
      ms: ms.windup,
    },
    look: { stage: 'look', ...look, clip: 'glanceStare', ms: ms.look },
    aim,
  };
}

/**
 * How a glance ends: caught → point-and-shout at the target from the look facing (the `point` clip
 * of that view; it loops until the caller moves on, `ms` null); clear → the turn back to the
 * original facing, after which the caller resumes its own clip.
 */
export function resolveGlance(plan: GlancePlan, outcome: GlanceOutcome): GlanceStep[] {
  if (outcome === 'caught')
    return [{ stage: 'point', ...facingView(plan.toward), clip: 'point', ms: null }];
  return [
    { stage: 'turnBack', ...facingView(plan.facing), clip: 'glanceSettle', ms: GLANCE_SETTLE_MS },
  ];
}

/** Every step of a glance in order: wind-up, look, then the outcome's steps. */
export function glanceSteps(plan: GlancePlan, outcome: GlanceOutcome): GlanceStep[] {
  return [plan.windup, plan.look, ...resolveGlance(plan, outcome)];
}

/** Puts a rig into a step: its view and mirror, then the step's clip from the start. */
export function playGlanceStep(rig: RigInstance, step: GlanceStep): void {
  rig.setView(step.view, step.mirror);
  rig.play(step.clip, { restart: true, fadeMs: 0 });
}
