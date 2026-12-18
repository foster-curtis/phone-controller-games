// `buy { item }` (SPEC §6.4, §6.6 Buy…): buys an item from the stall the phone is browsing at its
// counter price; the economy step checks the bag, the pack weight ("Too heavy") and the stock.
import { isItemId } from '../../../content';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'buy',
  handle(msg, from, ctx) {
    if (!ctx.playing() || !ctx.character(from) || !isItemId(msg.item)) return;
    ctx.command({ k: 'buy', player: from, item: msg.item });
  },
});
