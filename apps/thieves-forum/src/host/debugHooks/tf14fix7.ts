// Turn-warning hook group (BUILD_PLAN TF14-fix-7; e2e `tf14-turn.spec.ts`; SPEC §6.8, §11 #51): walks an NPC
// along with a pickpocket on its back and has its own mind turn it right round, so a spec sees the real
// warning. Debug only: it names characters (SPEC §6.11).
import type { HookGroup } from '../debug';
import { forceGlance } from '../sim/pickpocket';
import { SIM_HZ, type Character } from '../sim/types';

const tf14fix7: HookGroup = (rt, register) => {
  const world = () => rt.sim()?.world ?? null;
  const npcOf = (id: number): Character | null =>
    world()?.characters.find((c) => c.id === id && c.control.k === 'npc') ?? null;

  /** Walks NPC `id` to (x, y) at the slowest shopper's pace, passing every stall by. */
  register('walkNpc', (id: number, x: number, y: number) => {
    const w = world();
    const c = npcOf(id);
    const nav = c?.npc.nav;
    const slow = rt.sim()?.content.balance.npcs.personality.speed[0];
    if (!w || !c || !nav || slow === undefined) return false;
    c.npc.state = 'wandering';
    c.npc.personality.speed = slow;
    Object.assign(nav, { leg: 'back', path: [{ x, y }], pauseUntil: w.tick, look: null });
    nav.passed = w.stalls.map((s) => s.id);
    return true;
  });

  /** NPC `id` changes its mind: a short stop, turning right round, then a few steps back (`reverse`). */
  register('turnBackNpc', (id: number) => {
    const w = world();
    const c = npcOf(id);
    const nav = c?.npc.nav;
    if (!w || !c || !nav) return false;
    const back = c.facing + Math.PI;
    const path = [{ x: c.x + Math.cos(back) * 3, y: c.y + Math.sin(back) * 3 }];
    Object.assign(nav, { leg: 'back', path, moment: 'reverse', look: null, looks: 0 });
    Object.assign(nav, { lookBase: c.facing, faceTo: back, pauseUntil: w.tick + SIM_HZ / 2 });
    return true;
  });

  /** Spends the planned glance of `player`'s live PICKPOCKET hold, so only a turn can warn. */
  register('noNpcGlance', (player: string) => {
    const w = world();
    const id = rt.characterOf(player);
    const h = w?.holds.find((x) => x.actor === id && x.result === null && x.kind === 'pickpocket');
    return !!w && !!h && forceGlance(w, h.id, Infinity);
  });
};

export default tf14fix7;
