// The watched state on the phone (SPEC §6.17, §11 #49, E3): greyed steal controls and a banner; a hold
// the host is timing is left alone.
import { describe, expect, it } from 'vitest';
import { BIT_HOLD, type HostMsg } from '../../shared/messages';
import { createHoldEstimator } from '../hold';
import { STALL } from '../samples';
import { mountApp, pointer, type Rig } from './helpers';

const view = (watched: boolean): HostMsg => ({ t: 'stallView', view: { ...STALL, watched } });
const context = (watched: boolean): HostMsg => ({
  t: 'context',
  main: 'pickpocket',
  watched,
  tossReadyInMs: 0,
  tip: true,
  catch: false,
});
const holdBit = (rig: Rig) =>
  (rig.client.sent as { t: string; bits?: number }[]).filter((m) => m.t === 'input').at(-1)!.bits! &
  BIT_HOLD;
const tile = (rig: Rig, slot = 0) => rig.q(`[data-slot="${slot}"]`);
const bar = (rig: Rig, slot = 0) => rig.q(`[data-slot="${slot}"] .hold-bar`);
const main = (rig: Rig) => rig.q<HTMLButtonElement>('[data-role=main]');
const start = (kind: 'grab' | 'pickpocket'): HostMsg => ({
  t: 'holdStart',
  id: 1,
  kind,
  durationMs: 1400,
  elapsedMs: 0,
  ...(kind === 'grab' ? { stall: STALL.stall, slot: 0 } : {}),
});

function mount(): Rig {
  const rig = mountApp({ estimator: createHoldEstimator() });
  rig.sample('play');
  return rig;
}

describe('E3 watched stall', () => {
  it('greys free tiles with a banner and starts nothing; the rest stays usable', () => {
    const rig = mount();
    rig.emit(view(true));
    const note = rig.q('[data-sheet=stall] .watch-banner');
    expect(note.textContent).toBe('The merchant is watching');
    expect(note.getAttribute('aria-live')).toBe('polite');
    expect(tile(rig).getAttribute('aria-disabled')).toBe('true');
    expect(tile(rig).classList.contains('dim')).toBe(true);
    pointer(tile(rig), 'pointerdown');
    expect(rig.sent('grab')).toHaveLength(0);
    expect(bar(rig).hidden).toBe(true);
    pointer(tile(rig), 'pointerup');
    rig.emit({
      t: 'dialog',
      open: true,
      buy: [{ item: 'honey-jar', name: 'Honey jar', price: 8 }],
      ask: [{ slot: 4, item: 'honey-cake', name: 'Honey cake' }],
    });
    rig.q('[data-pick=ask]').click();
    rig.q('[data-sheet=dialog] [data-slot="4"]').click();
    expect(rig.sent('dialog')).toHaveLength(1);

    rig.emit(view(false));
    expect(note.textContent).toBe('');
    expect(tile(rig).getAttribute('aria-disabled')).toBe('false');
    expect(tile(rig).classList.contains('dim')).toBe(false);
  });

  it('never greys or cancels a hold the host started', () => {
    const rig = mount();
    rig.emit(view(false));
    pointer(tile(rig), 'pointerdown');
    rig.emit(start('grab'));
    rig.emit(view(true));
    expect(tile(rig).getAttribute('aria-disabled')).toBe('false');
    expect(tile(rig).classList.contains('dim')).toBe(false);
    expect(tile(rig, 1).getAttribute('aria-disabled')).toBe('true');
    rig.advance(700);
    expect(bar(rig).dataset.progress).toBe('50');
    expect(holdBit(rig)).toBe(BIT_HOLD);
    rig.emit({ t: 'holdEnd', id: 1, result: 'cancelled' });
    expect(tile(rig).getAttribute('aria-disabled')).toBe('true');
  });

  it('resets a press the host never started as soon as the watched view arrives', () => {
    const rig = mount();
    rig.emit(view(false));
    pointer(tile(rig), 'pointerdown');
    rig.advance(100);
    expect(bar(rig).hidden).toBe(false);
    rig.emit(view(true));
    expect(bar(rig).hidden).toBe(true);
    expect(holdBit(rig)).toBe(0);
    // The press is spent: nothing restarts when he looks away with the thumb still down.
    rig.emit(view(false));
    expect(bar(rig).hidden).toBe(true);
    pointer(tile(rig), 'pointerup');
    pointer(tile(rig), 'pointerdown');
    expect(rig.sent('grab')).toHaveLength(2);
  });
});

describe('E3 watched pickpocket', () => {
  it('greys PICKPOCKET with a banner and starts nothing', () => {
    const rig = mount();
    rig.emit(context(true));
    const note = rig.q('.main-watch');
    expect(main(rig).textContent).toBe('PICKPOCKET');
    expect(main(rig).getAttribute('aria-disabled')).toBe('true');
    expect(note.textContent).toBe('They\u2019re watching you');
    expect(note.getAttribute('aria-live')).toBe('polite');
    pointer(main(rig), 'pointerdown');
    expect(rig.q('.main-bar').hidden).toBe(true);
    expect(holdBit(rig)).toBe(0);
    pointer(main(rig), 'pointerup');
    rig.emit(context(false));
    expect(note.textContent).toBe('');
    expect(main(rig).getAttribute('aria-disabled')).toBe('false');
  });

  it('never greys or cancels a hold the host started', () => {
    const rig = mount();
    rig.emit(context(false));
    pointer(main(rig), 'pointerdown');
    rig.emit(start('pickpocket'));
    rig.emit(context(true));
    expect(main(rig).getAttribute('aria-disabled')).toBe('false');
    expect(rig.q('.main-watch').textContent).toBe('');
    rig.advance(700);
    expect(rig.q('.main-bar').dataset.progress).toBe('50');
    expect(holdBit(rig)).toBe(BIT_HOLD);
  });

  it('resets a press the host never started', () => {
    const rig = mount();
    rig.emit(context(false));
    pointer(main(rig), 'pointerdown');
    rig.advance(100);
    expect(rig.q('.main-bar').hidden).toBe(false);
    rig.emit(context(true));
    expect(rig.q('.main-bar').hidden).toBe(true);
    expect(holdBit(rig)).toBe(0);
  });
});
