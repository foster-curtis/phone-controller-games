// Shoppers warn before they turn (TF14-fix-7; SPEC §6.8, §6.11, §11 #51; F3, F4): each kind of victim turn
// gives the glance's wind-up with the body still as it was, and only a hold still running at the look is
// caught; a bystander who notices does the same; without a live PICKPOCKET hold no shopper ever winds up;
// and players' characters never warn, nor does any of this touch how they move or turn.
import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import type { quietSim } from '../../__tests__/helpers';
import { stepInput } from '../../input';
import * as holds from '../../holds';
import { stepMovement, TURN_HOOKS } from '../../movement';
import { counterPoint, customerSpot } from '../../nav';
import { steer, think } from '../../npc/brain';
import { TUNING } from '../../tuning';
import type { Character, EntityId, PlayerInput, SimEvent } from '../../types';
import { createSim } from '../../world';
import { forceGlance, inFrontArc, isBehind, step } from '../index';
import { harness, holdIn, phoneOf, tvOf, UPPER_Y } from './fixtures';

// Whole rounds are simulated here; how long that takes says nothing about the rules.
vi.setConfig({ testTimeout: 60_000 });

const b = CONTENT.balance;
const ms = (t: number) => Math.round(t / (1000 / 60));
const WINDUP = ms(b.npcGlance.windupMs);
const LOOK = ms(b.npcGlance.lookMs);
const A = 'p1';
const B = 'p2';
const press = new Map([[A, holdIn(true)]]);
const letGo = new Map([[A, holdIn(false)]]);

interface Turn {
  name: string;
  /** Where the victim stands and faces before it turns. */
  at: { x: number; y: number; facing: number };
  /** Direction from the victim to the thief. */
  thief: number;
  /** Sets the victim's mind to make the turn from its next step on. */
  start(n: Character, tick: number): void;
}

const STALL = 2;
/** The end spot, where a thief behind someone arriving along the lane can be on the counter's side. */
const spot = customerSpot(CONTENT.layout, STALL, 0, TUNING.npc.spots);
const counter = counterPoint(CONTENT.layout, STALL);
const toCounter = Math.atan2(counter.y - spot.y, counter.x - spot.x);
/** Across the lane, away from the counter. */
const away = toCounter + Math.PI;
const deg = (d: number) => (d * Math.PI) / 180;
const from = (n: Character, dir: number, d: number) => ({
  x: n.x + Math.cos(dir) * d,
  y: n.y + Math.sin(dir) * d,
});

const TURNS: Turn[] = [
  {
    name: 'stops and looks round',
    at: { x: 20, y: UPPER_Y, facing: 0 },
    thief: deg(125),
    start(n, tick) {
      const nav = n.npc.nav!;
      Object.assign(nav, { moment: 'hesitate', pauseUntil: tick + 60, looks: 1 });
      Object.assign(nav, { lookBase: 0, faceTo: 1.4, lookAt: tick + 40 });
    },
  },
  {
    name: 'turns right round (reverse)',
    at: { x: 20, y: UPPER_Y, facing: 0 },
    thief: Math.PI,
    start(n, tick) {
      const nav = n.npc.nav!;
      Object.assign(nav, { leg: 'back', moment: 'reverse', path: [from(n, Math.PI, 3)] });
      Object.assign(nav, { pauseUntil: tick + 30, looks: 0, lookBase: 0, faceTo: Math.PI });
    },
  },
  {
    name: 'changes its mind and sets off another way (retarget)',
    at: { x: 20, y: UPPER_Y, facing: 0 },
    thief: Math.PI,
    start(n, tick) {
      Object.assign(n.npc.nav!, { leg: 'back', path: [from(n, deg(150), 3)], pauseUntil: tick });
    },
  },
  {
    name: 'arrives at a stall',
    at: { ...spot, facing: toCounter + deg(110) },
    thief: toCounter - deg(50),
    start(n) {
      n.npc.state = 'approaching';
      Object.assign(n.npc.nav!, { leg: 'stall', stall: STALL, spot: 0, path: [] });
    },
  },
  {
    name: 'leaves a stall',
    at: { ...spot, facing: toCounter },
    thief: away,
    start(n, tick) {
      Object.assign(n.npc.nav!, { leg: 'back', path: [from(n, away, 3)], pauseUntil: tick });
    },
  },
];

