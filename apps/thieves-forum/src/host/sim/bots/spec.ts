// Bot specs for the economy harness (SPEC §12.9, BUILD_PLAN TF17): a skill (0..1) and strategy weights
// over what a bot does when it is free. `grab` (wait at a counter for a window, Ask about included),
// `pickpocket`, `trade` and `toss` (C4: a coin toss to set up a pickpocket on the shopper who claims it,
// SPEC §6.9) are tasks it picks by weight; `tip` and `catch` weigh how often it acts on a theft it
// noticed on the TV. Presets cover the usual play styles; the harness config can mix them.

export type Strategy = 'grab' | 'pickpocket' | 'trade' | 'toss' | 'tip' | 'catch';

export const STRATEGIES: readonly Strategy[] = [
  'grab',
  'pickpocket',
  'trade',
  'toss',
  'tip',
  'catch',
];

export type StrategyWeights = Readonly<Record<Strategy, number>>;

export interface BotSpec {
  /** Preset or custom name; the report groups by it. */
  id: string;
  /** 0 (slow, careless) .. 1 (quick, sharp-eyed). */
  skill: number;
  weights: StrategyWeights;
  /**
   * TF17-fix-5 (SPEC §6.6, §6.8, §11 #51): on a warning it holds on when its bar fills before he turns or
   * looks, else lets go. Unset: it lets go at every warning it sees.
   */
  holdsOn?: boolean;
}

const w = (
  grab: number,
  pickpocket: number,
  trade: number,
  toss: number,
  tip: number,
  catchW: number,
): StrategyWeights => ({ grab, pickpocket, trade, toss, tip, catch: catchW });

/** Play-style presets (weights only; the harness sets each bot's skill). */
export const PRESET_WEIGHTS: Readonly<Record<string, StrategyWeights>> = {
  /** A bit of everything, mostly stealing. */
  balanced: w(3, 2, 2, 1, 1, 1),
  /** Stall thief: counter and back-shelf grabs, some coin-toss pickpockets. */
  thief: w(5, 1, 1, 2, 0, 0),
  /** Pickpocket first. */
  pickpocket: w(1, 5, 1, 0, 0, 0),
  /** Honest trader: buys cheap, sells to NPCs. */
  trader: w(0, 0, 5, 0, 1, 0),
  /** Watches the TV and cashes in on other thieves: tips and in-person catches only. */
  watcher: w(0, 0, 0, 0, 2, 1),
};

/** Bots that steal (any grab, pickpocket or toss weight): the §7 rule's "thief". */
export const steals = (s: StrategyWeights): boolean => s.grab + s.pickpocket + s.toss > 0;

/** Parses `grab=3,pickpocket=2,…` over a base (missing names keep the base's weight). */
export function parseWeights(text: string, base: StrategyWeights): StrategyWeights {
  const out: Record<Strategy, number> = { ...base };
  for (const part of text.split(',')) {
    const [k, v] = part.split('=');
    const name = k?.trim() as Strategy;
    const n = Number(v);
    if (!STRATEGIES.includes(name) || !Number.isFinite(n) || n < 0)
      throw new Error(`bad strategy weight "${part}"`);
    out[name] = n;
  }
  return out;
}
