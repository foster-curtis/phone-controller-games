// Economy-harness bot brain (SPEC §12.9, BUILD_PLAN TF17, TF17-fix-1–5): one seeded policy per bot spec
// that plays a round through the same `PlayerInput` and `SimCommand`s as a phone (SPEC §12.5). It plays
// the C4 and C5 rules and the C5 follow-up's (SPEC §6.6–§6.10, §11 #39–#49, #51, #52):
// - Stall grabs only in a window a player could see on the TV (§6.6, §6.7): the merchant serving
//   another customer (counter and back shelf), his back turned at the shelf, out from behind the
//   counter (commotion, restock, called away; back shelf open), or not facing the bot. While
//   he sees it GRAB is greyed on its phone (§6.17, §11 #49) and it waits: no misread of his facing. A
//   press that races that state is refused and it tries again. It lets go of a grab a reaction time
//   after a wind-up starts (sometimes late), his glance's or his warning before he turns (§11 #51); a
//   `holdsOn` bot holds on instead when its bar fills before the warning ends. While he serves another customer or is out, it times
//   grabs to his glance rhythm (3–5 s, §11 #47, #49) once it has seen a glance. Given the merchant's dialog it may Ask about a
//   back-shelf item, else it answers "Just browsing". During any Ask about fetch (its own or another
//   customer's) it races his turn-back: only a counter grab it judges done before he turns (no safe
//   grab, §11 #47), with a skill-dependent misjudgement of the time left.
// - Pickpockets walk with the victim while holding (§6.8): the stick keeps the thief behind the victim
//   within reach, matching the victim's velocity, and answers a wind-up the same way: the victim's glance
//   or warning before it turns, or a bystander's (§11 #51). It presses
//   only behind the victim (the live button), so never on one who sees it (§11 #49).
// - Coin tosses set up a pickpocket on the shopper who claims the coin (§6.9: coins attract shoppers,
//   never merchants); with no claimant the bot picks its coin back up. Free bots pick up lying coins.
// - It buys and sells (§6.4), acts on thefts it noticed (Tip guard or Catch!, §6.13) and runs from
//   guards that chase it (§6.12).
// It reads the whole world (a harness, not a player) but decides only on what the TV and its phone show,
// and acts only through phone input. Bots never play a real match (SPEC §6.1). Per-bot memory lives
// beside the world (WeakMap), so one policy object serves any number of rounds.
import type { Rng } from '@pcg/game-kit';
import { CONTENT } from '../../../content';
import type { Content, ItemId, StallId, Vec2 } from '../../../content/types';
import { ledgerOf } from '../catches';
import { pickableCoin, pickerOf } from '../distractions';
import { atPawnbroker, economy, isShopper, pawnStall } from '../economy';
import { ECONOMY_TUNING } from '../economy/tuning';
import { dist } from '../geometry';
import { attending, browsingStall, servingOther } from '../merchants';
import { npcSpeedRange, playerSpeed } from '../movement';
import { customerSpot, findPath, navGraph } from '../nav';
import { pickpocket } from '../pickpocket';
import { stalls } from '../stalls';
import { TUNING } from '../tuning';
import type {
  Character,
  Coin,
  EntityId,
  Guard,
  Merchant,
  PlayerId,
  SimCommand,
  Tick,
  World,
} from '../types';
import { STEP_MS } from '../types';
import type { BotSpec, StrategyWeights } from './spec';
import { steals } from './spec';
import { BOT_TUNING as T } from './tuning';
import type { BotDecision, BotPolicy } from './types';

/** Activities that take the controls away (stocks, caught, round end, walking on or off). */
const BUSY = new Set(['caught', 'marched', 'stocks', 'handsUp', 'entering', 'leaving']);

/** NPC states a shopper can be robbed in (not shouting, not walking on or off). */
const POCKETABLE = new Set([
  'wandering',
  'approaching',
  'browsing',
  'buying',
  'waiting',
  'chasingCoin',
  'pickingUp',
]);

/** NPC states that may claim a tossed coin (SPEC §6.9; `distractions/coins.ts` `canClaim`). */
const CLAIMERS = new Set(['wandering', 'approaching', 'browsing', 'waiting']);

type HoldPhase = { sentAt: Tick; seen: boolean; releaseAt: Tick | null };

