// C4 second report (TF8-fix-4; SPEC §6.6, §6.7, §7, §11 #47): one group per rule. C4b-1 while he serves
// another customer his glances at the others at his counter come every `servingGlanceIntervalMs` (3–5 s;
// suspicion still applies); C4b-2 while he is out he glances back at his stall every
// `awayGlanceIntervalMs` (first one interval after he leaves, wind-up then look, not scaled by
// suspicion) and a live grab at his stall when the look lands is a merchant catch; C4b-3 Ask about has
// no safe grab: no glance while he fetches, and from the turn back (rolled in `askAboutMs` after the
// ask) any grab at his stall in his front arc is caught at once, wherever he stands. C4c-ask-random
// (TF8-fix-5, §11 #48): the turn-back is rolled per ask in 0.9–3.4 s from the seeded RNG.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT, grabMs, item } from '../../../../content';
import type { Content } from '../../../../content/types';
import { guards } from '../../guards';
import { THEFT_HOOKS } from '../../stalls';
import type { Merchant, SimEvent } from '../../types';
import { glanceIntervalTicks, glanceToward, inFrontArc, merchants, seesThief } from '../index';
import {
  BAKERY,
  noRestock,
  phone,
  rig,
  tv,
  until,
  untilDialog,
  withLedger,
  type Rig,
} from './fixtures';
import { rngStream } from '@pcg/game-kit';

const mb = CONTENT.balance.merchants;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const def = CONTENT.layout.stalls[BAKERY]!;
/** Wind-up plus look: a glance's own length before the next interval starts. */
const GLANCE = ticks(mb.windupMs) + ticks(mb.lookMs);
/** The serving interval's range, ms (the away one is the same, SPEC §7). */
const [LO, HI] = mb.servingGlanceIntervalMs;

afterEach(() => {
  THEFT_HOOKS.ledger = null;
  vi.restoreAllMocks();
});

const bySpeed = (r: Rig, row: 'counter' | 'shelf') =>
  r
    .stall(BAKERY)
    .slots.filter((s) => s.row === row && s.item !== null)
    .sort((a, c) => grabMs(item(c.item!)) - grabMs(item(a.item!)) || a.slot - c.slot);

const caughtOf = (ev: readonly SimEvent[], p: string) =>
  phone(ev).filter((e) => e.player === p && e.e === 'holdEnd' && e.result === 'caught');

/** Player `i` sets the held bit and taps GRAB on `slot`; returns that step's and the next's events. */
function press(r: Rig, i: number, slot: number): SimEvent[] {
  r.hold(i, true);
  return [...r.step([{ k: 'grab', player: `p${i}`, stall: BAKERY, slot }]), ...r.step()];
}

/** Ticks at which merchant `m` started a glance (wind-up) over `n` steps. */
function windups(r: Rig, m: Merchant, n: number): number[] {
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const t = r.sim.world.tick;
    if (tv(r.step()).some((e) => e.e === 'glanceWindup' && e.by === m.id)) out.push(t);
  }
  return out;
}

const gaps = (xs: readonly number[]) => xs.slice(1).map((x, i) => x - xs[i]!);

