// C4 redesign of the merchant (TF8-fix-2; SPEC §6.6, §6.7, §7, §11 #39, #43): one test group per
// decision. D1 a grab he faces (front arc) or by the customer he attends is caught at once, no glance;
// D2 while he serves another customer, counter and back shelf are open to the others and the catch comes
// on the first step after that service ends; D3 a catch by sight still shouts, calls the guard, and the
// chase can be escaped; D13 Ask about's one safe grab (only the asker's), the commotion step-out (chance,
// radius), the walk out round the counter end (never through it) and restock trips (≤ 4 s, shelf open);
// D14 the NPC call-away stays and back-shelf values are unchanged.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT, grabMs, item } from '../../../../content';
import type { Content, Vec2 } from '../../../../content/types';
import { roundStart } from '../../__tests__/helpers';
import { guards } from '../../guards';
import { holds } from '../../holds';
import { stalls, THEFT_HOOKS } from '../../stalls';
import { SIM_HZ, type Merchant, type SimEvent } from '../../types';
import { createSim } from '../../world';
import { crossesCounter, inFrontArc, merchants, MERCHANT_TUNING, servingOther } from '../index';
import {
  BAKERY,
  noGlances,
  noRestock,
  npcAt,
  phone,
  rig,
  tv,
  until,
  untilDialog,
  withLedger,
  type Rig,
} from './fixtures';

const b = CONTENT.balance;
const mb = b.merchants;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const def = CONTENT.layout.stalls[BAKERY]!;

afterEach(() => {
  THEFT_HOOKS.ledger = null;
  vi.restoreAllMocks();
});

const counterSlots = (r: Rig) =>
  r
    .stall(BAKERY)
    .slots.filter((s) => s.row === 'counter' && s.item !== null)
    .sort((a, c) => grabMs(item(c.item!)) - grabMs(item(a.item!)) || a.slot - c.slot);
const shelfSlot = (r: Rig) =>
  r
    .stall(BAKERY)
    .slots.filter((s) => s.row === 'shelf' && s.item !== null)
    .sort((a, c) => grabMs(item(c.item!)) - grabMs(item(a.item!)) || a.slot - c.slot)[0]!;

/** Player `i` sets the held bit and taps GRAB on `slot`; returns that step's and the next's events. */
function press(r: Rig, i: number, slot: number): SimEvent[] {
  r.hold(i, true);
  return [...r.step([{ k: 'grab', player: `p${i}`, stall: BAKERY, slot }]), ...r.step()];
}

/** Keeps the bakery merchant standing behind his counter, waiting (everyone at it already served). */
function waiting(r: Rig): Merchant {
  const m = r.merchant(BAKERY);
  noRestock(r);
  r.pins.push(() => {
    const dk = m.desk!;
    dk.served = [...dk.queue];
    if (dk.task.k !== 'wait' && m.shouting === null) dk.task = { k: 'wait', until: 1e9 };
  });
  r.run(3);
  return m;
}

/** Positions the merchant walks through, step by step, until `done`. */
function track(r: Rig, m: Merchant, done: () => boolean, max = 3000): Vec2[] {
  const out: Vec2[] = [{ x: m.x, y: m.y }];
  for (let i = 0; i < max && !done(); i++) {
    r.step();
    out.push({ x: m.x, y: m.y });
  }
  return out;
}

const neverThroughCounter = (path: readonly Vec2[]) => {
  for (let i = 1; i < path.length; i++)
    expect(crossesCounter(def, path[i - 1]!, path[i]!), `step ${i}`).toBe(false);
};

const caughtOf = (ev: readonly SimEvent[], p: string) =>
  phone(ev).filter((e) => e.player === p && e.e === 'holdEnd' && e.result === 'caught');

