// Auto-browse (SPEC §6.6, §6.17; TF8-fix-1, C2): a character standing in a stall's browse zone, in front
// of its counter along the counter's length plus a small margin, is browsing it, with hysteresis: it
// stays browsing while walking along the counter, and stops about one character width past either
// counter end or a short step further from the counter than the zone's front edge ("down", away).
// Pure functions over layout and balance, so the zone rules test headless.
import type { Balance, Content, StallId, StallSlotDef } from '../../../content/types';
import type { World } from '../types';

type BrowseZone = Balance['merchants']['browse'];

/** How far behind the counter's front edge the zone reaches (inside the footprint nobody stands). */
const BEHIND = 1;

/** Inside the zone that starts browsing. */
export function inBrowseZone(d: StallSlotDef, x: number, y: number, z: BrowseZone): boolean {
  const fp = d.footprint;
  return (
    x >= fp.x - z.margin &&
    x <= fp.x + fp.w + z.margin &&
    y >= d.counterY - BEHIND &&
    y <= d.counterY + z.depth
  );
}

/** Still inside the wider zone that keeps browsing going (the hysteresis band). */
export function keepsBrowsing(d: StallSlotDef, x: number, y: number, z: BrowseZone): boolean {
  const fp = d.footprint;
  return (
    x >= fp.x - z.sideExit &&
    x <= fp.x + fp.w + z.sideExit &&
    y >= d.counterY - BEHIND &&
    y <= d.counterY + z.depth + z.downExit
  );
}

/** Distance from a point to a stall's customer line (where browsers stand). */
export function toCustomerLine(d: StallSlotDef, x: number, y: number): number {
  const dx = Math.max(d.customer.x0 - x, 0, x - d.customer.x1);
  return Math.hypot(dx, y - d.customer.y);
}

/**
 * The stall a character at (x, y) browses now, given the one it browsed last step (`cur`): it keeps
 * `cur` inside the keep band, unless it is past `cur`'s counter and inside another stall's zone (walking
 * on to the neighbour); otherwise the nearest open selling stall whose zone it is in, or null. The
 * pawnbroker is never browsed (its tap is SELL, TF13).
 */
export function browseZoneStall(
  world: World,
  content: Content,
  x: number,
  y: number,
  cur: StallId | null,
): StallId | null {
  const z = content.balance.merchants.browse;
  let enter: { id: StallId; d: number } | null = null;
  let keep = false;
  for (const s of world.stalls) {
    if (!s.open || !content.shops[s.shop].sells) continue;
    const d = content.layout.stalls[s.id]!;
    if (s.id === cur) keep = keepsBrowsing(d, x, y, z);
    if (!inBrowseZone(d, x, y, z)) continue;
    const dist = toCustomerLine(d, x, y);
    if (enter === null || dist < enter.d) enter = { id: s.id, d: dist };
  }
  if (cur !== null && keep) {
    const fp = content.layout.stalls[cur]!.footprint;
    const alongCounter = x >= fp.x && x <= fp.x + fp.w;
    if (alongCounter || enter === null || enter.id === cur) return cur;
  }
  return enter?.id ?? null;
}
