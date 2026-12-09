// Coin toss, v1's only player distraction (SPEC §6.9, §6.10 technique 5, §6.16): costs 1 d from the bag
// and starts an 8 s cooldown; the thrower stands for a short throw and the coin flies a short way along
// the stick's aim (the facing if the stick is idle), bounces and lies glinting (under 1 s, drawn by
// `scene/coinToss.ts` from the tv events). On landing the nearest merchant within range shows "?" and
// walks out from behind his counter to pick it up, then returns (`merchants.callAway`, which opens his
// back shelf meanwhile, §6.7); nearby NPCs sometimes chase it too. The throw is visible on the TV by
// design (a tell); the cost and cooldown are private.
import { balance } from '../../../content/balance';
import type { Vec2 } from '../../../content/types';
import { collide } from '../movement';
import { THEFT_HOOKS } from '../stalls';
import type { Character, Coin, EntityId, PlayerId, World } from '../types';
import { TOSS_TUNING as T } from './tuning';
import type { DistractionHandler } from './types';

const charOf = (w: World, id: EntityId) => w.characters.find((c) => c.id === id) ?? null;
const playerChar = (w: World, p: PlayerId) =>
  w.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ?? null;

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
      source: 'toss',
      spot: null,
      rolled: [],
    };
    w.coins.push(coin);
    c.tossReadyAt = w.tick + ctx.ticks(b.cooldownMs);
    c.facing = Math.atan2(aim.y, aim.x);
    // He stands for the throw (the TV's `throw` pose, a tell). A browsing thrower keeps his stall
    // view: auto-browse skips `tossing` and resumes browsing after it (TF12-fix-2).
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
    // Landing: the clink and the flat coin; claims and pick-ups are `./coins.ts`'s (same step).
    for (const coin of w.coins) {
      if (w.tick === coin.landsAt)
        ctx.emit({ ch: 'tv', e: 'coinLanded', coin: coin.id, at: { ...coin.to } });
    }
  },
};
