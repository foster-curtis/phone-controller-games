// Coins on the ground (SPEC §6.9, §6.10; §11 #40, #41, #46; BUILD_PLAN TF13-fix-1, decisions D7–D11):
// no merchant reacts; NPC claims by distractibility (nearest passer, later passers, an occasional second
// claimant); the side spot, the stationary look-down and bend; a player's Pick up walk; the race (D10,
// revised by the user: first to start the look-down wins, the loser carries on); NPC drops (D11).
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import type { Content, Vec2 } from '../../../../content/types';
import { createLedger } from '../../ledger';
import type { Ledger, Side } from '../../ledger/types';
import { BAKERY, phone, rig, tv, until, type Rig } from '../../merchants/__tests__/fixtures';
import { THEFT_HOOKS } from '../../stalls';
import type { Character, Coin, PoseId, SimEvent } from '../../types';
import { COIN_TUNING, pickableCoin, sideSpot } from '../index';

const b = CONTENT.balance;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const P1: Side = { kind: 'player', id: 'p1' };
const tuning = COIN_TUNING as { secondClaimChance: number };
const SECOND = COIN_TUNING.secondClaimChance;

afterEach(() => {
  THEFT_HOOKS.ledger = null;
  tuning.secondClaimChance = SECOND;
});

function ledger(): Ledger {
  const l = createLedger();
  l.open(P1, b.match.startPurse);
  l.open({ kind: 'player', id: 'p2' }, b.match.startPurse);
  THEFT_HOOKS.ledger = l;
  return l;
}

/** A point in the lane below the bakery, well clear of stalls. */
function lane(): Vec2 {
  const d = CONTENT.layout.stalls[BAKERY]!.customer;
  return { x: (d.x0 + d.x1) / 2, y: d.y + 2.5 };
}

function place(c: Character, x: number, y: number, facing = 0): void {
  c.x = x;
  c.y = y;
  c.vx = 0;
  c.vy = 0;
  c.facing = facing;
}

/** Quiet rig: merchants never glance; player 1 parked far from the lane point. */
function quiet(n: number, content: Content = CONTENT): Rig {
  const r = rig(n, content);
  for (const m of r.sim.world.merchants) m.nextGlanceAt = 1e9;
  const p = lane();
  place(r.player(1), p.x - 12, p.y);
  return r;
}

/** Character `i` becomes an NPC standing at (x, y) (a long pause) with this distractibility. */
function npcAt(r: Rig, i: number, x: number, y: number, distract: number): Character {
  const c = r.player(i);
  c.control = { k: 'npc' };
  c.side = null;
  c.activity = { k: 'free' };
  c.npc.state = 'wandering';
  c.npc.personality.distractibility = distract;
  c.npc.nav!.leg = 'roam';
  c.npc.nav!.path = [];
  c.npc.nav!.pauseUntil = 1e9;
  place(c, x, y);
  return c;
}

/** A coin lying at `at` from the next step on. */
function lay(r: Rig, at: Vec2, source: 'toss' | 'drop' = 'toss'): Coin {
  const w = r.sim.world;
  const coin: Coin = {
    id: w.nextId++,
    by: r.player(1).id,
    from: { ...at },
    to: { ...at },
    thrownAt: w.tick,
    landsAt: w.tick,
    claimedBy: null,
    source,
    spot: null,
    rolled: [],
  };
  w.coins.push(coin);
  return coin;
}

const named = (es: readonly SimEvent[], e: string) => es.filter((x) => x.e === e);
const claimants = (r: Rig, coin: Coin) =>
  r.sim.world.characters.filter(
    (c) => c.npc.state === 'chasingCoin' && c.npc.nav?.coin === coin.id,
  );

/** Steps until `c` starts its look-down (or `max` steps), collecting events. */
const untilLook = (r: Rig, c: Character, max = 600) =>
  until(r, () => c.activity.k === 'pickingUp' && c.activity.stage === 'look', max);

