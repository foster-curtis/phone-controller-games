// Coin toss (SPEC §6.9, §6.10 technique 5, §6.7; BUILD_PLAN TF13): costs 1 d, 8 s cooldown, aimed by
// the stick or the facing, lands under 1 s later; the nearest merchant within range shows "?" and walks
// out from behind his counter (the back shelf is reachable meanwhile), picks it up and returns; nearby
// NPCs sometimes chase it. The throw is a TV event by design; the cost is private.
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import type { Content } from '../../../../content/types';
import { createLedger } from '../../ledger';
import type { Ledger, Side } from '../../ledger/types';
import { BAKERY, phone, rig, tv, until, type Rig } from '../../merchants/__tests__/fixtures';
import { stallViewFor, THEFT_HOOKS } from '../../stalls';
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

  it('on landing the nearest merchant walks out for it ("?"), the shelf is reachable, then he returns', () => {
    const r = rig(1);
    ledger();
    const c = thrower(r);
    const ev: SimEvent[] = [...toss(r)];
    const coin = r.sim.world.coins[0]!;
    ev.push(...until(r, () => r.sim.world.tick > coin.landsAt, 200));
    expect(named(tv(ev), 'coinLanded')).toHaveLength(1);
    const m = r.sim.world.merchants.find((x) => x.coin === coin.id)!;
    expect(m).toBeDefined();
    // Nearest merchant within range.
    const dist = (x: { x: number; y: number }) => Math.hypot(x.x - coin.to.x, x.y - coin.to.y);
    for (const o of r.sim.world.merchants) expect(dist(m)).toBeLessThanOrEqual(dist(o) + 1e-9);
    expect(named(tv(ev), 'merchantQuestion')).toEqual([
      { ch: 'tv', e: 'merchantQuestion', merchant: m.id },
    ]);
    expect(m.spot).toBe('away');
    // While he is out, his back shelf is in reach (SPEC §6.7).
    const s = r.sim.world.stalls.find((x) => x.id === m.stall)!;
    const view = stallViewFor(r.sim.world, s, c, CONTENT);
    expect(view.shelf.length).toBeGreaterThan(0);
    for (const t of view.shelf) expect(t.state).not.toBe('outOfReach');
    // He picks it up and walks back behind his counter.
    const back = until(r, () => m.spot === 'counter', 60 * 20);
    expect(named(tv(back), 'coinPicked')).toEqual([
      { ch: 'tv', e: 'coinPicked', coin: coin.id, by: m.id },
    ]);
    expect(r.sim.world.coins).toEqual([]);
    expect(m.coin).toBeNull();
    for (const t of stallViewFor(r.sim.world, s, c, CONTENT).shelf)
      expect(t.state).toBe('outOfReach');
  });

  it('no merchant in range: the coin lies there until someone nearby pockets it', () => {
    const content: Content = {
      ...CONTENT,
      balance: { ...CONTENT.balance, toss: { ...CONTENT.balance.toss, merchantRange: 0.1 } },
    };
    const r = rig(1, content);
    ledger();
    thrower(r);
    toss(r);
    const coin = r.sim.world.coins[0]!;
    const ev = until(r, () => r.sim.world.coins.length === 0, 60 * 10);
    expect(r.sim.world.merchants.every((m) => m.spot !== 'away')).toBe(true);
    expect(named(tv(ev), 'coinPicked')).toEqual([expect.objectContaining({ coin: coin.id })]);
  });

  it('nearby NPCs sometimes chase it (SPEC §6.10 technique 5)', () => {
    const content: Content = {
      ...CONTENT,
      balance: { ...CONTENT.balance, npcs: { ...CONTENT.balance.npcs, coinChaseChance: 1 } },
    };
    const r = rig(2, content);
    ledger();
    const c = thrower(r);
    const npc = r.player(2);
    npc.control = { k: 'npc' };
    npc.side = null;
    npc.npc.state = 'wandering';
    toss(r);
    const coin = r.sim.world.coins[0]!;
    npc.x = coin.to.x + 1.5;
    npc.y = coin.to.y + 1;
    expect(c.id).not.toBe(npc.id);
    until(r, () => npc.npc.state === 'chasingCoin', 120);
    expect(npc.npc.state).toBe('chasingCoin');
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
