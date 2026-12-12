// The monkey screen slot (SPEC §6.13, §12.10). CTM5 builds only the slot: the monkey's live scene is
// CTM2's (`src/controller/monkey/**`) and CTM10 wires it by filling the two functions below with a
// dynamic `import('../monkey/…')`, so three.js never reaches `play.html`'s initial chunk. Until then
// both are stubs: `preloadMonkey` resolves at once and `mountMonkey` draws a placeholder panel.
import type { PhoneScreen } from '../../shared/messages';
import { el, type ScreenCtx, type View } from '../ui';

export type MonkeyScreen = Extract<PhoneScreen, { kind: 'monkey' | 'headStart' }>;

/** Starts loading the monkey's scene chunk (called when the role reveal says monkey). CTM10 fills. */
export function preloadMonkey(): Promise<void> {
  return Promise.resolve();
}

export interface MonkeyHandle {
  /** The `monkey` / `headStart` screen changed (head-start countdown, back to chase). */
  update(screen: MonkeyScreen): void;
  destroy(): void;
}

/**
 * Mounts the monkey's live scene into `host`. CTM10 replaces the body with
 * `const { mountScene } = await import('../monkey/mount'); return mountScene(host, ctx)`.
 * The stub is a dev-only placeholder (BUILD_PLAN §8).
 */
export async function mountMonkey(host: HTMLElement, _ctx: ScreenCtx): Promise<MonkeyHandle> {
  const note = el(
    'p',
    { class: 'body muted', 'data-slot': 'monkey-scene' },
    'Monkey scene: coming in CTM10',
  );
  host.append(note);
  return {
    update() {},
    destroy() {
      note.remove();
    },
  };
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
