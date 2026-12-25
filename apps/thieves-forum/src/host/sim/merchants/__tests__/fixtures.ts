// Test fixtures for merchants and stall theft (SPEC §6.6, §6.7): a quiet sim in `play` with every stall
// open and no crowd, players placed at a stall's counter, a fake ledger (TF10 implements the real one)
// and helpers to send commands and hold the button.
import { CONTENT } from '../../../../content';
import type { Content } from '../../../../content/types';
import type { Ledger, PackEntry, Side } from '../../ledger/types';
import { THEFT_HOOKS } from '../../stalls';
import type { Character, Merchant, PlayerInput, SimCommand, SimEvent, Stall } from '../../types';
import { createSim, type Sim } from '../../world';
import { roundStart } from '../../__tests__/helpers';

/** The bakery (top row): common counter items and an uncommon honey cake on the shelf. */
export const BAKERY = 1;
/** The spices stall (middle row), for "only at his own stall". */
export const SPICES = 7;

export function fakeLedger(): Ledger & { packs: Map<string, PackEntry[]> } {
  const packs = new Map<string, PackEntry[]>();
  const pack = (s: Side) => packs.get(s.id) ?? [];
  return {
    packs,
    open: (side, startPurse) => ({ side, purse: startPurse, pack: [], startPurse }),
    account: () => null,
    credit() {},
    debit: () => 0,
    addItem(side, entry) {
      const p = pack(side);
      if (p.reduce((n, e) => n + e.weight, 0) + entry.weight > CONTENT.balance.match.packCapacity)
        return false;
      packs.set(side.id, [...p, entry]);
      return true;
    },
    removeItem: () => null,
    packWeight: (side) => pack(side).reduce((n, e) => n + e.weight, 0),
    pot: () => 0,
    haul: () => 0,
    sides: () => [],
  };
}

export interface Rig {
  sim: Sim;
  input: Map<string, PlayerInput>;
  /** Steps once with these commands (and the current inputs); returns that step's events. */
  step(commands?: SimCommand[]): SimEvent[];
  /** Steps `n` times, collecting every event. */
  run(n: number): SimEvent[];
  player(i: number): Character;
  stall(id: number): Stall;
  merchant(stall: number): Merchant;
  /** Puts player `i` at `stall`'s counter and taps BROWSE. */
  browse(i: number, stall: number, at?: number): SimEvent[];
  hold(i: number, on: boolean): void;
  /** Run before every step (tests pin state, e.g. an NPC kept browsing). */
  pins: (() => void)[];
}

export function rig(players = 2, content: Content = CONTENT, seed = 1): Rig {
  const sim = createSim(roundStart(seed, players, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), content);
  sim.world.phase = 'play';
  sim.world.phaseEndsAt = 1_000_000;
  sim.world.plannedNpcs = 0;
  const input = new Map<string, PlayerInput>();
  const r: Rig = {
    sim,
    input,
    pins: [],
    step(commands = []) {
      for (const pin of r.pins) pin();
      sim.step(input, commands);
      return [...sim.events()];
    },
    run(n) {
      const out: SimEvent[] = [];
      for (let i = 0; i < n; i++) out.push(...r.step());
      return out;
    },
    player: (i) => sim.world.characters[i - 1]!,
    stall: (id) => sim.world.stalls.find((s) => s.id === id)!,
    merchant: (stall) => sim.world.merchants.find((m) => m.stall === stall)!,
    browse(i, stall, at = 0.5) {
      const d = content.layout.stalls[stall]!.customer;
      const c = r.player(i);
      c.x = d.x0 + (d.x1 - d.x0) * at;
      c.y = d.y;
      c.vx = 0;
      c.vy = 0;
      return r.step([{ k: 'browse', player: `p${i}` }]);
    },
    hold(i, on) {
      input.set(`p${i}`, { move: { x: 0, y: 0 }, hold: on, catch: false });
    },
  };
  r.step(); // stocks the stalls and creates the merchants
  return r;
}

/**
 * Turns character `i` into an NPC customer browsing `stall` (at a fraction along its customer line) for
 * a long while: its mind stays in `browsing` until the test is done.
 */
