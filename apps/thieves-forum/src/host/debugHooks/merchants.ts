// Merchant-rework hook group (BUILD_PLAN TF12-fix-1; e2e `tf12-fix-1-merchants.spec.ts`; SPEC §6.5,
// §6.6): a merchant's task, pose and glance, a stall's slots and back stock, emptying a counter slot
// (a stand-in for a grab or a purchase), and a glance aimed at one player's character. The TV's glance
// probe (`glanceProbe`) is registered by main.ts once the scene is up. Debug only: these name players,
// so nothing outside `?debug=1` may reach them (SPEC §6.11).
import type { HookGroup } from '../debug';
import type { World } from '../sim/types';
import { STEP_MS } from '../sim/types';

const merchants: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const merchantAt = (stall: number) => world()?.merchants.find((m) => m.stall === stall) ?? null;

  /** That stall's merchant: task, pose, spot, carried item, glance stage and position. */
  register('merchant', (stall: number) => {
    const m = merchantAt(stall);
    if (!m) return null;
    return {
      id: m.id,
      task: m.desk?.task.k ?? 'idle',
      pose: m.pose,
      spot: m.spot,
      carrying: m.carrying,
      glance: m.glance ? m.glance.stage : 'none',
      x: m.x,
      y: m.y,
    };
  });
  /** A stall's slots (row, item) and back stock counts (SPEC §6.5). */
  register('stallStock', (stall: number) => {
    const s = world()?.stalls.find((x) => x.id === stall);
    if (!s) return null;
    return {
      slots: s.slots.map((x) => ({ slot: x.slot, row: x.row, item: x.item, forward: x.forward })),
      reserve: (s.reserve ?? []).map((r) => ({ item: r.item, count: r.count })),
    };
  });
  /**
   * A stall's counter footprint, counter line, customer line and the browse-zone sizes (balance
   * `merchants.browse`, SPEC §6.6), so e2e can walk along it and step out past its ends or away.
   */
  register('stallZone', (stall: number) => {
    const sim = rt.sim();
    const d = sim?.content.layout.stalls[stall];
    if (!sim || !d) return null;
    const fp = d.footprint;
    return {
      x0: fp.x,
      x1: fp.x + fp.w,
      counterY: d.counterY,
      customer: { ...d.customer },
      zone: { ...sim.content.balance.merchants.browse },
    };
  });
  /** The stall `player`'s character browses now (its phone's stall view), or null. */
  register('browsing', (player: string) => {
    const id = rt.characterOf(player);
    const w = world();
    const c = w?.characters.find((x) => x.id === id);
    return c ? (c.browseAt ?? null) : null;
  });
  /** Empties a counter slot as a grab or purchase would; returns the item taken, or null. */
  register('takeSlot', (stall: number, slot: number) => {
    const s = world()?.stalls.find((x) => x.id === stall);
    const sl = s?.slots.find((x) => x.slot === slot);
    if (!sl || sl.item === null || sl.heldBy !== null) return null;
    const item = sl.item;
    sl.item = null;
    return item;
  });
  /**
   * That stall's merchant glances at `player`'s character now (a `windupMs` wind-up, default the
   * balance value, then the look), as the sim would aim it (SPEC §6.6): from the counter or the back
   * shelf, never while he's out from behind it.
   */
  register('glanceAt', (stall: number, player: string, windupMs?: number) => {
    const w = world();
    const sim = rt.sim();
    const m = merchantAt(stall);
    const id = rt.characterOf(player);
    if (!w || !sim || !m || id === null || m.spot === 'away' || m.shouting) return false;
    const ms = windupMs ?? sim.content.balance.merchants.windupMs;
    m.glance = { stage: 'windup', at: id, until: w.tick + Math.round(ms / STEP_MS) };
    return true;
  });
};

export default merchants;
