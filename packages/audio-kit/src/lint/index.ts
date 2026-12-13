// Bank lint (SPEC §6.10): renders every entry headlessly and reports clipping, near-silence, NaN,
// bad lengths and broken step references. A test helper for each game's bank, and the sound lab's
// live readout. Entry point `@pcg/audio-kit/lint`.
import { entryKind } from '../bank';
import { flattenParts, mixParts, mulberry32, peakOf, renderZzfx, type Part } from '../bank/render';
import type {
  BankEntry,
  LayeredSound,
  LintOptions,
  LintResult,
  SequenceSound,
  SoundBank,
  ZzfxParams,
} from '../types';

const DEFAULTS = {
  sampleRate: 44100,
  maxPeak: 1,
  minPeak: 0.05,
  minLengthS: 0.01,
  maxLengthS: 1,
  maxSequenceS: 4,
};

// Randomness is forced to 0 when rendering, so the seed only pins anything future that draws.
const SEED = 0x5eed;

const fmt = (n: number): string =>
  Number.isFinite(n) ? String(Math.round(n * 1000) / 1000) : 'NaN';

type Renderer = (part: Part) => Float32Array;

function makeRenderer(sampleRate: number): Renderer {
  const cache = new Map<string, Float32Array>();
  return (part) => {
    let samples = cache.get(part.id);
    if (!samples) {
      samples = renderZzfx(part.params, sampleRate, mulberry32(SEED));
      cache.set(part.id, samples);
    }
    return samples;
  };
}

/** One result per entry, in bank order. */
export function lintBank(bank: SoundBank, options: LintOptions = {}): LintResult[] {
  const o = { ...DEFAULTS, ...stripUndefined(options) };
  const render = makeRenderer(o.sampleRate);
  return Object.keys(bank).map((id) => lintEntry(bank, id, bank[id]!, o, render, options));
}

function lintEntry(
  bank: SoundBank,
  id: string,
  entry: BankEntry,
  o: typeof DEFAULTS,
  render: Renderer,
  options: LintOptions,
): LintResult {
  const kind = entryKind(entry);
  const result: LintResult = { id, kind, peak: 0, lengthS: 0, problems: [], warnings: [] };
  if (kind === 'file') return result; // no decoder yet: nothing to measure

  if (kind === 'zzfx') {
    const params = entry as ZzfxParams;
    if (params.some((n) => typeof n !== 'number' || Number.isNaN(n))) {
      result.problems.push('has a NaN or non-number parameter');
    }
  } else {
    result.problems.push(...refProblems(bank, entry, kind));
  }

  const samples = mixParts(flattenParts(bank, entry, id), o.sampleRate, render);
  result.peak = peakOf(samples);
  result.lengthS = samples.length / o.sampleRate;

  if (Number.isNaN(result.peak)) result.problems.push('renders NaN');
  if (kind === 'sequence') {
    if (result.lengthS > o.maxSequenceS) {
      result.problems.push(`too long (${fmt(result.lengthS)} s > ${o.maxSequenceS} s)`);
    }
  } else if (result.problems.length === 0 || kind === 'zzfx') {
    if (result.lengthS < o.minLengthS) {
      result.problems.push(`too short (${fmt(result.lengthS)} s < ${o.minLengthS} s)`);
    } else if (result.lengthS > o.maxLengthS) {
      result.problems.push(`too long (${fmt(result.lengthS)} s > ${o.maxLengthS} s)`);
    }
  }

  if (kind === 'zzfx') {
    if (result.peak > o.maxPeak) result.problems.push(`clips (peak ${fmt(result.peak)})`);
    else if (result.peak < o.minPeak)
      result.problems.push(`near silent (peak ${fmt(result.peak)})`);
  } else if (Number.isFinite(result.peak)) {
    // Mixes only warn: the master limiter catches them, and they're tuned by ear.
    const volume = options.tuning?.[id]?.volume ?? 1;
    const heard = result.peak * volume;
    if (heard > o.maxPeak) {
      result.warnings.push(
        volume === 1
          ? `mix clips (peak ${fmt(heard)})`
          : `mix clips at cue volume (peak ${fmt(result.peak)} × ${fmt(volume)} = ${fmt(heard)})`,
      );
    }
  }
  return result;
}

function refProblems(bank: SoundBank, entry: BankEntry, kind: 'layered' | 'sequence'): string[] {
  const problems: string[] = [];
  const steps =
    kind === 'layered' ? (entry as LayeredSound).layers : (entry as SequenceSound).sequence;
  const word = kind === 'layered' ? 'layer' : 'step';
  if (!Array.isArray(steps) || steps.length === 0) return [`has no ${word}s`];
  for (const step of steps) {
    if (!Number.isFinite(step.at) || step.at < 0) {
      problems.push(`${word} '${step.sound}' has a bad time (${String(step.at)})`);
    }
    const ref = bank[step.sound];
    if (ref === undefined) {
      problems.push(`unknown ${word} sound '${step.sound}'`);
      continue;
    }
    const refKind = entryKind(ref);
    if (kind === 'layered' && refKind !== 'zzfx') {
      problems.push(`layer '${step.sound}' is not a ZzFX sound (${refKind})`);
    } else if (kind === 'sequence' && refKind !== 'zzfx' && refKind !== 'layered') {
      problems.push(`step '${step.sound}' is a ${refKind} (steps take ZzFX or layered sounds)`);
    }
  }
  return problems;
}

function stripUndefined(options: LintOptions): Partial<typeof DEFAULTS> {
  const out: Partial<typeof DEFAULTS> = {};
  for (const key of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[]) {
    const v = options[key];
    if (typeof v === 'number') out[key] = v;
  }
  return out;
}

/** The entry rendered and mixed to mono at `sampleRate`, randomness off, seeded noise. */
export function renderEntry(bank: SoundBank, id: string, sampleRate = 44100): Float32Array {
  const entry = bank[id];
  if (entry === undefined) return new Float32Array(0);
  return mixParts(flattenParts(bank, entry, id), sampleRate, makeRenderer(sampleRate));
}

/** Throws one Error listing every problem; for `expect(() => assertBankClean(bank)).not.toThrow()`. */
export function assertBankClean(bank: SoundBank, options?: LintOptions): void {
  const bad = lintBank(bank, options).filter((r) => r.problems.length > 0);
  if (bad.length > 0) {
    throw new Error(bad.map((r) => `${r.id}: ${r.problems.join('; ')}`).join('\n'));
  }
}