export function npcAt(r: Rig, i: number, stall: number, at = 0.5): Character {
  const d = r.sim.content.layout.stalls[stall]!.customer;
  const c = r.player(i);
  c.control = { k: 'npc' };
  c.side = null;
  c.x = d.x0 + (d.x1 - d.x0) * at;
  c.y = d.y;
  c.vx = 0;
  c.vy = 0;
  c.activity = { k: 'browsing', stall };
  c.npc.state = 'browsing';
  c.npc.until = 1e9;
  if (c.npc.nav) {
    c.npc.nav.stall = stall;
    c.npc.nav.path = [];
  }
  // Keep it browsing (the mind's stand-still cap would walk it off).
  r.pins.push(() => {
    if (c.npc.nav) c.npc.nav.still = 0;
  });
  return c;
}

/** Steps until `done` (at most `max` steps); returns every event on the way. */
export function until(r: Rig, done: () => boolean, max = 2000): SimEvent[] {
  const out: SimEvent[] = [];
  for (let i = 0; i < max && !done(); i++) out.push(...r.step());
  return out;
}

/** Steps until the merchant has opened the dialog for his current customer. */
export function untilDialog(r: Rig, m: Merchant): void {
  until(r, () => m.desk!.task.k === 'serve' && m.desk!.task.dialog, 600);
}

/** No glances until a test asks for one. */
export function noGlances(r: Rig): void {
  for (const m of r.sim.world.merchants) m.nextGlanceAt = 1e9;
}

/**
 * TF8-fix-2: keeps the stall's merchant at his back shelf with his back to the counter (a long shelf
 * check; everyone at his counter counts as already served, no restock trips), so a grab there is not in
 * his front arc and only a glance can catch it (SPEC §6.6). Steps until he stands at the shelf.
 */
export function backTurned(r: Rig, stall = BAKERY): Merchant {
  const m = r.merchant(stall);
  const shelf = r.stall(stall).slots.find((s) => s.row === 'shelf')!.slot;
  r.pins.push(() => {
    const dk = m.desk!;
    dk.restockAt = 1e9;
    dk.served = [...dk.queue];
    if (dk.task.k !== 'shelfCheck' && m.shouting === null)
      dk.task = {
        k: 'shelfCheck',
        from: shelf,
        to: shelf,
        until: 1e9,
        arrived: false,
        moved: true,
      };
  });
  until(r, () => m.desk!.task.k === 'shelfCheck' && m.desk!.task.arrived, 600);
  r.step();
  return m;
}

/** Steps from the one that starts his warning to the one he turns on (SPEC §6.6, §11 #51). */
export const WARNING = Math.round(CONTENT.balance.merchants.windupMs / (1000 / 60));

/** Merchants `waiting` keeps standing with their back turned (see `startUnseen`). */
const BACK = new WeakSet<Merchant>();

/** Keeps the bakery merchant standing behind his counter, waiting (everyone at it already served). */
export function waiting(r: Rig): Merchant {
  const m = r.merchant(BAKERY);
  noRestock(r);
  r.pins.push(() => {
    const dk = m.desk!;
    dk.served = [...dk.queue];
    if (m.shouting !== null) return;
    if (BACK.has(m)) {
      const at = { from: 0, to: 0, until: 1e9, arrived: true, moved: true };
      dk.task = { k: 'shelfCheck', ...at }; // where he stands, facing his shelf
    } else if (dk.task.k !== 'wait') dk.task = { k: 'wait', until: 1e9 };
  });
  r.run(3);
  return m;
}

/**
 * TF8-fix-6 (C5, SPEC §11 #49): no grab starts while he sees the thief, so a grab the `waiting` merchant
 * `m` is to catch starts with his back turned; the next step he means to turn to his counter, which
 * starts his warning (TF8-fix-7, §11 #51), and he turns `WARNING` steps later. Returns the events up to
 * that step.
 */
export function startUnseen(r: Rig, m: Merchant, i: number, slot: number): SimEvent[] {
  BACK.add(m);
  r.step();
  r.hold(i, true);
  const ev = r.step([{ k: 'grab', player: `p${i}`, stall: m.stall, slot }]);
  ev.push(...r.step());
  BACK.delete(m);
  return ev;
}

/** TF8-fix-2: no restock trips at this stall until a test asks for one. */
export function noRestock(r: Rig, stall = BAKERY): void {
  r.merchant(stall).desk!.restockAt = 1e9;
}

export function withLedger(): ReturnType<typeof fakeLedger> {
  const l = fakeLedger();
  THEFT_HOOKS.ledger = l;
  return l;
}

export const tv = (es: readonly SimEvent[]) => es.filter((e) => e.ch === 'tv');
export const phone = (es: readonly SimEvent[]) => es.filter((e) => e.ch === 'phone');
