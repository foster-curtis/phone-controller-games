// Bank lint (SPEC §6.10): clean banks pass; clipping, silence, NaN, length and reference problems
// fail; mixes that clip only warn.
import { describe, expect, it } from 'vitest';
import { assertBankClean, lintBank, renderEntry } from '../src/lint/index';
import type { SoundBank } from '../src/types';

const tone = [1, 0, 440, 0, 0.05, 0.05];
const CLEAN: SoundBank = {
  tone,
  thump: [2, 0.1, 140, 0, 0.02, 0.05, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, -1500],
  both: {
    layers: [
      { at: 0, sound: 'tone' },
      { at: 10, sound: 'thump' },
    ],
  },
  seq: {
    sequence: [
      { at: 0, sound: 'tone' },
      { at: 500, sound: 'both' },
    ],
  },
  tape: { file: 'tape.ogg' },
};

const byId = (bank: SoundBank, opts?: Parameters<typeof lintBank>[1]) =>
  Object.fromEntries(lintBank(bank, opts).map((r) => [r.id, r]));

describe('lintBank', () => {
  it('passes a clean bank, in bank order, with kinds and peaks', () => {
    const results = lintBank(CLEAN);
    expect(results.map((r) => [r.id, r.kind])).toEqual([
      ['tone', 'zzfx'],
      ['thump', 'zzfx'],
      ['both', 'layered'],
      ['seq', 'sequence'],
      ['tape', 'file'],
    ]);
    for (const r of results) expect(r.problems, r.id).toEqual([]);
    const tone = results[0]!;
    expect(tone.peak).toBeGreaterThan(0.25); // 1 × ZZFX_VOLUME, roughly
    expect(tone.peak).toBeLessThanOrEqual(0.3 + 1e-6);
    expect(tone.lengthS).toBeCloseTo(0.1, 3);
    expect(results[3]!.lengthS).toBeGreaterThan(0.5);
    expect(() => assertBankClean(CLEAN)).not.toThrow();
  });

  it('fails clipping, near-silence, NaN and bad lengths on ZzFX entries', () => {
    const r = byId({
      loud: [4, 0, 440, 0, 0.05, 0.05],
      quiet: [0.1, 0, 440, 0, 0.05, 0.05],
      nan: [1, 0, NaN, 0, 0.05, 0.05],
      tiny: [1, 0, 440, 0, 0, 0.001],
      long: [1, 0, 440, 0, 1.5, 0.1],
    });
    expect(r.loud!.problems.join()).toMatch(/clips \(peak 1\.2/);
    expect(r.quiet!.problems.join()).toMatch(/near silent/);
    expect(Number.isNaN(r.nan!.peak)).toBe(true);
    expect(r.nan!.problems.join()).toMatch(/NaN/);
    expect(r.tiny!.problems.join()).toMatch(/too short/);
    expect(r.long!.problems.join()).toMatch(/too long/);
    expect(() => assertBankClean({ loud: [4, 0, 440, 0, 0.05, 0.05] })).toThrow(/loud: clips/);
  });

  it('honours option overrides', () => {
    const r = byId({ long: [1, 0, 440, 0, 1.5, 0.1] }, { maxLengthS: 2, maxPeak: 0.2 });
    expect(r.long!.problems.join()).not.toMatch(/too long/);
    expect(r.long!.problems.join()).toMatch(/clips/);
  });

  it('fails broken references and bad step lists', () => {
    const r = byId({
      tone,
      lay: { layers: [{ at: 0, sound: 'tone' }] },
      seq: { sequence: [{ at: 0, sound: 'tone' }] },
      tape: { file: 'x.ogg' },
      unknownLayer: { layers: [{ at: 0, sound: 'ghost' }] },
      layerOfLayer: { layers: [{ at: 0, sound: 'lay' }] },
      unknownStep: { sequence: [{ at: 0, sound: 'ghost' }] },
      seqOfSeq: { sequence: [{ at: 0, sound: 'seq' }] },
      fileStep: { sequence: [{ at: 0, sound: 'tape' }] },
      empty: { sequence: [] },
      emptyLayers: { layers: [] },
      tooLong: { sequence: [{ at: 4500, sound: 'tone' }] },
      badTime: { sequence: [{ at: NaN, sound: 'tone' }] },
    });
    expect(r.lay!.problems).toEqual([]);
    expect(r.seq!.problems).toEqual([]);
    expect(r.unknownLayer!.problems.join()).toMatch(/unknown layer sound 'ghost'/);
    expect(r.layerOfLayer!.problems.join()).toMatch(/not a ZzFX sound/);
    expect(r.unknownStep!.problems.join()).toMatch(/unknown step sound 'ghost'/);
    expect(r.seqOfSeq!.problems.join()).toMatch(/'seq' is a sequence/);
    expect(r.fileStep!.problems.join()).toMatch(/'tape' is a file/);
    expect(r.empty!.problems.join()).toMatch(/no steps/);
    expect(r.emptyLayers!.problems.join()).toMatch(/no layers/);
    expect(r.tooLong!.problems.join()).toMatch(/too long/);
    expect(r.badTime!.problems.join()).toMatch(/bad time/);
  });

  it('only warns when a mix clips, using the cue volume when tuning is given', () => {
    const hot = [3, 0, 440, 0, 0.05, 0.05]; // peak ~0.9 alone
    const bank: SoundBank = {
      hot,
      pair: {
        layers: [
          { at: 0, sound: 'hot' },
          { at: 0, sound: 'hot' },
        ],
      },
      run: {
        sequence: [
          { at: 0, sound: 'pair' },
          { at: 0, sound: 'hot' },
        ],
      },
    };
    const r = byId(bank);
    expect(r.hot!.problems).toEqual([]);
    expect(r.pair!.problems).toEqual([]);
    expect(r.pair!.peak).toBeGreaterThan(1);
    expect(r.pair!.warnings.join()).toMatch(/mix clips/);
    expect(r.run!.problems).toEqual([]);
    expect(r.run!.warnings).toHaveLength(1);

    const tuned = byId(bank, { tuning: { pair: { volume: 0.5, max: 1, windowMs: 100 } } });
    expect(tuned.pair!.warnings).toEqual([]); // 1.8 × 0.5 < 1
    expect(tuned.run!.warnings).toHaveLength(1);
    expect(() => assertBankClean(bank)).not.toThrow();
  });

  it('file entries need nothing', () => {
    expect(lintBank({ f: { file: 'a.ogg' } })[0]).toMatchObject({
      kind: 'file',
      problems: [],
      warnings: [],
    });
  });
});

describe('renderEntry', () => {
  it('mixes layers at their offsets, deterministically', () => {
    const a = renderEntry(CLEAN, 'both');
    const b = renderEntry(CLEAN, 'both');
    expect(a).toEqual(b);
    const tone = renderEntry(CLEAN, 'tone');
    const thump = renderEntry(CLEAN, 'thump');
    const offset = Math.round(0.01 * 44100);
    expect(a.length).toBe(Math.max(tone.length, offset + thump.length));
    expect(a[5]).toBeCloseTo(tone[5]!, 6); // before the thump starts
    expect(a[offset + 100]).toBeCloseTo(tone[offset + 100]! + thump[100]!, 6);
  });

  it('returns an empty buffer for an unknown id', () => {
    expect(renderEntry(CLEAN, 'nope')).toHaveLength(0);
  });
});
