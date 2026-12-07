// SELL on the main button (SPEC §6.17, §6.4): at the pawnbroker's counter, or beside an NPC shopper who
// wants something in your pack (BUILD_PLAN §8 [TF13]: a shopper who wants nothing you carry leaves the
// button free for PICKPOCKET). Also builds the two private sheets the SELL tap opens, so the button, the
// sheets and the economy step read the same rules (`sim/economy/where.ts`):
// - pawnbroker: today's offer per pack item at the rate of the moment, and when it re-rolls;
// - sell: what that shopper wants and its over-value offers for matching pack items.
import type { Content, ItemId } from '../../../content/types';
import type { PawnSheet, PriceRow, SellSheet } from '../../../shared/messages';
import { atPawnbroker, buyerNear, canTrade, economy, sellBuyer } from '../../sim/economy';
import type { Ledger } from '../../sim/ledger/types';
import { THEFT_HOOKS } from '../../sim/stalls';
import type { Character, EntityId, World } from '../../sim/types';
import { STEP_MS } from '../../sim/types';
import type { ContextProvider } from '../types';

/** The item ids in a character's pack (empty without a ledger or for NPCs). */
export function packOf(ledger: Ledger | null, c: Character): ItemId[] {
  const acc = c.side && ledger ? ledger.account(c.side) : null;
  return acc ? acc.pack.map((e) => e.item) : [];
}

const nameOf = (content: Content, id: ItemId) => content.items.find((i) => i.id === id)?.name ?? id;

/** One row per distinct pack item. */
function rows(content: Content, pack: readonly ItemId[], price: (id: ItemId) => number | null) {
  const out: PriceRow[] = [];
  for (const id of new Set(pack)) {
    const p = price(id);
    if (p !== null) out.push({ item: id, name: nameOf(content, id), price: p });
  }
  return out;
}

/**
 * The pawnbroker's sheet for `c` (SPEC §6.17): today's offer per pack item and the ms until the rate
 * re-rolls (sim ms: equal to wall ms outside the debug `timeScale`). Null when `c` isn't at his counter
 * (`keep`: the wider band that keeps browsing going, SPEC §6.6).
 */
export function pawnSheetFor(
  world: World,
  content: Content,
  c: Character,
  ledger: Ledger | null,
  keep = false,
): PawnSheet | null {
  if (world.phase !== 'play' || !canTrade(c) || !atPawnbroker(world, content, c, keep)) return null;
  const offers = rows(content, packOf(ledger, c), (id) => economy.pawnOffer(world, id));
  const endsInMs = Math.round(Math.max(0, (world.pawn.rerollAt - world.tick) * STEP_MS));
  return { offers, endsInMs };
}

/**
 * The sell sheet for `c` and NPC `buyer` (SPEC §6.17): what it wants, and its offer for each matching
 * pack item. Null once the buyer is gone, out of reach or no longer shopping.
 */
export function sellSheetFor(
  world: World,
  content: Content,
  c: Character,
  buyer: EntityId,
  ledger: Ledger | null,
): SellSheet | null {
  if (world.phase !== 'play' || !canTrade(c)) return null;
  const o = buyerNear(world, c, buyer);
  if (!o) return null;
  const offers = rows(content, packOf(ledger, c), (id) => economy.npcOffer(world, o.id, id));
  return { to: o.id, wants: [...o.npc.wants], offers };
}

const sell: ContextProvider = {
  action: 'sell',
  available({ world, character, content }) {
    if (world.phase !== 'play' || !canTrade(character)) return false;
    if (atPawnbroker(world, content, character)) return true;
    return sellBuyer(world, character, packOf(THEFT_HOOKS.ledger, character)) !== null;
  },
};

export default sell;
