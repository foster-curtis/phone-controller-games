// Economy (SPEC §6.4, §6.5, §6.10, §6.11, §6.17; BUILD_PLAN TF13): low-weighted rolls, the pawnbroker's
// rate of the moment, buying at the counter price, selling to the pawnbroker and to NPC shoppers (only
// their wish list, rate kept from spawn), "Too heavy" for buys and grabs, NPC purchases, and no TV trace
// of any of it beyond a stall's stock change.
import { rngStream } from '@pcg/game-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT, item } from '../../../../content';
import { createLedger } from '../../ledger';
import type { Ledger, Side } from '../../ledger/types';
import { BAKERY, phone, rig, tv, untilDialog, type Rig } from '../../merchants/__tests__/fixtures';
import { npcBuy } from '../../npc/buying';
import { NPC_HOOKS } from '../../npc/hooks';
import { stallViewFor, THEFT_HOOKS } from '../../stalls';
import { roundStart } from '../../__tests__/helpers';
import type { Character, SimEvent } from '../../types';
import { createSim } from '../../world';
import { atPawnbroker, economy, isLucky, lowRoll, sellBuyer } from '../index';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const b = CONTENT.balance;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const PAWN = 0;
const side = (i: number): Side => ({ kind: 'player', id: `p${i}` });

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

function ledgerFor(players: number, purse = b.match.startPurse): Ledger {
  const l = createLedger();
  for (let i = 1; i <= players; i++) l.open(side(i), purse);
  THEFT_HOOKS.ledger = l;
  return l;
}

/** Stands player `i` on a stall's customer line (at a fraction along it). */
function standAt(r: Rig, i: number, stall: number, at = 0.5): Character {
  const d = CONTENT.layout.stalls[stall]!.customer;
  const c = r.player(i);
  c.x = d.x0 + (d.x1 - d.x0) * at;
  c.y = d.y;
  c.vx = 0;
  c.vy = 0;
  return c;
}

/** Turns character `i` into an NPC shopper standing beside `next` (no crowd mind moving it away). */
function shopperBeside(r: Rig, i: number, next: Character, wants: string[]): Character {
  const c = r.player(i);
  c.control = { k: 'npc' };
  c.side = null;
  c.npc.state = 'wandering';
  c.npc.wants = [...wants];
  c.x = next.x + 0.8;
  c.y = next.y;
  return c;
}

const give = (l: Ledger, i: number, id: string) => {
  const d = item(id);
  return l.addItem(side(i), { item: d.id, value: d.value, weight: d.weight });
};
const purse = (l: Ledger, i: number) => l.account(side(i))!.purse;
const pack = (l: Ledger, i: number) => l.account(side(i))!.pack.map((e) => e.item);
const notStock = (es: readonly SimEvent[]) => tv(es).filter((e) => e.e !== 'stallChanged');

describe('lowRoll (SPEC §6.4 luck)', () => {
  const N = 100_000;
  const draws = (() => {
    const rng = rngStream(7, 'luck-test');
    return Array.from({ length: N }, () => lowRoll(rng, 0, 1, b.luck.skew)).sort((x, y) => x - y);
  })();

  it('the median lands at ¼ of the range', () => {
    expect(draws[N / 2]!).toBeGreaterThan(0.24);
    expect(draws[N / 2]!).toBeLessThan(0.26);
  });

  it('the top quarter comes up ~13% of the time (±2%)', () => {
    const top = draws.filter((v) => isLucky(v, [0, 1])).length / N;
    expect(top).toBeGreaterThan(0.11);
    expect(top).toBeLessThan(0.15);
  });

  it('stays in [min, max) for a real range; `economy.roll` is the same rule', () => {
    const a = rngStream(3, 'x');
    const c = rngStream(3, 'x');
    for (let i = 0; i < 1000; i++) {
      const v = lowRoll(a, 8, 20, 2);
      expect(v).toBeGreaterThanOrEqual(8);
      expect(v).toBeLessThan(20);
      expect(economy.roll(c, [8, 20], 2)).toBe(v);
    }
  });
});

