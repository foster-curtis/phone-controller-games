// Camera lab params (BUILD_PLAN CTM3): defaults, every mode, bad values fall back, view sizes.
import { describe, expect, it } from 'vitest';
import { FIXTURE_MAP, mapById } from '../../content/maps';
import {
  CAMLAB_DEFAULTS,
  camlabMap,
  camlabSearch,
  parseCamlabParams,
  phoneViewSize,
  tvViewSize,
} from '../params';

describe('parseCamlabParams', () => {
  it('defaults', () => {
    expect(parseCamlabParams('')).toEqual(CAMLAB_DEFAULTS);
  });

  it('no query params: the modes the game uses (steer chase, occlusion fade; SPEC §12.12 #47)', () => {
    const p = parseCamlabParams('');
    expect(p.steer).toBe('chase');
    expect(p.occlusion).toBe('fade');
  });

  it('reads every mode', () => {
    expect(
      parseCamlabParams('?view=phone&steer=live&occlusion=fade&keepers=2&bots=0&seed=7'),
    ).toEqual({
      view: 'phone',
      steer: 'live',
      occlusion: 'fade',
      keepers: 2,
      bots: false,
      seed: 7,
      map: CAMLAB_DEFAULTS.map,
    });
    for (const steer of ['chase', 'frozen', 'live', 'fixed'] as const)
      expect(parseCamlabParams(`?steer=${steer}`).steer).toBe(steer);
    for (const occlusion of ['pull', 'fade', 'both', 'off'] as const)
      expect(parseCamlabParams(`?occlusion=${occlusion}`).occlusion).toBe(occlusion);
  });

  it('falls back on bad values', () => {
    expect(parseCamlabParams('?view=watch&steer=x&occlusion=y&keepers=9&seed=1.5')).toEqual(
      CAMLAB_DEFAULTS,
    );
  });

  it('takes ?map= from the registry: zoo-r4 by default once registered, else the fixture', () => {
    const def = mapById('zoo-r4') ? 'zoo-r4' : FIXTURE_MAP.id;
    expect(CAMLAB_DEFAULTS.map).toBe(def);
    expect(parseCamlabParams('?map=fixture').map).toBe('fixture');
    expect(camlabMap(parseCamlabParams('?map=fixture'))).toBe(FIXTURE_MAP);
    expect(parseCamlabParams('?map=no-such-zoo').map).toBe(def);
    expect(camlabMap(parseCamlabParams('?map=no-such-zoo')).id).toBe(def);
  });

  it('round-trips through camlabSearch', () => {
    const p = parseCamlabParams('?view=phone&steer=fixed');
    expect(parseCamlabParams(camlabSearch(p, { occlusion: 'pull' }))).toEqual({
      ...p,
      occlusion: 'pull',
    });
  });
});

describe('view sizes', () => {
  it('a TV quadrant is a quarter of the 16:9 TV that fits the window', () => {
    expect(tvViewSize(1920, 1080, 4)).toEqual({ w: 960, h: 540 });
    expect(tvViewSize(1920, 1200, 3)).toEqual({ w: 960, h: 540 });
    expect(tvViewSize(1920, 1080, 2)).toEqual({ w: 960, h: 1080 });
  });

  it('the phone view fills a phone, or is a 19.5:9 box on a laptop', () => {
    expect(phoneViewSize(844, 390, true)).toEqual({ w: 844, h: 390 });
    const box = phoneViewSize(1280, 720, false);
    expect(box.w).toBe(1280);
    expect(box.w / box.h).toBeCloseTo(19.5 / 9, 1);
  });
});
