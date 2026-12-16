// The chase sim (SPEC §6.4, §6.8, §6.9): kinematic circle bodies against static map geometry,
// equal top speed, solid bodies with soft separation, and the keeper's net dive. Sim phases (the
// head start with the keepers frozen on the plaza, "GO!"), events and §6.11 stats (SPEC §6.2,
// §6.11, §12.3), committed slides (§6.5, decisions #81, #85) and the ledge rule (§6.9, decision
// #82). Plain TS, fixed step, no DOM, renderer or net imports (SPEC §5). Inputs are input
// state (stick + button bits, PLATFORM §2); presses are edges the sim detects itself. The host and
// the monkey's prediction both run it (SPEC §4). Abilities come from roles.ts (§9 prep).
import { BALANCE, TICK_S, ticks } from '../../content/balance';
import { hasAbility } from '../../content/roles';
import { dirOf, dist, pushOut, yawOf, type Shape, type Vec2 } from './geom';
import { ledgeBetween } from './ledges';
import { staticColliders, type ZooMap } from './map';
import { slideEntered, slidePosAt, slideTopBarrier, startSlide } from './slides';
import type {
  KeeperMode,
  KeeperState,
  Move,
  RestoreSim,
  Sim,
  SimEvent,
  SimState,
  StickInput,
} from './types';

// The sim's types live in ./types (frozen at CTM0); re-exported for the modules that import them here.
export type * from './types';

export const IDLE: StickInput = { x: 0, z: 0, button: false };

const zero = (): Vec2 => ({ x: 0, z: 0 });

export function clampStick(s: StickInput): Vec2 {
  const l = Math.hypot(s.x, s.z);
  if (!Number.isFinite(l) || l < BALANCE.deadZone) return zero();
  const k = l > 1 ? 1 / l : 1;
  return { x: s.x * k, z: s.z * k };
}

export interface SimOptions {
  /** Round length override (seconds); testing only. */
  roundS?: number;
}

export function createSim(map: ZooMap, keeperCount: number, opts: SimOptions = {}): Sim {
  const n = Math.max(1, Math.min(keeperCount, map.spawns.keepers.length));
  const state: SimState = {
    tick: 0,
    phase: 'chase',
    // Every round starts in its head start (§6.2 step 5): everyone on the plaza, the keepers frozen,
    // the round clock stopped until `startChase()` ("GO!").
    simPhase: 'headStart',
    outcome: null,
    chaseStartTick: -1,
    roundTicks: ticks(opts.roundS ?? BALANCE.roundS),
    endTick: -1,
    caughtBy: -1,
    netPos: null,
    monkey: {
      pos: { ...map.spawns.monkey },
      vel: zero(),
      cmd: zero(),
      facing: 0,
      move: null,
      prevButton: false,
      distance: 0,
    },
    keepers: map.spawns.keepers.slice(0, n).map((p) => ({
      pos: { ...p },
      vel: zero(),
      cmd: zero(),
      facing: 0,
      mode: 'run' as KeeperMode,
      modeStart: 0,
      modeEnd: 0,
      diveDir: { x: 0, z: 1 },
      slide: null,
      prevButton: false,
      diveGap: -1,
      dives: 0,
      misses: 0,
      distance: 0,
    })),
    stats: { nearestTicks: Array.from({ length: n }, () => 0), nearMiss: null },
  };
  return simFrom(map, state);
}

/** Resumes a sim from `state` (copied): the same future as the sim that produced it (§12.3). */
export const restoreSim: RestoreSim = (map, state) => simFrom(map, structuredClone(state));