describe('pawnbroker rate of the moment (SPEC §6.4)', () => {
  it('is rolled at round start, constant within each 45 s window, re-rolled for everyone after', () => {
    const sim = createSim(roundStart(5, 2));
    const window = ticks(b.pawn.rerollMs);
    const rates: number[] = [];
    for (let w = 0; w < 4; w++) {
      sim.step();
      const rate = sim.world.pawn.rate;
      rates.push(rate);
      expect(rate).toBeGreaterThanOrEqual(b.pawn.rate[0]);
      expect(rate).toBeLessThan(b.pawn.rate[1]);
      for (let t = 1; t < window; t++) {
        sim.step();
        expect(sim.world.pawn.rate).toBe(rate);
      }
    }
    expect(new Set(rates).size).toBeGreaterThan(1);
  });

  it("today's offer is the item's value at that rate, rounded down", () => {
    const r = rig(1);
    r.sim.world.pawn.rate = 0.55;
    expect(economy.pawnOffer(r.sim.world, 'honey-cake')).toBe(Math.floor(20 * 0.55));
    expect(economy.pawnOffer(r.sim.world, 'gem-ring')).toBe(Math.floor(600 * 0.55));
  });
});

describe('buy at the counter price (SPEC §6.4, §6.6 Buy…)', () => {
  it('pays the value, puts the item in the pack, empties a spot; the TV sees only the stock change', () => {
    const r = rig(1);
    const l = ledgerFor(1);
    standAt(r, 1, BAKERY);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    const sl = r.stall(BAKERY).slots.find((s) => s.row === 'counter')!;
    const id = sl.item!;
    const ev = r.step([{ k: 'buy', player: 'p1', item: id }]);
    expect(purse(l, 1)).toBe(b.match.startPurse - item(id).value);
    expect(pack(l, 1)).toEqual([id]);
    expect(sl.item).toBeNull();
    expect(phone(ev)).toContainEqual({
      ch: 'phone',
      player: 'p1',
      e: 'bought',
      item: id,
      price: item(id).value,
    });
    expect(phone(ev)).toContainEqual({ ch: 'phone', player: 'p1', e: 'bagChanged' });
    // Buying is instant: the dialog closes and he moves on (SPEC §6.6).
    expect(phone(ev)).toContainEqual(expect.objectContaining({ e: 'dialog', open: false }));
    expect(m.desk!.task.k).not.toBe('serve');
    // Disguise (SPEC §6.11): nothing on the TV but the stall's stock.
    expect(notStock(ev)).toEqual([]);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'stallChanged', stall: BAKERY });
  });

  it('refuses without the money, away from the stall, or for an item the stall lacks', () => {
    const r = rig(1);
    const l = ledgerFor(1, 1);
    standAt(r, 1, BAKERY);
    r.step();
    expect(economy.buy(r.sim.context(), 'p1', 'honey-jar')).toBe(false); // 8 d, has 1
    l.credit(side(1), 100);
    expect(economy.buy(r.sim.context(), 'p1', 'gem-ring')).toBe(false); // not the bakery's
    r.player(1).y += 4; // walked off
    r.step();
    expect(economy.buy(r.sim.context(), 'p1', 'honey-jar')).toBe(false);
    expect(pack(l, 1)).toEqual([]);
  });

  it('a full pack blocks a buy and a grab ("Too heavy", SPEC §6.5)', () => {
    const r = rig(1);
    for (const m of r.sim.world.merchants) m.nextGlanceAt = 1e9;
    const l = ledgerFor(1, 100);
    // 14 of 15 weight: a cheese wheel (3) no longer fits.
    l.addItem(side(1), { item: 'amphora', value: 15, weight: 6 });
    l.addItem(side(1), { item: 'wool-rug', value: 75, weight: 8 });
    const c = standAt(r, 1, BAKERY);
    r.step();
    const s = r.stall(BAKERY);
    const heavy = s.slots.find((x) => x.row === 'counter' && x.item && item(x.item).weight > 1)!;
    expect(economy.buy(r.sim.context(), 'p1', heavy.item!)).toBe(false);
    const tile = stallViewFor(r.sim.world, s, c, CONTENT).counter.find(
      (t) => t.slot === heavy.slot,
    );
    expect(tile?.state).toBe('tooHeavy');
    r.hold(1, true);
    const ev = [...r.step([{ k: 'grab', player: 'p1', stall: BAKERY, slot: heavy.slot }])];
    ev.push(...r.step());
    expect(phone(ev).some((e) => e.e === 'holdStart')).toBe(false);
    expect(heavy.item).not.toBeNull();
    // A one-weight loaf still fits.
    const light = s.slots.find((x) => x.item === 'loaf-of-bread');
    if (light) expect(economy.buy(r.sim.context(), 'p1', 'loaf-of-bread')).toBe(true);
  });
});

