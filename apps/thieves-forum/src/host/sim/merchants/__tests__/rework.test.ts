// Merchant rework (TF8-fix-1, C2 notes; SPEC §6.5–§6.7, §11 #37): the targeted glance (only at someone
// at his counter he isn't facing; players first, NPCs only with no player there), "just browsing" (a
// private reply, a nod, he moves on), the idle cycle (wait, call out, shelf check, refill), finite stock
// refilled from back stock when he's free, auto-browse with hysteresis, the call-out pull on NPCs, and
// the disguise of every new event.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT, grabMs, item, MERCHANT_LINES } from '../../../../content';
import { guards } from '../../guards';
import { stalls, THEFT_HOOKS } from '../../stalls';
import type { TvEvent } from '../../events';
import type { SimEvent } from '../../types';
import {
  browseZoneStall,
  browsingStall,
  callOutPull,
  glanceToward,
  keepsBrowsing,
  inBrowseZone,
  pickGlanceTarget,
} from '../index';
import type { MerchantTask } from '../types';
import {
  backTurned,
  BAKERY,
  npcAt,
  phone,
  rig,
  tv,
  until,
  untilDialog,
  type Rig,
} from './fixtures';

const b = CONTENT.balance.merchants;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));
const def = CONTENT.layout.stalls[BAKERY]!;
const z = b.browse;

afterEach(() => {
  THEFT_HOOKS.ledger = null;
  vi.restoreAllMocks();
});

/** Player `i` is served and says "Leave" (no suspicion): he stays at the counter, no longer faced. */
function servedAt(r: Rig, i: number, at = 0.5): void {
  r.browse(i, BAKERY, at);
  untilDialog(r, r.merchant(BAKERY));
  r.step([{ k: 'dialog', player: `p${i}`, pick: 'leave' }]);
}

/** Every glance wind-up by the bakery merchant over `n` steps, with whom it was aimed at. */
function windups(r: Rig, n: number): { at: number | null; e: TvEvent }[] {
  const m = r.merchant(BAKERY);
  const out: { at: number | null; e: TvEvent }[] = [];
  for (let i = 0; i < n; i++) {
    for (const e of tv(r.step())) {
      if (e.e === 'glanceWindup' && e.by === m.id) out.push({ at: m.glance?.at ?? null, e });
    }
  }
  return out;
}

