// Economy and coin-toss hook group (BUILD_PLAN TF13; e2e `tf13-economy.spec.ts`; SPEC §6.4, §6.9):
// the pawnbroker's rate of the moment, putting an item in a player's pack, an NPC shopper pinned beside
// a player wanting one item, the coins in flight or on the ground and a player's toss cooldown. Debug
// only: these name players and move NPCs, so nothing outside `?debug=1` may reach them (SPEC §6.11).
import { CONTENT } from '../../content';
import type { HookGroup } from '../debug';
import { isShopper } from '../sim/economy';
import type { Character, World } from '../sim/types';
import { STEP_MS } from '../sim/types';

const economy: HookGroup = (rt, register) => {
  let pin: { npc: number; player: string } | null = null;
  const world = (): World | null => rt.sim()?.world ?? null;
  const charOf = (player: string): Character | null => {
    const id = rt.characterOf(player);
    return world()?.characters.find((c) => c.id === id) ?? null;
  };
  const besidePlayer = (c: Character, npc: Character) => {
    npc.x = c.x + 0.8;
    npc.y = c.y;
    npc.vx = 0;
    npc.vy = 0;
    npc.facing = Math.PI;
    if (npc.npc.state === 'entering' || npc.npc.state === 'leaving') npc.npc.state = 'wandering';
    if (npc.activity.k !== 'free' && npc.activity.k !== 'browsing') npc.activity = { k: 'free' };
  };

  /** The pawnbroker's rate of the moment and the sim ms until it re-rolls (SPEC §6.4). */
  register('pawnRate', () => {
    const w = world();
    return w ? { rate: w.pawn.rate, rerollInMs: (w.pawn.rerollAt - w.tick) * STEP_MS } : null;
  });
  /** Puts `item` in `player`'s pack (as a grab would, without the stall); false if it doesn't fit.
   * The phone sees it at its next bag update (a buy, sale or toss). */
  register('give', (player: string, item: string) => {
    const c = charOf(player);
    const def = CONTENT.items.find((i) => i.id === item);
    const ledger = rt.ledger();
    if (!c?.side || !def || !ledger) return false;
    const ok = ledger.addItem(c.side, { item: def.id, value: def.value, weight: def.weight });
    return ok;
  });
  /**
   * The nearest NPC shopper stands beside `player` (re-placed after every step) wanting only `item`;
   * returns its id and sale rate. `unpinBuyer` lets it go.
   */
  register('pinBuyer', (player: string, item: string) => {
    const c = charOf(player);
    const w = world();
    if (!c || !w) return null;
    let best: Character | null = null;
    for (const o of w.characters) {
      if (!isShopper(o)) continue;
      if (!best || Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(best.x - c.x, best.y - c.y))
        best = o;
    }
    if (!best) return null;
    best.npc.wants = [item];
    besidePlayer(c, best);
    pin = { npc: best.id, player };
    return { id: best.id, saleRate: best.npc.saleRate };
  });
  register('unpinBuyer', () => {
    pin = null;
  });
  /** Coins in flight or on the ground, and who (merchant) is walking to each. */
  register('coins', () =>
    (world()?.coins ?? []).map((k) => ({ id: k.id, to: { ...k.to }, claimedBy: k.claimedBy })),
  );
  /** Sim ms until `player` may toss again (SPEC §6.9 cooldown). */
  register('tossReadyIn', (player: string) => {
    const c = charOf(player);
    const w = world();
    return c && w ? Math.max(0, (c.tossReadyAt - w.tick) * STEP_MS) : null;
  });
  rt.onStep((sim) => {
    if (!pin) return;
    const c = charOf(pin.player);
    const npc = sim.world.characters.find((x) => x.id === pin!.npc);
    if (!c || !npc) return void (pin = null);
    besidePlayer(c, npc);
  });
};

export default economy;
