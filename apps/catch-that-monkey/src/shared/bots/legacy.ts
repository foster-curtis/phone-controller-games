// Legacy (spike) bots, kept as the baseline the CTM7 brains are measured against (BUILD_PLAN CTM7;
// SPEC §12.1 "keeper bots bunch up") and for the `bench` script. Spike notes follow.
// Spike bots: produce input state for every actor a person isn't driving. Keepers chase (one heads
// straight in, the others cut the monkey off ahead), the monkey runs loops between waypoints, flees
// the nearest keeper, climbs gates and swings vines. `bench` scripts a 30 s chase with a climb, a
// swing, a dive and a catch. Plain TS and seeded, so tv.html and phone.html replay the same chase.
import { rngStream, type Rng } from '@pcg/game-kit';
import { BALANCE, ticks } from '../../content/balance';
import { dist, type Vec2 } from '../sim/geom';
import { gateNormal, walkColliders } from '../sim/map';
import {
  buildGrid,
  cellCenter,
  distanceField,
  downhill,
  nearestFree,
  type NavGrid,
} from '../sim/nav';
import type { Inputs, Sim, StickInput } from '../sim/sim';

export type BotScript = 'play' | 'bench';

export interface BotOptions {
  script: BotScript;
  /** The monkey is a person (no bot input for it). */
  humanMonkey: boolean;
  /** Keeper indexes driven by a person. */
  humanKeepers: readonly number[];
}

export interface Bots {
  /** Fills `inputs` for every bot-driven actor, from the sim's current state. */
  fill(inputs: Inputs): void;
}

/** Bench timeline (seconds): the monkey climbs, swings, then runs out of steam and gets caught. */
export const BENCH = { missS: 15, tiredS: 24, endS: 30 } as const;
/** Play script: keeper bots wait this long (stand-in for the head start, SPEC §6.2). */
export const BOT_HEAD_START_S = 4;

const REPLAN = 12; // ticks between flow-field updates

