// Coins on the ground (SPEC §6.9, §6.10; §11 #40, #41, #46): tossed coins and the ones NPCs drop by
// themselves attract shoppers, never merchants or guards. Each NPC within `coins.claimRange` of a lying
// coin rolls once against its distractibility × `claimMult`; the nearest that passes claims it, and a
// later passer that passes claims it too if nobody has (one claimant), or now and then goes for it as a
// second claimant (`COIN_TUNING.secondClaimChance`), so NPCs race NPCs as well as players. Players pick
// coins up with Pick up (their own too): the character walks to the coin's side spot first. The race
// (§11 #46): whoever starts the look-down first gets the coin; anyone arriving after that just carries
// on, with no reaction. The pick-up itself is the same for everyone: stand side on beside the coin,
// look down `coins.lookMs` (`coinLook`), bend `coins.pickUpMs` (`coinPickUp`), never glancing back, so
// the TV can't tell an NPC's from a player's (§6.11). Stick input cancels a player's walk, never the
// look-down or bend. Claims, drops and pick-ups all run here, in the distractions step (SPEC §12.3).
import type { Content, Vec2 } from '../../../content/types';
import { collide, easeVelocity, POSE_OVERRIDES } from '../movement';
import { chaseCoin, endCoinErrand } from '../npc';
import { THEFT_HOOKS } from '../stalls';
import type { StepContext } from '../systems';
import { TUNING } from '../tuning';
import type { Character, Coin, PlayerId, World } from '../types';
import { STEP_MS } from '../types';
import { COIN_TUNING as T, TOSS_TUNING } from './tuning';

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** NPC states that drop what they're doing for a coin (not walking on or off, not mid-purchase). */
const CLAIMERS = new Set(['wandering', 'approaching', 'browsing', 'waiting']);

/** The coin's value: a tossed coin is the toss cost, a dropped one `coins.dropValue`. */
export function coinValue(content: Content, coin: Coin): number {
  return coin.source === 'drop' ? content.balance.coins.dropValue : content.balance.toss.cost;
}

/** True once a coin lies on the ground (landed, or dropped). */
export const lying = (world: World, coin: Coin) => world.tick >= coin.landsAt;

/** The character looking down at or bending for `coin` (the race's winner), or null (§11 #46). */
export function pickerOf(world: World, coin: Coin): Character | null {
  for (const c of world.characters) {
    const a = c.activity;
    if (a.k === 'pickingUp' && a.coin === coin.id && a.stage !== 'walk') return c;
  }
  return null;
}

/** NPCs walking to `coin` under a claim. */
function claimants(world: World, coin: Coin): Character[] {
  return world.characters.filter(
    (c) => c.npc.state === 'chasingCoin' && c.npc.nav?.coin === coin.id,
  );
}

/** An NPC that may claim a coin now: an NPC shopper, on the map, not busy elsewhere. */
function canClaim(c: Character): boolean {
  if (c.control.k !== 'npc' || !c.npc.nav || c.npc.glance) return false;
  if (!CLAIMERS.has(c.npc.state)) return false;
  return c.activity.k === 'free' || c.activity.k === 'browsing';
}

/**
 * The spot beside `coin` a claimant walks to so it is seen side on (SPEC §6.10): `coins.besideGap`
 * left or right of the coin, on the side nearer `from`, or the other side when that one is blocked.
 */
export function sideSpot(content: Content, coin: Vec2, from: Vec2): Vec2 {
  const gap = content.balance.coins.besideGap;
  const first = from.x >= coin.x ? 1 : -1;
  const r = content.balance.movement.bodyRadius;
  let fallback: Vec2 | null = null;
  for (const side of [first, -first]) {
    const b = { id: -1, x: coin.x + side * gap, y: coin.y, vx: 0, vy: 0, r };
    const want = { x: b.x, y: b.y };
    collide(content.layout, b, true);
    if (dist(b, want) < 0.05) return want;
    fallback ??= { x: b.x, y: b.y };
  }
  return fallback!;
}

/**
 * The coin `c` would pick up with Pick up (SPEC §6.9, §6.17): the nearest lying coin within
 * `coins.pickUpReach` that nobody has started picking up, while `c` is free to act. Null otherwise.
 * The Pick up context and the `pickUp` command read the same rule.
 */
export function pickableCoin(world: World, c: Character, content: Content): Coin | null {
  if (world.phase !== 'play') return null;
  if (c.activity.k !== 'free' && c.activity.k !== 'browsing') return null;
  let best: Coin | null = null;
  let bestD = content.balance.coins.pickUpReach;
  for (const coin of world.coins) {
    if (!lying(world, coin) || pickerOf(world, coin)) continue;
    const d = dist(c, coin.to);
    if (d <= bestD) {
      best = coin;
      bestD = d;
    }
  }
  return best;
}