describe('D7: coins attract shoppers, not merchants (SPEC §6.9, §11 #40)', () => {
  it('no merchant reacts to a tossed coin: no "?", nobody leaves a counter', () => {
    const r = quiet(1);
    ledger();
    const c = r.player(1);
    const p = lane();
    place(c, p.x, p.y, -Math.PI / 2);
    const ev = [...r.step([{ k: 'toss', player: 'p1', dir: { x: 0, y: 0 } }])];
    for (let i = 0; i < ticks(6000); i++) {
      ev.push(...r.step());
      for (const m of r.sim.world.merchants) {
        expect(m.spot).not.toBe('away');
        expect(m.coin).toBeNull();
      }
    }
    expect(named(tv(ev), 'coinLanded')).toHaveLength(1);
    expect(named(tv(ev), 'merchantQuestion')).toEqual([]);
    // Nobody passed a claim roll: the coin simply lies there.
    expect(r.sim.world.coins).toHaveLength(1);
  });

  it('one claimant per coin: the nearest NPC that passes its roll', () => {
    tuning.secondClaimChance = 0;
    const r = quiet(4);
    const p = lane();
    const far = npcAt(r, 2, p.x + 3.5, p.y, 1);
    const near = npcAt(r, 3, p.x - 2, p.y, 1);
    const shy = npcAt(r, 4, p.x + 1, p.y, 0); // nearest, but never passes
    const coin = lay(r, p);
    r.step();
    expect(claimants(r, coin)).toEqual([near]);
    expect(coin.claimedBy).toBe(near.id);
    expect(far.npc.state).toBe('wandering');
    expect(shy.npc.state).toBe('wandering');
    // Each rolled once.
    expect(coin.rolled).toEqual(expect.arrayContaining([far.id, near.id, shy.id]));
  });

  it('rolls once per NPC per coin; a later passer that passes claims it', () => {
    const r = quiet(3);
    const p = lane();
    const shy = npcAt(r, 2, p.x + 2, p.y, 0);
    const later = npcAt(r, 3, p.x + 20, p.y, 1); // out of range for now
    const coin = lay(r, p);
    r.run(30);
    expect(claimants(r, coin)).toEqual([]);
    // The shy one already rolled: it never rolls again, even if it would pass now.
    shy.npc.personality.distractibility = 1;
    r.run(30);
    expect(claimants(r, coin)).toEqual([]);
    // A shopper walking into range rolls (once) and claims it.
    place(later, p.x - b.coins.claimRange + 0.5, p.y);
    r.step();
    expect(claimants(r, coin)).toEqual([later]);
  });

  it('only NPCs claim: player characters never roll', () => {
    const r = quiet(2);
    const p = lane();
    const pl = r.player(2);
    place(pl, p.x + 1, p.y);
    pl.npc.personality.distractibility = 1;
    const coin = lay(r, p);
    r.run(10);
    expect(coin.rolled).not.toContain(pl.id);
    expect(pl.activity.k).toBe('free');
  });
});

describe('D8: the NPC pick-up, side on and stationary (SPEC §6.10, §11 #41)', () => {
  it('walks to the side spot, looks down 1.0 s, bends 1.5 s without moving or turning, pockets it', () => {
    const r = quiet(2);
    const p = lane();
    const n = npcAt(r, 2, p.x + 3, p.y + 1.5, 1);
    const purse = n.npc.purse;
    const coin = lay(r, p);
    untilLook(r, n);
    expect(n.activity).toMatchObject({ k: 'pickingUp', stage: 'look' });
    expect(n.npc.state).toBe('pickingUp');
    // Beside the coin, side on: about `besideGap` along x, facing it along x (pure side view).
    expect(Math.abs(Math.abs(n.x - p.x) - b.coins.besideGap)).toBeLessThan(0.25);
    expect(Math.abs(n.y - p.y)).toBeLessThan(0.25);
    expect(Math.cos(n.facing)).toBeCloseTo(Math.sign(p.x - n.x), 6);
    const at = { x: n.x, y: n.y, facing: n.facing };
    const poses: PoseId[] = [];
    const ev: SimEvent[] = [];
    for (let i = 0; i < ticks(b.coins.lookMs + b.coins.pickUpMs) + 2; i++) {
      ev.push(...r.step());
      if (n.activity.k === 'pickingUp') {
        poses.push(n.pose);
        expect(Math.hypot(n.x - at.x, n.y - at.y)).toBeLessThan(0.02);
        expect(n.facing).toBe(at.facing); // never glances back
        expect(n.npc.state).toBe('pickingUp');
      }
    }
    const look = poses.filter((x) => x === 'coinLook').length;
    const bend = poses.filter((x) => x === 'coinPickUp').length;
    expect(Math.abs(look - ticks(b.coins.lookMs))).toBeLessThanOrEqual(2);
    expect(Math.abs(bend - ticks(b.coins.pickUpMs))).toBeLessThanOrEqual(2);
    expect(named(tv(ev), 'coinPicked')).toEqual([
      { ch: 'tv', e: 'coinPicked', coin: coin.id, by: n.id },
    ]);
    expect(r.sim.world.coins).toEqual([]);
    expect(n.npc.purse).toBe(purse + b.toss.cost);
    // Then it shops on.
    expect(n.activity.k).toBe('free');
    expect(n.npc.state).toBe('wandering');
  });

  it('the side spot is beside the coin on the nearer side, or the other when blocked', () => {
    const p = lane();
    const right = sideSpot(CONTENT, p, { x: p.x + 3, y: p.y });
    const left = sideSpot(CONTENT, p, { x: p.x - 3, y: p.y });
    expect(right).toEqual({ x: p.x + b.coins.besideGap, y: p.y });
    expect(left).toEqual({ x: p.x - b.coins.besideGap, y: p.y });
  });
});

