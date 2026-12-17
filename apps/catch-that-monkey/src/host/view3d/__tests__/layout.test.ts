// TV layout rectangles (SPEC §6.12, §6.7; BUILD_PLAN CTM9 acceptance): 2, 3 and 4 keepers at 1920×1080
// and 1280×720 tile the screen with no overlap, the panel exists only with 3 keepers, and the overview
// sits where the views meet. CTMR4-fix-1: the overview is 1.5× its C3 size (27% of TV height), inside
// the screen and clear of the timer.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { computeLayout, OVERVIEW_TV_SCALE, overlaps, type TvKeeperCount } from '../layout';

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

        it('centers the overview where the views meet at ~1.5× the C3 size', () => {
          const o = l.overview;
          const before = Math.round(h * BALANCE.overviewTvHeight);
          expect(OVERVIEW_TV_SCALE).toBe(1.5);
          expect(o.h / before).toBeGreaterThanOrEqual(1.45);
          expect(o.h / before).toBeLessThanOrEqual(1.55);
          expect(o.w / Math.round(before * (4 / 3))).toBeGreaterThanOrEqual(1.45);
          expect(o.w / Math.round(before * (4 / 3))).toBeLessThanOrEqual(1.55);
          expect(o.x).toBeGreaterThanOrEqual(0);
          expect(o.y).toBeGreaterThanOrEqual(0);
          expect(o.x + o.w).toBeLessThanOrEqual(w);
          expect(o.y + o.h).toBeLessThanOrEqual(h);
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
          expect(t.y).toBeGreaterThanOrEqual(0);
        });

        it('covers at most a small corner of each keeper view', () => {
          const o = l.overview;
          for (const { rect: r } of l.viewports) {
            const ix = Math.max(0, Math.min(r.x + r.w, o.x + o.w) - Math.max(r.x, o.x));
            const iy = Math.max(0, Math.min(r.y + r.h, o.y + o.h) - Math.max(r.y, o.y));
            expect((ix * iy) / (r.w * r.h)).toBeLessThan(0.1);
          }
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

  it('shrinks the overview to fit a short, wide screen, still clear of the timer', () => {
    for (const n of [2, 4] as TvKeeperCount[]) {
      const l = computeLayout(1920, 300, n, { overviewHeight: 0.9 });
      const t = l.timerRect!;
      expect(overlaps(t, l.overview)).toBe(false);
      expect(t.y).toBeGreaterThanOrEqual(0);
      expect(l.overview.y).toBeGreaterThanOrEqual(0);
      expect(l.overview.y + l.overview.h).toBeLessThanOrEqual(300);
    }
    const tall = computeLayout(400, 1080, 3, { overviewAspect: 2 });
    expect(tall.overview.x).toBeGreaterThanOrEqual(0);
    expect(tall.overview.x + tall.overview.w).toBeLessThanOrEqual(400);
  });

  it('copes with odd sizes without gaps', () => {
    const l = computeLayout(1281, 721, 4);
    expect(l.viewports.reduce((a, v) => a + v.rect.w * v.rect.h, 0)).toBe(1281 * 721);
  });
});
