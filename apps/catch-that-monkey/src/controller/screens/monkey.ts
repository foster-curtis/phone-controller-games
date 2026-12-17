// The monkey screen slot (SPEC §6.13, §12.10). CTM5 built the slot; CTM10 fills it: the monkey's live
// scene (`../monkey/mount.ts` and everything behind it, three.js included) is one dynamic `import()`,
// started by the role reveal (`preloadMonkey`), so it loads during the escape intro and never
// reaches `play.html`'s initial chunk or a keeper phone. Offline dev (`?dev=1`, no relay, no round
// setup) never loads it and shows a placeholder panel instead (BUILD_PLAN §8).
import type * as Mount from '../monkey/mount';
import type { PhoneScreen } from '../../shared/messages';
import { hasRelay } from '../net';
import { el, type ScreenCtx, type View } from '../ui';

export type MonkeyScreen = Extract<PhoneScreen, { kind: 'monkey' | 'headStart' }>;

type MountModule = typeof Mount;
let chunk: Promise<MountModule> | null = null;
let loaded: MountModule | null = null;
const loadChunk = (): Promise<MountModule> =>
  (chunk ??= import('../monkey/mount').then((m) => (loaded = m)));

/** The monkey's chunk once it has loaded (debug hooks), else null; never starts a load. */
export function loadedMonkeyChunk(): MountModule | null {
  return loaded;
}

/** Starts loading the monkey's scene chunk (called when the role reveal says monkey). */
export function preloadMonkey(): Promise<void> {
  if (!hasRelay()) return Promise.resolve();
  return loadChunk().then(() => undefined);
}

export interface MonkeyHandle {
  /** The `monkey` / `headStart` screen changed (head-start countdown, back to chase). */
  update(screen: MonkeyScreen): void;
  destroy(): void;
}

/** Mounts the monkey's live scene into `host` (it waits for the round setup if none came yet). */
export async function mountMonkey(host: HTMLElement, ctx: ScreenCtx): Promise<MonkeyHandle> {
  if (!hasRelay()) {
    const note = el(
      'p',
      { class: 'body muted', 'data-slot': 'monkey-scene' },
      'Monkey scene: needs a room',
    );
    host.append(note);
    return { update() {}, destroy: () => note.remove() };
  }
  const { mountScene } = await loadChunk();
  return mountScene(host, ctx);
}

export function createMonkeyView(screen: MonkeyScreen, ctx: ScreenCtx): View<PhoneScreen> {
  const root = el('section', { class: 'screen monkey-screen', 'data-screen': screen.kind });
  root.dataset.side = 'monkey';
  let handle: MonkeyHandle | null = null;
  let dead = false;
  let last: MonkeyScreen = screen;
  void mountMonkey(root, ctx).then((h) => {
    if (dead) h.destroy();
    else {
      handle = h;
      h.update(last);
    }
  });
  return {
    el: root,
    update(s) {
      if (s.kind !== 'monkey' && s.kind !== 'headStart') return;
      last = s;
      root.dataset.screen = s.kind;
      handle?.update(s);
    },
    destroy() {
      dead = true;
      handle?.destroy();
      root.remove();
    },
  };
}
