// Offline dev mode (CTM5): the switcher has a button per sample, `?screen=` starts on one, and the
// lobby answers taps like the host would (SPEC §6.13).
import { afterEach, describe, expect, it } from 'vitest';
import { startDev } from '../dev';
import { SAMPLE_IDS } from '../samples';
import type { App } from '../app';

let app: App | null = null;
afterEach(() => {
  app?.destroy();
  app = null;
});

function boot(search = '') {
  document.body.innerHTML = '<div id="app"></div>';
  app = startDev(document.getElementById('app')!, search);
  return document.getElementById('app')!;
}

describe('dev switcher', () => {
  it('has a button for every sample, and each shows its screen', () => {
    const root = boot();
    for (const id of SAMPLE_IDS) {
      root.querySelector<HTMLElement>(`[data-dev-screen="${id}"]`)!.click();
      expect(root.querySelector('.screen-host [data-screen]'), id).not.toBeNull();
    }
  });

  it('?screen= starts on a sample', () => {
    const root = boot('?screen=keeper');
    expect(root.querySelector('[data-screen=keeper]')).not.toBeNull();
  });

  it('the lobby toggle works offline', () => {
    const root = boot('?screen=lobby');
    root.querySelector<HTMLElement>('[data-action=monkeyToggle]')!.click();
    expect(root.querySelector('[data-action=monkeyToggle]')!.getAttribute('aria-pressed')).toBe(
      'true',
    );
  });
});