type Task =
  | { k: 'idle'; until: Tick }
  | { k: 'wander'; to: Vec2; until: Tick }
  | {
      k: 'steal';
      stall: StallId;
      spot: Vec2;
      phase: 'walk' | 'wait' | 'hold';
      until: Tick;
      beatUntil: Tick;
      /** Gives up waiting for a window at this tick. */
      patienceUntil: Tick;
      /** Asks about a shelf item if he comes to serve it. */
      askPlan: boolean;
      answered: boolean;
      /** Tick of the bot's own Ask about, or −1. */
      askedAt: Tick;
      /** When the bot saw the current Ask about fetch start (its own: the ask), or −1. */
      askSeenAt: Tick;
      /** The last tick it saw his glance on (this visit), or −1. */
      glanceAt: Tick;
      /** How far off its read of time spans is this visit (× real time − 1). */
      timeErr: number;
      /**
       * TF17-fix-3 (§11 #48): the Ask about turn-back it bets on this visit, ms after the fetch began.
       * The real one is rolled per ask (0.9–3.4 s) and can't be known; this is a guess in that range.
       */
      askGuessMs: number;
      hold: HoldPhase;
    }
  | {
      k: 'pocket';
      victim: EntityId;
      phase: 'walk' | 'hold';
      until: Tick;
      hold: HoldPhase;
      /** The coin the victim claimed (a coin-toss setup), or null. */
      coin: number | null;
    }
  | { k: 'toss'; phase: 'approach' | 'wait'; target: EntityId; coin: number | null; until: Tick }
  | { k: 'pickUp'; coin: number; until: Tick; sent: boolean }
  | { k: 'buy'; stall: StallId; spot: Vec2; item: ItemId; until: Tick }
  | { k: 'sell'; buyer: EntityId; until: Tick }
  | { k: 'pawn'; spot: Vec2; until: Tick }
  | { k: 'catch'; target: EntityId; until: Tick }
  | { k: 'tip'; target: EntityId; sendAt: Tick; opened: boolean }
  | { k: 'flee'; to: Vec2; replanAt: Tick };

interface BotState {
  task: Task;
  path: Vec2[];
  pathGoal: Vec2 | null;
  pathAt: Tick;
  /** Other players' hold ids already judged (noticed or not). */
  seen: Set<number>;
  /** A theft this bot noticed and decided to act on. */
  suspect: { id: EntityId; at: Tick } | null;
  nextFalseAt: Tick;
  tipSeq: number;
}

const ZERO: Vec2 = { x: 0, y: 0 };

const charOf = (w: World, id: EntityId): Character | null =>
  w.characters.find((c) => c.id === id) ?? null;

const playerChar = (w: World, p: PlayerId): Character | null =>
  w.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ?? null;

const between = (rng: Rng, [lo, hi]: readonly [number, number]) => lo + (hi - lo) * rng.next();

/** Picks a key by weight (keys in the given order, so the draw is stable for a seed). */
function weighted<K>(rng: Rng, opts: readonly (readonly [K, number])[]): K | null {
  const total = opts.reduce((s, [, x]) => s + x, 0);
  if (total <= 0) return null;
  let r = rng.next() * total;
  for (const [k, x] of opts) {
    if ((r -= x) < 0) return k;
  }
  return opts[opts.length - 1]![0];
}

