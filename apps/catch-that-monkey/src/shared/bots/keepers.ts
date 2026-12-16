// Keeper team brain (BUILD_PLAN CTM7, CTMR6; SPEC §6.5 "one keeper chasing never catches; a second
// coming the other way does", §6.5 slides, §6.9 the dive and the ledge rule, §12.1 "keeper bots
// bunch up"). One brain plans for the whole team every replan and hands each keeper a role:
// - chaser: the keeper nearest the monkey by path, at where it is heading;
// - guard: at the bottom of a slide the monkey is on or heading for (a slide is one-way and the
//   monkey can't be caught on it, so the bottom is where it can be met, #81);
// - cutter(s): the other way round the block (or water piece) the monkey loops, ahead of it;
// - flank: ahead of the monkey's predicted path, on the open side.
// Targets keep a minimum spread (a penalty against bunching) and keepers steer off teammates they
// touch. All routes come from the nav's flow fields: ledges are walls, ramps are ground, slides are
// taken only downhill. A keeper dives only when its net would reach the monkey in the catch window
// and no ledge lies between the net and the monkey (the ledge rule, #82), never at a monkey on a
// slide. Through the head start the keepers stand frozen (§6.2 step 5). Each keeper is an
// `InputSource`; the team plans once per tick, whichever keeper reads first.
import { rngStream, type Rng } from '@pcg/game-kit';
import { BALANCE } from '../../content/balance';
import { dist, type Vec2 } from '../sim/geom';
import { ledgeBetween } from '../sim/ledges';
import { downhill, lineClear } from '../sim/nav';
import type { InputSource, MoveKind, SimState, StickInput } from '../sim/types';
import { Delay, stick, type Skill } from './skill';
import {
  angleAround,
  angleDiff,
  nearestStructure,
  RING_GAP,
  type BotWorld,
  type Structure,
} from './world';

export type KeeperRole = 'chaser' | 'guard' | 'cutter' | 'flank' | 'human';

export interface KeeperTeam {
  /** One source per keeper (sim index); null for a keeper a person drives. */
  readonly sources: (InputSource | null)[];
  /** Roles from the latest plan (for tests and debug overlays). */
  roles(): readonly KeeperRole[];
}

export interface KeeperTeamOptions {
  skill: Skill;
  seed: number;
  /** Keeper indexes a person drives: no bot input, but they count as teammates. */
  humanKeepers?: readonly number[];
}

/** Bot knobs, not gameplay tuning (bots are debug and harness only, SPEC §12.12 #9). */
export const KEEPER_BOT = {
  /** Two non-chasers' targets stay at least this far apart (the spread penalty), meters. */
  minSpread: 7,
  /** Keepers steer off teammates closer than this, meters. */
  personalSpace: 2.6,
  /** With a clear line this close, any keeper goes straight for the monkey, meters. */
  engage: 4,
  /** Structures within this edge distance of the monkey are pincered round, meters. */
  loopWatch: 8,
  /** Safety margin off the net's catch reach before a dive, meters. */
  diveMargin: 0.15,
  /** A slide top this near the monkey (meters), with it running at it, is one it is heading for. */
  slideWatch: 7,
  /** …running at it: the cosine between its velocity and the way to the top at least this. */
  slideHeading: 0.7,
  /** The guard stands this far past a slide's bottom, along the way out (meters). */
  guardOff: 1.6,
  /** The monkey counts as running round the plaza above this speed round it (m/s). */
  ringRunning: 2,
  /** Cut-off times tried, seconds ahead of what the team saw. */
  interceptS: [1.5, 2.5, 3.5, 4.5, 5.5, 7, 8.5] as const,
  /** A keeper takes a cut-off it reaches this much sooner than the monkey (seconds). */
  interceptSlackS: 0.4,
  /** A predicted spot this far off walkable ground (meters) is no cut-off (round a corner). */
  interceptSnap: 2.5,
  maxIntercepts: 2,
} as const;

interface MonkeySeen {
  pos: Vec2;
  vel: Vec2;
  move: { kind: MoveKind; id: string; from: Vec2; to: Vec2; start: number; end: number } | null;
}