/** The sim over `state`, which it owns and mutates. Everything else is derived from the map. */
function simFrom(map: ZooMap, state: SimState): Sim {
  // The map's colliders plus a barrier across each slide's top: only running into it downhill
  // starts the slide (rev 7 answers Q6).
  const colliders: Shape[] = [...staticColliders(map), ...map.slides.map(slideTopBarrier)];
  const diveTicks = ticks(BALANCE.diveS);
  const catchReach = BALANCE.netRadius + BALANCE.monkeyRadius;

  // Abilities as data (roles.ts): whether a keeper may dive.
  const keepersDive = hasAbility('keeper', 'dive');

  /** This step's events (transient: filled by `step`, never part of the state). */
  let events: SimEvent[] = [];

  /** Never on a slide, only once off it (SPEC §6.5, decision #81). */
  function monkeyCatchable(): boolean {
    return state.monkey.move === null;
  }

  /** Accelerate the commanded velocity toward the stick. Equal for everyone (decision #3). */
  function steer(cmd: Vec2, stick: Vec2): void {
    const tx = stick.x * BALANCE.runSpeed;
    const tz = stick.z * BALANCE.runSpeed;
    const dx = tx - cmd.x;
    const dz = tz - cmd.z;
    const l = Math.hypot(dx, dz);
    const maxDv = BALANCE.accel * TICK_S;
    if (l <= maxDv) {
      cmd.x = tx;
      cmd.z = tz;
    } else {
      cmd.x += (dx / l) * maxDv;
      cmd.z += (dz / l) * maxDv;
    }
  }

  function resolveStatic(p: Vec2, r: number): void {
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const s of colliders) moved = pushOut(p, r, s) || moved;
      if (!moved) break;
    }
  }

  interface Body {
    pos: Vec2;
    r: number;
  }

  function solidBodies(): Body[] {
    // Sliding bodies aren't solid until they land (decision #85).
    const out: Body[] = [];
    if (!state.monkey.move) out.push({ pos: state.monkey.pos, r: BALANCE.monkeyRadius });
    for (const k of state.keepers) {
      if (k.mode !== 'slide') out.push({ pos: k.pos, r: BALANCE.keeperRadius });
    }
    return out;
  }

  /**
   * Moves one body by `delta`, sliding along static shapes and the other bodies (which it treats as
   * fixed this tick: the mover yields, so nobody shoves anybody). Returns the actual displacement.
   */
  function moveBody(pos: Vec2, r: number, delta: Vec2): Vec2 {
    const x0 = pos.x;
    const z0 = pos.z;
    pos.x += delta.x;
    pos.z += delta.z;
    for (const b of solidBodies()) {
      if (b.pos === pos) continue;
      const dx = pos.x - b.pos.x;
      const dz = pos.z - b.pos.z;
      const d = Math.hypot(dx, dz);
      // Already overlapping before this move (someone just landed on it, decision #85): never get
      // deeper, but leave the overlap to the soft separation below rather than a hard shove.
      const before = Math.hypot(x0 - b.pos.x, z0 - b.pos.z);
      const min = Math.min(r + b.r, before);
      if (d < min && d > 1e-9) {
        pos.x = b.pos.x + (dx / d) * min;
        pos.z = b.pos.z + (dz / d) * min;
      }
    }
    resolveStatic(pos, r);
    return { x: pos.x - x0, z: pos.z - z0 };
  }

  /** Soft separation for any overlap left over (a landing on top of a keeper): split it evenly. */
  function separate(): void {
    const bodies = solidBodies();
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i]!;
        const b = bodies[j]!;
        const dx = a.pos.x - b.pos.x;
        const dz = a.pos.z - b.pos.z;
        const d = Math.hypot(dx, dz);
        const min = a.r + b.r;
        if (d >= min) continue;
        const ux = d > 1e-9 ? dx / d : 1;
        const uz = d > 1e-9 ? dz / d : 0;
        const push = (min - d) / 2;
        a.pos.x += ux * push;
        a.pos.z += uz * push;
        b.pos.x -= ux * push;
        b.pos.z -= uz * push;
        resolveStatic(a.pos, a.r);
        resolveStatic(b.pos, b.r);
      }
    }
  }

  /**
   * Carries a slider one tick along its lane (no input counts). Returns the displacement and
   * whether it landed this tick.
   */
  function rideSlide(pos: Vec2, move: Move): { d: Vec2; landed: boolean } {
    const next = slidePosAt(map, move, state.tick);
    const d = { x: next.x - pos.x, z: next.z - pos.z };
    pos.x = next.x;
    pos.z = next.z;
    return { d, landed: state.tick >= move.end };
  }

  /** A slide begins (body -1 is the monkey): commit the move and ride its first tick. */
  function enterSlide(body: number, pos: Vec2, r: number, cmd: Vec2): Move | null {
    const s = slideEntered(map, pos, r, cmd);
    if (!s) return null;
    events.push({ type: 'slideStart', tick: state.tick, body, id: s.id });
    return startSlide(s, pos, state.tick);
  }

  function stepMonkey(input: StickInput): void {
    const m = state.monkey;
    m.prevButton = input.button;
    if (m.move) {
      slideTick(-1, m, m.move);
      return;
    }
    const stick = clampStick(input);
    steer(m.cmd, stick);
    const entered = enterSlide(-1, m.pos, BALANCE.monkeyRadius, m.cmd);
    if (entered) {
      m.move = entered;
      slideTick(-1, m, entered);
      return;
    }
    const d = moveBody(m.pos, BALANCE.monkeyRadius, { x: m.cmd.x * TICK_S, z: m.cmd.z * TICK_S });
    m.vel = { x: d.x / TICK_S, z: d.z / TICK_S };
    m.distance += Math.hypot(d.x, d.z);
    if (Math.hypot(stick.x, stick.z) > 0) m.facing = yawOf(stick);
  }

  /** One tick of a slide for any body; on landing it runs again (from rest). */
  function slideTick(
    body: number,
    b: { pos: Vec2; vel: Vec2; cmd: Vec2; facing: number; distance: number },
    move: Move,
  ): void {
    const { d, landed } = rideSlide(b.pos, move);
    b.vel = { x: d.x / TICK_S, z: d.z / TICK_S };
    b.cmd = zero();
    b.distance += Math.hypot(d.x, d.z);
    if (Math.hypot(d.x, d.z) > 1e-9) b.facing = yawOf(d);
    if (!landed) return;
    events.push({ type: 'slideEnd', tick: state.tick, body, id: move.id });
    if (body < 0) state.monkey.move = null;
    else {
      const k = state.keepers[body]!;
      k.mode = 'run';
      k.slide = null;
      k.modeStart = state.tick;
      k.modeEnd = state.tick;
    }
  }

  function stepKeeper(i: number, input: StickInput): void {
    const k = state.keepers[i]!;
    const pressed = input.button && !k.prevButton;
    k.prevButton = input.button;
    // Head start: frozen on the plaza, stick inert and no dive (§6.2 step 5, rev 7 answers Q7).
    if (state.simPhase === 'headStart') {
      k.vel = zero();
      k.cmd = zero();
      return;
    }
    if (k.mode === 'slide' && k.slide) {
      slideTick(i, k, k.slide);
      return;
    }
    const stick = clampStick(input);

    if (k.mode === 'down') {
      k.vel = zero();
      k.cmd = zero();
      if (state.tick >= k.modeEnd) k.mode = 'run';
      else return;
    }
    if (k.mode === 'dive') {
      const speed = BALANCE.diveDistance / BALANCE.diveS;
      const d = moveBody(k.pos, BALANCE.keeperRadius, {
        x: k.diveDir.x * speed * TICK_S,
        z: k.diveDir.z * speed * TICK_S,
      });
      k.vel = { x: d.x / TICK_S, z: d.z / TICK_S };
      k.distance += Math.hypot(d.x, d.z);
      if (state.tick >= k.modeEnd) {
        // Swing over and no catch: a miss (§6.9); the get-up fills the recovery (#63). A dive whose
        // every window tick was blocked (a ledge, or the monkey on a slide) is no near miss (#82).
        k.misses++;
        if (k.diveGap >= 0) {
          const gap = k.diveGap;
          events.push({ type: 'miss', tick: state.tick, keeper: i, netDistance: gap });
          const best = state.stats.nearMiss;
          if (!best || gap < best.distance)
            state.stats.nearMiss = { keeper: i, distance: gap, tick: state.tick };
        } else {
          const netDistance = netGap(k);
          events.push({ type: 'miss', tick: state.tick, keeper: i, netDistance, blocked: true });
        }
        putDown(k, ticks(BALANCE.missRecoveryS));
      }
      return;
    }
    if (pressed && keepersDive && state.simPhase === 'chase') {
      // Dive along the stick at the press, else the facing direction (§6.9).
      const dir = Math.hypot(stick.x, stick.z) > 0 ? stick : dirOf(k.facing);
      const l = Math.hypot(dir.x, dir.z);
      k.diveDir = { x: dir.x / l, z: dir.z / l };
      k.facing = yawOf(k.diveDir);
      k.mode = 'dive';
      k.modeStart = state.tick;
      k.modeEnd = state.tick + diveTicks;
      k.diveGap = -1;
      k.dives++;
      k.cmd = zero();
      events.push({ type: 'diveStart', tick: state.tick, keeper: i, dir: { ...k.diveDir } });
      return;
    }
    steer(k.cmd, stick);
    const entered = enterSlide(i, k.pos, BALANCE.keeperRadius, k.cmd);
    if (entered) {
      k.mode = 'slide';
      k.slide = entered;
      k.modeStart = entered.start;
      k.modeEnd = entered.end;
      slideTick(i, k, entered);
      return;
    }
    const d = moveBody(k.pos, BALANCE.keeperRadius, { x: k.cmd.x * TICK_S, z: k.cmd.z * TICK_S });
    k.vel = { x: d.x / TICK_S, z: d.z / TICK_S };
    k.distance += Math.hypot(d.x, d.z);
    if (Math.hypot(stick.x, stick.z) > 0) k.facing = yawOf(stick);
  }

  /**
   * The generic `down` state (§9 prep: the missed dive's get-up, a v2 banana peel): no movement,
   * no dive, until `modeEnd`.
   */
  function putDown(k: KeeperState, duration: number): void {
    k.mode = 'down';
    k.modeStart = state.tick;
    k.modeEnd = state.tick + duration;
    k.vel = zero();
    k.cmd = zero();
    k.diveGap = -1;
  }

  /** Net center of a diving keeper. */
  function netCenter(k: KeeperState): Vec2 {
    return {
      x: k.pos.x + k.diveDir.x * BALANCE.netReach,
      z: k.pos.z + k.diveDir.z * BALANCE.netReach,
    };
  }

  /** Gap between the net's catch circle and the monkey's body (meters, 0 when they touch). */
  function netGap(k: KeeperState): number {
    return Math.max(0, dist(netCenter(k), state.monkey.pos) - catchReach);
  }

  function checkCatches(): void {
    const catchable = monkeyCatchable();
    for (let i = 0; i < state.keepers.length; i++) {
      const k = state.keepers[i]!;
      if (k.mode !== 'dive') continue;
      const f = (state.tick - k.modeStart) / diveTicks;
      if (f < BALANCE.catchWindow[0] || f > BALANCE.catchWindow[1]) continue;
      // The ledge rule (§6.9, #82): no catch with a ledge between the net's center and the monkey;
      // heights are never compared. Blocked ticks (and slide ticks) don't feed the near-miss stat.
      const net = netCenter(k);
      if (!catchable || ledgeBetween(map, net, state.monkey.pos)) continue;
      // The near-miss stat: the closest the net came during the window (§6.11, BUILD_PLAN §8).
      const gap = netGap(k);
      if (k.diveGap < 0 || gap < k.diveGap) k.diveGap = gap;
      if (dist(net, state.monkey.pos) <= catchReach) {
        endWithCatch(i);
        events.push({ type: 'catch', tick: state.tick, keeper: i, at: { ...state.netPos! } });
        return;
      }
    }
  }

  /** "Closest for longest" (§6.11): one tick to the keeper nearest the monkey (lower index on a tie). */
  function tallyNearest(): void {
    let best = -1;
    let bestD = Infinity;
    state.keepers.forEach((k, i) => {
      const d = dist(k.pos, state.monkey.pos);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    });
    if (best >= 0) state.stats.nearestTicks[best] = (state.stats.nearestTicks[best] ?? 0) + 1;
  }

  function endWithCatch(i: number): void {
    const k = state.keepers[i]!;
    state.phase = 'caught';
    state.simPhase = 'frozen';
    state.outcome = 'caught';
    state.endTick = state.tick;
    state.caughtBy = i;
    state.netPos = { ...state.monkey.pos };
    // The keeper lands where the swing put them, holding the net over the monkey.
    k.mode = 'dive';
    k.modeEnd = state.tick;
    state.monkey.move = null;
    state.monkey.vel = zero();
    for (const kk of state.keepers) kk.vel = zero();
  }

  return {
    map,
    state,
    monkeyCatchable,
    step(inputs) {
      state.tick++;
      events = [];
      // Frozen: an ending happened; every input is ignored (§12.3).
      if (state.simPhase === 'frozen') return events;
      stepMonkey(inputs.monkey);
      for (let i = 0; i < state.keepers.length; i++) stepKeeper(i, inputs.keepers[i] ?? IDLE);
      separate();
      // Head start: only the monkey moves; the round clock and its stats wait for "GO!".
      if (state.simPhase !== 'chase') return events;
      tallyNearest();
      checkCatches();
      if (state.simPhase === 'chase' && state.tick >= state.chaseStartTick + state.roundTicks) {
        state.phase = 'timeup';
        state.simPhase = 'frozen';
        state.outcome = 'timeUp';
        state.endTick = state.tick;
        events.push({ type: 'timeUp', tick: state.tick });
      }
      return events;
    },
    startChase() {
      if (state.simPhase !== 'headStart') return [];
      state.simPhase = 'chase';
      state.chaseStartTick = state.tick;
      return [{ type: 'go', tick: state.tick }];
    },
    knockDown(keeper, seconds) {
      const k = state.keepers[keeper];
      // A slide is committed to the bottom (§6.5): nothing knocks a slider off it.
      if (!k || state.simPhase === 'frozen' || k.mode === 'slide') return;
      putDown(k, ticks(seconds));
    },
    forceCatch() {
      if (state.simPhase !== 'chase') return;
      const m = state.monkey;
      m.move = null;
      let bestI = 0;
      let bestD = Infinity;
      state.keepers.forEach((k, i) => {
        const d = dist(k.pos, m.pos);
        if (d < bestD) {
          bestD = d;
          bestI = i;
        }
      });
      const k = state.keepers[bestI]!;
      // Put the keeper one dive-length from the monkey, on the first side with room.
      const back = BALANCE.netReach + 0.25;
      for (let a = 0; a < 8; a++) {
        const yaw = yawOf({ x: k.pos.x - m.pos.x, z: k.pos.z - m.pos.z }) + (a * Math.PI) / 4;
        const d = dirOf(yaw);
        const p = { x: m.pos.x + d.x * back, z: m.pos.z + d.z * back };
        const test = { ...p };
        resolveStatic(test, BALANCE.keeperRadius);
        if (dist(test, p) < 0.01) {
          k.pos = p;
          k.diveDir = { x: -d.x, z: -d.z };
          k.facing = yawOf(k.diveDir);
          break;
        }
      }
      k.mode = 'dive';
      k.slide = null;
      k.modeStart = state.tick - diveTicks;
      k.dives++;
      m.facing = yawOf({ x: k.pos.x - m.pos.x, z: k.pos.z - m.pos.z });
      endWithCatch(bestI);
    },
  };
}

/** Render-side copy of the state (rendering only reads snapshots, SPEC §5). */
export function snapshot(s: SimState): SimState {
  return structuredClone(s);
}