describe('D9: a player picks up a coin (SPEC §6.9, §6.17, §11 #41)', () => {
  /** p1 1.2 tiles left of a coin nobody else will claim. */
  function setUp(players = 1) {
    const r = quiet(players);
    const l = ledger();
    const p = lane();
    const c = r.player(1);
    place(c, p.x - 1.2, p.y - 0.4);
    const coin = lay(r, p);
    r.step();
    return { r, l, c, coin, p };
  }

  it('Pick up walks (never teleports) to the side spot, then the same look and bend, +1 to the bag', () => {
    const { r, l, c, coin, p } = setUp();
    expect(pickableCoin(r.sim.world, c, CONTENT)).toBe(coin);
    const start = { x: c.x, y: c.y };
    r.step([{ k: 'pickUp', player: 'p1' }]);
    expect(c.activity).toMatchObject({ k: 'pickingUp', stage: 'walk' });
    const spot = (c.activity as { spot: Vec2 }).spot;
    expect(spot).toEqual({ x: p.x - b.coins.besideGap, y: p.y });
    expect(Math.hypot(c.x - start.x, c.y - start.y)).toBeLessThan(0.1);
    let maxStep = 0;
    let last = { x: c.x, y: c.y };
    let walked = 0;
    while (c.activity.k === 'pickingUp' && c.activity.stage === 'walk' && walked < 300) {
      r.step();
      maxStep = Math.max(maxStep, Math.hypot(c.x - last.x, c.y - last.y));
      last = { x: c.x, y: c.y };
      walked++;
    }
    expect(walked).toBeGreaterThan(10);
    expect(maxStep).toBeLessThanOrEqual((b.movement.walk * 1.1) / 60);
    expect(c.activity).toMatchObject({ k: 'pickingUp', stage: 'look' });
    expect(Math.hypot(c.x - spot.x, c.y - spot.y)).toBeLessThan(0.2);
    expect(Math.cos(c.facing)).toBeCloseTo(1, 6); // faces the coin, side on
    const poses = new Set<PoseId>();
    const ev: SimEvent[] = [];
    for (let i = 0; i < ticks(b.coins.lookMs + b.coins.pickUpMs) + 2; i++) {
      ev.push(...r.step());
      if (c.activity.k === 'pickingUp') poses.add(c.pose);
    }
    expect([...poses]).toEqual(['coinLook', 'coinPickUp']);
    // The TV sees exactly what it sees for an NPC: the poses and `coinPicked`.
    expect(named(tv(ev), 'coinPicked')).toEqual([
      { ch: 'tv', e: 'coinPicked', coin: coin.id, by: c.id },
    ]);
    expect(phone(ev)).toContainEqual({
      ch: 'phone',
      player: 'p1',
      e: 'pickedUp',
      coin: coin.id,
      amount: 1,
    });
    expect(phone(ev)).toContainEqual({ ch: 'phone', player: 'p1', e: 'bagChanged' });
    expect(l.account(P1)!.purse).toBe(b.match.startPurse + 1);
    expect(c.activity.k).toBe('free');
  });

  it('moving the stick during the walk cancels it; the coin stays', () => {
    const { r, c, coin } = setUp();
    r.step([{ k: 'pickUp', player: 'p1' }]);
    r.run(5);
    r.input.set('p1', { move: { x: 0, y: 1 }, hold: false, catch: false });
    r.step();
    expect(c.activity.k).toBe('free');
    expect(r.sim.world.coins).toContain(coin);
  });

  it('from the look-down on the stick is ignored until the bend ends', () => {
    const { r, c } = setUp();
    r.step([{ k: 'pickUp', player: 'p1' }]);
    untilLook(r, c);
    const at = { x: c.x, y: c.y };
    r.input.set('p1', { move: { x: 0, y: 1 }, hold: false, catch: false });
    r.run(ticks(b.coins.lookMs));
    expect(c.activity).toMatchObject({ k: 'pickingUp', stage: 'bend' });
    expect(Math.hypot(c.x - at.x, c.y - at.y)).toBeLessThan(0.02);
  });

  it('a player can pick up their own coin', () => {
    const r = quiet(1);
    ledger();
    const c = r.player(1);
    const p = lane();
    place(c, p.x - 4, p.y, 0);
    r.step([{ k: 'toss', player: 'p1', dir: { x: 1, y: 0 } }]);
    const coin = r.sim.world.coins[0]!;
    expect(coin.by).toBe(c.id);
    r.run(ticks(b.toss.flightMs) + ticks(700));
    // Walk to within reach of it, then Pick up.
    place(c, coin.to.x - 1, coin.to.y);
    r.step([{ k: 'pickUp', player: 'p1' }]);
    const ev = until(r, () => r.sim.world.coins.length === 0, 600);
    expect(named(tv(ev), 'coinPicked')).toEqual([expect.objectContaining({ by: c.id })]);
  });

  it('Catch! still works while picking up', () => {
    const { r, c } = setUp(2);
    r.step([{ k: 'pickUp', player: 'p1' }]);
    untilLook(r, c);
    const thief = r.player(2);
    place(thief, c.x + Math.cos(c.facing) * 0.8, c.y);
    thief.holdEndedAt = r.sim.world.tick; // just finished a steal: inside the catch grace
    r.input.set('p1', { move: { x: 0, y: 0 }, hold: false, catch: true });
    const ev = r.step();
    expect(named(tv(ev), 'grabAttempt')).toEqual([
      expect.objectContaining({ by: c.id, at: thief.id, right: true }),
    ]);
  });
});

