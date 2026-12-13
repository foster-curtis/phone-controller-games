// Host settings menu (SPEC §6.10.5): a settings button plus a keyboard- and gamepad-driven DOM
// modal of sections. Imports only packages and its own files (extraction-ready); looks come from
// `--pcg-settings-*` custom properties (settings.css), which the game sets from its brand tokens.
import type { SettingsItem, SettingsMenu, SettingsMenuOptions, SliderItem } from './types';
import './settings.css';

export type * from './types';

export const SETTINGS_BUTTON_LABEL = 'Settings';
export const SETTINGS_TITLE = 'Settings';
export const SETTINGS_CLOSE_LABEL = 'Close';
export const DEFAULT_OPEN_KEY = 'o';

// Gamepad (standard mapping): d-pad buttons, left stick, A = Enter, B = Esc.
const PAD_UP = 12;
const PAD_DOWN = 13;
const PAD_LEFT = 14;
const PAD_RIGHT = 15;
const PAD_A = 0;
const PAD_B = 1;
const STICK_DEADZONE = 0.5;
const REPEAT_DELAY_MS = 400;
const REPEAT_INTERVAL_MS = 120;

type Dir = 'ArrowUp' | 'ArrowDown' | 'ArrowLeft' | 'ArrowRight';

const GEAR_SVG =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">' +
  '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="4" stroke-dasharray="3.53 3.53"/>' +
  '<circle cx="12" cy="12" r="7.5" fill="currentColor"/>' +
  '<circle cx="12" cy="12" r="3" fill="var(--pcg-settings-btn-bg, #22262e)"/></svg>';

const defaultFormat = (item: SliderItem, v: number): string =>
  `${Math.round((v / (item.max || 1)) * 100)}%`;

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

/** Strip float noise from repeated step additions (0.1 + 0.2). */
const tidy = (v: number): number => Math.round(v * 1e9) / 1e9;

interface Row {
  item: SettingsItem;
  el: HTMLElement;
  /** Re-reads the item and updates the DOM. */
  sync(): void;
}

function isEditable(t: EventTarget | null): boolean {
  if (!(t instanceof HTMLElement)) return false;
  if (t.isContentEditable) return true;
  if (t instanceof HTMLTextAreaElement || t instanceof HTMLSelectElement) return true;
  if (t instanceof HTMLInputElement)
    return !['button', 'checkbox', 'radio', 'range'].includes(t.type);
  return false;
}

