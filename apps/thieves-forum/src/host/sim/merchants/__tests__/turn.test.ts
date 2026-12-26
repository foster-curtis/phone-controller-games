// C5 follow-up (TF8-fix-7; SPEC §6.6, §6.11, §11 #51, #52), one group per decision. F1 before his own move
// lets a merchant see a customer at his counter he didn't see, he warns for the glance's wind-up: every row
// of the §6.6 table, plus a seeded crowded round where no unseen customer is ever seen unannounced. F2 a due
// restock trip waits until nobody, player or shopper, is at his counter. F4 the warning is the same for a
// shopper and a player, stealing or not, and never points at a character.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import type { Content } from '../../../../content/types';
import { roundStart } from '../../__tests__/helpers';
import { holds } from '../../holds';
import { stalls, THEFT_HOOKS } from '../../stalls';
import type { EntityId, Merchant, SimEvent } from '../../types';
import { createSim } from '../../world';
import { endService, inFrontArc, inSight, merchants, type MerchantTask } from '../index';
import {
  BAKERY,
  noGlances,
  noRestock,
  npcAt,
  phone,
  rig,
  startUnseen,
  tv,
  until,
  untilDialog,
  waiting,
  WARNING,
  withLedger,
  type Rig,
} from './fixtures';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const b = CONTENT.balance;
const mb = b.merchants;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const def = CONTENT.layout.stalls[BAKERY]!;
const MIDDLE = { x: (def.customer.x0 + def.customer.x1) / 2, y: def.counterY };
const BACK = -Math.PI / 2;
const FRONT = Math.PI / 2;

afterEach(() => {
  THEFT_HOOKS.ledger = null;
  vi.restoreAllMocks();
});

const sees = (r: Rig, m: Merchant, i: number) =>
  merchants.seesThief!(r.sim.world, m, r.player(i).id, CONTENT);
const caught = (ev: readonly SimEvent[], i: number) =>
  phone(ev).some((e) => e.player === `p${i}` && e.e === 'holdEnd' && e.result === 'caught');
const his = (ev: readonly SimEvent[], m: Merchant) =>
  tv(ev).filter((e) => 'by' in e && e.by === m.id && /^glance|^shout$/.test(e.e));

/** Starts a grab by `i` that stays live for `ms` (the rows are about when he sees it, not its time). */
function longGrab(r: Rig, i: number, ms = 60_000, row: 'counter' | 'shelf' = 'counter'): void {
  const sl = r.stall(BAKERY).slots.find((s) => s.row === row && s.item && s.heldBy === null)!;
  r.hold(i, true);
  holds.armGrab(r.sim.context(), r.player(i).id, BAKERY, sl.slot, ms);
  r.step();
  expect(r.player(i).activity.k).toBe('holding');
}

/** A quiet bakery: no glances, no restock trips, a ledger. */
function quiet(players: number, content: Content = CONTENT) {
  const r = rig(players, content);
  noGlances(r);
  noRestock(r);
  withLedger();
  return { r, m: r.merchant(BAKERY) };
}

/** Everyone at his counter counts as served from now on (nobody to go and serve). */
const allServed = (r: Rig, m: Merchant) =>
  void r.pins.push(() => void (m.desk!.served = [...m.desk!.queue]));

/**
 * Steps to his next warning and through it: it lasts 1200 ms, his body and place don't change, `i`'s live
 * grab isn't caught, it points at the middle of his counter; then he turns and the grab is caught with no
 * look. Returns the tick the warning started and the tick he turned.
 */
function warnedThenCaught(r: Rig, m: Merchant, i: number, max = 600, still = true) {
  if (!m.desk!.turn) {
    const ev = until(r, () => !!m.desk!.turn, max);
    expect(caught(ev, i)).toBe(false);
  }
  const { until: at, unseen } = m.desk!.turn!;
  expect(unseen).toContain(r.player(i).id);
  expect(m.glance).toEqual({ stage: 'windup', at: null, until: at });
  const start = at - WARNING;
  const was = { facing: m.facing, x: m.x, y: m.y };
  const ev: SimEvent[] = [];
  while (r.sim.world.tick < at) {
    expect(sees(r, m, i)).toBe(false);
    ev.push(...r.step());
    expect(m.pose).toBe('glanceWindup');
    if (still) expect({ facing: m.facing, x: m.x, y: m.y }).toEqual(was);
  }
  expect(caught(ev, i)).toBe(false);
  const turn = until(r, () => !!m.shouting, ticks(1500));
  expect(caught(turn, i)).toBe(true);
  expect(his(turn, m).map((e) => e.e)).toEqual(['shout']);
  return { start, at, turned: r.sim.world.tick - 1 };
}

