// Merchant API (SPEC §6.6, §6.7, §6.9): attention, glance with wind-up, suspicion, dialog, fetch and
// bring forward, coin pick-up, merchant catches.
// Frozen at TF0 (BUILD_PLAN §3): additive changes only.
// TF0-fix-1 (additive, C4 redesign, SPEC §11 #39, #43): `commotion` and `restock` away reasons with a
// `lookAt`, the Ask about safe grab on `fetch`, the desk's next restock trip, and `MerchantsApi.shelfOpenFor?`.
// TF8-fix-2 (additive, SPEC §6.6, §11 #43): the Ask about trip's end tick (`fetch.until`) and the asker's
// safe hold (`MerchantDesk.safeHold`).
// TF0-fix-5 (additive, C5, SPEC §11 #49): `MerchantsApi.seesThief?`.
// TF0-fix-6 (additive, C5 follow-up, SPEC §11 #51): `MerchantTurn`, `MerchantDesk.turn?`.
// TF8-fix-7 (additive, SPEC §6.6, §11 #51): the away task's `saw` and `warned`.
// TF0-fix-2 (SPEC §11 #47): `fetch.safeFor` and `MerchantDesk.safeHold` retired (no safe grab), names kept.
import type { Content, ItemId, Vec2 } from '../../../content/types';
import type { StepContext } from '../systems';
import type { EntityId, Merchant, Tick, World } from '../types';

export interface MerchantsApi {
  /**
   * Sends the merchant out from behind his counter to `to` (a coin, an NPC call); he returns after.
   * `reason` (TF8, additive) defaults to `coin` when `merchant.coin` is set, else `call`.
   */
  callAway(ctx: StepContext, merchant: EntityId, to: Vec2, reason?: AwayReason): void;
  /** The back shelf is reachable only while he is `away` (SPEC §6.7). */
  isAway(merchant: Merchant): boolean;
  /**
   * TF0-fix-1 (SPEC §6.7, §11 #39, #43): is his back shelf reachable for `actor` now: he is out from
   * behind the counter, or serving a customer other than `actor`. Implemented by the TF8 fix; the
   * hold machine calls it when present, else `isAway`.
   */
  shelfOpenFor?(world: World, merchant: Merchant, actor: EntityId): boolean;
  /**
   * TF0-fix-5 (SPEC §6.6, §11 #49): does he see `actor` now, so that no GRAB at his stall may start?
   * True when the catch by sight would catch a grab by `actor` this moment (front arc or the customer
   * he attends, with the same exemptions; not a character in `MerchantDesk.turn.unseen`), or while his glance is in its `look` stage (anyone at his
   * counter, no exemption, as the look's catch). A wind-up doesn't count. Pure. Implemented by
   * TF8-fix-6; the hold machine (TF14-fix-4) calls it when present, else nothing blocks a start.
   */
  seesThief?(world: World, merchant: Merchant, actor: EntityId, content: Content): boolean;
  /** "Just browsing": raise his suspicion of this character (SPEC §6.6). */
  suspect(ctx: StepContext, merchant: EntityId, of: EntityId): void;
}

// ---- TF8 additions: the merchant's desk (`Merchant.desk`) --------------------------------------

/** Why he is out from behind his counter (SPEC §6.7: a coin, an NPC, a guard call). */
export type AwayReason =
  | 'coin'
  | 'npc'
  | 'guard'
  | 'call'
  /** TF0-fix-1: a THIEF! shout or a catch near his stall; he steps out round the counter to look (§6.6). */
  | 'commotion'
  /** TF0-fix-1: a restock trip out and behind his stall, out of its view, ≤ `restock.maxMs` (§6.6). */
  | 'restock';

