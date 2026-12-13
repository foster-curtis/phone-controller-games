// Bank lint (SPEC §6.10): renders every entry headlessly and reports clipping, near-silence, NaN,
// bad lengths and broken step references. A test helper for each game's bank, and the sound lab's
// live readout. Entry point `@pcg/audio-kit/lint`. AU0 stub; AU1 implements it.
import type { LintOptions, LintResult, SoundBank } from '../types';

/** One result per entry, in bank order. */
export function lintBank(_bank: SoundBank, _options?: LintOptions): LintResult[] {
  throw new Error('lintBank: not implemented yet (AU1)');
}

/** The entry rendered and mixed to mono at `sampleRate`, randomness off, seeded noise. */
export function renderEntry(_bank: SoundBank, _id: string, _sampleRate = 44100): Float32Array {
  throw new Error('renderEntry: not implemented yet (AU1)');
}

/** Throws one Error listing every problem; for `expect(() => assertBankClean(bank)).not.toThrow()`. */
export function assertBankClean(bank: SoundBank, options?: LintOptions): void {
  const bad = lintBank(bank, options).filter((r) => r.problems.length > 0);
  if (bad.length > 0) {
    throw new Error(bad.map((r) => `${r.id}: ${r.problems.join('; ')}`).join('\n'));
  }
}
