// Quality knobs (SPEC §12.8; BUILD_PLAN CTM2 risks): `?dpr=&shadows=&far=&fps=` over the defaults.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { DEFAULT_QUALITY, readQuality } from '../quality';

describe('quality knobs', () => {
  it('defaults to BALANCE', () => {
    expect(readQuality('')).toEqual({
      dpr: BALANCE.phonePixelRatio,
      shadows: BALANCE.phoneShadows,
      far: BALANCE.phoneDrawDistanceM,
      fps: BALANCE.phoneFpsCap,
    });
  });

  it('keeps the C1-tested phone defaults (SPEC §12.1)', () => {
    expect(DEFAULT_QUALITY).toEqual({ dpr: 1.5, shadows: false, far: 60, fps: 0 });
  });

  it('reads and clamps each knob', () => {
    expect(readQuality('?dpr=1&shadows=1&far=45&fps=30')).toEqual({
      dpr: 1,
      shadows: true,
      far: 45,
      fps: 30,
    });
    expect(readQuality('?dpr=9&far=5&fps=-1&shadows=0')).toEqual({
      dpr: 3,
      shadows: false,
      far: 20,
      fps: 0,
    });
    expect(readQuality('?dpr=abc&far=&shadows=maybe')).toEqual(DEFAULT_QUALITY);
  });
});