/** p2 in his dialog mid-counter, p1 beside them, unwatched. */
function serving() {
  const { r, m } = quiet(2);
  r.browse(2, BAKERY, 0.5);
  untilDialog(r, m);
  r.browse(1, BAKERY, 0.62);
  return { r, m };
}

describe('F1: he warns before he turns: every row of the SPEC §6.6 table (§11 #51)', () => {
  it('from serving someone else, the nod ends: the nod stretches, counter and shelf stay open', () => {
    for (const row of ['counter', 'shelf'] as const) {
      const { r, m } = serving();
      longGrab(r, 1, 60_000, row);
      r.step([{ k: 'dialog', player: 'p2', pick: 'browsing' }]);
      expect(m.desk!.task.k).toBe('nod');
      expect(m.desk!.turn).toBeTruthy();
      r.run(WARNING - 2);
      expect(merchants.shelfOpenFor!(r.sim.world, m, r.player(1).id), row).toBe(true);
      const { at, turned } = warnedThenCaught(r, m, 1);
      expect(turned).toBe(at);
    }
  });

  it('from serving someone else, the customer walks off or the dialog closes: warned first', () => {
    const ends: Record<string, (r: Rig, m: Merchant) => void> = {
      leaves: (r) => void (r.player(2).y += 5),
      timeout: (_r, m) => void ((m.desk!.task as { until: number }).until = 0),
      pick: (r) => void r.step([{ k: 'dialog', player: 'p2', pick: 'leave' }]),
      bought: (r, m) => endService(r.sim.context(), m.id, r.player(2).id),
    };
    for (const [name, end] of Object.entries(ends)) {
      const { r, m } = serving();
      longGrab(r, 1);
      const from = r.sim.world.tick;
      end(r, m);
      const { start, at, turned } = warnedThenCaught(r, m, 1, 3);
      expect(start - from, name).toBeLessThanOrEqual(1);
      expect(turned, name).toBe(at);
    }
  });

  it('from serving someone else, showing an item ends: the last 1200 ms of it', () => {
    const { r, m } = quiet(2);
    const c = npcAt(r, 2, BAKERY, 0.5);
    r.step();
    const slot = r.stall(BAKERY).slots.find((s) => s.row === 'shelf')!.slot;
    const end = r.sim.world.tick + 150;
    m.x = c.x;
    m.desk!.task = { k: 'show', slot, customer: c.id, until: end };
    r.browse(1, BAKERY, 0.62);
    longGrab(r, 1);
    expect(warnedThenCaught(r, m, 1)).toEqual({ start: end - WARNING, at: end, turned: end });
  });

  it('to serve a customer he didn’t see: before he sets off toward them', () => {
    const { r, m } = quiet(1);
    r.browse(1, BAKERY, 1);
    m.x = def.customer.x0;
    m.desk!.task = { k: 'idle' };
    // Passed over: at the counter, out of his front arc, not helped yet.
    const p = r.player(1);
    r.step();
    if (!m.desk!.turn) m.desk!.task = { k: 'idle' };
    expect(inFrontArc({ ...m, facing: FRONT }, p.x, p.y, mb.frontArcDeg)).toBe(false);
    until(r, () => !!m.desk!.turn, 3);
    longGrab(r, 1); // a start is allowed while he warns
    warnedThenCaught(r, m, 1);
  });

  it('from the back shelf: a check (the last 1200 ms), putting an item back (stretched)', () => {
    const { r, m } = quiet(1);
    r.browse(1, BAKERY, 0.5);
    allServed(r, m);
    m.y = def.merchantShelfY;
    m.facing = BACK;
    const end = r.sim.world.tick + 200;
    m.desk!.task = { k: 'shelfCheck', from: 0, to: 0, until: end, arrived: true, moved: true };
    r.step();
    longGrab(r, 1);
    expect(warnedThenCaught(r, m, 1)).toEqual({ start: end - WARNING, at: end, turned: end });

    const s = quiet(1);
    s.r.browse(1, BAKERY, 0.5);
    allServed(s.r, s.m);
    s.m.y = def.merchantShelfY;
    s.m.facing = BACK;
    s.m.desk!.task = { k: 'fetch', phase: 'stow', slot: 0, customer: null };
    s.r.step();
    longGrab(s.r, 1);
    const { at, turned } = warnedThenCaught(s.r, s.m, 1);
    expect(turned).toBe(at);
    expect(s.m.y).toBeCloseTo(def.merchantShelfY, 5);
  });

  it('from the back shelf: a refill, of a counter spot and of a shelf spot', () => {
    for (const row of ['counter', 'shelf'] as const) {
      const { r, m } = quiet(1);
      r.browse(1, BAKERY, 0.5);
      allServed(r, m);
      const s = r.stall(BAKERY);
      const sl = s.slots.find((x) => x.row === row)!;
      const refill = sl.item!;
      sl.item = null;
      m.y = def.merchantShelfY;
      m.facing = BACK;
      m.desk!.task = { k: 'refill', phase: 'fetch', slot: sl.slot, item: refill, until: -1 };
      r.step();
      longGrab(r, 1);
      const { at, turned } = warnedThenCaught(r, m, 1);
      expect(turned, row).toBe(at);
      expect(m.y, row).toBeLessThan(def.merchantCounterY - 0.2); // still at the shelf when he turns
    }
  });

  it('from the back shelf: bringing an item to a shopper; the others stay exempt after it', () => {
    const { r, m } = quiet(2);
    const c = npcAt(r, 2, BAKERY, 0.5);
    r.browse(1, BAKERY, 0.62);
    m.x = c.x;
    const slot = r.stall(BAKERY).slots.find((s) => s.row === 'shelf')!.slot;
    m.desk!.task = { k: 'fetch', phase: 'get', slot, customer: c.id };
    until(r, () => !!m.desk!.turn, 120);
    expect(m.y).toBeCloseTo(def.merchantShelfY, 1);
    expect(m.desk!.turn!.unseen).toEqual([c.id]);
    longGrab(r, 1);
    const ev = until(r, () => m.desk!.task.k === 'show', 300);
    expect(m.desk!.task.k).toBe('show');
    expect(caught(ev, 1)).toBe(false);
  });

  it('back from an Ask about fetch: the last 1200 ms; a shorter roll becomes 1200 ms', () => {
    const content = (ms: number): Content => ({
      ...CONTENT,
      balance: { ...b, merchants: { ...mb, askAboutMs: [ms, ms] } },
    });
    for (const ms of [900, 3000]) {
      const { r, m } = quiet(2, content(ms));
      r.browse(1, BAKERY, 0.45);
      untilDialog(r, m);
      r.browse(2, BAKERY, 0.6);
      const slot = r.stall(BAKERY).slots.find((s) => s.row === 'shelf')!.slot;
      const ask = r.sim.world.tick;
      r.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot }]);
      longGrab(r, 2);
      const end = ask + Math.max(WARNING, ticks(ms));
      const got = warnedThenCaught(r, m, 2, 300, false);
      expect(got, `${ms}`).toEqual({ start: end - WARNING, at: end, turned: end });
    }
  });

  it('home from a commotion or a call: once per trip, before he starts back', () => {
    for (const reason of ['commotion', 'npc'] as const) {
      const { r, m } = quiet(2);
      r.browse(1, BAKERY, 0.9);
      allServed(r, m);
      const to = { x: def.customer.x0 - 1, y: def.customer.y + 0.5 };
      merchants.callAway(r.sim.context(), m.id, to, reason);
      r.browse(2, BAKERY, 0.6); // comes to the counter once he has left: he hasn't seen them
      until(r, () => m.spot === 'away', 600);
      longGrab(r, 2);
      let warnings = 0;
      const ev: SimEvent[] = [];
      until(
        r,
        () => {
          if (m.desk!.turn) return true;
          expect(sees(r, m, 2)).toBe(false); // wherever he looks out there
          return false;
        },
        900,
      );
      const task = m.desk!.task as Extract<MerchantTask, { k: 'away' }>;
      expect(task.k, reason).toBe('away');
      expect(task.path).toEqual([]);
      const back = task.back.length;
      const at = m.desk!.turn!.until;
      while (r.sim.world.tick < at) ev.push(...r.step());
      expect(task.back.length, reason).toBe(back); // not a step back yet
      expect(caught(ev, 2), reason).toBe(false);
      r.hold(2, false); // let go: nothing to catch, he walks home without another warning
      ev.length = 0;
      until(
        r,
        () => {
          const e = r.step();
          ev.push(...e);
          warnings += his(e, m).filter((x) => x.e === 'glanceWindup').length;
          return m.desk!.task.k !== 'away';
        },
        600,
      );
      ev.push(...r.run(30));
      expect(m.desk!.task.k).not.toBe('away');
      expect(warnings, reason).toBe(0);
      expect(his(ev, m), reason).toEqual([]);
      expect(sees(r, m, 2), reason).toBe(true);
    }
  });

  it('home from a restock trip: at the counter end, behind the counter again', () => {
    const { r, m } = quiet(1);
    m.desk!.restockAt = r.sim.world.tick;
    r.step();
    expect(m.desk!.task).toMatchObject({ k: 'away', reason: 'restock' });
    until(r, () => m.spot === 'away', 600);
    const out = r.sim.world.tick;
    r.browse(1, BAKERY, 0.5);
    longGrab(r, 1);
    let back = -1;
    until(
      r,
      () => {
        if (back < 0 && m.spot === 'counter') back = r.sim.world.tick;
        return !!m.desk!.turn;
      },
      600,
    );
    expect(m.spot).toBe('counter');
    expect(back - out).toBeLessThanOrEqual(ticks(mb.restock.maxMs));
    expect(m.y).toBeCloseTo(def.merchantCounterY, 1);
    expect(Math.min(m.x - def.footprint.x, def.footprint.x + def.footprint.w - m.x)).toBeLessThan(
      1,
    );
    warnedThenCaught(r, m, 1);
  });

  it('at the end of a glance: no second warning; a turn due during one waits for the look to end', () => {
    const { r, m } = serving();
    m.nextGlanceAt = r.sim.world.tick;
    r.step();
    const g = m.glance!;
    expect(g).toMatchObject({ stage: 'windup', at: r.player(1).id });
    const end = g.until + ticks(mb.lookMs);
    r.player(2).y += 5; // his customer walks off mid-glance
    const ev: SimEvent[] = [];
    while (r.sim.world.tick <= end) {
      if (r.sim.world.tick < g.until) expect(sees(r, m, 1)).toBe(false);
      ev.push(...r.step());
    }
    ev.push(...r.run(5));
    expect(his(ev, m).map((e) => e.e)).toEqual(['glanceLook']);
    expect(sees(r, m, 1)).toBe(true);
  });

  it('to shout at a thief: he sees nobody else for the first 1200 ms, then who is in his arc', () => {
    const { r, m } = quiet(3);
    r.browse(1, BAKERY, 0.5);
    r.browse(2, BAKERY, 0.6);
    const back = waiting(r);
    expect(back).toBe(m);
    const slot = r.stall(BAKERY).slots.find((s) => s.row === 'counter' && s.item)!.slot;
    startUnseen(r, m, 1, slot);
    r.run(WARNING + 1);
    expect(m.shouting).toMatchObject({ at: r.player(1).id });
    r.browse(3, BAKERY, 0.4); // arriving during it, too
    const ev: SimEvent[] = [];
    for (let i = 0; i < WARNING - 2; i++) {
      expect([sees(r, m, 2), sees(r, m, 3)]).toEqual([false, false]);
      ev.push(...r.step());
    }
    r.run(2);
    expect(m.shouting).not.toBeNull();
    expect([sees(r, m, 2), sees(r, m, 3)]).toEqual([true, true]);
    expect(his(ev, m)).toEqual([]);
  });

  it('two grabs up when his look lands: both are caught (the shout blinds him only after)', () => {
    const { r, m } = quiet(3);
    r.browse(3, BAKERY, 0.5);
    untilDialog(r, m);
    r.browse(1, BAKERY, 0.62);
    r.browse(2, BAKERY, 0.4);
    longGrab(r, 1);
    longGrab(r, 2);
    m.glance = { stage: 'look', at: r.player(1).id, until: r.sim.world.tick + 5 };
    const ev = r.step();
    expect([caught(ev, 1), caught(ev, 2)]).toEqual([true, true]);
  });

  it('while idle at the counter: none; nor with nobody there, or only customers he sees', () => {
    const { r, m } = quiet(1);
    const ev = r.run(ticks(20_000)); // nobody at his counter, shelf checks included
    r.browse(1, BAKERY, 0.5);
    untilDialog(r, m);
    ev.push(...r.step([{ k: 'dialog', player: 'p1', pick: 'browsing' }]));
    ev.push(...until(r, () => m.desk!.task.k === 'idle', 100));
    m.desk!.task = { k: 'callOut', until: r.sim.world.tick + 100 };
    ev.push(...r.run(90));
    expect(his(ev, m)).toEqual([]);
  });

  it('a customer who arrives as he turns to them, or walks into his arc, gets none', () => {
    const { r, m } = quiet(2);
    m.y = def.merchantShelfY;
    m.facing = BACK;
    m.desk!.task = { k: 'shelfCheck', from: 0, to: 0, until: 1e9, arrived: true, moved: true };
    r.step();
    const ev = r.browse(1, BAKERY, 0.5);
    expect(m.desk!.task).toMatchObject({ k: 'serve', customer: r.player(1).id });
    untilDialog(r, m);
    expect(his(ev, m)).toEqual([]);
    expect(m.desk!.turn ?? null).toBeNull();
  });

  it('a customer he already saw stays seen while he warns another; letting go is a close call', () => {
    const { r, m } = quiet(2);
    r.browse(1, BAKERY, 0.2);
    r.browse(2, BAKERY, 1);
    r.pins.push(() => void (m.desk!.served = [r.player(1).id]));
    m.x = def.customer.x0;
    m.facing = FRONT;
    m.desk!.task = { k: 'idle' };
    until(r, () => !!m.desk!.turn, 5);
    expect(m.desk!.turn!.unseen).toEqual([r.player(2).id]);
    expect([sees(r, m, 1), sees(r, m, 2)]).toEqual([true, false]);
    expect(stalls.view(r.sim.world, BAKERY, r.player(1).id, CONTENT).watched).toBe(true);
    longGrab(r, 2);
    r.hold(2, false);
    const ev = r.run(WARNING);
    expect(phone(ev).filter((e) => e.e === 'closeCall')).toEqual([
      { ch: 'phone', player: 'p2', e: 'closeCall', cause: 'merchantGlance' },
    ]);
    expect(caught(ev, 2)).toBe(false);
  });

  it('holding on is safe only when the bar fills first', () => {
    for (const [ms, safe] of [
      [1000, true],
      [1400, false],
    ] as const) {
      const { r, m } = serving();
      r.step([{ k: 'dialog', player: 'p2', pick: 'browsing' }]);
      longGrab(r, 1, ms);
      const ev = r.run(ticks(1500));
      expect(caught(ev, 1), `${ms}`).toBe(!safe);
      expect(m.shouting === null, `${ms}`).toBe(safe);
    }
  });

  it('a crowded round: nobody at a counter is ever seen by his own move without a tell', () => {
    // Per merchant and step: whoever he sees now but, standing where he stood and facing as he did a step
    // before, wouldn't have. Allowed after a warning or a look (until he is home), or on arrival.
    let warnings = 0;
    const bad: string[] = [];
    for (const seed of [3, 8]) {
      const sim = createSim(roundStart(seed, 4, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]));
      const was = new Map<EntityId, Merchant>();
      const told = new Map<EntityId, number>();
      const present = new Map<EntityId, Set<EntityId>>();
      for (let t = 0; t < 150 * 60; t++) {
        sim.step();
        const w = sim.world;
        if (w.phase !== 'play') continue;
        for (const m of w.merchants) {
          const prev = was.get(m.id);
          const at = present.get(m.id) ?? new Set<EntityId>();
          if (prev?.desk!.turn || prev?.glance?.stage === 'look' || prev?.shouting) {
            if (prev.glance?.stage === 'windup' && !m.glance) warnings++;
            told.set(m.id, w.tick);
          }
          if (prev && w.tick - (told.get(m.id) ?? -1e9) > ticks(4000))
            for (const id of m.desk!.queue) {
              const c = w.characters.find((x) => x.id === id);
              if (!c || !at.has(id) || !inSight(m, c, mb.frontArcDeg)) continue;
              if (!inSight(prev, c, mb.frontArcDeg))
                bad.push(
                  `${seed}/${w.tick} stall ${m.stall} ${prev.desk!.task.k}→${m.desk!.task.k}`,
                );
            }
          was.set(m.id, structuredClone(m));
          present.set(m.id, new Set(m.desk!.queue));
        }
      }
    }
    expect(bad).toEqual([]);
    expect(warnings).toBeGreaterThan(20);
  }, 60_000);
});

