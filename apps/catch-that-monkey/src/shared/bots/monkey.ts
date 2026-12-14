// Monkey brain (BUILD_PLAN CTM7; SPEC §6.5 small loops round structures, §6.6 gates and vines,
// §6.8 committed climbs). Calm (no keeper near): it runs loops round the structure beside it, now
// and then heading for a closed gate or a vine it hasn't used. Threatened: it flees by flow field,
// to the spot it reaches before every keeper by the widest margin (a field from the keepers
// against a field from itself), and a closed gate or vine whose landing is clear of the keepers
// counts as such a spot. It takes a shortcut in reach when keepers are close and the landing is
// farther from them. Through the head start (keepers locked in) it runs off and loops. One
// `InputSource`; it sees the keepers `reactionTicks` late.
import { rngStream, type Rng } from '@pcg/game-kit';
import { BALANCE } from '../../content/balance';
import { dist, type Vec2 } from '../sim/geom';
import { cellCenter, cellIndex, distanceField, downhill, lineClear, nearestFree } from '../sim/nav';
import type { InputSource, SimState } from '../sim/types';
import { Delay, stick, type Skill } from './skill';
import { edgeDistance, LOOP_GAP, type BotWorld, type Structure } from './world';

export interface MonkeyBrainOptions {
  skill: Skill;
  seed: number;
}

/** Bot knobs, not gameplay tuning (bots are debug and harness only, SPEC §12.12 #9). */
export const MONKEY_BOT = {
  /** Keepers nearer than this (meters, by skill 0 → 1) make the monkey flee. */
  flee: [6, 11] as const,
  /** Flee spots up to this far by path, meters. */
  fleeRange: 18,
  /** Flee spots nearer than this are no plan, meters. */
  fleeMin: 3,
  /** Margins above this don't count for more (a far spot is not better for being far), meters. */
  marginCap: 8,
  /** Keepers nearer than this make a shortcut in reach worth taking at once, meters. */
  shortcutPanic: 7,
  /** A shortcut is taken only if its landing is at least this far from every keeper, meters. */
  safeLanding: 3,
  /** Never start a climb with a keeper this close (the start is catchable, §6.8), meters. */
  netDanger: 2.6,
  /** Score bonus for a shortcut as a flee spot (meters of margin). */
  shortcutBonus: 4,
  /** Within this of a keeper, turning off its line costs up to turnCost (meters of margin). */
  turnRange: 6,
  turnCost: 5,
  /** Score head start of the spot it is already running to (meters of margin). */
  commit: 3,
  /** Spots this near the boundary hedge lose score (corners are traps), meters. */
  edge: 4,
  /** Loop round structures whose edge is within this, meters. */
  loopRange: 12,
  /** Moving less than stuckM meters in stuckTicks ticks (not climbing) counts as stuck. */
  stuckTicks: 90,
  stuckM: 2.5,
  /** Chance per calm replan to go and use a shortcut kind not used yet this round. */
  explore: 0.3,
} as const;

interface Goal {
  at: Vec2;
  /** The shortcut it starts, if any. */
  shortcut: string | null;
  flee: boolean;
}

