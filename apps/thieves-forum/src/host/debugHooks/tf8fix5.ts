// Ask about turn-back hook group (BUILD_PLAN TF8-fix-5; e2e `tf8-merchants.spec.ts`; SPEC §6.6, §7,
// §11 #48): the tick a stall's merchant turns back from an Ask about fetch (rolled per ask in
// `merchants.askAboutMs`), and pinning it, so a spec can time grabs against a known turn-back. A pin may
// come before the ask (it waits for the fetch) or after his turn warning began (it calls that off):
// on a slow machine a pin sent after the ask can land in the warning or after the turn (TF14-fix-9).
// Debug only: nothing outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import type { World } from '../sim/types';
import { dropWarning } from './tf12fix3';

/** What a pin replaced: the rolled tick, the tick it landed, the new one, and whether he was warning. */
interface Pinned {
  rolled: number;
  tick: number;
  until: number;
  warned: boolean;
}

const tf8fix5: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const armed = new Map<number, number>();
  const last = new Map<number, Pinned>();
  const merchantAt = (stall: number) => world()?.merchants.find((m) => m.stall === stall) ?? null;
  const fetchAt = (stall: number) => {
    const t = merchantAt(stall)?.desk?.task;
    return t?.k === 'fetch' && t.until !== undefined ? t : null;
  };

  function pin(stall: number, ticks: number): Pinned | null {
    const t = fetchAt(stall);
    const w = world();
    if (!t || !w || t.phase !== 'get' || w.tick >= t.until!) return null;
    const rolled = t.until!;
    const warned = dropWarning(merchantAt(stall)!);
    t.until = w.tick + ticks;
    const done = { rolled, tick: w.tick, until: t.until, warned };
    last.set(stall, done);
    return done;
  }

  /** The Ask about fetch's turn-back tick and the sim tick now, or null when he isn't on one. */
  register('askTurnBack', (stall: number) => {
    const t = fetchAt(stall);
    return t ? { until: t.until!, tick: world()!.tick, phase: t.phase } : null;
  });
  /**
   * Pins the running Ask about fetch's turn-back to `ticks` from now, before he turns; null when he
   * isn't fetching.
   */
  register('pinAskTurnBack', pin);
  /** Before the ask: pins that stall's next Ask about fetch on the step it starts (see `askPinned`). */
  register('pinNextAsk', (stall: number, ticks: number) => {
    last.delete(stall);
    armed.set(stall, ticks);
  });
  /** That stall's latest pin, or null while `pinNextAsk` still waits. */
  register('askPinned', (stall: number) => last.get(stall) ?? null);

  rt.onStep(() => {
    for (const [stall, ticks] of armed) if (pin(stall, ticks)) armed.delete(stall);
  });
};

export default tf8fix5;
