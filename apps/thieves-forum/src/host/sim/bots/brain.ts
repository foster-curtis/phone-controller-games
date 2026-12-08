// Economy-harness bot brain (SPEC §12.9, BUILD_PLAN TF17): one seeded policy per bot spec that plays a
// round through the same `PlayerInput` and `SimCommand`s as a phone (SPEC §12.5): it walks with the
// stick, browses by standing at a counter (§6.6), arms GRAB with `grab {stall, slot}` and times it with
// the `hold` bit, letting go when a glance wind-up starts after a skill-dependent reaction time (§6.7,
// §6.8), pickpockets from behind (§6.8), tosses a coin to pull a merchant off his counter and reach
// the back shelf (§6.9), buys and sells (§6.4), and acts on thefts it noticed: Tip guard or Catch!
// (§6.13). It runs from guards that chase it (§6.12). It reads the whole world (a harness, not a
// player), but acts only through phone input. Bots never play a real match (SPEC §6.1).
// Per-bot memory lives beside the world (WeakMap), so one policy object serves any number of rounds.
import type { Rng } from '@pcg/game-kit';
import { CONTENT } from '../../../content';
import type { Content, ItemId, StallId, Vec2 } from '../../../content/types';
import { ledgerOf } from '../catches';
import { atPawnbroker, economy, isShopper, pawnStall } from '../economy';
import { ECONOMY_TUNING } from '../economy/tuning';
import { dist } from '../geometry';
import { browsingStall } from '../merchants';
import { counterPoint, customerSpot, findPath, navGraph } from '../nav';
import { pickpocket } from '../pickpocket';
import { stalls } from '../stalls';
import type { Character, EntityId, Guard, PlayerId, SimCommand, Tick, World } from '../types';
import { STEP_MS } from '../types';
import type { BotSpec, StrategyWeights } from './spec';
import { steals } from './spec';
import { BOT_TUNING as T } from './tuning';
import type { BotDecision, BotPolicy } from './types';

/** Activities that take the controls away (stocks, caught, round end, walking on or off). */
const BUSY = new Set(['caught', 'marched', 'stocks', 'handsUp', 'entering', 'leaving']);

/** NPC states that stand at a counter for a while (SPEC §6.10): the pickpocket's marks. */
const STANDING = new Set(['browsing', 'buying', 'waiting']);

type HoldPhase = { sentAt: Tick; seen: boolean; releaseAt: Tick | null };

