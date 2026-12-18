// Phone app (SPEC §3, §6.13; PLATFORM §3): the controller-kit app shell (Wake Lock, manual full-screen
// button, reconnecting / host-away / kicked / room-closed overlays, landscape with the rotate overlay,
// `?debug=1` diagnostics), the phone-local join screen (room code + name) and "Connected, watch the
// TV", and the screen router: every host `screen` message is shown by its `kind` (`screens/`).
// Screens that share a group update in place (keeper ↔ head start keeps a held thumb). The client is
// injected: main.ts passes the relay client, dev mode and tests a fake. Never imports host code (lint).
import {
  createAppShell,
  createScreenRouter,
  defaultStorage,
  readStored,
  writeStored,
  type ShellClient,
} from '@pcg/controller-kit';
import markUrl from '../../brand/mark-simple.svg?url';
import { title } from '../../game.meta';
import {
  CTM_PROTOCOL,
  cleanName,
  GAME_ID,
  isHostMsg,
  MAX_PLAYERS,
  NAME_MAX,
  type PhoneMsg,
  type PhoneScreen,
} from '../shared/messages';
import { GAME_VERSION } from '../shared/version';
import { createKeeperView } from './screens/keeper';
import { createLobbyView } from './screens/lobby';
import { createMonkeyView } from './screens/monkey';
import { createResultsView } from './screens/results';
import { createRoleView } from './screens/role';
import { createRulesView } from './screens/rules';
import { createStatusView, isStatusScreen } from './screens/status';
import type { ScreenCtx, View } from './ui';

const OVERLAYS = ['reconnecting', 'hostAway', 'rotate', 'kicked', 'closed'] as const;
type AppOverlay = 'kicked' | 'closed';

export const NAME_KEY = 'catch-that-monkey:name';
/** Set when Join had to reload the page under a new `?code=`: join again on arrival. */
export const AUTOJOIN_KEY = 'catch-that-monkey:autojoin';

const TEXT = {
  reconnecting: { title: 'Reconnecting…', body: 'Hang on, finding the game again.' },
  hostAway: { title: 'TV is away', body: 'Waiting for the TV to come back.' },
  rotate: { title: 'Turn your phone sideways', body: `${title} plays in landscape.` },
  kicked: { title: 'You were removed', body: 'Ask the group leader if you want back in.' },
  closed: { title: 'Game closed', body: 'This room is gone. Scan the TV for a new code.' },
};

export interface AppOptions {
  root: HTMLElement;
  client: ShellClient;
  /** The room this page's client is joined to (`?code=`), or null. */
  code: string | null;
  /** Join with a different code: main.ts reloads under `?code=`. */
  goToRoom?: (code: string) => void;
  storage?: Parameters<typeof readStored>[1];
  session?: Parameters<typeof readStored>[1];
  platform?: Parameters<typeof createAppShell>[0]['platform'];
  /** Sees every message the app sends (dev mode's tuple readout). */
  onSent?: (msg: PhoneMsg) => void;
  /** Page reload for the outdated screen (tests inject a spy). */
  reload?: () => void;
}

/** What is showing: 'join', 'connected' (joined, no host screen yet) or a `PhoneScreen` kind. */
export interface App {
  screen(): string;
  overlays(): string[];
  setOverlay(name: string, on: boolean): void;
  destroy(): void;
}

/** Screens in one group share a view, updated in place (a held thumb survives). */
type Group = 'lobby' | 'rules' | 'role' | 'keeper' | 'monkey' | 'results' | 'status';

function groupOf(s: PhoneScreen): Group {
  switch (s.kind) {
    case 'lobby':
    case 'rules':
    case 'role':
    case 'results':
    case 'monkey':
      return s.kind;
    case 'keeper':
      return 'keeper';
    case 'headStart':
      return s.role === 'monkey' ? 'monkey' : 'keeper'; // the monkey already runs
    default:
      return 'status';
  }
}

function createView(s: PhoneScreen, ctx: ScreenCtx): View<PhoneScreen> {
  switch (s.kind) {
    case 'lobby':
      return createLobbyView(s, ctx);
    case 'rules':
      return createRulesView(s, ctx);
    case 'role':
      return createRoleView(s);
    case 'results':
      return createResultsView(s, ctx);
    case 'monkey':
      return createMonkeyView(s, ctx);
    case 'keeper':
      return createKeeperView(s, ctx);
    case 'headStart':
      return s.role === 'monkey' ? createMonkeyView(s, ctx) : createKeeperView(s, ctx);
    default:
      if (isStatusScreen(s)) return createStatusView(s, ctx);
      throw new Error(`unknown screen ${(s as { kind: string }).kind}`);
  }
}

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  text?: string,
): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (text !== undefined) e.textContent = text;
  return e;
}

function sessionStore(): Storage | undefined {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined; // blocked: no auto-join after the reload, the player taps Join again
  }
}

