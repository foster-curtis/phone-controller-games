// The chase sim (SPEC §6.4, §6.8, §6.9): kinematic circle bodies against static map geometry,
// equal top speed, solid bodies with soft separation, committed gate climbs and vine swings, and
// the keeper's net dive. Sim phases, the enclosure door, events and §6.11 stats (SPEC §6.2, §6.11,
// §12.3, CTM1). Plain TS, fixed step, no DOM, renderer or net imports (SPEC §5). Inputs are input
// state (stick + button bits, PLATFORM §2); presses are edges the sim detects itself. The host and
// the monkey's prediction both run it (SPEC §4). Abilities come from roles.ts (§9 prep).
import { BALANCE, TICK_S, ticks } from '../../content/balance';
import { hasAbility, ROLES } from '../../content/roles';
import { dirOf, dist, pushOut, yawOf, type Shape, type Vec2 } from './geom';
import { doorRect, gateNormal, walkColliders, type Layout, type ZooMap } from './map';
import type {
  ClimbTarget,
  KeeperMode,
  KeeperState,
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

export function createSim(
  map: ZooMap,
  layout: Layout,
  keeperCount: number,
  opts: SimOptions = {},
): Sim {
  const n = Math.max(1, Math.min(keeperCount, map.spawns.keepers.length));
  const state: SimState = {
    tick: 0,
    phase: 'chase',
    // Every round starts in its head start (§6.2 step 5): the door locked, the keepers inside, the
    // monkey just outside the door, the round clock stopped until `openDoor()`.
    simPhase: 'headStart',
    outcome: null,
    door: 'locked',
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
      cooldownEnd: 0,
      reach: null,
      prevButton: false,
      gatesClimbed: 0,
      vinesSwung: 0,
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
      prevButton: false,
      diveGap: -1,
      dives: 0,
      misses: 0,
      distance: 0,
    })),
    stats: { nearestTicks: Array.from({ length: n }, () => 0), nearMiss: null },
  };
  return simFrom(map, layout, state);
}

/** Resumes a sim from `state` (copied): the same future as the sim that produced it (§12.3). */
export const restoreSim: RestoreSim = (map, layout, state) =>
  simFrom(map, layout, structuredClone(state));

