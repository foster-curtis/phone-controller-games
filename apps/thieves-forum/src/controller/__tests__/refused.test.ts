// A refused start on the phone (TF14-fix-6; SPEC §6.6, §6.17, §12.3, §11 #49): the host's `holdEnd
// cancelled` for a hold that never started takes the bar away under a thumb still down, with no toast,
// and the press stays spent until release. Holds the host did start end as before.
import { describe, expect, it } from 'vitest';
import type { HostMsg } from '../../shared/messages';
import { createHoldEstimator } from '../hold';
import { STALL } from '../samples';
import { mountApp, pointer } from './helpers';

const KINDS = {
  grab: { control: '[data-slot="0"]', bar: '[data-slot="0"] .hold-bar' },
  pickpocket: { control: '[data-role=main]', bar: '.main-bar' },
} as const;
type Kind = keyof typeof KINDS;

function setup(kind: Kind) {
  const rig = mountApp({ estimator: createHoldEstimator() });
  rig.sample('play');
  if (kind === 'grab') rig.emit({ t: 'stallView', view: STALL });
  else rig.emit({ t: 'context', main: kind, tossReadyInMs: 0, tip: true, catch: false });
  const { control, bar } = KINDS[kind];
  const start = (id: number): HostMsg => ({
    t: 'holdStart',
    id,
    kind,
    durationMs: 1400,
    elapsedMs: 0,
    ...(kind === 'grab' ? { stall: STALL.stall, slot: 0 } : {}),
  });
  return {
    rig,
    start,
    down: () => pointer(rig.q(control), 'pointerdown'),
    up: () => pointer(rig.q(control), 'pointerup'),
    /** The bar's percentage, or null when no bar shows. */
    bar: () => (rig.q(bar).hidden ? null : rig.q(bar).dataset.progress),
    toasts: () => document.querySelectorAll('.pcg-toast').length,
  };
}

for (const kind of ['grab', 'pickpocket'] as const)
  describe(`a refused ${kind} start`, () => {
    it('clears the bar at once with the thumb still down, no toast, and stays spent', () => {
      const s = setup(kind);
      s.down();
      s.rig.advance(200);
      expect(s.bar()).not.toBeNull();
      s.rig.emit({ t: 'holdEnd', id: 1, result: 'cancelled' });
      expect(s.bar()).toBeNull();
      s.rig.advance(3000);
      expect(s.bar()).toBeNull();
      expect(s.toasts()).toBe(0);
      const grabs = s.rig.sent('grab').length;
      s.down(); // still the same press
      expect(s.bar()).toBeNull();
      expect(s.rig.sent('grab')).toHaveLength(grabs);
      // Released, a fresh press shows its bar again.
      s.up();
      s.down();
      s.rig.emit(s.start(2));
      s.rig.advance(700);
      expect(s.bar()).toBe('50');
    });

    it('a refusal that arrives after a newer press doesn’t hide that press’s hold', () => {
      const s = setup(kind);
      s.down();
      s.up();
      s.down();
      s.rig.emit({ t: 'holdEnd', id: 1, result: 'cancelled' }, s.start(2));
      s.rig.advance(700);
      expect(s.bar()).toBe('50');
    });

    it('started holds end as before: complete stays full a moment, cancelled and caught clear', () => {
      for (const result of ['complete', 'cancelled', 'caught'] as const) {
        const s = setup(kind);
        s.down();
        s.rig.emit(s.start(1));
        s.rig.advance(700);
        s.rig.emit({ t: 'holdEnd', id: 1, result });
        expect(s.bar(), result).toBe(result === 'complete' ? '100' : null);
        s.rig.advance(600);
        expect(s.bar(), result).toBeNull();
        expect(s.toasts()).toBe(0);
      }
    });
  });