describe('glance trigger and target (SPEC §6.6, §11 #37)', () => {
  it('never glances with nobody at his counter', () => {
    const r = rig(0);
    const ev = r.run(ticks(60_000));
    expect(tv(ev).filter((e) => e.e === 'glanceWindup' || e.e === 'glanceLook')).toEqual([]);
  });

  it('never glances at the one customer he is facing (dialog open, no grab)', () => {
    const r = rig(1);
    const m = r.merchant(BAKERY);
    r.browse(1, BAKERY);
    untilDialog(r, m);
    m.nextGlanceAt = r.sim.world.tick;
    const ev = r.run(ticks(5000));
    expect(tv(ev).filter((e) => e.e === 'glanceWindup')).toEqual([]);
  });

  it('with a player at his counter, NPCs are never targeted', () => {
    const r = rig(2);
    servedAt(r, 1, 0.2);
    npcAt(r, 2, BAKERY, 0.6); // nearer the merchant's middle spot than the player
    backTurned(r); // nobody in his front arc (TF8-fix-2), so every glance is a choice
    const g = windups(r, ticks(90_000));
    expect(g.length).toBeGreaterThan(5);
    for (const x of g) expect(x.at).toBe(r.player(1).id);
  });

  it('with only NPCs at his counter, he glances at them', () => {
    const r = rig(1);
    const npc = npcAt(r, 1, BAKERY);
    backTurned(r);
    const g = windups(r, ticks(60_000));
    expect(g.length).toBeGreaterThan(3);
    for (const x of g) expect(x.at).toBe(npc.id);
  });

  it('aims at a position, never an id: `toward` is the target’s spot', () => {
    const r = rig(1);
    servedAt(r, 1);
    const m = backTurned(r);
    let e: Extract<TvEvent, { e: 'glanceWindup' }> | undefined;
    for (let i = 0; i < ticks(30_000) && !e; i++) {
      e = tv(r.step()).find((x) => x.e === 'glanceWindup' && x.by === m.id) as typeof e;
    }
    expect(Object.keys(e!).sort()).toEqual(['by', 'ch', 'e', 'toward']);
    const p = r.player(1);
    expect(e!.toward).toEqual({ x: p.x, y: p.y });
    expect(glanceToward(r.sim.world, m.id)).toEqual({ x: p.x, y: p.y });
  });

  it('the player holding a grab beats a nearer player; facing him does not protect a grab', () => {
    const at = (id: number, player: boolean, grabbing: boolean, faced: boolean, d: number) => ({
      id,
      player,
      grabbing,
      faced,
      d,
    });
    expect(pickGlanceTarget([])).toBeNull();
    expect(pickGlanceTarget([at(1, true, false, false, 3), at(2, true, true, false, 5)])).toBe(2);
    expect(pickGlanceTarget([at(1, true, false, false, 3), at(2, true, false, false, 1)])).toBe(2);
    expect(
      pickGlanceTarget([at(1, true, false, true, 0), at(5, false, false, false, 1)]),
    ).toBeNull();
    expect(pickGlanceTarget([at(1, true, true, true, 0)])).toBe(1);
    expect(pickGlanceTarget([at(4, false, false, false, 2), at(5, false, false, false, 1)])).toBe(
      5,
    );
  });

  it('glances from the back shelf too, and a look there catches a grab at his counter', () => {
    const r = rig(1);
    const alert = vi.spyOn(guards, 'raiseAlert');
    servedAt(r, 1);
    const m = r.merchant(BAKERY);
    m.nextGlanceAt = 1e9;
    until(r, () => m.desk!.task.k === 'shelfCheck' && m.desk!.task.arrived, ticks(60_000));
    expect(m.spot).toBe('shelf');
    // The slowest counter item, so the look lands inside its grab time.
    const sl = r
      .stall(BAKERY)
      .slots.filter((s) => s.row === 'counter')
      .sort((a, c) => grabMs(item(c.item!)) - grabMs(item(a.item!)))[0]!;
    r.hold(1, true);
    r.step([{ k: 'grab', player: 'p1', stall: BAKERY, slot: sl.slot }]);
    r.step();
    m.nextGlanceAt = r.sim.world.tick;
    const ev = r.run(ticks(b.windupMs) + 3);
    expect(tv(ev)).toContainEqual(expect.objectContaining({ e: 'glanceWindup', by: m.id }));
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: r.player(1).id });
    expect(alert).toHaveBeenCalled();
  });
});

describe('"Just browsing" (SPEC §6.6, §11 #37)', () => {
  it('one private reply to that player, no tv event; he nods, then serves the next customer', () => {
    const r = rig(2);
    r.browse(1, BAKERY, 0.2);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    npcAt(r, 2, BAKERY, 0.9); // another customer arrives meanwhile
    m.nextGlanceAt = 1e9;
    const ev = r.step([{ k: 'dialog', player: 'p1', pick: 'browsing' }]);
    const replies = phone(ev).filter((e) => e.e === 'merchantReply');
    expect(replies).toHaveLength(1);
    const reply = replies[0]! as Extract<SimEvent, { e: 'merchantReply' }>;
    expect(reply.player).toBe('p1');
    expect(reply.stall).toBe(BAKERY);
    expect(MERCHANT_LINES).toContain(reply.line);
    expect(tv(ev)).toEqual([]);
    expect(m.suspicion.map((s) => s.of)).toEqual([r.player(1).id]); // suspicion kept
    expect(m.desk!.task).toMatchObject({ k: 'nod', customer: r.player(1).id });
    // Someone he didn't watch meanwhile is there: the nod carries his warning and stretches to its end
    // (TF8-fix-7, SPEC §6.6, §11 #51).
    const nod = r.run(ticks(b.windupMs));
    expect(m.desk!.task.k).toBe('nod');
    expect(tv(nod).filter((e) => 'by' in e && e.by === m.id)).toMatchObject([
      { e: 'glanceWindup' },
    ]);
    expect(phone(nod).filter((e) => e.e === 'merchantReply')).toEqual([]);
    r.run(2);
    expect(m.desk!.task).toMatchObject({ k: 'serve', customer: r.player(2).id });
  });

  it('with no one else, he goes idle after the nod; the line comes from the seeded stream', () => {
    const lineFor = () => {
      const r = rig(1);
      r.browse(1, BAKERY);
      const m = r.merchant(BAKERY);
      untilDialog(r, m);
      const ev = r.step([{ k: 'dialog', player: 'p1', pick: 'browsing' }]);
      r.run(ticks(b.nodMs) + 2);
      expect(['wait', 'callOut', 'shelfCheck']).toContain(m.desk!.task.k);
      return (phone(ev).find((e) => e.e === 'merchantReply') as { line: string }).line;
    };
    expect(lineFor()).toBe(lineFor());
  });

  it('walking away ends the dialog (there is no Leave on the phone)', () => {
    const r = rig(1);
    r.browse(1, BAKERY);
    const m = r.merchant(BAKERY);
    untilDialog(r, m);
    r.player(1).y = def.counterY + z.depth + z.downExit + 0.3;
    r.player(1).activity = { k: 'free' };
    const ev = r.step();
    expect(phone(ev)).toContainEqual({
      ch: 'phone',
      player: 'p1',
      e: 'dialog',
      open: false,
      stall: BAKERY,
    });
  });
});

