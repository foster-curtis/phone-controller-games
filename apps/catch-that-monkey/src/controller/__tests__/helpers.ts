// Test harness for the phone app (jsdom): mounts `createApp` on a local client, joins, shows screens.
import { createLocalClient, type LocalClient } from '@pcg/controller-kit';
import { createApp, type App } from '../app';
import type { PhoneMsg, PhoneScreen } from '../../shared/messages';

/** Dispatches a pointer event (jsdom's PointerEvent support varies, so fall back to a MouseEvent). */
export function pointer(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  pointerId = 1,
  x = 0,
  y = 0,
): void {
  const init = { bubbles: true, cancelable: true, clientX: x, clientY: y };
  const ev =
    typeof PointerEvent === 'function'
      ? new PointerEvent(type, { ...init, pointerId })
      : Object.assign(new MouseEvent(type, init), { pointerId });
  target.dispatchEvent(ev);
}

export interface Harness {
  root: HTMLElement;
  client: LocalClient;
  app: App;
  reloads: number;
  show(screen: PhoneScreen): void;
  /** Every message the phone sent, in order. */
  sent(): PhoneMsg[];
  /** `[data-screen=<kind>]` in the screen host. */
  screen(kind: string): HTMLElement | null;
}

export function mount(): Harness {
  document.body.innerHTML = '<div id="app"></div>';
  const root = document.getElementById('app') as HTMLElement;
  const client = createLocalClient();
  const mem = new Map<string, string>();
  const store = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, v),
    removeItem: (k: string) => void mem.delete(k),
  } as Storage;
  const h: Harness = {
    root,
    client,
    reloads: 0,
    app: createApp({
      root,
      client,
      code: 'ABCD',
      storage: store,
      session: store,
      reload: () => void h.reloads++,
    }),
    show: (screen) => client.emit({ t: 'screen', screen }),
    sent: () => client.sent as PhoneMsg[],
    screen: (kind) => root.querySelector<HTMLElement>(`[data-screen="${kind}"]`),
  };
  return h;
}
