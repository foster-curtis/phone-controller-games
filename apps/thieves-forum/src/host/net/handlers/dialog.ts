// `dialog { pick }` (SPEC §6.6): Just browsing (his reply on this phone, suspicion) or Ask about… (he
// fetches it, his back to the counter). Buy… is the phone's list; the purchase is `buy` (TF13). There
// is no Leave since TF12-fix-1 (walking away ends the dialog): an old phone's `leave` is ignored.
import type { SimCommand } from '../../sim/types';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'dialog',
  handle(msg, from, ctx) {
    if (!ctx.playing() || !ctx.character(from) || msg.pick === 'leave') return;
    const cmd: SimCommand =
      msg.pick === 'ask'
        ? { k: 'dialog', player: from, pick: 'ask', slot: msg.slot }
        : { k: 'dialog', player: from, pick: 'browsing' };
    ctx.command(cmd);
  },
});
