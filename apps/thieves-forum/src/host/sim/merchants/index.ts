// Merchants and stall theft (SPEC §6.6, §6.7, §6.9 merchant side, §6.12 merchant calls; §12.3 step 4).
// Each open stall gets its stock (rows full, the rest as back stock) and one merchant on the first step.
// Every step: the phone's grab / dialog commands, auto-browse (standing in front of a counter browses
// it, TF8-fix-1), completed grabs (item to the pack, `stallChanged` only on the TV), then each merchant:
// his serving queue, the task he's on (serve with a dialog for players, nod, fetch, show, leave on the
// counter, out from behind the counter, and with nobody to serve the idle cycle: refill, wait, call out,
// check the back shelf), and the glance (only at someone at his counter he isn't facing: wind-up beat,
// then the look; a look landing on a live grab at his own stall is a merchant catch → shout + alert).
// TF8-fix-2 (C4, SPEC §11 #39, #43): a grab he sees (in his front arc, or by the customer he attends)
// is caught at once with no glance, unless he is serving another customer (then counter and back shelf
// are open to the others); Ask about is a ~3 s shelf trip with the asker's one safe counter grab; a
// commotion near his stall and timed restock trips take him out round the counter end (never through it).
// TF8-fix-4 (C4 second report, SPEC §11 #47): while he serves another customer his glances come every
// `servingGlanceIntervalMs`; while he is out he glances back at his stall every `awayGlanceIntervalMs`
// (a look landing on a live grab there is a merchant catch); Ask about has no safe grab: no glance while
// he fetches, and from his turn back toward the counter his sight catches any grab in his front arc.
// TF8-fix-6 (C5, SPEC §11 #49): the catches use `seesThief` (`sight.ts`), the rule that also refuses a
// start and sets the stall view's `watched`; the view is re-sent when that changes for a player at it.
// TF8-fix-7 (C5 follow-up, SPEC §11 #51, #52): before his own move lets him see a customer he didn't see
// he gives the glance's wind-up (`turn.ts`): the tasks whose end turns him ask `due` first, and `step`
// holds back any other turn that would; a due restock trip waits until nobody is at his counter.
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import type { Rng } from '@pcg/game-kit';
import { MERCHANT_LINES } from '../../../content/merchantLines';
import type { Balance, ItemId, Range, StallSlotDef, Vec2 } from '../../../content/types';
import { guards } from '../guards';
import { holds } from '../holds';
import {
  fillSlot,
  packWeightOf,
  refillFor,
  returnReserve,
  slotState,
  stalls,
  stockReserve,
  takeReserve,
  THEFT_HOOKS,
  tileGrabMs,
} from '../stalls';
import type { StepContext } from '../systems';
import {
  STEP_MS,
  type Character,
  type EntityId,
  type Merchant,
  type PlayerId,
  type SimCommand,
  type Stall,
  type StallId,
  type World,
} from '../types';
import { browseZoneStall, toCustomerLine } from './browse';
import { newCommotions } from './commotion';
import { glanceIntervalTicks, pickGlanceTarget, strongestSuspicion } from './glance';
import {
  behindCounter,
  behindStall,
  endOnLine,
  inFrontArc,
  inSight,
  outFront,
  seesThief,
  shelfOpenFor,
  sideToward,
  sightExempt,
} from './sight';
import { MERCHANT_TUNING as T } from './tuning';
import {
  due,
  endTurn,
  isWarning,
  startTurn,
  stallAim,
  turning,
  unseenOf,
  windupTicks,
  type WouldSee,
} from './turn';
import type { AwayReason, MerchantDesk, MerchantsApi, MerchantTask } from './types';

export type { AwayReason, MerchantDesk, MerchantsApi, MerchantTask } from './types';
export {
  glanceIntervalTicks,
  pickGlanceTarget,
  strongestSuspicion,
  suspicionFactor,
  type GlanceCandidate,
} from './glance';
export { browseZoneStall, inBrowseZone, keepsBrowsing, toCustomerLine } from './browse';
export { callingOut, callOutPull } from './callOut';
export { commotionsNow, newCommotions, type Commotion } from './commotion';
export {
  attending,
  behindCounter,
  behindStall,
  counterEndX,
  crossesCounter,
  endOnLine,
  inFrontArc,
  inSight,
  notYetSeen,
  outFront,
  seesThief,
  servingOther,
  shelfOpenFor,
} from './sight';
export { MERCHANT_TUNING } from './tuning';

const DT = STEP_MS / 1000;
/** Facing the counter's customers (+y, the lane) and the back shelf (−y). */
const FACE_COUNTER = Math.PI / 2;
const FACE_SHELF = -Math.PI / 2;
/** Moving faster than this (tiles/s) reads as walking. */
const MOVING = 0.05;

// ---- lookups -----------------------------------------------------------------------------------

const charOf = (w: World, id: EntityId | null) =>
  id === null ? null : (w.characters.find((c) => c.id === id) ?? null);
const stallOf = (w: World, id: StallId) => w.stalls.find((s) => s.id === id) ?? null;
const merchantOf = (w: World, id: EntityId) => w.merchants.find((m) => m.id === id) ?? null;
const slotIn = (s: Stall | null, slot: number) => s?.slots.find((x) => x.slot === slot) ?? null;
const defOf = (ctx: StepContext, s: Stall) => ctx.content.layout.stalls[s.id]!;
const playerOf = (c: Character): PlayerId | null =>
  c.control.k === 'player' ? c.control.playerId : null;
const rngOf = (ctx: StepContext, m: Merchant): Rng => ctx.rng(`merchant:${m.stall}`);
const between = (rng: Rng, [lo, hi]: readonly [number, number]) => lo + (hi - lo) * rng.next();

function desk(m: Merchant): MerchantDesk {
  return (m.desk ??= { queue: [], served: [], task: { k: 'idle' }, leftOut: null });
}

/** The stall a character is at: browsing it (auto-browse or an NPC), or mid-grab on one of its slots. */
function stallAt(w: World, c: Character): StallId | null {
  if (c.activity.k === 'holding') {
    const id = c.activity.hold;
    const h = w.holds.find((x) => x.id === id);
    return h?.target.k === 'item' ? h.target.stall : null;
  }
  if (c.control.k === 'player' && c.browseAt != null) return c.browseAt;
  if (c.activity.k === 'browsing') return c.activity.stall;
  return null;
}

/**
 * The stall a character is browsing (TF8-fix-1, SPEC §6.6 auto-browse): in front of its counter or
 * mid-grab there; null otherwise. What the wiring keeps the phone's stall sheet open for.
 */
export function browsingStall(world: World, char: EntityId): StallId | null {
  const c = charOf(world, char);
  return c ? stallAt(world, c) : null;
}

