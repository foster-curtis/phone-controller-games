// Audio hook group (BUILD_PLAN TF19; e2e `tf19-audio.spec.ts`; SPEC §12.8): lands a tip on a player now, so
// a spec can hear a real catch without staging a chase. `audio()` itself is registered by main.ts, which
// owns the sound. Debug only: it names players (SPEC §6.11).
import type { HookGroup } from '../debug';
import { guards } from '../sim/guards';

const tf19: HookGroup = (rt, register) => {
  register('collect', (thief: string, tipper: string) => {
    const sim = rt.sim();
    const id = rt.characterOf(thief);
    if (!sim || id === null) return false;
    guards.collect(sim.context(), id, tipper);
    return true;
  });
};

export default tf19;
