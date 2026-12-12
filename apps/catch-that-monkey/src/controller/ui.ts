// Shared phone UI bits (SPEC §6.0, §6.13): element helpers, brand buttons, the player-color banner,
// the tinted keeper look, and the countdown ticker. Colors come from brand.css variables only; the
// monkey's leaf green goes on monkey-side elements only (`data-side="monkey"`, SPEC §6.0).
import { el, type ShellClient } from '@pcg/controller-kit';
import type { PhoneMsg, Role } from '../shared/messages';
import type { PlayerColorId } from '../shared/theme';
import { ASSETS_2D } from '../assets/2d';
import type { KeeperLook } from '../shared/messages';

export { el };

/** What every screen view needs from the app. */
export interface ScreenCtx {
  send(msg: PhoneMsg): void;
  /** Reload the page (the outdated screen). */
  reload(): void;
  /** The room's relay client, for the monkey slot (CTM10) to subscribe to `round` / `snap`. */
  client: ShellClient;
}

export interface View<S> {
  el: HTMLElement;
  update(screen: S): void;
  destroy(): void;
}

type ButtonKind = 'primary' | 'monkey' | 'quiet';
const BUTTON_CLASS: Record<ButtonKind, string> = {
  primary: 'btn block button',
  monkey: 'btn block-leaf button',
  quiet: 'btn block-surface button',
};

export function button(
  label: string,
  kind: ButtonKind,
  onClick: () => void,
  attrs: Record<string, string> = {},
): HTMLButtonElement {
  const b = el('button', { type: 'button', class: BUTTON_CLASS[kind], ...attrs }, label);
  if (kind === 'monkey') b.dataset.side = 'monkey';
  b.addEventListener('click', onClick);
  return b;
}

/** Points `--pc` / `--pc-on` at a player color's brand variables. */
export function playerStyle(node: HTMLElement, color: PlayerColorId): void {
  node.style.setProperty('--pc', `var(--player-${color})`);
  node.style.setProperty('--pc-on', `var(--player-${color}-on)`);
  node.dataset.color = color;
}

/** Top banner on keeper and lobby screens: player color, name, connection dot (SPEC §6.13). */
export function banner(name: string, color: PlayerColorId): HTMLElement {
  const b = el(
    'header',
    { class: 'banner-bar', 'data-role': 'banner' },
    el('span', { class: 'conn-dot', 'aria-hidden': 'true' }),
    el('span', { class: 'name-phone', 'data-role': 'name' }, name),
  );
  playerStyle(b, color);
  return b;
}

/** The keeper look from the 2D manifest, tinted to the player color (the art agent swaps the files). */
export function keeperLook(look: KeeperLook, color: PlayerColorId, cls = ''): HTMLElement {
  const frame = el(
    'span',
    { class: `keeper-look ${cls}`.trim(), 'data-look': look },
    el('img', {
      src: look === 'man' ? ASSETS_2D.keeperMan : ASSETS_2D.keeperWoman,
      alt: look === 'man' ? 'Zookeeper (man)' : 'Zookeeper (woman)',
      draggable: 'false',
    }),
  );
  playerStyle(frame, color);
  return frame;
}

export function monkeyFace(cls = ''): HTMLImageElement {
  const img = el('img', {
    class: `monkey-face ${cls}`.trim(),
    src: ASSETS_2D.monkeyFace,
    alt: '',
    draggable: 'false',
  });
  img.dataset.side = 'monkey';
  return img;
}

export const roleHeadline = (role: Role): string =>
  role === 'monkey' ? "YOU'RE THE MONKEY!" : "YOU'RE A ZOOKEEPER";

/**
 * Counts a host-sent `endsInMs` down locally (countdowns never travel as wall-clock times, SPEC
 * §12.4). Calls `render(secondsLeft)` now and on every tick.
 */
export interface Countdown {
  set(endsInMs: number): void;
  destroy(): void;
}
export function createCountdown(render: (seconds: number) => void, tickMs = 100): Countdown {
  let deadline = 0;
  const tick = () => render(Math.max(0, Math.ceil((deadline - Date.now()) / 1000)));
  const timer = setInterval(tick, tickMs);
  return {
    set(endsInMs) {
      deadline = Date.now() + Math.max(0, endsInMs);
      tick();
    },
    destroy() {
      clearInterval(timer);
    },
  };
}
