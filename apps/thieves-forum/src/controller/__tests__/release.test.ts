// Letting go always registers (TF5-fix-5; SPEC §6.7, §6.17, §12.5): whatever the host changes on the
// phone during a hold, the held control stays in the page (a browser drops the pointer capture of an
// element taken out, even if it's put straight back), or its press ends at once and the next one works.
import { describe, expect, it } from 'vitest';
import { BIT_CATCH, BIT_HOLD, type HostMsg } from '../../shared/messages';
import type { StallView } from '../../shared/viewer/types';
import { syncChildren } from '../holds';
import { STALL } from '../samples';
import { mountApp, pointer, type Rig } from './helpers';

type End = 'pointerup' | 'pointercancel' | 'lostpointercapture';
const tile = (slot: number) => `[data-sheet=stall] [data-slot="${slot}"]`;
const MAIN = '[data-role=main]';
const CATCH = '[data-role=catch]';

const bits = (rig: Rig) => (rig.sent('input').at(-1) as { bits: number }).bits;
const holds = (rig: Rig) => (bits(rig) & BIT_HOLD) !== 0;
const view = (rig: Rig, v: StallView | null) => rig.emit({ t: 'stallView', view: v });
const context = (main: 'pickpocket' | 'pickUp' | null, more = {}): HostMsg => ({
  t: 'context',
  main,
  tossReadyInMs: 0,
  tip: true,
  catch: true,
  ...more,
});
/** The finger comes up (or is taken away) somewhere else on the page. */
const endElsewhere = (type: End = 'pointerup', id = 1) => pointer(document.body, type, id);

const [T0, T1] = STALL.counter as [StallView['counter'][0], StallView['counter'][0]];
const counter = (...items: StallView['counter']): StallView => ({ ...STALL, counter: items });
const HOLD = { id: 1, stall: STALL.stall, slot: 1 };
const extra = { ...T0, slot: 9 };

function atStall(v: StallView = counter(T0, T1)) {
  const rig = mountApp();
  rig.sample('play');
  view(rig, v);
  return rig;
}

/** Runs `change` and reports whether `node` ever left its parent chain during it. */
function leaves(rig: Rig, node: Element, change: () => void): boolean {
  const seen = new MutationObserver(() => {});
  seen.observe(rig.root, { childList: true, subtree: true });
  change();
  const gone = seen.takeRecords().flatMap((r) => [...r.removedNodes]);
  seen.disconnect();
  return gone.some((n) => n.contains(node));
}

describe('a held tile stays in the page while the rest changes', () => {
  const pack: HostMsg = { t: 'bag', bag: 20, pack: [], weight: 0, cap: 15 };
  const cases: [string, (rig: Rig) => void][] = [
    ['an item leaves', (rig) => view(rig, counter(T1))],
    ['an item arrives before it', (rig) => view(rig, counter(extra, T0, T1))],
    ['the items swap', (rig) => view(rig, counter(T1, T0))],
    ['everything else is replaced', (rig) => view(rig, counter(extra, T1, { ...T0, slot: 8 }))],
    ['the back shelf empties', (rig) => view(rig, { ...counter(T0, T1), shelf: [] })],
    ['the banner shows', (rig) => view(rig, { ...counter(T0, T1), watched: true })],
    ['a dialog opens', (rig) => rig.emit({ t: 'dialog', open: true, buy: [], ask: [] })],
    ['a reply opens', (rig) => rig.emit({ t: 'merchantReply', stall: STALL.stall, line: 'Fine.' })],
    [
      'the pack opens and changes',
      (rig) => {
        rig.q('[data-role=coin-pill]').click();
        rig.emit(pack);
      },
    ],
  ];
  it.each(cases)('%s', (_name, change) => {
    const rig = atStall();
    const held = rig.q(tile(1));
    pointer(held, 'pointerdown');
    expect(holds(rig)).toBe(true);
    rig.emit({ ...HOLD, t: 'holdStart', kind: 'grab', durationMs: 1400, elapsedMs: 0 });
    expect(leaves(rig, held, () => change(rig))).toBe(false);
    expect(holds(rig)).toBe(true); // the change alone lets nothing go
    endElsewhere();
    expect(holds(rig)).toBe(false);
    rig.emit({ t: 'holdEnd', id: HOLD.id, result: 'cancelled' });
    const grabs = rig.sent('grab').length;
    view(rig, counter(T0, T1));
    pointer(rig.q(tile(1)), 'pointerdown', 2);
    expect(rig.sent('grab')).toHaveLength(grabs + 1);
    expect(holds(rig)).toBe(true);
  });
});

