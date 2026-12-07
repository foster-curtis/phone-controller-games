// Merchants and stall theft (SPEC §6.6, §6.7, §6.9 merchant side, §6.12 merchant calls; §12.3 step 4).
// Each open stall gets its stock (rows full, the rest as back stock) and one merchant on the first step.
// Every step: the phone's grab / dialog commands, auto-browse (standing in front of a counter browses
// it, TF8-fix-1), completed grabs (item to the pack, `stallChanged` only on the TV), then each merchant:
// his serving queue, the task he's on (serve with a dialog for players, nod, fetch, show, leave on the
// counter, out from behind the counter, and with nobody to serve the idle cycle: refill, wait, call out,
// check the back shelf), and the glance (only at someone at his counter he isn't facing: wind-up beat,
// then the look; a look landing on a live grab at his own stall is a merchant catch → shout + alert).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import type { Rng } from '@pcg/game-kit';
import { MERCHANT_LINES } from '../../../content/merchantLines';
import type { ItemId, StallSlotDef, Vec2 } from '../../../content/types';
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
import { browseZoneStall } from './browse';
import { glanceIntervalTicks, pickGlanceTarget, strongestSuspicion } from './glance';
import { MERCHANT_TUNING as T } from './tuning';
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

// ---- out from behind the counter (SPEC §6.7, §6.9) ---------------------------------------------

function sendAway(ctx: StepContext, m: Merchant, to: Vec2, reason: AwayReason): void {
  const s = stallOf(ctx.world, m.stall);
  if (!s) return;
  const d = defOf(ctx, s);
  dropCarried(ctx, m);
  closeDialog(ctx, m);
  m.glance = null;
  const t = desk(m).task;
  const back = [d.exit, counterSpot(d, (d.customer.x0 + d.customer.x1) / 2)];
  const path = t.k === 'away' ? [{ ...to }] : [d.exit, { ...to }];
  setTask(m, { k: 'away', reason, path, back, until: 0, waiting: false });
  m.spot = 'away';
  if (reason === 'coin') ctx.emit({ ch: 'tv', e: 'merchantQuestion', merchant: m.id });
}