describe('C4b-1: serving another customer, he glances every 3–5 s (SPEC §6.6, §7, §11 #47)', () => {
  /** p2 kept in his dialog (served for good), p1 browsing beside them, in his front arc. */
  function serving() {
    const r = rig(2);
    noRestock(r);
    r.browse(2, BAKERY, 0.5);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    r.pins.push(() => {
      const t = m.desk!.task;
      if (t.k === 'serve') t.until = 1e9; // no pick: the dialog stays open
    });
    r.browse(1, BAKERY, 0.62);
    return { r, m };
  }

  it('the serving interval is 3–5 s, about half the base', () => {
    expect(LO + HI).toBeLessThan((mb.glanceIntervalMs[0] + mb.glanceIntervalMs[1]) * 0.6);
    const rng = rngStream(3, 'x');
    for (let i = 0; i < 200; i++) {
      const t = glanceIntervalTicks(rng, mb, 1, ticks, mb.servingGlanceIntervalMs);
      expect(t).toBeGreaterThanOrEqual(ticks(LO));
      expect(t).toBeLessThanOrEqual(ticks(HI));
    }
  });

  it('while he serves p2 his glances at p1 come every 3–5 s (after the glance itself)', () => {
    const { r, m } = serving();
    const at = windups(r, m, 9 * (GLANCE + ticks(HI)));
    expect(at.length).toBeGreaterThan(7);
    for (const g of gaps(at)) {
      expect(g).toBeGreaterThanOrEqual(GLANCE + ticks(LO) - 1);
      expect(g).toBeLessThanOrEqual(GLANCE + ticks(HI) + 1);
    }
    // Aimed at p1 (a position, never an id), not the customer he serves.
    expect(m.desk!.task).toMatchObject({ k: 'serve', customer: r.player(2).id });
  });

  it('starting to serve brings a far-off base glance in to within 3–5 s', () => {
    const r = rig(2);
    noRestock(r);
    const m = r.merchant(BAKERY);
    r.pins.push(() => {
      const t = m.desk!.task;
      if (t.k === 'serve') t.until = 1e9;
    });
    // Base timer far off (its longest), set while nobody is at his counter.
    m.glance = null;
    m.nextGlanceAt = r.sim.world.tick + ticks(mb.glanceIntervalMs[1]);
    r.browse(2, BAKERY, 0.5);
    expect(m.desk!.task).toMatchObject({ k: 'serve', customer: r.player(2).id });
    const started = r.sim.world.tick;
    r.browse(1, BAKERY, 0.62);
    const at = windups(r, m, ticks(HI + 2000));
    expect(at.length).toBeGreaterThan(0);
    expect(at[0]! - started).toBeLessThanOrEqual(ticks(HI) + 1);
  });

  it('suspicion still doubles the serving rate', () => {
    const { r, m } = serving();
    const ctx = r.sim.context();
    r.pins.push(() => merchants.suspect(ctx, m.id, r.player(1).id)); // kept fresh: factor 2
    const at = windups(r, m, 10 * (GLANCE + ticks(HI / 2)));
    expect(at.length).toBeGreaterThan(8);
    for (const g of gaps(at).slice(1)) {
      expect(g).toBeGreaterThanOrEqual(GLANCE + ticks(LO / 2) - 2);
      expect(g).toBeLessThanOrEqual(GLANCE + ticks(LO) + 2);
    }
  });

  it('a serving glance landing on a grab still catches it', () => {
    const { r, m } = serving();
    withLedger();
    const sl = bySpeed(r, 'counter')[0]!;
    m.glance = null;
    m.nextGlanceAt = r.sim.world.tick + 3;
    const ev = press(r, 1, sl.slot);
    ev.push(...r.run(ticks(mb.windupMs) + 4));
    expect(tv(ev)).toContainEqual(expect.objectContaining({ e: 'glanceWindup', by: m.id }));
    expect(caughtOf(ev, 'p1')).toHaveLength(1);
  });
});