describe('D10: a race, no abandoning (SPEC §6.9, §11 #46)', () => {
  it('a player within 2 tiles does not end an NPC claim', () => {
    tuning.secondClaimChance = 0;
    const r = quiet(3);
    const p = lane();
    const n = npcAt(r, 2, p.x + 3, p.y, 1);
    const coin = lay(r, p);
    r.step();
    place(r.player(3), p.x - 1, p.y + 0.5); // another player stands right by it
    const ev = until(r, () => r.sim.world.coins.length === 0, 600);
    expect(named(tv(ev), 'coinPicked')).toEqual([
      { ch: 'tv', e: 'coinPicked', coin: coin.id, by: n.id },
    ]);
  });

  it('first to start the look-down wins; the NPC that arrives later just shops on', () => {
    tuning.secondClaimChance = 1;
    const r = quiet(3);
    const p = lane();
    const near = npcAt(r, 2, p.x + 1.5, p.y, 1);
    const far = npcAt(r, 3, p.x - 4.5, p.y, 1);
    const coin = lay(r, p);
    r.step();
    expect(
      claimants(r, coin)
        .map((c) => c.id)
        .sort(),
    ).toEqual([near.id, far.id].sort());
    untilLook(r, near);
    let farLooked = false;
    let resumed = false;
    for (let i = 0; i < 600 && !resumed; i++) {
      r.step();
      if (far.activity.k === 'pickingUp') farLooked = true;
      resumed = far.npc.state === 'wandering';
    }
    expect(farLooked).toBe(false);
    expect(resumed).toBe(true);
    expect(far.npc.nav!.coin).toBeNull();
    until(r, () => r.sim.world.coins.length === 0, 300);
    expect(near.npc.purse).toBeGreaterThan(0);
  });

  it('player vs NPC: the NPC got there first, the player arrives and simply stands free', () => {
    tuning.secondClaimChance = 0;
    const r = quiet(2);
    const l = ledger();
    const p = lane();
    const n = npcAt(r, 2, p.x + 1.2, p.y, 1);
    const c = r.player(1);
    place(c, p.x - 1.4, p.y);
    lay(r, p);
    r.step();
    r.step([{ k: 'pickUp', player: 'p1' }]);
    untilLook(r, n);
    expect(c.activity).toMatchObject({ k: 'pickingUp', stage: 'walk' });
    until(r, () => c.activity.k !== 'pickingUp', 300);
    expect(c.activity.k).toBe('free');
    until(r, () => r.sim.world.coins.length === 0, 300);
    expect(l.account(P1)!.purse).toBe(b.match.startPurse);
  });

  it('player vs NPC: the player got there first and the NPC carries on', () => {
    tuning.secondClaimChance = 0;
    const r = quiet(2);
    const l = ledger();
    const p = lane();
    const c = r.player(1);
    place(c, p.x - 0.9, p.y);
    const n = npcAt(r, 2, p.x + 4, p.y, 1);
    const coin = lay(r, p);
    r.step([{ k: 'pickUp', player: 'p1' }]);
    expect(claimants(r, coin)).toEqual([n]);
    untilLook(r, c);
    expect(n.npc.state).toBe('chasingCoin');
    until(r, () => n.npc.state !== 'chasingCoin', 600);
    expect(n.npc.state).toBe('wandering');
    expect(n.activity.k).not.toBe('pickingUp');
    until(r, () => r.sim.world.coins.length === 0, 300);
    expect(l.account(P1)!.purse).toBe(b.match.startPurse + 1);
  });

  it('a second passing NPC goes for an already-claimed coin about secondClaimChance of the time', () => {
    const r = quiet(3);
    const p = lane();
    const first = npcAt(r, 2, p.x + 2, p.y, 1);
    const second = npcAt(r, 3, p.x - 3, p.y, 1);
    let twice = 0;
    const N = 400;
    for (let i = 0; i < N; i++) {
      const coin = lay(r, p);
      coin.rolled = [second.id];
      r.step(); // `first` claims
      coin.rolled = coin.rolled.filter((x) => x !== second.id);
      r.step(); // `second` passes its roll while the coin is claimed
      if (claimants(r, coin).includes(second)) twice++;
      r.sim.world.coins = [];
      for (const n of [first, second]) {
        n.npc.state = 'wandering';
        n.npc.nav!.coin = null;
        n.npc.nav!.path = [];
        n.npc.nav!.pauseUntil = 1e9;
        n.activity = { k: 'free' };
      }
      place(first, p.x + 2, p.y);
      place(second, p.x - 3, p.y);
    }
    expect(twice / N).toBeGreaterThan(SECOND - 0.07);
    expect(twice / N).toBeLessThan(SECOND + 0.07);
  });
});

