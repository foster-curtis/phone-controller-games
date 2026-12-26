// C5 "the merchant sees the thief" (TF8-fix-6; SPEC §6.6, §6.7, §6.17, §11 #49), one group per decision.
// E2 `seesThief` is the catch's own rule: true in his front arc, for the customer he attends and under a
// landed look; false in a wind-up, behind him and while he serves another customer; and it agrees with
// what the next step does to a live grab. E3 the stall view's `watched` follows it, tile states don't,
// and the view is re-sent on the step it changes. The start refusal itself is the hold machine's (TF14).
import { rngStream } from '@pcg/game-kit';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import { stalls, THEFT_HOOKS } from '../../stalls';
import type { Merchant, SimEvent, World } from '../../types';
import { inFrontArc, merchants, servingOther } from '../index';
import {
  WARNING,
  BAKERY,
  noGlances,
  noRestock,
  phone,
  rig,
  startUnseen,
  tv,
  untilDialog,
  waiting,
  type Rig,
} from './fixtures';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const mb = CONTENT.balance.merchants;
const ticks = (ms: number) => Math.round(ms / (1000 / 60));

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

const sees = (r: Rig, m: Merchant, i: number) =>
  merchants.seesThief!(r.sim.world, m, r.player(i).id, CONTENT);
const view = (r: Rig, i: number) => stalls.view(r.sim.world, BAKERY, r.player(i).id, CONTENT);
const caught = (ev: readonly SimEvent[], p: string) =>
  phone(ev).some((e) => e.player === p && e.e === 'holdEnd' && e.result === 'caught');
const resent = (ev: readonly SimEvent[], p: string) =>
  phone(ev).filter((e) => e.player === p && e.e === 'stallView').length;

/** p1 at the counter in front of the waiting merchant, no glances. */
function facing() {
  const r = rig(1);
  noGlances(r);
  r.browse(1, BAKERY, 0.5);
  return { r, m: waiting(r) };
}

/** Turns him (his facing only) by hand: `back` = toward his shelf. */
const turn = (m: Merchant, back: boolean) => void (m.facing = back ? -Math.PI / 2 : Math.PI / 2);

/** p2 in his dialog mid-counter (he serves them), p1 beside them in his front arc. */
function serving() {
  const r = rig(2);
  noGlances(r);
  noRestock(r);
  r.browse(2, BAKERY, 0.5);
  const m = r.merchant(BAKERY);
  untilDialog(r, m);
  r.browse(1, BAKERY, 0.62);
  expect(servingOther(m, r.player(1).id)).toBe(true);
  expect(inFrontArc(m, r.player(1).x, r.player(1).y, mb.frontArcDeg)).toBe(true);
  return { r, m };
}