describe('sell to the pawnbroker (SPEC §6.4, §6.17)', () => {
  it('pays the rate of the moment, rounded down, only at his counter; no TV event', () => {
    const r = rig(1);
    const l = ledgerFor(1);
    give(l, 1, 'honey-cake');
    give(l, 1, 'honey-cake');
    r.step();
    r.sim.world.pawn.rate = 0.5; // a window's rate (set after the step's own roll)
    expect(economy.sell(r.sim.context(), 'p1', 'honey-cake', 'pawn')).toBe(false); // not there
    const c = standAt(r, 1, PAWN);
    expect(atPawnbroker(r.sim.world, CONTENT, c)).toBe(true);
    const ev = r.step([{ k: 'sell', player: 'p1', item: 'honey-cake', to: 'pawn' }]);
    expect(purse(l, 1)).toBe(b.match.startPurse + 10);
    expect(pack(l, 1)).toEqual(['honey-cake']);
    expect(phone(ev)).toContainEqual({
      ch: 'phone',
      player: 'p1',
      e: 'sold',
      item: 'honey-cake',
      price: 10,
      lucky: false,
    });
    expect(tv(ev)).toEqual([]);
  });

  it('a top-quarter rate is lucky (SPEC §6.4 "Lucky!")', () => {
    const r = rig(1);
    const l = ledgerFor(1);
    give(l, 1, 'honey-cake');
    standAt(r, 1, PAWN);
    r.step();
    r.sim.world.pawn.rate = 0.69;
    const ev = r.step([{ k: 'sell', player: 'p1', item: 'honey-cake', to: 'pawn' }]);
    expect(phone(ev)).toContainEqual(
      expect.objectContaining({ e: 'sold', price: 13, lucky: true }),
    );
  });

  it("refuses an item that isn't in the pack", () => {
    const r = rig(1);
    ledgerFor(1);
    standAt(r, 1, PAWN);
    r.step();
    expect(economy.sell(r.sim.context(), 'p1', 'honey-cake', 'pawn')).toBe(false);
  });
});

describe('sell to an NPC shopper (SPEC §6.4, §6.10, §6.17)', () => {
  it('only items on its wish list, at its own rate, rounded down; it wants one fewer after', () => {
    const r = rig(2);
    const l = ledgerFor(1);
    give(l, 1, 'honey-jar');
    give(l, 1, 'tunic');
    const me = standAt(r, 1, BAKERY);
    me.y += 1.2; // in the lane, away from the counter
    const npc = shopperBeside(r, 2, me, ['honey-jar']);
    npc.npc.saleRate = 1.2;
    expect(economy.npcOffer(r.sim.world, npc.id, 'tunic')).toBeNull();
    expect(economy.npcOffer(r.sim.world, npc.id, 'honey-jar')).toBe(9);
    expect(sellBuyer(r.sim.world, me, ['tunic'])).toBeNull();
    expect(sellBuyer(r.sim.world, me, ['tunic', 'honey-jar'])).toBe(npc.id);
    expect(economy.sell(r.sim.context(), 'p1', 'tunic', npc.id)).toBe(false);
    const ev = r.step([{ k: 'sell', player: 'p1', item: 'honey-jar', to: npc.id }]);
    expect(purse(l, 1)).toBe(b.match.startPurse + 9);
    expect(pack(l, 1)).toEqual(['tunic']);
    expect(npc.npc.wants).toEqual([]);
    expect(npc.npc.saleRate).toBe(1.2);
    expect(phone(ev)).toContainEqual(
      expect.objectContaining({ e: 'sold', price: 9, lucky: false }),
    );
    expect(tv(ev)).toEqual([]);
  });

  it('refuses a far buyer and a player; a top-quarter rate is lucky', () => {
    const r = rig(3);
    const l = ledgerFor(1);
    give(l, 1, 'honey-jar');
    const me = standAt(r, 1, BAKERY);
    me.y += 1.2;
    const npc = shopperBeside(r, 2, me, ['honey-jar']);
    npc.npc.saleRate = 1.45;
    npc.x += 5;
    expect(economy.sell(r.sim.context(), 'p1', 'honey-jar', npc.id)).toBe(false);
    expect(economy.sell(r.sim.context(), 'p1', 'honey-jar', r.player(3).id)).toBe(false);
    npc.x -= 5;
    const ev = r.step([{ k: 'sell', player: 'p1', item: 'honey-jar', to: npc.id }]);
    expect(phone(ev)).toContainEqual(
      expect.objectContaining({ e: 'sold', price: 11, lucky: true }),
    );
  });

  it("an NPC's sale rate is rolled at spawn and never changes", () => {
    const sim = createSim(roundStart(11, 3));
    const seen = new Map<number, number>();
    for (let t = 0; t < 60 * 40; t++) {
      sim.step();
      for (const c of sim.world.characters) {
        if (c.control.k !== 'npc') continue;
        const rate = seen.get(c.id);
        if (rate === undefined) {
          expect(c.npc.saleRate).toBeGreaterThanOrEqual(b.npcSale.rate[0]);
          expect(c.npc.saleRate).toBeLessThan(b.npcSale.rate[1]);
          seen.set(c.id, c.npc.saleRate);
        } else expect(c.npc.saleRate).toBe(rate);
      }
    }
    expect(seen.size).toBeGreaterThan(10);
  });
});

