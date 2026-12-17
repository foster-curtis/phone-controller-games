// @vitest-environment jsdom
// 3 keepers: the overview map sits above the panel, so the panel is cut away where they overlap and
// the map stays whole, clear of the timer (SPEC §6.12, CTMR5-fix-3).
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { hudModel } from '../fixtures';
import { createHud } from '../hud';

const tvCss = readFileSync(resolve(process.cwd(), 'src/styles/tv.css'), 'utf8');

describe('panel under the overview', () => {
  it('cuts the overview rect out of the panel (the map stacks above it)', () => {
    const hud = createHud();
    document.body.append(hud.el);
    const m = hudModel(3);
    // A big map reaching into the panel's quarter, like the 1.5× overview.
    const model = { ...m, overview: { x: m.panel!.x - 100, y: m.panel!.y - 100, w: 300, h: 300 } };
    hud.update(model, { kind: 'none' });
    const panel = hud.el.querySelector<HTMLElement>('[data-role=panel]')!;
    expect(panel.style.getPropertyValue('--hole-x')).toBe('0px');
    expect(panel.style.getPropertyValue('--hole-y')).toBe('0px');
    expect(panel.style.getPropertyValue('--hole-w')).toBe('200px');
    expect(panel.style.getPropertyValue('--hole-h')).toBe('200px');
    expect(tvCss).toMatch(/\.tv-panel \{[^}]*mask-composite: exclude/);
  });

  it('cuts nothing when the map does not reach the panel', () => {
    const hud = createHud();
    document.body.append(hud.el);
    const m = hudModel(3);
    hud.update({ ...m, overview: { x: 0, y: 0, w: 10, h: 10 } }, { kind: 'none' });
    const panel = hud.el.querySelector<HTMLElement>('[data-role=panel]')!;
    expect(panel.style.getPropertyValue('--hole-w')).toBe('0px');
  });
});
