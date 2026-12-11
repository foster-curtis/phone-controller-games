// `leave` (SPEC §6.18 Leave game): full removal. The match drops the player; in a round their character
// walks off the map like a leaving NPC (TF16, `sim/lifecycle`).
import { defineHandler } from '../types';

export default defineHandler({
  t: 'leave',
  handle(_msg, from, ctx) {
    ctx.inputs.forget(from);
    ctx.match({ type: 'leave', id: from });
  },
});
