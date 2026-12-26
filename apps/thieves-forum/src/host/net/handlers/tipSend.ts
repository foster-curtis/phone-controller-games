// `tipSend { target }` (SPEC §6.13): SEND GUARD on a picked suspect. The sim pays the fee and judges
// (hot at the snapshot or now); the phone hears `tipResult`, and a landed tip's cut comes with the catch.
import { defineHandler } from '../types';

export default defineHandler({
  t: 'tipSend',
  handle(msg, from, ctx) {
    if (!ctx.playing() || !ctx.character(from)) return;
    ctx.command({ k: 'tipSend', player: from, target: msg.target });
  },
});