describe('the idle cycle (SPEC §6.6, §11 #37)', () => {
  it('visits wait, call out, shelf check and refill over a seeded run, each with its pose', () => {
    const r = rig(0);
    const m = r.merchant(BAKERY);
    const ctx = r.sim.context();
    const counter = r.stall(BAKERY).slots.find((s) => s.row === 'counter')!;
    stalls.take(ctx, BAKERY, counter.slot);
    const kinds = new Set<string>();
    const poses = new Set<string>();
    const ev: SimEvent[] = [];
    for (let i = 0; i < ticks(120_000); i++) {
      ev.push(...r.step());
      kinds.add(m.desk!.task.k);
      poses.add(m.pose);
    }
    for (const k of ['wait', 'callOut', 'shelfCheck', 'refill']) expect(kinds).toContain(k);
    for (const p of ['callOut', 'shelfCheck', 'fetch', 'carry']) expect(poses).toContain(p);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'merchantCallOut', by: m.id });
    expect(counter.item).not.toBeNull();
  });

  it('a shelf check moves one back-shelf item to another back-shelf slot', () => {
    const r = rig(0);
    const m = r.merchant(BAKERY);
    const before = r.stall(BAKERY).slots.map((s) => `${s.slot}:${s.item}`);
    until(r, () => m.desk!.task.k === 'shelfCheck', ticks(60_000));
    const t = m.desk!.task as Extract<MerchantTask, { k: 'shelfCheck' }>;
    const from = r.stall(BAKERY).slots.find((s) => s.slot === t.from)!;
    const to = r.stall(BAKERY).slots.find((s) => s.slot === t.to)!;
    const [a, c] = [from.item, to.item];
    const ev = until(r, () => m.desk!.task.k !== 'shelfCheck', ticks(20_000));
    expect(from.row).toBe('shelf');
    expect(to.row).toBe('shelf');
    expect([from.item, to.item]).toEqual([c, a]);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'stallChanged', stall: BAKERY });
    expect(
      r
        .stall(BAKERY)
        .slots.map((s) => s.item)
        .sort(),
    ).toEqual(before.map((x) => x.split(':')[1]).sort());
  });

  it('a new customer interrupts an idle activity', () => {
    const r = rig(1);
    const m = r.merchant(BAKERY);
    until(r, () => m.desk!.task.k === 'shelfCheck', ticks(60_000));
    r.browse(1, BAKERY);
    expect(m.desk!.task).toMatchObject({ k: 'serve', customer: r.player(1).id });
  });

  it('back-shelf grabs stay impossible while he is at the back shelf himself', () => {
    const r = rig(1);
    servedAt(r, 1);
    const m = r.merchant(BAKERY);
    until(r, () => m.desk!.task.k === 'shelfCheck' && m.desk!.task.arrived, ticks(60_000));
    const v = stalls.view(r.sim.world, BAKERY, r.player(1).id, CONTENT);
    expect(v.shelf.every((t) => t.state === 'outOfReach')).toBe(true);
  });

  it('calling out pulls nearby NPCs: a per-step chance only while calling and within the radius', () => {
    const r = rig(0);
    const m = r.merchant(BAKERY);
    const w = r.sim.world;
    const near = { x: (def.customer.x0 + def.customer.x1) / 2, y: def.customer.y + 2 };
    expect(callOutPull(w, CONTENT, BAKERY, near.x, near.y)).toBe(0);
    m.desk!.task = { k: 'callOut', until: 1e9 };
    expect(callOutPull(w, CONTENT, BAKERY, near.x, near.y)).toBeCloseTo(b.callOut.pullPerS / 60);
    expect(callOutPull(w, CONTENT, BAKERY, near.x, near.y + b.callOut.radius + 1)).toBe(0);
  });
});