describe('E2: seesThief is the rule of the catch (SPEC §6.6, §11 #49)', () => {
  it('true in his front arc, false behind him, false for nobody', () => {
    const { r, m } = facing();
    expect(sees(r, m, 1)).toBe(true);
    turn(m, true);
    expect(sees(r, m, 1)).toBe(false);
    expect(merchants.seesThief!(r.sim.world, m, -1, CONTENT)).toBe(false);
  });

  it('a wind-up does not see; the landed look does, whoever it is aimed at', () => {
    const r = rig(2);
    r.browse(1, BAKERY, 0.4);
    r.browse(2, BAKERY, 0.6);
    const m = waiting(r);
    turn(m, true);
    const at = r.player(2).id;
    m.glance = { stage: 'windup', at, until: r.sim.world.tick + 10 };
    expect([sees(r, m, 1), sees(r, m, 2)]).toEqual([false, false]);
    m.glance = { stage: 'look', at, until: r.sim.world.tick + 10 };
    expect([sees(r, m, 1), sees(r, m, 2)]).toEqual([true, true]);
  });

  it('serving another customer: only the look sees the others; he sees the one he serves', () => {
    const { r, m } = serving();
    expect(sees(r, m, 1)).toBe(false);
    expect(sees(r, m, 2)).toBe(true);
    m.glance = { stage: 'look', at: r.player(1).id, until: r.sim.world.tick + 10 };
    expect(sees(r, m, 1)).toBe(true); // a look has no exemption
  });

  it('is pure: the world is unchanged', () => {
    const { r, m } = serving();
    const before = structuredClone(r.sim.world);
    sees(r, m, 1);
    sees(r, m, 2);
    expect(r.sim.world).toEqual(before);
  });

  it('a running grab is still caught when he turns to it', () => {
    const { r, m } = facing();
    const slot = r.stall(BAKERY).slots.find((s) => s.row === 'counter' && s.item !== null)!.slot;
    const start = startUnseen(r, m, 1, slot);
    expect(phone(start)).toContainEqual(expect.objectContaining({ e: 'holdStart' }));
    expect(sees(r, m, 1)).toBe(false);
    r.run(WARNING);
    expect(sees(r, m, 1)).toBe(false); // still warning (§11 #51)
    const ev = r.step();
    expect(caught(ev, 'p1')).toBe(true);
    expect(tv(ev)).toContainEqual({ ch: 'tv', e: 'shout', by: m.id, at: r.player(1).id });
  });

  /**
   * Steps a clone of the world once with player `i` mid-grab, then puts the live world back; returns
   * whether the grab was caught on that step.
   */
  function caughtNext(r: Rig, i: number): boolean {
    const w = r.sim.world;
    const live: World = { ...w };
    Object.assign(w, structuredClone(live));
    const c = r.player(i);
    const slot = r
      .stall(BAKERY)
      .slots.find((s) => s.row === 'counter' && s.item !== null && s.heldBy === null)!;
    slot.heldBy = c.id;
    c.activity = { k: 'holding', hold: 9999 };
    w.holds.push({
      id: 9999,
      kind: 'grab',
      actor: c.id,
      target: { k: 'item', stall: BAKERY, slot: slot.slot, fromShelf: false },
      startTick: w.tick - 1,
      endTick: w.tick + 1000,
      result: null,
    });
    r.sim.step(new Map([[`p${i}`, { move: { x: 0, y: 0 }, hold: true, catch: false }]]));
    const got = caught(r.sim.events(), `p${i}`);
    Object.assign(w, live);
    return got;
  }

  it('agrees with the catch on the next step, over busy rounds', () => {
    const seen = { yes: 0, no: 0, look: 0, exempt: 0 };
    for (const seed of [1, 2, 3]) {
      const r = rig(3, CONTENT, seed);
      const rng = rngStream(seed, 'c5');
      for (let i = 1; i <= 3; i++) r.browse(i, BAKERY, i / 4);
      for (let n = 0; n < 4000; n++) {
        const m = r.merchant(BAKERY);
        const t = m.desk!.task;
        const cmds = [];
        if (n % 300 === 0) {
          // Someone walks up again elsewhere along the counter (a new customer).
          const i = rng.int(1, 3);
          m.desk!.served = m.desk!.served.filter((id) => id !== r.player(i).id);
          r.browse(i, BAKERY, rng.next());
        }
        if (t.k === 'serve' && t.dialog && n % 90 === 0) {
          const player = `p${r.sim.world.characters.findIndex((c) => c.id === t.customer) + 1}`;
          const shelf = r.stall(BAKERY).slots.find((s) => s.row === 'shelf' && s.item !== null)!;
          cmds.push(
            rng.next() < 0.5
              ? ({ k: 'dialog', player, pick: 'browsing' } as const)
              : ({ k: 'dialog', player, pick: 'ask', slot: shelf.slot } as const),
          );
        }
        if (n % 5 !== 0 || cmds.length > 0) {
          r.step(cmds);
          continue;
        }
        const i = rng.int(1, 3);
        const before = sees(r, m, i);
        const look = m.glance?.stage === 'look';
        const exempt = servingOther(m, r.player(i).id);
        const got = caughtNext(r, i);
        r.step();
        // He turned, or a look landed or ended, on this very step: the catch takes the new state.
        if (sees(r, m, i) !== before) continue;
        expect(got, `seed ${seed} step ${n} p${i} ${m.desk!.task.k}`).toBe(before);
        seen[before ? 'yes' : 'no']++;
        if (look) seen.look++;
        if (exempt) seen.exempt++;
      }
    }
    // Every case came up often enough to mean something.
    for (const [k, v] of Object.entries(seen)) expect(v, k).toBeGreaterThan(20);
  }, 60_000);
});

describe('E3: the stall view says when he watches you (SPEC §6.17, §11 #49)', () => {
  it('watched flips as he turns, with the tile states unchanged', () => {
    const { r, m } = facing();
    const on = view(r, 1);
    expect(on.watched).toBe(true);
    turn(m, true);
    const off = view(r, 1);
    expect(off).not.toHaveProperty('watched'); // absent = not watched
    expect({ ...off, watched: true }).toEqual(on);
    expect(on.counter.some((t) => t.state === 'free')).toBe(true);
  });

  it('it is per viewer: the customer he serves is watched, the one beside them is not', () => {
    const { r } = serving();
    expect(view(r, 2).watched).toBe(true);
    expect(view(r, 1).watched).toBeUndefined();
  });

  it('the view is re-sent on the step it changes, and only then', () => {
    const r = rig(1);
    r.browse(1, BAKERY, 0.5);
    const m = waiting(r);
    // A glance from the shelf: watched for the look, not for the wind-up. His back is turned throughout.
    r.pins.length = 0;
    r.pins.push(() => {
      m.desk!.served = [...m.desk!.queue];
      m.desk!.task = { k: 'shelfCheck', from: 0, to: 0, until: 1e9, arrived: true, moved: true };
    });
    m.nextGlanceAt = r.sim.world.tick + 60;
    let was = true;
    const flips: boolean[] = [];
    for (let i = 0; i < 60 + ticks(mb.windupMs) + ticks(mb.lookMs) + 30; i++) {
      const ev = r.step();
      const now = view(r, 1).watched ?? false;
      if (now !== was) flips.push(now);
      // The step he turns to his shelf also changes who can reach it: a re-send either way.
      if (i > 0) expect(resent(ev, 'p1'), `step ${i}`).toBe(now !== was ? 1 : 0);
      if (m.glance?.stage === 'windup') expect(now).toBe(false);
      was = now;
    }
    expect(flips).toEqual([false, true, false]);
  });
});
