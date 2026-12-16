// Slides as the sim runs them (SPEC §6.5 "Slides", §7; decisions #77, #81, #85; BUILD_PLAN §8 rev 7
// answers Q1, Q6). A slide starts when a body's own run movement walks into its top heading
// downhill; the body is then carried along the lane at `slideSpeedMult` × run speed and lands at the
// bottom. Pure functions of the map and a `Move`, so the host, the monkey's prediction and the
// renderers place a slider the same way. Plain TS (SPEC §5).
import { BALANCE, TICK_S } from '../../content/balance';
import type { Slide } from '../../content/maps/types';
import { dist, poly, type Poly, type Vec2 } from './geom';
import type { ZooMap } from './map';
import type { Move } from './types';

/** Slide speed in meters per tick: the same for every body (SPEC §6.5, #3). */
export const SLIDE_STEP = BALANCE.slideSpeedMult * BALANCE.runSpeed * TICK_S;

/** How far the top barrier reaches down the lane from the top line, meters. */
export const SLIDE_BARRIER_DEPTH = 0.3;

/** The lane's downhill direction at its top (unit). */
export function slideDir(s: Slide): Vec2 {
  const a = s.lane[0] ?? s.top;
  const b = s.lane[1] ?? s.bottom;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  return { x: dx / l, z: dz / l };
}

/**
 * A thin wall across the top of the lane, just downhill of the top line, as wide as the lane: only
 * a running body heading downhill enters the slide (it starts before touching this); a dive, a
 * downed keeper or anyone walking up the lane stops here (rev 7 answers Q6).
 */
export function slideTopBarrier(s: Slide): Poly {
  const d = slideDir(s);
  const n = { x: -d.z, z: d.x };
  const w = s.width / 2;
  const t = s.top;
  const far = { x: t.x + d.x * SLIDE_BARRIER_DEPTH, z: t.z + d.z * SLIDE_BARRIER_DEPTH };
  return poly([
    { x: t.x + n.x * w, z: t.z + n.z * w },
    { x: far.x + n.x * w, z: far.z + n.z * w },
    { x: far.x - n.x * w, z: far.z - n.z * w },
    { x: t.x - n.x * w, z: t.z - n.z * w },
  ]);
}

/**
 * The slide a running body enters this tick, or null. `cmd` is its own run velocity (m/s). It
 * enters when it is on the uphill side of the top line, within the lane's width, heading downhill,
 * and this tick's run would bring its front edge to the top line.
 */
export function slideEntered(map: ZooMap, pos: Vec2, r: number, cmd: Vec2): Slide | null {
  for (const s of map.slides) {
    const d = slideDir(s);
    const rx = pos.x - s.top.x;
    const rz = pos.z - s.top.z;
    const along = rx * d.x + rz * d.z;
    const lateral = -rx * d.z + rz * d.x;
    if (along > 0 || Math.abs(lateral) > s.width / 2) continue;
    const step = (cmd.x * d.x + cmd.z * d.z) * TICK_S;
    if (step <= 0) continue;
    if (along + step + r >= 0) return s;
  }
  return null;
}

/** The path a slider follows: where it entered, the lane past its top, then the landing spot. */
export function slidePath(s: Slide, from: Vec2): Vec2[] {
  return [from, ...s.lane.slice(1), s.bottom];
}

function pathLength(path: readonly Vec2[]): number {
  let l = 0;
  for (let i = 1; i < path.length; i++) l += dist(path[i - 1]!, path[i]!);
  return l;
}

/** The committed move for a body entering `s` at `from` on tick `tick` (it moves that same tick). */
export function startSlide(s: Slide, from: Vec2, tick: number): Move {
  const steps = Math.max(1, Math.ceil(pathLength(slidePath(s, from)) / SLIDE_STEP - 1e-9));
  return {
    kind: 'slide',
    id: s.id,
    from: { ...from },
    to: { ...s.bottom },
    start: tick - 1,
    end: tick - 1 + steps,
  };
}

/** The point `d` meters along a path (clamped to its ends). */
function along(path: readonly Vec2[], d: number): Vec2 {
  let left = Math.max(0, d);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    const l = dist(a, b);
    if (left <= l && l > 0) {
      const t = left / l;
      return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
    }
    left -= l;
  }
  const last = path[path.length - 1]!;
  return { x: last.x, z: last.z };
}

/**
 * Where a slider is at `tick` (fractional ticks allowed, for renderers): `SLIDE_STEP` per tick
 * along the lane from `move.start`, exactly the bottom from `move.end` on. Falls back to a straight
 * from→to blend when the map has no slide with that id.
 */
export function slidePosAt(map: ZooMap, move: Move, tick: number): Vec2 {
  const s = map.slides.find((x) => x.id === move.id);
  if (tick >= move.end) return { ...move.to };
  if (!s) {
    const t = Math.max(0, (tick - move.start) / Math.max(1, move.end - move.start));
    return {
      x: move.from.x + (move.to.x - move.from.x) * t,
      z: move.from.z + (move.to.z - move.from.z) * t,
    };
  }
  return along(slidePath(s, move.from), (tick - move.start) * SLIDE_STEP);
}