/** A holding PICKPOCKET on an NPC with a real mind; its own planned glance is out of the way. */
function scene(t: Turn) {
  const h = harness(1);
  const w = h.sim.world;
  const a = h.char(1);
  const n = h.npcAt(t.at.x, t.at.y, t.at.facing, 30);
  const nav = n.npc.nav!;
  n.npc.state = 'wandering';
  Object.assign(nav, { leg: 'back', path: [], alley: -1, faceTo: null, looks: 0, wander: 0 });
  Object.assign(nav, { pauseUntil: 1_000_000, passed: w.stalls.map((s) => s.id), drift: 0 });
  Object.assign(a, from(n, t.thief, 0.75), { facing: 0 });
  /** The sim's step for these two: input, holds, the mind, pickpocket, movement. */
  const tick = (count: number, inputs: Map<string, PlayerInput>, seen?: () => void) => {
    const all: SimEvent[] = [];
    for (let i = 0; i < count; i++) {
      w.events.length = 0;
      const ctx = { ...h.sim.context(), inputs, commands: [] };
      stepInput(ctx);
      holds.step(ctx);
      const rng = ctx.rng(`npc:${n.id}`);
      if (!think(ctx, n, rng)) steer(ctx, n, rng);
      step(ctx);
      stepMovement(ctx);
      all.push(...w.events);
      w.tick += 1;
      seen?.();
    }
    return all;
  };
  tick(3, press);
  const hold = w.holds.find((x) => x.actor === a.id && x.result === null)!;
  expect(hold.target).toEqual({ k: 'pocket', victim: n.id });
  forceGlance(w, hold.id, 1_000_000);
  tick(10, press);
  expect(isBehind(a, n, b)).toBe(true);
  t.start(n, w.tick);
  return { h, w, a, n, tick };
}

describe('F3: an NPC victim warns before it turns onto the thief (SPEC §6.8, §11 #51)', () => {
  for (const t of TURNS) {
    it(`F3: it ${t.name}: wind-up with its back still turned, then the look catches`, () => {
      const { a, n, tick } = scene(t);
      const was = n.facing;
      const ev: SimEvent[] = [];
      let lead = 0;
      while (!n.npc.glance && lead++ < 60) {
        ev.push(...tick(1, press));
        // Never drawn turned, not even on the step the wind-up starts.
        expect(inFrontArc(n, a, b)).toBe(false);
        expect(n.facing).toBeCloseTo(was, 5);
      }
      expect(tvOf(ev)).toEqual([
        { ch: 'tv', e: 'glanceWindup', by: n.id, toward: { x: a.x, y: a.y } },
      ]);
      expect(n.pose).toBe('glanceWindup');
      const wind = tick(WINDUP - 1, press, () => expect(n.facing).toBeCloseTo(was, 5));
      expect(wind).toEqual([]);
      const look = tick(2, press);
      expect(tvOf(look).map((e) => e.e)).toEqual(['glanceLook', 'shout']);
      expect(phoneOf(look, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'caught' });
      expect(phoneOf(look, A).some((e) => e.e === 'pickpocketFailed')).toBe(true);
      expect(n.npc.purse).toBe(30);
    });

    it(`F3: it ${t.name}: let go in time and nothing happens but the turn it meant to make`, () => {
      const { a, n, tick } = scene(t);
      const at = { x: n.x, y: n.y };
      const ev: SimEvent[] = [];
      for (let i = 0; i < 60 && !n.npc.glance; i++) ev.push(...tick(1, press));
      ev.push(...tick(WINDUP - 5, press));
      const free = tick(LOOK + 10, letGo);
      expect(tvOf([...ev, ...free]).map((e) => e.e)).toEqual(['glanceWindup', 'glanceLook']);
      expect(phoneOf(free, A).map((e) => e.e)).toEqual(['holdEnd', 'closeCall']);
      expect(n.npc.glance).toBeNull();
      a.x = 5; // out of its way
      const after = tick(60, letGo);
      expect(tvOf(after)).toEqual([]);
      if (n.npc.state === 'browsing') expect(Math.cos(n.facing - toCounter)).toBeCloseTo(1, 5);
      else if (n.npc.nav!.leg === 'back' && t.name !== TURNS[0]!.name)
        expect(Math.hypot(n.x - at.x, n.y - at.y)).toBeGreaterThan(0.5);
    });
  }

  it('F3: the hold stays valid through the wind-up and may complete', () => {
    const { n, h, w, tick } = scene(TURNS[1]!);
    const hold = w.holds[0]!;
    n.npc.nav!.faceTo = null;
    n.npc.nav!.pauseUntil = 1_000_000;
    tick(hold.endTick - w.tick - 30, press);
    TURNS[1]!.start(n, w.tick);
    const ev = tick(WINDUP + LOOK + 30, press);
    expect(phoneOf(ev, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'complete' });
    expect(phoneOf(ev, A).some((e) => e.e === 'pickpocketed')).toBe(true);
    expect(tvOf(ev).map((e) => e.e)).toEqual(['glanceWindup', 'glanceLook']);
    expect(h.sim.world.activations).toBe(0);
  });

  it('F3: one warning a hold: the planned glance is spent, a running one isn’t repeated', () => {
    for (const planned of [0, 20]) {
      const { n, w, tick } = scene(TURNS[1]!);
      forceGlance(w, w.holds[0]!.id, w.tick + planned);
      const ev = tick(WINDUP + LOOK, press);
      const wind = tvOf(ev).filter((e) => e.e === 'glanceWindup');
      expect(wind).toHaveLength(1);
      expect(tvOf(ev).filter((e) => e.e === 'shout')).toMatchObject([{ by: n.id }]);
    }
  });

  it('F3: a turn that leaves the thief beside it only breaks the hold: no warning, no close call', () => {
    const { n, tick } = scene({ ...TURNS[1]!, start: () => {} });
    n.facing = Math.PI / 2;
    const ev = tick(5, press);
    expect(phoneOf(ev, A)).toMatchObject([{ e: 'holdEnd', result: 'cancelled' }]);
    expect(tvOf(ev)).toEqual([]);
  });
});