describe('C4b-2: out from behind the counter he glances back at his stall (SPEC §6.6, §7, §11 #47)', () => {
  /** A commotion step-out lasting `ms` once he is out. */
  const longOut = (ms: number): Content => ({
    ...CONTENT,
    balance: {
      ...CONTENT.balance,
      merchants: { ...mb, commotion: { ...mb.commotion, ms: [ms, ms] } },
    },
  });

  /** Sends the bakery merchant out on a commotion; steps until he has left his counter's space. */
  function sendOut(r: Rig): { m: Merchant; left: number; ev: SimEvent[] } {
    const m = r.merchant(BAKERY);
    noRestock(r);
    const to = { x: def.customer.x1 + 2, y: def.customer.y + 2 };
    merchants.callAway(r.sim.context(), m.id, to, 'commotion');
    const ev = until(r, () => m.spot === 'away', 600);
    return { m, left: r.sim.world.tick, ev };
  }

  it('first one interval after he leaves, then every 3–5 s, aimed at his stall', () => {
    const r = rig(1, longOut(20_000));
    const { m, left, ev } = sendOut(r);
    // No glance while he walks out along his own line (still behind the counter).
    expect(tv(ev).filter((e) => e.e === 'glanceWindup' && e.by === m.id)).toEqual([]);
    const at: number[] = [];
    for (let i = 0; i < ticks(18_000); i++) {
      const t = r.sim.world.tick;
      const es = tv(r.step());
      const w = es.find((e) => e.e === 'glanceWindup' && e.by === m.id);
      if (w) {
        at.push(t);
        const aim = { x: (def.customer.x0 + def.customer.x1) / 2, y: def.counterY };
        expect(w).toMatchObject({ toward: aim });
        expect(glanceToward(r.sim.world, m.id)).toEqual(aim);
      }
      const look = es.find((e) => e.e === 'glanceLook' && e.by === m.id);
      if (look) expect(t - at[at.length - 1]!).toBe(ticks(mb.windupMs));
    }
    expect(m.spot).toBe('away');
    expect(at[0]! - left).toBeGreaterThanOrEqual(ticks(mb.awayGlanceIntervalMs[0]) - 1);
    expect(at[0]! - left).toBeLessThanOrEqual(ticks(mb.awayGlanceIntervalMs[1]) + 1);
    expect(at.length).toBeGreaterThan(2);
    for (const g of gaps(at)) {
      expect(g).toBeGreaterThanOrEqual(GLANCE + ticks(LO) - 1);
      expect(g).toBeLessThanOrEqual(GLANCE + ticks(HI) + 1);
    }
  });

  it('suspicion does not change the glance-back interval', () => {
    const r = rig(1, longOut(30_000));
    r.browse(1, BAKERY, 0.5);
    const { m } = sendOut(r);
    // Full suspicion, set directly: `suspect` also pulls his next glance in, which only happens at his
    // counter in play.
    const until = 1e9;
    r.pins.push(() => void (m.suspicion = [{ of: r.player(1).id, until }]));
    const at = windups(r, m, ticks(26_000));
    expect(at.length).toBeGreaterThan(2);
    for (const g of gaps(at)) expect(g).toBeGreaterThanOrEqual(GLANCE + ticks(LO) - 1);
  });

  it('a live grab at his stall when the look lands is a merchant catch (shout, alert)', () => {
    for (const row of ['counter', 'shelf'] as const) {
      const r = rig(1, longOut(20_000));
      withLedger();
      const alert = vi.spyOn(guards, 'raiseAlert');
      r.browse(1, BAKERY, 0.1);
      const { m } = sendOut(r);
      const p = r.player(1);
      expect(inFrontArc(m, p.x, p.y, mb.frontArcDeg), row).toBe(false); // not a catch by sight
      const sl = bySpeed(r, row)[0]!;
      m.glance = null;
      m.nextGlanceAt = r.sim.world.tick + 3;
      const ev = press(r, 1, sl.slot);
      expect(phone(ev), row).toContainEqual(
        expect.objectContaining({ player: 'p1', e: 'holdStart' }),
      );
      ev.push(...r.run(ticks(mb.windupMs) + 4));
      expect(tv(ev), row).toContainEqual(expect.objectContaining({ e: 'glanceLook', by: m.id }));
      expect(caughtOf(ev, 'p1'), row).toHaveLength(1);
      expect(tv(ev), row).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: p.id });
      expect(alert, row).toHaveBeenCalledWith(expect.anything(), p.id, 'upper', 'merchantCall');
      expect(sl.item, row).toBe(sl.stocked);
      vi.restoreAllMocks();
    }
  });

  it('a release during the wind-up is safe', () => {
    const r = rig(1, longOut(20_000));
    r.browse(1, BAKERY, 0.1);
    const { m } = sendOut(r);
    const sl = bySpeed(r, 'counter')[0]!;
    m.glance = null;
    m.nextGlanceAt = r.sim.world.tick + 3;
    const ev = press(r, 1, sl.slot);
    ev.push(...until(r, () => m.glance?.stage === 'windup', 30));
    r.hold(1, false);
    ev.push(...r.run(ticks(mb.windupMs) + ticks(mb.lookMs) + 2));
    expect(tv(ev)).toContainEqual(expect.objectContaining({ e: 'glanceLook', by: m.id }));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(tv(ev).filter((e) => e.e === 'shout')).toEqual([]);
  });
});