describe('D11: NPCs drop coins now and then, and they get claimed (SPEC §6.10, §11 #40)', () => {
  it("drops at the configured rate, from the walker's purse, as a tv `coinDropped`", () => {
    const perMin = 60; // one a second each, for a quick count
    const content: Content = {
      ...CONTENT,
      balance: { ...CONTENT.balance, coins: { ...CONTENT.balance.coins, dropPerMin: perMin } },
    };
    const r = quiet(5, content);
    const p = lane();
    const walkers = [2, 3, 4, 5].map((i, k) => npcAt(r, i, p.x - 6 + 3 * k, p.y, 0));
    for (const n of walkers) n.npc.purse = 1e6;
    // Keep them walking in place (a drop needs a walking shopper).
    r.pins.push(() => {
      walkers.forEach((n, k) => {
        place(n, p.x - 6 + 3 * k, p.y);
        n.vx = 1;
        n.npc.state = 'wandering';
        n.activity = { k: 'free' };
      });
    });
    const T = ticks(30_000);
    const ev = r.run(T);
    const drops = named(tv(ev), 'coinDropped');
    const expected = (walkers.length * perMin * T) / (60 * 60);
    expect(drops.length).toBeGreaterThan(expected * 0.8);
    expect(drops.length).toBeLessThan(expected * 1.2);
    for (const d of drops) expect(walkers.map((n) => n.id)).toContain((d as { by: number }).by);
    expect(r.sim.world.coins.every((k) => k.source === 'drop')).toBe(true);
    const spent = walkers.reduce((s, n) => s + (1e6 - n.npc.purse), 0);
    expect(spent).toBe(drops.length * b.coins.dropValue);
  });

  it("the default rate is §7's 0.03 per NPC per minute", () => {
    expect(b.coins.dropPerMin).toBe(0.03);
  });

  it('another NPC claims a dropped coin and picks it up; the dropper never notices its own', () => {
    tuning.secondClaimChance = 0;
    const r = quiet(3);
    const p = lane();
    const dropper = npcAt(r, 2, p.x + 0.5, p.y, 1);
    const other = npcAt(r, 3, p.x - 3, p.y, 1);
    const coin = lay(r, p, 'drop');
    coin.by = dropper.id;
    coin.rolled = [dropper.id];
    const ev = until(r, () => r.sim.world.coins.length === 0, 900);
    expect(named(tv(ev), 'coinPicked')).toEqual([
      { ch: 'tv', e: 'coinPicked', coin: coin.id, by: other.id },
    ]);
    expect(dropper.activity.k).not.toBe('pickingUp');
  });
});