describe('F3: a bystander who notices warns the same way (SPEC §6.8, §11 #51)', () => {
  /** A behind player B, `count` NPCs facing A in range, until one of them winds up. */
  function noticed(count = 1) {
    for (let i = 0; i < 300; i++) {
      const h = harness(2);
      const a = h.char(1);
      Object.assign(h.char(2), { x: 20, y: UPPER_Y, facing: 0 });
      Object.assign(a, { x: 19.3, y: UPPER_Y, facing: 0 });
      h.sim.world.nextId += i;
      const by = Array.from({ length: count }, (_, k) =>
        h.npcAt(a.x - k * 0.9, UPPER_Y + 1.5, Math.atan2(-1.5, k * 0.9)),
      );
      const ev = h.tick(5, press);
      const who = by.find((c) => c.npc.glance);
      if (who) return { h, a, who, ev };
    }
    throw new Error('nobody noticed');
  }

  it('F3: wind-up toward the thief, then the look catches his hold on someone else', () => {
    const { h, a, who, ev } = noticed();
    expect(tvOf(ev)).toMatchObject([{ e: 'glanceWindup', by: who.id, toward: { x: a.x } }]);
    expect(tvOf(h.tick(WINDUP - 5, press))).toEqual([]);
    const look = h.tick(6, press);
    expect(tvOf(look).map((e) => e.e)).toEqual(['glanceLook', 'shout']);
    expect(tvOf(look)[1]).toMatchObject({ by: who.id, at: a.id });
    expect(phoneOf(look, A).find((e) => e.e === 'holdEnd')).toMatchObject({ result: 'caught' });
    expect(phoneOf([...ev, ...look], B)).toEqual([]);
  });

  it('F3: let go during it: a close call, no shout; a new hold isn’t the one it noticed', () => {
    const { h, ev } = noticed();
    ev.push(...h.tick(30, press), ...h.tick(3, letGo));
    expect(phoneOf(ev, A).filter((e) => e.e === 'closeCall')).toMatchObject([
      { cause: 'npcGlance' },
    ]);
    const again = h.tick(WINDUP + LOOK, press);
    expect(tvOf(again).map((e) => e.e)).toEqual(['glanceLook']);
    expect(phoneOf(again, A).some((e) => e.e === 'pickpocketFailed')).toBe(false);
  });

  it('F3: at most one bystander warns per hold', () => {
    for (let i = 0; i < 5; i++) {
      const { h, ev } = noticed(3);
      ev.push(...h.tick(WINDUP - 10, press));
      expect(tvOf(ev).filter((e) => e.e === 'glanceWindup')).toHaveLength(1);
    }
  });

  it('F3: one picking up a coin can’t glance, so it doesn’t notice', () => {
    for (let i = 0; i < 60; i++) {
      const h = harness(2);
      Object.assign(h.char(2), { x: 20, y: UPPER_Y, facing: 0 });
      Object.assign(h.char(1), { x: 19.3, y: UPPER_Y, facing: 0 });
      h.sim.world.nextId += i;
      const c = h.npcAt(19.3, UPPER_Y + 1.5, -Math.PI / 2);
      c.npc.state = 'pickingUp';
      c.activity = { k: 'pickingUp', coin: 1, stage: 'look', until: 1_000_000 };
      expect(tvOf(h.tick(100, press))).toEqual([]);
    }
  });
});

