// Economy harness (SPEC §12.9, BUILD_PLAN TF17): seeded bots play whole matches headless. Each round is
// a real sim (`createSim`) with a real ledger attached the way the host wiring does it (TF12), the
// match's open stalls (§6.3) and starting guards (§6.12); bots act only through `PlayerInput` and
// `SimCommand`s. The harness reads the step's events (phone and tv) to book every coin by action and
// every catch by catcher, and samples activations and guards over time. TF17-fix-1 (C4, SPEC §6
// risk/reward principle, §11 #45): every attempt is also booked by earning method (the window a grab
// started in, the kind of pickpocket victim, tip-offs, Catch!, coin pick-ups, legal sales) with its
// outcome and coins, read from the world just before the step that starts each hold (TF17-fix-2: the
// Ask about window replaces the retired safe grab, SPEC §11 #47). TF17-fix-4 and TF17-fix-5 (C5 and its
// follow-up, §11 #49, #51, #52): catches with and without a warning, the wind-ups the TV shows, and who
// was at the counter when a merchant set off on a trip. Pure and
// deterministic: the same config gives the same `HarnessRun` (no clock, all randomness from seeded
// streams).
import { rngStream } from '@pcg/game-kit';
import { CONTENT } from '../../../content';
import type { Content, ItemId } from '../../../content/types';
import { pickOpenStalls } from '../../match/openStalls';
import { attachLedger } from '../catches';
import { startingGuards } from '../guards';
import { pickableCoin } from '../distractions';
import { createLedger, roundHauls } from '../ledger';
import { attending, browsingStall, inFrontArc, notYetSeen, servingOther } from '../merchants';
import { THEFT_HOOKS } from '../stalls';
import type {
  ActivationCause,
  Character,
  EntityId,
  HoldTarget,
  PlayerId,
  PlayerInput,
  RoundStart,
  SimCommand,
  World,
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
  'pickUp', // coins picked up off the ground (TF17-fix-1)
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

/**
 * Earning methods (TF17-fix-1, SPEC §6 principle): a stall grab by the window it started in (the
 * merchant serving another customer, his back turned at the shelf, not facing the thief, out for a
 * commotion, a restock trip or called away, or facing the thief: a misread), the Ask about window (a
 * counter grab started while he fetches an Ask about item, his back turned, by the asker or anyone else
 * at his counter; TF17-fix-2, SPEC §11 #47), a pickpocket by its victim, tip-offs, in-person Catch!,
 * coin pick-ups and legal sales.
 */
export const METHODS = [
  'counter:serving',
  'counter:backTurned',
  'counter:notFacing',
  'counter:commotion',
  'counter:restock',
  'counter:calledAway',
  'counter:faced',
  'shelf:serving',
  'shelf:commotion',
  'shelf:restock',
  'shelf:calledAway',
  'askWindow',
  'pocket:walking',
  'pocket:standing',
  'pocket:coin',
  'pocket:player',
  'tip',
  'catch',
  'pickUp',
  'legal',
] as const;
export type Method = (typeof METHODS)[number];

/** One method's attempts and outcomes; `gained` from successes, `lost` from fees, penalties, pots. */
export interface MethodTally {
  attempts: number;
  success: number;
  /** Caught on the spot (merchant or NPC sight, glance, bystander). */
  caught: number;
  gained: number;
  lost: number;
}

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
  /** TF17-fix-1: by earning method. */
  methods: Record<Method, MethodTally>;
  /** TF17-fix-3: what the pickpocket and Catch! rows are made of. */
  detail: RoundDetail;
}

