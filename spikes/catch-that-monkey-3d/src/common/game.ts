// One round of the spike: layout from the seed, the sim, the bots and the fixed-step loop
// (game-kit). Each tick it keeps the previous and current snapshots; rendering interpolates them.
import { catchUpSteps, createFixedStep } from '@pcg/game-kit';
import { BALANCE } from '../sim/balance';
import { createBots, type BotScript } from '../sim/bots';
import { generateLayout } from '../sim/layout';
import type { Layout, ZooMap } from '../sim/map';
import { createSim, IDLE, snapshot, type Inputs, type Sim, type SimState } from '../sim/sim';

export interface GameOptions {
  map: ZooMap;
  seed: number;
  keepers: number;
  script: BotScript;
  humanMonkey: boolean;
  humanKeepers: number[];
  roundS?: number;
}

export interface Game {
  readonly sim: Sim;
  readonly layout: Layout;
  prev: SimState;
  cur: SimState;
  /** Runs the owed ticks for `elapsedMs`; `human` writes the people's input state. Returns alpha. */
  frame(elapsedMs: number, human: (inputs: Inputs) => void): number;
}

const STEP_MS = 1000 / BALANCE.tickHz;

export function createGame(
  opts: GameOptions,
  layout: Layout = generateLayout(opts.map, opts.seed),
): Game {
  const sim = createSim(opts.map, layout, opts.keepers, { roundS: opts.roundS });
  const bots = createBots(sim, {
    script: opts.script,
    humanMonkey: opts.humanMonkey,
    humanKeepers: opts.humanKeepers,
  });
  const loop = createFixedStep({ stepMs: STEP_MS, maxSteps: catchUpSteps(250, STEP_MS) });
  const game: Game = {
    sim,
    layout,
    prev: snapshot(sim.state),
    cur: snapshot(sim.state),
    frame(elapsedMs, human) {
      const { alpha } = loop.advance(Math.min(elapsedMs, 250), () => {
        const inputs: Inputs = { monkey: IDLE, keepers: sim.state.keepers.map(() => IDLE) };
        human(inputs);
        bots.fill(inputs);
        sim.step(inputs);
        game.prev = game.cur;
        game.cur = snapshot(sim.state);
      });
      return alpha;
    },
  };
  return game;
}

/** Seconds left on the round clock. */
export function timeLeft(s: SimState, roundS: number = BALANCE.roundS): number {
  const t = s.phase === 'chase' ? s.tick : s.endTick;
  return Math.max(0, roundS - t / BALANCE.tickHz);
}

export function formatClock(seconds: number): string {
  const s = Math.ceil(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
