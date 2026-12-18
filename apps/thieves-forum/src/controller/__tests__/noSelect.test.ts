// Long press on hold controls never selects text or opens a callout (SPEC §6.17; TF5-fix-3). jsdom: the
// stylesheet rule is read from controller.css; selectstart/contextmenu are default-prevented except in inputs.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mountApp } from './helpers';

const css = readFileSync('src/styles/controller.css', 'utf8');

const fire = (el: Element, type: string) => {
  const e = new Event(type, { bubbles: true, cancelable: true });
  el.dispatchEvent(e);
  return e.defaultPrevented;
};

describe('no text selection on long press', () => {
  it('stylesheet turns user-select and touch-callout off controller-wide, back on for inputs', () => {
    const root = css.match(/\.dev-stage\s*\{\s*-webkit-user-select[^}]*\}/)![0];
    expect(root).toContain('user-select: none');
    expect(root).toContain('-webkit-user-select: none');
    expect(root).toContain('-webkit-touch-callout: none');
    const inputs = css.match(/\ninput,\s*textarea\s*\{([^}]*)\}/)![1]!;
    expect(inputs).toContain('user-select: text');
  });

  it('selectstart and contextmenu are prevented on the stall tile and main button, not the name input', () => {
    const rig = mountApp();
    expect(fire(rig.q('input'), 'selectstart')).toBe(false);
    expect(fire(rig.q('input'), 'contextmenu')).toBe(false);
    rig.sample('stall');
    const tile = rig.q('[data-sheet=stall] .tile');
    expect(fire(tile, 'selectstart')).toBe(true);
    expect(fire(tile, 'contextmenu')).toBe(true);
    rig.sample('play');
    const main = rig.q('[data-role=main]');
    expect(fire(main, 'selectstart')).toBe(true);
    expect(fire(main.firstElementChild ?? main, 'contextmenu')).toBe(true);
  });
});
