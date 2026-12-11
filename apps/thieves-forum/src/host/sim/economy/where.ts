// Where trading applies (SPEC §6.4, §6.17 SELL): at the pawnbroker's counter (his browse zone, the same
// zone rules as any stall, §6.6) or beside an NPC shopper who wants something in your pack. Pure
// functions over the world and content, shared by the economy step, the SELL context provider and the
// phone's sheets (host/net), so all three agree.
import type { Content, ItemId } from '../../../content/types';
import { inBrowseZone, keepsBrowsing } from '../merchants/browse';
import type { Character, EntityId, Stall, World } from '../types';
import { ECONOMY_TUNING as T } from './tuning';

/** Activities a phone may trade from: walking about or standing at a counter. */
export const canTrade = (c: Character): boolean =>
  c.activity.k === 'free' || c.activity.k === 'browsing';

/** The round's open pawnbroker stall (it buys only, SPEC §6.5), or null. */
export function pawnStall(world: World, content: Content): Stall | null {
  return world.stalls.find((s) => s.open && !content.shops[s.shop].sells) ?? null;
}

/**
 * At the pawnbroker's counter: inside his browse zone (`keep`: the wider band that keeps an open sheet
 * open while walking along the counter, SPEC §6.6).
 */
export function atPawnbroker(world: World, content: Content, c: Character, keep = false): boolean {
  const s = pawnStall(world, content);
  if (!s) return false;
  const d = content.layout.stalls[s.id]!;
  const z = content.balance.merchants.browse;
  return keep ? keepsBrowsing(d, c.x, c.y, z) : inBrowseZone(d, c.x, c.y, z);
}

/** An NPC shopper that can buy from players now (not walking on or off, not caught or pointing). */
export function isShopper(c: Character): boolean {
  if (c.control.k !== 'npc') return false;
  const s = c.npc.state;
  return s !== 'entering' && s !== 'leaving' && canTrade(c);
}

/**
 * The nearest NPC shopper within `reach` of `c` whose wish list names an item in `pack` (SPEC §6.4:
 * "only items on that shopper's wish list"), or null.
 */
export function sellBuyer(
  world: World,
  c: Character,
  pack: readonly ItemId[],
  reach: number = T.sellReach,
): EntityId | null {
  let best: { id: EntityId; d: number } | null = null;
  for (const o of world.characters) {
    if (o.id === c.id || !isShopper(o)) continue;
    const d = Math.hypot(o.x - c.x, o.y - c.y);
    if (d > reach || (best && d >= best.d)) continue;
    if (!o.npc.wants.some((w) => pack.includes(w))) continue;
    best = { id: o.id, d };
  }
  return best?.id ?? null;
}

/** `buyer` is still an NPC shopper within `reach` of `c` (an open sell sheet stays open). */
export function buyerNear(
  world: World,
  c: Character,
  buyer: EntityId,
  reach: number = T.sellKeep,
): Character | null {
  const o = world.characters.find((x) => x.id === buyer);
  if (!o || !isShopper(o)) return null;
  return Math.hypot(o.x - c.x, o.y - c.y) <= reach ? o : null;
}
