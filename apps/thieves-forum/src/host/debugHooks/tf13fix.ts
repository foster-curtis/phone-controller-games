// Coin claim and Pick up hook group (BUILD_PLAN TF13-fix-1; e2e `tf13-economy.spec.ts`; SPEC §6.9,
// §6.10): the coins on the ground with their claim state, an NPC shopper made eager to claim the next
// coin, a coin no NPC will claim (so a player's Pick up runs alone), and a player's pick-up activity.
// Debug only: these name players and move NPCs, so nothing outside `?debug=1` may reach them (§6.11).
import type { HookGroup } from '../debug';
import { pickerOf } from '../sim/distractions';
import { isShopper } from '../sim/economy';
import type { Character, World } from '../sim/types';

const tf13fix: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  /** The eager shopper, kept standing (the stand-still safety would walk it off) until it claims. */
  let eager: number | null = null;
  rt.onStep((sim) => {
    if (eager === null) return;
    const n = sim.world.characters.find((c) => c.id === eager);
    if (!n?.npc.nav || n.npc.state !== 'wandering') return void (eager = null);
    n.npc.nav.still = 0;
  });
  const charOf = (player: string): Character | null => {
    const id = rt.characterOf(player);
    return world()?.characters.find((c) => c.id === id) ?? null;
  };

  /** Coins on the ground or in flight: claimant, the one picking it up (and its stage), source. */
  register('coinClaims', () => {
    const w = world();
    if (!w) return [];
    return w.coins.map((k) => {
      const p = pickerOf(w, k);
      return {
        id: k.id,
        to: { ...k.to },
        source: k.source ?? 'toss',
        claimedBy: k.claimedBy,
        claimants: w.characters
          .filter((c) => c.npc.state === 'chasingCoin' && c.npc.nav?.coin === k.id)
          .map((c) => c.id),
        picker: p && p.activity.k === 'pickingUp' ? { id: p.id, stage: p.activity.stage } : null,
      };
    });
  });

  /**
   * The shopper nearest `player` stands `dx` tiles beside them (for up to a minute, until a coin
   * draws it) and will claim the next coin it rolls for (distractibility 1). Returns its id.
   */
  register('eagerNpc', (player: string, dx = 2) => {
    const c = charOf(player);
    const w = world();
    if (!c || !w) return null;
    let best: Character | null = null;
    for (const o of w.characters) {
      if (!isShopper(o) || o.control.k !== 'npc') continue;
      if (!best || Math.hypot(o.x - c.x, o.y - c.y) < Math.hypot(best.x - c.x, best.y - c.y))
        best = o;
    }
    if (!best) return null;
    best.x = c.x + dx;
    best.y = c.y;
    best.vx = 0;
    best.vy = 0;
    best.npc.personality.distractibility = 1;
    // A shopper standing between errands (not mid-purchase) until a coin draws it: it stays in claim
    // range however long the toss takes (a claim's chase ends the pause, `chaseCoin`).
    best.npc.state = 'wandering';
    best.activity = { k: 'free' };
    if (best.npc.nav) {
      best.npc.nav.leg = 'roam';
      best.npc.nav.path = [];
      best.npc.nav.pauseUntil = w.tick + 60 * 60;
    }
    eager = best.id;
    return best.id;
  });

  /** No NPC on the map now will roll for coin `id` (a player's Pick up runs uncontested). */
  register('freezeClaims', (id: number) => {
    const w = world();
    const k = w?.coins.find((x) => x.id === id);
    if (!w || !k) return false;
    k.rolled = [...new Set([...(k.rolled ?? []), ...w.characters.map((c) => c.id)])];
    return true;
  });

  /** Merchants reacting to a coin (walking out for it, or holding one): none since §11 #40. */
  register('merchantsOnCoin', () => {
    const w = world();
    if (!w) return 0;
    return w.merchants.filter((m) => {
      const t = m.desk?.task;
      return m.coin !== null || (t?.k === 'away' && t.reason === 'coin');
    }).length;
  });

  /** `player`'s character: position, facing, pose and pick-up activity. */
  register('pickUpOf', (player: string) => {
    const c = charOf(player);
    if (!c) return null;
    const a = c.activity;
    return {
      id: c.id,
      x: c.x,
      y: c.y,
      facing: c.facing,
      pose: c.pose,
      activity: a.k,
      stage: a.k === 'pickingUp' ? a.stage : null,
      spot: a.k === 'pickingUp' && a.spot ? { ...a.spot } : null,
    };
  });
};

export default tf13fix;
