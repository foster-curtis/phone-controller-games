// Stall stock and views (SPEC §6.5, §6.6, §6.7): the §6.5 placement rule and fallback, about one rare
// per stall per round, finite stock per item (the rows start full; the rest is back stock the merchant
// refills empty slots from, TF8-fix-1: no timed restock), and the private stall view a browsing player
// sees (taken, too heavy, out of reach). A grab or a purchase only shows on the TV as `stallChanged`,
// which names a stall, not a player (SPEC §6.11, §12.3).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import type { Rng } from '@pcg/game-kit';
import { grabMs, placementRule } from '../../../content/items';
import type { Content, ItemDef, ItemId, ShopId, StallId } from '../../../content/types';
import type { StallView, StallViewItem, ViewItemState } from '../../../shared/viewer/types';
import type { StepContext } from '../systems';
import type { Character, EntityId, Stall, StallSlot, World } from '../types';
import { seesThief, shelfOpenFor } from '../merchants/sight';
import { THEFT_HOOKS } from './hooks';
import type { StallsApi } from './types';

export type { StallsApi } from './types';
export { THEFT_HOOKS, type TheftHooks } from './hooks';

// ---- stock (SPEC §6.5) -------------------------------------------------------------------------

function slotOf(slot: number, row: StallSlot['row'], item: ItemDef | null): StallSlot {
  const id = item?.id ?? null;
  return { slot, row, item: id, heldBy: null, forward: false, restockAt: null, stocked: id };
}

/** `n` items cycling through `pool` from `start` (a row's spots repeat items when it has few). */
function cycle(pool: readonly ItemDef[], n: number, start: number): ItemDef[] {
  return pool.length === 0
    ? []
    : Array.from({ length: n }, (_, i) => pool[(start + i) % pool.length]!);
}

/**
 * A shop's slots for one round: counter spots cycle its counter items; the back shelf gets up to
 * `raresPerRound` rares (picked from the stream) and cycles its uncommon items in the rest. A shelf
 * with only rares keeps its spare spots empty rather than stock more rares (SPEC §7 "~1 per stall").
 */
export function stockShop(rng: Rng, shop: ShopId, content: Content): StallSlot[] {
  const def = content.shops[shop];
  const items = content.items.filter((i) => i.shop === shop);
  if (!def.sells || items.length === 0) return [];
  const place = placementRule(items);
  const counter = items.filter((i) => place.get(i.id) === 'counter');
  const shelf = items.filter((i) => place.get(i.id) === 'shelf');
  const rares = shelf.filter((i) => i.rarity === 'rare');
  const others = shelf.filter((i) => i.rarity !== 'rare');
  const chosen: ItemDef[] = [];
  const pool = [...rares];
  const wantRares = Math.max(def.raresPerRound, others.length === 0 && rares.length > 0 ? 1 : 0);
  while (chosen.length < Math.min(wantRares, def.slots.shelf) && pool.length > 0) {
    chosen.push(pool.splice(rng.int(0, pool.length - 1), 1)[0]!);
  }
  const shelfItems = [
    ...chosen,
    ...cycle(others, def.slots.shelf - chosen.length, rng.int(0, others.length)),
  ];
  const counterItems = cycle(counter, def.slots.counter, rng.int(0, counter.length));
  const out: StallSlot[] = [];
  for (let i = 0; i < def.slots.counter; i++)
    out.push(slotOf(i, 'counter', counterItems[i] ?? null));
  for (let i = 0; i < def.slots.shelf; i++) {
    out.push(slotOf(def.slots.counter + i, 'shelf', shelfItems[i] ?? null));
  }
  return out;
}

/**
 * The back stock of a freshly stocked stall (SPEC §6.5, TF8-fix-1): `balance.stock.perItem` of each of
 * the shop's items by rarity, less what the rows already show (the rows start full even when that is
 * more). Rares keep none back, so a taken rare never comes back (about one per stall per round).
 */
export function stockReserve(
  slots: readonly StallSlot[],
  shop: ShopId,
  content: Content,
): { item: ItemId; count: number }[] {
  const out: { item: ItemId; count: number }[] = [];
  for (const def of content.items) {
    if (def.shop !== shop || def.rarity === 'rare') continue;
    const shown = slots.filter((s) => s.item === def.id).length;
    const count = Math.max(0, content.balance.stock.perItem[def.rarity] - shown);
    if (count > 0) out.push({ item: def.id, count });
  }
  return out;
}

/**
 * The back-stock item that would refill an empty slot now (SPEC §6.6), or null: the slot's own item
 * while any is left, else the first item in stock that belongs in that row (§6.5 placement).
 */
export function refillFor(stall: Stall, sl: StallSlot, content: Content): ItemId | null {
  if (sl.item !== null || sl.forward || sl.heldBy !== null) return null;
  const left = (stall.reserve ?? []).filter((r) => r.count > 0);
  if (left.length === 0) return null;
  if (sl.stocked && left.some((r) => r.item === sl.stocked)) return sl.stocked;
  const place = placementRule(content.items.filter((i) => i.shop === stall.shop));
  return left.find((r) => place.get(r.item) === sl.row)?.item ?? null;
}

/** Takes one `item` out of the stall's back stock; false if none is left. */
export function takeReserve(stall: Stall, item: ItemId): boolean {
  const r = stall.reserve?.find((x) => x.item === item);
  if (!r || r.count <= 0) return false;
  r.count--;
  return true;
}

/** Puts one `item` back into the stall's back stock (a refill he didn't finish). */
export function returnReserve(stall: Stall, item: ItemId): void {
  const r = stall.reserve?.find((x) => x.item === item);
  if (r) r.count++;
  else (stall.reserve ??= []).push({ item, count: 1 });
}