describe('D1: a grab he faces is caught at once, no glance (SPEC §6.6, §11 #39)', () => {
  it('a front-arc grab is caught on the step it starts: no wind-up, shout, alert', () => {
    const r = rig(1);
    noGlances(r);
    const alert = vi.spyOn(guards, 'raiseAlert');
    r.browse(1, BAKERY, 0.5);
    const m = waiting(r);
    expect(inFrontArc(m, r.player(1).x, r.player(1).y, mb.frontArcDeg)).toBe(true);
    const ev = press(r, 1, counterSlots(r)[0]!.slot);
    expect(phone(ev)).toContainEqual(expect.objectContaining({ player: 'p1', e: 'holdStart' }));
    expect(caughtOf(ev, 'p1')).toHaveLength(1);
    expect(tv(ev).filter((e) => e.e === 'glanceWindup' || e.e === 'glanceLook')).toEqual([]);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: r.player(1).id });
    expect(alert).toHaveBeenCalledWith(expect.anything(), r.player(1).id, 'upper', 'merchantCall');
  });

  it('the customer he is walking over to serve is caught even before he faces them', () => {
    const r = rig(1);
    noGlances(r);
    noRestock(r);
    const m = r.merchant(BAKERY);
    r.browse(1, BAKERY, 0.97);
    until(r, () => m.desk!.task.k === 'serve' && Math.abs(m.vx) > 0, 60);
    const t = m.desk!.task;
    expect(t).toMatchObject({ k: 'serve', customer: r.player(1).id, arrived: false });
    const ev = press(r, 1, counterSlots(r)[0]!.slot);
    expect(caughtOf(ev, 'p1')).toHaveLength(1);
    expect(tv(ev).filter((e) => e.e === 'glanceWindup')).toEqual([]);
  });

  it('outside his arc and not his customer: no catch without a glance', () => {
    const r = rig(1);
    noGlances(r);
    withLedger();
    r.browse(1, BAKERY, 1);
    const m = waiting(r);
    m.x = def.customer.x0; // standing at the far end of his counter, facing the lane
    const p = r.player(1);
    expect(inFrontArc(m, p.x, p.y, mb.frontArcDeg)).toBe(false);
    const sl = counterSlots(r)[0]!;
    const ev = press(r, 1, sl.slot);
    ev.push(...r.run(ticks(grabMs(item(sl.item!))) + 2));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(phone(ev)).toContainEqual(expect.objectContaining({ e: 'holdEnd', result: 'complete' }));
  });
});

describe('D2: serving another customer opens counter and shelf (SPEC §6.6, §6.7, §11 #39)', () => {
  /** p2 in the merchant's dialog at the middle of the counter, p1 browsing beside them. */
  function busy() {
    const r = rig(2);
    noGlances(r);
    noRestock(r);
    withLedger();
    r.browse(2, BAKERY, 0.5);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    r.browse(1, BAKERY, 0.62);
    const p1 = r.player(1);
    expect(inFrontArc(m, p1.x, p1.y, mb.frontArcDeg)).toBe(true);
    expect(servingOther(m, p1.id)).toBe(true);
    return { r, m, p1 };
  }

  it('a counter grab beside the served customer completes', () => {
    const { r } = busy();
    const sl = counterSlots(r)[0]!;
    const ev = press(r, 1, sl.slot);
    ev.push(...r.run(ticks(grabMs(item(sl.item!))) + 2));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(sl.item).toBeNull();
    expect(phone(ev)).toContainEqual(expect.objectContaining({ player: 'p1', e: 'grabbed' }));
  });

  it('the back shelf is open to the others (not the served customer), +500 ms', () => {
    const { r, m, p1 } = busy();
    const w = r.sim.world;
    expect(merchants.shelfOpenFor!(w, m, p1.id)).toBe(true);
    expect(merchants.shelfOpenFor!(w, m, r.player(2).id)).toBe(false);
    const view = (i: number) => stalls.view(w, BAKERY, r.player(i).id, CONTENT).shelf;
    expect(view(1).some((t) => t.state === 'free')).toBe(true);
    expect(view(2).every((t) => t.state === 'outOfReach')).toBe(true);
    // The hold machine asks `shelfOpenFor` (TF14-fix-3; stand-in here for its `isAway` fallback).
    vi.spyOn(merchants, 'isAway').mockImplementation((mm) => merchants.shelfOpenFor!(w, mm, p1.id));
    const sl = shelfSlot(r);
    const ev = press(r, 1, sl.slot);
    expect(phone(ev)).toContainEqual(
      expect.objectContaining({
        player: 'p1',
        e: 'holdStart',
        durationMs: grabMs(item(sl.item!), true),
      }),
    );
    ev.push(...r.run(ticks(grabMs(item(sl.item!), true)) + 2));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(phone(ev)).toContainEqual(expect.objectContaining({ player: 'p1', e: 'grabbed' }));
  });

  it('caught on the first step after the service ends (nod included), counter or shelf', () => {
    for (const row of ['counter', 'shelf'] as const) {
      const { r, m, p1 } = busy();
      const w = r.sim.world;
      vi.spyOn(merchants, 'isAway').mockImplementation((mm) =>
        merchants.shelfOpenFor!(w, mm, p1.id),
      );
      const sl = row === 'shelf' ? shelfSlot(r) : counterSlots(r)[0]!;
      const ev = press(r, 1, sl.slot);
      expect(phone(ev)).toContainEqual(expect.objectContaining({ player: 'p1', e: 'holdStart' }));
      // p2 answers "Just browsing": the nod still serves p2, so p1's grab runs on.
      ev.push(...r.step([{ k: 'dialog', player: 'p2', pick: 'browsing' }]));
      expect(m.desk!.task.k).toBe('nod');
      let ended = -1;
      for (let i = 0; i < ticks(mb.nodMs) + 5 && caughtOf(ev, 'p1').length === 0; i++) {
        const was = m.desk!.task.k;
        const e = r.step();
        ev.push(...e);
        if (was === 'nod' && m.desk!.task.k !== 'nod') ended = i;
        if (caughtOf(e, 'p1').length > 0) expect(ended, row).toBe(i); // the same step
      }
      expect(caughtOf(ev, 'p1'), row).toHaveLength(1);
      expect(sl.item, row).toBe(sl.stocked);
      expect(
        tv(ev).filter((e) => e.e === 'glanceWindup'),
        row,
      ).toEqual([]);
      vi.restoreAllMocks();
    }
  });

  it('his random glances still happen meanwhile and a look still catches (user-confirmed)', () => {
    const { r, m } = busy();
    const sl = counterSlots(r)[0]!;
    press(r, 1, sl.slot);
    m.nextGlanceAt = r.sim.world.tick;
    const ev = r.run(ticks(mb.windupMs) + 2);
    expect(tv(ev)).toContainEqual(expect.objectContaining({ e: 'glanceWindup', by: m.id }));
    expect(caughtOf(ev, 'p1')).toHaveLength(1);
  });
});