describe('C4b-3: Ask about has no safe grab; caught from the turn back (SPEC §6.6, §6.7, §11 #47)', () => {
  /**
   * p1 asks about a shelf item (p2 browsing beside); returns the ask's tick. The rolled turn-back
   * (C4c-ask-random below) is pinned to the range's maximum, 3 s, so these rules run on a known time.
   */
  function asked(players = 2) {
    const r = rig(players);
    noRestock(r);
    withLedger();
    r.browse(1, BAKERY, 0.45);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    if (players > 1) r.browse(2, BAKERY, 0.6);
    const shelf = bySpeed(r, 'shelf')[0]!;
    const at = r.sim.world.tick;
    r.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot: shelf.slot }]);
    const t = m.desk!.task;
    expect(t).toMatchObject({ k: 'fetch', phase: 'get', customer: r.player(1).id });
    const until = (t as { until?: number }).until!;
    expect(until).toBeGreaterThanOrEqual(at + ticks(mb.askAboutMs[0]));
    expect(until).toBeLessThanOrEqual(at + ticks(mb.askAboutMs[1]));
    (t as { until?: number }).until = at + ticks(mb.askAboutMs[1]);
    return { r, m, at, turn: at + ticks(mb.askAboutMs[1]) };
  }

  it('no glance while he fetches, even when one is due: only the warning before he turns', () => {
    const { r, m, turn } = asked();
    const ev: SimEvent[] = [];
    while (r.sim.world.tick < turn - 1) {
      m.nextGlanceAt = r.sim.world.tick; // always due
      ev.push(...r.step());
    }
    expect(m.desk!.task).toMatchObject({ k: 'fetch', phase: 'get' });
    const his = tv(ev).filter((e) => /^glance/.test(e.e) && (e as { by?: number }).by === m.id);
    expect(his.map((e) => e.e)).toEqual(['glanceWindup']); // the last 1200 ms (§11 #51)
    expect(r.sim.world.tick - (turn - ticks(mb.windupMs))).toBeLessThan(ticks(mb.windupMs));
    expect(m.desk!.turn).toMatchObject({ until: turn });
  });

  it('a quick grab done before he turns back is kept, by the asker or anyone', () => {
    const { r } = asked();
    const quick = bySpeed(r, 'counter').reverse();
    const ev = press(r, 1, quick[0]!.slot);
    ev.push(...press(r, 2, quick[1]!.slot));
    ev.push(...r.run(ticks(grabMs(item(quick[1]!.item ?? quick[0]!.item!))) + 4));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    expect(caughtOf(ev, 'p2')).toEqual([]);
    for (const p of ['p1', 'p2'])
      expect(phone(ev)).toContainEqual(expect.objectContaining({ player: p, e: 'grabbed' }));
  });

  it('every grab still live at the turn back is caught on that step, at the shelf, asker or not', () => {
    const { r, m, turn } = asked();
    const [s1, s2] = bySpeed(r, 'counter');
    // Both start late in the fetch, so they are still running when he turns.
    until(r, () => r.sim.world.tick >= turn - ticks(300), 400);
    const ev = press(r, 1, s1!.slot);
    ev.push(...press(r, 2, s2!.slot));
    expect(caughtOf(ev, 'p1')).toEqual([]);
    let caughtAt = -1;
    let y = 0;
    for (let i = 0; i < ticks(LO / 2) && caughtAt < 0; i++) {
      const t = r.sim.world.tick;
      const e = r.step();
      ev.push(...e);
      if (caughtOf(e, 'p1').length > 0) {
        caughtAt = t;
        y = m.y;
      }
    }
    expect(caughtAt).toBe(turn); // the step he turns back
    expect(y).toBeCloseTo(def.merchantShelfY, 1); // not back at the counter: wherever he stands
    expect(caughtOf(ev, 'p2')).toHaveLength(1);
    expect(tv(ev).filter((e) => /^glance/.test(e.e) && (e as { by?: number }).by === m.id)).toEqual(
      [],
    );
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: r.player(1).id });
    expect(s1!.item).toBe(s1!.stocked);
    expect(s2!.item).toBe(s2!.stocked);
  });

  it('from the turn back he sees everyone in his front arc: no grab starts (E2, §11 #49)', () => {
    const { r, m, turn } = asked();
    const sees = (i: number) => seesThief(r.sim.world, m, r.player(i).id, CONTENT);
    until(r, () => r.sim.world.tick >= turn, 400);
    expect([sees(1), sees(2)]).toEqual([false, false]);
    r.step();
    expect(m.desk!.task).toMatchObject({ k: 'fetch', phase: 'bring' });
    expect([sees(1), sees(2)]).toEqual([true, true]);
  });

  it('the item is still shown after the turn back (pinned to 3 s after the ask)', () => {
    const { r, m, at } = asked(1);
    until(r, () => m.desk!.task.k === 'show', ticks(HI));
    expect(m.desk!.task.k).toBe('show');
    expect(r.sim.world.tick - at).toBeGreaterThanOrEqual(ticks(mb.askAboutMs[1]));
    expect(r.sim.world.tick - at).toBeLessThanOrEqual(ticks(mb.askAboutMs[1] + 1000));
    expect(m.desk!.safeHold ?? null).toBeNull(); // retired: never set
  });
});

