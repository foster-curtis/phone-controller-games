// No steal starts while seen (TF14-fix-4; SPEC §6.6, §6.8, §11 #49, E2): a GRAB asks the merchant's
// `seesThief` (faked here), a PICKPOCKET the victim's front arc, when arming and when beginning. A
// refusal does nothing in the game, spends the press and only ends the phone's bar.
import { afterEach, describe, expect, it } from 'vitest';
import { merchants } from '../../merchants';
import { holds } from '../index';
import { citizen, COUNTER_SLOT, harness, STALL, THIEF, VICTIM, type Harness } from './fixtures';

const saved = merchants.seesThief;
afterEach(() => {
  if (saved) merchants.seesThief = saved;
  else delete merchants.seesThief;
});

const char = (h: Harness, id: number) => h.world.characters.find((c) => c.id === id)!;
const grab = (h: Harness) => holds.armGrab(h.ctx, THIEF, STALL, COUNTER_SLOT, 600);
const pocket = (h: Harness) => holds.armPickpocket(h.ctx, THIEF, VICTIM);
const endOnly = [
  { ch: 'phone', player: 'p1', e: 'holdEnd', hold: expect.any(Number), result: 'cancelled' },
];

/** Nothing happened to the thief or the stall, and nothing starts by itself later. */
function expectNoEffect(h: Harness, before: string) {
  expect(JSON.stringify([h.world.characters, h.world.merchants, h.world.stalls])).toBe(before);
  expect(h.world.holds).toEqual([]);
  expect(h.world.holdMachine?.arms ?? []).toEqual([]);
}
const snap = (h: Harness) =>
  JSON.stringify([h.world.characters, h.world.merchants, h.world.stalls]);

describe('E2: GRAB can’t start while the merchant sees the thief', () => {
  it('E2: refused when arming, with no effect; the press never fires later by itself', () => {
    let sees = true;
    merchants.seesThief = () => sees;
    const h = harness();
    const before = snap(h);
    h.input({ hold: true });
    h.stepThen(() => expect(grab(h)).toBe(false));
    expect(h.world.events).toEqual(endOnly);
    expectNoEffect(h, before);
    sees = false; // he looks away with the thumb still down
    for (let i = 0; i < 60; i++) {
      h.step();
      expect(h.world.events).toEqual([]);
    }
    expectNoEffect(h, before);
    // A new press starts.
    h.stepThen(() => expect(grab(h)).toBe(true));
    h.step();
    expect(holds.activeFor(h.world, THIEF)).not.toBeNull();
  });

  it('E2: refused when beginning (he looked between the tap and the hold bit)', () => {
    let sees = false;
    merchants.seesThief = () => sees;
    const h = harness();
    const before = snap(h);
    h.stepThen(() => expect(grab(h)).toBe(true));
    sees = true;
    h.input({ hold: true });
    h.step();
    expect(h.world.events).toEqual(endOnly);
    expectNoEffect(h, before);
    sees = false;
    h.step();
    expectNoEffect(h, before);
  });

  it('E2: a refused press also drops an earlier arm still waiting for the bit', () => {
    let sees = false;
    merchants.seesThief = () => sees;
    const h = harness();
    h.stepThen(() => expect(grab(h)).toBe(true));
    sees = true;
    h.stepThen(() => expect(grab(h)).toBe(false));
    sees = false;
    h.input({ hold: true });
    h.step();
    expect(holds.activeFor(h.world, THIEF)).toBeNull();
  });

  it('E2: a running grab is unaffected; the merchant is asked about this thief at his stall', () => {
    const asked: number[][] = [];
    let sees = false;
    merchants.seesThief = (_w, m, actor) => {
      asked.push([m.stall, actor]);
      return sees;
    };
    const h = harness();
    h.stepThen(() => grab(h));
    h.input({ hold: true });
    h.step();
    const hold = holds.activeFor(h.world, THIEF)!;
    sees = true;
    while (h.world.tick <= hold.endTick) h.step();
    expect(hold.result).toBe('complete');
    expect(new Set(asked.map((a) => a.join()))).toEqual(new Set([`${STALL},${THIEF}`]));
  });

  it('E2: no `seesThief` = not seen', () => {
    delete merchants.seesThief;
    const h = harness();
    expect(grab(h)).toBe(true);
  });
});

describe('E2: PICKPOCKET can’t start on a victim who faces the thief', () => {
  for (const player of [null, 'p2'])
    it(`E2/E4: refused when arming and when beginning (${player ? 'player' : 'NPC'} victim)`, () => {
      const h = harness();
      h.world.characters[1] = citizen(VICTIM, 10, 10, player);
      char(h, VICTIM).facing = Math.PI;
      let before = snap(h);
      h.input({ hold: true });
      h.stepThen(() => expect(pocket(h)).toBe(false));
      expect(h.world.events).toEqual(endOnly);
      expectNoEffect(h, before);
      // Armed at his back, he turns before it begins.
      char(h, VICTIM).facing = 0;
      h.stepThen(() => expect(pocket(h)).toBe(true));
      char(h, VICTIM).facing = Math.PI;
      before = snap(h);
      h.step();
      expect(h.world.events).toEqual(endOnly);
      expectNoEffect(h, before);
    });

  it('E2: a bystander facing the thief never blocks a start', () => {
    const h = harness();
    const by = citizen(9, 8.5, 10, null); // behind the thief, looking at him
    h.world.characters.push(by);
    h.input({ hold: true });
    h.stepThen(() => expect(pocket(h)).toBe(true));
    h.step();
    expect(holds.activeFor(h.world, THIEF)).not.toBeNull();
  });
});
