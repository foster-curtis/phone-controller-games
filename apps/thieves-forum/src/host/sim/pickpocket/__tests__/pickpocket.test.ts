// Pickpocketing rules (SPEC §6.8, §6.11, §6.12, §6.17): behind-someone detection, the timed hold and
// its cancels, the low-weighted take (or all the victim has), the player victim's late toast, NPC
// purses and alertness, and the NPC glance ([C2]: aimed at the pickpocket in reach) with its catch →
// point-and-shout → alert, plus the match-stat events (success, fail, close call).
import { rngStream } from '@pcg/game-kit';
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import { spawnPatrolGuard } from '../../guards';
import { lowRoll } from '../../economy/rolls';
import { forceGlance, glanceChance, isBehind, pickpocket } from '../index';
import { harness, holdIn, phoneOf, tvOf, UPPER_Y } from './fixtures';

const b = CONTENT.balance;
const HOLD_TICKS = Math.round(b.pickpocket.holdMs / (1000 / 60));
const A = 'p1';
const B = 'p2';

/** A (id 1) stands right behind B (id 2), both facing +x, in the upper lane. */
function behind(players = 2) {
  const h = harness(players);
  const a = h.char(1);
  // With one player, the victim is an NPC the test adds.
  const v = players > 1 ? h.char(2) : a;
  if (v !== a) Object.assign(v, { x: 20, y: UPPER_Y, facing: 0 });
  Object.assign(a, { x: 19.3, y: UPPER_Y, facing: 0 });
  return { h, a, v };
}

const holding = (p = A) => new Map([[p, holdIn(true)]]);

describe('who is behind whom (SPEC §6.8)', () => {
  it('PICKPOCKET applies behind someone within reach, not in front, beside or too far', () => {
    const { h, a, v } = behind();
    const w = h.sim.world;
    expect(pickpocket.targetFor(w, a.id, CONTENT)).toBe(v.id);
    Object.assign(a, { x: 20.7 }); // in front of B
    expect(pickpocket.targetFor(w, a.id, CONTENT)).toBeNull();
    Object.assign(a, { x: 20, y: UPPER_Y + 0.8 }); // beside (90° off the back)
    expect(pickpocket.targetFor(w, a.id, CONTENT)).toBeNull();
    Object.assign(a, { x: 20 - b.pickpocket.reach - 0.05, y: UPPER_Y }); // out of reach
    expect(pickpocket.targetFor(w, a.id, CONTENT)).toBeNull();
    expect(isBehind(a, v, b)).toBe(false);
  });

  it('never while browsing a stall or busy', () => {
    const { h, a } = behind();
    a.browseAt = 0;
    expect(pickpocket.targetFor(h.sim.world, a.id, CONTENT)).toBeNull();
    a.browseAt = null;
    a.activity = { k: 'tipping' };
    expect(pickpocket.targetFor(h.sim.world, a.id, CONTENT)).toBeNull();
  });
});

