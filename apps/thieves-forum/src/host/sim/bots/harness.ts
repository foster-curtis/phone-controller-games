// Economy harness (SPEC §12.9, BUILD_PLAN TF17): seeded bots play whole matches headless. Each round is
// a real sim (`createSim`) with a real ledger attached the way the host wiring does it (TF12), the
// match's open stalls (§6.3) and starting guards (§6.12); bots act only through `PlayerInput` and
// `SimCommand`s. The harness reads the step's events (phone and tv) to book every coin by action and
// every catch by catcher, and samples activations and guards over time. Pure and deterministic: the
// same config gives the same `HarnessRun` (no clock, all randomness from seeded streams).
import { rngStream } from '@pcg/game-kit';
import { CONTENT } from '../../../content';
import type { Content, ItemId } from '../../../content/types';
import { pickOpenStalls } from '../../match/openStalls';
import { attachLedger } from '../catches';
import { startingGuards } from '../guards';
import { createLedger, roundHauls } from '../ledger';
import { THEFT_HOOKS } from '../stalls';
import type {
  ActivationCause,
  EntityId,
  PlayerId,
  PlayerInput,
  RoundStart,
  SimCommand,
} from '../types';
import { STEP_MS } from '../types';
import { createSim } from '../world';
import { createBotPolicy } from './brain';
import type { BotSpec } from './spec';
import type { BotPolicy } from './types';

/** Where a player's coins came from or went (SPEC §6.4 sources and sinks). */
export const ACTIONS = [
  'grab', // stall grabs, at the item's full value
  'pickpocket', // takes
  'trade', // sale price − item value (a purchase is value for value)
  'toss', // coin tosses
  'tip', // tipper's cuts − fees
  'catch', // in-person pots − wrong-grab penalties
  'caught', // pots lost
  'robbed', // taken by other players' pickpockets
  'other', // haul not explained by the above (a grab handed back inside the catch grace)
] as const;
export type Action = (typeof ACTIONS)[number];

/** Who stopped a steal or caught a thief (SPEC §6.13 payout table). */
export const CATCHERS = [
  'merchant', // merchant glance at his counter (alert)
  'npc', // NPC victim glance (alert)
  'player', // in-person Catch!
  'guardTip', // a landed tip-off
  'guardSpot', // a guard's own spot, then the chase
  'guardAlert', // a chase after a merchant's or NPC's shout
] as const;
export type Catcher = (typeof CATCHERS)[number];

export interface HarnessConfig {
  players: number;
  /** Match seeds; one match per seed. */
  seeds: readonly number[];
  rounds: number;
  /** Bot specs cycled over the player slots (player i gets `bots[i % bots.length]`). */
  bots: readonly BotSpec[];
  /** Round length override, ms (tests); default `balance.match.roundMs`. */
  roundMs?: number;
  /** Time-series sample interval, ms of play. */
  sampleMs?: number;
}

export interface PlayerRound {
  seed: number;
  round: number;
  player: PlayerId;
  bot: string;
  skill: number;
  haul: number;
  money: Record<Action, number>;
  /** Steal holds started and how they ended. */
  holds: Record<'grab' | 'pickpocket', { started: number; complete: number; caught: number }>;
  tips: { sent: number; landed: number; fees: number; cuts: number };
  grabs: { right: number; wrong: number };
  timesCaught: number;
}

export interface RoundStats {
  seed: number;
  round: number;
  guardsAtStart: number;
  /** Steal holds started by players. */
  attempts: number;
  catches: Record<Catcher, number>;
  chases: Record<'spot' | 'alert', { started: number; escaped: number; caught: number }>;
  /** Every `sampleMs` of play: [seconds, activations so far, guards on the map]. */
  series: [number, number, number][];
}

export interface HarnessRun {
  config: {
    players: number;
    seeds: number[];
    rounds: number;
    bots: BotSpec[];
    roundMs: number;
    sampleMs: number;
  };
  players: PlayerRound[];
  rounds: RoundStats[];
}

const zeroMoney = (): Record<Action, number> =>
  Object.fromEntries(ACTIONS.map((a) => [a, 0])) as Record<Action, number>;
const zeroCatches = (): Record<Catcher, number> =>
  Object.fromEntries(CATCHERS.map((a) => [a, 0])) as Record<Catcher, number>;

