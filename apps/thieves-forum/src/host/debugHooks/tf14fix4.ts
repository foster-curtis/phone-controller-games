// Watched hook group (BUILD_PLAN TF14-fix-4; e2e `tf14-watched.spec.ts`; SPEC §6.8, §6.17, §11 #49): the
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
};

export default tf14fix4;