describe('D3: a catch by sight is a full catch (SPEC §6.6, §6.12, §11 #39)', () => {
  it('shout and guard alert; out of sight long enough, the chase is escaped', () => {
    const r = rig(1);
    noGlances(r);
    r.run(5); // the round's guard is on patrol
    r.browse(1, BAKERY, 0.5);
    const m = waiting(r);
    const thief = r.player(1);
    const ev = press(r, 1, counterSlots(r)[0]!.slot);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: thief.id });
    expect(m.pose).toBe('point');
    const chasing = () =>
      r.sim.world.guards.filter((g) => g.mode.k === 'chase' && g.mode.thief === thief.id);
    expect(chasing().length).toBeGreaterThan(0);
    // The thief slips away behind the middle row of stalls, out of every guard's sight.
    r.hold(1, false);
    thief.x = 5;
    thief.y = 33;
    const after = r.run(ticks(b.guards.escapeMs) + 30);
    expect(tv(after)).toContainEqual(expect.objectContaining({ e: 'guardGiveUp' }));
    expect(chasing()).toEqual([]);
    expect(tv(after).filter((e) => e.e === 'caught')).toEqual([]);
  });
});

describe('D13: Ask about, commotion, round the counter end, restock (SPEC §6.6, §6.7, §11 #43)', () => {
  it('Ask about: a ~3 s shelf trip; the asker’s one counter grab started meanwhile is safe, nobody else’s', () => {
    const r = rig(2);
    noGlances(r);
    noRestock(r);
    withLedger();
    r.browse(1, BAKERY, 0.45);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    r.browse(2, BAKERY, 0.6);
    const [s1, s2] = counterSlots(r);
    const shelf = shelfSlot(r);
    const asked = r.sim.world.tick;
    r.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot: shelf.slot }]);
    expect(m.desk!.task).toMatchObject({ k: 'fetch', phase: 'get', safeFor: r.player(1).id });
    // At the shelf, back turned, he glances; both start a grab during the wind-up. The look catches
    // p2's, never the asker's (safe from his sight and his glance alike).
    until(r, () => m.desk!.task.k === 'fetch' && m.spot === 'shelf' && m.vy === 0, 120);
    expect(m.desk!.task).toMatchObject({ k: 'fetch', phase: 'get' });
    m.nextGlanceAt = r.sim.world.tick;
    const ev = r.step();
    expect(tv(ev)).toContainEqual(expect.objectContaining({ e: 'glanceWindup', by: m.id }));
    r.hold(1, true);
    r.hold(2, true);
    ev.push(
      ...r.step([
        { k: 'grab', player: 'p1', stall: BAKERY, slot: s1!.slot },
        { k: 'grab', player: 'p2', stall: BAKERY, slot: s2!.slot },
      ]),
    );
    ev.push(...r.step());
    expect(m.desk!.safeHold).not.toBeNull();
    expect(m.desk!.task).toMatchObject({ safeFor: null });
    ev.push(...r.run(ticks(mb.windupMs) + 2));
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: r.player(2).id });
    expect(caughtOf(ev, 'p2')).toHaveLength(1);
    ev.push(...r.run(ticks(grabMs(item(s1!.item!)))));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(phone(ev)).toContainEqual(expect.objectContaining({ player: 'p1', e: 'grabbed' }));
    expect(asked).toBeGreaterThan(0);
  });

  it('Ask about: back at the counter after ~3 s; the safe grab survives his return, a second is caught', () => {
    const r = rig(1);
    noGlances(r);
    noRestock(r);
    withLedger();
    r.browse(1, BAKERY, 0.5);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    const [s1, s2] = counterSlots(r);
    const asked = r.sim.world.tick;
    r.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot: shelfSlot(r).slot }]);
    const t = m.desk!.task as { until?: number };
    // The grab starts late in the trip, so it is still running when he faces the asker again.
    until(r, () => r.sim.world.tick >= t.until! - ticks(700), 400);
    const ev = press(r, 1, s1!.slot);
    expect(m.desk!.safeHold).not.toBeNull();
    for (let i = 0; i < ticks(3000) && m.desk!.task.k !== 'show'; i++) ev.push(...r.step());
    expect(m.desk!.task.k).toBe('show');
    expect(Math.abs(r.sim.world.tick - asked - ticks(mb.askAboutMs))).toBeLessThanOrEqual(
      ticks(250),
    );
    expect(holds.activeFor(r.sim.world, r.player(1).id)).not.toBeNull(); // still grabbing, faced
    ev.push(...r.run(ticks(grabMs(item(s1!.item!)))));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(phone(ev)).toContainEqual(expect.objectContaining({ player: 'p1', e: 'grabbed' }));
    // One safe grab only: a second one while he shows the item is caught at once.
    r.hold(1, false);
    r.step();
    expect(m.desk!.task.k).toBe('show');
    const again = press(r, 1, s2!.slot);
    expect(caughtOf(again, 'p1')).toHaveLength(1);
  });

  const withCommotion = (
    patch: Partial<Content['balance']['merchants']['commotion']>,
  ): Content => ({
    ...CONTENT,
    balance: {
      ...CONTENT.balance,
      merchants: { ...mb, commotion: { ...mb.commotion, ...patch } },
    },
  });

  /** An NPC (character 1) shouts THIEF! at (x, y) for a while. */
  function shoutAt(r: Rig, x: number, y: number): void {
    const c = r.player(1);
    c.control = { k: 'npc' };
    c.side = null;
    c.x = x;
    c.y = y;
    c.activity = { k: 'pointing', at: 999, until: r.sim.world.tick + ticks(2500) };
  }

  it('commotion: he steps out round the counter end and looks, by chance per event, only within the radius', () => {
    const near = { x: def.customer.x1 + 2, y: def.customer.y + 2 };
    // Chance 1: out he goes, round the end, looking toward the shout; the shelf is open meanwhile.
    {
      const r = rig(1, withCommotion({ chance: 1 }));
      const m = r.merchant(BAKERY);
      noRestock(r);
      shoutAt(r, near.x, near.y);
      r.step();
      expect(m.desk!.task).toMatchObject({ k: 'away', reason: 'commotion' });
      const path = track(r, m, () => m.desk!.task.k !== 'away');
      neverThroughCounter(path);
      expect(path.some((p) => p.y > def.counterY)).toBe(true); // he did come out front
    }
    {
      const r = rig(1, withCommotion({ chance: 1 }));
      const m = r.merchant(BAKERY);
      noRestock(r);
      shoutAt(r, near.x, near.y);
      until(r, () => m.desk!.task.k === 'away' && m.desk!.task.waiting, 600);
      expect(m.spot).toBe('away');
      expect(merchants.shelfOpenFor!(r.sim.world, m, 1)).toBe(true);
      const look = Math.atan2(near.y - m.y, near.x - m.x);
      expect(
        Math.abs(Math.atan2(Math.sin(m.facing - look), Math.cos(m.facing - look))),
      ).toBeLessThan(1e-6);
      const t = m.desk!.task as { until: number };
      const out = t.until - r.sim.world.tick;
      expect(out).toBeGreaterThanOrEqual(ticks(mb.commotion.ms[0]) - 1);
      expect(out).toBeLessThanOrEqual(ticks(mb.commotion.ms[1]) + 1);
    }
    // Chance 0: he stays; beyond the radius: he stays even at chance 1.
    for (const [chance, at] of [
      [0, near],
      [1, { x: def.customer.x1 + mb.commotion.radius + 1, y: def.customer.y }],
    ] as const) {
      const r = rig(1, withCommotion({ chance }));
      noRestock(r);
      shoutAt(r, at.x, at.y);
      r.run(30);
      expect(r.merchant(BAKERY).desk!.task.k).not.toBe('away');
    }
    // The default 70%: over many shouts, about that share steps out (one roll per event).
    const r = rig(1);
    const m = r.merchant(BAKERY);
    noRestock(r);
    let out = 0;
    const n = 60;
    for (let i = 0; i < n; i++) {
      m.desk!.task = { k: 'wait', until: 1e9 };
      m.spot = 'counter';
      shoutAt(r, near.x, near.y);
      r.step();
      if ((m.desk!.task.k as string) === 'away') out++;
      r.player(1).activity = { k: 'free' };
      r.step();
    }
    expect(out / n).toBeGreaterThan(mb.commotion.chance - 0.2);
    expect(out / n).toBeLessThan(mb.commotion.chance + 0.2);
  });

  it('a catch near his stall is a commotion too; his own catch is not', () => {
    const r = rig(2, withCommotion({ chance: 1 }));
    noRestock(r);
    noRestock(r, BAKERY + 1);
    const c = r.player(2);
    c.x = def.customer.x1 + 1;
    c.y = def.customer.y + 1;
    c.activity = { k: 'caught', until: r.sim.world.tick + ticks(2000) };
    r.step();
    expect(r.merchant(BAKERY).desk!.task).toMatchObject({ k: 'away', reason: 'commotion' });
    // A merchant shouting at his own thief does not step out for it.
    const own = rig(1, withCommotion({ chance: 1 }));
    noGlances(own);
    own.browse(1, BAKERY, 0.5);
    const m = waiting(own);
    press(own, 1, counterSlots(own)[0]!.slot);
    expect(m.shouting).not.toBeNull();
    own.run(3);
    expect(m.desk!.task.k).not.toBe('away');
  });

  it('every walk out (commotion, NPC call, restock) goes round the counter end, never through it', () => {
    for (const at of [0.02, 0.5, 0.98]) {
      for (const reason of ['commotion', 'npc', 'restock'] as const) {
        const r = rig(0, withCommotion({ chance: 1 }));
        const m = r.merchant(BAKERY);
        noRestock(r);
        m.x = def.customer.x0 + (def.customer.x1 - def.customer.x0) * at;
        const to = {
          x: def.customer.x0 + (def.customer.x1 - def.customer.x0) * (1 - at),
          y: def.customer.y + 1,
        };
        merchants.callAway(r.sim.context(), m.id, to, reason);
        const path = track(r, m, () => m.desk!.task.k !== 'away');
        expect(m.desk!.task.k, `${reason} ${at}`).not.toBe('away');
        neverThroughCounter(path);
        expect(m.y).toBeCloseTo(def.merchantCounterY, 1);
      }
    }
  });

  it('a crowded round: no merchant step ever crosses a counter (TF8-fix-3)', () => {
    // The e2e that flagged a crossing (tf8-merchants restock) interpolated between sparse samples
    // round a corner; here every step of every merchant is checked, with NPCs crowding the counters
    // and shooed about as that e2e does (calls away and restock trips both happen).
    const trips = new Set<string>();
    for (const shoo of [false, true]) {
      const sim = createSim(roundStart(5, 4, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
      const prev = new Map<number, Vec2>();
      for (let t = 0; t < 3 * 60 * SIM_HZ; t++) {
        sim.step();
        if (shoo && t % 90 === 0)
          for (const d of CONTENT.layout.stalls) {
            const x = (d.customer.x0 + d.customer.x1) / 2;
            for (const c of sim.world.characters) {
              if (c.control.k !== 'npc' || Math.hypot(c.x - x, c.y - d.customer.y) > 4) continue;
              c.y += c.y > d.customer.y ? 4 : -4;
            }
          }
        for (const m of sim.world.merchants) {
          const task = m.desk?.task;
          if (task?.k === 'away') trips.add(task.reason);
          const p = prev.get(m.id);
          const d = CONTENT.layout.stalls[m.stall]!;
          if (p) expect(crossesCounter(d, p, m), `stall ${m.stall} tick ${t}`).toBe(false);
          prev.set(m.id, { x: m.x, y: m.y });
        }
      }
    }
    expect([...trips].sort()).toEqual(['npc', 'restock']);
  }, 60_000);

  it('restock trips: every 45–75 s when free, ≤ 4 s out of view, the shelf open meanwhile', () => {
    const r = rig(1);
    const m = r.merchant(BAKERY);
    const w = r.sim.world;
    const dk = m.desk!;
    expect(dk.restockAt! - w.tick).toBeGreaterThanOrEqual(ticks(mb.restock.intervalMs[0]) - 2);
    expect(dk.restockAt! - w.tick).toBeLessThanOrEqual(ticks(mb.restock.intervalMs[1]) + 2);
    dk.restockAt = w.tick;
    r.step();
    expect(dk.task).toMatchObject({ k: 'away', reason: 'restock' });
    let outTicks = 0;
    const path = track(r, m, () => {
      if (m.spot === 'away') {
        outTicks++;
        expect(merchants.shelfOpenFor!(w, m, r.player(1).id)).toBe(true);
        expect(
          stalls.view(w, BAKERY, r.player(1).id, CONTENT).shelf.some((t) => t.state === 'free'),
        ).toBe(true);
      }
      return dk.task.k !== 'away';
    });
    neverThroughCounter(path);
    expect(outTicks).toBeGreaterThan(ticks(1000));
    expect(outTicks).toBeLessThanOrEqual(ticks(mb.restock.maxMs));
    // Behind the stall, back to the lane: nobody at the counter is in his front arc there.
    expect(Math.min(...path.map((p) => p.y))).toBeLessThan(def.merchantShelfY);
    const next = dk.restockAt! - w.tick;
    expect(next).toBeGreaterThanOrEqual(ticks(mb.restock.intervalMs[0]) - 2);
    expect(next).toBeLessThanOrEqual(ticks(mb.restock.intervalMs[1]) + 2);
  });

  it('no restock trip while he serves someone: it waits until he is free', () => {
    const r = rig(1);
    noGlances(r);
    const m = r.merchant(BAKERY);
    npcAt(r, 1, BAKERY, 0.5);
    r.step();
    m.desk!.restockAt = r.sim.world.tick;
    const kinds: string[] = [];
    for (let i = 0; i < ticks(20_000) && m.desk!.task.k !== 'away'; i++) {
      r.step();
      kinds.push(m.desk!.task.k);
    }
    expect(kinds).toContain('serve');
    expect(m.desk!.task).toMatchObject({ k: 'away' });
    const k = m.desk!.task as { reason: string };
    if (k.reason === 'restock') {
      // He only left once the NPC was served (nod done).
      expect(m.desk!.served).toContain(r.player(1).id);
    }
  });
});

describe('D14: the NPC call-away stays; back-shelf values unchanged (SPEC §6.6, §7, §11 #43)', () => {
  it('about 20% of NPC visits call him out; the reach penalty is still +500 ms', () => {
    expect(MERCHANT_TUNING.npcCallChance).toBe(0.2);
    expect(b.grab.reachPenaltyMs).toBe(500);
    const r = rig(1);
    const m = r.merchant(BAKERY);
    noRestock(r);
    merchants.callAway(r.sim.context(), m.id, { x: m.x, y: def.customer.y - 0.3 }, 'npc');
    until(r, () => m.spot === 'away', 600);
    expect(merchants.isAway(m)).toBe(true);
  });
});
