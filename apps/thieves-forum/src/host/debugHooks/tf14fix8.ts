// Back-turned hook group (BUILD_PLAN TF14-fix-8; e2e `tf14-watched.spec.ts`; SPEC §6.6, §11 #51): makes a
// stall's merchant's stay at his back shelf open-ended. `turnBack` (tf12fix3.ts) leaves a shelf check he
// is already on alone, and one he picked himself ends after a few seconds: he warns and turns to a grab
// the spec started at his back. Debug only: nothing outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import type { World } from '../sim/types';

const FOREVER = 1e9;

const tf14fix8: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const kept = new Set<number>();

  function extend(w: World): void {
    for (const m of w.merchants) {
      const t = m.desk?.task;
      if (kept.has(m.stall) && t?.k === 'shelfCheck') t.until = FOREVER;
    }
  }

  /**
   * While `on`, no shelf check of that stall's merchant ends, his own included. Turn it on while he is
   * still held at his counter (`faceCounter`), so it covers the first check he picks after that.
   */
  register('stayAtShelf', (stall: number, on = true) => {
    if (on) kept.add(stall);
    else kept.delete(stall);
    const w = world();
    if (w) extend(w);
  });

  rt.onStep((sim) => extend(sim.world));
};

export default tf14fix8;