/** Holding a GRAB at `stall`. */
function grabbingAt(w: World, c: Character, stall: StallId): boolean {
  return c.activity.k === 'holding' && stallAt(w, c) === stall;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const counterSpot = (d: StallSlotDef, x: number): Vec2 => ({
  x: clamp(x, d.customer.x0, d.customer.x1),
  y: d.merchantCounterY,
});
const shelfSpot = (d: StallSlotDef, x: number): Vec2 => ({
  x: clamp(x, d.customer.x0, d.customer.x1),
  y: d.merchantShelfY,
});

/** Where along the stall a slot sits (x): its row's spots spread evenly along the counter. */
function slotX(d: StallSlotDef, s: Stall, slot: number): number {
  const sl = slotIn(s, slot);
  const row = s.slots.filter((x) => x.row === (sl?.row ?? 'counter') && !x.forward);
  const i = Math.max(
    0,
    row.findIndex((x) => x.slot === slot),
  );
  return d.customer.x0 + ((d.customer.x1 - d.customer.x0) * (i + 0.5)) / Math.max(1, row.length);
}

/** Sets his velocity toward `to` (arriving exactly); true once he's there. */
function walk(ctx: StepContext, m: Merchant, to: Vec2): boolean {
  const dx = to.x - m.x;
  const dy = to.y - m.y;
  const d = Math.hypot(dx, dy);
  if (d <= T.arrive) {
    m.vx = 0;
    m.vy = 0;
    return true;
  }
  const v = Math.min(ctx.content.balance.merchants.walkSpeed, d / DT);
  m.vx = (dx / d) * v;
  m.vy = (dy / d) * v;
  m.facing = Math.atan2(dy, dx);
  return false;
}

function stand(m: Merchant, facing: number): void {
  m.vx = 0;
  m.vy = 0;
  m.facing = facing;
}

// ---- creation (first step) ---------------------------------------------------------------------

function createMerchant(ctx: StepContext, s: Stall): Merchant {
  const w = ctx.world;
  const d = defOf(ctx, s);
  const m: Merchant = {
    id: w.nextId++,
    x: (d.customer.x0 + d.customer.x1) / 2,
    y: d.merchantCounterY,
    vx: 0,
    vy: 0,
    r: ctx.content.balance.movement.bodyRadius,
    rig: 'merchant',
    stall: s.id,
    facing: FACE_COUNTER,
    gait: 'idle',
    pose: 'idle',
    spot: 'counter',
    helping: null,
    glance: null,
    nextGlanceAt: 0,
    suspicion: [],
    carrying: null,
    coin: null,
    shouting: null,
    desk: { queue: [], served: [], task: { k: 'idle' }, leftOut: null },
  };
  m.nextGlanceAt =
    w.tick + glanceIntervalTicks(rngOf(ctx, m), ctx.content.balance.merchants, 1, ctx.ticks);
  return m;
}

/**
 * Stocks every open stall (rows full, the rest as back stock, SPEC §6.5) and gives it its merchant
 * (§6.6), once per round.
 */
export function initStalls(ctx: StepContext): void {
  const w = ctx.world;
  for (const s of w.stalls) {
    if (!s.open || s.merchant !== null) continue;
    if (s.slots.length === 0) s.slots = stalls.stock(ctx.rng('stock'), s.shop, ctx.content);
    s.reserve ??= stockReserve(s.slots, s.shop, ctx.content);
    const m = createMerchant(ctx, s);
    w.merchants.push(m);
    s.merchant = m.id;
  }
}

// ---- dialog (SPEC §6.6) ------------------------------------------------------------------------

function closeDialog(ctx: StepContext, m: Merchant): void {
  const t = desk(m).task;
  if (t.k !== 'serve' || !t.dialog) return;
  t.dialog = false;
  const c = charOf(ctx.world, t.customer);
  const p = c && playerOf(c);
  if (p) ctx.emit({ ch: 'phone', player: p, e: 'dialog', open: false, stall: m.stall });
}

function served(m: Merchant, who: EntityId): void {
  const dk = desk(m);
  if (!dk.served.includes(who)) dk.served.push(who);
}

function setTask(m: Merchant, task: MerchantTask): void {
  desk(m).task = task;
  m.helping =
    task.k === 'serve' ||
    task.k === 'show' ||
    task.k === 'nod' ||
    (task.k === 'fetch' && task.customer !== null)
      ? task.customer
      : null;
}

/** The short nod that ends serving `customer` (SPEC §6.6, TF8-fix-1), then the next customer. */
function nodTo(ctx: StepContext, m: Merchant, customer: EntityId): void {
  served(m, customer);
  const until = ctx.world.tick + ctx.ticks(ctx.content.balance.merchants.nodMs);
  setTask(m, { k: 'nod', customer, until });
}

/** The first customer at his counter he hasn't helped yet. */
const nextOf = (m: Merchant): EntityId | undefined =>
  desk(m).queue.find((id) => !desk(m).served.includes(id));

/**
 * Whom he sees once he faces his counter, turning where he stands or at its line at `x`, or by going
 * over to serve them next (SPEC §6.6, §11 #51).
 */
function facingCounter(ctx: StepContext, m: Merchant, x = m.x): WouldSee {
  const arc = ctx.content.balance.merchants.frontArcDeg;
  const here = { x: m.x, y: m.y, facing: FACE_COUNTER };
  const there = {
    ...counterSpot(ctx.content.layout.stalls[m.stall]!, x),
    facing: FACE_COUNTER,
  };
  const next = nextOf(m);
  return (c) =>
    c.id === next || inFrontArc(here, c.x, c.y, arc) || inFrontArc(there, c.x, c.y, arc);
}

/** Whom he sees as he stands once he serves nobody (showing an item ends). */
const asHeStands =
  (ctx: StepContext, m: Merchant): WouldSee =>
  (c) =>
    inFrontArc(m, c.x, c.y, ctx.content.balance.merchants.frontArcDeg);

/**
 * His service of `customer` is over (they left, the dialog closed). With others at his counter he didn't
 * watch meanwhile he warns them first (SPEC §6.6, §11 #51), and the exemption lasts until it ends: he
 * stays with `customer` as in a nod. Else he is free at once.
 */
function endServing(ctx: StepContext, m: Merchant, customer: EntityId): void {
  const unseen = unseenOf(ctx, m, facingCounter(ctx, m));
  if (unseen.length === 0) return setTask(m, { k: 'idle' });
  setTask(m, { k: 'nod', customer, until: ctx.world.tick });
  startTurn(ctx, m, unseen);
}

/** Done at the back shelf: after a warning he turns round to his counter on that step (§11 #51). */
function leaveShelf(m: Merchant): void {
  m.spot = 'counter';
  if (turning(m).just) stand(m, FACE_COUNTER);
  setTask(m, { k: 'idle' });
}

/** "Just browsing" (SPEC §6.6): suspicion of `of` for `decayMs`; his next glance comes sooner. */
function suspectOf(ctx: StepContext, m: Merchant, of: EntityId): void {
  const b = ctx.content.balance.merchants;
  const decay = ctx.ticks(b.suspicion.decayMs);
  const until = ctx.world.tick + decay;
  const e = m.suspicion.find((s) => s.of === of);
  if (e) e.until = until;
  else m.suspicion.push({ of, until });
  if (m.glance === null) {
    const next =
      ctx.world.tick + glanceIntervalTicks(rngOf(ctx, m), b, b.suspicion.glanceMult, ctx.ticks);
    m.nextGlanceAt = Math.min(m.nextGlanceAt, next);
  }
}

// ---- carrying, leaving on the counter, returning to the shelf (SPEC §6.6) ----------------------

/** The shelf slot he's carrying, if any. */
function carriedSlot(m: Merchant): number | null {
  const t = desk(m).task;
  if (m.carrying === null) return null;
  return t.k === 'show' || t.k === 'fetch' ? t.slot : null;
}

/** Lays the carried item on the counter: grabbable there at its normal time until he returns it. */
function layOut(ctx: StepContext, m: Merchant, slot: number): void {
  const sl = slotIn(stallOf(ctx.world, m.stall), slot);
  m.carrying = null;
  if (!sl || sl.item === null) return;
  sl.row = 'counter';
  sl.forward = true;
  desk(m).leftOut = slot;
  ctx.emit({ ch: 'tv', e: 'stallChanged', stall: m.stall });
}

/** Distracted while carrying: maybe leave it on the counter, else put it straight back. */
function dropCarried(ctx: StepContext, m: Merchant): void {
  const t = desk(m).task;
  if (t.k === 'refill' && m.carrying !== null) {
    // A refill he didn't finish goes back into back stock.
    const s = stallOf(ctx.world, m.stall);
    if (s) returnReserve(s, t.item);
    m.carrying = null;
    return;
  }
  const slot = carriedSlot(m);
  if (slot === null) return;
  if (rngOf(ctx, m).next() < ctx.content.balance.merchants.leaveOutChance) layOut(ctx, m, slot);
  else m.carrying = null;
}

/** Picks the left-out item back up off the counter and walks it to the shelf. */
function startStow(ctx: StepContext, m: Merchant): boolean {
  const dk = desk(m);
  const slot = dk.leftOut;
  if (slot === null) return false;
  const sl = slotIn(stallOf(ctx.world, m.stall), slot);
  if (!sl || sl.item === null || !sl.forward) {
    dk.leftOut = null; // grabbed or bought meanwhile
    return false;
  }
  if (sl.heldBy !== null) return false; // someone's hand is on it: wait
  sl.row = 'shelf';
  sl.forward = false;
  dk.leftOut = null;
  m.carrying = sl.item;
  ctx.emit({ ch: 'tv', e: 'stallChanged', stall: m.stall });
  setTask(m, { k: 'fetch', phase: 'stow', slot, customer: null });
  return true;
}

/** A shelf slot he could fetch now (has an item, nobody holding it). */
function fetchable(s: Stall, slot: number): boolean {
  const sl = slotIn(s, slot);
  return !!sl && sl.row === 'shelf' && sl.item !== null && sl.heldBy === null;
}

// ---- out from behind the counter (SPEC §6.6, §6.7, §6.9) ---------------------------------------

/** Ticks to walk `d` tiles at his walking speed (rounded up, plus the arrival step). */
const walkTicks = (ctx: StepContext, d: number) =>
  Math.ceil(d / (ctx.content.balance.merchants.walkSpeed * DT)) + 1;

/** A restock trip's wait behind the stall, so his whole time out stays within `restock.maxMs`. */
function restockWaitTicks(ctx: StepContext, d: StallSlotDef): number {
  const out = d.merchantCounterY - behindStall(d, -1).y;
  const max = ctx.ticks(ctx.content.balance.merchants.restock.maxMs);
  return Math.max(0, max - 2 * walkTicks(ctx, out) - 2);
}

/**
 * Sends him out from behind his counter (TF8-fix-2: always round the counter end on the side toward
 * where he's going, never through the counter, SPEC §6.6). `to` is where he goes out front (an NPC, a
 * coin); a commotion stands him just out front looking at `lookAt`; a restock trip takes him round
 * behind the stall. He waits `wait` ticks there, then walks back the same way. He counts as out (`away`,
 * back shelf open) only once he has left the space behind his counter.
 */
function sendAway(
  ctx: StepContext,
  m: Merchant,
  reason: AwayReason,
  opts: { to?: Vec2; lookAt?: Vec2; wait: number },
): void {
  const s = stallOf(ctx.world, m.stall);
  if (!s) return;
  const d = defOf(ctx, s);
  // Until he heads home he sees only the customers he sees now (SPEC §6.6, §11 #51).
  const arc = ctx.content.balance.merchants.frontArcDeg;
  const saw = ctx.world.characters
    .filter((c) => stallAt(ctx.world, c) === m.stall && inSight(m, c, arc))
    .map((c) => c.id);
  desk(m).turn = null;
  dropCarried(ctx, m);
  closeDialog(ctx, m);
  m.glance = null;
  const home = counterSpot(d, m.x);
  const goal = opts.to ?? opts.lookAt ?? { x: m.x, y: m.y };
  const side = sideToward(d, reason === 'restock' ? m.x : goal.x);
  let path: Vec2[];
  let back: Vec2[];
  if (reason === 'restock') {
    path = [endOnLine(d, side), behindStall(d, side)];
    back = [endOnLine(d, side), home];
  } else if (m.y > d.counterY && opts.to) {
    // Already out front (called again): straight there, then back round the end.
    path = [{ ...opts.to }];
    back = [
      outFront(d, side),
      endOnLine(d, side),
      counterSpot(d, d.footprint.x + d.footprint.w / 2),
    ];
  } else {
    path = [endOnLine(d, side), outFront(d, side), ...(opts.to ? [{ ...opts.to }] : [])];
    back = [outFront(d, side), endOnLine(d, side), home];
  }
  setTask(m, {
    k: 'away',
    reason,
    path,
    back,
    until: opts.wait, // a duration until he gets there, then the tick he leaves
    waiting: false,
    saw,
    ...(opts.lookAt ? { lookAt: { ...opts.lookAt } } : {}),
  });
  m.spot = behindCounter(d, m.x, m.y) ? 'counter' : 'away';
  if (reason === 'coin') ctx.emit({ ch: 'tv', e: 'merchantQuestion', merchant: m.id });
}

/** He starts for home: his trip's warning is over, or nobody needed one (SPEC §6.6, §11 #51). */
function headHome(ctx: StepContext, m: Merchant, t: Extract<MerchantTask, { k: 'away' }>): void {
  if (turning(m).just) t.warned = true;
  t.until = Math.min(t.until, ctx.world.tick);
  delete t.saw;
}

function stepAway(ctx: StepContext, m: Merchant, t: Extract<MerchantTask, { k: 'away' }>): void {
  const w = ctx.world;
  const d = defOf(ctx, stallOf(w, m.stall)!);
  const where = () => void (m.spot = behindCounter(d, m.x, m.y) ? 'counter' : 'away');
  if (t.path.length > 0) {
    if (walk(ctx, m, t.path[0]!)) t.path.shift();
    where();
    if (t.path.length > 0) return;
  }
  if (!t.waiting) {
    t.waiting = true;
    t.until += w.tick;
  }
  // Before he starts back he warns whoever he doesn't see; after a restock trip that waits until he is
  // behind his counter again, below (SPEC §6.6, §11 #51).
  const restock = t.reason === 'restock';
  const waits =
    t.saw !== undefined && !restock ? !due(ctx, m, t.until, () => true) : w.tick < t.until;
  if (waits) {
    // Looking toward the commotion (or the NPC who called); behind the stall he faces away from it.
    const look = t.lookAt;
    if (restock) stand(m, FACE_SHELF);
    else if (look && Math.hypot(look.x - m.x, look.y - m.y) > 1e-6)
      stand(m, Math.atan2(look.y - m.y, look.x - m.x));
    else stand(m, m.facing);
    return where();
  }
  if (!restock && t.saw) headHome(ctx, m, t);
  if (m.coin !== null) {
    const coin = m.coin;
    m.coin = null;
    const i = w.coins.findIndex((c) => c.id === coin);
    if (i >= 0) w.coins.splice(i, 1);
    ctx.emit({ ch: 'tv', e: 'coinPicked', coin, by: m.id });
  }
  if (t.saw && t.back.length === 1) {
    stand(m, m.facing);
    where();
    if (!due(ctx, m, w.tick, () => true)) return;
    headHome(ctx, m, t);
  }
  if (t.back.length > 0 && walk(ctx, m, t.back[0]!)) t.back.shift();
  where();
  if (t.back.length === 0) {
    // Back behind his counter: the shelf is out of reach again (holds cancel any reach, SPEC §6.7).
    m.spot = 'counter';
    stand(m, FACE_COUNTER);
    if (t.reason === 'restock') scheduleRestock(ctx, m);
    setTask(m, { k: 'idle' });
  }
}

/** His next restock trip (SPEC §6.6, §7 "Restock trip"): a random interval from now. */
function scheduleRestock(ctx: StepContext, m: Merchant): void {
  const rng = ctx.rng(`restock:${m.stall}`);
  desk(m).restockAt =
    ctx.world.tick + ctx.ticks(between(rng, ctx.content.balance.merchants.restock.intervalMs));
}

/**
 * A shout or a catch near his stall (SPEC §6.6 commotion): a chance per event within the radius
 * (`merchants.commotion`) that he steps out round the counter end to look toward it for a few seconds.
 * Not while he's already out or shouting himself.
 */
function stepOutFor(ctx: StepContext, m: Merchant, at: Vec2): void {
  const s = stallOf(ctx.world, m.stall);
  if (!s || m.shouting !== null || desk(m).task.k === 'away') return;
  const c = ctx.content.balance.merchants.commotion;
  if (toCustomerLine(defOf(ctx, s), at.x, at.y) > c.radius) return;
  const rng = ctx.rng(`commotion:${m.stall}`);
  if (rng.next() >= c.chance) return;
  const wait = ctx.ticks(between(rng, c.ms));
  if (IDLE_TASKS.has(desk(m).task.k)) abandonIdle(ctx, m);
  sendAway(ctx, m, 'commotion', { lookAt: at, wait });
}

// ---- the idle cycle (SPEC §6.6, TF8-fix-1) -----------------------------------------------------

const IDLE_TASKS: ReadonlySet<MerchantTask['k']> = new Set([
  'wait',
  'callOut',
  'shelfCheck',
  'refill',
]);

/** Drops an idle activity (a customer arrived, a catch, a call away); a refill goes back to stock. */
function abandonIdle(ctx: StepContext, m: Merchant): void {
  if (!IDLE_TASKS.has(desk(m).task.k)) return;
  dropCarried(ctx, m);
  m.spot = 'counter';
  setTask(m, { k: 'idle' });
}

/** The first empty slot he can refill from back stock, and with what. */
function refillTarget(ctx: StepContext, s: Stall): { slot: number; item: ItemId } | null {
  for (const sl of s.slots) {
    const item = refillFor(s, sl, ctx.content);
    if (item !== null) return { slot: sl.slot, item };
  }
  return null;
}

/**
 * With nobody to serve he picks his next activity: refilling an empty slot comes first (SPEC §6.5,
 * "the next time he is not busy"), else wait, call out or check the back shelf by balance weight.
 */
function startIdle(ctx: StepContext, m: Merchant, s: Stall): void {
  const w = ctx.world;
  const b = ctx.content.balance.merchants;
  const refill = refillTarget(ctx, s);
  if (refill) {
    setTask(m, { k: 'refill', phase: 'fetch', slot: refill.slot, item: refill.item, until: -1 });
    return;
  }
  const rng = rngOf(ctx, m);
  const wt = b.idle.weights;
  const roll = rng.next() * (wt.wait + wt.callOut + wt.shelfCheck);
  if (roll >= wt.wait + wt.callOut) {
    const shelf = s.slots.filter((x) => x.row === 'shelf' && !x.forward && x.heldBy === null);
    const full = shelf.filter((x) => x.item !== null);
    if (full.length > 0 && shelf.length > 1) {
      const from = full[rng.int(0, full.length - 1)]!;
      const others = shelf.filter((x) => x.slot !== from.slot);
      const to = others[rng.int(0, others.length - 1)]!;
      // `until` and `moveAt` hold durations until he reaches the shelf (then ticks).
      setTask(m, {
        k: 'shelfCheck',
        from: from.slot,
        to: to.slot,
        until: ctx.ticks(between(rng, b.idle.shelfCheckMs)),
        arrived: false,
        moved: false,
      });
      return;
    }
  }
  if (roll >= wt.wait && roll < wt.wait + wt.callOut) {
    setTask(m, { k: 'callOut', until: w.tick + ctx.ticks(between(rng, b.idle.callOutMs)) });
    ctx.emit({ ch: 'tv', e: 'merchantCallOut', by: m.id });
    return;
  }
  setTask(m, { k: 'wait', until: w.tick + ctx.ticks(between(rng, b.idle.waitMs)) });
}

/** Moves the item in shelf slot `from` to `to` (a swap when `to` holds one); emits `stallChanged`. */
function moveShelfItem(ctx: StepContext, s: Stall, from: number, to: number): void {
  const a = slotIn(s, from);
  const c = slotIn(s, to);
  if (!a || !c || a.row !== 'shelf' || c.row !== 'shelf' || a.forward || c.forward) return;
  if (a.heldBy !== null || c.heldBy !== null || a.item === null) return;
  [a.item, c.item] = [c.item, a.item];
  [a.stocked, c.stocked] = [c.stocked, a.stocked];
  ctx.emit({ ch: 'tv', e: 'stallChanged', stall: s.id });
}

function stepIdleTask(
  ctx: StepContext,
  m: Merchant,
  s: Stall,
  t: Extract<MerchantTask, { k: 'wait' | 'callOut' | 'shelfCheck' | 'refill' }>,
): void {
  const w = ctx.world;
  const d = defOf(ctx, s);
  switch (t.k) {
    case 'wait':
    case 'callOut':
      m.spot = 'counter';
      if (!walk(ctx, m, counterSpot(d, m.x))) return;
      stand(m, FACE_COUNTER);
      if (w.tick >= t.until) setTask(m, { k: 'idle' });
      return;
    case 'shelfCheck': {
      m.spot = 'shelf';
      if (!t.arrived) {
        if (!walk(ctx, m, shelfSpot(d, slotX(d, s, t.from)))) return;
        t.arrived = true;
        t.until += w.tick;
      }
      stand(m, FACE_SHELF);
      const moveAt = t.until - ctx.ticks(ctx.content.balance.merchants.idle.shelfCheckMs[0] / 2);
      if (!t.moved && w.tick >= moveAt) {
        t.moved = true;
        moveShelfItem(ctx, s, t.from, t.to);
      }
      if (due(ctx, m, t.until, facingCounter(ctx, m))) leaveShelf(m);
      return;
    }
    case 'refill': {
      const sl = slotIn(s, t.slot);
      if (t.phase === 'fetch') {
        m.spot = 'shelf';
        if (!sl || sl.item !== null) return setTask(m, { k: 'idle' });
        if (t.until < 0) {
          if (!walk(ctx, m, shelfSpot(d, slotX(d, s, t.slot)))) return;
          t.until = w.tick + ctx.ticks(ctx.content.balance.merchants.idle.fetchMs);
        }
        stand(m, FACE_SHELF);
        // A shelf spot is right there: he turns to the counter only after filling it (below).
        const ready =
          sl.row === 'shelf'
            ? w.tick >= t.until
            : due(ctx, m, t.until, facingCounter(ctx, m, slotX(d, s, t.slot)));
        if (!ready) return;
        if (turning(m).just) stand(m, FACE_COUNTER);
        if (!takeReserve(s, t.item)) return setTask(m, { k: 'idle' });
        m.carrying = t.item;
        t.phase = 'carry';
        return;
      }
      // carry: to the counter spot (or back along the shelf for a shelf slot)
      const x = slotX(d, s, t.slot);
      const onShelf = sl?.row === 'shelf';
      m.spot = onShelf ? 'shelf' : 'counter';
      if (!walk(ctx, m, onShelf ? shelfSpot(d, x) : counterSpot(d, x))) return;
      stand(m, onShelf ? FACE_SHELF : FACE_COUNTER);
      if (onShelf && !due(ctx, m, w.tick, facingCounter(ctx, m))) return;
      m.carrying = null;
      if (!fillSlot(ctx, s, t.slot, t.item)) returnReserve(s, t.item);
      leaveShelf(m);
      return;
    }
  }
}

// ---- the serving queue and tasks (SPEC §6.6) ---------------------------------------------------

/** Refreshes his queue; returns the customers who arrived this step. */
function updateQueue(w: World, m: Merchant): EntityId[] {
  const dk = desk(m);
  const present = new Set<EntityId>();
  for (const c of w.characters) if (stallAt(w, c) === m.stall) present.add(c.id);
  dk.queue = dk.queue.filter((id) => present.has(id));
  dk.served = dk.served.filter((id) => present.has(id));
  const arrived = [...present].filter((id) => !dk.queue.includes(id));
  dk.queue.push(...arrived);
  m.suspicion = m.suspicion.filter((s) => s.until > w.tick);
  return arrived;
}

function stepTask(ctx: StepContext, m: Merchant, arrived: readonly EntityId[]): void {
  const w = ctx.world;
  const s = stallOf(w, m.stall)!;
  const d = defOf(ctx, s);
  const dk = desk(m);
  const b = ctx.content.balance.merchants;
  const inQueue = (id: EntityId | null) => id !== null && dk.queue.includes(id);
  const next = nextOf(m);

  // A customer to serve interrupts any idle activity (TF8-fix-1).
  if (next !== undefined && IDLE_TASKS.has(dk.task.k)) abandonIdle(ctx, m);

  // A restock trip when it's due and nobody, player or shopper, is at his counter (SPEC §6.6, §11 #52;
  // TF8-fix-7); a refill or a left-out item comes first.
  if (dk.restockAt === undefined) scheduleRestock(ctx, m);
  if (
    w.tick >= dk.restockAt! &&
    dk.queue.length === 0 &&
    dk.leftOut === null &&
    refillTarget(ctx, s) === null &&
    (dk.task.k === 'idle' || (IDLE_TASKS.has(dk.task.k) && dk.task.k !== 'refill'))
  ) {
    abandonIdle(ctx, m);
    sendAway(ctx, m, 'restock', { wait: restockWaitTicks(ctx, d) });
    return;
  }
  const t = dk.task;

  // Another customer arrives while he shows a shelf item: he may leave it on the counter (§6.6).
  if (
    arrived.length > 0 &&
    m.carrying !== null &&
    (t.k === 'show' || (t.k === 'fetch' && t.phase === 'bring'))
  ) {
    if (rngOf(ctx, m).next() < b.leaveOutChance) {
      if (t.customer !== null) served(m, t.customer);
      layOut(ctx, m, t.slot);
      if (t.customer !== null) endServing(ctx, m, t.customer);
      else setTask(m, { k: 'idle' });
      return;
    }
  }

  switch (t.k) {
    case 'idle': {
      if (startStow(ctx, m)) return;
      if (next !== undefined) {
        // One he passed over and doesn't see from here: he warns before he sets off (§11 #51).
        if (!turning(m).covered.has(next) && !due(ctx, m, w.tick, (c) => c.id === next)) return;
        setTask(m, { k: 'serve', customer: next, until: 0, arrived: false, dialog: false });
        return;
      }
      startIdle(ctx, m, s);
      return;
    }
    case 'serve': {
      const c = charOf(w, t.customer);
      if (!c || !inQueue(t.customer)) {
        closeDialog(ctx, m);
        endServing(ctx, m, t.customer);
        return;
      }
      m.spot = 'counter';
      // He follows the customer along the counter (attention by position, SPEC §6.6).
      if (!walk(ctx, m, counterSpot(d, c.x))) return;
      stand(m, FACE_COUNTER);
      if (!t.arrived) {
        t.arrived = true;
        const p = playerOf(c);
        if (p) {
          t.dialog = true;
          t.until = w.tick + ctx.ticks(T.dialogMs);
          ctx.emit({ ch: 'phone', player: p, e: 'dialog', open: true, stall: m.stall });
        } else {
          const [lo, hi] = T.helpMs;
          t.until = w.tick + ctx.ticks(lo + (hi - lo) * rngOf(ctx, m).next());
          // An NPC may call him out from behind the counter (SPEC §6.7 "called away by an NPC").
          if (rngOf(ctx, m).next() < T.npcCallChance) {
            served(m, c.id);
            sendAway(ctx, m, 'npc', {
              to: { x: c.x, y: (d.counterY + c.y) / 2 },
              lookAt: { x: c.x, y: c.y },
              wait: ctx.ticks(T.awayWaitMs),
            });
          }
        }
        return;
      }
      if (w.tick < t.until) return;
      served(m, c.id);
      if (t.dialog) {
        closeDialog(ctx, m); // no pick in time reads as Leave
        endServing(ctx, m, c.id);
        return;
      }
      // Sometimes he brings a shelf item forward to show an NPC (SPEC §6.6); else he nods, done.
      const shelf = s.slots.filter((x) => fetchable(s, x.slot));
      if (shelf.length > 0 && rngOf(ctx, m).next() < b.bringForwardChance) {
        const pick = shelf[rngOf(ctx, m).int(0, shelf.length - 1)]!;
        setTask(m, { k: 'fetch', phase: 'get', slot: pick.slot, customer: c.id });
      } else nodTo(ctx, m, c.id);
      return;
    }
    case 'nod':
      stand(m, FACE_COUNTER);
      if (due(ctx, m, t.until, facingCounter(ctx, m))) setTask(m, { k: 'idle' });
      return;
    case 'fetch': {
      const sl = slotIn(s, t.slot);
      if (t.phase === 'get') {
        m.spot = 'shelf';
        if (!fetchable(s, t.slot) || (t.customer !== null && !inQueue(t.customer))) {
          if (due(ctx, m, w.tick, facingCounter(ctx, m))) leaveShelf(m);
          else stand(m, m.facing);
          return;
        }
        const there = walk(ctx, m, shelfSpot(d, m.x));
        if (there) stand(m, FACE_SHELF);
        else if (t.until === undefined) return;
        // Ask about (TF8-fix-4, SPEC §6.6, §11 #47): his back stays turned until the rolled turn-back after
        // the ask; then he turns back to face the counter (his sight check catches from this step on)
        // and walks the item over. The last 1200 ms are the warning (§11 #51), even while he still walks
        // to the shelf; bringing an item to an NPC he warns them at the shelf.
        const arc = b.frontArcDeg;
        const turned = { x: m.x, y: m.y, facing: FACE_COUNTER };
        const would: WouldSee = (c) =>
          c.id === t.customer || (t.until !== undefined && inFrontArc(turned, c.x, c.y, arc));
        if (!due(ctx, m, t.until ?? w.tick, would) || !there) return;
        m.carrying = sl!.item;
        t.phase = 'bring';
        if (t.until !== undefined || turning(m).just) stand(m, FACE_COUNTER);
        return;
      }
      if (t.phase === 'bring') {
        m.spot = 'counter';
        const c = charOf(w, t.customer);
        if (!c || !inQueue(t.customer)) {
          if (!due(ctx, m, w.tick, asHeStands(ctx, m))) return stand(m, m.facing);
          setTask(m, { k: 'fetch', phase: 'stow', slot: t.slot, customer: null });
          return;
        }
        if (!walk(ctx, m, counterSpot(d, c.x))) return;
        stand(m, FACE_COUNTER);
        setTask(m, {
          k: 'show',
          slot: t.slot,
          customer: c.id,
          until: w.tick + ctx.ticks(T.showMs),
        });
        return;
      }
      // stow
      m.spot = 'shelf';
      if (!walk(ctx, m, shelfSpot(d, m.x))) return;
      stand(m, FACE_SHELF);
      m.carrying = null;
      if (due(ctx, m, w.tick, facingCounter(ctx, m))) leaveShelf(m);
      return;
    }
    case 'show': {
      stand(m, FACE_COUNTER);
      if (!due(ctx, m, inQueue(t.customer) ? t.until : w.tick, asHeStands(ctx, m))) return;
      if (inQueue(t.customer)) served(m, t.customer);
      setTask(m, { k: 'fetch', phase: 'stow', slot: t.slot, customer: null });
      return;
    }
    case 'away':
      return stepAway(ctx, m, t);
    default:
      return stepIdleTask(ctx, m, s, t);
  }
}

// ---- glance and merchant catches (SPEC §6.6, §6.7) ---------------------------------------------

/** The customer he's standing facing (serving, showing, nodding to), or null. */
function facedCustomer(m: Merchant): EntityId | null {
  if (Math.hypot(m.vx, m.vy) > MOVING) return null;
  const t = desk(m).task;
  if (t.k === 'serve') return t.arrived ? t.customer : null;
  return t.k === 'show' || t.k === 'nod' ? t.customer : null;
}

/**
 * Whom a glance would be aimed at now (TF8-fix-1), or null: see `pickGlanceTarget`. Since TF8-fix-2
 * someone in his front arc counts as faced (he already watches them), unless he is serving another
 * customer, when the glance is the only watch on them (SPEC §6.6).
 */
function glanceTargetOf(ctx: StepContext, m: Merchant): EntityId | null {
  const w = ctx.world;
  const arc = ctx.content.balance.merchants.frontArcDeg;
  const faced = facedCustomer(m);
  const at = [];
  for (const id of desk(m).queue) {
    const c = charOf(w, id);
    if (!c) continue;
    const seen = !sightExempt(m, id) && inFrontArc(m, c.x, c.y, arc);
    at.push({
      id,
      player: c.control.k === 'player',
      grabbing: grabbingAt(w, c, m.stall),
      faced: id === faced || seen,
      d: Math.hypot(c.x - m.x, c.y - m.y),
    });
  }
  return pickGlanceTarget(at);
}

/** Where a glance points: its target's position (never a player id, SPEC §6.11). */
function towardOf(w: World, m: Merchant): Vec2 | undefined {
  if (m.glance && m.glance.at === null) return turning(m).aim ?? undefined; // a glance back at his stall (TF8-fix-4), a turn warning
  const c = charOf(w, m.glance?.at ?? null);
  return c ? { x: c.x, y: c.y } : undefined;
}

/**
 * The spot a merchant's glance is aimed at (the scene turns his head toward it), or null when he isn't
 * glancing. A ground position, never a player id (SPEC §6.11; TF8-fix-1).
 */
export function glanceToward(world: World, merchant: EntityId): Vec2 | null {
  const m = merchantOf(world, merchant);
  return (m && m.glance && towardOf(world, m)) ?? null;
}

/**
 * Live grabs at his own stall that `seen` says he catches (each one a merchant catch: shout, alert,
 * item stays). No grab is safe (TF8-fix-4: the Ask about safe grab is gone, SPEC §11 #47).
 */
function catchGrabs(ctx: StepContext, m: Merchant, seen: (thief: Character) => boolean): void {
  const w = ctx.world;
  // Whom he sees is settled before the first catch: his shout at one shows him nobody else (§11 #51).
  const thieves = w.holds
    .filter((h) => {
      if (h.result !== null || h.kind !== 'grab' || h.target.k !== 'item') return false;
      if (h.target.stall !== m.stall) return false; // only at his own stall
      const c = charOf(w, h.actor);
      return c !== null && seen(c);
    })
    .map((h) => h.actor);
  for (const thief of thieves) {
    holds.caught(ctx, thief); // the item never left its slot: it stays on the counter, no money lost
    m.shouting = { at: thief, until: w.tick + ctx.ticks(T.shoutMs) };
    ctx.emit({ ch: 'tv', e: 'shout', by: m.id, at: thief });
    const lane = ctx.content.layout.stalls[m.stall]!.lane;
    guards.raiseAlert(ctx, thief, lane, 'merchantCall');
  }
  if (thieves.length > 0) {
    // The shout is the others' warning: he sees nobody else at his counter while it would run (§11 #51).
    const others = desk(m).queue.filter((id) => !thieves.includes(id));
    desk(m).turn = { until: w.tick + windupTicks(ctx), unseen: others };
    turning(m).covered.clear();
    dropCarried(ctx, m);
    closeDialog(ctx, m);
    if (desk(m).task.k !== 'away') {
      m.spot = 'counter';
      setTask(m, { k: 'idle' });
    }
  }
}

/**
 * Caught by sight (SPEC §6.6, §11 #39; TF8-fix-2): a live grab at his stall by someone in his front arc,
 * or by the customer he is attending, is caught at once, no glance, unless he is serving another
 * customer (then only the glance can catch them; not after an Ask about turn-back, TF8-fix-4).
 */
function catchBySight(ctx: StepContext, m: Merchant): void {
  const arc = ctx.content.balance.merchants.frontArcDeg;
  catchGrabs(ctx, m, (c) => inSight(m, c, arc));
}

// ---- glance modes (TF8-fix-4, SPEC §6.6, §7, §11 #47) -----------------------------------------

/**
 * Which glance he gives now: `base` at his counter (4–8 s), `serving` while he serves a customer (his
 * glance at the others comes every `servingGlanceIntervalMs`), `away` out from behind his counter (a
 * glance back at his stall every `awayGlanceIntervalMs`), `off` while shouting, walking out along his
 * own line or fetching an Ask about item (his back turned, no glance, §11 #47).
 */
type GlanceMode = 'base' | 'serving' | 'away' | 'off';

/** The mode each merchant was in last step (bookkeeping per merchant, like the commotion WeakMap). */
const MODES = new WeakMap<Merchant, GlanceMode>();

function glanceMode(m: Merchant): GlanceMode {
  if (m.shouting !== null) return 'off';
  if (m.spot === 'away') return 'away';
  const t = desk(m).task;
  if (t.k === 'away') return 'off';
  if (t.k === 'fetch' && t.phase === 'get' && t.until !== undefined) return 'off';
  return 'customer' in t && t.customer !== null ? 'serving' : 'base';
}

/** The glance interval range for a mode (SPEC §7). */
function rangeOf(b: Balance['merchants'], mode: GlanceMode): Range {
  if (mode === 'away') return b.awayGlanceIntervalMs;
  return mode === 'serving' ? b.servingGlanceIntervalMs : b.glanceIntervalMs;
}

/**
 * Restarts his glance timer when the mode changes: out from behind the counter, the first glance back
 * comes one away interval after he leaves (no suspicion); starting to serve someone brings the next
 * glance in to within a serving interval (suspicion applies). Rolls on its own `merchantGlance:<stall>`
 * stream so the merchant stream is unchanged. A timer pushed past any natural interval (the
 * `calmMerchants` debug hook, tests) is left alone.
 */
function retime(ctx: StepContext, m: Merchant, from: GlanceMode, to: GlanceMode): void {
  const w = ctx.world;
  const b = ctx.content.balance.merchants;
  if (from === 'away' || to === 'away') m.glance = null;
  if (m.nextGlanceAt - w.tick > ctx.ticks(b.glanceIntervalMs[1] + T.shoutMs)) return;
  const rng = ctx.rng(`merchantGlance:${m.stall}`);
  if (to === 'away') {
    m.nextGlanceAt = w.tick + glanceIntervalTicks(rng, b, 1, ctx.ticks, b.awayGlanceIntervalMs);
  } else if (to === 'serving') {
    const decay = ctx.ticks(b.suspicion.decayMs);
    const f = strongestSuspicion(m, desk(m).queue, w.tick, b.suspicion.glanceMult, decay).factor;
    const next = w.tick + glanceIntervalTicks(rng, b, f, ctx.ticks, b.servingGlanceIntervalMs);
    m.nextGlanceAt = Math.min(m.nextGlanceAt, next);
  }
}

function stepGlance(ctx: StepContext, m: Merchant): void {
  const w = ctx.world;
  const b = ctx.content.balance.merchants;
  // A turn warning is no glance: `step` ends it and he turns, with no look (SPEC §6.6, §11 #51).
  if (m.shouting === null && isWarning(m)) return;
  const mode = glanceMode(m);
  const was = MODES.get(m) ?? mode;
  MODES.set(m, mode);
  if (mode !== was) retime(ctx, m, was, mode);
  // Shouting, walking out along his own line, or his back turned on an Ask about fetch: no glance.
  if (mode === 'off') {
    m.glance = null;
    return;
  }
  const away = mode === 'away';
  const decay = ctx.ticks(b.suspicion.decayMs);
  // Suspicion speeds his glances at customers, not the glance back at his stall (§11 #47).
  const factor = () =>
    away ? 1 : strongestSuspicion(m, desk(m).queue, w.tick, b.suspicion.glanceMult, decay).factor;
  const roll = () =>
    glanceIntervalTicks(
      away ? ctx.rng(`merchantGlance:${m.stall}`) : rngOf(ctx, m),
      b,
      factor(),
      ctx.ticks,
      rangeOf(b, mode),
    );
  if (m.glance === null) {
    if (w.tick < m.nextGlanceAt) return;
    // Out from behind the counter he glances back at his stall itself (`at` null, TF8-fix-4).
    const target = away ? null : glanceTargetOf(ctx, m);
    if (!away && target === null) {
      // Nobody at his counter he isn't facing: no glance; the timer runs on (TF8-fix-1).
      m.nextGlanceAt = w.tick + roll();
      return;
    }
    if (away) turning(m).aim = stallAim(ctx, m);
    m.glance = { stage: 'windup', at: target, until: w.tick + ctx.ticks(b.windupMs) };
    const toward = towardOf(w, m);
    ctx.emit({ ch: 'tv', e: 'glanceWindup', by: m.id, ...(toward ? { toward } : {}) });
    return;
  }
  if (m.glance.stage === 'windup') {
    if (w.tick < m.glance.until) return;
    m.glance = { stage: 'look', at: m.glance.at, until: w.tick + ctx.ticks(b.lookMs) };
    const toward = towardOf(w, m);
    ctx.emit({ ch: 'tv', e: 'glanceLook', by: m.id, ...(toward ? { toward } : {}) });
  }
  // The look: the same predicate that refuses a start and greys GRAB (SPEC §6.6, §11 #49; TF8-fix-6).
  catchGrabs(ctx, m, (c) => seesThief(w, m, c.id, ctx.content));
  // catchGrabs may have set `shouting` (TS keeps the earlier null narrowing, so re-read it).
  const shout = m.shouting as Merchant['shouting'];
  if (shout !== null || w.tick >= m.glance.until) {
    m.glance = null;
    const after = shout !== null ? shout.until : w.tick;
    m.nextGlanceAt = after + roll();
  }
}

/** His pose for the scene's clips (TF8-fix-1 adds nod, callOut, shelfCheck). */
function pose(m: Merchant): void {
  const speed = Math.hypot(m.vx, m.vy);
  const t = desk(m).task;
  m.gait = speed > MOVING ? 'walk' : 'idle';
  if (m.shouting !== null) m.pose = 'point';
  else if (m.glance !== null) m.pose = m.glance.stage === 'windup' ? 'glanceWindup' : 'glanceLook';
  else if (m.carrying !== null) m.pose = 'carry';
  else if (t.k === 'nod') m.pose = 'nod';
  else if (m.gait === 'walk') m.pose = 'walk';
  else if (t.k === 'callOut') m.pose = 'callOut';
  else if (t.k === 'shelfCheck') m.pose = 'shelfCheck';
  else if (m.spot === 'shelf') m.pose = 'fetch';
  else m.pose = 'idle';
}

// ---- phone commands (SPEC §6.6, §6.7, §6.17) ---------------------------------------------------

function playerChar(w: World, p: PlayerId): Character | null {
  return w.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ?? null;
}

function grab(ctx: StepContext, c: Character, stall: StallId, slot: number): void {
  const w = ctx.world;
  if (c.activity.k !== 'browsing' && c.activity.k !== 'free') return;
  if (stallAt(w, c) !== stall) return;
  const s = stallOf(w, stall);
  const sl = slotIn(s, slot);
  if (!s || !sl || sl.item === null) return;
  const def = ctx.content.items.find((i) => i.id === sl.item);
  if (!def) return;
  if (slotState(w, s, sl, c.id, def, packWeightOf(c), ctx.content) !== 'free') return;
  holds.armGrab(ctx, c.id, stall, slot, tileGrabMs(def, sl, ctx.content));
}

function dialogPick(
  ctx: StepContext,
  c: Character,
  cmd: Extract<SimCommand, { k: 'dialog' }>,
): void {
  const m = ctx.world.merchants.find((mm) => {
    const t = mm.desk?.task;
    return t?.k === 'serve' && t.customer === c.id && t.dialog;
  });
  if (!m) return;
  closeDialog(ctx, m);
  served(m, c.id);
  if (cmd.pick === 'browsing') {
    // He answers on that phone only, nods, and moves on (SPEC §6.6, TF8-fix-1).
    suspectOf(ctx, m, c.id);
    const rng = rngOf(ctx, m);
    const line = MERCHANT_LINES[rng.int(0, MERCHANT_LINES.length - 1)]!;
    const p = playerOf(c);
    if (p) ctx.emit({ ch: 'phone', player: p, e: 'merchantReply', stall: m.stall, line });
    nodTo(ctx, m, c.id);
  } else if (cmd.pick === 'ask') {
    // He turns around to fetch it, his back to the counter, for a time rolled per ask from
    // `askAboutMs` (no glance meanwhile); no grab is safe: from his turn back his sight catches (SPEC
    // §6.6, §11 #47; TF8-fix-4). The roll (§11 #48, TF8-fix-5) has its own seeded stream, so the
    // `merchant:<stall>` stream draws the same count as before.
    const s = stallOf(ctx.world, m.stall);
    if (s && fetchable(s, cmd.slot)) {
      // At least the warning before he turns back (SPEC §6.6, §11 #51).
      const b = ctx.content.balance.merchants;
      const turnMs = Math.max(b.windupMs, between(ctx.rng(`askAbout:${m.stall}`), b.askAboutMs));
      const until = ctx.world.tick + ctx.ticks(turnMs);
      setTask(m, { k: 'fetch', phase: 'get', slot: cmd.slot, customer: c.id, until });
      m.glance = null;
    } else endServing(ctx, m, c.id);
  } else endServing(ctx, m, c.id);
  // `leave` (no longer on the phone since TF8-fix-1; walking away ends the dialog) just closes it.
}

function applyCommands(ctx: StepContext): void {
  for (const cmd of ctx.commands) {
    // `browse` is a no-op since TF8-fix-1: standing at the counter browses (auto-browse below).
    if (cmd.k !== 'grab' && cmd.k !== 'dialog') continue;
    const c = playerChar(ctx.world, cmd.player);
    if (!c) continue;
    if (cmd.k === 'grab') grab(ctx, c, cmd.stall, cmd.slot);
    else dialogPick(ctx, c, cmd);
  }
}

/** Ends a character's auto-browse (closes the phone's stall view). */
function stopBrowsing(ctx: StepContext, c: Character): void {
  if (c.browseAt == null) return;
  c.browseAt = null;
  const p = playerOf(c) ?? (c.control.k === 'npc' ? null : c.control.playerId);
  if (p) ctx.emit({ ch: 'phone', player: p, e: 'stallView', stall: null });
}

/**
 * Auto-browse (SPEC §6.6, §6.17; TF8-fix-1): a phone-driven character in a stall's browse zone is
 * browsing it (the stall view opens; he's a customer in the merchant's queue) and stays so walking along
 * the counter; leaving the zone's keep band closes it. Standing still there looks like any browsing
 * shopper (`browsing` activity); moving the stick walks on (input drives only `free` characters).
 */
function autoBrowse(ctx: StepContext): void {
  for (const c of ctx.world.characters) {
    const p = playerOf(c);
    if (p === null) {
      stopBrowsing(ctx, c); // disconnected (takeover): the mind drives now
      continue;
    }
    // A grab keeps him at the stall; a coin throw (SPEC §6.9) keeps his view open until he's done.
    if (c.activity.k === 'holding' || c.activity.k === 'tossing') continue;
    const cur = c.browseAt ?? null;
    const free = c.activity.k === 'free' || c.activity.k === 'browsing';
    const next = free ? browseZoneStall(ctx.world, ctx.content, c.x, c.y, cur) : null;
    if (next !== cur) {
      if (next === null) stopBrowsing(ctx, c);
      else {
        c.browseAt = next;
        ctx.emit({ ch: 'phone', player: p, e: 'stallView', stall: next });
      }
    }
    if (!free) continue;
    const move = ctx.inputs.get(p)?.move;
    const still = !move || (move.x === 0 && move.y === 0);
    if (next !== null && still) {
      if (c.activity.k !== 'browsing' || c.activity.stall !== next) {
        c.activity = { k: 'browsing', stall: next };
        c.facing = FACE_SHELF;
      }
    } else if (c.activity.k === 'browsing') c.activity = { k: 'free' };
  }
}

/** Grabs that completed this step (holds, step 2): the item goes to the pack (SPEC §6.7). */
function completeGrabs(ctx: StepContext): void {
  const w = ctx.world;
  for (const h of w.holds) {
    if (h.result !== 'complete' || h.kind !== 'grab' || h.target.k !== 'item') continue;
    const { stall, slot } = h.target;
    const sl = slotIn(stallOf(w, stall), slot);
    const c = charOf(w, h.actor);
    const def = sl?.item == null ? null : ctx.content.items.find((i) => i.id === sl.item);
    if (!c || !def) continue;
    const ledger = THEFT_HOOKS.ledger;
    if (ledger && c.side) {
      const ok = ledger.addItem(c.side, { item: def.id, value: def.value, weight: def.weight });
      if (!ok) continue; // pack full after all: the item stays
    }
    // The only TV trace of a grab: the item leaves the counter (SPEC §6.7, §6.11).
    stalls.take(ctx, stall, slot);
    const p = playerOf(c) ?? (c.control.k === 'npc' ? null : c.control.playerId);
    if (p) {
      ctx.emit({ ch: 'phone', player: p, e: 'grabbed', item: def.id, value: def.value });
      ctx.emit({ ch: 'phone', player: p, e: 'bagChanged' });
    }
  }
}

/** Whether each player character at a stall was seen by its merchant last step (bookkeeping only). */
const WATCHED = new WeakMap<Character, boolean>();

/**
 * Re-sends the stall view to every player at a stall whose tiles may have changed this step, or whom its
 * merchant started or stopped seeing (`StallView.watched`, SPEC §6.17, §11 #49; TF8-fix-6).
 */
function refreshViews(ctx: StepContext, dirty: ReadonlySet<StallId>): void {
  const w = ctx.world;
  for (const e of w.events)
    if (e.ch === 'tv' && e.e === 'stallChanged') (dirty as Set<StallId>).add(e.stall);
  for (const h of w.holds) {
    if (h.target.k === 'item' && (h.result !== null || h.startTick === w.tick)) {
      (dirty as Set<StallId>).add(h.target.stall);
    }
  }
  for (const c of w.characters) {
    const p = playerOf(c);
    const at = p === null ? null : stallAt(w, c);
    if (p === null || at === null) continue;
    const m = w.merchants.find((x) => x.stall === at);
    const watched = m !== undefined && seesThief(w, m, c.id, ctx.content);
    const turned = watched !== (WATCHED.get(c) ?? false);
    WATCHED.set(c, watched);
    if (turned || dirty.has(at)) {
      ctx.emit({ ch: 'phone', player: p, e: 'stallView', stall: at });
    }
  }
}

// ---- the step (SPEC §12.3 step 4) --------------------------------------------------------------

/** What decides his back shelf per actor (`shelfOpenFor`): where he is and whom he serves. */
function shelfKey(m: Merchant): string {
  const t = desk(m).task;
  const who = 'customer' in t ? t.customer : null;
  return `${m.spot}|${t.k}|${who ?? -1}|${m.shouting === null ? 0 : 1}`;
}

/** Shouting and pointing: he stands turned toward the thief (SPEC §6.6). */
function faceShout(w: World, m: Merchant): void {
  const c = charOf(w, m.shouting?.at ?? null);
  if (!c || Math.hypot(c.x - m.x, c.y - m.y) < 1e-6) return stand(m, m.facing);
  stand(m, Math.atan2(c.y - m.y, c.x - m.x));
}

/** Everyone at his counter he sees from (x, y) as he faces now, at their current places. */
function seenFrom(ctx: StepContext, m: Merchant, x: number, y: number): Set<EntityId> {
  const at = { ...m, x, y };
  const arc = ctx.content.balance.merchants.frontArcDeg;
  const out = new Set<EntityId>();
  for (const id of desk(m).queue) {
    const c = charOf(ctx.world, id);
    if (c && inSight(at, c, arc)) out.add(id);
  }
  return out;
}

/** A grab let go during his warning is a close call, as in any wind-up (SPEC §6.17 stats; TF8-fix-7). */
function closeCalls(ctx: StepContext, m: Merchant): void {
  if (!isWarning(m)) return;
  for (const h of ctx.world.holds) {
    if (h.result !== 'cancelled' || h.target.k !== 'item' || h.target.stall !== m.stall) continue;
    const c = charOf(ctx.world, h.actor);
    const p = c && playerOf(c);
    if (p && desk(m).turn!.unseen.includes(h.actor))
      ctx.emit({ ch: 'phone', player: p, e: 'closeCall', cause: 'merchantGlance' });
  }
}

/**
 * His task this step. A turn that would let him see a customer he didn't see before it (compared at the
 * customers' current places) and that no task announced is held back: he keeps his facing, stands still
 * and warns first (SPEC §6.6, §11 #51).
 */
function stepTurning(ctx: StepContext, m: Merchant, arrived: readonly EntityId[]): void {
  const dk = desk(m);
  const tn = turning(m);
  if (dk.turn) {
    // Warning: he stands as he is (an Ask about fetch still walks to the shelf, his back turned).
    const t = dk.task;
    if (t.k === 'fetch' && t.phase === 'get' && t.until !== undefined) {
      if (walk(ctx, m, shelfSpot(ctx.content.layout.stalls[m.stall]!, m.x))) stand(m, FACE_SHELF);
    } else stand(m, m.facing);
    return;
  }
  // Settled at his counter again: the last warning is used up.
  if (
    !tn.just &&
    dk.task.k !== 'idle' &&
    dk.task.k !== 'away' &&
    m.vx === 0 &&
    m.vy === 0 &&
    m.facing === FACE_COUNTER &&
    Math.abs(m.y - ctx.content.layout.stalls[m.stall]!.merchantCounterY) <= T.arrive
  )
    tn.covered.clear();
  const facing = m.facing;
  const before = seenFrom(ctx, m, tn.x ?? m.x, tn.y ?? m.y);
  const trip = dk.task.k === 'away' ? dk.task : null;
  const tripWarned = trip?.warned === true;
  stepTask(ctx, m, arrived);
  if (tripWarned || trip?.warned) {
    // One warning per trip, until he is back at his counter.
    if (desk(m).task !== trip) tn.covered = new Set(dk.queue);
    return;
  }
  if (dk.turn) return;
  if (trip?.saw) {
    // Out, he keeps seeing whom he saw as he left, until his own turning loses them.
    const now = seenFrom(ctx, m, m.x, m.y);
    trip.saw = trip.saw.filter((id) => now.has(id));
    return;
  }
  const news = [...seenFrom(ctx, m, m.x, m.y)].filter(
    (id) => !before.has(id) && !tn.covered.has(id) && !arrived.includes(id),
  );
  if (news.length === 0) return;
  stand(m, facing);
  startTurn(ctx, m, news);
  const t = desk(m).task;
  if (t.k === 'away') t.warned = true;
  // A deadline that would run out meanwhile moves back (a player's dialog).
  const until = desk(m).turn!.until;
  if (
    (t.k === 'serve' || t.k === 'show' || t.k === 'wait' || t.k === 'callOut') &&
    t.until <= until
  )
    t.until += until - ctx.world.tick;
}

export function step(ctx: StepContext): void {
  const w = ctx.world;
  initStalls(ctx);
  if (w.phase !== 'play') {
    for (const m of w.merchants) stand(m, m.facing);
    for (const c of w.characters) stopBrowsing(ctx, c);
    return;
  }
  applyCommands(ctx);
  autoBrowse(ctx);
  completeGrabs(ctx);
  const dirty = new Set<StallId>();
  // Shouts and catches since last step: nearby merchants may step out to look (SPEC §6.6, TF8-fix-2).
  for (const c of newCommotions(w)) {
    for (const m of w.merchants) if (m.id !== c.by) stepOutFor(ctx, m, c.at);
  }
  for (const m of w.merchants) {
    const before = shelfKey(m);
    const arrived = updateQueue(w, m);
    const tn = turning(m);
    tn.arrived = arrived;
    closeCalls(ctx, m);
    endTurn(ctx, m);
    if (m.shouting !== null && w.tick >= m.shouting.until) m.shouting = null;
    if (m.shouting !== null) {
      desk(m).turn?.unseen.push(...arrived);
      faceShout(w, m);
    } else stepTurning(ctx, m, arrived);
    tn.x = m.x;
    tn.y = m.y;
    catchBySight(ctx, m);
    stepGlance(ctx, m);
    pose(m);
    tn.arrived = [];
    tn.just = false;
    // Who may reach his back shelf may have changed: re-send the stall views (SPEC §6.7).
    if (before !== shelfKey(m)) dirty.add(m.stall);
  }
  refreshViews(ctx, dirty);
}

// ---- the API -----------------------------------------------------------------------------------

export const merchants: MerchantsApi = {
  callAway(ctx, merchant, to, reason) {
    const m = merchantOf(ctx.world, merchant);
    if (!m || m.shouting !== null) return;
    if (IDLE_TASKS.has(desk(m).task.k)) abandonIdle(ctx, m);
    const why = reason ?? (m.coin !== null ? 'coin' : 'call');
    const s = stallOf(ctx.world, m.stall);
    if (why === 'restock' && s) {
      sendAway(ctx, m, why, { wait: restockWaitTicks(ctx, defOf(ctx, s)) });
      return;
    }
    const wait = ctx.ticks(
      why === 'commotion' ? ctx.content.balance.merchants.commotion.ms[0] : T.awayWaitMs,
    );
    sendAway(ctx, m, why, why === 'commotion' ? { lookAt: to, wait } : { to, wait });
  },
  isAway: (m) => m.spot === 'away',
  shelfOpenFor,
  seesThief,
  suspect(ctx, merchant, of) {
    const m = merchantOf(ctx.world, merchant);
    if (m) suspectOf(ctx, m, of);
  },
};

/**
 * Ends the merchant's service of `customer` (TF13 hook: after a Buy… purchase from the dialog the
 * dialog closes and he moves on, SPEC §6.6).
 */
export function endService(ctx: StepContext, merchant: EntityId, customer: EntityId): void {
  const m = merchantOf(ctx.world, merchant);
  const t = m?.desk?.task;
  if (!m || t?.k !== 'serve' || t.customer !== customer) return;
  closeDialog(ctx, m);
  served(m, customer);
  endServing(ctx, m, customer);
}
