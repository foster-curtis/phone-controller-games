// NPCs buy for real (SPEC §6.10 "NPCs buy and sell for real", §6.5 stock): an NPC that finished browsing
// its wish-list stall buys one item it can afford from that stall's rows (counter or back shelf, never
// a rare: rares are the thieves' prize, §6.5). The item leaves the stall (the TV sees only
// `stallChanged`, as for any purchase, SPEC §12.3), the merchant refills the spot from back stock
// later, so busy stalls can run out of their uncommon stock. Plugged into TF2's `NPC_HOOKS.buy` by the
// economy module (TF13). Rolls come from the round's `npcBuy` stream, so the minds' own streams keep
// their places.
import type { StallId } from '../../../content/types';
import { stalls } from '../stalls';
import type { StepContext } from '../systems';
import type { Character } from '../types';

export function npcBuy(ctx: StepContext, buyer: Character, stall: StallId): void {
  const s = ctx.world.stalls.find((x) => x.id === stall);
  if (!s?.open || !ctx.content.shops[s.shop].sells) return;
  const purse = buyer.npc.purse;
  const choices = s.slots.filter((sl) => {
    if (sl.item === null || sl.heldBy !== null) return false;
    const def = ctx.content.items.find((i) => i.id === sl.item);
    return !!def && def.rarity !== 'rare' && def.value <= purse;
  });
  if (choices.length === 0) return;
  const sl = choices[ctx.rng('npcBuy').int(0, choices.length - 1)]!;
  const def = ctx.content.items.find((i) => i.id === sl.item)!;
  buyer.npc.purse -= def.value;
  stalls.take(ctx, s.id, sl.slot);
}