describe('F2: no restock trip while anyone is at his counter (SPEC §6.6, §11 #52)', () => {
  it('a due trip waits for a shopper and for a player, then he goes the moment it is clear', () => {
    for (const who of ['shopper', 'player'] as const) {
      const { r, m } = quiet(1);
      if (who === 'shopper') npcAt(r, 1, BAKERY, 0.5);
      else r.browse(1, BAKERY, 0.5);
      allServed(r, m); // helped already: only being there keeps him
      r.step();
      m.desk!.restockAt = r.sim.world.tick;
      for (let i = 0; i < ticks(15_000); i++) {
        r.step();
        expect(m.desk!.task.k, who).not.toBe('away');
      }
      m.desk!.task = { k: 'wait', until: 1e9 };
      const p = r.player(1);
      p.activity = { k: 'free' };
      p.browseAt = null;
      p.y += 5;
      r.step();
      expect(m.desk!.task, who).toMatchObject({ k: 'away', reason: 'restock' });
    }
  });
});

describe('F4: a warning gives nobody away (SPEC §6.6, §6.11, §11 #51)', () => {
  /** His tv events from a shelf check with one customer at the counter, up to and with his turn. */
  function warningFor(who: 'shopper' | 'player' | 'thief', at: number) {
    const { r, m } = quiet(1);
    if (who === 'shopper') npcAt(r, 1, BAKERY, at);
    else r.browse(1, BAKERY, at);
    allServed(r, m);
    r.run(2);
    m.y = def.merchantShelfY;
    m.facing = BACK;
    const end = r.sim.world.tick + 120;
    m.desk!.task = { k: 'shelfCheck', from: 0, to: 0, until: end, arrived: true, moved: true };
    r.step();
    if (who === 'thief')
      longGrab(r, 1, 1000); // over before he turns
    else r.step();
    const log: string[] = [];
    while (r.sim.world.tick <= end) {
      const t = r.sim.world.tick;
      for (const e of his(r.step(), m)) log.push(`${t - end} ${JSON.stringify(e)}`);
      log.push(`${m.pose} ${m.facing}`);
    }
    return log;
  }

  it('the same for a shopper and a player at the same spot, whether or not a grab runs', () => {
    const shopper = warningFor('shopper', 0.3);
    expect(shopper.filter((l) => l.includes('glanceWindup"'))).toHaveLength(1);
    expect(warningFor('player', 0.3)).toEqual(shopper);
    expect(warningFor('thief', 0.3)).toEqual(shopper);
  });

  it('it points at the middle of his counter wherever they stand, never at a character', () => {
    for (const at of [0.05, 0.3, 0.8]) {
      const e = warningFor('player', at).find((l) => l.includes('glanceWindup"'))!;
      expect(e, `${at}`).toContain(`"toward":${JSON.stringify(MIDDLE)}`);
    }
    // No character can stand there: it is the counter's own front edge, inside the stall.
    expect(MIDDLE.y).toBeLessThan(def.customer.y);
  });
});
