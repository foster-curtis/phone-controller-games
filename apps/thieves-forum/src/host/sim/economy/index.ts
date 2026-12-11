// Economy (SPEC §6.4, §6.5, §6.17; §12.3 step 9): the pawnbroker's rate of the moment (re-rolled every
// `pawn.rerollMs` for everyone from the round's `pawn` stream), buying at the counter price from the
// merchant's dialog (Buy…), selling to the pawnbroker at that rate or to an NPC shopper at its own sale
// rate (rolled at spawn, `npc/mind.ts`; only items on its wish list), and NPC purchases
// (`NPC_HOOKS.buy` → `npc/buying.ts`). Money moves through the round's ledger (`THEFT_HOOKS.ledger`,
// set by the host wiring); phones hear about it privately and the TV sees only a stall's stock change
// (SPEC §6.11, §12.3). The SELL tap's sheets are built host-side (`net/context/sell.ts`).
// Frozen at TF0 (BUILD_PLAN §3): the exported names and signatures; the bodies are the owner's.
import { ITEMS } from '../../../content/items';
import type { ItemDef, ItemId } from '../../../content/types';
import { browsingStall, endService } from '../merchants';
import { npcBuy } from '../npc/buying';
import { NPC_HOOKS } from '../npc/hooks';
import { stalls, THEFT_HOOKS } from '../stalls';
import type { StepContext } from '../systems';
import type { Character, PlayerId, StallSlot, World } from '../types';
import { isLucky, lowRoll } from './rolls';
import type { EconomyApi } from './types';
import { atPawnbroker, canTrade, isShopper } from './where';
import { ECONOMY_TUNING } from './tuning';

export type { EconomyApi } from './types';
export { isLucky, lowRoll } from './rolls';
export { atPawnbroker, buyerNear, canTrade, isShopper, pawnStall, sellBuyer } from './where';
export { ECONOMY_TUNING } from './tuning';

// TF2's hook: NPCs that finish browsing a wish-list stall buy there (SPEC §6.10).
NPC_HOOKS.buy = npcBuy;

const playerChar = (w: World, p: PlayerId): Character | null =>
  w.characters.find((c) => c.control.k === 'player' && c.control.playerId === p) ?? null;
// Offers take no content argument (frozen signature): values come from the shared item table.
const itemValue = (item: ItemId): number => ITEMS.find((i) => i.id === item)?.value ?? 0;
const defOf = (items: readonly ItemDef[], id: ItemId) => items.find((i) => i.id === id) ?? null;

/** Re-rolls the pawnbroker's rate of the moment when its window ends (SPEC §6.4: every 45 s). */
function rerollPawn(ctx: StepContext): void {
  const w = ctx.world;
  if (w.tick < w.pawn.rerollAt) return;
  const b = ctx.content.balance;
  const [min, max] = b.pawn.rate;
  w.pawn.rate = lowRoll(ctx.rng('pawn'), min, max, b.luck.skew);
  w.pawn.rerollAt = w.tick + ctx.ticks(b.pawn.rerollMs);
}

/** The slot a purchase takes `item` from: the counter first, then a shelf spot; never a held one. */
function purchaseSlot(slots: readonly StallSlot[], item: ItemId): StallSlot | null {
  const free = slots.filter((s) => s.item === item && s.heldBy === null);
  return free.find((s) => s.row === 'counter') ?? free[0] ?? null;
}

export function step(ctx: StepContext): void {
  rerollPawn(ctx);
  if (ctx.world.phase !== 'play') return;
  for (const cmd of ctx.commands) {
    if (cmd.k === 'buy') economy.buy(ctx, cmd.player, cmd.item);
    else if (cmd.k === 'sell') economy.sell(ctx, cmd.player, cmd.item, cmd.to);
  }
}

export const economy: EconomyApi = {
  roll: (rng, [min, max], skew) => lowRoll(rng, min, max, skew),

  pawnOffer(world, item) {
    return Math.floor(itemValue(item) * world.pawn.rate);
  },

  npcOffer(world, npc, item) {
    const c = world.characters.find((x) => x.id === npc);
    if (!c || c.control.k !== 'npc' || !c.npc.wants.includes(item)) return null;
    return Math.floor(itemValue(item) * c.npc.saleRate);
  },

  buy(ctx, player, item) {
    const w = ctx.world;
    const c = playerChar(w, player);
    const ledger = THEFT_HOOKS.ledger;
    const def = defOf(ctx.content.items, item);
    if (w.phase !== 'play' || !c || !c.side || !ledger || !def || !canTrade(c)) return false;
    // Buy… is the merchant's dialog list: only at the stall the phone is browsing (SPEC §6.6).
    const at = browsingStall(w, c.id);
    const s = at === null ? null : w.stalls.find((x) => x.id === at);
    const sl = s ? purchaseSlot(s.slots, item) : null;
    const acc = ledger.account(c.side);
    if (!s || !sl || !acc || acc.purse < def.value) return false;
    // Pack full: "Too heavy" (SPEC §6.5).
    if (ledger.packWeight(c.side) + def.weight > ctx.content.balance.match.packCapacity)
      return false;
    ledger.debit(c.side, def.value, 'sink');
    ledger.addItem(c.side, { item: def.id, value: def.value, weight: def.weight });
    // The TV sees only the stock change (SPEC §12.3: a purchase is `stallChanged`, like a grab).
    stalls.take(ctx, s.id, sl.slot);
    ctx.emit({ ch: 'phone', player, e: 'bought', item: def.id, price: def.value });
    ctx.emit({ ch: 'phone', player, e: 'bagChanged' });
    // Buying is instant; the dialog closes and he moves on (SPEC §6.6).
    if (s.merchant !== null) endService(ctx, s.merchant, c.id);
    return true;
  },

  sell(ctx, player, item, to) {
    const w = ctx.world;
    const c = playerChar(w, player);
    const ledger = THEFT_HOOKS.ledger;
    if (w.phase !== 'play' || !c || !c.side || !ledger || !canTrade(c)) return false;
    if (!ledger.account(c.side)?.pack.some((e) => e.item === item)) return false;
    const b = ctx.content.balance;
    let price: number;
    let lucky: boolean;
    let buyer: Character | null = null;
    if (to === 'pawn') {
      if (!atPawnbroker(w, ctx.content, c, true)) return false;
      price = economy.pawnOffer(w, item);
      lucky = isLucky(w.pawn.rate, b.pawn.rate);
    } else {
      buyer = w.characters.find((x) => x.id === to) ?? null;
      if (!buyer || !isShopper(buyer)) return false;
      if (Math.hypot(buyer.x - c.x, buyer.y - c.y) > ECONOMY_TUNING.sellKeep) return false;
      const offer = economy.npcOffer(w, buyer.id, item);
      if (offer === null) return false;
      price = offer;
      lucky = isLucky(buyer.npc.saleRate, b.npcSale.rate);
    }
    ledger.removeItem(c.side, item);
    ledger.credit(c.side, price);
    if (buyer) {
      // It bought what it wanted: one fewer want, and it pays from its purse (never below 0).
      buyer.npc.wants.splice(buyer.npc.wants.indexOf(item), 1);
      buyer.npc.purse = Math.max(0, buyer.npc.purse - price);
    }
    ctx.emit({ ch: 'phone', player, e: 'sold', item, price, lucky });
    ctx.emit({ ch: 'phone', player, e: 'bagChanged' });
    return true;
  },
};
