// Watched (TF14-fix-4; SPEC §6.8, §6.17, §11 #49; E2–E4): no pickpocket starts on someone facing the
// thief, a wind-up doesn't block, running holds behave as before, and the phone's greyed PICKPOCKET is
// the same for NPC and player victims in condition, timing and payload.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import type { HostMsg } from '../../../../shared/messages';
import { createPhoneRouter } from '../../../net/phone';
import { loadContextProviders, mainContext } from '../../../net/registry';
import type { Activity, Character } from '../../types';
import { harness, holdIn, phoneOf, tvOf, UPPER_Y, type PHarness } from './fixtures';

const b = CONTENT.balance;
const A = 'p1';
const AFTER = Math.round(b.pickpocket.watchedAfterMs / (1000 / 60));
const providers = loadContextProviders();
const press = new Map([[A, holdIn(true)]]);

type Who = 'NPC' | 'player';

/** A at x 19.3; the victim at x 20 with its back to A (facing +x), or facing it. */
function setup(who: Who, facing = 0) {
  const h = harness(who === 'player' ? 2 : 1);
  const a = h.char(1);
  Object.assign(a, { x: 19.3, y: UPPER_Y, facing: 0 });
  const v = who === 'player' ? h.char(2) : h.npcAt(20, UPPER_Y);
  Object.assign(v, { x: 20, y: UPPER_Y, facing });
  return { h, a, v };
}

const main = (h: PHarness, a: Character) =>
  mainContext(providers, { world: h.sim.world, character: a, content: CONTENT });
const GREY = { main: 'pickpocket', watched: true };
const LIVE = { main: 'pickpocket', watched: false };
const BLANK = { main: null, watched: false };

describe('E2: no pickpocket start while the victim faces the thief', () => {
  for (const who of ['NPC', 'player'] as const)
    it(`E2: a raced press does nothing and is spent, even once the ${who} turns away`, () => {
      const { h, a, v } = setup(who, Math.PI);
      const ev = h.tick(1, press);
      expect(ev).toEqual([
        { ch: 'phone', player: A, e: 'holdEnd', hold: expect.any(Number), result: 'cancelled' },
      ]);
      ev.length = 0;
      ev.push(...h.tick(20, press));
      v.facing = 0;
      ev.push(...h.tick(60, press));
      expect(ev).toEqual([]);
      expect(h.sim.world.holds).toEqual([]);
      expect([a.hotUntil, a.holdEndedAt, h.sim.world.activations]).toEqual([-1, -1, 0]);
      // A new press at its back starts.
      h.tick(1);
      expect(phoneOf(h.tick(2, press), A).map((e) => e.e)).toEqual(['holdStart']);
    });

  it('E2: starting during a wind-up is allowed', () => {
    const { h, a, v } = setup('NPC');
    v.npc.glance = { stage: 'windup', at: a.id, until: h.sim.world.tick + 60 };
    const ev = h.tick(3, press);
    expect(phoneOf(ev, A).map((e) => e.e)).toEqual(['holdStart']);
  });

  it('E2: turning mid-hold is as before: an NPC catches, a player only breaks it', () => {
    for (const who of ['NPC', 'player'] as const) {
      const { h, v } = setup(who);
      h.tick(5, press);
      v.facing = Math.PI;
      const ev = h.tick(2, press);
      expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({
        result: who === 'NPC' ? 'caught' : 'cancelled',
      });
      expect(tvOf(ev).some((e) => e.e === 'shout')).toBe(who === 'NPC');
    }
  });
});

