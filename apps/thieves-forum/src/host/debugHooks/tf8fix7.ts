// Turn-warning hook group (BUILD_PLAN TF8-fix-7; e2e `tf8-merchants.spec.ts`; SPEC §6.6, §11 #51): reads a
// stall's merchant's running warning, and ends his stay at the back shelf (`turnBack`, tf12fix3.ts) on
// the step a player's grab starts, so a spec holds or lets go through a whole warning whatever the
// machine's speed. Debug only: it names players, so nothing outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import type { World } from '../sim/types';

const tf8fix7: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const merchantAt = (stall: number) => world()?.merchants.find((m) => m.stall === stall) ?? null;
  let pending: { stall: number; player: string }[] = [];

  /** The warning he gives now before he turns: ticks left and his body's facing; null without one. */
  register('turnWarning', (stall: number) => {
    const m = merchantAt(stall);
    const turn = m?.desk?.turn;
    if (!m || !turn || m.shouting !== null) return null;
    return { ticks: turn.until - world()!.tick, facing: m.facing };
  });
  /** When `player` next starts a grab, that stall's merchant is done with his shelf check. */
  register('turnOnHold', (stall: number, player: string) => {
    pending.push({ stall, player });
  });

  rt.onStep((sim) => {
    if (pending.length === 0) return;
    const w = sim.world;
    pending = pending.filter((p) => {
      const id = rt.characterOf(p.player);
      if (!w.holds.some((h) => h.actor === id && h.result === null)) return true;
      const t = merchantAt(p.stall)?.desk?.task;
      if (t?.k === 'shelfCheck') t.until = w.tick;
      return false;
    });
  });
};

export default tf8fix7;
