// Caught by sight and who can reach the back shelf (SPEC §6.6, §6.7; §11 #39, #43; TF8-fix-2): the
// merchant's front arc, the customer he is attending, "serving another customer", the back shelf per
// actor (`shelfOpenFor`), and his walk out from behind the counter round its end (never through it).
// Pure functions of world state that import no step code, so the stall view and the hold machine can
// ask them without an import cycle.
import type { StallSlotDef, Vec2 } from '../../../content/types';
import type { EntityId, Merchant, World } from '../types';
import { MERCHANT_TUNING as T } from './tuning';

/** True when (x, y) lies within ±`arcDeg` of his facing (SPEC §7 "Merchant front arc"). */
export function inFrontArc(
  m: Pick<Merchant, 'x' | 'y' | 'facing'>,
  x: number,
  y: number,
  arcDeg: number,
): boolean {
  const dx = x - m.x;
  const dy = y - m.y;
  if (Math.hypot(dx, dy) < 1e-9) return true;
  let a = Math.atan2(dy, dx) - m.facing;
  a = Math.atan2(Math.sin(a), Math.cos(a));
  return Math.abs(a) <= (arcDeg * Math.PI) / 180 + 1e-9;
}

/**
 * The customer he is attending (walking to, helping, showing, nodding to, carrying an item to), or
 * null. Fetching from the shelf (`get`) is not attending: his back is turned.
 */
export function attending(m: Merchant): EntityId | null {
  const t = m.desk?.task;
  if (!t) return null;
  if (t.k === 'serve' || t.k === 'show' || t.k === 'nod') return t.customer;
  if (t.k === 'fetch' && t.phase === 'bring') return t.customer;
  return null;
}

/**
 * Serving a customer other than `actor` (SPEC §6.6 exception, §11 #39): walking to them, helping, a
 * dialog, showing an item, the nod, or fetching and bringing an item for them. His instant catch is off
 * for `actor` meanwhile (the glance still applies).
 */
export function servingOther(m: Merchant, actor: EntityId): boolean {
  const t = m.desk?.task;
  if (!t || m.shouting !== null) return false;
  if (t.k === 'serve' || t.k === 'show' || t.k === 'nod') return t.customer !== actor;
  if (t.k === 'fetch') return t.customer !== null && t.customer !== actor;
  return false;
}

/**
 * Is his back shelf reachable for `actor` now (SPEC §6.7): he is out from behind his counter, or he is
 * serving another customer, but never while he stands at the back shelf himself.
 */
export function shelfOpenFor(_world: World, m: Merchant, actor: EntityId): boolean {
  if (m.spot === 'away') return true;
  return m.spot !== 'shelf' && servingOther(m, actor);
}

// ---- walking out round the counter end (SPEC §6.6 commotion, restock; TF8-fix-2) --------------

/** x of the counter end on `side` (−1 left, +1 right): between the stall wall and the counter. */
export function counterEndX(d: StallSlotDef, side: -1 | 1): number {
  return side < 0 ? d.footprint.x + T.endInset : d.footprint.x + d.footprint.w - T.endInset;
}

/** The nearer counter end to x. */
export const sideToward = (d: StallSlotDef, x: number): -1 | 1 =>
  x < d.footprint.x + d.footprint.w / 2 ? -1 : 1;

/** On his own walking line at the counter end (still behind the counter). */
export const endOnLine = (d: StallSlotDef, side: -1 | 1): Vec2 => ({
  x: counterEndX(d, side),
  y: d.merchantCounterY,
});

/** Just out in front, beside the counter end (on the customers' line). */
export const outFront = (d: StallSlotDef, side: -1 | 1): Vec2 => ({
  x: counterEndX(d, side),
  y: d.customer.y,
});

/** Behind the stall at that end: round the back shelf, out of the stall's view (restock). */
export const behindStall = (d: StallSlotDef, side: -1 | 1): Vec2 => ({
  x: counterEndX(d, side),
  y: d.merchantShelfY - T.behindShelf,
});

/**
 * Behind his counter: between his shelf and counter lines and within the counter ends (SPEC §6.7). Out
 * of it he is `away` and the back shelf is open.
 */
export function behindCounter(d: StallSlotDef, x: number, y: number): boolean {
  const e = T.arrive + 1e-6; // he counts as there within `arrive` of a walk target
  return (
    y >= d.merchantShelfY - e &&
    y <= d.merchantCounterY + e &&
    x >= counterEndX(d, -1) - e &&
    x <= counterEndX(d, 1) + e
  );
}

/** True when the segment a→b crosses the counter (its front edge between the customer-line ends). */
export function crossesCounter(d: StallSlotDef, a: Vec2, b: Vec2): boolean {
  const y = d.counterY;
  if ((a.y - y) * (b.y - y) > 0 || a.y === b.y) return false;
  const x = a.x + ((b.x - a.x) * (y - a.y)) / (b.y - a.y);
  return x > d.customer.x0 && x < d.customer.x1;
}
