// `sell { item, to }` (SPEC §6.4, §6.17): sells a pack item to the pawnbroker (`to: 'pawn'`, the rate of
// the moment) or to the NPC shopper named by the sell sheet's buyer token (its own rate, only items on
// its wish list). The economy step checks where the phone stands and pays through the ledger. The
// pawnbroker's sheet stays open (the phone redraws it from the new pack); a shopper's sheet closes after
// its sale, since what it still wants has changed (a SELL tap again reopens it).
import { isItemId } from '../../../content';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'sell',
  handle(msg, from, ctx) {
    if (!ctx.playing() || !ctx.character(from) || !isItemId(msg.item)) return;
    ctx.command({ k: 'sell', player: from, item: msg.item, to: msg.to });
    if (msg.to !== 'pawn') ctx.send({ t: 'sellSheet', sheet: null }, from);
  },
});
