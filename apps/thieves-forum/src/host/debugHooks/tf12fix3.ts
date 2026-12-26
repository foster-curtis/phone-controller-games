// Merchant back-turned hook group (BUILD_PLAN TF12-fix-3; e2e `tf12-slice.spec.ts`; SPEC §6.6, §6.7,
// §11 #39): since the C4 redesign a grab in front of a merchant facing his counter is caught at once,
// so a staged steal beat first turns his back: he goes to his back shelf and stays there (a long shelf
// check, everyone at his counter counted as served, no restock trip) until released. A glance still
// works from there (`glanceOnHold`). A shelf check he picked himself is taken over, not trusted: it would
// end after a few seconds with him warning and turning to the steal (TF14-fix-9). Debug only: nothing
// outside `?debug=1` may reach it (SPEC §6.11).
import type { HookGroup } from '../debug';
import { isWarning } from '../sim/merchants/turn';
import type { Merchant, World } from '../sim/types';

const FOREVER = 1e9;
const FACE_SHELF = -Math.PI / 2;

/** Calls off a turn he is warning for now (SPEC §6.6, §11 #51), so moving the task's end moves the turn too. */
export function dropWarning(m: Merchant): boolean {
  const warning = isWarning(m);
  if (warning) m.glance = null;
  if (m.desk && m.shouting === null) m.desk.turn = null;
  return warning;
}

const tf12fix3: HookGroup = (rt, register) => {
  const world = (): World | null => rt.sim()?.world ?? null;
  const turned = new Set<number>();
  /** The open-ended shelf checks this hook made or took over; ending one (`turnOnHold`) is left alone. */
  const mine = new WeakSet<object>();
  /** Where each turned merchant came to stand at his shelf. */
  const spots = new WeakMap<Merchant, { x: number; y: number }>();

  /** Returns true when he wasn't on one of this hook's shelf checks yet. */
  function pin(w: World, m: Merchant): boolean {
    const dk = m.desk;
    if (!dk || m.shouting !== null) return false;
    dk.restockAt = FOREVER;
    dk.served = [...dk.queue];
    if (dk.task.k === 'shelfCheck') {
      if (mine.has(dk.task)) return false;
      dk.task.until = FOREVER;
      dk.task.moved = true;
      mine.add(dk.task);
      return true;
    }
    const shelf = w.stalls.find((s) => s.id === m.stall)?.slots.find((s) => s.row === 'shelf');
    if (!shelf) return false;
    dk.task = {
      k: 'shelfCheck',
      from: shelf.slot,
      to: shelf.slot,
      until: FOREVER,
      arrived: false,
      moved: true,
    };
    mine.add(dk.task);
    // Something (a shopper arriving, a shout's end) took him off his check: he is back where he stood at
    // once, because walking there sideways could show him the player, with a warning and a catch.
    const at = spots.get(m);
    if (at) {
      dropWarning(m);
      Object.assign(m, { ...at, vx: 0, vy: 0, facing: FACE_SHELF, spot: 'shelf' });
      dk.task.arrived = true;
    }
    return true;
  }

  /**
   * That stall's merchant turns his back (`on`): to his back shelf and stays there; `false` lets him
   * go (do so before `faceCounter`). Returns whether he now stands at the shelf, back to the counter
   * (poll until true).
   */
  register('turnBack', (stall: number, on = true) => {
    const w = world();
    const m = w?.merchants.find((x) => x.stall === stall);
    if (!w || !m) return false;
    if (!on) {
      turned.delete(stall);
      spots.delete(m);
      if (m.desk?.task.k === 'shelfCheck') {
        m.desk.task.until = w.tick;
        mine.delete(m.desk.task);
      }
      return false;
    }
    turned.add(stall);
    if (pin(w, m)) dropWarning(m);
    const t = m.desk?.task;
    const there = t?.k === 'shelfCheck' && t.arrived && m.spot === 'shelf';
    if (there) spots.set(m, { x: m.x, y: m.y });
    return there;
  });

  rt.onStep((sim) => {
    for (const m of sim.world.merchants) if (turned.has(m.stall)) pin(sim.world, m);
  });
};

export default tf12fix3;