/** Creates a seeded bot policy for a spec. `content` defaults to the game's content. */
export function createBotPolicy(spec: BotSpec, content: Content = CONTENT): BotPolicy {
  const b = content.balance;
  const layout = content.layout;
  const graph = navGraph(layout, b.movement.bodyRadius);
  const ticks = (ms: number): Tick => Math.round(ms / STEP_MS);
  const states = new WeakMap<World, Map<PlayerId, BotState>>();
  const wts: StrategyWeights = spec.weights;
  const skill = Math.min(1, Math.max(0, spec.skill));
  const allW = wts.grab + wts.pickpocket + wts.trade + wts.toss + wts.tip + wts.catch;
  /** How often a noticed theft is acted on (tip or catch). */
  const reactShare = allW > 0 ? (wts.tip + wts.catch) / allW : 0;
  const thief = steals(wts);
  const { walkMax } = npcSpeedRange(b);
  /**
   * This visit's bet on the Ask about turn-back (TF17-fix-3, §11 #48): a fraction of `askAboutMs`
   * drawn in `askGuess` (bolder the less skilled), since the real time is rolled per ask and unknown.
   */
  const askGuess = (rng: Rng): number => {
    const [lo, hi] = b.merchants.askAboutMs;
    const g = T.askGuess;
    const top = g.max - g.skillCut * skill;
    return lo + (hi - lo) * (g.min + (top - g.min) * rng.next());
  };

  function stateOf(w: World, p: PlayerId): BotState {
    let m = states.get(w);
    if (!m) states.set(w, (m = new Map()));
    let s = m.get(p);
    if (!s) {
      s = {
        task: { k: 'idle', until: 0 },
        path: [],
        pathGoal: null,
        pathAt: -1e9,
        seen: new Set(),
        suspect: null,
        nextFalseAt: 0,
        tipSeq: 0,
      };
      m.set(p, s);
    }
    return s;
  }

  /** Reaction to a wind-up: skill-dependent, jittered, and now and then late (missed at first). */
  const reactTicks = (rng: Rng): Tick => {
    const base =
      T.reactMs.max -
      (T.reactMs.max - T.reactMs.min) * skill +
      (rng.next() * 2 - 1) * T.reactJitterMs;
    const late = rng.next() < T.missWindup.chance * (1 - skill) ? T.missWindup.lateMs : 0;
    return ticks(base + late);
  };

  // ---- movement ---------------------------------------------------------------------------------

  function steer(st: BotState, me: Character, goal: Vec2, mag: number, tick: Tick): Vec2 {
    const d = dist(me.x, me.y, goal.x, goal.y);
    if (d <= T.arrive) {
      st.path = [];
      return ZERO;
    }
    const stale =
      st.pathGoal === null ||
      dist(goal.x, goal.y, st.pathGoal.x, st.pathGoal.y) > T.replanMove ||
      tick - st.pathAt > T.replanTicks ||
      st.path.length === 0;
    if (stale) {
      st.path = findPath(graph, me, goal);
      st.pathGoal = { x: goal.x, y: goal.y };
      st.pathAt = tick;
    }
    while (st.path.length > 1 && dist(me.x, me.y, st.path[0]!.x, st.path[0]!.y) < 0.35)
      st.path.shift();
    const p = st.path[0] ?? goal;
    const dx = p.x - me.x;
    const dy = p.y - me.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-6) return ZERO;
    // Ease in on the goal so the body doesn't overshoot it.
    const m = d < 0.6 ? Math.min(mag, 0.45) : mag;
    return { x: (dx / len) * m, y: (dy / len) * m };
  }

  /** The stick magnitude whose speed is closest to `speed` (the inverse of the speed curve). */
  function stickFor(speed: number): number {
    if (speed < 0.3) return 0;
    if (speed > walkMax + 0.15) return 1; // only the jog is faster than the walk band
    let lo: number = TUNING.stick.dead;
    let hi = b.movement.jogFrom - 1e-3;
    for (let i = 0; i < 20; i++) {
      const mid = (lo + hi) / 2;
      if (playerSpeed(mid, b) < speed) lo = mid;
      else hi = mid;
    }
    return hi;
  }

  /**
   * Walking with a victim (C4, SPEC §6.8): the stick asks for the victim's velocity plus a skill-scaled
   * pull toward the spot `behindDist` behind its back, aimed with a skill-dependent jitter.
   */
  function follow(me: Character, v: Character, rng: Rng, behind: Vec2 | null = null): Vec2 {
    const spot = behind ?? {
      x: v.x - Math.cos(v.facing) * T.behindDist,
      y: v.y - Math.sin(v.facing) * T.behindDist,
    };
    const gain = T.followGain + T.followGainSkill * skill;
    const vx = v.vx + (spot.x - me.x) * gain;
    const vy = v.vy + (spot.y - me.y) * gain;
    const speed = Math.hypot(vx, vy);
    const mag = stickFor(speed);
    if (mag === 0) return ZERO;
    const jitter = (((rng.next() * 2 - 1) * T.followJitterDeg * (1 - skill)) / 180) * Math.PI;
    const a = Math.atan2(vy, vx) + jitter;
    return { x: Math.cos(a) * mag, y: Math.sin(a) * mag };
  }

  // ---- what the bot knows ------------------------------------------------------------------------

  function packOf(w: World, me: Character) {
    const acc = me.side ? (ledgerOf(w)?.account(me.side) ?? null) : null;
    return {
      purse: acc?.purse ?? 0,
      items: acc ? acc.pack.map((e) => e.item) : [],
      weight: acc ? acc.pack.reduce((s, e) => s + e.weight, 0) : 0,
    };
  }

  const activeHold = (w: World, me: Character) =>
    w.holds.find((h) => h.actor === me.id && h.result === null) ?? null;

  const merchantAt = (w: World, stall: StallId) =>
    w.merchants.find((m) => m.stall === stall) ?? null;

  function sellingStalls(w: World): StallId[] {
    return w.stalls.filter((s) => s.open && content.shops[s.shop].sells).map((s) => s.id);
  }

  /** The nearest shopper within `range` that wants something in the pack. */
  function wantingBuyer(w: World, me: Character, items: readonly ItemId[], range: number) {
    let best: { id: EntityId; d: number } | null = null;
    for (const o of w.characters) {
      if (o.id === me.id || !isShopper(o)) continue;
      if (!o.npc.wants.some((x) => items.includes(x))) continue;
      const d = dist(me.x, me.y, o.x, o.y);
      if (d <= range && (!best || d < best.d)) best = { id: o.id, d };
    }
    return best?.id ?? null;
  }

  /** A coin lying within `range` that nobody is walking to or picking up (visible on the TV). */
  function freeCoin(w: World, me: Character, range: number): Coin | null {
    let best: Coin | null = null;
    let bd = range;
    for (const c of w.coins) {
      if (w.tick < c.landsAt || c.claimedBy !== null || pickerOf(w, c)) continue;
      const d = dist(me.x, me.y, c.to.x, c.to.y);
      if (d <= bd) {
        bd = d;
        best = c;
      }
    }
    return best;
  }

  /** Noticing other players' steals on the TV, and wrong suspicions (SPEC §6.13: guesswork). */
  function observe(w: World, me: Character, st: BotState, rng: Rng): void {
    const consider = (id: EntityId) => {
      if (reactShare > 0 && rng.next() < reactShare) st.suspect = { id, at: w.tick };
    };
    for (const h of w.holds) {
      if (h.actor === me.id || st.seen.has(h.id)) continue;
      st.seen.add(h.id);
      const a = charOf(w, h.actor);
      if (!a || a.control.k === 'npc') continue;
      const n = h.kind === 'pickpocket' ? T.noticePocket : T.noticeGrab;
      if (rng.next() < n.base + n.perSkill * skill) consider(a.id);
    }
    if (w.tick >= st.nextFalseAt) {
      st.nextFalseAt = w.tick + ticks(1000);
      if (rng.next() < T.falseSuspectPerS * (1 - skill)) {
        const at = w.characters.filter(
          (c) =>
            c.id !== me.id &&
            !BUSY.has(c.activity.k) &&
            (c.activity.k === 'browsing' || c.browseAt != null),
        );
        if (at.length > 0) consider(rng.pick(at).id);
      }
    }
  }

  // ---- the merchant as the TV shows him (SPEC §6.6) ---------------------------------------------

  /** He is coming to, or dealing with, this customer (walking over, the dialog, showing, the nod). */
  function onMe(m: Merchant, me: Character): boolean {
    const t = m.desk?.task;
    return attending(m) === me.id || (t?.k === 'serve' && t.customer === me.id);
  }

  /**
   * A window to grab in: GRAB is live on the phone (`watched` is the stall view's: he sees the bot, §6.17,
   * §11 #49), and on the TV he isn't shouting, glancing (a wind-up allows a start, but it would be let go
   * of at once) or dealing with the bot.
   */
  const window = (m: Merchant, me: Character, watched: boolean): boolean =>
    !watched && m.shouting === null && m.glance === null && !onMe(m, me);

  // ---- choosing a task ---------------------------------------------------------------------------

  function idle(w: World, rng: Rng): Task {
    return { k: 'idle', until: w.tick + ticks(between(rng, T.idleMs)) };
  }

  function wander(w: World, rng: Rng): Task {
    return {
      k: 'wander',
      to: rng.pick(graph.nodes),
      until: w.tick + ticks(between(rng, T.wanderMs)),
    };
  }

  const newHold = (tick: Tick): HoldPhase => ({ sentAt: tick, seen: false, releaseAt: null });

  function stealTask(w: World, rng: Rng): Task | null {
    const ids = sellingStalls(w).filter((id) => {
      const s = w.stalls.find((x) => x.id === id)!;
      return s.slots.some((sl) => sl.item !== null);
    });
    if (ids.length === 0) return null;
    const stall = rng.pick(ids);
    return {
      k: 'steal',
      stall,
      spot: customerSpot(layout, stall, rng.int(0, 2), 3),
      phase: 'walk',
      until: w.tick + ticks(T.walkTimeoutMs),
      beatUntil: 0,
      patienceUntil: 0,
      askPlan: rng.next() < T.askChance,
      answered: false,
      askedAt: -1,
      askSeenAt: -1,
      glanceAt: -1,
      timeErr: (rng.next() * 2 - 1) * T.timeErr * (1 - skill),
      askGuessMs: askGuess(rng),
      hold: newHold(-1),
    };
  }

  function pocketTask(w: World, me: Character, rng: Rng): Task | null {
    const opts: [EntityId, number][] = [];
    for (const c of w.characters) {
      if (c.id === me.id || BUSY.has(c.activity.k)) continue;
      if (dist(me.x, me.y, c.x, c.y) > T.pocketRange) continue;
      const npc = c.control.k === 'npc';
      if (npc && !POCKETABLE.has(c.npc.state)) continue;
      // Walking marks are fair game since C4 (walk with them, §6.8); standing ones are easier.
      let x = npc ? 1 : T.pocketPlayerWeight;
      if (Math.hypot(c.vx, c.vy) < 0.2) x *= T.pocketStillWeight;
      opts.push([c.id, x]);
    }
    const victim = weighted(rng, opts);
    if (victim === null) return null;
    return {
      k: 'pocket',
      victim,
      phase: 'walk',
      until: w.tick + ticks(T.pocketTimeoutMs),
      hold: newHold(-1),
      coin: null,
    };
  }

  /** A coin toss near a shopper, to pickpocket whoever claims it (C4, SPEC §6.9). */
  function tossTask(w: World, me: Character): Task | null {
    let best: Character | null = null;
    let bd: number = T.tossLook;
    for (const c of w.characters) {
      if (c.control.k !== 'npc' || !CLAIMERS.has(c.npc.state) || BUSY.has(c.activity.k)) continue;
      const d = dist(me.x, me.y, c.x, c.y);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    if (!best) return null;
    return {
      k: 'toss',
      phase: 'approach',
      target: best.id,
      coin: null,
      until: w.tick + ticks(T.walkTimeoutMs),
    };
  }

  /** Buy something a shopper on the map wants, keeping the tip fee in hand if the bot tips. */
  function buyTask(w: World, me: Character, rng: Rng): Task | null {
    const { purse, weight } = packOf(w, me);
    const reserve = wts.tip > 0 ? b.tip.fee : 0;
    const wanted = new Set<ItemId>();
    for (const c of w.characters) if (isShopper(c)) for (const x of c.npc.wants) wanted.add(x);
    const opts: { stall: StallId; item: ItemId }[] = [];
    for (const id of sellingStalls(w)) {
      const s = w.stalls.find((x) => x.id === id)!;
      for (const sl of s.slots) {
        if (sl.item === null || !wanted.has(sl.item)) continue;
        const def = content.items.find((i) => i.id === sl.item);
        if (!def || def.value > purse - reserve) continue;
        if (weight + def.weight > b.match.packCapacity) continue;
        if (!opts.some((o) => o.stall === id && o.item === def.id))
          opts.push({ stall: id, item: def.id });
      }
    }
    if (opts.length === 0) return null;
    const o = rng.pick(opts);
    return {
      k: 'buy',
      stall: o.stall,
      item: o.item,
      spot: customerSpot(layout, o.stall, rng.int(0, 2), 3),
      until: w.tick + ticks(T.walkTimeoutMs),
    };
  }

  function choose(w: World, me: Character, rng: Rng): Task {
    const pack = packOf(w, me);
    if (pack.items.length > 0 && (thief || wts.trade > 0)) {
      const buyer = wantingBuyer(w, me, pack.items, T.sellLook);
      if (buyer !== null && rng.next() < 0.6)
        return { k: 'sell', buyer, until: w.tick + ticks(T.walkTimeoutMs) };
    }
    const pawn = pawnStall(w, content);
    if (thief && pack.weight >= T.pawnFrom && pawn)
      return {
        k: 'pawn',
        spot: customerSpot(layout, pawn.id, rng.int(0, 2), 3),
        until: w.tick + ticks(T.walkTimeoutMs),
      };
    // Anyone picks up a coin lying nearby (SPEC §6.9: any player can).
    const coin = freeCoin(w, me, T.coinLook);
    if (coin && rng.next() < T.coinChance)
      return { k: 'pickUp', coin: coin.id, until: w.tick + ticks(T.pickUpTimeoutMs), sent: false };
    const canToss = pack.purse >= b.toss.cost && me.tossReadyAt <= w.tick;
    const pick = weighted(rng, [
      ['grab', wts.grab],
      ['pickpocket', wts.pickpocket],
      ['trade', wts.trade],
      ['toss', canToss ? wts.toss : 0],
    ] as const);
    let t: Task | null = null;
    if (pick === 'grab') t = stealTask(w, rng);
    else if (pick === 'toss') t = tossTask(w, me);
    else if (pick === 'pickpocket') t = pocketTask(w, me, rng);
    else if (pick === 'trade') t = buyTask(w, me, rng);
    return t ?? wander(w, rng);
  }

  const interruptible = (t: Task): boolean =>
    t.k === 'idle' ||
    t.k === 'wander' ||
    t.k === 'buy' ||
    t.k === 'sell' ||
    t.k === 'pawn' ||
    (t.k === 'steal' && t.phase !== 'hold') ||
    (t.k === 'pocket' && t.phase === 'walk') ||
    (t.k === 'toss' && t.phase === 'approach') ||
    (t.k === 'pickUp' && !t.sent);

  /** Acts on a fresh suspect: Catch! when close, else Tip guard (SPEC §6.13). */
  function react(w: World, me: Character, st: BotState, rng: Rng): Task | null {
    const s = st.suspect;
    st.suspect = null;
    if (!s || w.tick - s.at > ticks(T.suspectFreshMs)) return null;
    const t = charOf(w, s.id);
    if (!t || BUSY.has(t.activity.k)) return null;
    const d = dist(me.x, me.y, t.x, t.y);
    const canTip = wts.tip > 0 && packOf(w, me).purse >= b.tip.fee;
    const canCatch = wts.catch > 0 && d <= T.catchRange;
    if (!canTip && !canCatch) return null;
    const useCatch = canCatch && (!canTip || rng.next() < wts.catch / (wts.catch + wts.tip));
    if (useCatch) return { k: 'catch', target: t.id, until: w.tick + ticks(T.catchTimeoutMs) };
    const tap = T.tipTapMs.max - (T.tipTapMs.max - T.tipTapMs.min) * skill;
    return { k: 'tip', target: t.id, sendAt: w.tick + ticks(tap), opened: false };
  }

  function fleeSpot(me: Character, g: Guard): Vec2 {
    let best = graph.nodes[0]!;
    let bs = -Infinity;
    for (const n of graph.nodes) {
      const s = dist(n.x, n.y, g.x, g.y) - 0.5 * dist(n.x, n.y, me.x, me.y);
      if (s > bs) {
        bs = s;
        best = n;
      }
    }
    return best;
  }

  /**
   * Reads a warning mid-hold (a glance's wind-up, or the same one before a turn, SPEC §6.6, §6.8, §11 #51),
   * which ends at `until`: lets go a reaction time later. A bot that `holdsOn` doesn't when its bar, on its
   * phone, fills first; the warning always lasts the same, so the call is taken as exact (the ceiling).
   */
  function onWarning(w: World, me: Character, h: HoldPhase, until: Tick, rng: Rng): void {
    if (h.releaseAt !== null) return;
    if (spec.holdsOn) {
      const live = activeHold(w, me);
      if (!live || live.endTick <= until) return;
    }
    h.releaseAt = w.tick + reactTicks(rng);
  }

  // ---- running a task ----------------------------------------------------------------------------

  /** Shared hold bookkeeping; returns the `hold` bit and whether the hold is over. */
  function runHold(w: World, me: Character, h: HoldPhase): { bit: boolean; done: boolean } {
    const live = activeHold(w, me);
    if (live) h.seen = true;
    if (!live && (h.seen || w.tick - h.sentAt > ticks(600))) return { bit: false, done: true };
    return { bit: h.releaseAt === null || w.tick < h.releaseAt, done: false };
  }

  /** Grabs the best free tile among `tiles` (skilled bots go for value), arming the hold. */
  function grabFrom(
    w: World,
    player: PlayerId,
    task: Extract<Task, { k: 'steal' }>,
    tiles: readonly { slot: number; price: number }[],
    rng: Rng,
    cmds: SimCommand[],
  ): void {
    const tile =
      rng.next() < skill ? tiles.reduce((a, x) => (x.price > a.price ? x : a)) : rng.pick(tiles);
    cmds.push({ k: 'grab', player, stall: task.stall, slot: tile.slot });
    task.phase = 'hold';
    task.hold = newHold(w.tick);
  }

  /** An Ask about fetch before his turn-back: his back to the counter (SPEC §6.6, §11 #47). */
  const askFetch = (m: Merchant): boolean => {
    const t = m.desk?.task;
    return t?.k === 'fetch' && t.phase === 'get' && t.until !== undefined;
  };

  /** Ms left until `from` + `ms`, as this visit's read of time says (the bot's error applied). */
  const judgedLeftMs = (task: Extract<Task, { k: 'steal' }>, from: Tick, ms: number, tick: Tick) =>
    (from - tick) * STEP_MS + ms * (1 + task.timeErr) - STEP_MS; // a step for the grab to start

  /**
   * At the counter (SPEC §6.6, §6.7): answers his dialog (Ask about or Just browsing), races an Ask
   * about turn-back, else waits for a window and grabs. Returns `hold` when it armed a grab, `leave`
   * when it gives up on the stall.
   */
  function stepWait(
    w: World,
    me: Character,
    player: PlayerId,
    task: Extract<Task, { k: 'steal' }>,
    m: Merchant,
    rng: Rng,
    cmds: SimCommand[],
  ): 'hold' | 'wait' | 'leave' {
    const tick = w.tick;
    const dt = m.desk?.task;
    const s = w.stalls.find((x) => x.id === task.stall)!;
    // What the TV shows it: his glances, and when an Ask about fetch began (TF17-fix-2).
    if (m.glance !== null) task.glanceAt = tick;
    const asking = askFetch(m);
    if (!asking) task.askSeenAt = -1;
    else if (task.askSeenAt < 0)
      task.askSeenAt =
        dt?.k === 'fetch' && dt.customer === me.id && task.askedAt >= 0 ? task.askedAt : tick;
    // His dialog on the phone: Ask about a shelf item or Just browsing (§6.6).
    if (!task.answered && dt?.k === 'serve' && dt.customer === me.id && dt.arrived && dt.dialog) {
      task.answered = true;
      const shelf = s.slots.filter(
        (x) => x.row === 'shelf' && x.item !== null && x.heldBy === null,
      );
      if (task.askPlan && shelf.length > 0) {
        cmds.push({ k: 'dialog', player, pick: 'ask', slot: rng.pick(shelf).slot });
        task.askedAt = tick;
        task.patienceUntil = Math.max(task.patienceUntil, tick + ticks(b.merchants.askAboutMs[1])); // the longest turn-back
      } else cmds.push({ k: 'dialog', player, pick: 'browsing' });
      return 'wait';
    }
    if (tick < task.beatUntil) return 'wait';
    const view = stalls.view(w, task.stall, me.id, content);
    // Ask about window (§11 #47): no safe grab; only a counter item it judges done before he turns.
    // His turn-back is random (0.9–3.4 s, §11 #48, #49), so it bets on its guess for this visit (TF17-fix-3).
    const watched = view.watched === true;
    if (asking) {
      if (watched) return tick >= task.patienceUntil ? 'leave' : 'wait';
      const react = T.askStartMs.max - (T.askStartMs.max - T.askStartMs.min) * skill;
      if (tick < task.askSeenAt + ticks(react)) return 'wait';
      const left = (task.askSeenAt - tick) * STEP_MS + task.askGuessMs - STEP_MS;
      const tiles = view.counter.filter((x) => x.state === 'free' && x.grabMs <= left);
      if (tiles.length === 0) return tick >= task.patienceUntil ? 'leave' : 'wait';
      grabFrom(w, player, task, tiles, rng, cmds);
      return 'hold';
    }
    if (!window(m, me, watched)) return tick >= task.patienceUntil ? 'leave' : 'wait';
    // His glance rhythm while he serves another customer or is out (3–5 s, §11 #47, #49): once it has seen
    // a glance this visit, only a grab it judges done before the next one's look lands.
    let fit: number = T.maxGrabMs;
    const serving = servingOther(m, me.id);
    if ((serving || m.spot === 'away') && task.glanceAt >= 0) {
      const gap = serving
        ? b.merchants.servingGlanceIntervalMs[0]
        : b.merchants.awayGlanceIntervalMs[0];
      fit = Math.min(fit, judgedLeftMs(task, task.glanceAt, gap + b.merchants.windupMs, tick));
    }
    const usable = [...view.counter, ...view.shelf].filter(
      (x) => x.state === 'free' && x.grabMs <= T.maxGrabMs,
    );
    if (usable.length === 0) return 'leave';
    const tiles = usable.filter((x) => x.grabMs <= fit);
    if (tiles.length === 0) return tick >= task.patienceUntil ? 'leave' : 'wait';
    grabFrom(w, player, task, tiles, rng, cmds);
    return 'hold';
  }

  function decide(w: World, player: PlayerId, rng: Rng): BotDecision {
    const out: BotDecision = { input: { move: ZERO, hold: false, catch: false }, commands: [] };
    const me = playerChar(w, player);
    if (!me || w.phase !== 'play') return out;
    const st = stateOf(w, player);
    if (BUSY.has(me.activity.k)) {
      st.task = { k: 'idle', until: w.tick };
      st.path = [];
      st.suspect = null;
      return out;
    }
    if (me.activity.k === 'tossing') return out;
    observe(w, me, st, rng);
    const chaser = w.guards.find((g) => g.mode.k === 'chase' && g.mode.thief === me.id) ?? null;
    if (chaser && st.task.k !== 'flee')
      st.task = { k: 'flee', to: fleeSpot(me, chaser), replanAt: w.tick + ticks(2000) };
    else if (st.suspect && interruptible(st.task)) {
      const t = react(w, me, st, rng);
      if (t) st.task = t;
    }
    const cmds: SimCommand[] = out.commands;
    const task = st.task;
    const tick = w.tick;
    const done = () => (st.task = idle(w, rng));
    let move: Vec2 = ZERO;
    let hold = false;
    let catchBit = false;

    switch (task.k) {
      case 'idle':
        if (tick >= task.until) st.task = choose(w, me, rng);
        break;
      case 'wander':
        move = steer(st, me, task.to, T.walkStick, tick);
        if (tick >= task.until || move === ZERO) done();
        break;
      case 'flee': {
        if (!chaser) {
          done();
          break;
        }
        if (tick >= task.replanAt) {
          task.to = fleeSpot(me, chaser);
          task.replanAt = tick + ticks(2000);
        }
        move = steer(st, me, task.to, T.rushStick, tick);
        break;
      }
      case 'steal': {
        const m = merchantAt(w, task.stall);
        if (task.phase === 'walk') {
          if (tick >= task.until || !m) {
            done();
            break;
          }
          if (browsingStall(w, me.id) === task.stall) {
            task.phase = 'wait';
            task.beatUntil = tick + ticks(between(rng, T.browseBeatMs));
            task.patienceUntil = tick + ticks(between(rng, T.patienceMs));
          } else move = steer(st, me, task.spot, T.walkStick, tick);
          break;
        }
        if (task.phase === 'wait') {
          if (!m || browsingStall(w, me.id) !== task.stall) {
            if (tick >= task.patienceUntil) done();
            else {
              task.phase = 'walk';
              task.until = tick + ticks(T.walkTimeoutMs);
            }
            break;
          }
          const r = stepWait(w, me, player, task, m, rng, cmds);
          hold = r === 'hold';
          if (r === 'leave') done();
          break;
        }
        // hold: a wind-up is his glance or his warning before any turn, an Ask about turn-back included
        // (§6.6, §11 #51); both catch every grab he then sees at his stall.
        if (m?.glance?.stage === 'windup') onWarning(w, me, task.hold, m.glance.until, rng);
        const r = runHold(w, me, task.hold);
        hold = r.bit;
        if (r.done && !task.hold.seen) {
          // Refused (§11 #49: he turned to it as it pressed): its bar reset, so it looks again and waits.
          task.phase = 'wait';
          task.beatUntil = tick + ticks(between(rng, T.browseBeatMs));
        } else if (r.done) {
          if (rng.next() < T.againChance && packOf(w, me).weight < b.match.packCapacity) {
            task.phase = 'wait';
            task.beatUntil = tick + ticks(between(rng, T.browseBeatMs));
            task.patienceUntil = tick + ticks(between(rng, T.patienceMs));
          } else done();
        }
        break;
      }
      case 'pocket': {
        const v = charOf(w, task.victim);
        if (task.phase === 'walk') {
          if (!v || BUSY.has(v.activity.k) || v.activity.k === 'pointing' || tick >= task.until) {
            done();
            break;
          }
          if (pickpocket.targetFor(w, me.id, content) === v.id) {
            task.phase = 'hold';
            task.hold = newHold(tick);
            hold = true;
            move = follow(me, v, rng);
            break;
          }
          // A coin claimant still walking to the coin: wait behind the spot it will face from.
          const coin = task.coin === null ? null : w.coins.find((c) => c.id === task.coin);
          let goal: Vec2 = {
            x: v.x - Math.cos(v.facing) * T.behindDist,
            y: v.y - Math.sin(v.facing) * T.behindDist,
          };
          if (coin?.spot && v.activity.k !== 'pickingUp') {
            const away = coin.to.x >= coin.spot.x ? -1 : 1;
            goal = { x: coin.spot.x + away * T.behindDist, y: coin.spot.y };
          }
          const d = dist(me.x, me.y, goal.x, goal.y);
          move =
            d > 2.5 || (coin?.spot && v.activity.k !== 'pickingUp')
              ? steer(st, me, goal, T.hurryStick, tick)
              : follow(me, v, rng, goal);
          break;
        }
        // hold: walk with the victim (C4, §6.8); the wind-up to answer is the victim's (its look turns it
        // round, whoever it is for) or a bystander's aimed at the bot (§11 #51), the soonest first.
        let until = Infinity;
        for (const { id, npc } of w.characters)
          if (npc.glance?.stage === 'windup' && (npc.glance.at === me.id || id === task.victim))
            until = Math.min(until, npc.glance.until);
        if (until < Infinity) onWarning(w, me, task.hold, until, rng);
        const r = runHold(w, me, task.hold);
        hold = r.bit;
        if (v && hold && !r.done) move = follow(me, v, rng);
        if (r.done) done();
        break;
      }
      case 'toss': {
        if (task.phase === 'approach') {
          const t = charOf(w, task.target);
          if (!t || tick >= task.until || !CLAIMERS.has(t.npc.state)) {
            done();
            break;
          }
          const d = dist(me.x, me.y, t.x, t.y);
          const ready = me.tossReadyAt <= tick && packOf(w, me).purse >= b.toss.cost;
          if (!ready) {
            done();
            break;
          }
          if (d <= T.tossFrom && me.activity.k === 'free') {
            const len = d || 1;
            cmds.push({ k: 'toss', player, dir: { x: (t.x - me.x) / len, y: (t.y - me.y) / len } });
            task.phase = 'wait';
            task.until = tick + ticks(T.tossWaitMs);
          } else move = steer(st, me, t, T.walkStick, tick);
          break;
        }
        if (task.coin === null) {
          let newest: Coin | null = null;
          for (const c of w.coins) if (c.by === me.id && (!newest || c.id > newest.id)) newest = c;
          if (!newest) {
            done();
            break;
          }
          task.coin = newest.id;
        }
        const coin = w.coins.find((c) => c.id === task.coin);
        if (!coin) {
          done();
          break;
        }
        const claimant = coin.claimedBy === null ? null : charOf(w, coin.claimedBy);
        if (claimant && claimant.control.k === 'npc') {
          st.task = {
            k: 'pocket',
            victim: claimant.id,
            phase: 'walk',
            until: tick + ticks(T.pocketTimeoutMs),
            hold: newHold(-1),
            coin: coin.id,
          };
          break;
        }
        if (tick >= task.until)
          st.task = {
            k: 'pickUp',
            coin: coin.id,
            until: tick + ticks(T.pickUpTimeoutMs),
            sent: false,
          };
        break;
      }
      case 'pickUp': {
        if (task.sent) {
          // The walk to the side spot and the bend: the stick stays still (it would cancel, §6.9).
          if (me.activity.k !== 'pickingUp') done();
          break;
        }
        const coin = w.coins.find((c) => c.id === task.coin);
        if (!coin || pickerOf(w, coin) || tick >= task.until) {
          done();
          break;
        }
        if (pickableCoin(w, me, content)?.id === coin.id) {
          cmds.push({ k: 'pickUp', player });
          task.sent = true;
        } else move = steer(st, me, coin.to, T.walkStick, tick);
        break;
      }
      case 'buy': {
        if (tick >= task.until) {
          done();
          break;
        }
        if (browsingStall(w, me.id) === task.stall) {
          cmds.push({ k: 'buy', player, item: task.item });
          done();
        } else move = steer(st, me, task.spot, T.walkStick, tick);
        break;
      }
      case 'sell': {
        const o = charOf(w, task.buyer);
        const items = packOf(w, me).items;
        if (!o || !isShopper(o) || tick >= task.until) {
          done();
          break;
        }
        const wanted = items.filter((x) => o.npc.wants.includes(x));
        if (wanted.length === 0) {
          done();
          break;
        }
        if (dist(me.x, me.y, o.x, o.y) <= ECONOMY_TUNING.sellReach) {
          const item = wanted.reduce((a, x) =>
            (economy.npcOffer(w, o.id, x) ?? 0) > (economy.npcOffer(w, o.id, a) ?? 0) ? x : a,
          );
          cmds.push({ k: 'sell', player, item, to: o.id });
          done();
        } else move = steer(st, me, o, T.walkStick, tick);
        break;
      }
      case 'pawn': {
        if (tick >= task.until) {
          done();
          break;
        }
        if (atPawnbroker(w, content, me)) {
          const acc = me.side ? ledgerOf(w)?.account(me.side) : null;
          const pack = [...(acc?.pack ?? [])].sort(
            (a, x) => a.value / a.weight - x.value / x.weight || a.item.localeCompare(x.item),
          );
          let weight = pack.reduce((s, e) => s + e.weight, 0);
          for (const e of pack) {
            if (weight <= T.pawnTo) break;
            cmds.push({ k: 'sell', player, item: e.item, to: 'pawn' });
            weight -= e.weight;
          }
          done();
        } else move = steer(st, me, task.spot, T.walkStick, tick);
        break;
      }
      case 'catch': {
        const t = charOf(w, task.target);
        if (!t || BUSY.has(t.activity.k) || tick >= task.until) {
          done();
          break;
        }
        const dx = t.x - me.x;
        const dy = t.y - me.y;
        const d = Math.hypot(dx, dy) || 1;
        move = { x: (dx / d) * 0.8, y: (dy / d) * 0.8 };
        if (d <= b.catch.reach * 0.85) {
          catchBit = true;
          done();
        }
        break;
      }
      case 'tip': {
        if (!task.opened) {
          const targets = w.characters
            .filter((c) => c.id !== me.id)
            .map((c) => ({ targetId: c.id, character: c.id }));
          cmds.push({ k: 'tipOpen', player, tip: ++st.tipSeq, targets });
          task.opened = true;
        } else if (tick >= task.sendAt) {
          cmds.push({ k: 'tipSend', player, target: task.target });
          done();
        }
        break;
      }
    }
    out.input = { move, hold, catch: catchBit };
    return out;
  }

  return { id: spec.id, decide };
}
