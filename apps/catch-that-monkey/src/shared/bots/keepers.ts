// Keeper team brain (BUILD_PLAN CTM7; SPEC §6.5 "one keeper chasing never catches; a second coming
// the other way does", §6.8 guarding a shortcut, §6.9 the dive, §12.1 "keeper bots bunch up").
// One brain plans for the whole team every replan and hands each keeper a role:
// - chaser: the keeper nearest the monkey by path, straight at it;
// - guard: when the monkey heads for a closed gate, the far side of that gate (net it on landing);
// - cutter(s): the other way round the structure the monkey loops (by flow field), ahead of it;
// - flank: ahead of the monkey's predicted path, on the open side.
// Targets keep a minimum spread (a penalty against bunching) and keepers steer off teammates they
// touch. A keeper dives only when its net would reach the monkey in the catch window. Through the
// head start the keepers press at the locked door (they are locked in). Each keeper is an
// `InputSource`; the team plans once per tick, whichever keeper reads first.
import { rngStream, type Rng } from '@pcg/game-kit';
import { BALANCE, ticks } from '../../content/balance';
import { dist, type Vec2 } from '../sim/geom';
import { gateNormal } from '../sim/map';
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

export type KeeperRole = 'chaser' | 'cutter' | 'guard' | 'flank' | 'human';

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
  /** A closed gate within this distance, run at, gets a guard, meters. */
  gateWatch: 9,
  /** Structures within this edge distance of the monkey are pincered round, meters. */
  loopWatch: 8,
  /** The guard waits this far past the gate's landing spot, meters. */
  guardBack: 0.9,
  /** Safety margin off the net's catch reach before a dive, meters. */
  diveMargin: 0.15,
} as const;

interface MonkeySeen {
  pos: Vec2;
  vel: Vec2;
  move: { kind: MoveKind; id: string; from: Vec2; to: Vec2; start: number; end: number } | null;
  reachGate: string | null;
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
  const diveTicks = ticks(BALANCE.diveS);
  const catchTicks = ticks(BALANCE.climbCatchableS);
  const windowMid = (BALANCE.catchWindow[0] + BALANCE.catchWindow[1]) / 2;

  function observe(state: Readonly<SimState>): MonkeySeen {
    const m = state.monkey;
    seen.push({
      pos: { ...m.pos },
      vel: { ...m.vel },
      move: m.move ? { ...m.move, from: { ...m.move.from }, to: { ...m.move.to } } : null,
      reachGate: m.reach?.kind === 'gate' ? m.reach.id : null,
    });
    return seen.get(skill.reactionTicks)!;
  }

  /** Where the monkey will be `s` seconds after what the team saw (walkable, on its own side). */
  function lead(m: MonkeySeen, s: number): Vec2 {
    if (m.move) return m.move.to;
    const p = world.walkable({ x: m.pos.x + m.vel.x * s, z: m.pos.z + m.vel.z * s });
    return lineClear(world.grid, m.pos, p) ? p : m.pos;
  }

  /** The closed gate the monkey is running at (or reaching for), if any: its far-side spot. */
  function gateAhead(m: MonkeySeen): Vec2 | null {
    const sp = Math.hypot(m.vel.x, m.vel.z);
    let best: Vec2 | null = null;
    let bestD: number = KEEPER_BOT.gateWatch;
    for (const s of world.shortcuts) {
      if (s.kind !== 'gate') continue;
      const g = world.map.gateSlots.find((x) => x.id === s.id)!;
      const d = dist(m.pos, g.center);
      if (d >= bestD) continue;
      const toward =
        sp > 2 && ((g.center.x - m.pos.x) * m.vel.x + (g.center.z - m.pos.z) * m.vel.z) / (d * sp);
      if (m.reachGate !== s.id && !(toward && toward > 0.7)) continue;
      const n = gateNormal(g);
      const side = (m.pos.x - g.center.x) * n.x + (m.pos.z - g.center.z) * n.z >= 0 ? -1 : 1;
      const back = BALANCE.gateLandOffset + KEEPER_BOT.guardBack;
      best = world.walkable({
        x: g.center.x + n.x * side * back,
        z: g.center.z + n.z * side * back,
      });
      bestD = d;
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
      const d = pathTo(i, m.pos) + (ks[i]!.mode === 'down' ? 4 : 0);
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
    const guard = gateAhead(m);
    if (guard) wants.push({ role: 'guard', at: guard });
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
    for (const w of wants) {
      if (!pool.length) break;
      if (taken.some((t) => dist(t, w.at) < KEEPER_BOT.minSpread) && w.role !== 'guard') continue;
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

  /** The monkey's catchable spot at the dive's window, or null (mid-climb, §6.8). */
  function diveSpot(state: Readonly<SimState>, m: MonkeySeen): Vec2 | null {
    const t = windowMid * BALANCE.diveS;
    if (!m.move) return { x: m.pos.x + m.vel.x * t, z: m.pos.z + m.vel.z * t };
    const at = state.tick + Math.round(windowMid * diveTicks);
    if (at >= m.move.end - catchTicks) return m.move.to;
    if (at - m.move.start < catchTicks) return m.move.from;
    return null;
  }

  function keeperInput(state: Readonly<SimState>, i: number, m: MonkeySeen): StickInput {
    const k = state.keepers[i]!;
    if (k.mode !== 'run') return stick(0, 0, false);
    // Head start: locked in; lean on the door (§6.2 step 5).
    if (state.simPhase === 'headStart') return steerTo(k.pos, world.map.enclosure.door, i, state);
    const d = dist(k.pos, m.pos);

    // Dive only when the net reaches (§6.9): where the net will be mid-window vs where the monkey
    // will be.
    const spot = diveSpot(state, m);
    if (spot && state.simPhase === 'chase') {
      const ds = dist(k.pos, spot);
      const travel = BALANCE.diveDistance * windowMid;
      const gap = Math.abs(ds - travel - BALANCE.netReach);
      if (
        ds > 0.05 &&
        lineClear(world.grid, k.pos, spot) &&
        gap <= BALANCE.netRadius + BALANCE.monkeyRadius - KEEPER_BOT.diveMargin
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
    // A cutter or guard in place waits for the monkey to come round (facing it).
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