describe('finite stock and refills (SPEC §6.5, §6.6, §11 #37)', () => {
  it('a taken counter item is refilled from back stock only once he is free', () => {
    const r = rig(1);
    const ctx = r.sim.context();
    const m = r.merchant(BAKERY);
    const s = r.stall(BAKERY);
    const sl = s.slots.find((x) => x.row === 'counter')!;
    const item = sl.item!;
    const left = () => s.reserve!.find((x) => x.item === item)?.count ?? 0;
    const before = left();
    expect(before).toBeGreaterThan(0);
    r.browse(1, BAKERY);
    untilDialog(r, m); // busy: serving a player
    stalls.take(ctx, BAKERY, sl.slot);
    r.run(ticks(4000));
    expect(sl.item).toBeNull();
    expect(m.desk!.task.k).toBe('serve');
    r.step([{ k: 'dialog', player: 'p1', pick: 'leave' }]);
    const ev = until(r, () => sl.item !== null, ticks(20_000));
    expect(sl.item).toBe(item);
    expect(left()).toBe(before - 1);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'stallChanged', stall: BAKERY });
  });

  it('stays empty once the back stock is gone', () => {
    const r = rig(0);
    const ctx = r.sim.context();
    const s = r.stall(BAKERY);
    for (const x of s.reserve!) x.count = 0;
    const sl = s.slots.find((x) => x.row === 'counter')!;
    stalls.take(ctx, BAKERY, sl.slot);
    const kinds = new Set<string>();
    for (let i = 0; i < ticks(60_000); i++) {
      r.step();
      kinds.add(r.merchant(BAKERY).desk!.task.k);
    }
    expect(sl.item).toBeNull();
    expect(kinds).not.toContain('refill');
  });
});

