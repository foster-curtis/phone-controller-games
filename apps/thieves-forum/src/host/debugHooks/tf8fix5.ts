// Ask about turn-back hook group (BUILD_PLAN TF8-fix-5; e2e `tf8-merchants.spec.ts`; SPEC §6.6, §7,
// §11 #48): the tick a stall's merchant turns back from an Ask about fetch (rolled per ask in
// `merchants.askAboutMs`), and pinning it, so a spec can time grabs against a known turn-back.
// Debug only: nothing outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import type { World } from '../sim/types';

const tf8fix5: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const fetchAt = (stall: number) => {
    const t = world()?.merchants.find((m) => m.stall === stall)?.desk?.task;
    return t?.k === 'fetch' && t.until !== undefined ? t : null;
  };

  /** The Ask about fetch's turn-back tick and the sim tick now, or null when he isn't on one. */
  register('askTurnBack', (stall: number) => {
    const t = fetchAt(stall);
    return t ? { until: t.until!, tick: world()!.tick, phase: t.phase } : null;
  });
  /**
   * Pins the running Ask about fetch's turn-back to `ticks` from now, before he turns; returns the
   * rolled tick, the tick now and the pinned one, or null when he isn't fetching (yet).
   */
  register('pinAskTurnBack', (stall: number, ticks: number) => {
    const t = fetchAt(stall);
    const w = world();
    if (!t || !w || t.phase !== 'get' || w.tick >= t.until!) return null;
    const rolled = t.until!;
    t.until = w.tick + ticks;
    return { rolled, tick: w.tick, until: t.until };
  });
};

export default tf8fix5;