/** A 90 s round of play with the real crowd: `inputs` per step; every step's events go to `each`. */
function round(
  seed: number,
  inputs: (w: ReturnType<typeof quietSim>['world'], i: number) => Map<string, PlayerInput>,
  each: (w: ReturnType<typeof quietSim>['world'], ev: readonly SimEvent[]) => void,
) {
  const sim = createSim({
    seed,
    round: 1,
    players: [A, B].map((id) => ({ id, side: { kind: 'player', id } })),
    openStalls: [0, 1, 2, 4, 5, 6, 8],
    guards: 0,
  });
  for (let i = 0; i < 90 * 60; i++) {
    sim.step(inputs(sim.world, i));
    each(sim.world, sim.world.events);
  }
}

describe('F4: nothing gives players away (SPEC §6.11, §11 #51)', () => {
  for (const seed of [3, 11, 27])
    it(`F4: a round with no PICKPOCKET hold: no shopper ever winds up (seed ${seed})`, () => {
      let turns = 0;
      const last = new Map<EntityId, number>();
      round(
        seed,
        (_, i) => {
          const dir = Math.floor(i / 90) * 2.4;
          const move = { x: Math.cos(dir) * 0.6, y: Math.sin(dir) * 0.6 };
          return new Map([[A, holdIn(false, move)]]);
        },
        (w, ev) => {
          expect(w.holds).toEqual([]);
          const shoppers = new Set(w.characters.map((c) => c.id));
          expect(
            ev.filter((e) => e.ch === 'tv' && e.e === 'glanceWindup' && shoppers.has(e.by)),
          ).toEqual([]);
          for (const c of w.characters) {
            expect(c.npc.glance).toBeNull();
            if (Math.cos(c.facing - (last.get(c.id) ?? c.facing)) < 0) turns++;
            last.set(c.id, c.facing);
          }
        },
      );
      expect(turns).toBeGreaterThan(20); // and they did turn right round
    });

  for (const seed of [5, 19, 42])
    it(`F3, F4: a thief at shoppers’ backs all round: no shout without a warning, no warning without a hold (seed ${seed})`, () => {
      const warned = new Map<EntityId, number>();
      const seen = { warnings: 0, shouts: 0, coins: 0 };
      let live = false;
      round(
        seed,
        (w, i) => {
          const a = w.characters.find((c) => c.id === 1)!;
          const held = w.holds.find((h) => h.actor === 1 && h.result === null);
          const t = held?.target;
          const v =
            t?.k === 'pocket'
              ? w.characters.find((c) => c.id === t.victim)
              : w.characters.filter((c) => c.control.k === 'npc' && c.activity.k === 'free')[
                  Math.floor(i / 200) % 5
                ];
          // He sticks to its back, so he never walks into its front arc himself.
          if (v && a.activity.k !== 'caught')
            Object.assign(a, {
              x: v.x - Math.cos(v.facing) * 0.75,
              y: v.y - Math.sin(v.facing) * 0.75,
              facing: v.facing,
            });
          return new Map([[A, holdIn(i % 200 > 20)]]);
        },
        (w, ev) => {
          const now = w.holds.some((h) => h.kind === 'pickpocket');
          for (const e of ev) {
            if (e.ch !== 'tv') continue;
            const c = 'by' in e ? w.characters.find((x) => x.id === e.by) : undefined;
            if (!c) continue;
            if (e.e === 'glanceWindup') {
              expect(live || now).toBe(true);
              expect(c.control.k).toBe('npc');
              warned.set(c.id, w.tick);
              seen.warnings++;
            } else if (e.e === 'shout') {
              if (c.npc.state === 'pickingUp') seen.coins++;
              else
                expect(w.tick - (warned.get(c.id) ?? -Infinity)).toBeLessThanOrEqual(
                  WINDUP + LOOK + 1,
                );
              seen.shouts++;
            }
          }
          live = now;
        },
      );
      expect(seen.warnings).toBeGreaterThan(0);
      expect(seen.shouts).toBeGreaterThan(0);
    });

  it('F4: a player victim and a player bystander never wind up, whoever drives them', () => {
    for (const k of ['player', 'takeover', 'walkOn'] as const) {
      const h = harness(3);
      const v = h.char(2);
      const by = h.char(3);
      Object.assign(h.char(1), { x: 19.3, y: UPPER_Y, facing: 0 });
      Object.assign(v, { x: 20, y: UPPER_Y, facing: 0 });
      Object.assign(by, { x: 19.3, y: UPPER_Y + 1.5, facing: -Math.PI / 2 });
      for (const c of [v, by])
        c.control =
          k === 'walkOn'
            ? { k, playerId: `p${c.id}`, handOffAt: 1_000_000 }
            : { k, playerId: `p${c.id}` };
      const ev = h.tick(60, press);
      v.npc.nav!.faceTo = Math.PI;
      ev.push(...h.tick(10, press));
      v.facing = Math.PI;
      ev.push(...h.tick(WINDUP + LOOK, press));
      expect(tvOf(ev)).toEqual([]);
      expect([v.npc.glance, by.npc.glance]).toEqual([null, null]);
      expect(v.facing).toBe(Math.PI);
    }
  });

  it('F4: a robbed player moves and turns exactly as without the turn hook, step by step', () => {
    const run = () => {
      const h = harness(2);
      const v = h.char(2);
      Object.assign(h.char(1), { x: 19.3, y: UPPER_Y, facing: 0 });
      Object.assign(v, { x: 20, y: UPPER_Y, facing: 0 });
      const trace: unknown[] = [];
      let held = false;
      for (let i = 0; i < 240; i++) {
        // Walks on, turns straight round onto the thief, then circles.
        const dir = i < 40 ? 0 : i < 90 ? Math.PI : i / 15;
        const move = { x: Math.cos(dir) * 0.7, y: Math.sin(dir) * 0.7 };
        h.tick(1, new Map([...press, [B, holdIn(false, move)]]));
        held ||= h.sim.world.holds.length > 0;
        trace.push(
          h.sim.world.characters.map((c) => [c.x, c.y, c.vx, c.vy, c.facing, c.gait, c.pose]),
        );
      }
      expect(held).toBe(true);
      return trace;
    };
    const withHook = run();
    const hooks = TURN_HOOKS.splice(0);
    try {
      expect(hooks.length).toBeGreaterThan(0);
      expect(run()).toEqual(withHook);
    } finally {
      TURN_HOOKS.push(...hooks);
    }
  });

  it('F4: the turn hook is never given a player’s character', () => {
    const got = new Set<string>();
    const spy = (_: unknown, c: Character) => void got.add(c.control.k);
    TURN_HOOKS.push(spy);
    try {
      const h = harness(3);
      h.char(2).control = { k: 'takeover', playerId: B };
      h.char(3).control = { k: 'walkOn', playerId: 'p3', handOffAt: 1_000_000 };
      h.npcAt(25, UPPER_Y);
      h.tick(3);
    } finally {
      TURN_HOOKS.splice(TURN_HOOKS.indexOf(spy), 1);
    }
    expect([...got]).toEqual(['npc']);
  });
});