export function createLegacyBots(sim: Sim, opts: BotOptions): Bots {
  const { map, layout, state } = sim;
  const rng: Rng = rngStream(layout.seed, `bots:${opts.script}`);
  const grid: NavGrid = buildGrid(
    map.width,
    map.depth,
    walkColliders(map, layout),
    BALANCE.keeperRadius,
  );
  const humanKeepers = new Set(opts.humanKeepers);

  // Things the monkey can climb this round, with the spot to stand on to start.
  interface Shortcut {
    kind: 'gate' | 'vine';
    id: string;
    starts: Vec2[];
  }
  const shortcuts: Shortcut[] = [];
  for (const g of map.gateSlots) {
    if (layout.gates[g.id] !== 'closed') continue;
    const n = gateNormal(g);
    shortcuts.push({
      kind: 'gate',
      id: g.id,
      starts: [-1, 1].map((s) => ({
        x: g.center.x + n.x * s * 0.9,
        z: g.center.z + n.z * s * 0.9,
      })),
    });
  }
  for (const vn of map.vineSlots)
    if (layout.vines.includes(vn.id))
      shortcuts.push({ kind: 'vine', id: vn.id, starts: [vn.a, vn.b] });

  const keeperFields: (Float32Array | null)[] = state.keepers.map(() => null);
  let monkeyGoal: Vec2 | null = null;
  let monkeyGoalShortcut: Shortcut | null = null;
  let monkeyGoalField: Float32Array | null = null;
  let monkeyGoalTick = -999;
  let benchStage = 0; // 0: to a gate, 1: to a vine, 2: free run, 3: tired
  let climbHeld = false;
  const diveHeld = state.keepers.map(() => false);

  const field = (p: Vec2): Float32Array => distanceField(grid, [nearestFree(grid, p)]);
  const pathDist = (f: Float32Array, p: Vec2): number => {
    const i = nearestFree(grid, p);
    return i < 0 ? Infinity : f[i]! * 0.5;
  };

  function keeperTarget(i: number): Vec2 {
    const m = state.monkey.pos;
    if (i === 0) return m;
    // Flankers aim ahead of the monkey, each on its own side, to pincer it (§6.5's loop pattern).
    const v = state.monkey.vel;
    const sp = Math.hypot(v.x, v.z);
    if (sp < 0.5) return m;
    const ahead = 4 + i * 1.5;
    const side = i % 2 === 0 ? 1 : -1;
    const ux = v.x / sp;
    const uz = v.z / sp;
    const t = { x: m.x + ux * ahead - uz * side * 2, z: m.z + uz * ahead + ux * side * 2 };
    const c = nearestFree(grid, t, 8);
    if (c < 0) return m;
    const k = state.keepers[i]!;
    // Close in for the finish.
    return dist(k.pos, m) < 6 ? m : cellCenter(grid, c);
  }

  function keeperInput(i: number): StickInput {
    const k = state.keepers[i]!;
    const m = state.monkey.pos;
    if (opts.script === 'play' && state.tick < ticks(BOT_HEAD_START_S))
      return { x: 0, z: 0, button: false };
    const benchHold = opts.script === 'bench' && state.tick < ticks(BENCH.tiredS);
    if (state.tick % REPLAN === i % REPLAN || !keeperFields[i])
      keeperFields[i] = field(keeperTarget(i));
    let dir = downhill(grid, keeperFields[i]!, k.pos);
    const d = dist(k.pos, m);
    if (d < 2.5) dir = { x: (m.x - k.pos.x) / d, z: (m.z - k.pos.z) / d };
    // During the bench's first act the keepers trail the monkey instead of closing.
    if (benchHold && d < 7) dir = null;
    let dive = false;
    const inReach = d < BALANCE.netReach + BALANCE.netRadius + 0.2;
    if (!benchHold && k.mode === 'run' && inReach && sim.monkeyCatchable()) {
      // Not every chance: bots hesitate so a person on the phone gets away sometimes.
      dive = opts.script === 'bench' || rng.next() < 0.08;
    }
    // Bench: one showy miss mid-chase (dive, down on the ground, get up).
    if (opts.script === 'bench' && i === 1 && state.tick === ticks(BENCH.missS) && k.mode === 'run')
      dive = true;
    // Press is an edge: release after one tick.
    const press = dive && !diveHeld[i];
    diveHeld[i] = press;
    return { x: dir?.x ?? 0, z: dir?.z ?? 0, button: press };
  }

  function pickMonkeyGoal(): void {
    const m = state.monkey.pos;
    const here = field(m);
    monkeyGoalShortcut = null;
    if (opts.script === 'bench' && benchStage < 2) {
      const want = benchStage === 0 ? 'gate' : 'vine';
      let best: { s: Shortcut; p: Vec2; d: number } | null = null;
      for (const s of shortcuts) {
        if (s.kind !== want) continue;
        for (const p of s.starts) {
          const d = pathDist(here, p);
          if (d < (best?.d ?? Infinity)) best = { s, p, d };
        }
      }
      if (best) {
        monkeyGoal = best.p;
        monkeyGoalShortcut = best.s;
        monkeyGoalField = field(best.p);
        return;
      }
      benchStage = 2;
    }
    // Free running: a waypoint 8–30 m away that keeps far from the keepers.
    let bestScore = -Infinity;
    let goal: Vec2 = map.waypoints[0]!;
    for (const wp of map.waypoints) {
      const d = pathDist(here, wp);
      if (!Number.isFinite(d) || d < 8 || d > 30) continue;
      let threat = Infinity;
      for (const k of state.keepers) threat = Math.min(threat, dist(k.pos, wp));
      const score = Math.min(threat, 20) - d * 0.15 + rng.next() * 4;
      if (score > bestScore) {
        bestScore = score;
        goal = wp;
      }
    }
    // Sometimes head for a shortcut instead, to show it off (the bot "runs loops and climbs").
    if (opts.script === 'play' && shortcuts.length && rng.next() < 0.35) {
      const s = rng.pick(shortcuts);
      const p = rng.pick(s.starts);
      if (Number.isFinite(pathDist(here, p))) {
        goal = p;
        monkeyGoalShortcut = s;
      }
    }
    monkeyGoal = goal;
    monkeyGoalField = field(goal);
  }

  function monkeyInput(): StickInput {
    const m = state.monkey;
    if (m.move) return { x: 0, z: 0, button: false };
    if (opts.script === 'bench' && state.tick >= ticks(BENCH.tiredS)) {
      benchStage = 3;
      return { x: 0, z: 0, button: false }; // out of breath: the keepers close in
    }
    let nearest = Infinity;
    for (const k of state.keepers) nearest = Math.min(nearest, dist(k.pos, m.pos));
    const arrived = monkeyGoal && dist(monkeyGoal, m.pos) < 1.0;
    const stale = state.tick - monkeyGoalTick > ticks(opts.script === 'bench' ? 12 : 4);
    const threatened = opts.script === 'play' && nearest < 5 && state.tick - monkeyGoalTick > 30;
    // A shortcut in reach: take it when it's the plan, when a keeper is close, or now and then.
    if (m.reach && state.tick >= m.cooldownEnd) {
      const planned = monkeyGoalShortcut?.id === m.reach.id;
      if (planned || (opts.script === 'play' && (nearest < 6 || rng.next() < 0.01))) {
        if (planned && opts.script === 'bench') benchStage++;
        monkeyGoal = null;
        climbHeld = !climbHeld; // press edge
        return { x: 0, z: 0, button: climbHeld };
      }
    }
    climbHeld = false;
    if (!monkeyGoal || arrived || stale || threatened) {
      pickMonkeyGoal();
      monkeyGoalTick = state.tick;
    }
    const dir = monkeyGoalField ? downhill(grid, monkeyGoalField, m.pos) : null;
    if (!dir && monkeyGoal) {
      const d = dist(monkeyGoal, m.pos);
      if (d > 0.05)
        return { x: (monkeyGoal.x - m.pos.x) / d, z: (monkeyGoal.z - m.pos.z) / d, button: false };
    }
    return { x: dir?.x ?? 0, z: dir?.z ?? 0, button: false };
  }

  return {
    fill(inputs) {
      if (!opts.humanMonkey) inputs.monkey = monkeyInput();
      for (let i = 0; i < state.keepers.length; i++) {
        if (humanKeepers.has(i)) continue;
        inputs.keepers[i] = keeperInput(i);
      }
    },
  };
}