export function createMonkeyBrain(world: BotWorld, opts: MonkeyBrainOptions): InputSource {
  const { skill } = opts;
  const { grid, coarse: cg } = world;
  const cs = cg.cell ?? 1;
  const rng: Rng = rngStream(opts.seed, 'bots:monkey');
  const seen = new Delay<Vec2[]>(skill.reactionTicks + 2);
  const flee = MONKEY_BOT.flee[0] + (MONKEY_BOT.flee[1] - MONKEY_BOT.flee[0]) * skill.level;
  const fleeReplan = Math.max(4, Math.round(skill.replanTicks / 2));
  let goal: Goal | null = null;
  let lastPlan = -Infinity;
  let loop: { s: Structure; way: number } | null = null;
  const used = { gate: false, vine: false };
  const trail = new Delay<Vec2>(MONKEY_BOT.stuckTicks + 1);
  let forcedUntil = 0;
  /** The monkey's velocity, the tick and its climb cooldown, as of this read. */
  let vel: Vec2 = { x: 0, z: 0 };
  let now = 0;
  let cooldownEnd = 0;

  // Per cell: a penalty near the boundary hedge (corners are traps) and the enclosure (#57).
  const cellPenalty = new Float32Array(cg.cols * cg.rows);
  for (let i = 0; i < cellPenalty.length; i++) {
    const c = cellCenter(cg, i);
    const edge = Math.min(c.x, c.z, world.map.width - c.x, world.map.depth - c.z);
    cellPenalty[i] =
      (edge < MONKEY_BOT.edge ? MONKEY_BOT.edge - edge : 0) + (world.inEnclosure(c) ? 50 : 0);
  }

  /**
   * The coarse cell for p, on p's own side of any fence or gate: the coarse cell holding the
   * nearest fine free cell, or a neighbour reached from it in a straight clear line.
   */
  function coarseCell(p: Vec2): number {
    const fi = nearestFree(grid, p, 6);
    if (fi < 0) return -1;
    const fc = cellCenter(grid, fi);
    const ci = cellIndex(cg, fc);
    if (cg.free[ci]) return ci;
    let best = -1;
    let bestD = Infinity;
    const c0 = ci % cg.cols;
    const r0 = Math.floor(ci / cg.cols);
    for (let dr = -2; dr <= 2; dr++)
      for (let dc = -2; dc <= 2; dc++) {
        const r = r0 + dr;
        const c = c0 + dc;
        if (r < 0 || c < 0 || r >= cg.rows || c >= cg.cols) continue;
        const k = r * cg.cols + c;
        if (!cg.free[k]) continue;
        const kc = cellCenter(cg, k);
        const d = dist(kc, fc);
        if (d < bestD && lineClear(grid, fc, kc)) {
          bestD = d;
          best = k;
        }
      }
    return best;
  }

  const outlines = new Map<Structure, Vec2[]>();
  const outline = (st: Structure): Vec2[] => {
    let o = outlines.get(st);
    if (!o) outlines.set(st, (o = world.around(st, LOOP_GAP, 16)));
    return o;
  };
  const nearestOf = (ks: readonly Vec2[], p: Vec2): number =>
    ks.reduce((best, k) => Math.min(best, dist(k, p)), Infinity);

  /** A goal reached along the cached flow field toward it. */
  function walkTo(at: Vec2, shortcut: string | null = null): Goal {
    return { at, shortcut, flee: false };
  }

  /** Calm: a closed gate or vine end to go and use (a kind not used yet scores higher). */
  function exploreGoal(ks: readonly Vec2[], me: Vec2): Goal | null {
    let best: Goal | null = null;
    let bestScore = -Infinity;
    for (const s of world.shortcuts)
      for (const e of s.ends) {
        if (world.inEnclosure(e.land)) continue; // never into the dead end (#57)
        const dm = world.path(me, e.start);
        if (!Number.isFinite(dm) || dm > 30) continue;
        const landSafe = Math.min(nearestOf(ks, e.land), 15);
        if (landSafe < MONKEY_BOT.safeLanding * 2) continue;
        const score = (used[s.kind] ? 0 : 8) + landSafe * 0.3 - dm * 0.3 + rng.next() * 2;
        if (score > bestScore) {
          bestScore = score;
          best = walkTo(e.start, s.id);
        }
      }
    return best;
  }

  /**
   * Threatened: the cell (or shortcut start) the monkey reaches first by the widest margin, away
   * from the keepers and off the boundary; the route there comes from the monkey's own field.
   */
  function fleeGoal(ks: readonly Vec2[], me: Vec2): Goal {
    const sources = ks.map(coarseCell).filter((i) => i >= 0);
    const kf = distanceField(cg, sources);
    const start = coarseCell(me);
    const mf = distanceField(cg, start >= 0 ? [start] : []);
    const lo = MONKEY_BOT.fleeMin / cs;
    const hi = MONKEY_BOT.fleeRange / cs;
    const cap = MONKEY_BOT.marginCap / cs;
    // With a keeper close behind, every turn lets it gain: spots off the line it's running
    // cost more the sharper the turn.
    const near = nearestOf(ks, me);
    const sp = Math.hypot(vel.x, vel.z);
    const turnCost = sp > 2 && near < MONKEY_BOT.turnRange ? MONKEY_BOT.turnCost : 0;
    const scoreAt = (i: number): number => {
      const dm = mf[i]!;
      if (!(dm >= lo && dm <= hi)) return -Infinity;
      const margin = Math.min(kf[i]! - dm, cap);
      let sc = (margin + 0.25 * Math.min(kf[i]!, 16 / cs)) * cs - cellPenalty[i]!;
      if (turnCost) {
        const c = cellCenter(cg, i);
        const d = dist(c, me) || 1;
        const cos = ((c.x - me.x) * vel.x + (c.z - me.z) * vel.z) / (d * sp);
        sc -= turnCost * (1 - cos) * 0.5;
      }
      return sc;
    };
    let best = -1;
    let bestScore = -Infinity;
    let bestStart: Vec2 | null = null;
    let bestShortcut: string | null = null;
    // The current spot keeps a head start: every turn lets the chaser gain.
    if (goal?.flee && !goal.shortcut) {
      const i = coarseCell(goal.at);
      if (i >= 0) {
        bestScore = scoreAt(i) + MONKEY_BOT.commit;
        best = i;
      }
    }
    for (let i = 0; i < mf.length; i++) {
      if (!cg.free[i]) continue;
      const sc = scoreAt(i);
      if (sc > bestScore) {
        bestScore = sc;
        best = i;
      }
    }
    // Shortcuts: a start reached first, a landing clear of the keepers.
    for (const s of world.shortcuts)
      for (const e of s.ends) {
        if (world.inEnclosure(e.land)) continue;
        const i = coarseCell(e.start);
        const l = coarseCell(e.land);
        if (i < 0 || l < 0) continue;
        const dm = mf[i]!;
        if (!(dm <= hi * 1.3)) continue;
        // Still cooling down when it would get there (§6.8): no use.
        if (now + ((dm * cs) / BALANCE.runSpeed) * BALANCE.tickHz < cooldownEnd) continue;
        const margin = kf[i]! - dm;
        if (margin < 1.5 / cs || kf[l]! * cs < MONKEY_BOT.safeLanding + 2) continue;
        const sc =
          (Math.min(margin, cap) + 0.25 * Math.min(kf[l]!, 16 / cs)) * cs +
          MONKEY_BOT.shortcutBonus -
          cellPenalty[l]!;
        if (sc > bestScore) {
          bestScore = sc;
          best = i;
          bestStart = e.start;
          bestShortcut = s.id;
        }
      }
    if (best < 0) return { at: me, shortcut: null, flee: true };
    const at = bestStart ?? world.walkable(cellCenter(cg, best));
    return { at, shortcut: bestShortcut, flee: true };
  }

  function loopGoal(ks: readonly Vec2[], me: Vec2): Goal {
    if (!loop || edgeDistance(loop.s, me) > 6 || rng.next() < 0.03) {
      let pick: Structure | null = null;
      let pickScore = -Infinity;
      for (const s of world.loops) {
        const e = edgeDistance(s, me);
        if (e > MONKEY_BOT.loopRange) continue;
        const score = Math.min(nearestOf(ks, s.center), 20) - e * 0.5 + rng.next() * 3;
        if (score > pickScore) {
          pickScore = score;
          pick = s;
        }
      }
      if (!pick) return fleeGoal(ks, me);
      loop = { s: pick, way: rng.next() < 0.5 ? 1 : -1 };
    }
    // Round the loop: two outline points ahead, the way the nearest keeper needs longer to reach
    // by path (with a meter's hysteresis, so it doesn't dither).
    const pts = outline(loop.s);
    const n = pts.length;
    let idx = 0;
    pts.forEach((p, i) => {
      if (dist(p, me) < dist(pts[idx]!, me)) idx = i;
    });
    const ahead = (way: number): Vec2 => pts[(idx + way * 2 + n) % n]!;
    const nk = ks.reduce<Vec2 | null>((b, k) => (!b || dist(k, me) < dist(b, me) ? k : b), null);
    if (nk && world.path(nk, ahead(-loop.way)) > world.path(nk, ahead(loop.way)) + 1)
      loop.way = -loop.way;
    // A loop only works where the ground goes round (a fence can tie a structure to a wall):
    // the way ahead must be about as short by path as in a straight line, else the other way.
    for (const way of [loop.way, -loop.way]) {
      const at = ahead(way);
      if (world.path(me, at) < 2 * dist(me, at) + 2) {
        loop.way = way;
        return walkTo(at);
      }
    }
    loop = null;
    return fleeGoal(ks, me);
  }

  function plan(state: Readonly<SimState>, ks: readonly Vec2[]): void {
    const me = state.monkey.pos;
    lastPlan = state.tick;
    // Locked-in keepers are no threat yet (§6.2 step 5).
    const near = state.simPhase === 'headStart' ? Infinity : nearestOf(ks, me);
    if (near < flee) {
      loop = null;
      goal = fleeGoal(ks, me);
      return;
    }
    // Keep a planned shortcut until it's reached.
    if (goal?.shortcut && !goal.flee && dist(goal.at, me) > 1) return;
    if ((!used.gate || !used.vine) && rng.next() < MONKEY_BOT.explore) {
      const g = exploreGoal(ks, me);
      if (g) {
        goal = g;
        return;
      }
    }
    goal = loopGoal(ks, me);
  }

  /** Direction down the cached flow field toward the goal (straight in at the end). */
  function steer(me: Vec2, g: Goal): Vec2 | null {
    const f = world.fields.to(g.at);
    let dir = f ? downhill(grid, f, me) : null;
    const d = dist(me, g.at);
    if ((!dir || d < 1.5) && d > 0.05 && lineClear(grid, me, g.at))
      dir = { x: (g.at.x - me.x) / d, z: (g.at.z - me.z) / d };
    return dir;
  }

  return {
    kind: 'bot',
    read(state) {
      const m = state.monkey;
      vel = m.vel;
      now = state.tick;
      cooldownEnd = m.cooldownEnd;
      seen.push(state.keepers.map((k) => ({ ...k.pos })));
      const ks = seen.get(skill.reactionTicks)!;
      if (state.simPhase === 'frozen' || m.move) return stick(0, 0, false);
      const near = state.simPhase === 'headStart' ? Infinity : nearestOf(ks, m.pos);

      // A shortcut in reach: take it if it's the plan, or keepers are close and the landing is
      // farther from them; never with a keeper close enough to net the start (§6.8).
      if (m.reach && state.tick >= m.cooldownEnd && !world.inEnclosure(m.reach.to)) {
        const landing = nearestOf(ks, m.reach.to);
        const planned = goal?.shortcut === m.reach.id;
        if (
          landing >= MONKEY_BOT.safeLanding &&
          near > MONKEY_BOT.netDanger &&
          (planned || (near < MONKEY_BOT.shortcutPanic && landing > near + 1))
        ) {
          used[m.reach.kind] = true;
          goal = null;
          loop = null;
          lastPlan = -Infinity;
          return stick(0, 0, !m.prevButton);
        }
      }
      // At a planned shortcut it can't take (a keeper on the spot, cooling down): drop it.
      if (goal?.shortcut && dist(goal.at, m.pos) < 1) {
        const r = m.reach;
        if (!r || r.id !== goal.shortcut || state.tick < m.cooldownEnd) goal = null;
      }

      // Stuck (dithering in a corner): run to a far spot and stick to it for a while.
      trail.push({ ...m.pos });
      const then = trail.get(MONKEY_BOT.stuckTicks);
      if (
        near >= flee &&
        state.tick >= forcedUntil &&
        trail.size > MONKEY_BOT.stuckTicks &&
        then &&
        dist(then, m.pos) < MONKEY_BOT.stuckM
      ) {
        const far = world.map.waypoints.filter((p) => dist(p, m.pos) > 10 && !world.inEnclosure(p));
        if (far.length) {
          goal = walkTo(rng.pick(far));
          forcedUntil = state.tick + MONKEY_BOT.stuckTicks;
          loop = null;
        }
      }
      const arrived = goal && dist(goal.at, m.pos) < (goal.shortcut ? 0.6 : 1.2);
      // A keeper closing in ends any forced run.
      if (arrived || near < flee) forcedUntil = 0;
      const every = goal?.flee ? fleeReplan : skill.replanTicks;
      if (!goal || arrived || (state.tick >= forcedUntil && state.tick - lastPlan >= every))
        plan(state, ks);

      const dir = steer(m.pos, goal!);
      if (!dir) return stick(0, 0, false);
      // Shy away from a keeper within arm's length.
      let x = dir.x;
      let z = dir.z;
      for (const k of ks) {
        const kd = dist(k, m.pos);
        if (kd > 1e-6 && kd < 2) {
          x += ((m.pos.x - k.x) / kd) * ((2 - kd) / 2);
          z += ((m.pos.z - k.z) / kd) * ((2 - kd) / 2);
        }
      }
      return stick(x, z, false, rng, skill.aimNoise * 0.5);
    },
  };
}