describe('the hold and the take (SPEC §6.8)', () => {
  it('completes after the balance hold time and takes 4–10 d from a player victim, phones only', () => {
    const { h } = behind();
    const before = h.ledger.account({ kind: 'player', id: B })!.purse;
    const ev = h.tick(HOLD_TICKS + 3, holding());
    const got = phoneOf(ev, A).find((e) => e.e === 'pickpocketed');
    expect(got).toBeDefined();
    const amount = (got as { amount: number }).amount;
    expect(amount).toBeGreaterThanOrEqual(4);
    expect(amount).toBeLessThanOrEqual(10);
    expect(h.ledger.account({ kind: 'player', id: B })!.purse).toBe(before - amount);
    // The victim: no warning during the hold, then "Your purse feels lighter… −N".
    const toB = phoneOf(ev, B);
    expect(toB.map((e) => e.e)).toEqual(['robbed', 'bagChanged']);
    expect(toB[0]).toMatchObject({ amount });
    // Nothing on the TV for a successful pickpocket (SPEC §6.11).
    expect(tvOf(ev)).toEqual([]);
  });

  it('does not complete a release 1 tick early', () => {
    const { h } = behind();
    h.tick(HOLD_TICKS, holding());
    const ev = h.tick(5, new Map([[A, holdIn(false)]]));
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
  });

  it('pickpocketing a 3 d victim takes 3', () => {
    const { h } = behind();
    h.ledger.open({ kind: 'player', id: B }, 3);
    const ev = h.tick(HOLD_TICKS + 3, holding());
    expect(phoneOf(ev, A).find((e) => e.e === 'pickpocketed')).toMatchObject({
      amount: 3,
      lucky: false,
    });
    expect(h.ledger.account({ kind: 'player', id: B })!.purse).toBe(0);
  });

  it('cancels with nothing taken when the thief steps out of the behind arc (C4: not on any stick)', () => {
    const { h, a } = behind();
    h.tick(30, holding());
    // Round to B's side: no longer behind (stick input alone no longer cancels, D6).
    Object.assign(a, { x: 20, y: UPPER_Y + 0.9 });
    const ev = h.tick(HOLD_TICKS, holding());
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'cancelled' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
    expect(phoneOf(ev, B)).toEqual([]);
  });

  it('cancels when the victim walks out of reach', () => {
    const { h, v } = behind();
    h.tick(30, holding());
    v.x += b.pickpocket.reach + 0.5;
    const ev = h.tick(HOLD_TICKS, holding());
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'cancelled' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
  });

  it('the take uses the economy lowRoll (TF12-fix-2): floored, in [8, 20), median near a quarter up', () => {
    const rng = rngStream(7, 'loot');
    const rolls = Array.from({ length: 4000 }, () => Math.floor(lowRoll(rng, 8, 20, 2))).sort(
      (x, y) => x - y,
    );
    expect(rolls[0]).toBeGreaterThanOrEqual(8);
    expect(rolls.at(-1)).toBeLessThan(20);
    expect(rolls[2000]).toBeGreaterThanOrEqual(10);
    expect(rolls[2000]).toBeLessThanOrEqual(12);
  });
});

