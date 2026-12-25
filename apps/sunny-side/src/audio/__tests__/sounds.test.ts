// The shipped bank passes bank lint (SPEC §6.10): no clipping, silence or broken references.
import { assertBankClean } from '@pcg/audio-kit/lint';
import { describe, expect, it } from 'vitest';
import { bank } from '../sounds';

describe('sunny side sound bank', () => {
  it('is clean under bank lint', () => {
    expect(() => assertBankClean(bank.sounds, { tuning: bank.tuning })).not.toThrow();
  });
});