/** The sim over `state`, which it owns and mutates. Everything else is derived from map + layout. */
function simFrom(map: ZooMap, layout: Layout, state: SimState): Sim {
  const colliders: Shape[] = walkColliders(map, layout);
  /** The locked door: solid for everyone, never climbable (§6.2, §12.3). */
  const door = doorRect(map);
  const diveTicks = ticks(BALANCE.diveS);
  const catchTicks = ticks(BALANCE.climbCatchableS);
  const catchReach = BALANCE.netRadius + BALANCE.monkeyRadius;

  // Abilities as data (roles.ts): what the monkey may climb, whether a keeper may dive.
  const monkeyClimbs = hasAbility('monkey', 'climb');
  const climbsGates = monkeyClimbs && ROLES.monkey.climb.includes('gate');
  const climbsVines = monkeyClimbs && ROLES.monkey.climb.includes('vine');
  const keepersDive = hasAbility('keeper', 'dive');

  const closedGates = climbsGates
    ? map.gateSlots.filter((s) => layout.gates[s.id] === 'closed')
    : [];
  const vines = climbsVines ? map.vineSlots.filter((s) => layout.vines.includes(s.id)) : [];

  /** This step's events (transient: filled by `step`, never part of the state). */
  let events: SimEvent[] = [];

  function findClimb(p: Vec2): ClimbTarget | null {
    let best: ClimbTarget | null = null;
    let bestD = Infinity;
    for (const g of closedGates) {
      const nrm = gateNormal(g);
      const dx = p.x - g.center.x;
      const dz = p.z - g.center.z;
      const along = dx * nrm.x + dz * nrm.z; // across the gate
      const lateral = Math.abs(dx * nrm.z - dz * nrm.x); // along the fence line
      if (Math.abs(along) > BALANCE.climbReach || lateral > 1.3) continue;
      const d = Math.hypot(dx, dz);
      if (d < bestD) {
        bestD = d;
        const side = along >= 0 ? -1 : 1;
        best = {
          kind: 'gate',
          id: g.id,
          to: {
            x: g.center.x + nrm.x * side * BALANCE.gateLandOffset,
            z: g.center.z + nrm.z * side * BALANCE.gateLandOffset,
          },
        };
      }
    }
    for (const vn of vines) {
      for (const [end, other] of [
        [vn.a, vn.b],
        [vn.b, vn.a],
      ] as const) {
        const d = dist(p, end);
        if (d <= BALANCE.climbReach && d < bestD) {
          bestD = d;
          best = { kind: 'vine', id: vn.id, to: { ...other } };
        }
      }
    }
    return best;
  }

  function monkeyCatchable(): boolean {
    const m = state.monkey.move;
    if (!m) return true;
    return state.tick - m.start < catchTicks || m.end - state.tick < catchTicks;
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
      if (state.door === 'locked') moved = pushOut(p, r, door) || moved;
      if (!moved) break;
    }
  }

  interface Body {
    pos: Vec2;
    r: number;
  }

  function solidBodies(): Body[] {
    const out: Body[] = [];
    if (!state.monkey.move) out.push({ pos: state.monkey.pos, r: BALANCE.monkeyRadius });
    for (const k of state.keepers) out.push({ pos: k.pos, r: BALANCE.keeperRadius });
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
      const min = r + b.r;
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

  function stepMonkey(input: StickInput): void {
    const m = state.monkey;
    const pressed = input.button && !m.prevButton;
    m.prevButton = input.button;
    if (m.move) {
      const mv = m.move;
      // Committed (§6.8): the stick does nothing until the landing.
      const t = Math.min(1, (state.tick - mv.start) / (mv.end - mv.start));
      const px = m.pos.x;
      const pz = m.pos.z;
      m.pos.x = mv.from.x + (mv.to.x - mv.from.x) * t;
      m.pos.z = mv.from.z + (mv.to.z - mv.from.z) * t;
      m.vel = { x: (m.pos.x - px) / TICK_S, z: (m.pos.z - pz) / TICK_S };
      m.distance += Math.hypot(m.pos.x - px, m.pos.z - pz);
      if (state.tick >= mv.end) {
        m.move = null;
        m.cooldownEnd = state.tick + ticks(BALANCE.climbCooldownS);
        if (mv.kind === 'gate') m.gatesClimbed++;
        else m.vinesSwung++;
        m.cmd = zero();
        resolveStatic(m.pos, BALANCE.monkeyRadius);
        events.push({ type: 'climbLand', tick: state.tick, kind: mv.kind, id: mv.id });
      }
      m.reach = null;
      return;
    }
    m.reach = findClimb(m.pos);
    if (pressed && m.reach && state.tick >= m.cooldownEnd) {
      const dur = ticks(m.reach.kind === 'gate' ? BALANCE.gateClimbS : BALANCE.vineSwingS);
      m.move = {
        kind: m.reach.kind,
        id: m.reach.id,
        from: { ...m.pos },
        to: { ...m.reach.to },
        start: state.tick,
        end: state.tick + dur,
      };
      m.facing = yawOf({ x: m.reach.to.x - m.pos.x, z: m.reach.to.z - m.pos.z });
      m.vel = zero();
      m.cmd = zero();
      events.push({ type: 'climbStart', tick: state.tick, kind: m.reach.kind, id: m.reach.id });
      m.reach = null;
      return;
    }
    const stick = clampStick(input);
    steer(m.cmd, stick);
    const d = moveBody(m.pos, BALANCE.monkeyRadius, { x: m.cmd.x * TICK_S, z: m.cmd.z * TICK_S });
    m.vel = { x: d.x / TICK_S, z: d.z / TICK_S };
    m.distance += Math.hypot(d.x, d.z);
    if (Math.hypot(stick.x, stick.z) > 0) m.facing = yawOf(stick);
  }

  function stepKeeper(i: number, input: StickInput): void {
    const k = state.keepers[i]!;
    const pressed = input.button && !k.prevButton;
    k.prevButton = input.button;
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
        // Swing over and no catch: a miss (§6.9); the get-up fills the recovery (#63).
        k.misses++;
        const gap = k.diveGap >= 0 ? k.diveGap : netGap(k);
        events.push({ type: 'miss', tick: state.tick, keeper: i, netDistance: gap });
        const best = state.stats.nearMiss;
        if (!best || gap < best.distance)
          state.stats.nearMiss = { keeper: i, distance: gap, tick: state.tick };
        putDown(k, ticks(BALANCE.missRecoveryS));
      }
      return;
    }
    // No dives in the head start: the DIVE button is disabled (§6.13).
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
      // The near-miss stat: the closest the net came during the window (§6.11, BUILD_PLAN §8).
      const gap = netGap(k);
      if (k.diveGap < 0 || gap < k.diveGap) k.diveGap = gap;
      if (catchable && dist(netCenter(k), state.monkey.pos) <= catchReach) {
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
    layout,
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
      // Head start: everyone moves, nobody dives, the round clock and its stats wait for "GO!".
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
    openDoor() {
      if (state.simPhase !== 'headStart') return [];
      state.door = 'open';
      state.simPhase = 'chase';
      state.chaseStartTick = state.tick;
      return [{ type: 'doorOpen', tick: state.tick }];
    },
    knockDown(keeper, seconds) {
      const k = state.keepers[keeper];
      if (!k || state.simPhase === 'frozen') return;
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