/** One round with bots on every player slot. */
function runRound(
  content: Content,
  start: RoundStart,
  matchSeed: number,
  specs: readonly BotSpec[],
  policies: readonly BotPolicy[],
  sampleMs: number,
): { players: PlayerRound[]; stats: RoundStats } {
  const b = content.balance;
  const sim = createSim(start, content);
  const ledger = createLedger(b.match.packCapacity);
  for (const p of start.players) ledger.open(p.side, b.match.startPurse);
  attachLedger(sim.world, ledger);
  THEFT_HOOKS.ledger = ledger;
  const w = sim.world;
  const value = (item: ItemId) => content.items.find((i) => i.id === item)?.value ?? 0;
  const rows = new Map<PlayerId, PlayerRound>();
  start.players.forEach((p, i) => {
    const spec = specs[i % specs.length]!;
    rows.set(p.id, {
      seed: matchSeed,
      round: start.round,
      player: p.id,
      bot: spec.id,
      skill: spec.skill,
      haul: 0,
      money: zeroMoney(),
      holds: {
        grab: { started: 0, complete: 0, caught: 0 },
        pickpocket: { started: 0, complete: 0, caught: 0 },
      },
      tips: { sent: 0, landed: 0, fees: 0, cuts: 0 },
      grabs: { right: 0, wrong: 0 },
      timesCaught: 0,
    });
  });
  const stats: RoundStats = {
    seed: matchSeed,
    round: start.round,
    guardsAtStart: start.guards,
    attempts: 0,
    catches: zeroCatches(),
    chases: {
      spot: { started: 0, escaped: 0, caught: 0 },
      alert: { started: 0, escaped: 0, caught: 0 },
    },
    series: [],
  };
  const rngs = start.players.map((p) => rngStream(start.seed, `bot:${p.id}`));
  const holdKind = new Map<number, 'grab' | 'pickpocket'>();
  const merchantIds = () => new Set(w.merchants.map((m) => m.id));
  /** The last activation cause seen per thief: what a chase is booked under. */
  const cause = new Map<EntityId, ActivationCause>();
  const open = new Map<EntityId, 'spot' | 'alert'>();
  let playStart = -1;
  const sampleTicks = Math.round(sampleMs / STEP_MS);
  let nextSample = sampleTicks;
  try {
    // Safety cap: the opening plus the round plus a minute.
    const cap = Math.round((b.match.openingMs + b.match.roundMs + 60_000) / STEP_MS);
    for (let n = 0; n < cap && (w.phase === 'opening' || w.phase === 'play'); n++) {
      const inputs = new Map<PlayerId, PlayerInput>();
      const commands: SimCommand[] = [];
      start.players.forEach((p, i) => {
        const d = policies[i]!.decide(w, p.id, rngs[i]!);
        inputs.set(p.id, d.input);
        commands.push(...d.commands);
      });
      const before = new Map(w.guards.map((g) => [g.id, g.mode]));
      sim.step(inputs, commands);
      const merchants = merchantIds();
      const guardIds = new Set(w.guards.map((g) => g.id));
      for (const e of sim.events()) {
        if (e.ch === 'phone') {
          const r = rows.get(e.player);
          if (!r) continue;
          switch (e.e) {
            case 'holdStart':
              holdKind.set(e.hold, e.kind);
              r.holds[e.kind].started++;
              stats.attempts++;
              break;
            case 'holdEnd': {
              const k = holdKind.get(e.hold);
              if (k && e.result === 'complete') r.holds[k].complete++;
              if (k && e.result === 'caught') r.holds[k].caught++;
              break;
            }
            case 'grabbed':
              r.money.grab += e.value;
              break;
            case 'pickpocketed':
              r.money.pickpocket += e.amount;
              break;
            case 'robbed':
              r.money.robbed -= e.amount;
              break;
            case 'sold':
              r.money.trade += e.price - value(e.item);
              break;
            case 'tossed':
              r.money.toss -= e.cost;
              break;
            case 'tipPaid':
              r.money.tip -= e.fee;
              r.tips.fees += e.fee;
              r.tips.sent++;
              if (e.landed) r.tips.landed++;
              break;
            case 'tipPayout':
              r.money.tip += e.amount;
              r.tips.cuts += e.amount;
              break;
            case 'rightGrab':
              r.money.catch += e.pot;
              r.grabs.right++;
              break;
            case 'wrongGrab':
              r.money.catch -= e.penalty;
              r.grabs.wrong++;
              break;
            case 'caught':
              r.money.caught -= e.pot;
              r.timesCaught++;
              break;
            default:
              break;
          }
          continue;
        }
        switch (e.e) {
          case 'shout':
            if (merchants.has(e.by)) {
              stats.catches.merchant++;
              cause.set(e.at, 'merchantCall');
            } else {
              stats.catches.npc++;
              cause.set(e.at, 'npcAlert');
            }
            break;
          case 'guardSpot':
            cause.set(e.at, 'spot');
            break;
          case 'grabAttempt':
            if (e.right) stats.catches.player++;
            break;
          case 'caught': {
            if (!guardIds.has(e.to)) break;
            const m = before.get(e.to);
            if (m?.k === 'collect') stats.catches.guardTip++;
            else if (cause.get(e.thief) === 'spot') stats.catches.guardSpot++;
            else stats.catches.guardAlert++;
            break;
          }
          default:
            break;
        }
      }
      // Chases: open when a guard first chases a thief, closed when none does (SPEC §6.12).
      const chased = new Set<EntityId>();
      for (const g of w.guards) if (g.mode.k === 'chase') chased.add(g.mode.thief);
      for (const t of [...chased].sort((x, y) => x - y))
        if (!open.has(t)) {
          const kind = cause.get(t) === 'spot' ? 'spot' : 'alert';
          open.set(t, kind);
          stats.chases[kind].started++;
        }
      for (const [t, kind] of [...open]) {
        if (chased.has(t)) continue;
        open.delete(t);
        const a = w.characters.find((c) => c.id === t)?.activity.k;
        if (a === 'caught' || a === 'marched' || a === 'stocks') stats.chases[kind].caught++;
        else stats.chases[kind].escaped++;
      }
      if (w.phase === 'play') {
        if (playStart < 0) playStart = w.tick;
        if (w.tick - playStart >= nextSample) {
          stats.series.push([
            Math.round(((w.tick - playStart) * STEP_MS) / 1000),
            w.activations,
            w.guards.length,
          ]);
          nextSample += sampleTicks;
        }
      }
    }
  } finally {
    THEFT_HOOKS.ledger = null;
  }
  for (const h of roundHauls(ledger)) {
    const r = rows.get(h.side.id);
    if (!r) continue;
    r.haul = h.haul;
    const booked = ACTIONS.reduce((s, a) => s + r.money[a], 0);
    r.money.other += h.haul - booked;
  }
  return { players: [...rows.values()], stats };
}