/** Sends NPC `c` to `coin`'s side spot. */
function claim(ctx: StepContext, coin: Coin, c: Character): void {
  const spot = sideSpot(ctx.content, coin.to, c);
  chaseCoin(ctx, c, spot, coin.id);
  if (coin.claimedBy === null) {
    coin.claimedBy = c.id;
    coin.spot = spot;
  }
}

/** Ends a coin errand with no reaction: an NPC shops on, a player's character stands free. */
function letGo(c: Character): void {
  if (c.control.k === 'npc') endCoinErrand(c);
  else c.activity = { k: 'free' };
}

/** Starts the look-down (the race is won) or, if someone already has, lets `c` carry on. */
function arrive(ctx: StepContext, c: Character, coin: Coin | null): void {
  const w = ctx.world;
  if (!coin || pickerOf(w, coin)) return letGo(c);
  // Side on (pure side view, SPEC §6.10): face the coin along x, stop, look down.
  c.facing = coin.to.x >= c.x ? 0 : Math.PI;
  c.vx = 0;
  c.vy = 0;
  coin.claimedBy = c.id;
  coin.spot = { x: c.x, y: c.y };
  c.activity = {
    k: 'pickingUp',
    coin: coin.id,
    stage: 'look',
    until: w.tick + ctx.ticks(ctx.content.balance.coins.lookMs),
    spot: { x: c.x, y: c.y },
  };
  if (c.control.k === 'npc') {
    c.npc.state = 'pickingUp';
    const nav = c.npc.nav;
    if (nav) {
      nav.faceTo = null;
      nav.looks = 0;
      nav.path = [];
    }
  }
}

/** The bend ends: the coin goes to the picker's purse (a player's bag, or an NPC's purse). */
function complete(ctx: StepContext, c: Character, coin: Coin | null): void {
  const w = ctx.world;
  letGo(c);
  if (!coin) return;
  w.coins.splice(w.coins.indexOf(coin), 1);
  const amount = coinValue(ctx.content, coin);
  ctx.emit({ ch: 'tv', e: 'coinPicked', coin: coin.id, by: c.id });
  const ledger = THEFT_HOOKS.ledger;
  const player = c.control.k === 'npc' ? null : c.control.playerId;
  if (player !== null && c.side) {
    ledger?.credit(c.side, amount);
    ctx.emit({ ch: 'phone', player, e: 'pickedUp', coin: coin.id, amount });
    ctx.emit({ ch: 'phone', player, e: 'bagChanged' });
  } else c.npc.purse += amount;
}

const playerChar = (w: World, p: PlayerId) =>
  w.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ?? null;

/** `pickUp` commands: walk to the nearest pickable coin's side spot (SPEC §6.9). */
function commands(ctx: StepContext): void {
  const w = ctx.world;
  if (w.phase !== 'play') return;
  for (const cmd of ctx.commands) {
    if (cmd.k !== 'pickUp') continue;
    const c = playerChar(w, cmd.player);
    if (!c) continue;
    const coin = pickableCoin(w, c, ctx.content);
    if (!coin) continue;
    c.activity = {
      k: 'pickingUp',
      coin: coin.id,
      stage: 'walk',
      // During the walk `until` is when a blocked walk gives up.
      until: w.tick + ctx.ticks(T.walkGiveUpMs),
      spot: sideSpot(ctx.content, coin.to, c),
    };
  }
}

/** NPCs now and then drop a coin by themselves (SPEC §6.10, `coins.dropPerMin` each). */
function drops(ctx: StepContext): void {
  const w = ctx.world;
  const b = ctx.content.balance.coins;
  if (w.phase !== 'play' || b.dropPerMin <= 0) return;
  const p = (b.dropPerMin * STEP_MS) / 60_000;
  const rng = ctx.rng('coinDrop');
  for (const c of [...w.characters]) {
    if (c.control.k !== 'npc' || c.npc.state !== 'wandering' || c.activity.k !== 'free') continue;
    const leg = c.npc.nav?.leg;
    if (leg === 'entry' || leg === 'exit' || c.npc.purse < b.dropValue) continue;
    if (Math.hypot(c.vx, c.vy) < T.dropMinSpeed) continue;
    if (rng.next() >= p) continue;
    c.npc.purse -= b.dropValue;
    const at = {
      id: -1,
      x: c.x - Math.cos(c.facing) * T.dropBehind,
      y: c.y - Math.sin(c.facing) * T.dropBehind,
      vx: 0,
      vy: 0,
      r: 0,
    };
    collide(ctx.content.layout, at, true, w.gateOpen, TOSS_TUNING.coinRadius);
    const to = { x: at.x, y: at.y };
    const coin: Coin = {
      id: w.nextId++,
      by: c.id,
      from: to,
      to: { ...to },
      thrownAt: w.tick,
      landsAt: w.tick,
      claimedBy: null,
      source: 'drop',
      spot: null,
      // It never notices its own coin.
      rolled: [c.id],
    };
    w.coins.push(coin);
    ctx.emit({ ch: 'tv', e: 'coinDropped', coin: coin.id, by: c.id, at: { ...to } });
  }
}