describe('auto-browse (SPEC §6.6, §6.17, §11 #37)', () => {
  const mid = (def.footprint.x * 2 + def.footprint.w) / 2;
  const right = def.footprint.x + def.footprint.w;

  it('the zone and its keep band', () => {
    expect(inBrowseZone(def, mid, def.customer.y, z)).toBe(true);
    expect(inBrowseZone(def, right + z.margin + 0.05, def.customer.y, z)).toBe(false);
    expect(inBrowseZone(def, mid, def.counterY + z.depth + 0.05, z)).toBe(false);
    expect(keepsBrowsing(def, right + z.sideExit - 0.05, def.customer.y, z)).toBe(true);
    expect(keepsBrowsing(def, right + z.sideExit + 0.05, def.customer.y, z)).toBe(false);
    expect(keepsBrowsing(def, mid, def.counterY + z.depth + z.downExit - 0.05, z)).toBe(true);
    expect(keepsBrowsing(def, mid, def.counterY + z.depth + z.downExit + 0.05, z)).toBe(false);
  });

  it('walking up opens the view and makes him a customer; no button needed', () => {
    const r = rig(1);
    const c = r.player(1);
    c.x = mid;
    c.y = def.customer.y;
    const ev = r.step();
    expect(phone(ev)).toContainEqual({ ch: 'phone', player: 'p1', e: 'stallView', stall: BAKERY });
    expect(browsingStall(r.sim.world, c.id)).toBe(BAKERY);
    expect(r.merchant(BAKERY).desk!.queue).toEqual([c.id]);
    expect(c.activity).toEqual({ k: 'browsing', stall: BAKERY });
  });

  it('stays open walking along the counter; closes one character width past the end', () => {
    // Walking left, toward the pawnbroker (never browsed), so no neighbour takes over.
    const left = def.footprint.x;
    const r = rig(1);
    const c = r.player(1);
    c.x = right - 0.3;
    c.y = def.customer.y;
    r.step();
    r.input.set('p1', { move: { x: -0.6, y: 0 }, hold: false, catch: false });
    const ev: SimEvent[] = [];
    let closedAt: number | null = null;
    for (let i = 0; i < 1200 && closedAt === null; i++) {
      for (const e of r.step()) {
        ev.push(e);
        if (e.ch === 'phone' && e.e === 'stallView' && e.stall === null) closedAt = c.x;
      }
      if (closedAt === null && c.x >= left - z.sideExit + 0.05) {
        expect(browsingStall(r.sim.world, c.id)).toBe(BAKERY);
      }
    }
    expect(closedAt).not.toBeNull();
    expect(closedAt!).toBeLessThan(left - z.sideExit + 0.1);
    expect(closedAt!).toBeGreaterThan(left - z.sideExit - 0.2);
    expect(
      ev.filter((e) => e.ch === 'phone' && e.e === 'stallView' && e.stall === null),
    ).toHaveLength(1);
  });

  it('a short step "down", away from the counter, closes it', () => {
    const r = rig(1);
    const c = r.player(1);
    c.x = mid;
    c.y = def.customer.y;
    r.step();
    r.input.set('p1', { move: { x: 0, y: 0.6 }, hold: false, catch: false });
    let closedAt: number | null = null;
    for (let i = 0; i < 600 && closedAt === null; i++) {
      for (const e of r.step())
        if (e.ch === 'phone' && e.e === 'stallView' && e.stall === null) closedAt = c.y;
    }
    const edge = def.counterY + z.depth + z.downExit;
    expect(closedAt!).toBeGreaterThan(edge - 0.1);
    expect(closedAt!).toBeLessThan(edge + 0.2);
  });

  it('switches to the neighbour only past the counter end, inside its zone', () => {
    const r = rig(0);
    const w = r.sim.world;
    const next = CONTENT.layout.stalls[BAKERY + 1]!;
    const y = def.customer.y;
    expect(browseZoneStall(w, CONTENT, right - 0.1, y, BAKERY)).toBe(BAKERY);
    expect(browseZoneStall(w, CONTENT, next.footprint.x + 0.2, y, BAKERY)).toBe(BAKERY + 1);
  });

  it('the old BROWSE command is a harmless no-op', () => {
    const r = rig(1);
    const ev = r.step([{ k: 'browse', player: 'p1' }]);
    expect(phone(ev).filter((e) => e.e === 'stallView')).toEqual([]);
  });
});

describe('disguise (SPEC §6.11)', () => {
  it('no new tv event carries a player id or a player-only field', () => {
    const r = rig(2);
    servedAt(r, 1, 0.2);
    r.browse(2, BAKERY, 0.8);
    untilDialog(r, r.merchant(BAKERY));
    const ev = [...r.step([{ k: 'dialog', player: 'p2', pick: 'browsing' }])];
    stalls.take(r.sim.context(), BAKERY, r.stall(BAKERY).slots[0]!.slot);
    ev.push(...r.run(ticks(90_000)));
    const allowed: Record<string, string[]> = {
      glanceWindup: ['by', 'ch', 'e', 'toward'],
      glanceLook: ['by', 'ch', 'e', 'toward'],
      merchantCallOut: ['by', 'ch', 'e'],
      stallChanged: ['ch', 'e', 'stall'],
    };
    const seen = new Set<string>();
    for (const e of tv(ev)) {
      seen.add(e.e);
      expect(JSON.stringify(e)).not.toMatch(/"p\d"/);
      if (allowed[e.e]) expect(Object.keys(e).sort()).toEqual(allowed[e.e]);
    }
    expect(seen).toContain('glanceWindup');
    expect(seen).toContain('merchantCallOut');
    // The reply is phone-only.
    expect(tv(ev).some((e) => (e.e as string) === 'merchantReply')).toBe(false);
  });
});
