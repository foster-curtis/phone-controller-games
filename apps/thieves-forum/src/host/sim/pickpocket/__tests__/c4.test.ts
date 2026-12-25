// C4 pickpocket redesign (SPEC §6.8, §6.10, §7, §11 #41–#42; BUILD_PLAN C4 fix wave, TF14-fix-3): one
// test group per decision. D4 a victim NPC facing the thief catches; D5 bystanders in range and facing
// roll once per hold; D6 the stick walks the thief with the victim; D8 no glance while picking up a coin.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import pickpocketContext from '../../../net/context/pickpocket';
import { spawnPatrolGuard } from '../../guards';
import type { Character } from '../../types';
import { forceGlance, inFrontArc } from '../index';
import { harness, holdIn, phoneOf, tvOf, UPPER_Y, type PHarness } from './fixtures';

const b = CONTENT.balance;
const HOLD_TICKS = Math.round(b.pickpocket.holdMs / (1000 / 60));
const A = 'p1';
const B = 'p2';

const holding = () => new Map([[A, holdIn(true)]]);

/** A (id 1) stands right behind player B (id 2), both facing +x, in the upper lane. */
function behind() {
  const h = harness(2);
  const a = h.char(1);
  const v = h.char(2);
  Object.assign(v, { x: 20, y: UPPER_Y, facing: 0 });
  Object.assign(a, { x: 19.3, y: UPPER_Y, facing: 0 });
  return { h, a, v };
}

/** A holds PICKPOCKET on an NPC victim (one phone); its glance pushed past the hold unless `glance`. */
function onNpc(glance = false) {
  const h = harness(1);
  const a = h.char(1);
  const n = h.npcAt(20, UPPER_Y, 0, 30);
  Object.assign(a, { x: 19.3, y: UPPER_Y, facing: 0 });
  h.tick(3, holding());
  const hold = h.sim.world.holds.find((x) => x.actor === a.id && x.result === null)!;
  expect(hold.target).toEqual({ k: 'pocket', victim: n.id });
  if (!glance) forceGlance(h.sim.world, hold.id, 1_000_000);
  return { h, a, n, hold };
}

const fullHold = (h: PHarness, move = { x: 0, y: 0 }) =>
  h.tick(HOLD_TICKS + 3, new Map([[A, holdIn(true, move)]]));

describe('D4: a victim NPC facing the thief catches (SPEC §6.8, §11 #42)', () => {
  it('D4: a thief who walks round into the victim’s front arc = pickpocketFailed + shout, no wind-up', () => {
    const { h, a, n } = onNpc();
    const g = spawnPatrolGuard(h.ctx(), 0);
    h.tick(20, holding());
    // Far off and only now, so his patrol can't spot the pickpocket himself.
    Object.assign(g, { x: 30, y: UPPER_Y + 2, facing: 0 });
    Object.assign(a, { x: 20.7 }); // A steps in front of it (its own turn warns first: F3)
    expect(inFrontArc(n, a, b)).toBe(true);
    const ev = h.tick(2, holding());
    expect(tvOf(ev).map((e) => e.e)).toEqual(['shout']);
    expect(tvOf(ev)[0]).toMatchObject({ by: n.id, at: a.id });
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'caught' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketFailed')).toBe(true);
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
    expect(n.npc.purse).toBe(30);
    expect(n.activity).toMatchObject({ k: 'pointing', at: a.id });
    expect(g.mode).toMatchObject({ k: 'chase', thief: a.id });
  });

  it('D4: in front on the hold’s last tick is still a catch, not a take', () => {
    const { h, a, hold } = onNpc();
    h.tick(hold.endTick - h.sim.world.tick, holding());
    Object.assign(a, { x: 20.7 });
    const ev = h.tick(3, holding());
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketFailed')).toBe(true);
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
  });

  it('D4: turned only part way (beside, outside the front arc) breaks the hold, no shout', () => {
    const { h, n } = onNpc();
    h.tick(20, holding());
    n.facing = Math.PI / 2; // A is 90° off its facing: neither behind nor faced
    const ev = h.tick(3, holding());
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'cancelled' });
    expect(tvOf(ev)).toEqual([]);
  });

  it('D4: a player victim turning round only breaks the hold (players catch with Catch!)', () => {
    const { h, v } = behind();
    h.tick(30, holding());
    v.facing = Math.PI;
    const ev = h.tick(3, holding());
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'cancelled' });
    expect(tvOf(ev)).toEqual([]);
  });
});