describe('NPC victims (SPEC §6.8)', () => {
  it('an NPC purse pays (all it has, if less), and the NPC stays alert for a while', () => {
    const { h, a } = behind(1);
    const n = h.npcAt(20, UPPER_Y, 0, 3);
    Object.assign(a, { x: 19.3, y: UPPER_Y });
    h.tick(3, holding());
    const hold = h.sim.world.holds.find((x) => x.actor === a.id && x.result === null)!;
    forceGlance(h.sim.world, hold.id, 1_000_000); // no glance during this hold
    const ev = h.tick(HOLD_TICKS + 3, holding());
    expect(phoneOf(ev, A).find((e) => e.e === 'pickpocketed')).toMatchObject({ amount: 3 });
    expect(n.npc.purse).toBe(0);
    expect(h.ledger.account({ kind: 'player', id: A })!.purse).toBe(103);
    expect(n.npc.alertUntil).toBeGreaterThan(h.sim.world.tick);
    expect(tvOf(ev)).toEqual([]);
  });

  it('a recently robbed NPC glances more often', () => {
    const tick = 100;
    expect(glanceChance({ alertUntil: -1 }, tick, b)).toBe(b.npcGlance.chance);
    expect(glanceChance({ alertUntil: tick + 1 }, tick, b)).toBe(b.npcGlance.robbedChance);
    expect(b.npcGlance.robbedChance).toBeGreaterThan(b.npcGlance.chance);
    // Over many victims (own seeded streams), robbed ones wind up about twice as often.
    const rate = (robbed: boolean) => {
      let glances = 0;
      for (let i = 0; i < 160; i++) {
        const { h, a } = behind(1);
        h.sim.world.nextId += i; // a different `glance:<id>` stream for each victim
        const n = h.npcAt(20, UPPER_Y, 0);
        if (robbed) n.npc.alertUntil = 1_000_000;
        Object.assign(a, { x: 19.3, y: UPPER_Y });
        const ev = h.tick(HOLD_TICKS + 3, holding());
        if (tvOf(ev).some((e) => e.e === 'glanceWindup')) glances++;
      }
      return glances / 160;
    };
    const calm = rate(false);
    const alert = rate(true);
    expect(calm).toBeGreaterThan(0.1);
    expect(calm).toBeLessThan(0.4);
    expect(alert).toBeGreaterThan(calm + 0.1);
  });

  it('the glance is aimed at the pickpocket in reach, never at someone else nearby ([C2])', () => {
    const { h, a } = behind(2);
    const n = h.npcAt(20, UPPER_Y, 0);
    Object.assign(a, { x: 19.3, y: UPPER_Y });
    // B stands closer, in front of the NPC (not the pickpocket).
    Object.assign(h.char(2), { x: 20.5, y: UPPER_Y, facing: Math.PI });
    h.tick(3, holding());
    const hold = h.sim.world.holds.find((x) => x.actor === a.id && x.result === null)!;
    expect(hold.target).toEqual({ k: 'pocket', victim: n.id });
    expect(forceGlance(h.sim.world, hold.id)).toBe(true);
    const ev = h.tick(1, holding());
    expect(n.npc.glance).toMatchObject({ stage: 'windup', at: a.id });
    const wind = tvOf(ev).find((e) => e.e === 'glanceWindup');
    expect(wind).toEqual({ ch: 'tv', e: 'glanceWindup', by: n.id, toward: { x: a.x, y: a.y } });
    // The TV plays the over-the-shoulder wind-up pose while the body keeps its facing.
    expect(n.pose).toBe('glanceWindup');
    expect(n.facing).toBe(0);
  });

  it('a look that catches the hold: nothing taken, point-and-shout at the thief, guards alerted', () => {
    const { h, a } = behind(1);
    const n = h.npcAt(20, UPPER_Y, 0, 30);
    Object.assign(a, { x: 19.3, y: UPPER_Y });
    h.tick(3, holding());
    const hold = h.sim.world.holds.find((x) => x.actor === a.id && x.result === null)!;
    forceGlance(h.sim.world, hold.id);
    const windTicks = Math.round(b.npcGlance.windupMs / (1000 / 60));
    const ev = h.tick(windTicks - 30, holding());
    // A guard far off, only just before the look, so his patrol can't spot the pickpocket himself.
    const g = spawnPatrolGuard(h.ctx(), 0);
    Object.assign(g, { x: 30, y: UPPER_Y + 2 });
    ev.push(...h.tick(32, holding()));
    expect(tvOf(ev).map((e) => e.e)).toEqual(['glanceWindup', 'glanceLook', 'shout']);
    expect(tvOf(ev).find((e) => e.e === 'shout')).toMatchObject({ by: n.id, at: a.id });
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'caught' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketFailed')).toBe(true);
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
    expect(n.npc.purse).toBe(30);
    // Point-and-shout aimed at the thief (he's behind it: it turned round).
    expect(n.activity).toMatchObject({ k: 'pointing', at: a.id });
    expect(n.pose).toBe('point');
    expect(Math.cos(n.facing)).toBeLessThan(-0.99);
    // An alert: the guard jogs at the thief, an activation.
    expect(g.mode).toMatchObject({ k: 'chase', thief: a.id });
    expect(h.sim.world.activations).toBe(1);
  });

  it('releasing during the wind-up is a close call, not a catch', () => {
    const { h, a } = behind(1);
    h.npcAt(20, UPPER_Y, 0);
    Object.assign(a, { x: 19.3, y: UPPER_Y });
    h.tick(3, holding());
    const hold = h.sim.world.holds.find((x) => x.actor === a.id && x.result === null)!;
    forceGlance(h.sim.world, hold.id);
    h.tick(5, holding());
    const ev = h.tick(120, new Map([[A, holdIn(false)]]));
    expect(phoneOf(ev, A).map((e) => e.e)).toContain('closeCall');
    expect(phoneOf(ev, A).find((e) => e.e === 'closeCall')).toMatchObject({ cause: 'npcGlance' });
    expect(tvOf(ev).some((e) => e.e === 'shout')).toBe(false);
  });
});