describe('C4c-ask-random: the Ask about turn-back is rolled per ask (SPEC §6.6, §7, §11 #48)', () => {
  /** p1 asks about a shelf item in a fresh round of `seed`; the rolled turn-back, ms. */
  function roll(seed: number): number {
    const r = rig(1, CONTENT, seed);
    noRestock(r);
    withLedger();
    r.browse(1, BAKERY, 0.45);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    const shelf = bySpeed(r, 'shelf')[0]!;
    const at = r.sim.world.tick;
    r.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot: shelf.slot }]);
    const t = m.desk!.task as { k: string; until?: number };
    expect(t.k).toBe('fetch');
    return (t.until! - at) * (1000 / 60);
  }
  const seeds = Array.from({ length: 24 }, (_, i) => i + 1);

  it('every roll lies in askAboutMs (0.9–3.4 s) and they spread over it', () => {
    const all = seeds.map(roll);
    for (const ms of all) {
      expect(ms).toBeGreaterThanOrEqual(mb.askAboutMs[0] - 1000 / 60);
      expect(ms).toBeLessThanOrEqual(mb.askAboutMs[1] + 1000 / 60);
    }
    expect(new Set(all.map((ms) => Math.round(ms))).size).toBeGreaterThan(all.length / 2);
    expect(Math.min(...all)).toBeLessThan(1250);
    expect(Math.max(...all)).toBeGreaterThan(2250);
  });

  it('the same seed gives the same turn-back (deterministic); seeds differ', () => {
    const a = seeds.slice(0, 6).map(roll);
    expect(seeds.slice(0, 6).map(roll)).toEqual(a);
    expect(new Set(a).size).toBeGreaterThan(1);
  });
});