describe('D5: bystanders notice (SPEC §6.8, §7 "Bystander notice")', () => {
  /** A behind player B; an NPC bystander `d` tiles beside A, facing A (or away). */
  function withBystander(i: number, d: number, facingA: boolean) {
    const { h, a } = behind();
    h.sim.world.nextId += i; // its own `bystander:<id>` stream
    const by = h.npcAt(a.x, UPPER_Y + d, facingA ? -Math.PI / 2 : Math.PI / 2);
    return { h, a, by };
  }
  const TRIALS = 300;
  const shoutRate = (d: number, facingA: boolean) => {
    let shouts = 0;
    for (let i = 0; i < TRIALS; i++) {
      const { h, by } = withBystander(i, d, facingA);
      const ev = h.tick(HOLD_TICKS + 3, holding());
      if (tvOf(ev).some((e) => e.e === 'shout' && e.by === by.id)) shouts++;
    }
    return shouts / TRIALS;
  };

  it('D5: a bystander in range and facing the thief rolls once per hold (~15 %, not every step)', () => {
    const rate = shoutRate(1.5, true);
    expect(rate).toBeGreaterThan(b.npcGlance.bystanderChance - 0.07);
    expect(rate).toBeLessThan(b.npcGlance.bystanderChance + 0.07);
  });

  it('D5: never out of range, never facing away', () => {
    expect(shoutRate(b.npcGlance.bystanderRange + 0.3, true)).toBe(0);
    expect(shoutRate(1.5, false)).toBe(0);
  });

  it('D5: a noticing bystander catches like the victim: pickpocketFailed, shout, alert', () => {
    for (let i = 0; i < TRIALS; i++) {
      const { h, a, by } = withBystander(i, 1.5, true);
      // Up to the shout (he points only `shoutMs`, about a hold's length), then the rest of the hold.
      const ev: ReturnType<typeof h.tick> = [];
      let n = 0;
      while (n < HOLD_TICKS + 3 && !tvOf(ev).some((e) => e.e === 'shout')) {
        ev.push(...h.tick(1, holding()));
        n++;
      }
      if (!tvOf(ev).some((e) => e.e === 'shout')) continue;
      expect(tvOf(ev).find((e) => e.e === 'shout')).toMatchObject({ by: by.id, at: a.id });
      expect(by.activity).toMatchObject({ k: 'pointing', at: a.id });
      ev.push(...h.tick(HOLD_TICKS + 3 - n, holding()));
      expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'caught' });
      expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketFailed')).toBe(true);
      expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
      expect(phoneOf(ev, B)).toEqual([]);
      return;
    }
    throw new Error(`no bystander noticed in ${TRIALS} holds`);
  });
});

describe('D6: walk with the victim (SPEC §6.8, §11 #42)', () => {
  it('D6: the stick moves the thief and the hold survives walking with a moving victim', () => {
    const { h, a, v } = behind();
    const walk = { x: 0.6, y: 0 };
    const ev = h.tick(
      HOLD_TICKS + 3,
      new Map([
        [A, holdIn(true, walk)],
        [B, holdIn(false, walk)],
      ]),
    );
    expect(a.x - 19.3).toBeGreaterThan(1.5); // walked along, well past reach
    expect(v.x - 20).toBeGreaterThan(1.5);
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'complete' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(true);
    expect(tvOf(ev)).toEqual([]);
  });

  it('D6: walking off out of reach breaks it, nothing taken', () => {
    const { h, a } = behind();
    const ev = fullHold(h, { x: -0.6, y: 0 });
    expect(a.x).toBeLessThan(19.3);
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'cancelled' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(false);
  });

  it('D6: the main button stays PICKPOCKET through the walking hold', () => {
    const { h, a } = behind();
    h.tick(10, new Map([[A, holdIn(true, { x: 0.3, y: 0 })]]));
    expect(a.activity.k).toBe('holding');
    const ctx = { world: h.sim.world, character: a as Character, content: CONTENT };
    expect(pickpocketContext.available(ctx)).toBe(true);
  });
});

describe('D8: no glance while picking up a coin (SPEC §6.8, §6.10, §11 #41)', () => {
  const pickUp = (n: Character) => {
    n.npc.state = 'pickingUp';
    n.activity = { k: 'pickingUp', coin: 1, stage: 'look', until: 1_000_000 };
  };

  it('D8: an NPC picking up a coin never glances back, and its back is safe', () => {
    const { h, n, hold } = onNpc(true);
    pickUp(n);
    forceGlance(h.sim.world, hold.id); // a glance due right now
    const ev = fullHold(h);
    expect(tvOf(ev).some((e) => e.e === 'glanceWindup' || e.e === 'glanceLook')).toBe(false);
    expect(n.npc.glance).toBeNull();
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(true);
  });

  it('D8: its front arc still catches', () => {
    const { h, a, n } = onNpc();
    pickUp(n);
    n.facing = Math.PI;
    const ev = h.tick(2, holding());
    expect(tvOf(ev).find((e) => e.e === 'shout')).toMatchObject({ by: n.id, at: a.id });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketFailed')).toBe(true);
  });
});