describe('NPCs buy at stalls (SPEC §6.10, §6.5)', () => {
  it('is plugged into the NPC mind', () => {
    expect(NPC_HOOKS.buy).toBe(npcBuy);
  });

  it('an NPC pays from its purse for one affordable item; the TV sees only the stock change', () => {
    const r = rig(1);
    r.step();
    const npc = r.player(1);
    npc.control = { k: 'npc' };
    npc.side = null;
    npc.npc.purse = 30;
    const before = r.stall(BAKERY).slots.filter((s) => s.item !== null).length;
    const ctx = r.sim.context();
    r.sim.world.events.length = 0;
    npcBuy(ctx, npc, BAKERY);
    const left = r.stall(BAKERY).slots.filter((s) => s.item !== null).length;
    expect(left).toBe(before - 1);
    expect(npc.npc.purse).toBeLessThan(30);
    expect(r.sim.world.events).toEqual([{ ch: 'tv', e: 'stallChanged', stall: BAKERY }]);
  });

  it('can empty a stall of its uncommon stock (never a rare; nothing it cannot afford)', () => {
    const r = rig(1);
    r.step();
    const npc = r.player(1);
    npc.control = { k: 'npc' };
    npc.side = null;
    const JEWELRY = r.sim.world.stalls.find((s) => s.shop === 'jewelry')!.id;
    const s = r.stall(JEWELRY);
    npc.npc.purse = 10_000;
    for (let i = 0; i < 20; i++) npcBuy(r.sim.context(), npc, JEWELRY);
    for (const sl of s.slots) {
      if (sl.item === null) continue;
      expect(item(sl.item).rarity).toBe('rare');
    }
    expect(s.slots.some((sl) => sl.stocked && item(sl.stocked).rarity === 'uncommon')).toBe(true);
    // A broke NPC buys nothing.
    const bakery = r.stall(BAKERY);
    const count = bakery.slots.filter((x) => x.item !== null).length;
    npc.npc.purse = 0;
    npcBuy(r.sim.context(), npc, BAKERY);
    expect(bakery.slots.filter((x) => x.item !== null).length).toBe(count);
  });

  it('in a seeded crowd round, NPCs spend at stalls', () => {
    const sim = createSim(roundStart(4, 2));
    const purses = new Map<number, number>();
    let spent = 0;
    for (let t = 0; t < 60 * 90; t++) {
      sim.step();
      for (const c of sim.world.characters) {
        if (c.control.k !== 'npc') continue;
        const p = purses.get(c.id);
        if (p !== undefined && c.npc.purse < p) spent += p - c.npc.purse;
        purses.set(c.id, c.npc.purse);
      }
    }
    expect(spent).toBeGreaterThan(0);
  });
});
