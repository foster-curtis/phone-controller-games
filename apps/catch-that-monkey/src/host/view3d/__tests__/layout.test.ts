// TV layout rectangles (SPEC §6.12, §6.7; BUILD_PLAN CTM9 acceptance): 2, 3 and 4 keepers at 1920×1080
// and 1280×720 tile the screen with no overlap, the panel exists only with 3 keepers, and the overview
// sits where the views meet at 15–20% of TV height.
import { describe, expect, it } from 'vitest';
import { computeLayout, overlaps, type TvKeeperCount } from '../layout';

const SIZES = [
  [1920, 1080],
  [1280, 720],
] as const;

describe('computeLayout', () => {
  for (const [w, h] of SIZES) {
    for (const n of [2, 3, 4] as TvKeeperCount[]) {
      describe(`${n} keepers at ${w}×${h}`, () => {
        const l = computeLayout(w, h, n, { overviewAspect: 4 / 3 });
        const cells = [...l.viewports.map((v) => v.rect), ...(l.panel ? [l.panel] : [])];

        it('has one viewport per keeper, each naming its keeper', () => {
          expect(l.viewports.map((v) => v.keeper)).toEqual(Array.from({ length: n }, (_, i) => i));
        });

        it('has no overlapping cells and tiles the whole TV', () => {
          for (let i = 0; i < cells.length; i++)
            for (let j = i + 1; j < cells.length; j++)
              expect(overlaps(cells[i]!, cells[j]!)).toBe(false);
          expect(cells.reduce((a, r) => a + r.w * r.h, 0)).toBe(w * h);
          for (const r of cells) {
            expect(r.x).toBeGreaterThanOrEqual(0);
            expect(r.y).toBeGreaterThanOrEqual(0);
            expect(r.x + r.w).toBeLessThanOrEqual(w);
            expect(r.y + r.h).toBeLessThanOrEqual(h);
          }
        });

        it('has the panel only with 3 keepers', () => {
          expect(l.panel !== null).toBe(n === 3);
          // The clock lives in the panel with 3 keepers; the top-center chip otherwise.
          expect(l.timerRect === null).toBe(n === 3);
          if (n === 3) expect(l.panel).toEqual({ x: w / 2, y: h / 2, w: w / 2, h: h / 2 });
        });

        it('centers the overview where the views meet at 15–20% of TV height', () => {
          const o = l.overview;
          expect(o.h / h).toBeGreaterThanOrEqual(0.15);
          expect(o.h / h).toBeLessThanOrEqual(0.2);
          expect(Math.abs(o.x + o.w / 2 - w / 2)).toBeLessThanOrEqual(1);
          expect(Math.abs(o.y + o.h / 2 - h / 2)).toBeLessThanOrEqual(1);
          expect(o.w / o.h).toBeCloseTo(4 / 3, 1);
        });

        it('puts the timer chip top center (above the map with 4), clear of the overview', () => {
          const t = l.timerRect;
          if (!t) return;
          expect(Math.abs(t.x + t.w / 2 - w / 2)).toBeLessThanOrEqual(1);
          expect(overlaps(t, l.overview)).toBe(false);
          if (n === 4) expect(t.y + t.h).toBeLessThanOrEqual(l.overview.y);
          else expect(t.y).toBeLessThan(h * 0.05);
        });
      });
    }
  }

  it('two keepers are side-by-side halves', () => {
    const l = computeLayout(1920, 1080, 2);
    expect(l.viewports.map((v) => v.rect)).toEqual([
      { x: 0, y: 0, w: 960, h: 1080 },
      { x: 960, y: 0, w: 960, h: 1080 },
    ]);
  });

  it('copes with odd sizes without gaps', () => {
    const l = computeLayout(1281, 721, 4);
    expect(l.viewports.reduce((a, v) => a + v.rect.w * v.rect.h, 0)).toBe(1281 * 721);
  });
});
