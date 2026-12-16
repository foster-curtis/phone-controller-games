// Headless bot rounds and their numbers (BUILD_PLAN CTM7, CTMR6, CTM15; SPEC §6.2, §6.11, §7,
// §10.5, §12.11):
// a round runs the sim's real phases (the head start with the keepers frozen for
// BALANCE.headStartS, then `startChase()` and the chase to a catch or time up) with bots on every body, seeded, and
// records what the balance report needs. `scripts/harness.ts` parses the command line and writes
// the files; this module is plain TS so the unit tests run the same rounds.
import { BALANCE, ticks } from '../../content/balance';
import { dist } from '../sim/geom';
import type { ZooMap } from '../sim/map';
import { createSim } from '../sim/sim';
import { survivalTicks } from '../sim/stats';
import type { Inputs } from '../sim/types';
import { createBotSet, fillBotInputs, type BotBrain } from './index';

export interface RoundSpec {
  map: ZooMap;
  keepers: number;
  seed: number;
  keeperSkill: number;
  monkeySkill: number;
  brain: BotBrain;
  /** Default: the keepers' brain. */
  monkeyBrain?: BotBrain;
}

export interface RoundResult {
  mapId: string;
  keepers: number;
  seed: number;
  outcome: 'caught' | 'timeUp';
  /** From "GO!" to the ending, seconds. */
  survivalS: number;
  dives: number;
  misses: number;
  /** Each miss's closest net gap, meters (the near-miss stat). */
  missGaps: number[];
  /** Mean over chase ticks of the mean pairwise keeper distance, meters. */
  spreadM: number;
  /** Share of chase ticks each keeper was the nearest keeper (sums to 1). */
  nearestShare: number[];
  /** Slides the monkey took (`slideStart` events, BUILD_PLAN §8 CTMR2), head start included. */
  monkeySlides: number;
  /** Slides keepers took, all keepers together. */
  keeperSlides: number;
}

export function runRound(spec: RoundSpec): RoundResult {
  const sim = createSim(spec.map, spec.keepers);
  const n = sim.state.keepers.length;
  const bots = createBotSet(sim, {
    brain: spec.brain,
    monkeyBrain: spec.monkeyBrain,
    keeperSkill: spec.keeperSkill,
    monkeySkill: spec.monkeySkill,
    seed: spec.seed,
  });
  const inputs: Inputs = {
    monkey: { x: 0, z: 0, button: false },
    keepers: Array.from({ length: n }, () => ({ x: 0, z: 0, button: false })),
  };
  const missGaps: number[] = [];
  let monkeySlides = 0;
  let keeperSlides = 0;
  let spreadSum = 0;
  let spreadTicks = 0;
  const headStart = ticks(BALANCE.headStartS);
  // Safety stop well past any possible ending (the sim always ends at time up).
  const limit = headStart + sim.state.roundTicks + 10;
  while (sim.state.simPhase !== 'frozen' && sim.state.tick < limit) {
    if (sim.state.simPhase === 'headStart' && sim.state.tick >= headStart) sim.startChase();
    fillBotInputs(bots, sim.state, inputs);
    for (const e of sim.step(inputs)) {
      // A ledge-blocked miss isn't a near miss (rev 7 answers Q5).
      if (e.type === 'miss' && !e.blocked) missGaps.push(e.netDistance);
      if (e.type === 'slideStart') {
        if (e.body < 0) monkeySlides++;
        else keeperSlides++;
      }
    }
    if (sim.state.simPhase === 'chase' && n > 1) {
      const ks = sim.state.keepers;
      let sum = 0;
      let pairs = 0;
      for (let i = 0; i < n; i++)
        for (let j = i + 1; j < n; j++) {
          sum += dist(ks[i]!.pos, ks[j]!.pos);
          pairs++;
        }
      spreadSum += sum / pairs;
      spreadTicks++;
    }
  }
  const s = sim.state;
  const nearestTotal = s.stats.nearestTicks.reduce((a, b) => a + b, 0) || 1;
  return {
    mapId: spec.map.id,
    keepers: n,
    seed: spec.seed,
    outcome: s.outcome === 'caught' ? 'caught' : 'timeUp',
    survivalS: survivalTicks(s) / BALANCE.tickHz,
    dives: s.keepers.reduce((a, k) => a + k.dives, 0),
    misses: s.keepers.reduce((a, k) => a + k.misses, 0),
    missGaps,
    spreadM: spreadTicks ? spreadSum / spreadTicks : 0,
    nearestShare: s.stats.nearestTicks.map((t) => t / nearestTotal),
    monkeySlides,
    keeperSlides,
  };
}

/** Near-miss buckets (meters, lower bound inclusive); the last is open-ended. */
export const NEAR_MISS_BINS = [0, 0.25, 0.5, 1, 2] as const;

