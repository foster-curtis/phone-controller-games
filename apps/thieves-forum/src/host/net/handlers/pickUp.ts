// `pickUp` (SPEC §6.9, §6.17; §11 #41): the main button's PICK UP tap over a coin on the ground. The
// host picks the coin (the nearest within reach) and the sim walks the character to its side spot,
// then plays the look-down and bend (`sim/distractions/coins.ts`).
import { defineHandler } from '../types';

export default defineHandler({
  t: 'pickUp',
  handle(_msg, from, ctx) {
    if (!ctx.playing() || !ctx.character(from)) return;
    ctx.command({ k: 'pickUp', player: from });
  },
});