export function createApp(opts: AppOptions): App {
  const { client } = opts;
  const storage = opts.storage ?? defaultStorage();
  const session = opts.session ?? sessionStore();
  const shell = createAppShell<AppOverlay>({
    root: opts.root,
    client,
    overlays: OVERLAYS,
    text: TEXT,
    game: GAME_ID,
    version: GAME_VERSION,
    // Landscape game (SPEC §3): the kit's landscape lock and rotate overlay stay on. The corner
    // full-screen button sits top-left, clear of the right-hand action buttons to come.
    platform: { fullscreenCorner: 'top-left', ...opts.platform },
  });

  let current = 'join';
  /** The name sent to the host; re-sent after every reconnect. */
  let joinedAs: string | null = null;
  /** True once the host has sent a screen: a later `joined` (after a reconnect) must not cover it. */
  let hosted = false;

  const send = (msg: PhoneMsg) => {
    client.send(msg);
    opts.onSent?.(msg);
  };
  const ctx: ScreenCtx = {
    send,
    reload: opts.reload ?? (() => location.reload()),
    client,
  };
  const router = createScreenRouter<PhoneScreen, Group>({
    host: shell.screenHost,
    groupOf,
    create: (s) => createView(s, ctx),
  });

  function showScreen(s: PhoneScreen): void {
    hosted = true;
    current = s.kind;
    router.show(s);
  }

  function showJoin(error = ''): void {
    current = 'join';
    const form = el('form', { class: 'screen join', 'data-screen': 'join', novalidate: '' });
    const code = el('input', {
      name: 'code',
      class: 'code',
      autocomplete: 'off',
      autocapitalize: 'characters',
      maxlength: '4',
      placeholder: 'CODE',
      'aria-label': 'Room code',
    });
    code.value = opts.code ?? '';
    const name = el('input', {
      name: 'name',
      class: 'label',
      autocomplete: 'nickname',
      maxlength: String(NAME_MAX),
      placeholder: 'Your name',
      'aria-label': 'Your name',
    });
    name.value = readStored(NAME_KEY, storage) ?? '';
    const err = el('p', { class: 'caption join-error', role: 'alert' }, error);
    const button = el(
      'button',
      { type: 'submit', class: 'primary button block', 'data-action': 'join' },
      'Join',
    );
    form.append(el('h1', { class: 'banner' }, title), code, name, err, button);
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const room = code.value.trim().toUpperCase();
      const n = cleanName(name.value);
      if (!/^[A-Z]{4}$/.test(room))
        return void (err.textContent = 'Enter the 4-letter code on the TV.');
      if (!n) return void (err.textContent = 'Enter your name.');
      writeStored(NAME_KEY, n, storage);
      if (room !== opts.code) {
        writeStored(AUTOJOIN_KEY, room, session);
        opts.goToRoom?.(room);
        return;
      }
      joinedAs = n;
      button.disabled = true;
      button.textContent = 'Joining…';
      if (client.status === 'open') send({ t: 'join', name: n, v: CTM_PROTOCOL });
    });
    router.showLocal('join', form);
    if (opts.code && readStored(AUTOJOIN_KEY, session) === opts.code && name.value) {
      writeStored(AUTOJOIN_KEY, '', session);
      form.requestSubmit();
    }
  }

  function showConnected(name: string): void {
    current = 'connected';
    const box = el('section', { class: 'screen connected', 'data-screen': 'connected' });
    const mark = el('img', { class: 'connected-mark', src: markUrl, alt: '' });
    box.append(
      mark,
      el('p', { class: 'name-phone' }, name),
      el('h1', { class: 'banner raised' }, 'Connected'),
      el('p', { class: 'body' }, 'Watch the TV.'),
    );
    router.showLocal('connected', box);
  }

  const offs = [
    client.onMessage((d) => {
      if (!isHostMsg(d)) return;
      if (d.t === 'joined') {
        if (!hosted) showConnected(d.name);
      } else if (d.t === 'screen') showScreen(d.screen);
    }),
    client.onStatus((s) => {
      shell.screenHost.dataset.conn = s === 'open' ? 'open' : 'down';
      if (s === 'open' && joinedAs) send({ t: 'join', name: joinedAs, v: CTM_PROTOCOL });
    }),
    client.onKicked(() => shell.setOverlay('kicked', true)),
    client.onError((e) => {
      if (e.code === 'room-closed' || e.code === 'no-room') shell.setOverlay('closed', true);
      // The relay refuses a 6th phone before the host sees it (§6.14, decision #41).
      else if (e.code === 'room-full') showScreen({ kind: 'roomFull', max: MAX_PLAYERS });
    }),
  ];

  shell.screenHost.dataset.conn = client.status === 'open' ? 'open' : 'down';
  showJoin();

  return {
    screen: () => current,
    overlays: () => shell.overlays(),
    setOverlay: (name, on) => shell.setOverlay(name as AppOverlay, on),
    destroy() {
      for (const off of offs) off();
      router.destroy();
      shell.destroy();
    },
  };
}
