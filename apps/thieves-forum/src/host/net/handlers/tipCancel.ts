// `tipCancel` (SPEC §6.13, §6.17): the tip sheet closed without a send: no fee, the tipper walks again.
import { tipBlobs } from '../snapshot';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'tipCancel',
  handle(_msg, from, ctx) {
    tipBlobs().forget(from);
    if (!ctx.character(from)) return;
    ctx.command({ k: 'tipCancel', player: from });
  },
});
