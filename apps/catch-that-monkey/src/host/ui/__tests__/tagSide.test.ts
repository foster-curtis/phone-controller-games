// @vitest-environment jsdom
// Name tags sit in the outer top corner: right-half views right-anchored, left-half ones left
// (SPEC §6.12, CTMR5-fix-2), in the chase and on the head-start cover.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { FIXTURE_SIZE, hudModel } from '../fixtures';
import { createTvUi } from '../tvUi';

const tvCss = readFileSync(resolve(process.cwd(), 'src/styles/tv.css'), 'utf8');

beforeEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
  const style = document.createElement('style');
  style.textContent = tvCss;
  document.head.append(style);
});

const views = [
  ['chase', { kind: 'chase' }],
  ['head start', { kind: 'headStart', endsInMs: 6_400 }],
] as const;

describe('name tag side', () => {
  for (const n of [2, 3, 4] as const) {
    for (const [label, view] of views) {
      it(`${n} keepers, ${label}: right-half tags right-anchored, left-half left-anchored`, () => {
        const ui = createTvUi(document.body, 'https://example.test');
        const hud = hudModel(n);
        ui.show(view, { hud });
        const quads = [...document.body.querySelectorAll<HTMLElement>('[data-role=quadrant]')];
        expect(quads).toHaveLength(n);
        quads.forEach((q, i) => {
          const r = hud.quadrants[i]!.rect;
          const right = r.x + r.w / 2 > FIXTURE_SIZE.w / 2;
          const cs = getComputedStyle(q.querySelector<HTMLElement>('[data-role=name-tag]')!);
          expect(q.dataset.side).toBe(right ? 'right' : 'left');
          if (right) {
            expect(cs.left).toBe('auto');
            expect(cs.right).toBe('var(--space-3)');
          } else {
            expect(cs.left).toBe('var(--space-3)');
            expect(cs.right).not.toBe('var(--space-3)');
          }
        });
      });
    }
  }
});
