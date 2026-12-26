// Coin toss (SPEC §6.9; BUILD_PLAN TF13): costs 1 d, 8 s cooldown, aimed by the stick or the facing,
// lands under 1 s later. The throw is a TV event by design; the cost is private. What happens to the
// coin on the ground (claims, pick-ups, no merchant reaction) is `coins.test.ts` (TF13-fix-1).
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import { createLedger } from '../../ledger';
import type { Ledger, Side } from '../../ledger/types';
import { BAKERY, phone, rig, tv, type Rig } from '../../merchants/__tests__/fixtures';
import { THEFT_HOOKS } from '../../stalls';
import type { Character, SimEvent } from '../../types';
import { aimOf, coinToss } from '../index';

const b = CONTENT.balance;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const P1: Side = { kind: 'player', id: 'p1' };

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

function ledger(purse = b.match.startPurse): Ledger {
  const l = createLedger();
  l.open(P1, purse);
  l.open({ kind: 'player', id: 'p2' }, purse);
  THEFT_HOOKS.ledger = l;
  return l;
}

/** Player 1 in the lane in front of the bakery, facing its counter, merchants calm. */
function thrower(r: Rig): Character {
  for (const m of r.sim.world.merchants) m.nextGlanceAt = 1e9;
  const d = CONTENT.layout.stalls[BAKERY]!;
  const c = r.player(1);
  c.x = (d.customer.x0 + d.customer.x1) / 2;
  c.y = d.customer.y + 2.5; // out of the browse zone
  c.vx = 0;
  c.vy = 0;
  c.facing = -Math.PI / 2;
  r.step();
  return c;
}

const toss = (r: Rig, x = 0, y = 0) => r.step([{ k: 'toss', player: 'p1', dir: { x, y } }]);
const named = (es: readonly SimEvent[], e: string) => es.filter((x) => x.e === e);

describe('coin toss (SPEC §6.9)', () => {
  it('costs 1 d from the bag, starts the 8 s cooldown; the throw shows on the TV', () => {
    const r = rig(1);
    const l = ledger();
    const c = thrower(r);
    const ev = toss(r);
    expect(l.account(P1)!.purse).toBe(b.match.startPurse - b.toss.cost);
    expect(c.tossReadyAt).toBe(r.sim.world.tick - 1 + ticks(b.toss.cooldownMs));
    expect(r.sim.world.coins).toHaveLength(1);
    const thrown = named(tv(ev), 'coinToss');
    expect(thrown).toEqual([expect.objectContaining({ by: c.id, coin: r.sim.world.coins[0]!.id })]);
    expect(phone(ev)).toContainEqual({ ch: 'phone', player: 'p1', e: 'tossed', cost: 1 });
    expect(phone(ev)).toContainEqual({ ch: 'phone', player: 'p1', e: 'bagChanged' });
    // The cost is private: no tv event names money.
    for (const e of tv(ev)) expect(Object.keys(e)).not.toContain('cost');
  });

  it('refuses during the cooldown and with an empty bag', () => {
    const r = rig(1);
    const l = ledger();
    const c = thrower(r);
    toss(r);
    const again = toss(r);
    expect(named(tv(again), 'coinToss')).toEqual([]);
    expect(l.account(P1)!.purse).toBe(b.match.startPurse - 1);
    r.run(ticks(b.toss.cooldownMs));
    expect(coinToss.canUse(r.sim.world, c.id)).toBe(true);
    expect(named(tv(toss(r)), 'coinToss')).toHaveLength(1);
    expect(l.account(P1)!.purse).toBe(b.match.startPurse - 2);

    const r2 = rig(1);
    ledger(0);
    const c2 = thrower(r2);
    expect(coinToss.canUse(r2.sim.world, c2.id)).toBe(false);
    expect(named(tv(toss(r2)), 'coinToss')).toEqual([]);
  });

  it('aims along the stick, or the facing when the stick is idle; lands a short way off', () => {
    const r = rig(1);
    ledger();
    const c = thrower(r);
    expect(aimOf(c, { x: 0, y: 0 })).toEqual({
      x: expect.closeTo(0, 6),
      y: expect.closeTo(-1, 6),
    });
    expect(aimOf(c, { x: 0.5, y: 0 })).toEqual({ x: 1, y: 0 });
    toss(r, 1, 0);
    const coin = r.sim.world.coins[0]!;
    expect(coin.to.x - coin.from.x).toBeCloseTo(b.toss.range, 5);
    expect(coin.to.y).toBeCloseTo(coin.from.y, 5);
    expect(c.activity.k).toBe('tossing');
    expect(coin.landsAt - coin.thrownAt).toBe(ticks(b.toss.flightMs));
    expect(b.toss.flightMs).toBeLessThan(1000);
  });

  it('the throw stands him still briefly, then he walks again', () => {
    const r = rig(1);
    ledger();
    const c = thrower(r);
    toss(r);
    expect(c.activity.k).toBe('tossing');
    r.run(ticks(700));
    expect(c.activity.k).toBe('free');
  });

  it('the TV shows the throw pose while he tosses (SPEC §6.9: the throw is a tell)', () => {
    const r = rig(1);
    ledger();
    const c = thrower(r);
    toss(r);
    expect(c.pose).toBe('throw');
    r.run(ticks(700));
    expect(c.pose).not.toBe('throw');
  });

  it('a browsing thrower throws too, keeps his stall view open, then browses again (TF12-fix-2)', () => {
    const r = rig(1);
    ledger();
    for (const m of r.sim.world.merchants) m.nextGlanceAt = 1e9;
    r.browse(1, BAKERY);
    const c = r.player(1);
    expect(c.activity).toEqual({ k: 'browsing', stall: BAKERY });
    const ev = toss(r);
    expect(c.activity.k).toBe('tossing');
    expect(c.pose).toBe('throw');
    expect(c.browseAt).toBe(BAKERY);
    const after = r.run(ticks(700));
    const closed = [...ev, ...after].filter((e) => e.e === 'stallView' && e.stall === null);
    expect(closed).toEqual([]);
    expect(c.activity).toEqual({ k: 'browsing', stall: BAKERY });
  });
});
