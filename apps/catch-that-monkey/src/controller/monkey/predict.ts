// The monkey's prediction wired to the shared sim (SPEC §2, §4, §12.5): the same
// src/shared/sim/sim.ts the host runs (never a copy, a test checks), restored from each snapshot
// with the keepers at their snapshot positions. Keepers stand still in the prediction (no dives:
// the host decides every catch); they only block. Plain TS: no DOM, no three.js.
import { BALANCE, ticks } from '../../content/balance';
import { mapById } from '../../content/maps';
import type { MapDef } from '../../content/maps/types';
import { toZooMap, type Layout, type ZooMap } from '../../shared/sim/map';
import { restoreSim } from '../../shared/sim/sim';
import type { KeeperState, Phase, Sim, SimState } from '../../shared/sim/types';
import { createPredictor, type PredictorImpl } from '../../shared/viewer/predictor';
import type { RoundSetup, Snapshot } from '../../shared/viewer/types';

export interface RoundWorld {
  def: MapDef;
  map: ZooMap;
  layout: Layout;
}

/** The round's map and layout from the setup (never re-rolled on the phone, BUILD_PLAN §8). */
export function roundWorld(setup: RoundSetup): RoundWorld {
  const def = mapById(setup.mapId);
  if (!def) throw new Error(`Catch That Monkey!: unknown map ${setup.mapId}`);
  return { def, map: toZooMap(def), layout: { ...setup.layout, attempts: 0 } };
}

const TICK_MS = 1000 / BALANCE.tickHz;
const DOWN_TICKS = ticks(BALANCE.missRecoveryS);

function legacyPhase(s: Snapshot): Phase {
  if (s.outcome === 'caught') return 'caught';
  if (s.outcome === 'timeUp') return 'timeup';
  return 'chase';
}

/** A runnable sim state from a snapshot: the host's monkey, keepers standing where they were. */
export function simStateFromSnapshot(s: Snapshot, roundTicks: number): SimState {
  const clockTicks = Math.round(s.clockMs / TICK_MS);
  const keepers: KeeperState[] = s.keepers.map((k) => ({
    pos: { ...k.pos },
    vel: { x: 0, z: 0 },
    cmd: { x: 0, z: 0 },
    facing: k.facing,
    // Standing: a predicted keeper never moves or dives (the host decides catches, §2).
    mode: 'run',
    modeStart: k.modeStart,
    modeEnd: k.modeStart + DOWN_TICKS,
    diveDir: { x: Math.sin(k.facing), z: Math.cos(k.facing) },
    prevButton: false,
    diveGap: -1,
    dives: 0,
    misses: 0,
    distance: 0,
  }));
  const m = s.monkey;
  return {
    tick: s.tick,
    phase: legacyPhase(s),
    simPhase: s.phase,
    outcome: s.outcome,
    door: s.door,
    // The head start has no round clock yet (-1, as the sim's own); the door opens on the host.
    chaseStartTick: s.phase === 'headStart' ? -1 : s.tick + clockTicks - roundTicks,
    roundTicks,
    endTick: s.endTick,
    caughtBy: s.caughtBy,
    netPos: s.netPos ? { ...s.netPos } : null,
    monkey: {
      ...m,
      pos: { ...m.pos },
      vel: { ...m.vel },
      cmd: { ...m.cmd },
      move: m.move ? { ...m.move, from: { ...m.move.from }, to: { ...m.move.to } } : null,
      reach: m.reach ? { ...m.reach, to: { ...m.reach.to } } : null,
    },
    keepers,
    // Stats are the host's (§6.11); the prediction keeps none.
    stats: { nearestTicks: keepers.map(() => 0), nearMiss: null },
  };
}

/** The predictor for one round (BALANCE's snap threshold and ease rate). */
export function createMonkeyPredictor(
  setup: RoundSetup,
  world: RoundWorld = roundWorld(setup),
  now?: () => number,
): PredictorImpl<Sim> {
  return createPredictor<Sim>({
    // restoreSim copies the state; this one is fresh anyway.
    restore: (s) => restoreSim(world.map, world.layout, simStateFromSnapshot(s, setup.roundTicks)),
    step: (sim, input) => {
      sim.step({ monkey: input, keepers: [] });
    },
    monkey: (sim) => sim.state.monkey,
    tick: (sim) => sim.state.tick,
    correction: { snapM: BALANCE.predictSnapM, rate: BALANCE.predictCorrectRate },
    ...(now ? { now } : {}),
  });
}
