// `toss { x, y }` (SPEC §6.9): toss a coin along the stick's aim at the tap (ints −100..100; 0,0 = the
// character's facing). Cost, cooldown and the throw are the sim's (`distractions/coinToss.ts`).
import { STICK_MAX } from '../../../shared/messages';
import { defineHandler } from '../types';

export default defineHandler({
  t: 'toss',
  handle(msg, from, ctx) {
    if (!ctx.playing() || !ctx.character(from)) return;
    ctx.command({ k: 'toss', player: from, dir: { x: msg.x / STICK_MAX, y: msg.y / STICK_MAX } });
  },
});
