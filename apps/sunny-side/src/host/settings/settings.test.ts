// @vitest-environment jsdom
// Settings menu (SPEC §6.10.5): open/close, keyboard, gamepad, refresh, destroy.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountSettingsMenu } from './index';
import type { SettingsMenu, SettingsSection } from './types';

let state: { vol: number; mute: boolean };
let menu: SettingsMenu;
let opens: boolean[];

function sections(): SettingsSection[] {
  return [
    {
      id: 'sound',
      title: 'Sound',
      items: [
        {
          kind: 'slider',
          id: 'master',
          label: 'Master volume',
          min: 0,
          max: 1,
          step: 0.25,
          get: () => state.vol,
          set: (v) => (state.vol = v),
        },
        {
          kind: 'toggle',
          id: 'mute',
          label: 'Mute',
          get: () => state.mute,
          set: (on) => (state.mute = on),
        },
      ],
    },
  ];
}

const q = <T extends HTMLElement>(sel: string) => document.querySelector<T>(sel)!;
const button = () => q('[data-settings-button]');
const row = (id: string) => q(`[data-item-id="${id}"]`);

function key(k: string, init: KeyboardEventInit = {}, target: EventTarget = document.body) {
  const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  target.dispatchEvent(e);
  return e;
}

beforeEach(() => {
  document.body.innerHTML = '';
  state = { vol: 0.5, mute: false };
  opens = [];
  menu = mountSettingsMenu({ sections: sections(), onOpenChange: (o) => opens.push(o) });
  menu.setAvailable(true);
});
afterEach(() => {
  menu.destroy();
  vi.unstubAllGlobals();
});

describe('open and close', () => {
  it('renders an accessible button, only while available', () => {
    expect(button().getAttribute('aria-label')).toBe('Settings');
    expect(button().hidden).toBe(false);
    menu.setAvailable(false);
    expect(button().hidden).toBe(true);
  });

  it('opens by button, shows title, sections and items, closes by Close', () => {
    button().click();
    expect(menu.isOpen).toBe(true);
    const dlg = q('[role="dialog"]');
    expect(dlg.getAttribute('aria-modal')).toBe('true');
    expect(document.getElementById(dlg.getAttribute('aria-labelledby')!)!.textContent).toBe(
      'Settings',
    );
    expect(dlg.textContent).toContain('Sound');
    expect(row('master').getAttribute('role')).toBe('slider');
    expect(row('master').getAttribute('aria-valuetext')).toBe('50%');
    expect(row('mute').getAttribute('role')).toBe('switch');
    expect(row('mute').getAttribute('aria-checked')).toBe('false');
    q('[data-settings-close]').click();
    expect(menu.isOpen).toBe(false);
    expect(opens).toEqual([true, false]);
  });

  it('toggles on the open key (case-insensitive) and ignores modifiers and text inputs', () => {
    key('O');
    expect(menu.isOpen).toBe(true);
    key('o');
    expect(menu.isOpen).toBe(false);
    key('o', { ctrlKey: true });
    key('o', { metaKey: true });
    key('o', { altKey: true });
    expect(menu.isOpen).toBe(false);
    const input = document.createElement('input');
    document.body.append(input);
    key('o', {}, input);
    expect(menu.isOpen).toBe(false);
  });

  it('honours a custom open key', () => {
    menu.destroy();
    menu = mountSettingsMenu({ sections: sections(), openKey: 'p' });
    menu.setAvailable(true);
    key('o');
    expect(menu.isOpen).toBe(false);
    key('p');
    expect(menu.isOpen).toBe(true);
  });

  it('does nothing while unavailable, and closes when made unavailable', () => {
    menu.setAvailable(false);
    key('o');
    menu.open();
    expect(menu.isOpen).toBe(false);
    menu.setAvailable(true);
    menu.open();
    menu.setAvailable(false);
    expect(menu.isOpen).toBe(false);
    expect(opens).toEqual([true, false]);
  });

  it('Esc closes and returns focus to the settings button', () => {
    button().click();
    expect(document.activeElement).toBe(row('master'));
    key('Escape');
    expect(menu.isOpen).toBe(false);
    expect(document.activeElement).toBe(button());
  });
});