function stepAway(ctx: StepContext, m: Merchant, t: Extract<MerchantTask, { k: 'away' }>): void {
  const w = ctx.world;
  m.spot = 'away';
  if (t.path.length > 0) {
    if (walk(ctx, m, t.path[0]!)) t.path.shift();
    if (t.path.length > 0) return;
  }
  if (!t.waiting) {
    t.waiting = true;
    t.until = w.tick + ctx.ticks(T.awayWaitMs);
  }
  if (w.tick < t.until) return stand(m, m.facing);
  if (m.coin !== null) {
    const coin = m.coin;
    m.coin = null;
    const i = w.coins.findIndex((c) => c.id === coin);
    if (i >= 0) w.coins.splice(i, 1);
    ctx.emit({ ch: 'tv', e: 'coinPicked', coin, by: m.id });
  }
  if (t.back.length > 0 && walk(ctx, m, t.back[0]!)) t.back.shift();
  if (t.back.length === 0) {
    // Back behind his counter: the shelf is out of reach again (holds cancel any reach, SPEC §6.7).
    m.spot = 'counter';
    stand(m, FACE_COUNTER);
    setTask(m, { k: 'idle' });
  }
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
      if (w.tick >= t.until) setTask(m, { k: 'idle' });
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
        if (w.tick < t.until) return;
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
      m.carrying = null;
      if (!fillSlot(ctx, s, t.slot, t.item)) returnReserve(s, t.item);
      m.spot = 'counter';
      setTask(m, { k: 'idle' });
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
  const next = dk.queue.find((id) => !dk.served.includes(id));

  // A customer to serve interrupts any idle activity (TF8-fix-1).
  if (next !== undefined && IDLE_TASKS.has(dk.task.k)) abandonIdle(ctx, m);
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
      setTask(m, { k: 'idle' });
      return;
    }
  }

  switch (t.k) {
    case 'idle': {
      if (startStow(ctx, m)) return;
      if (next !== undefined) {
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
        setTask(m, { k: 'idle' });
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
            sendAway(ctx, m, { x: c.x, y: (d.counterY + c.y) / 2 }, 'npc');
          }
        }
        return;
      }
      if (w.tick < t.until) return;
      served(m, c.id);
      if (t.dialog) {
        closeDialog(ctx, m); // no pick in time reads as Leave
        setTask(m, { k: 'idle' });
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
      if (w.tick >= t.until) setTask(m, { k: 'idle' });
      return;
    case 'fetch': {
      const sl = slotIn(s, t.slot);
      if (t.phase === 'get') {
        m.spot = 'shelf';
        if (!fetchable(s, t.slot) || (t.customer !== null && !inQueue(t.customer))) {
          m.spot = 'counter';
          setTask(m, { k: 'idle' });
          return;
        }
        if (!walk(ctx, m, shelfSpot(d, m.x))) return;
        m.carrying = sl!.item;
        t.phase = 'bring';
        return;
      }
      if (t.phase === 'bring') {
        m.spot = 'counter';
        const c = charOf(w, t.customer);
        if (!c || !inQueue(t.customer)) {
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
      m.carrying = null;
      m.spot = 'counter';
      setTask(m, { k: 'idle' });
      return;
    }
    case 'show': {
      stand(m, FACE_COUNTER);
      if (w.tick < t.until && inQueue(t.customer)) return;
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

/** Whom a glance would be aimed at now (TF8-fix-1), or null: see `pickGlanceTarget`. */
function glanceTargetOf(w: World, m: Merchant): EntityId | null {
  const faced = facedCustomer(m);
  const at = [];
  for (const id of desk(m).queue) {
    const c = charOf(w, id);
    if (!c) continue;
    at.push({
      id,
      player: c.control.k === 'player',
      grabbing: grabbingAt(w, c, m.stall),
      faced: id === faced,
      d: Math.hypot(c.x - m.x, c.y - m.y),
    });
  }
  return pickGlanceTarget(at);
}

/** Where a glance points: its target's position (never a player id, SPEC §6.11). */
function towardOf(w: World, m: Merchant): Vec2 | undefined {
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

/** A look landing on live grabs at his own stall: each is a merchant catch. */
function catchGrabs(ctx: StepContext, m: Merchant): void {
  const w = ctx.world;
  for (const h of [...w.holds]) {
    if (h.result !== null || h.kind !== 'grab' || h.target.k !== 'item') continue;
    if (h.target.stall !== m.stall) continue; // only at his own stall
    const thief = h.actor;
    holds.caught(ctx, thief); // the item never left its slot: it stays on the counter, no money lost
    m.shouting = { at: thief, until: w.tick + ctx.ticks(T.shoutMs) };
    ctx.emit({ ch: 'tv', e: 'shout', by: m.id, at: thief });
    const lane = ctx.content.layout.stalls[m.stall]!.lane;
    guards.raiseAlert(ctx, thief, lane, 'merchantCall');
  }
  if (m.shouting !== null) {
    dropCarried(ctx, m);
    closeDialog(ctx, m);
    if (desk(m).task.k !== 'away') {
      m.spot = 'counter';
      setTask(m, { k: 'idle' });
    }
  }
}

function stepGlance(ctx: StepContext, m: Merchant): void {
  const w = ctx.world;
  const b = ctx.content.balance.merchants;
  // Out from behind the counter or shouting, any glance is dropped (the back shelf is open then).
  if (m.spot === 'away' || m.shouting !== null) {
    m.glance = null;
    return;
  }
  const decay = ctx.ticks(b.suspicion.decayMs);
  const factor = () =>
    strongestSuspicion(m, desk(m).queue, w.tick, b.suspicion.glanceMult, decay).factor;
  if (m.glance === null) {
    if (w.tick < m.nextGlanceAt) return;
    const target = glanceTargetOf(w, m);
    if (target === null) {
      // Nobody at his counter he isn't facing: no glance; the timer runs on (TF8-fix-1).
      m.nextGlanceAt = w.tick + glanceIntervalTicks(rngOf(ctx, m), b, factor(), ctx.ticks);
      return;
    }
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
  catchGrabs(ctx, m);
  // catchGrabs may have set `shouting` (TS keeps the earlier null narrowing, so re-read it).
  const shout = m.shouting as Merchant['shouting'];
  if (shout !== null || w.tick >= m.glance.until) {
    m.glance = null;
    const after = shout !== null ? shout.until : w.tick;
    m.nextGlanceAt = after + glanceIntervalTicks(rngOf(ctx, m), b, factor(), ctx.ticks);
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
  holds.armGrab(ctx, c.id, stall, slot, tileGrabMs(def, sl));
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
  setTask(m, { k: 'idle' });
  if (cmd.pick === 'browsing') {
    // He answers on that phone only, nods, and moves on (SPEC §6.6, TF8-fix-1).
    suspectOf(ctx, m, c.id);
    const rng = rngOf(ctx, m);
    const line = MERCHANT_LINES[rng.int(0, MERCHANT_LINES.length - 1)]!;
    const p = playerOf(c);
    if (p) ctx.emit({ ch: 'phone', player: p, e: 'merchantReply', stall: m.stall, line });
    nodTo(ctx, m, c.id);
  } else if (cmd.pick === 'ask') {
    // He turns around to fetch it: his back to the counter (SPEC §6.6, §6.9).
    const s = stallOf(ctx.world, m.stall);
    if (s && fetchable(s, cmd.slot)) {
      setTask(m, { k: 'fetch', phase: 'get', slot: cmd.slot, customer: c.id });
    }
  }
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

/** Re-sends the stall view to every player at a stall whose tiles may have changed this step. */
function refreshViews(ctx: StepContext, dirty: ReadonlySet<StallId>): void {
  const w = ctx.world;
  for (const e of w.events)
    if (e.ch === 'tv' && e.e === 'stallChanged') (dirty as Set<StallId>).add(e.stall);
  for (const h of w.holds) {
    if (h.target.k === 'item' && (h.result !== null || h.startTick === w.tick)) {
      (dirty as Set<StallId>).add(h.target.stall);
    }
  }
  if (dirty.size === 0) return;
  for (const c of w.characters) {
    const p = playerOf(c);
    const at = stallAt(w, c);
    if (p !== null && at !== null && dirty.has(at)) {
      ctx.emit({ ch: 'phone', player: p, e: 'stallView', stall: at });
    }
  }
}

// ---- the step (SPEC §12.3 step 4) --------------------------------------------------------------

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
  for (const m of w.merchants) {
    const wasAway = m.spot === 'away';
    const arrived = updateQueue(w, m);
    if (m.shouting !== null && w.tick >= m.shouting.until) m.shouting = null;
    if (m.shouting !== null) stand(m, FACE_COUNTER);
    else stepTask(ctx, m, arrived);
    stepGlance(ctx, m);
    pose(m);
    if (wasAway !== (m.spot === 'away')) dirty.add(m.stall);
  }
  refreshViews(ctx, dirty);
}

// ---- the API -----------------------------------------------------------------------------------

export const merchants: MerchantsApi = {
  callAway(ctx, merchant, to, reason) {
    const m = merchantOf(ctx.world, merchant);
    if (!m || m.shouting !== null) return;
    if (IDLE_TASKS.has(desk(m).task.k)) abandonIdle(ctx, m);
    sendAway(ctx, m, to, reason ?? (m.coin !== null ? 'coin' : 'call'));
  },
  isAway: (m) => m.spot === 'away',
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
  setTask(m, { k: 'idle' });
}