/** TF17-fix-3: a breakdown of pickpocketing and Catch! for the report. */
export interface RoundDetail {
  /** Pickpocket takes by victim: count and coins. */
  takes: { npc: number; npcCoins: number; player: number; playerCoins: number };
  /**
   * Pots lost while a pickpocket was the thief's latest steal (booked to it): count and coins, and
   * `proRata`, the part of those coins in proportion to what pickpocketing had brought in that round
   * (pickpocket takes ÷ all steal takings so far), the rest being grab loot and purse.
   */
  pocketPots: { n: number; coins: number; proRata: number };
  /**
   * Catch! by what it touched (SPEC §6.13: the nearest character in reach in front, right when it is
   * mid-steal or within the 300 ms grace): `right`; `late`, a player whose steal hold had ended in the
   * last 5 s (`lateMs` summed from its end); `innocent`, a player with no steal in that time; `npc`, a
   * shopper (in the way, or a wrong suspicion).
   */
  catches: { right: number; late: number; innocent: number; npc: number; lateMs: number };
  /** TF17-fix-4, TF17-fix-5: holds caught, by the warning they had. */
  spotted: Record<'grab' | 'pickpocket', Record<Spot, number>>;
}

/**
 * What a caught hold had to go on (TF17-fix-5, SPEC §6.6, §6.8, §11 #51): `warned`, its catcher gave a
 * wind-up while it ran; `spent`, the merchant's warning before that turn (or the glance or shout that
 * stood for it) had ended shortly before the grab began; `coin`, a victim that turned to a coin it was picking up (it never glances
 * then); `unwarned`, any other shout; `other`, a guard or a player took the thief mid-hold.
 */
export const SPOTS = ['warned', 'spent', 'coin', 'unwarned', 'other'] as const;
export type Spot = (typeof SPOTS)[number];
/** `spent`: a grab begun at most this long after the merchant's warning, ms. */
const SPENT_MS = 8000;

/**
 * Wind-ups on the TV (TF17-fix-5): a merchant's glance at a customer, his glance back at his stall
 * while out, his warning before he turns (at his counter or shelf; on a trip out); a shopper's glance
 * at a pickpocket, its warning before it turns to one, a bystander's.
 */
export const WINDUPS = [
  'glance',
  'glanceBack',
  'turn',
  'turnTrip',
  'shopperGlance',
  'shopperTurn',
  'bystander',
] as const;
export type Windup = (typeof WINDUPS)[number];

/** Merchant trips the report counts (SPEC §6.6). */
export const TRIPS = ['restock', 'commotion'] as const;
export type Trip = (typeof TRIPS)[number];

/** One kind of trip, whether or not a thief was there. */
export interface TripTally {
  trips: number;
  /** Trips he set off on with a player at his counter. */
  withPlayer: number;
}