describe('a held tile that goes away ends its press at once', () => {
  const cases: [string, (rig: Rig) => void][] = [
    ['its item is gone', (rig) => view(rig, counter(T0))],
    ['it moves to the back shelf', (rig) => view(rig, { ...counter(T0), shelf: [T1] })],
    ['the stall view closes', (rig) => view(rig, null)],
    ['another stall’s view opens', (rig) => view(rig, { ...counter(T0, T1), stall: 5 })],
    ['he is taken to the stocks', (rig) => rig.sample('stocks')],
    ['the round ends', (rig) => rig.sample('handsUp')],
  ];
  it.each(cases)('%s', (_name, change) => {
    const rig = atStall();
    pointer(rig.q(tile(1)), 'pointerdown');
    expect(holds(rig)).toBe(true);
    change(rig);
    expect(holds(rig)).toBe(false);
    expect(rig.app.state.press).toBeNull();
    // Back at the stall with the old finger still down: a new press is a new press.
    rig.sample('play');
    view(rig, null);
    view(rig, counter(T0, T1));
    const grabs = rig.sent('grab').length;
    pointer(rig.q(tile(1)), 'pointerdown', 2);
    expect(rig.sent('grab')).toHaveLength(grabs + 1);
    expect(holds(rig)).toBe(true);
    endElsewhere('pointerup', 1); // the old finger lifts: not this press's
    expect(holds(rig)).toBe(true);
    endElsewhere('pointerup', 2);
    expect(holds(rig)).toBe(false);
  });
});

describe('every end of a touch is a release', () => {
  const ends: End[] = ['pointerup', 'pointercancel', 'lostpointercapture'];
  it.each(ends)('%s, on the control or off it', (type) => {
    for (const [sel, bit] of [
      [tile(0), BIT_HOLD],
      [MAIN, BIT_HOLD],
      [CATCH, BIT_CATCH],
    ] as const)
      for (const off of [false, true]) {
        const rig = atStall();
        rig.emit(context('pickpocket'));
        pointer(rig.q(sel), 'pointerdown');
        expect(bits(rig) & bit, sel).toBe(bit);
        rig.advance(1000); // past the shortest Catch! press
        if (off) endElsewhere(type);
        else pointer(rig.q(sel), type);
        expect(bits(rig) & bit, `${sel} ${off}`).toBe(0);
        expect(rig.q(sel).classList.contains('pressed')).toBe(false);
      }
  });
});

describe('the other hold controls', () => {
  it('PICKPOCKET: the button losing or changing its action mid-hold stays enabled until let go', () => {
    for (const main of [null, 'pickUp'] as const) {
      const rig = mountApp();
      rig.sample('play');
      rig.emit(context('pickpocket'));
      const btn = rig.q<HTMLButtonElement>(MAIN);
      pointer(btn, 'pointerdown');
      expect(leaves(rig, btn, () => rig.emit(context(main)))).toBe(false);
      expect(btn.disabled).toBe(false); // a disabled button may never hear the release
      expect(holds(rig)).toBe(true);
      pointer(btn, 'pointerup');
      rig.advance(16);
      expect(holds(rig)).toBe(false);
      expect(btn.disabled).toBe(main === null);
      expect(rig.sent('pickUp')).toHaveLength(0);
    }
  });

  it('PICKPOCKET: a stall view closing beside it doesn’t let it go', () => {
    const rig = atStall();
    rig.emit(context('pickpocket'));
    pointer(rig.q(MAIN), 'pointerdown');
    view(rig, null);
    expect(holds(rig)).toBe(true);
    endElsewhere();
    expect(holds(rig)).toBe(false);
  });

  it('Catch!: turned off under the thumb, it greys but stays enabled until let go', () => {
    const rig = mountApp();
    rig.sample('play');
    rig.emit(context(null));
    const btn = rig.q<HTMLButtonElement>(CATCH);
    pointer(btn, 'pointerdown');
    rig.emit(context(null, { catch: false }));
    expect(btn.disabled).toBe(false);
    expect(btn.getAttribute('aria-disabled')).toBe('true');
    rig.advance(1000);
    pointer(btn, 'pointerup');
    rig.advance(16);
    expect(bits(rig) & BIT_CATCH).toBe(0);
    expect(btn.disabled).toBe(true);
  });

  it('a second finger on another tile neither starts a grab nor lets the first go', () => {
    const rig = atStall();
    pointer(rig.q(tile(0)), 'pointerdown', 1);
    pointer(rig.q(tile(1)), 'pointerdown', 2);
    expect(rig.sent('grab')).toHaveLength(1);
    pointer(rig.q(tile(1)), 'pointerup', 2);
    expect(holds(rig)).toBe(true);
    pointer(rig.q(tile(0)), 'pointerup', 1);
    expect(holds(rig)).toBe(false);
  });
});

it('syncChildren reaches any order without moving the pinned child', () => {
  const orders = (xs: string[]): string[][] =>
    xs.length === 0
      ? [[]]
      : xs.flatMap((x) => orders(xs.filter((y) => y !== x)).map((r) => [x, ...r]));
  for (const from of orders(['a', 'b', 'c', 'd']))
    for (const to of [...orders(['a', 'b', 'c', 'd']), ...orders(['a', 'c', 'e'])]) {
      const row = document.createElement('div');
      const els = new Map([...'abcde'].map((k) => [k, document.createElement('i')]));
      row.append(...from.map((k) => els.get(k)!));
      const seen = new MutationObserver(() => {});
      seen.observe(row, { childList: true });
      syncChildren(
        row,
        to.map((k) => els.get(k)!),
        els.get('c'),
      );
      const moved = seen.takeRecords().flatMap((r) => [...r.removedNodes]);
      expect(moved).not.toContain(els.get('c'));
      expect([...row.children]).toEqual(to.map((k) => els.get(k)));
    }
});
