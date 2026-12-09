// PICK UP on the phone (SPEC §6.9, §6.17; BUILD_PLAN TF13-fix-1, D9): first in priority, labelled
// PICK UP, and a tap sends `pickUp` (no hold). jsdom.
import { describe, expect, it } from 'vitest';
import { MAIN_LABEL, resolveMain } from '../state';
import { mountApp, pointer } from './helpers';

describe('PICK UP main button', () => {
  it('wins over SELL and PICKPOCKET and reads PICK UP', () => {
    expect(resolveMain(['pickpocket', 'sell', 'pickUp'])).toBe('pickUp');
    expect(resolveMain(['pickpocket', 'pickUp'])).toBe('pickUp');
    expect(MAIN_LABEL.pickUp).toBe('PICK UP');
  });

  it('a tap sends pickUp', () => {
    const rig = mountApp();
    rig.sample('pickUp');
    const main = rig.q<HTMLButtonElement>('[data-role=main]');
    expect(main.dataset.main).toBe('pickUp');
    expect(main.textContent).toBe('PICK UP');
    expect(main.disabled).toBe(false);
    pointer(main, 'pointerdown');
    pointer(main, 'pointerup');
    expect(rig.sent('pickUp')).toEqual([{ t: 'pickUp' }]);
  });
});
