// Watched hook group (BUILD_PLAN TF14-fix-4; TF14-fix-5; e2e `tf14-watched.spec.ts`; SPEC §6.8, §6.17, §11 #49): the
// main-button context the host works out for a player, so a spec can read `watched` whatever the phone
// draws. Debug only: it names players (SPEC §6.11).
import type { HookGroup } from '../debug';
import { loadContextProviders, mainContext } from '../net/registry';

const tf14fix4: HookGroup = (rt, register) => {
  const providers = loadContextProviders();
  register('mainContext', (player: string) => {
    const sim = rt.sim();
    const id = rt.characterOf(player);
    const character = sim?.world.characters.find((c) => c.id === id);
    if (!sim || !character) return null;
    return mainContext(providers, { world: sim.world, character, content: sim.content });
  });
  /**
   * TF14-fix-5: everything a refused grab at `stall` must leave alone (SPEC §6.6): live holds, the
   * merchant's suspicion and shout, guard activations, and the thief's hot hands and catch grace.
   */
  register('stealTrace', (stall: number, player: string) => {
    const w = rt.sim()?.world;
    const c = w?.characters.find((x) => x.id === rt.characterOf(player));
    const m = w?.merchants.find((x) => x.stall === stall);
    if (!w || !c || !m) return null;
    return {
      holds: w.holds.filter((h) => h.actor === c.id).length,
      suspicion: m.suspicion.filter((s) => s.of === c.id),
      shouting: m.shouting !== null,
      activations: w.activations,
      hotUntil: c.hotUntil,
      holdEndedAt: c.holdEndedAt,
    };
  });
};

export default tf14fix4;