export function mountSettingsMenu(options: SettingsMenuOptions): SettingsMenu {
  const parent = options.parent ?? document.body;
  const doc = parent.ownerDocument;
  const openKey = (options.openKey ?? DEFAULT_OPEN_KEY).toLowerCase();
  let isOpen = false;
  let available = false;
  let destroyed = false;
  let idCounter = 0;
  const uid = (p: string) => `pcg-settings-${p}-${++idCounter}`;

  // Settings button.
  const button = doc.createElement('button');
  button.type = 'button';
  button.className = 'pcg-settings-btn';
  button.setAttribute('aria-label', SETTINGS_BUTTON_LABEL);
  button.setAttribute('aria-haspopup', 'dialog');
  button.dataset.settingsButton = '';
  button.innerHTML = GEAR_SVG;
  button.hidden = true;

  // Modal.
  const backdrop = doc.createElement('div');
  backdrop.className = 'pcg-settings';
  backdrop.dataset.settings = '';
  backdrop.hidden = true;
  const panel = doc.createElement('div');
  panel.className = 'pcg-settings__panel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  const title = doc.createElement('h2');
  title.className = 'pcg-settings__title';
  title.id = uid('title');
  title.textContent = SETTINGS_TITLE;
  panel.setAttribute('aria-labelledby', title.id);
  panel.append(title);

  const rows: Row[] = [];
  const focusables: HTMLElement[] = [];

  function buildRow(item: SettingsItem): Row {
    const el = doc.createElement('div');
    el.className = 'pcg-settings__item';
    el.tabIndex = 0;
    el.dataset.itemId = item.id;
    const label = doc.createElement('span');
    label.className = 'pcg-settings__label';
    label.id = uid('label');
    label.textContent = item.label;
    el.setAttribute('aria-labelledby', label.id);
    el.append(label);
    const row: Row = { item, el, sync: () => {} };

    if (item.kind === 'slider') {
      el.setAttribute('role', 'slider');
      el.setAttribute('aria-valuemin', String(item.min));
      el.setAttribute('aria-valuemax', String(item.max));
      el.setAttribute('aria-orientation', 'horizontal');
      const track = doc.createElement('span');
      track.className = 'pcg-settings__track';
      const fill = doc.createElement('span');
      fill.className = 'pcg-settings__fill';
      track.append(fill);
      const value = doc.createElement('span');
      value.className = 'pcg-settings__value';
      el.append(track, value);
      track.addEventListener('click', (e) => {
        const r = track.getBoundingClientRect();
        if (r.width <= 0) return;
        const f = clamp((e.clientX - r.left) / r.width, 0, 1);
        const raw = item.min + f * (item.max - item.min);
        item.set(
          clamp(
            tidy(item.min + Math.round((raw - item.min) / item.step) * item.step),
            item.min,
            item.max,
          ),
        );
        row.sync();
        e.stopPropagation();
      });
      row.sync = () => {
        const v = item.get();
        const span = item.max - item.min || 1;
        fill.style.width = `${clamp(((v - item.min) / span) * 100, 0, 100)}%`;
        const text = item.format ? item.format(v) : defaultFormat(item, v);
        value.textContent = text;
        el.setAttribute('aria-valuenow', String(v));
        el.setAttribute('aria-valuetext', text);
      };
    } else {
      el.setAttribute('role', 'switch');
      const sw = doc.createElement('span');
      sw.className = 'pcg-settings__switch';
      el.append(sw);
      el.addEventListener('click', () => {
        item.set(!item.get());
        row.sync();
      });
      row.sync = () => {
        const on = item.get();
        el.setAttribute('aria-checked', String(on));
        sw.textContent = on ? 'On' : 'Off';
      };
    }
    row.sync();
    return row;
  }

  for (const section of options.sections) {
    const group = doc.createElement('div');
    group.className = 'pcg-settings__section';
    group.setAttribute('role', 'group');
    const h = doc.createElement('h3');
    h.className = 'pcg-settings__section-title';
    h.id = uid('section');
    h.textContent = section.title;
    group.setAttribute('aria-labelledby', h.id);
    group.append(h);
    for (const item of section.items) {
      const row = buildRow(item);
      rows.push(row);
      focusables.push(row.el);
      group.append(row.el);
    }
    panel.append(group);
  }

  const closeBtn = doc.createElement('button');
  closeBtn.type = 'button';
  closeBtn.className = 'pcg-settings__close';
  closeBtn.textContent = SETTINGS_CLOSE_LABEL;
  closeBtn.dataset.settingsClose = '';
  focusables.push(closeBtn);
  const hint = doc.createElement('p');
  hint.className = 'pcg-settings__hint';
  hint.textContent = 'Up/Down choose · Left/Right change · Enter select · Esc close';
  panel.append(closeBtn, hint);
  backdrop.append(panel);
  parent.append(button, backdrop);

  function refresh(): void {
    for (const r of rows) r.sync();
  }

  function setOpen(next: boolean, returnFocus = true): void {
    if (destroyed || next === isOpen) return;
    if (next && !available) return;
    isOpen = next;
    backdrop.hidden = !next;
    if (next) {
      refresh();
      (focusables[0] ?? closeBtn).focus();
      startPadPolling();
    } else {
      stopPadPolling();
      if (returnFocus && !button.hidden) button.focus();
    }
    options.onOpenChange?.(next);
  }

  function move(delta: number, wrap: boolean): void {
    const i = focusables.indexOf(doc.activeElement as HTMLElement);
    let n = i < 0 ? 0 : i + delta;
    n = wrap ? (n + focusables.length) % focusables.length : clamp(n, 0, focusables.length - 1);
    focusables[n]?.focus();
  }

  /** Shared by keyboard and gamepad. */
  function act(key: string, shift = false): void {
    const active = doc.activeElement;
    const row = rows.find((r) => r.el === active);
    switch (key) {
      case 'ArrowUp':
        move(-1, false);
        break;
      case 'ArrowDown':
        move(1, false);
        break;
      case 'Tab':
        move(shift ? -1 : 1, true);
        break;
      case 'ArrowLeft':
      case 'ArrowRight': {
        if (!row) break;
        const dir = key === 'ArrowLeft' ? -1 : 1;
        if (row.item.kind === 'slider') {
          const it = row.item;
          const v = clamp(tidy(it.get() + dir * it.step), it.min, it.max);
          it.set(v);
        } else {
          row.item.set(!row.item.get());
        }
        row.sync();
        break;
      }
      case 'Enter':
      case ' ':
        if (active === closeBtn) setOpen(false);
        else if (row && row.item.kind === 'toggle') {
          row.item.set(!row.item.get());
          row.sync();
        }
        break;
      case 'Escape':
        setOpen(false);
        break;
    }
  }

  const HANDLED = new Set([
    'ArrowUp',
    'ArrowDown',
    'ArrowLeft',
    'ArrowRight',
    'Enter',
    ' ',
    'Escape',
    'Tab',
  ]);

  function onKeyDown(e: KeyboardEvent): void {
    const isOpenKey = e.key.toLowerCase() === openKey && !e.ctrlKey && !e.metaKey && !e.altKey;
    if (!isOpen) {
      if (!available || !isOpenKey || e.repeat || isEditable(e.target)) return;
      e.preventDefault();
      e.stopPropagation();
      setOpen(true);
      return;
    }
    // Open: nothing reaches the game.
    e.stopPropagation();
    if (isOpenKey) {
      e.preventDefault();
      setOpen(false);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (HANDLED.has(e.key)) {
      e.preventDefault();
      act(e.key, e.shiftKey);
    } else if (e.key.length === 1) e.preventDefault();
  }

  function onKeyUp(e: KeyboardEvent): void {
    if (isOpen) e.stopPropagation();
  }

  // Gamepad polling, only while open.
  const canPoll =
    typeof requestAnimationFrame === 'function' &&
    typeof navigator !== 'undefined' &&
    typeof navigator.getGamepads === 'function';
  let raf = 0;
  let prevBtn = { a: true, b: true };
  let heldDir: Dir | null = null;
  let nextRepeat = 0;

  function readDir(pad: Gamepad): Dir | null {
    const pressed = (i: number) => !!pad.buttons[i]?.pressed;
    if (pressed(PAD_UP)) return 'ArrowUp';
    if (pressed(PAD_DOWN)) return 'ArrowDown';
    if (pressed(PAD_LEFT)) return 'ArrowLeft';
    if (pressed(PAD_RIGHT)) return 'ArrowRight';
    const x = pad.axes[0] ?? 0;
    const y = pad.axes[1] ?? 0;
    if (Math.max(Math.abs(x), Math.abs(y)) < STICK_DEADZONE) return null;
    if (Math.abs(y) >= Math.abs(x)) return y < 0 ? 'ArrowUp' : 'ArrowDown';
    return x < 0 ? 'ArrowLeft' : 'ArrowRight';
  }

  function poll(now: number): void {
    raf = 0;
    if (!isOpen || destroyed) return;
    let dir: Dir | null = null;
    let a = false;
    let b = false;
    for (const pad of navigator.getGamepads()) {
      if (!pad) continue;
      dir ??= readDir(pad);
      a ||= !!pad.buttons[PAD_A]?.pressed;
      b ||= !!pad.buttons[PAD_B]?.pressed;
    }
    if (dir === null) heldDir = null;
    else if (dir !== heldDir) {
      heldDir = dir;
      nextRepeat = now + REPEAT_DELAY_MS;
      act(dir);
    } else if (now >= nextRepeat) {
      nextRepeat = now + REPEAT_INTERVAL_MS;
      act(dir);
    }
    const wasA = prevBtn.a;
    const wasB = prevBtn.b;
    prevBtn = { a, b };
    if (a && !wasA) act('Enter');
    if (b && !wasB && isOpen) act('Escape');
    if (isOpen) raf = requestAnimationFrame(poll);
  }

  function startPadPolling(): void {
    if (!canPoll || raf) return;
    // Buttons already down when the menu opens must be released before they count.
    prevBtn = { a: true, b: true };
    heldDir = null;
    raf = requestAnimationFrame(poll);
  }

  function stopPadPolling(): void {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  }

  button.addEventListener('click', () => setOpen(!isOpen));
  closeBtn.addEventListener('click', () => setOpen(false));
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) setOpen(false);
  });
  doc.addEventListener('keydown', onKeyDown, true);
  doc.addEventListener('keyup', onKeyUp, true);

  return {
    open: () => setOpen(true),
    close: () => setOpen(false),
    get isOpen() {
      return isOpen;
    },
    setAvailable(next) {
      if (destroyed) return;
      available = next;
      button.hidden = !next;
      if (!next) setOpen(false, false);
    },
    refresh,
    destroy() {
      if (destroyed) return;
      if (isOpen) setOpen(false, false);
      destroyed = true;
      stopPadPolling();
      doc.removeEventListener('keydown', onKeyDown, true);
      doc.removeEventListener('keyup', onKeyUp, true);
      button.remove();
      backdrop.remove();
    },
  };
}