export interface RoundStats {
  seed: number;
  round: number;
  guardsAtStart: number;
  /** Steal holds started by players. */
  attempts: number;
  catches: Record<Catcher, number>;
  chases: Record<'spot' | 'alert', { started: number; escaped: number; caught: number }>;
  /** TF17-fix-5: wind-ups shown on the TV. */
  windups: Record<Windup, number>;
  trips: Record<Trip, TripTally>;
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
const zeroMethods = (): Record<Method, MethodTally> =>
  Object.fromEntries(
    METHODS.map((m) => [m, { attempts: 0, success: 0, caught: 0, gained: 0, lost: 0 }]),
  ) as Record<Method, MethodTally>;

/**
 * The method a hold on `target` by `actor` starts as, read from the world as the TV shows it just
 * before the step that starts it (SPEC §6.6–§6.9).
 */
export function methodOf(w: World, actor: Character, target: HoldTarget, content: Content): Method {
  if (target.k === 'pocket') {
    const v = w.characters.find((c) => c.id === target.victim);
    if (!v || v.control.k !== 'npc') return 'pocket:player';
    if (
      v.npc.state === 'pickingUp' ||
      v.npc.state === 'chasingCoin' ||
      v.activity.k === 'pickingUp'
    )
      return 'pocket:coin';
    return Math.hypot(v.vx, v.vy) > 0.3 ? 'pocket:walking' : 'pocket:standing';
  }
  const m = w.merchants.find((x) => x.stall === target.stall);
  if (!m) return target.fromShelf ? 'shelf:calledAway' : 'counter:notFacing';
  const t = m.desk?.task;
  const reason = m.spot !== 'away' ? null : t?.k === 'away' ? t.reason : 'call';
  const away =
    reason === 'commotion' ? 'commotion' : reason === 'restock' ? 'restock' : 'calledAway';
  // Ask about window (§11 #47): his back turned on the fetch, before he turns back to the counter.
  if (!target.fromShelf && t?.k === 'fetch' && t.phase === 'get' && t.until !== undefined)
    return 'askWindow';
  const serving = servingOther(m, actor.id);
  if (target.fromShelf) return serving ? 'shelf:serving' : `shelf:${away}`;
  if (serving) return 'counter:serving';
  const arc = content.balance.merchants.frontArcDeg;
  // Facing the thief but still to warn him (out on a trip, §11 #51) he doesn't see him: not a misread.
  const faces = attending(m) === actor.id || inFrontArc(m, actor.x, actor.y, arc);
  if (faces && !notYetSeen(m, actor.id)) return 'counter:faced';
  if (reason !== null) return `counter:${away}`;
  return m.spot === 'shelf' ? 'counter:backTurned' : 'counter:notFacing';
}

const zeroCatches = (): Record<Catcher, number> =>
  Object.fromEntries(CATCHERS.map((a) => [a, 0])) as Record<Catcher, number>;

const zeroSpots = (): Record<Spot, number> =>
  Object.fromEntries(SPOTS.map((k) => [k, 0])) as Record<Spot, number>;

/** Counts every merchant's restock trips and commotions (read only; it changes nothing in the sim). */
function tripProbe(tallies: Record<Trip, TripTally>) {
  const live = new Map<EntityId, Trip>();
  return (w: World): void => {
    for (const m of w.merchants) {
      const t = m.desk?.task;
      const kind = t?.k === 'away' ? TRIPS.find((x) => x === t.reason) : undefined;
      if (kind === live.get(m.id)) continue;
      if (!kind) {
        live.delete(m.id);
        continue;
      }
      live.set(m.id, kind);
      tallies[kind].trips++;
      if (w.characters.some((c) => c.control.k === 'player' && browsingStall(w, c.id) === m.stall))
        tallies[kind].withPlayer++;
    }
  };
}

/**
 * Watches the wind-ups (read only): counts them as the TV shows them, and says for a hold caught by a
 * shout whether its catcher gave one while it ran (`RoundDetail.spotted`; SPEC §6.6, §6.8, §11 #51).
 */
function warningProbe(windups: Record<Windup, number>) {
  /** Per hold: who had a wind-up or look on that threatened it, on any step while it ran. */
  const during = new Map<number, Set<EntityId>>();
  /** Per merchant: the last tick a turn was waiting on his wind-up (or on the glance or shout in its place). */
  const lastTurn = new Map<EntityId, number>();
  const start = new Map<number, number>();
  let glancing = new Set<EntityId>();
  const turnWarning = (m: World['merchants'][number]): boolean =>
    m.glance?.stage === 'windup' && m.glance.at === null && m.desk?.turn?.until === m.glance.until;
  return {
    /** Call just before a step. */
    before(w: World): void {
      glancing = new Set();
      for (const m of w.merchants) {
        if (m.glance) glancing.add(m.id);
        if (m.desk?.turn) lastTurn.set(m.id, w.tick);
      }
      for (const c of w.characters) if (c.npc.glance) glancing.add(c.id);
      for (const h of w.holds) {
        const t = h.target;
        start.set(h.id, h.startTick);
        let who = during.get(h.id);
        if (!who) during.set(h.id, (who = new Set()));
        if (t.k === 'item') {
          const m = w.merchants.find((x) => x.stall === t.stall);
          if (m?.glance) who.add(m.id);
          continue;
        }
        for (const c of w.characters)
          if (c.npc.glance && (c.npc.glance.at === h.actor || c.id === t.victim)) who.add(c.id);
      }
    },
    /** Call after the step, for each wind-up event. */
    windup(w: World, by: EntityId): void {
      const m = w.merchants.find((x) => x.id === by);
      if (m) {
        const out = m.desk?.task.k === 'away';
        if (turnWarning(m)) windups[out ? 'turnTrip' : 'turn']++;
        else windups[out ? 'glanceBack' : 'glance']++;
        return;
      }
      const hold = w.characters.find((c) => c.id === by)?.npc.glance?.hold;
      const t = w.holds.find((h) => h.id === hold)?.target;
      if (t?.k !== 'pocket') windups.shopperGlance++;
      else windups[t.victim === by ? 'shopperTurn' : 'bystander']++;
    },
    /** How hold `id` was caught, by the shout of `by`. */
    how(w: World, id: number, by: EntityId): Spot {
      const began = start.get(id);
      // A hold that began on the very step it was caught never showed in `before`.
      if (during.get(id)?.has(by) || (began === undefined && glancing.has(by))) return 'warned';
      const turned = lastTurn.get(by);
      const from = began ?? w.tick;
      if (turned !== undefined && (from - turned) * STEP_MS <= SPENT_MS) return 'spent';
      const npc = w.characters.find((c) => c.id === by);
      return npc?.npc.state === 'pickingUp' ? 'coin' : 'unwarned';
    },
  };
}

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
      methods: zeroMethods(),
      detail: {
        takes: { npc: 0, npcCoins: 0, player: 0, playerCoins: 0 },
        pocketPots: { n: 0, coins: 0, proRata: 0 },
        catches: { right: 0, late: 0, innocent: 0, npc: 0, lateMs: 0 },
        spotted: { grab: zeroSpots(), pickpocket: zeroSpots() },
      },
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
    windups: Object.fromEntries(WINDUPS.map((k) => [k, 0])) as Record<Windup, number>,
    trips: {
      restock: { trips: 0, withPlayer: 0 },
      commotion: { trips: 0, withPlayer: 0 },
    },
    series: [],
  };
  const probe = tripProbe(stats.trips);
  const warnings = warningProbe(stats.windups);
  const rngs = start.players.map((p) => rngStream(start.seed, `bot:${p.id}`));
  const holdKind = new Map<number, 'grab' | 'pickpocket'>();
  /** Per player: the method its next hold starts as, and the method of its latest steal. */
  const armed = new Map<PlayerId, Method>();
  const lastSteal = new Map<PlayerId, Method>();
  const holdMethod = new Map<number, Method>();
  /** TF17-fix-3: per player, its latest steal hold's start and end ticks (end −1 while live). */
  const stealSpan = new Map<PlayerId, { start: number; end: number }>();
  const playerAt = (id: EntityId): PlayerId | null => {
    const c = w.characters.find((x) => x.id === id);
    return c && c.control.k !== 'npc' ? c.control.playerId : null;
  };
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
      // What each pending arm would start as, read before the step that starts it.
      armed.clear();
      for (const a of w.holdMachine?.arms ?? []) {
        const c = w.characters.find((x) => x.id === a.actor);
        if (c && c.control.k === 'player')
          armed.set(c.control.playerId, methodOf(w, c, a.target, content));
      }
      for (const cmd of commands) {
        if (cmd.k !== 'pickUp') continue;
        const c = w.characters.find(
          (x) => x.control.k === 'player' && x.control.playerId === cmd.player,
        );
        if (c && pickableCoin(w, c, content)) rows.get(cmd.player)!.methods.pickUp.attempts++;
      }
      const before = new Map(w.guards.map((g) => [g.id, g.mode]));
      warnings.before(w);
      sim.step(inputs, commands);
      probe(w);
      /** Thief → who shouted at him this step. */
      const shoutedAt = new Map<EntityId, EntityId>();
      for (const e of sim.events()) {
        if (e.ch !== 'tv') continue;
        if (e.e === 'shout') shoutedAt.set(e.at, e.by);
        if (e.e === 'glanceWindup') warnings.windup(w, e.by);
      }
      const merchants = merchantIds();
      const guardIds = new Set(w.guards.map((g) => g.id));
      for (const e of sim.events()) {
        if (e.ch === 'phone') {
          const r = rows.get(e.player);
          if (!r) continue;
          switch (e.e) {
            case 'holdStart': {
              holdKind.set(e.hold, e.kind);
              r.holds[e.kind].started++;
              stats.attempts++;
              const fallback: Method = e.kind === 'grab' ? 'counter:notFacing' : 'pocket:standing';
              const method: Method = armed.get(e.player) ?? fallback;
              holdMethod.set(e.hold, method);
              lastSteal.set(e.player, method);
              r.methods[method].attempts++;
              stealSpan.set(e.player, { start: w.tick, end: -1 });
              break;
            }
            case 'holdEnd': {
              const k = holdKind.get(e.hold);
              if (k && e.result === 'complete') r.holds[k].complete++;
              if (k && e.result === 'caught') {
                r.holds[k].caught++;
                const thief = w.characters.find(
                  (c) => c.control.k === 'player' && c.control.playerId === e.player,
                );
                const by = thief && shoutedAt.get(thief.id);
                r.detail.spotted[k][by === undefined ? 'other' : warnings.how(w, e.hold, by)]++;
              }
              const method = holdMethod.get(e.hold);
              if (method && e.result === 'complete') r.methods[method].success++;
              if (method && e.result === 'caught') r.methods[method].caught++;
              const span = stealSpan.get(e.player);
              if (span && span.end < 0) span.end = w.tick;
              break;
            }
            case 'grabbed': {
              r.money.grab += e.value;
              const method = lastSteal.get(e.player);
              if (method) r.methods[method].gained += e.value;
              break;
            }
            case 'pickpocketed': {
              r.money.pickpocket += e.amount;
              const method = lastSteal.get(e.player);
              if (method) r.methods[method].gained += e.amount;
              const t = r.detail.takes;
              if (method === 'pocket:player') {
                t.player++;
                t.playerCoins += e.amount;
              } else {
                t.npc++;
                t.npcCoins += e.amount;
              }
              break;
            }
            case 'robbed':
              r.money.robbed -= e.amount;
              break;
            case 'sold':
              r.money.trade += e.price - value(e.item);
              r.methods.legal.attempts++;
              r.methods.legal.success++;
              r.methods.legal.gained += e.price - value(e.item);
              break;
            case 'pickedUp':
              r.money.pickUp += e.amount;
              r.methods.pickUp.success++;
              r.methods.pickUp.gained += e.amount;
              break;
            case 'tossed':
              r.money.toss -= e.cost;
              break;
            case 'tipPaid':
              r.money.tip -= e.fee;
              r.tips.fees += e.fee;
              r.tips.sent++;
              if (e.landed) r.tips.landed++;
              r.methods.tip.attempts++;
              if (e.landed) r.methods.tip.success++;
              r.methods.tip.lost += e.fee;
              break;
            case 'tipPayout':
              r.money.tip += e.amount;
              r.tips.cuts += e.amount;
              r.methods.tip.gained += e.amount;
              break;
            case 'rightGrab':
              r.money.catch += e.pot;
              r.grabs.right++;
              r.methods.catch.attempts++;
              r.methods.catch.success++;
              r.methods.catch.gained += e.pot;
              break;
            case 'wrongGrab':
              r.money.catch -= e.penalty;
              r.grabs.wrong++;
              r.methods.catch.attempts++;
              r.methods.catch.lost += e.penalty;
              break;
            case 'caught': {
              r.money.caught -= e.pot;
              r.timesCaught++;
              // A pot lost is booked to the steal that made the thief hot or chased (§6.13).
              const method = lastSteal.get(e.player);
              if (method) r.methods[method].lost += e.pot;
              if (method?.startsWith('pocket:')) {
                const pp = r.detail.pocketPots;
                const stolen = r.money.grab + r.money.pickpocket;
                pp.n++;
                pp.coins += e.pot;
                pp.proRata += stolen > 0 ? (e.pot * r.money.pickpocket) / stolen : 0;
              }
              break;
            }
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
          case 'grabAttempt': {
            if (e.right) stats.catches.player++;
            const by = playerAt(e.by);
            const r = by === null ? undefined : rows.get(by);
            if (!r) break;
            const c = r.detail.catches;
            const target = playerAt(e.at);
            const span = target === null ? undefined : stealSpan.get(target);
            if (e.right) c.right++;
            else if (target === null) c.npc++;
            else if (span && (span.end < 0 || w.tick - span.end <= Math.round(5000 / STEP_MS))) {
              c.late++;
              c.lateMs += span.end < 0 ? 0 : (w.tick - span.end) * STEP_MS;
            } else c.innocent++;
            break;
          }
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
