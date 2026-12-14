// Bots as input sources (BUILD_PLAN CTM7; SPEC §12.3 `InputSource`, §12.12 #9 "bots only behind
// ?bots= and in the harness"): the keeper team brain and the monkey brain over one shared view of
// the round's zoo, at a skill from 0 to 1, seeded. `legacy` is the spike's bots, kept as the
// baseline the team brain's spread is measured against.
import type { Sim, SimState, StickInput, Inputs, InputSource } from '../sim/types';
import { createKeeperTeam, type KeeperTeam } from './keepers';
import { createLegacyBots } from './legacy';
import { createMonkeyBrain } from './monkey';
import { skillOf } from './skill';
import { createBotWorld } from './world';

export type BotBrain = 'team' | 'legacy';

export interface BotSetOptions {
  /** The keepers' brain (default `team`). */
  brain?: BotBrain;
  /** The monkey's brain (default: the keepers'). */
  monkeyBrain?: BotBrain;
  /** 0–1 (default 0.7). */
  keeperSkill?: number;
  /** 0–1 (default 0.7). */
  monkeySkill?: number;
  /** RNG seed (default: the layout's). */
  seed?: number;
  /** The monkey is a person: no bot for it. */
  humanMonkey?: boolean;
  /** Keeper indexes people drive. */
  humanKeepers?: readonly number[];
}

export interface BotSet {
  monkey: InputSource | null;
  /** Per keeper (sim index); null where a person drives. */
  keepers: (InputSource | null)[];
  /** The keeper team brain (null for `legacy` keepers), for roles in tests and overlays. */
  team: KeeperTeam | null;
}

export const DEFAULT_BOT_SKILL = 0.7;

export function createBotSet(sim: Sim, opts: BotSetOptions = {}): BotSet {
  const n = sim.state.keepers.length;
  const humanKeepers = opts.humanKeepers ?? [];
  const keeperBrain = opts.brain ?? 'team';
  const monkeyBrain = opts.monkeyBrain ?? keeperBrain;
  const seed = opts.seed ?? sim.layout.seed;

  let legacy: ((state: Readonly<SimState>) => Inputs) | null = null;
  if (keeperBrain === 'legacy' || monkeyBrain === 'legacy') {
    const bots = createLegacyBots(sim, {
      script: 'play',
      humanMonkey: !!opts.humanMonkey || monkeyBrain !== 'legacy',
      humanKeepers:
        keeperBrain === 'legacy' ? humanKeepers : Array.from({ length: n }, (_, i) => i),
    });
    // The spike's bots fill one tick's inputs at once; split them into sources.
    let tick = -1;
    const inputs: Inputs = { monkey: idle(), keepers: Array.from({ length: n }, idle) };
    legacy = (state) => {
      if (state.tick !== tick) {
        tick = state.tick;
        bots.fill(inputs);
      }
      return inputs;
    };
  }
  const world =
    keeperBrain === 'team' || monkeyBrain === 'team' ? createBotWorld(sim.map, sim.layout) : null;

  let monkey: InputSource | null = null;
  if (!opts.humanMonkey)
    monkey =
      monkeyBrain === 'legacy'
        ? { kind: 'bot', read: (s) => ({ ...legacy!(s).monkey }) }
        : createMonkeyBrain(world!, {
            skill: skillOf(opts.monkeySkill ?? DEFAULT_BOT_SKILL),
            seed,
          });

  if (keeperBrain === 'legacy')
    return {
      monkey,
      keepers: Array.from({ length: n }, (_, i) =>
        humanKeepers.includes(i)
          ? null
          : { kind: 'bot', read: (s) => ({ ...legacy!(s).keepers[i]! }) },
      ),
      team: null,
    };
  const team = createKeeperTeam(world!, n, {
    skill: skillOf(opts.keeperSkill ?? DEFAULT_BOT_SKILL),
    seed,
    humanKeepers,
  });
  return { monkey, keepers: team.sources, team };
}

/** Fills `inputs` for every bot-driven body from the current state (people's slots untouched). */
export function fillBotInputs(set: BotSet, state: Readonly<SimState>, inputs: Inputs): void {
  if (set.monkey) inputs.monkey = set.monkey.read(state);
  set.keepers.forEach((src, i) => {
    if (src) inputs.keepers[i] = src.read(state);
  });
}

function idle(): StickInput {
  return { x: 0, z: 0, button: false };
}

export { skillOf, type Skill } from './skill';
export type { KeeperRole, KeeperTeam } from './keepers';