export function createKeeperTeam(
  world: BotWorld,
  keeperCount: number,
  opts: KeeperTeamOptions,
): KeeperTeam {
  const { skill } = opts;
  const human = new Set(opts.humanKeepers ?? []);
  const rng: Rng = rngStream(opts.seed, 'bots:keepers');
  const seen = new Delay<MonkeySeen>(skill.reactionTicks + 2);
  const roles: KeeperRole[] = Array.from({ length: keeperCount }, (_, i) =>
    human.has(i) ? 'human' : 'chaser',
  );
  const targets: (Vec2 | null)[] = Array.from({ length: keeperCount }, () => null);
  const out: StickInput[] = Array.from({ length: keeperCount }, () => ({
    x: 0,
    z: 0,
    button: false,
  }));
  let lastTick = -1;
  let lastPlan = -Infinity;
  const windowMid = (BALANCE.catchWindow[0] + BALANCE.catchWindow[1]) / 2;

  function observe(state: Readonly<SimState>): MonkeySeen {
    const m = state.monkey;
    seen.push({
      pos: { ...m.pos },
      vel: { ...m.vel },
      move: m.move ? { ...m.move, from: { ...m.move.from }, to: { ...m.move.to } } : null,
    });
    return seen.get(skill.reactionTicks)!;
  }

  /** Where the monkey will be `s` seconds after what the team saw (walkable, on its own side). */
  function lead(m: MonkeySeen, s: number): Vec2 {
    if (m.move) return m.move.to;
    const p = world.walkable({ x: m.pos.x + m.vel.x * s, z: m.pos.z + m.vel.z * s });
    return lineClear(world.grid, m.pos, p) ? p : m.pos;
  }

  // Each slide's guard spot: past its bottom along the way out of the lane, on walkable ground.
  const guardSpots = new Map(
    world.map.slides.map((sl) => {
      const prev = sl.lane[sl.lane.length - 2] ?? sl.top;
      const dx = sl.bottom.x - prev.x;
      const dz = sl.bottom.z - prev.z;
      const l = Math.hypot(dx, dz) || 1;
      const p = {
        x: sl.bottom.x + (dx / l) * KEEPER_BOT.guardOff,
        z: sl.bottom.z + (dz / l) * KEEPER_BOT.guardOff,
      };
      return [sl.id, lineClear(world.grid, sl.bottom, p) ? p : world.walkable(sl.bottom)];
    }),
  );

  /** The guard spot of the slide the monkey is on or running at, or null. */
  function slideAhead(m: MonkeySeen): Vec2 | null {
    if (m.move) return guardSpots.get(m.move.id) ?? m.move.to;
    const sp = Math.hypot(m.vel.x, m.vel.z);
    if (sp < 1) return null;
    let best: Vec2 | null = null;
    let bestD: number = KEEPER_BOT.slideWatch;
    for (const sl of world.map.slides) {
      const d = dist(m.pos, sl.top);
      if (d >= bestD || d < 1e-6) continue;
      const cos = ((sl.top.x - m.pos.x) * m.vel.x + (sl.top.z - m.pos.z) * m.vel.z) / (d * sp);
      if (cos < KEEPER_BOT.slideHeading) continue;
      bestD = d;
      best = guardSpots.get(sl.id) ?? sl.bottom;
    }
    return best;
  }

  function plan(state: Readonly<SimState>, m: MonkeySeen): void {
    const ks = state.keepers;
    const free: number[] = [];
    for (let i = 0; i < ks.length; i++) {
      targets[i] = null;
      if (!human.has(i)) free.push(i);
    }
    if (!free.length) return;
    const ahead = lead(m, skill.planHorizonS);
    const pathTo = (i: number, p: Vec2): number => world.path(ks[i]!.pos, p);

    // Chaser: the nearest by path (everyone counts, so a person chasing frees the bots).
    let chaser = 0;
    let best = Infinity;
    for (let i = 0; i < ks.length; i++) {
      const d = pathTo(i, m.move ? m.move.to : m.pos) + (ks[i]!.mode === 'down' ? 4 : 0);
      if (d < best) {
        best = d;
        chaser = i;
      }
    }
    const left = free.filter((i) => i !== chaser);
    if (!human.has(chaser)) {
      roles[chaser] = 'chaser';
      targets[chaser] = ahead;
    }

    // Wanted spots, most useful first; each goes to the free keeper with the shortest path to it.
    const wants: { role: KeeperRole; at: Vec2 }[] = [];
    const bottom = slideAhead(m);
    if (bottom) wants.push({ role: 'guard', at: bottom });
    const s: Structure | null = nearestStructure(world.loops, m.pos, KEEPER_BOT.loopWatch);
    const sp = Math.hypot(m.vel.x, m.vel.z);
    const ux = sp > 0.5 ? m.vel.x / sp : 0;
    const uz = sp > 0.5 ? m.vel.z / sp : 0;
    if (s) {
      // The other way round: the side of the structure the chaser isn't coming from.
      const am = angleAround(s.center, m.pos);
      const ac = angleAround(s.center, ks[chaser]!.pos);
      const way = angleDiff(ac, am) >= 0 ? -1 : 1;
      wants.push({
        role: 'cutter',
        at: world.walkable(world.ring(s, am + way * 0.6 * Math.PI, RING_GAP)),
      });
      wants.push({
        role: 'cutter',
        at: world.walkable(world.ring(s, am + way * Math.PI, RING_GAP)),
      });
    }
    // Flanks: ahead of the monkey, off to each side (cuts the open ground off).
    for (const side of [1, -1]) {
      const reach = 5 + skill.planHorizonS * 3;
      wants.push({
        role: 'flank',
        at: world.walkable({
          x: ahead.x + ux * reach - uz * side * 5,
          z: ahead.z + uz * reach + ux * side * 5,
        }),
      });
    }

    // The spread penalty: a spot too close to one already taken (or to the chaser) moves on to the
    // next wanted spot, so the team never piles onto one point.
    const taken: Vec2[] = [ks[chaser]!.pos];
    const pool = [...left];
    // The guard first, then the cut-offs ahead on the ring, then the rest.
    const guard = wants[0]?.role === 'guard' ? wants.shift()! : null;
    if (guard) wants.unshift(guard);
    const later = wants.splice(guard ? 1 : 0);
    assign(wants, pool, taken, pathTo);
    intercept(m, pool, taken, pathTo);
    assign(later, pool, taken, pathTo);
    // Anyone left over: the spot round the monkey farthest from every teammate's spot.
    for (const i of pool) {
      let spot = ahead;
      let spotScore = -Infinity;
      for (let a = 0; a < 8; a++) {
        const ang = (a / 8) * 2 * Math.PI;
        const p = world.walkable({
          x: m.pos.x + Math.cos(ang) * 8,
          z: m.pos.z + Math.sin(ang) * 8,
        });
        const score = Math.min(...taken.map((t) => dist(t, p)));
        if (score > spotScore) {
          spotScore = score;
          spot = p;
        }
      }
      roles[i] = 'flank';
      targets[i] = spot;
      taken.push(spot);
    }
  }

  /**
   * Cut-offs (the second keeper "coming the other way", §6.5): where the monkey will be if it keeps
   * running round the plaza at its radius, the earliest such spot a free keeper reaches first (by
   * path, at run speed) goes to that keeper, so it comes at the monkey head-on.
   */
  function intercept(
    m: MonkeySeen,
    pool: number[],
    taken: Vec2[],
    pathTo: (i: number, p: Vec2) => number,
  ): void {
    if (m.move || !pool.length) return;
    const c = world.map.def.center;
    const rx = m.pos.x - c.x;
    const rz = m.pos.z - c.z;
    const r = Math.hypot(rx, rz);
    if (r < world.map.def.plaza.radius + 2) return;
    const omega = (rx * m.vel.z - rz * m.vel.x) / (r * r);
    if (Math.abs(omega) * r < KEEPER_BOT.ringRunning) return;
    const a0 = Math.atan2(rz, rx);
    let made = 0;
    for (const t of KEEPER_BOT.interceptS) {
      if (made >= KEEPER_BOT.maxIntercepts || !pool.length) break;
      const a = a0 + omega * t;
      const q = { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
      const p = world.walkable(q);
      if (dist(p, q) > KEEPER_BOT.interceptSnap) continue;
      if (taken.some((tk) => dist(tk, p) < KEEPER_BOT.minSpread)) continue;
      let pick = -1;
      let pickD = Infinity;
      for (const i of pool) {
        const d = pathTo(i, p);
        if (d < pickD) {
          pickD = d;
          pick = i;
        }
      }
      if (pick < 0 || pickD / BALANCE.runSpeed + KEEPER_BOT.interceptSlackS > t) continue;
      pool.splice(pool.indexOf(pick), 1);
      roles[pick] = 'cutter';
      targets[pick] = p;
      taken.push(p);
      made++;
    }
  }

  /** Each wanted spot, in order, to the free keeper with the shortest path to it. */
  function assign(
    wants: readonly { role: KeeperRole; at: Vec2 }[],
    pool: number[],
    taken: Vec2[],
    pathTo: (i: number, p: Vec2) => number,
  ): void {
    for (const w of wants) {
      if (!pool.length) break;
      if (taken.some((t) => dist(t, w.at) < KEEPER_BOT.minSpread)) continue;
      let pick = -1;
      let pickD = Infinity;
      for (const i of pool) {
        const d = pathTo(i, w.at);
        if (d < pickD) {
          pickD = d;
          pick = i;
        }
      }
      if (pick < 0 || !Number.isFinite(pickD)) continue;
      pool.splice(pool.indexOf(pick), 1);
      roles[pick] = w.role;
      targets[pick] = w.at;
      taken.push(w.at);
    }
  }

  /** The monkey's catchable spot at the dive's window, or null (on a slide: never, §6.5). */
  function diveSpot(m: MonkeySeen): Vec2 | null {
    const t = windowMid * BALANCE.diveS;
    if (m.move) return null;
    return { x: m.pos.x + m.vel.x * t, z: m.pos.z + m.vel.z * t };
  }

  function keeperInput(state: Readonly<SimState>, i: number, m: MonkeySeen): StickInput {
    const k = state.keepers[i]!;
    if (k.mode !== 'run') return stick(0, 0, false);
    // Head start: frozen on the plaza (§6.2 step 5).
    if (state.simPhase === 'headStart') return stick(0, 0, false);
    const d = dist(k.pos, m.pos);

    // Dive only when the net reaches (§6.9): where the net will be mid-window vs where the monkey
    // will be.
    const spot = diveSpot(m);
    if (spot && state.simPhase === 'chase') {
      const ds = dist(k.pos, spot);
      const travel = BALANCE.diveDistance * windowMid;
      const gap = Math.abs(ds - travel - BALANCE.netReach);
      // The net's center mid-window, for the ledge rule (#82): no catch across a ledge.
      const reach = travel + BALANCE.netReach;
      const net = {
        x: k.pos.x + ((spot.x - k.pos.x) / Math.max(ds, 1e-6)) * reach,
        z: k.pos.z + ((spot.z - k.pos.z) / Math.max(ds, 1e-6)) * reach,
      };
      if (
        ds > 0.05 &&
        gap <= BALANCE.netRadius + BALANCE.monkeyRadius - KEEPER_BOT.diveMargin &&
        lineClear(world.grid, k.pos, spot) &&
        !ledgeBetween(world.map, net, spot) &&
        !ledgeBetween(world.map, k.pos, spot)
      ) {
        return stick(
          (spot.x - k.pos.x) / ds,
          (spot.z - k.pos.z) / ds,
          true,
          rng,
          skill.aimNoise * 0.5,
        );
      }
    }

    // Close with a clear line: straight in (the finish), whatever the role.
    if (d < KEEPER_BOT.engage && lineClear(world.grid, k.pos, m.pos)) {
      const p = m.move ? m.move.to : m.pos;
      return stick(p.x - k.pos.x, p.z - k.pos.z, false, rng, skill.aimNoise);
    }
    const target = targets[i] ?? m.pos;
    // A cutter in place waits for the monkey to come round (facing it).
    if (roles[i] !== 'chaser' && dist(k.pos, target) < 0.8) return stick(0, 0, false);
    return steerTo(k.pos, target, i, state);
  }

  function steerTo(p: Vec2, target: Vec2, i: number, state: Readonly<SimState>): StickInput {
    const f = world.fields.to(target);
    let dir = f ? downhill(world.grid, f, p) : null;
    if (!dir || dist(p, target) < 1) {
      const d = dist(p, target);
      dir = d > 0.05 ? { x: (target.x - p.x) / d, z: (target.z - p.z) / d } : null;
    }
    if (!dir) return stick(0, 0, false);
    // Personal space: steer off teammates in touching range (no bunching in a doorway).
    let x = dir.x;
    let z = dir.z;
    if (state.simPhase === 'chase') {
      state.keepers.forEach((o, j) => {
        if (j === i) return;
        const dd = dist(p, o.pos);
        if (dd > 1e-6 && dd < KEEPER_BOT.personalSpace) {
          const w = (KEEPER_BOT.personalSpace - dd) / KEEPER_BOT.personalSpace;
          x += ((p.x - o.pos.x) / dd) * w;
          z += ((p.z - o.pos.z) / dd) * w;
        }
      });
    }
    return stick(x, z, false, rng, skill.aimNoise);
  }

  function update(state: Readonly<SimState>): void {
    if (state.tick === lastTick) return;
    lastTick = state.tick;
    const m = observe(state);
    if (state.simPhase === 'frozen') {
      for (const o of out) Object.assign(o, stick(0, 0, false));
      return;
    }
    if (state.simPhase === 'chase' && state.tick - lastPlan >= skill.replanTicks) {
      lastPlan = state.tick;
      plan(state, m);
    }
    for (let i = 0; i < state.keepers.length; i++) {
      if (human.has(i)) continue;
      out[i] = keeperInput(state, i, m);
    }
  }

  const sources = Array.from({ length: keeperCount }, (_, i): InputSource | null =>
    human.has(i)
      ? null
      : {
          kind: 'bot',
          read(state) {
            update(state);
            return { ...out[i]! };
          },
        },
  );

  return { sources, roles: () => roles };
}
