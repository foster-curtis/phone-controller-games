// The start refusal with the real merchant (TF14-fix-5; SPEC §6.6, §6.17, §11 #49, E2/E3): the whole sim
// and the phone router, `merchants.seesThief` unfaked. Facing the thief he greys the stall view and a
// raced GRAB does nothing; once he turns away the view is live and a fresh press completes.
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import type { HostMsg } from '../../../../shared/messages';
import { createPhoneRouter, STALL_VIEW_MIN_MS } from '../../../net/phone';
import {
  BAKERY,
  noGlances,
  WARNING,
  rig,
  tv,
  waiting,
  withLedger,
} from '../../merchants/__tests__/fixtures';
import { THEFT_HOOKS } from '../../stalls';
import type { SimEvent } from '../../types';

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

function setup() {
  const r = rig(1);
  const ledger = withLedger();
  noGlances(r);
  const sent: HostMsg[] = [];
  const router = createPhoneRouter({
    content: CONTENT,
    world: () => r.sim.world,
    ledger: () => null,
    character: () => r.player(1),
    send: (msg) => void sent.push(msg),
    timeScale: () => 1,
    providers: [],
    onReleased: () => {},
  });
  let now = 0;
  const feed = (ev: SimEvent[]) => {
    for (const e of ev) if (e.ch === 'phone') router.event(e, now);
    now += STALL_VIEW_MIN_MS;
    router.flush(now);
    return ev;
  };
  feed(r.browse(1, BAKERY));
  const m = waiting(r);
  let away = false;
  r.pins.push(() => {
    const at = { from: 0, to: 0, until: 1e9, arrived: true, moved: true };
    if (away) m.desk!.task = { k: 'shelfCheck', ...at }; // where he stands, facing his shelf
  });
  const run = (n: number) => Array.from({ length: n }, () => feed(r.step())).flat();
  const slot = r.stall(BAKERY).slots.find((s) => s.row === 'counter' && s.item !== null)!.slot;
  return {
    r,
    m,
    ledger,
    sent,
    run,
    slot,
    turnAway: (on: boolean) => void (away = on),
    grab: () => feed(r.step([{ k: 'grab', player: 'p1', stall: BAKERY, slot }])),
    watched: () => {
      const v = sent.filter((x) => x.t === 'stallView').at(-1);
      return v?.t === 'stallView' ? (v.view?.watched ?? false) : null;
    },
  };
}

describe('E2/E3: a GRAB in front of the real merchant', () => {
  it('E2: refused with no effect while he faces the thief; live and grabbable once he turns away', () => {
    const s = setup();
    const { r, m } = s;
    s.run(5);
    expect(s.watched()).toBe(true);

    // The raced press: the phone still showed it live.
    const thief = r.player(1);
    const before = JSON.stringify([m.suspicion, thief.hotUntil, thief.holdEndedAt]);
    s.sent.length = 0;
    r.hold(1, true);
    const ev = [...s.grab(), ...s.run(120)];
    expect(tv(ev)).toEqual([]); // no shout, glance or alert on the TV
    expect(s.sent).toEqual([{ t: 'holdEnd', id: expect.any(Number), result: 'cancelled' }]);
    expect(r.sim.world.holds).toEqual([]);
    expect(r.sim.world.activations).toBe(0);
    expect(m.shouting).toBeNull();
    expect(JSON.stringify([m.suspicion, thief.hotUntil, thief.holdEndedAt])).toBe(before);

    // He turns away with the thumb still down: live again, but the spent press starts nothing.
    s.turnAway(true);
    s.run(30);
    expect(s.watched()).toBe(false);
    expect(s.sent.some((x) => x.t === 'holdStart')).toBe(false);
    expect(s.ledger.packs.size).toBe(0);

    // A fresh press completes the grab.
    r.hold(1, false);
    s.run(2);
    r.hold(1, true);
    const done = [...s.grab(), ...s.run(300)];
    expect(done).toContainEqual(expect.objectContaining({ e: 'grabbed' }));
    expect(tv(done).some((e) => e.e === 'shout')).toBe(false);
    expect(s.ledger.packs.get('p1')).toHaveLength(1);
  });

  it('E2: refused when he turns to him between the tap and the hold bit', () => {
    const s = setup();
    s.turnAway(true);
    s.run(5);
    s.turnAway(false);
    s.run(WARNING - 5); // his warning first (TF8-fix-7, §11 #51): a tap still arms
    s.grab(); // armed: no hold bit yet
    s.run(10); // he has turned
    s.r.hold(1, true);
    s.sent.length = 0;
    const ev = s.run(60);
    expect(s.sent.map((x) => x.t)).toEqual(['holdEnd']);
    expect(tv(ev).filter((e) => 'by' in e && e.by === s.m.id)).toEqual([]);
    expect(s.r.sim.world.holds).toEqual([]);
  });
});
