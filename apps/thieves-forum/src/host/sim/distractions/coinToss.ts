// Coin toss, v1's only player distraction (SPEC §6.9, §6.10 technique 5, §6.16): costs 1 d from the bag
// and starts an 8 s cooldown; the thrower stands for a short throw and the coin flies a short way along
// the stick's aim (the facing if the stick is idle), bounces and lies glinting (under 1 s, drawn by
// `scene/coinToss.ts` from the tv events). On landing the nearest merchant within range shows "?" and
// walks out from behind his counter to pick it up, then returns (`merchants.callAway`, which opens his
// back shelf meanwhile, §6.7); nearby NPCs sometimes chase it too. The throw is visible on the TV by
// design (a tell); the cost and cooldown are private.
import { balance } from '../../../content/balance';
import type { Vec2 } from '../../../content/types';
import { merchants } from '../merchants';
import { collide } from '../movement';
import { chaseCoin } from '../npc';
import { THEFT_HOOKS } from '../stalls';
import type { StepContext } from '../systems';
import type { Character, Coin, EntityId, PlayerId, World } from '../types';
import { TOSS_TUNING as T } from './tuning';
import type { DistractionHandler } from './types';

const charOf = (w: World, id: EntityId) => w.characters.find((c) => c.id === id) ?? null;
const playerChar = (w: World, p: PlayerId) =>
  w.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ?? null;
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** NPC states that drop what they're doing for a coin (not walking on or off, not mid-purchase). */
const CHASERS = new Set(['wandering', 'approaching', 'browsing']);

/** The bag can pay for a toss (no ledger: headless runs, free). */
function canPay(c: Character, cost: number): boolean {
  const ledger = THEFT_HOOKS.ledger;
  if (!ledger || !c.side) return true;
  return (ledger.account(c.side)?.purse ?? 0) >= cost;
}

/** The unit aim: the stick's direction, or the facing when the stick is idle (SPEC §6.9). */
export function aimOf(c: Character, dir: Vec2): Vec2 {
  const m = Math.hypot(dir.x, dir.y);
  if (m < T.aimDeadZone) return { x: Math.cos(c.facing), y: Math.sin(c.facing) };
  return { x: dir.x / m, y: dir.y / m };
}

/** On landing: the nearest free merchant within range goes for it; nearby NPCs may chase it. */
function react(ctx: StepContext, coin: Coin): void {
  const w = ctx.world;
  const b = ctx.content.balance;
  let best: { id: EntityId; d: number } | null = null;
  for (const m of w.merchants) {
    if (m.spot === 'away' || m.shouting !== null || m.coin !== null) continue;
    const d = dist(m, coin.to);
    if (d <= b.toss.merchantRange && (!best || d < best.d)) best = { id: m.id, d };
  }
  if (best) {
    const m = w.merchants.find((x) => x.id === best.id)!;
    m.coin = coin.id;
    coin.claimedBy = m.id;
    merchants.callAway(ctx, m.id, coin.to, 'coin');
  }
  const rng = ctx.rng('coins');
  for (const c of w.characters) {
    if (c.control.k !== 'npc' || !CHASERS.has(c.npc.state) || !c.npc.nav) continue;
    if (dist(c, coin.to) > T.chaseRadius) continue;
    if (rng.next() < b.npcs.coinChaseChance) chaseCoin(ctx, c, coin.to);
  }
}

/** Removes the coin and tells the TV who pocketed it. */
function pick(ctx: StepContext, coin: Coin, by: EntityId): void {
  const w = ctx.world;
  w.coins.splice(w.coins.indexOf(coin), 1);
  ctx.emit({ ch: 'tv', e: 'coinPicked', coin: coin.id, by });
}

