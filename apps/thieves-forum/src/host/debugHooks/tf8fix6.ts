// Watched-thief hook group (BUILD_PLAN TF8-fix-6; e2e `tf8-merchants.spec.ts`; SPEC §6.6, §6.17, §11
// #49): holds a stall's merchant at his counter facing it, so a spec can turn him to a grab that started
// behind his back (`turnBack`, tf12fix3.ts), and reads whether he sees a player's character. Debug only:
// it names players, so nothing outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import { merchants } from '../sim/merchants';
import type { Merchant, World } from '../sim/types';

const FOREVER = 1e9;

const tf8fix6: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const facing = new Set<number>();
  const merchantAt = (stall: number) => world()?.merchants.find((m) => m.stall === stall) ?? null;

  function pin(m: Merchant): void {
    const dk = m.desk;
    if (!dk || m.shouting !== null) return;
    dk.restockAt = FOREVER;
    dk.served = [...dk.queue];
    if (dk.task.k !== 'wait') dk.task = { k: 'wait', until: FOREVER };
  }

  /** That stall's merchant goes to his counter and stands facing it (`on`), until released. */
  register('faceCounter', (stall: number, on = true) => {
    const m = merchantAt(stall);
    if (!m) return false;
    if (on) {
      facing.add(stall);
      pin(m);
    } else if (facing.delete(stall) && m.desk?.task.k === 'wait') m.desk.task = { k: 'idle' };
    return true;
  });
  /** Does that stall's merchant see `player`'s character now (`MerchantsApi.seesThief`)? */
  register('seesThief', (stall: number, player: string) => {
    const sim = rt.sim();
    const m = merchantAt(stall);
    const id = rt.characterOf(player);
    if (!sim || !m || id === null) return false;
    return merchants.seesThief?.(sim.world, m, id, sim.content) ?? false;
  });

  rt.onStep((sim) => {
    for (const m of sim.world.merchants) if (facing.has(m.stall)) pin(m);
  });
};

export default tf8fix6;
