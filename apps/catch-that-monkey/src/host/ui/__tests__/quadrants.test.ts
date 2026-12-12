// @vitest-environment jsdom
// No colored quadrant borders (SPEC §6.0, §6.12): a keeper's color lives in the name tag only. With
// tv.css applied, no quadrant box (or its HUD children) gets a border or outline, and no rule ties
// a border to a player color. Also: tv.css holds no literal colors (BUILD_PLAN CTM6 acceptance).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { hudModel } from '../fixtures';
import { createTvUi } from '../tvUi';

const tvCss = readFileSync(resolve(process.cwd(), 'src/styles/tv.css'), 'utf8');

beforeEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
  const style = document.createElement('style');
  style.textContent = tvCss;
  document.head.append(style);
});

const SIDES = ['top', 'right', 'bottom', 'left'] as const;

describe('quadrant boxes', () => {
  for (const n of [2, 3, 4] as const) {
    it(`${n} keepers: no borders or outlines on any quadrant`, () => {
      const ui = createTvUi(document.body, 'https://example.test');
      ui.show({ kind: 'chase' }, { hud: hudModel(n, { reconnecting: 0 }) });
      const boxes = document.body.querySelectorAll<HTMLElement>(
        '[data-role=quadrant], [data-role=panel], [data-role=hud]',
      );
      expect(boxes.length).toBeGreaterThanOrEqual(n);
      // Proof the sheet is applied: the quadrant rule gives absolute positioning.
      expect(getComputedStyle(document.body.querySelector('[data-role=quadrant]')!).position).toBe(
        'absolute',
      );
      for (const box of boxes) {
        const cs = getComputedStyle(box);
        for (const side of SIDES) {
          const width = cs.getPropertyValue(`border-${side}-width`);
          const style = cs.getPropertyValue(`border-${side}-style`);
          expect(width === '' || parseFloat(width) === 0, `${side} width ${width}`).toBe(true);
          expect(['', 'none'], `${side} style`).toContain(style);
        }
        expect(['', 'none']).toContain(cs.getPropertyValue('outline-style'));
        expect(cs.getPropertyValue('border-image-source') || 'none').toBe('none');
      }
    });
  }

  it('no CSS rule draws a border or outline from a player color', () => {
    expect(tvCss).not.toMatch(/(border|outline)[^;{}]*var\(--(pc|player)/);
  });

  it('only the name tag carries the keeper color', () => {
    const ui = createTvUi(document.body, 'https://example.test');
    ui.show({ kind: 'chase' }, { hud: hudModel(4) });
    const quad = document.body.querySelector<HTMLElement>('[data-role=quadrant]')!;
    expect(quad.className).toBe('tv-quad');
    const tag = quad.querySelector<HTMLElement>('[data-role=name-tag]')!;
    expect(tag.className).toBe('tv-tag pc-cobalt');
  });
});

describe('tv.css', () => {
  it('has no literal hex colors (brand.css variables only)', () => {
    expect(tvCss.match(/#[0-9a-fA-F]{3,6}/g) ?? []).toEqual([]);
  });
});