type Task =
  | { k: 'idle'; until: Tick }
  | { k: 'wander'; to: Vec2; until: Tick }
  | {
      k: 'steal';
      stall: StallId;
      spot: Vec2;
      /** Coin toss first, then the back shelf (SPEC §6.7, §6.9). */
      shelf: boolean;
      phase: 'walk' | 'browse' | 'hold';
      until: Tick;
      beatUntil: Tick;
      careful: boolean;
      sawGlance: boolean;
      tossedAt: Tick;
      hold: HoldPhase;
    }
  | { k: 'pocket'; victim: EntityId; phase: 'walk' | 'hold'; until: Tick; hold: HoldPhase }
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

  const reactTicks = (rng: Rng): Tick =>
    ticks(
      T.reactMs.max -
        (T.reactMs.max - T.reactMs.min) * skill +
        (rng.next() * 2 - 1) * T.reactJitterMs,
    );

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

  function stealTask(w: World, rng: Rng, shelf: boolean): Task | null {
    const ids = sellingStalls(w).filter((id) => {
      const s = w.stalls.find((x) => x.id === id)!;
      return s.slots.some((sl) => sl.item !== null && (sl.row === 'shelf') === shelf);
    });
    if (ids.length === 0) return null;
    const stall = rng.pick(ids);
    return {
      k: 'steal',
      stall,
      spot: customerSpot(layout, stall, rng.int(0, 2), 3),
      shelf,
      phase: 'walk',
      until: w.tick + ticks(T.walkTimeoutMs),
      beatUntil: 0,
      careful: rng.next() < skill,
      sawGlance: false,
      tossedAt: -1,
      hold: { sentAt: -1, seen: false, releaseAt: null },
    };
  }

  function pocketTask(w: World, me: Character, rng: Rng): Task | null {
    const opts: [EntityId, number][] = [];
    for (const c of w.characters) {
      if (c.id === me.id || BUSY.has(c.activity.k)) continue;
      if (dist(me.x, me.y, c.x, c.y) > T.pocketRange) continue;
      // A mark that stands still for the 2 s hold: a shopper at a counter, or a player standing.
      const still = Math.hypot(c.vx, c.vy) < 0.2;
      const npc = c.control.k === 'npc';
      if (npc && !STANDING.has(c.npc.state)) continue;
      let x = npc ? 1 : T.pocketPlayerWeight;
      if (still) x *= T.pocketStillWeight;
      opts.push([c.id, x]);
    }
    const victim = weighted(rng, opts);
    if (victim === null) return null;
    return {
      k: 'pocket',
      victim,
      phase: 'walk',
      until: w.tick + ticks(T.pocketTimeoutMs),
      hold: { sentAt: -1, seen: false, releaseAt: null },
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
    const canToss = pack.purse >= b.toss.cost && me.tossReadyAt <= w.tick;
    const pick = weighted(rng, [
      ['grab', wts.grab],
      ['pickpocket', wts.pickpocket],
      ['trade', wts.trade],
      ['toss', canToss ? wts.toss : 0],
    ] as const);
    let t: Task | null = null;
    if (pick === 'grab') t = stealTask(w, rng, false);
    else if (pick === 'toss') t = stealTask(w, rng, true);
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
    (t.k === 'pocket' && t.phase === 'walk');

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

  // ---- running a task ----------------------------------------------------------------------------

  /** Shared hold bookkeeping; returns the `hold` bit and whether the hold is over. */
  function runHold(w: World, me: Character, h: HoldPhase): { bit: boolean; done: boolean } {
    const live = activeHold(w, me);
    if (live) h.seen = true;
    if (!live && (h.seen || w.tick - h.sentAt > ticks(600))) return { bit: false, done: true };
    return { bit: h.releaseAt === null || w.tick < h.releaseAt, done: false };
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
            task.phase = 'browse';
            task.beatUntil = tick + ticks(between(rng, T.browseBeatMs));
          } else move = steer(st, me, task.spot, T.walkStick, tick);
          break;
        }
        if (task.phase === 'browse') {
          if (!m || browsingStall(w, me.id) !== task.stall) {
            task.phase = 'walk';
            task.until = tick + ticks(T.walkTimeoutMs);
            break;
          }
          if (m.glance) task.sawGlance = true;
          if (tick < task.beatUntil) break;
          let fromShelf = false;
          if (task.shelf) {
            if (task.tossedAt < 0) {
              if (me.tossReadyAt <= tick && packOf(w, me).purse >= b.toss.cost) {
                const c = counterPoint(layout, task.stall);
                const dx = me.x - c.x;
                const dy = me.y - c.y;
                const len = Math.hypot(dx, dy) || 1;
                cmds.push({ k: 'toss', player, dir: { x: dx / len, y: dy / len } });
                task.tossedAt = tick;
                break;
              }
              task.shelf = false;
            } else if (m.spot === 'away') fromShelf = true;
            else if (tick - task.tossedAt < ticks(T.tossWaitMs)) break;
            else task.shelf = false;
          }
          if (!fromShelf) {
            if (m.glance) break;
            const waited = tick - task.beatUntil > ticks(T.carefulWaitMs);
            if (task.careful && !task.sawGlance && !waited) break;
          }
          const view = stalls.view(w, task.stall, me.id, content);
          const tiles = (fromShelf ? view.shelf : view.counter).filter(
            (x) => x.state === 'free' && x.grabMs <= T.maxGrabMs,
          );
          if (tiles.length === 0) {
            done();
            break;
          }
          const tile =
            rng.next() < skill
              ? tiles.reduce((a, x) => (x.price > a.price ? x : a))
              : rng.pick(tiles);
          cmds.push({ k: 'grab', player, stall: task.stall, slot: tile.slot });
          task.phase = 'hold';
          task.hold = { sentAt: tick, seen: false, releaseAt: null };
          hold = true;
          break;
        }
        // hold: let go a reaction time after his wind-up starts (any glance catches every grab at
        // his stall, SPEC §6.6).
        if (task.hold.releaseAt === null && m?.glance?.stage === 'windup')
          task.hold.releaseAt = tick + reactTicks(rng);
        const r = runHold(w, me, task.hold);
        hold = r.bit;
        if (r.done) {
          if (rng.next() < T.againChance && packOf(w, me).weight < b.match.packCapacity) {
            task.phase = 'browse';
            task.shelf = false;
            task.sawGlance = false;
            task.beatUntil = tick + ticks(between(rng, T.browseBeatMs));
          } else done();
        }
        break;
      }
      case 'pocket': {
        const v = charOf(w, task.victim);
        if (task.phase === 'walk') {
          if (!v || BUSY.has(v.activity.k) || tick >= task.until) {
            done();
            break;
          }
          if (pickpocket.targetFor(w, me.id, content) === v.id) {
            task.phase = 'hold';
            task.hold = { sentAt: tick, seen: false, releaseAt: null };
            hold = true;
            break;
          }
          const goal = {
            x: v.x - Math.cos(v.facing) * T.behindDist,
            y: v.y - Math.sin(v.facing) * T.behindDist,
          };
          move = steer(st, me, goal, T.walkStick, tick);
          break;
        }
        const g = v?.npc.glance;
        if (task.hold.releaseAt === null && g?.stage === 'windup' && g.at === me.id)
          task.hold.releaseAt = tick + reactTicks(rng);
        const r = runHold(w, me, task.hold);
        hold = r.bit;
        if (r.done) done();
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