describe('E3: the greyed PICKPOCKET context', () => {
  it('E3: shows after watchedAfterMs of being faced in reach, clears at once', () => {
    const { h, a, v } = setup('NPC', Math.PI);
    h.tick(AFTER - 1);
    expect(main(h, a)).toEqual(BLANK);
    h.tick(1);
    expect(main(h, a)).toEqual(GREY);
    v.facing = Math.PI / 2; // turned aside: cleared with no step in between
    expect(main(h, a)).toEqual(BLANK);
    h.tick(1);
    v.facing = Math.PI; // back: the delay starts again
    h.tick(AFTER - 1);
    expect(main(h, a)).toEqual(BLANK);
    h.tick(1);
    expect(main(h, a)).toEqual(GREY);
    a.x = 20 - b.pickpocket.reach - 0.05;
    expect(main(h, a)).toEqual(BLANK);
  });

  it('E3: the delay is per watcher, so passing one face after another never flashes', () => {
    const { h, a, v } = setup('NPC', Math.PI);
    const second = h.npcAt(19.3, UPPER_Y + 0.7, 0);
    h.tick(AFTER - 2);
    v.facing = 0;
    a.browseAt = null;
    second.facing = -Math.PI / 2;
    v.x = 25;
    h.tick(AFTER - 2);
    expect(main(h, a)).toEqual(BLANK);
    h.tick(2);
    expect(main(h, a)).toEqual(GREY);
  });

  it('E3: a live target behind the back wins over someone facing him', () => {
    const { h, a } = setup('NPC');
    h.npcAt(18.6, UPPER_Y, 0); // behind A, facing A
    h.tick(AFTER + 5);
    expect(main(h, a)).toEqual(LIVE);
  });

  it('E3: a running pickpocket is never greyed by a bystander who faces him', () => {
    const { h, a } = setup('player');
    h.tick(3, press);
    const by = h.npcAt(18.6, UPPER_Y, 0);
    by.control = { k: 'player', playerId: 'p9' }; // players never roll to catch
    h.tick(AFTER + 5, press);
    expect(a.activity.k).toBe('holding');
    expect(main(h, a)).toEqual(LIVE);
  });

  it('E3: not for merchants, guards, busy characters, or a thief at a stall', () => {
    const { h, a, v } = setup('NPC', Math.PI);
    const at = { x: 20, y: UPPER_Y, facing: Math.PI };
    const states: Activity[] = [
      { k: 'caught', until: 1e9 },
      { k: 'stocks', slot: 0, until: 1e9 },
      { k: 'handsUp' },
      { k: 'entering', entry: v.npc.goal as never },
      { k: 'leaving' },
    ];
    h.tick(AFTER + 1);
    for (const activity of states) {
      v.activity = activity;
      expect(main(h, a), activity.k).toEqual(BLANK);
    }
    v.activity = { k: 'free' };
    expect(main(h, a)).toEqual(GREY);
    a.browseAt = 0;
    expect(main(h, a)).toEqual(BLANK);
    a.browseAt = null;
    v.x = 30;
    Object.assign(h.sim.world.merchants[0]!, at);
    h.tick(AFTER + 1);
    expect(main(h, a)).toEqual(BLANK);
  });
});

describe('E4: the watched state never tells a player from a shopper', () => {
  /** Every context message A's phone gets over a fixed script of victim turns and moves. */
  function script(who: Who) {
    const { h, a, v } = setup(who, Math.PI);
    const sent: { tick: number; msg: HostMsg }[] = [];
    const t0 = h.sim.world.tick;
    const router = createPhoneRouter({
      content: CONTENT,
      world: () => h.sim.world,
      ledger: () => h.ledger,
      character: (p) => (p === A ? a : null),
      send: (msg, to) => {
        if (to === A) sent.push({ tick: h.sim.world.tick - t0, msg });
      },
      timeScale: () => 1,
      providers,
      onReleased: () => {},
    });
    const beats: [Partial<Character>, number][] = [
      [{}, AFTER + 5],
      [{ facing: 0 }, 10],
      [{ facing: Math.PI }, AFTER - 1],
      [{ facing: Math.PI / 2 }, 5],
      [{ facing: Math.PI * 0.7 }, AFTER + 3],
      [{ x: 20.6 }, 4],
      [{ x: 20 }, AFTER + 3],
    ];
    for (const [change, ticks] of beats) {
      Object.assign(v, change);
      for (let i = 0; i < ticks; i++) {
        h.tick(1);
        router.flush(h.sim.world.tick);
      }
    }
    return sent;
  }

  it('E4: same condition, timing and payload for an NPC and a player victim', () => {
    const npc = script('NPC');
    expect(npc.filter((s) => s.msg.t === 'context' && s.msg.watched)).toHaveLength(3);
    expect(script('player')).toEqual(npc);
  });

  it('E4: an NPC’s glance, mood and errand change nothing', () => {
    const { h, a, v } = setup('NPC', Math.PI);
    h.tick(AFTER);
    v.npc.alertUntil = 1e9;
    v.npc.state = 'pickingUp';
    v.npc.purse = 0;
    v.npc.glance = { stage: 'look', at: 999, until: 1e9 };
    expect(main(h, a)).toEqual(GREY);
    v.facing = 0;
    expect(main(h, a)).toEqual(LIVE);
  });
});