/** Unclaimed coins: a chasing NPC on it picks it up; after a while whoever is nearest does. */
function stepLoose(ctx: StepContext, coin: Coin): void {
  const w = ctx.world;
  if (coin.claimedBy !== null) {
    // His errand ended some other way (a guard call, the round's end): the coin is loose again.
    const m = w.merchants.find((x) => x.id === coin.claimedBy);
    if (m && m.coin === coin.id) return;
    coin.claimedBy = null;
  }
  for (const c of w.characters) {
    if (c.control.k === 'npc' && c.npc.state === 'chasingCoin' && dist(c, coin.to) <= T.pickReach)
      return pick(ctx, coin, c.id);
  }
  if (w.tick < coin.landsAt + ctx.ticks(T.coinLifeMs)) return;
  let near: { id: EntityId; d: number } | null = null;
  for (const c of w.characters) {
    const d = dist(c, coin.to);
    if (!near || d < near.d) near = { id: c.id, d };
  }
  pick(ctx, coin, near?.id ?? coin.by);
}

export const coinToss: DistractionHandler = {
  id: 'coinToss',

  canUse(world, actor) {
    const c = charOf(world, actor);
    if (world.phase !== 'play' || !c) return false;
    if (c.activity.k !== 'free' && c.activity.k !== 'browsing') return false;
    return world.tick >= c.tossReadyAt && canPay(c, balance.toss.cost);
  },

  use(ctx, actor, dir) {
    const w = ctx.world;
    const c = charOf(w, actor);
    if (!c || !coinToss.canUse(w, actor)) return false;
    const b = ctx.content.balance.toss;
    const ledger = THEFT_HOOKS.ledger;
    if (ledger && c.side && ledger.debit(c.side, b.cost, 'sink') < b.cost) return false;
    const aim = aimOf(c, dir);
    const from = { x: c.x, y: c.y };
    // Lands on the ground in front: kept on the walkable area, out of stall footprints.
    const land = { id: -1, x: c.x + aim.x * b.range, y: c.y + aim.y * b.range, vx: 0, vy: 0, r: 0 };
    collide(ctx.content.layout, land, true, w.gateOpen, T.coinRadius);
    const coin: Coin = {
      id: w.nextId++,
      by: c.id,
      from,
      to: { x: land.x, y: land.y },
      thrownAt: w.tick,
      landsAt: w.tick + ctx.ticks(b.flightMs),
      claimedBy: null,
    };
    w.coins.push(coin);
    c.tossReadyAt = w.tick + ctx.ticks(b.cooldownMs);
    c.facing = Math.atan2(aim.y, aim.x);
    // He stands for the throw. A browsing thrower already stands, and stays browsing: `tossing` would
    // end his auto-browse and close his stall view (merchants step), BUILD_PLAN §7 [TF13].
    if (c.activity.k === 'free')
      c.activity = { k: 'tossing', until: w.tick + ctx.ticks(T.throwMs) };
    ctx.emit({ ch: 'tv', e: 'coinToss', by: c.id, coin: coin.id, from, to: { ...coin.to } });
    const p = c.control.k === 'player' ? c.control.playerId : null;
    if (p) {
      ctx.emit({ ch: 'phone', player: p, e: 'tossed', cost: b.cost });
      ctx.emit({ ch: 'phone', player: p, e: 'bagChanged' });
    }
    return true;
  },

  step(ctx) {
    const w = ctx.world;
    // The throw ends: back to walking (or browsing, next step, if still at a counter).
    for (const c of w.characters) {
      if (c.activity.k === 'tossing' && w.tick >= c.activity.until) c.activity = { k: 'free' };
    }
    if (w.phase === 'play') {
      for (const cmd of ctx.commands) {
        if (cmd.k !== 'toss') continue;
        const c = playerChar(w, cmd.player);
        if (c) coinToss.use(ctx, c.id, cmd.dir);
      }
    }
    for (const coin of [...w.coins]) {
      if (w.tick < coin.landsAt) continue;
      if (w.tick === coin.landsAt) {
        ctx.emit({ ch: 'tv', e: 'coinLanded', coin: coin.id, at: { ...coin.to } });
        react(ctx, coin);
      }
      stepLoose(ctx, coin);
    }
  },
};