/** Puts `item` into an empty slot (the merchant's refill lands); emits `stallChanged`. */
export function fillSlot(ctx: StepContext, stall: Stall, slot: number, item: ItemId): boolean {
  const sl = stall.slots.find((x) => x.slot === slot);
  if (!sl || sl.item !== null) return false;
  sl.item = item;
  sl.stocked = item;
  sl.restockAt = null;
  ctx.emit({ ch: 'tv', e: 'stallChanged', stall: stall.id });
  return true;
}

/**
 * Timed restock is gone since TF8-fix-1: the merchant refills from back stock (SPEC §6.5, §6.6). Kept
 * as a no-op so the frozen export stays.
 */
export function restock(_ctx: StepContext): void {}

// ---- the private stall view (SPEC §6.7, §6.17) -------------------------------------------------

const itemDef = (content: Content, id: string) => content.items.find((i) => i.id === id) ?? null;

const merchantOf = (world: World, stall: Stall) =>
  stall.merchant === null ? null : (world.merchants.find((m) => m.id === stall.merchant) ?? null);

/** The stall's merchant is out from behind his counter (SPEC §6.7). */
export function merchantAway(world: World, stall: Stall): boolean {
  return merchantOf(world, stall)?.spot === 'away';
}

/**
 * The back shelf is reachable for `viewer` (SPEC §6.7, TF8-fix-2): the merchant is out from behind his
 * counter, or serving a customer other than `viewer` (and not at the shelf himself).
 */
export function shelfOpen(world: World, stall: Stall, viewer: EntityId): boolean {
  const m = merchantOf(world, stall);
  return m !== null && shelfOpenFor(world, m, viewer);
}

/**
 * A tile's grab time now: the §6.5 rule plus the back-shelf reach penalty (SPEC §6.7), from `content`'s
 * grab rule when given (TF8-fix-5: the sim's own `Content`, so a harness override reaches it).
 */
export const tileGrabMs = (def: ItemDef, sl: StallSlot, content?: Content): number =>
  grabMs(def, sl.row === 'shelf', content?.balance.grab);

/** One slot's state for `viewer` (priority: taken, out of reach, too heavy). */
export function slotState(
  world: World,
  stall: Stall,
  sl: StallSlot,
  viewer: EntityId,
  def: ItemDef,
  packWeight: number,
  content: Content,
): ViewItemState {
  if (sl.heldBy !== null && sl.heldBy !== viewer) return 'takenByOther';
  if (sl.row === 'shelf' && !shelfOpen(world, stall, viewer)) return 'outOfReach';
  if (packWeight + def.weight > content.balance.match.packCapacity) return 'tooHeavy';
  return 'free';
}

/** The ledger's pack weight for a player character (0 without a ledger or for NPCs). */
export function packWeightOf(c: Character | null): number {
  const ledger = THEFT_HOOKS.ledger;
  return c?.side && ledger ? ledger.packWeight(c.side) : 0;
}

/**
 * What `char` may see of `stall` now (SPEC §6.7): counter row (items brought forward included) and
 * back shelf, each tile with its price, grab time and state. Empty spots are left out. `watched` (only
 * when true) = the merchant sees `char` now, so no grab can start (§11 #49); tile states ignore it.
 */
export function stallViewFor(
  world: World,
  stall: Stall,
  char: Character | null,
  content: Content,
): StallView {
  const shop = content.shops[stall.shop];
  const weight = packWeightOf(char);
  const counter: StallViewItem[] = [];
  const shelf: StallViewItem[] = [];
  for (const sl of stall.slots) {
    const def = sl.item === null ? null : itemDef(content, sl.item);
    if (!def) continue;
    const tile: StallViewItem = {
      slot: sl.slot,
      item: def.id,
      name: def.name,
      price: def.value,
      grabMs: tileGrabMs(def, sl, content),
      rarity: def.rarity,
      state: slotState(world, stall, sl, char?.id ?? -1, def, weight, content),
    };
    (sl.row === 'counter' ? counter : shelf).push(tile);
  }
  const m = merchantOf(world, stall);
  const watched = char !== null && m !== null && seesThief(world, m, char.id, content);
  return {
    stall: stall.id,
    canopy: shop.canopy,
    title: shop.name,
    counter,
    shelf,
    ...(watched ? { watched } : {}),
  };
}

// ---- the API -----------------------------------------------------------------------------------

const findStall = (world: World, id: StallId) => world.stalls.find((s) => s.id === id) ?? null;

export const stalls: StallsApi = {
  stock: stockShop,

  view(world, stall, viewer, content) {
    const s = findStall(world, stall);
    if (!s) throw new Error(`stalls.view: no stall ${stall}`);
    return stallViewFor(world, s, world.characters.find((c) => c.id === viewer) ?? null, content);
  },

  take(ctx, stall, slot) {
    const sl = findStall(ctx.world, stall)?.slots.find((x) => x.slot === slot);
    if (!sl || sl.item === null) return;
    sl.stocked = sl.item;
    sl.item = null;
    sl.heldBy = null;
    // An item the merchant left out goes back to being a shelf spot (refilled there, SPEC §6.6).
    if (sl.forward) {
      sl.forward = false;
      sl.row = 'shelf';
    }
    // The slot stays empty until the merchant refills it from back stock (TF8-fix-1).
    sl.restockAt = null;
    ctx.emit({ ch: 'tv', e: 'stallChanged', stall });
  },

  putBack(ctx, stall, slot) {
    const sl = findStall(ctx.world, stall)?.slots.find((x) => x.slot === slot);
    if (!sl || sl.item !== null || !sl.stocked) return;
    sl.item = sl.stocked;
    sl.restockAt = null;
    ctx.emit({ ch: 'tv', e: 'stallChanged', stall });
  },
};
