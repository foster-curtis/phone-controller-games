// The TV never shows the monkey's position (SPEC §6.12; BUILD_PLAN CTM6 acceptance): no TV view, HUD
// or quadrant view model, or the overview slot, has a monkey position field. A type-level check on
// the model types plus a scan of every fixture the gallery uses.
import { describe, expect, expectTypeOf, it } from 'vitest';
import type { RoundRecord, TvLobbyRow, TvView } from '../../round/types';
import { galleryEntries } from '../fixtures';
import type { HudModel, QuadrantModel, QuadrantVM, UiContext } from '../types';

type KeysOf<T> = T extends unknown ? keyof T : never;
/** Field names that would carry where the monkey is. Distance (meters) is allowed: §6.9. */
type PositionKey =
  | 'monkeyPos'
  | 'monkeyPosition'
  | 'monkeyPoint'
  | 'monkeyX'
  | 'monkeyZ'
  | 'monkey'
  | 'pos'
  | 'position'
  | 'x'
  | 'y'
  | 'z';

describe('no monkey position on the TV', () => {
  it('types: no view model has a position field', () => {
    expectTypeOf<Extract<KeysOf<TvView>, PositionKey>>().toBeNever();
    expectTypeOf<Extract<KeysOf<TvLobbyRow>, PositionKey>>().toBeNever();
    expectTypeOf<Extract<KeysOf<RoundRecord>, PositionKey>>().toBeNever();
    expectTypeOf<Extract<KeysOf<HudModel>, PositionKey>>().toBeNever();
    expectTypeOf<Extract<KeysOf<QuadrantModel>, PositionKey>>().toBeNever();
    expectTypeOf<Extract<KeysOf<QuadrantVM>, PositionKey>>().toBeNever();
    expectTypeOf<Extract<KeysOf<UiContext>, PositionKey>>().toBeNever();
  });

  it('types: the overview slot is a bare rectangle, not a map of the monkey', () => {
    expectTypeOf<HudModel['overview']>().toEqualTypeOf<{
      x: number;
      y: number;
      w: number;
      h: number;
    } | null>();
  });

  it('fixtures: no key in any gallery view or context names a position', () => {
    const bad = /^(monkey)?(pos|position|point|coords?|location|x|y|z)$/i;
    const hits: string[] = [];
    const walk = (value: unknown, path: string, insideRect: boolean) => {
      if (Array.isArray(value)) value.forEach((v, i) => walk(v, `${path}[${i}]`, insideRect));
      else if (value && typeof value === 'object') {
        for (const [k, v] of Object.entries(value)) {
          // Screen rectangles (x, y, w, h in CSS px) are layout, not world positions.
          const rect = ['rect', 'panel', 'timerRect', 'overview'].includes(k);
          if (bad.test(k) && !insideRect) hits.push(`${path}.${k}`);
          walk(v, `${path}.${k}`, insideRect || rect);
        }
      }
    };
    for (const e of galleryEntries()) walk({ view: e.view, ctx: e.ctx }, e.label, false);
    expect(hits).toEqual([]);
  });

  it('fixtures: the only distance to the monkey is each keeper’s own meter number', () => {
    const distances = galleryEntries().flatMap((e) =>
      (e.ctx.hud?.quadrants ?? []).map((q) => typeof q.vm.distanceM),
    );
    expect(new Set(distances)).toEqual(new Set(['number']));
  });
});
