// `tipOpen` (SPEC §6.13, §6.17, §12.6): Tip guard tapped. The sheet is recorded in the sim with the hot
// set at the tap, and the TV's snapshot goes to that phone only (net/snapshot.ts).
import { openTip } from '../snapshot';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'tipOpen',
  handle(_msg, from, ctx) {
    openTip(ctx, from).catch((e: unknown) =>
      console.warn("Thieves' Forum: tip snapshot failed", e),
    );
  },
});
