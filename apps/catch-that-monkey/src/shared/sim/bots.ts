// Bots for the debug pages (BUILD_PLAN CTM7; SPEC §12.11 `?bots=`, §12.12 #9): `createBots` fills
// every bot-driven body's input each tick. `play` runs the CTM7 brains (src/shared/bots/: keeper
// team pincer, looping monkey); `bench` (and `brain: 'legacy'`) runs the spike's bots, kept in
// src/shared/bots/legacy.ts. The pages call `fill` before each step.
import { createBotSet, fillBotInputs, type BotBrain } from '../bots';
import { BENCH, BOT_HEAD_START_S, createLegacyBots, type BotScript } from '../bots/legacy';
import type { Inputs, Sim } from './types';

export { BENCH, BOT_HEAD_START_S, type BotScript };

export interface BotOptions {
  script: BotScript;
  /** The monkey is a person (no bot input for it). */
  humanMonkey: boolean;
  /** Keeper indexes driven by a person. */
  humanKeepers: readonly number[];
  /** `play` only: the brain (default `team`). */
  brain?: BotBrain;
  /** `play` only: 0–1 skill for keepers and monkey (default 0.7). */
  skill?: number;
  /** RNG seed for the bots (default 0; the round's layout seed carried it before CTMR0). */
  seed?: number;
}

export interface Bots {
  /** Fills `inputs` for every bot-driven actor, from the sim's current state. */
  fill(inputs: Inputs): void;
}

export function createBots(sim: Sim, opts: BotOptions): Bots {
  if (opts.script === 'bench') return createLegacyBots(sim, opts);
  const set = createBotSet(sim, {
    brain: opts.brain ?? 'team',
    keeperSkill: opts.skill,
    monkeySkill: opts.skill,
    humanMonkey: opts.humanMonkey,
    humanKeepers: opts.humanKeepers,
    seed: opts.seed,
  });
  return { fill: (inputs) => fillBotInputs(set, sim.state, inputs) };
}
