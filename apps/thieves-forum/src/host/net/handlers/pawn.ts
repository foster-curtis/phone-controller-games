// `browse`, the main-button SELL tap (SPEC §6.17, §12.5): at the pawnbroker's counter it opens his sheet
// (today's offer per pack item at the rate of the moment), beside an NPC shopper who wants something in
// the pack the sell sheet (its wants and offers). There is no BROWSE since TF12-fix-1 (walking up opens a
// stall view), so the tap's only meaning is SELL. The sheet goes to this phone only, built from the
// round's world and ledger (`context/sell.ts`); a tap again refreshes it (a re-rolled rate). The file is
// named for the pawnbroker because `browse.ts` was retired with BROWSE (BUILD_PLAN §8 [TF13]); the
// registry keys handlers by tag.
import { sellBuyer } from '../../sim/economy';
import { THEFT_HOOKS } from '../../sim/stalls';
import { CONTENT } from '../../../content';
import { packOf, pawnSheetFor, sellSheetFor } from '../context/sell';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'browse',
  handle(_msg, from, ctx) {
    const w = ctx.world();
    const c = ctx.character(from);
    if (!ctx.playing() || !w || !c) return;
    const ledger = THEFT_HOOKS.ledger;
    const pawn = pawnSheetFor(w, CONTENT, c, ledger);
    if (pawn) return ctx.send({ t: 'pawnSheet', sheet: pawn }, from);
    const buyer = sellBuyer(w, c, packOf(ledger, c));
    const sheet = buyer === null ? null : sellSheetFor(w, CONTENT, c, buyer, ledger);
    if (sheet) ctx.send({ t: 'sellSheet', sheet }, from);
  },
});