/** Claim rolls for one lying coin nobody is picking up yet (SPEC §6.9; §11 #46 second claimants). */
function rolls(ctx: StepContext, coin: Coin): void {
  const w = ctx.world;
  const b = ctx.content.balance.coins;
  const rolled = (coin.rolled ??= []);
  const passed: { c: Character; d: number }[] = [];
  const rng = ctx.rng('coins');
  for (const c of w.characters) {
    if (rolled.includes(c.id) || !canClaim(c)) continue;
    const d = dist(c, coin.to);
    if (d > b.claimRange) continue;
    rolled.push(c.id);
    if (rng.next() < c.npc.personality.distractibility * b.claimMult) passed.push({ c, d });
  }
  if (passed.length === 0) return;
  passed.sort((x, y) => x.d - y.d || x.c.id - y.c.id);
  let n = claimants(w, coin).length;
  for (const { c } of passed) {
    if (n >= T.maxNpcClaimants) break;
    // Nobody on it yet: the nearest passer claims it. Someone is: now and then a second goes too.
    if (n > 0 && rng.next() >= T.secondClaimChance) continue;
    claim(ctx, coin, c);
    n++;
  }
}

/** A player's Pick up walk: at the normal walk, to the side spot; the stick cancels it. */
function walk(ctx: StepContext, c: Character, spot: Vec2, coin: Coin | null): void {
  const w = ctx.world;
  const a = c.activity;
  if (a.k !== 'pickingUp') return;
  const move = c.control.k === 'player' ? ctx.inputs.get(c.control.playerId)?.move : null;
  const stick = move ? Math.hypot(move.x, move.y) : 0;
  if (c.control.k !== 'player' || stick >= TUNING.stick.dead || w.phase !== 'play') {
    c.activity = { k: 'free' }; // cancelled: the coin stays where it is
    return;
  }
  const d = dist(c, spot);
  if (d <= T.arrive || (w.tick >= a.until && d <= T.arrive * 4)) return arrive(ctx, c, coin);
  if (w.tick >= a.until) {
    c.activity = { k: 'free' }; // blocked: give up
    return;
  }
  // Input eased toward a stop this step; this eases back toward the walk (the same acceleration).
  const speed =
    ctx.content.balance.movement.walk * (d < T.slowRadius ? Math.max(0.3, d / T.slowRadius) : 1);
  easeVelocity(c, ((spot.x - c.x) / d) * speed, ((spot.y - c.y) / d) * speed);
}

/** Step: pick-up commands, drops, claims, walks, then the look-down and bend for everyone. */
export function stepCoins(ctx: StepContext): void {
  const w = ctx.world;
  commands(ctx);
  drops(ctx);
  const byId = new Map(w.coins.map((k) => [k.id, k]));
  // A claim whose claimant was pulled away (a catch, a guard call, the round's end) lapses.
  for (const coin of w.coins) {
    if (coin.claimedBy === null) continue;
    const c = w.characters.find((x) => x.id === coin.claimedBy);
    const a = c?.activity;
    const on =
      c &&
      ((c.npc.state === 'chasingCoin' && c.npc.nav?.coin === coin.id) ||
        (a?.k === 'pickingUp' && a.coin === coin.id));
    if (!on) coin.claimedBy = null;
  }
  if (w.phase === 'play') {
    for (const coin of w.coins) if (lying(w, coin) && !pickerOf(w, coin)) rolls(ctx, coin);
  }
  // Walks and arrivals, in id order (the race's tie-break), then the look-down and bend.
  for (const c of w.characters) {
    const a = c.activity;
    if (a.k === 'pickingUp') {
      const coin = byId.get(a.coin) ?? null;
      if (a.stage === 'walk') walk(ctx, c, a.spot ?? coin?.to ?? c, coin);
      else if (w.tick >= a.until) {
        if (a.stage === 'look') {
          c.activity = {
            ...a,
            stage: 'bend',
            until: w.tick + ctx.ticks(ctx.content.balance.coins.pickUpMs),
          };
        } else complete(ctx, c, coin);
      } else {
        // Stationary while looking down and bending, NPC or player (§6.10).
        easeVelocity(c, 0, 0);
      }
    } else if (c.npc.state === 'chasingCoin' && c.npc.nav?.coin != null) {
      const nav = c.npc.nav;
      if (c.control.k === 'npc' && nav.path.length === 0)
        arrive(ctx, c, byId.get(nav.coin!) ?? null);
    }
  }
}

// The TV shows the look-down and the bend from the activity alone, the same for NPCs and players
// (SPEC §6.11); the walk there is an ordinary walk.
POSE_OVERRIDES.push((c) => {
  const a = c.activity;
  if (a.k !== 'pickingUp') return null;
  if (a.stage === 'look') return 'coinLook';
  if (a.stage === 'bend') return 'coinPickUp';
  return null;
});