/** What the merchant is doing (SPEC §6.6). Only `away` makes the back shelf reachable (§6.7). */
export type MerchantTask =
  /** Behind the counter with nobody to help. */
  | { k: 'idle' }
  /** Walking along the counter to `customer`, then helping them until `until` (dialog for players). */
  | { k: 'serve'; customer: EntityId; until: Tick; arrived: boolean; dialog: boolean }
  /**
   * A back-shelf item: `get` walks to the shelf (back to the counter), `bring` carries it to the
   * counter in front of `customer`, `stow` takes it back to the shelf. `customer` is null for a stow.
   */
  | {
      k: 'fetch';
      phase: 'get' | 'bring' | 'stow';
      slot: number;
      customer: EntityId | null;
      /**
       * TF0-fix-1 (Ask about, SPEC §6.7): the asking player's one safe counter grab while his back is
       * turned (from the turn until he is back at the counter); cleared once a grab by them starts.
       * Retired at TF0-fix-2 (SPEC §11 #47, no safe grab): unused from TF8-fix-4; name kept (frozen).
       */
      safeFor?: EntityId | null;
      /**
       * TF8-fix-2 (Ask about, SPEC §6.6): the tick his shelf trip ends and he turns back to face the
       * counter; he stays at the shelf until then. Since TF8-fix-5 (§11 #48) rolled per ask in
       * `merchants.askAboutMs` (0.5–3 s). Unset for an NPC's bring forward.
       */
      until?: Tick;
    }
  /** Showing a fetched item to `customer` at the counter until `until`. */
  | { k: 'show'; slot: number; customer: EntityId; until: Tick }
  /** Out from behind the counter: walks `path`, waits at the end until `until`, walks `back`. */
  | {
      k: 'away';
      reason: AwayReason;
      path: Vec2[];
      back: Vec2[];
      until: Tick;
      waiting: boolean;
      /** TF0-fix-1 (`commotion`): the spot he faces while he waits out front (SPEC §6.6). */
      lookAt?: Vec2;
      /**
       * TF8-fix-7 (SPEC §6.6, §11 #51): the customers he saw as he left. Until he heads home he sees
       * nobody else (his look aside), and them only while he keeps them in sight; unset from then on.
       */
      saw?: EntityId[];
      /** TF8-fix-7: this trip's one warning has been given; it covers him until he is back. */
      warned?: boolean;
    }
  // ---- TF8-fix-1 (C2): the nod, the idle cycle and refilling (pose names in brackets) ----
  /** The short nod that ends serving `customer` ("just browsing", an NPC done) [`nod`]. */
  | { k: 'nod'; customer: EntityId; until: Tick }
  /** Idle: standing behind the counter, waiting for customers [`idle`]. */
  | { k: 'wait'; until: Tick }
  /** Idle: calling out to the crowd, shout and wave (no text) [`callOut`]; pulls NPCs in. */
  | { k: 'callOut'; until: Tick }
  /**
   * Idle: turns, walks to the back shelf and stays until `until` [`shelfCheck`], moving the item in
   * shelf slot `from` to slot `to` halfway through (`moved`; a swap when `to` is full).
   */
  | {
      k: 'shelfCheck';
      from: number;
      to: number;
      until: Tick;
      arrived: boolean;
      moved: boolean;
    }
  /**
   * Refilling empty `slot` from back stock (SPEC §6.5): `fetch` walks to the back shelf and takes
   * `item` there until `until` [`fetch`], `carry` walks it to the slot [`carry`] and puts it down.
   */
  | { k: 'refill'; phase: 'fetch' | 'carry'; slot: number; item: ItemId; until: Tick };

/**
 * TF0-fix-6 (SPEC §6.6, §11 #51): the warning before he turns to customers he doesn't see yet. It runs
 * with `Merchant.glance = { stage: 'windup', at: null }`; he keeps his facing, then turns, with no look.
 */
export interface MerchantTurn {
  /** The tick he turns: `merchants.windupMs` after the warning starts. */
  until: Tick;
  /** Customers this turn would let him see: until `until` his sight neither catches nor blocks them. */
  unseen: EntityId[];
}

export interface MerchantDesk {
  /** Customers at his counter (browsing or mid-grab at his stall), in arrival order. */
  queue: EntityId[];
  /** Customers he has already helped while they stay at the counter (he moves on to others). */
  served: EntityId[];
  task: MerchantTask;
  /** A shelf slot he left on the counter (SPEC §6.6); he returns it when he comes back. */
  leftOut: number | null;
  /** TF0-fix-6 (SPEC §6.6, §11 #51): the turn warning running now. Set by TF8-fix-7. */
  turn?: MerchantTurn | null;
  /** TF0-fix-1: his next restock trip is due at this tick (SPEC §6.6, `merchants.restock`). */
  restockAt?: Tick;
  /**
   * TF8-fix-2 (SPEC §6.6 Ask about): the hold id of the asker's one safe counter grab, started while
   * his back was turned; neither his sight nor a glance catches it. Null once it has ended.
   * Retired at TF0-fix-2 (SPEC §11 #47, no safe grab): unused from TF8-fix-4; name kept (frozen).
   */
  safeHold?: number | null;
}
