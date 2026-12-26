// Shopper purchase hook group (BUILD_PLAN TF14-fix-9; e2e `tf14-watched`, `tf8-merchants`, `tf12-slice`;
// SPEC §6.5): leaves every shopper broke, so none can buy what a staged steal presses on. A sale mid-press
// moves the counter's tiles, and enough of them empty it. Debug only.
import type { HookGroup } from '../debug';

const tf14fix9: HookGroup = (rt, register) => {
  let broke = false;

  /** Shoppers have no money from now on, newcomers included (`false`: newcomers bring theirs again). */
  register('brokeShoppers', (on = true) => void (broke = on));

  rt.onStep((sim) => {
    if (!broke) return;
    for (const c of sim.world.characters) if (c.control.k === 'npc') c.npc.purse = 0;
  });
};

export default tf14fix9;