describe('keyboard', () => {
  beforeEach(() => menu.open());

  it('moves focus with up/down through items and Close, without wrapping', () => {
    key('ArrowUp');
    expect(document.activeElement).toBe(row('master'));
    key('ArrowDown');
    expect(document.activeElement).toBe(row('mute'));
    key('ArrowDown');
    expect(document.activeElement).toBe(q('[data-settings-close]'));
    key('ArrowDown');
    expect(document.activeElement).toBe(q('[data-settings-close]'));
  });

  it('steps a slider by step and clamps', () => {
    key('ArrowRight');
    expect(state.vol).toBe(0.75);
    key('ArrowRight');
    key('ArrowRight');
    expect(state.vol).toBe(1);
    expect(row('master').getAttribute('aria-valuenow')).toBe('1');
    for (let i = 0; i < 6; i++) key('ArrowLeft');
    expect(state.vol).toBe(0);
  });

  it('flips a toggle with arrows, Enter and Space', () => {
    key('ArrowDown');
    key('ArrowRight');
    expect(state.mute).toBe(true);
    expect(row('mute').getAttribute('aria-checked')).toBe('true');
    key('Enter');
    expect(state.mute).toBe(false);
    key(' ');
    expect(state.mute).toBe(true);
  });

  it('Enter on Close closes', () => {
    key('ArrowDown');
    key('ArrowDown');
    key('Enter');
    expect(menu.isOpen).toBe(false);
  });

  it('keeps keys from reaching the game while open, but not while closed', () => {
    const seen = vi.fn();
    window.addEventListener('keydown', seen);
    const e = key('ArrowLeft');
    expect(e.defaultPrevented).toBe(true);
    key('w');
    key('Escape');
    expect(seen).not.toHaveBeenCalled();
    key('w');
    expect(seen).toHaveBeenCalledTimes(1);
    window.removeEventListener('keydown', seen);
  });
});

describe('refresh, toggles by click, destroy', () => {
  it('refresh re-reads every item', () => {
    menu.open();
    state.vol = 0.25;
    state.mute = true;
    menu.refresh();
    expect(row('master').getAttribute('aria-valuetext')).toBe('25%');
    expect(row('mute').getAttribute('aria-checked')).toBe('true');
  });

  it('uses format for the value text', () => {
    menu.destroy();
    menu = mountSettingsMenu({
      sections: [
        {
          id: 's',
          title: 'S',
          items: [
            {
              kind: 'slider',
              id: 'x',
              label: 'X',
              min: 0,
              max: 10,
              step: 1,
              get: () => 3,
              set: () => {},
              format: (v) => `${v} dB`,
            },
          ],
        },
      ],
    });
    expect(row('x').getAttribute('aria-valuetext')).toBe('3 dB');
  });

  it('clicking a toggle flips it', () => {
    menu.open();
    row('mute').click();
    expect(state.mute).toBe(true);
  });

  it('destroy removes the DOM and the key listener', () => {
    menu.open();
    menu.destroy();
    expect(document.querySelector('[data-settings-button]')).toBeNull();
    expect(document.querySelector('[data-settings]')).toBeNull();
    const e = key('o');
    expect(e.defaultPrevented).toBe(false);
  });
});

describe('gamepad', () => {
  let frame: ((t: number) => void) | null;
  let pad: { buttons: { pressed: boolean }[]; axes: number[] };
  const tick = (t: number) => {
    const f = frame;
    frame = null;
    f?.(t);
  };
  const setBtn = (i: number, pressed: boolean) => (pad.buttons[i] = { pressed });

  beforeEach(() => {
    menu.destroy();
    frame = null;
    pad = { buttons: Array.from({ length: 17 }, () => ({ pressed: false })), axes: [0, 0] };
    vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
      frame = cb;
      return 1;
    });
    vi.stubGlobal('cancelAnimationFrame', () => {
      frame = null;
    });
    Object.defineProperty(navigator, 'getGamepads', { value: () => [pad], configurable: true });
    menu = mountSettingsMenu({ sections: sections() });
    menu.setAvailable(true);
    menu.open();
    tick(0);
  });
  afterEach(() => {
    // @ts-expect-error test cleanup of the stub
    delete navigator.getGamepads;
  });

  it('d-pad moves and steps, with repeat after a delay', () => {
    setBtn(15, true);
    tick(16);
    expect(state.vol).toBe(0.75);
    tick(100);
    expect(state.vol).toBe(0.75);
    tick(500);
    expect(state.vol).toBe(1);
    setBtn(15, false);
    setBtn(13, true);
    tick(520);
    expect(document.activeElement).toBe(row('mute'));
  });

  it('left stick works past the deadzone and not inside it', () => {
    pad.axes = [0.3, 0.2];
    tick(16);
    expect(state.vol).toBe(0.5);
    pad.axes = [-0.9, 0];
    tick(32);
    expect(state.vol).toBe(0.25);
  });

  it('A activates, B closes', () => {
    pad.axes = [0, 0.9];
    tick(16);
    pad.axes = [0, 0];
    tick(32);
    setBtn(0, true);
    tick(48);
    expect(state.mute).toBe(true);
    setBtn(0, false);
    tick(64);
    setBtn(1, true);
    tick(80);
    expect(menu.isOpen).toBe(false);
    expect(frame).toBeNull();
  });
});