/** Plays `config.seeds.length` matches of `config.rounds` rounds each. */
export function runHarness(config: HarnessConfig, base: Content = CONTENT): HarnessRun {
  const roundMs = config.roundMs ?? base.balance.match.roundMs;
  const sampleMs = config.sampleMs ?? 15_000;
  const content: Content =
    roundMs === base.balance.match.roundMs
      ? base
      : { ...base, balance: { ...base.balance, match: { ...base.balance.match, roundMs } } };
  const b = content.balance;
  const specs = config.bots;
  if (specs.length === 0) throw new Error('runHarness: no bot specs');
  const policies = Array.from({ length: config.players }, (_, i) =>
    createBotPolicy(specs[i % specs.length]!, content),
  );
  const ids = Array.from({ length: config.players }, (_, i) => `bot${i + 1}`);
  const players: PlayerRound[] = [];
  const rounds: RoundStats[] = [];
  for (const seed of config.seeds) {
    const open = pickOpenStalls(seed, config.players, content.layout, b);
    const seeds = rngStream(seed, 'economy:rounds');
    for (let round = 1; round <= config.rounds; round++) {
      const start: RoundStart = {
        seed: seeds.int(1, 0x7ffffffe),
        round,
        players: ids.map((id) => ({ id, side: { kind: 'player' as const, id } })),
        openStalls: open,
        guards: startingGuards(config.players, Math.min(round, 3), b),
      };
      const r = runRound(content, start, seed, specs, policies, sampleMs);
      players.push(...r.players);
      rounds.push(r.stats);
    }
  }
  return {
    config: {
      players: config.players,
      seeds: [...config.seeds],
      rounds: config.rounds,
      bots: specs.map((s) => ({ ...s, weights: { ...s.weights } })),
      roundMs,
      sampleMs,
    },
    players,
    rounds,
  };
}
