// Parity: the vendored buildSamples (src/bank/zzfx.ts) matches npm zzfx@1.4.0 sample for sample.
// Arrays in Sunny Side's bank style (copied: packages can't import apps), plus the parameters
// its bank leaves at 0 (modulation, bit crush).
import type * as ZzfxModule from 'zzfx';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { mulberry32, renderZzfx } from '../src/bank/render';
import { buildSamples } from '../src/bank/zzfx';
import { ZZFX_VOLUME } from '../src/index';

const CASES: Record<string, number[]> = {
  // noise shape 4, noise, high-pass filter
  click_snap: [2.5, 0.05, 2400, 0, 0.003, 0.012, 4, 1, 0, 0, 0, 0, 0, 3, 0, 0, 0, 0.6, 0, 0, 900],
  // square duty shape 5, slide, low-pass filter
  click_body: [2, 0, 140, 0, 0.002, 0.015, 5, 1, -20, 0, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, -2500],
  // attack, decay, slide, noise
  fw_boom: [
    2.5, 0.05, 55, 0.04, 0.12, 0.45, 0, 1, 1.2, 0, 0, 0, 0, 0.4, 0, 0, 0, 0.7, 0.08, 0, -400,
  ],
  // delay, shape curve
  slam_release: [
    2, 0.1, 120, 0.01, 0.04, 0.22, 0, 2.5, -9, 0, 0, 0, 0, 0.8, 0, 0, 0.02, 0.6, 0.05, 0, -900,
  ],
  // repeatTime + tremolo
  slam_max: [1.1, 0, 1046, 0, 0.04, 0.3, 0, 1, 0, 0, 0, 0, 0.05, 0, 0, 0, 0, 0.7, 0.02, 0.2],
  // pitch jump + repeat
  score_survivor: [1.2, 0, 784, 0, 0.08, 0.35, 1, 1, 0, 0, 262, 0.08, 0.12, 0, 0, 0, 0, 0.7, 0.03],
  // saw, tremolo without repeat, high-pass
  ro_e_hold: [
    1.1, 0, 330, 0.01, 0.12, 0.25, 2, 1, -1.5, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0, 0.35, -1800,
  ],
  // tan shape, modulation, bit crush, delta slide
  crushed: [1, 0.05, 440, 0.01, 0.1, 0.1, 3, 1, 2, 0.5, 0, 0, 0, 0, 5, 0.3, 0, 1, 0, 0, 0],
  // trailing defaults
  short: [1, 0.05, 220],
};

let ZZFX: (typeof ZzfxModule)['ZZFX'];

beforeAll(async () => {
  // The npm module builds an AudioContext on import; give it inert stand-ins.
  vi.stubGlobal('AudioContext', class {});
  vi.stubGlobal('StereoPannerNode', class {});
  ({ ZZFX } = await import('zzfx'));
});

afterEach(() => {
  vi.restoreAllMocks();
});

function reference(params: number[], seed: number): Float32Array {
  const rand = mulberry32(seed);
  vi.spyOn(Math, 'random').mockImplementation(rand);
  try {
    return ZZFX.buildSamples(...params);
  } finally {
    vi.restoreAllMocks();
  }
}

function expectSame(a: Float32Array, b: Float32Array): void {
  expect(a.length).toBe(b.length);
  let diffs = 0;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) diffs++;
  expect(diffs).toBe(0);
}

describe('vendored ZzFX buildSamples', () => {
  for (const [name, params] of Object.entries(CASES)) {
    it(`matches npm zzfx@1.4.0: ${name}`, () => {
      const ref = reference(params, 42);
      expect(ref.length).toBeGreaterThan(0);
      expectSame(buildSamples(params, 44100, mulberry32(42)), ref);
    });
  }

  it('renderZzfx = buildSamples with randomness 0, × ZZFX_VOLUME', () => {
    const params = CASES.slam_release!;
    const exact = [...params];
    exact[1] = 0;
    const ref = reference(exact, 1);
    const out = renderZzfx(params);
    expect(out.length).toBe(ref.length);
    for (let i = 0; i < out.length; i++) expect(out[i]).toBe(Math.fround(ref[i]! * ZZFX_VOLUME));
  });
});
