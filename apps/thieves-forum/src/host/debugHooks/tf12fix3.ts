// Merchant back-turned hook group (BUILD_PLAN TF12-fix-3; e2e `tf12-slice.spec.ts`; SPEC §6.6, §6.7,
// §11 #39): since the C4 redesign a grab in front of a merchant facing his counter is caught at once,
// so a staged steal beat first turns his back: he goes to his back shelf and stays there (a long shelf
// check, everyone at his counter counted as served, no restock trip) until released. A glance still
// works from there (`glanceOnHold`). Debug only: nothing outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import type { Merchant, World } from '../sim/types';

const FOREVER = 1e9;

const tf12fix3: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const turned = new Set<number>();

  function pin(w: World, m: Merchant): void {
    const dk = m.desk;
    if (!dk || m.shouting !== null) return;
    dk.restockAt = FOREVER;
    dk.served = [...dk.queue];
    if (dk.task.k === 'shelfCheck') return;
    const shelf = w.stalls.find((s) => s.id === m.stall)?.slots.find((s) => s.row === 'shelf');
    if (!shelf) return;
    dk.task = {
      k: 'shelfCheck',
      from: shelf.slot,
      to: shelf.slot,
      until: FOREVER,
      arrived: false,
      moved: true,
    };
  }

  /**
   * That stall's merchant turns his back (`on`): to his back shelf and stays there; `false` lets him
   * go. Returns whether he now stands at the shelf, back to the counter (poll until true).
   */
  register('turnBack', (stall: number, on = true) => {
    const w = world();
    const m = w?.merchants.find((x) => x.stall === stall);
    if (!w || !m) return false;
    if (!on) {
      turned.delete(stall);
      if (m.desk?.task.k === 'shelfCheck') m.desk.task.until = w.tick;
      return false;
    }
    turned.add(stall);
    pin(w, m);
    const t = m.desk?.task;
    return t?.k === 'shelfCheck' && t.arrived && m.spot === 'shelf';
  });

  rt.onStep((sim) => {
    for (const m of sim.world.merchants) if (turned.has(m.stall)) pin(sim.world, m);
  });
};

export default tf12fix3;
