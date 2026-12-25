// The merchant hooks the e2e specs stage steals with (TF14-fix-9; SPEC §6.6, §11 #51), on the real sim:
// `turnBack` keeps his back turned even when he was already on a shelf check of his own, and
// `pinAskTurnBack` moves his turn back from an Ask about even once he is warning for it. `brokeShoppers`
// keeps shoppers from buying what a staged press is on.
import { afterEach, describe, expect, it } from 'vitest';
import {
  BAKERY,
  fakeLedger,
  noGlances,
  npcAt,
  rig,
  until,
  untilDialog,
} from '../../sim/merchants/__tests__/fixtures';
import { THEFT_HOOKS } from '../../sim/stalls';
import type { SimCommand, SimEvent } from '../../sim/types';
import type { HookGroup } from '../../debug';
import type { Runtime } from '../../game';
import { npcBuy } from '../../sim/npc/buying';
import turnBackHooks from '../tf12fix3';
import brokeHooks from '../tf14fix9';
import askHooks from '../tf8fix5';
import turnHooks from '../tf8fix7';

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

function setup() {
  const r = rig(2);
  THEFT_HOOKS.ledger = fakeLedger();
  noGlances(r);
  const hooks: Record<string, (...args: unknown[]) => unknown> = {};
  const after: (() => void)[] = [];
  const rt = {
    sim: () => r.sim,
    characterOf: () => r.player(1).id,
    onStep: (f: (sim: typeof r.sim) => void) => void after.push(() => f(r.sim)),
  } as unknown as Runtime;
  const groups: HookGroup[] = [turnBackHooks, askHooks, turnHooks, brokeHooks];
  for (const g of groups) g(rt, (name, hook) => void (hooks[name] = hook as never));
  const step = (commands: SimCommand[] = []): SimEvent[] => {
    const ev = r.step(commands);
    for (const f of after) f();
    return ev;
  };
  const run = (n: number) => Array.from({ length: n }, () => step()).flat();
  const m = r.merchant(BAKERY);
  /** Presses GRAB on a counter item and holds it for `n` steps. */
  const grab = (n = 200) => {
    const slot = r.stall(BAKERY).slots.find((s) => s.row === 'counter' && s.item !== null)!.slot;
    r.hold(1, true);
    const ev = [...step([{ k: 'grab', player: 'p1', stall: BAKERY, slot }]), ...run(n)];
    r.hold(1, false);
    return ev;
  };
  r.hold(1, false);
  r.browse(1, BAKERY);
  return { r, m, hooks, step, run, grab };
}

const ends = (ev: SimEvent[]) => ev.flatMap((e) => (e.e === 'holdEnd' ? [e.result] : []));

describe('turnBack', () => {
  /** On a shelf check he picked himself, `left` ticks from its end. */
  function onHisOwnCheck(left: number) {
    const s = setup();
    until(s.r, () => s.m.desk!.task.k === 'serve' && s.m.vx === 0, 600);
    s.m.desk!.served = [...s.m.desk!.queue];
    s.m.spot = 'shelf';
    s.m.facing = -Math.PI / 2;
    s.m.desk!.turn = null;
    s.m.desk!.task = {
      k: 'shelfCheck',
      from: 0,
      to: 0,
      until: s.r.sim.world.tick + left,
      arrived: true,
      moved: true,
    };
    s.step();
    return s;
  }

  it.each([
    ['before his warning', 100, false],
    ['during his warning', 40, true],
  ])('takes over a check he picked himself, %s', (_when, left, warning) => {
    const s = onHisOwnCheck(left);
    expect(s.hooks.turnWarning!(BAKERY) !== null).toBe(warning);
    expect(s.hooks.turnBack!(BAKERY)).toBe(true);
    expect(s.hooks.turnWarning!(BAKERY)).toBeNull();
    expect(ends([...s.run(left), ...s.grab()])).toEqual(['complete']);
  });

  it('keeps his back turned when another customer walks up mid-grab', () => {
    const s = setup();
    until(s.r, () => s.m.desk!.task.k === 'serve' && s.m.vx === 0, 600);
    for (let i = 0; i < 200 && !s.hooks.turnBack!(BAKERY); i++) s.step();
    s.m.x = s.r.sim.content.layout.stalls[BAKERY]!.customer.x1; // as on a check at the shelf's far end
    expect(s.hooks.turnBack!(BAKERY)).toBe(true);
    const slot = s.r.stall(BAKERY).slots.find((x) => x.row === 'counter' && x.item !== null)!.slot;
    s.r.hold(1, true);
    const ev = s.step([{ k: 'grab', player: 'p1', stall: BAKERY, slot }]);
    npcAt(s.r, 2, BAKERY, 0.9);
    expect(ends([...ev, ...s.run(200)])).toEqual(['complete']);
    expect(s.m.desk!.queue).toHaveLength(2);
  });

  it('still lets turnOnHold end the check: he warns, then catches the grab', () => {
    const s = onHisOwnCheck(40);
    expect(s.hooks.turnBack!(BAKERY)).toBe(true);
    s.hooks.turnOnHold!(BAKERY, 'p1');
    expect(ends(s.grab())).toEqual(['caught']);
  });
});

describe('pinAskTurnBack', () => {
  function ask(before?: (s: ReturnType<typeof setup>) => void) {
    const s = setup();
    untilDialog(s.r, s.m);
    before?.(s);
    const slot = s.r.stall(BAKERY).slots.find((x) => x.row === 'shelf' && x.item !== null)!.slot;
    s.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot }]);
    return s;
  }

  it('holds when it lands inside his turn warning', () => {
    const s = ask();
    for (let i = 0; i < 300 && s.hooks.turnWarning!(BAKERY) === null; i++) s.step();
    s.run(30);
    expect(s.hooks.pinAskTurnBack!(BAKERY, 600)).toMatchObject({ warned: true });
    expect(s.hooks.turnWarning!(BAKERY)).toBeNull();
    s.run(60);
    expect(ends(s.grab())).toEqual(['complete']);
    expect(s.hooks.askTurnBack!(BAKERY)).toMatchObject({ phase: 'get' });
  });

  it('pinNextAsk, sent before the ask, pins the fetch on its first step', () => {
    const s = ask(({ hooks }) => hooks.pinNextAsk!(BAKERY, 600));
    const { tick } = s.r.sim.world;
    expect(s.hooks.askPinned!(BAKERY)).toMatchObject({ until: tick + 600 });
    s.run(220); // past the longest roll (3.4 s)
    expect(s.hooks.askTurnBack!(BAKERY)).toMatchObject({ until: tick + 600, phase: 'get' });
  });
});

describe('brokeShoppers', () => {
  it('leaves shoppers unable to buy, so the counter keeps its items', () => {
    const s = setup();
    const c = npcAt(s.r, 2, BAKERY, 0.9);
    const items = () => s.r.stall(BAKERY).slots.filter((x) => x.item !== null).length;
    const buy = () => {
      const world = s.r.sim.world;
      const ctx = {
        world,
        content: s.r.sim.content,
        emit: () => {},
        rng: () => ({ int: () => 0 }),
      };
      npcBuy(ctx as never, c, BAKERY);
    };
    c.npc.purse = 1000;
    const full = items();
    buy();
    expect(items()).toBe(full - 1);
    s.hooks.brokeShoppers!();
    s.step();
    buy();
    expect(items()).toBe(full - 1);
  });
});