export interface Summary {
  mapId: string;
  keepers: number;
  keeperSkill: number;
  monkeySkill: number;
  rounds: number;
  catchRate: number;
  survivalS: { p25: number; median: number; p75: number };
  /** Count of misses per `NEAR_MISS_BINS` bucket. */
  nearMiss: number[];
  /** Per round. */
  dives: number;
  misses: number;
  /** All dives over all catches (Infinity-free: 0 with no catch). */
  divesPerCatch: number;
  /** Per round: slides by the monkey, by all keepers. */
  monkeySlides: number;
  keeperSlides: number;
  /** Share of rounds the monkey took at least one slide. */
  monkeySlideRounds: number;
  /** Mean pairwise keeper distance through the chase, meters (mean over rounds). */
  spreadM: number;
  /**
   * Nearest-keeper time spread: the mean over rounds of (largest − smallest) share of chase time a
   * keeper was the nearest one. 0 = shared evenly; near 1 = one keeper did all the chasing.
   */
  nearestSpread: number;
}

/** Linear-interpolated quantile of a sorted list. */
export function quantile(sorted: readonly number[], q: number): number {
  if (!sorted.length) return 0;
  const i = (sorted.length - 1) * q;
  const lo = Math.floor(i);
  const hi = Math.ceil(i);
  return sorted[lo]! + (sorted[hi]! - sorted[lo]!) * (i - lo);
}

const mean = (xs: readonly number[]): number =>
  xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0;

export function summarize(
  results: readonly RoundResult[],
  skills: { keeperSkill: number; monkeySkill: number } = { keeperSkill: 0, monkeySkill: 0 },
): Summary {
  const surv = results.map((r) => r.survivalS).sort((a, b) => a - b);
  const nearMiss = NEAR_MISS_BINS.map(() => 0);
  for (const r of results)
    for (const g of r.missGaps) {
      let b = NEAR_MISS_BINS.length - 1;
      while (b > 0 && g < NEAR_MISS_BINS[b]!) b--;
      nearMiss[b]!++;
    }
  const share = (f: (r: RoundResult) => boolean) =>
    results.length ? results.filter(f).length / results.length : 0;
  return {
    mapId: results[0]?.mapId ?? '',
    keepers: results[0]?.keepers ?? 0,
    keeperSkill: skills.keeperSkill,
    monkeySkill: skills.monkeySkill,
    rounds: results.length,
    catchRate: share((r) => r.outcome === 'caught'),
    survivalS: {
      p25: quantile(surv, 0.25),
      median: quantile(surv, 0.5),
      p75: quantile(surv, 0.75),
    },
    nearMiss,
    dives: mean(results.map((r) => r.dives)),
    misses: mean(results.map((r) => r.misses)),
    divesPerCatch: (() => {
      const caught = results.filter((r) => r.outcome === 'caught').length;
      return caught ? results.reduce((a, r) => a + r.dives, 0) / caught : 0;
    })(),
    monkeySlides: mean(results.map((r) => r.monkeySlides)),
    keeperSlides: mean(results.map((r) => r.keeperSlides)),
    monkeySlideRounds: share((r) => r.monkeySlides > 0),
    spreadM: mean(results.map((r) => r.spreadM)),
    nearestSpread: mean(
      results.map((r) =>
        r.nearestShare.length ? Math.max(...r.nearestShare) - Math.min(...r.nearestShare) : 0,
      ),
    ),
  };
}

export interface SuiteOptions {
  /** Maps per keeper count (each map runs at that count). */
  maps: { keepers: number; map: ZooMap }[];
  rounds: number;
  /** Round r of every cell uses seed + r. */
  seed: number;
  keeperSkill: number;
  monkeySkill: number;
  brain?: BotBrain;
  monkeyBrain?: BotBrain;
  /** Called after each cell (progress output). */
  onCell?: (s: Summary) => void;
}

export interface SuiteResult {
  /** `runS`: wall-clock seconds the cell took (the harness script sets it; never compared). */
  cells: { summary: Summary; results: RoundResult[]; runS?: number }[];
}

/**
 * The keeper counts a map is tested at (SPEC §10.5 "test each keeper count on the neighboring ring
 * counts too"): of `keepers`, its own count (`home`) and the counts one either side.
 */
export function neighbourCounts(home: number, keepers: readonly number[]): number[] {
  return keepers.filter((k) => Math.abs(k - home) <= 1);
}

export function runSuite(opts: SuiteOptions): SuiteResult {
  const cells: SuiteResult['cells'] = [];
  for (const { keepers, map } of opts.maps) {
    const results: RoundResult[] = [];
    for (let r = 0; r < opts.rounds; r++)
      results.push(
        runRound({
          map,
          keepers,
          seed: opts.seed + r,
          keeperSkill: opts.keeperSkill,
          monkeySkill: opts.monkeySkill,
          brain: opts.brain ?? 'team',
          monkeyBrain: opts.monkeyBrain,
        }),
      );
    const summary = summarize(results, opts);
    opts.onCell?.(summary);
    cells.push({ summary, results });
  }
  return { cells };
}
