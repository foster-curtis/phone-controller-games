// The TV's DOM UI (SPEC §6.11, §6.12, §6.14; BUILD_PLAN CTM6): renders every `TvView` kind as a
// `[data-tv=<kind>]` element over the 3D layer. Title and lobby are `lobby.ts`; the in-round views
// are HUD overlays positioned by the rectangles in `UiContext.hud` (CTM9 supplies them); results and
// How to play are `results/` and `howto/` (CTM13). The UI only reads views and view models, never sim state.
import type { PlayerColorId } from '../../shared/theme';
import { createLobby, type Lobby } from '../lobby';
import type { TvView } from '../round/types';
import { h, setText } from './dom';
import { secondsLeft } from './format';
import { createHud, type Hud } from './hud';
import { createHowTo } from './howto';
import { renderResults } from './results';
import type { HudModel, QuadrantOverlay, UiContext } from './types';

export const CAUGHT_TEXT = 'Caught!';
export const TIME_UP_TEXT = "Time's up!";
export const WAITING_MONKEY_TEXT = 'Waiting for the monkey…';
export const CALLED_OFF_TEXT = 'Round called off';

export type TvKind = TvView['kind'];

/** Kinds that keep the split screen, so the quadrant HUD stays up. */
const HUD_KINDS: ReadonlySet<TvKind> = new Set(['headStart', 'go', 'chase', 'paused', 'resume']);

const EMPTY_HUD: HudModel = {
  keepers: 2,
  quadrants: [],
  panel: null,
  timerMs: 0,
  timerRect: null,
  overview: null,
  code: null,
};

export interface TvUi {
  readonly root: HTMLElement;
  /** The `data-tv` kind on screen. */
  current(): TvKind | null;
  show(view: TvView, ctx?: UiContext): void;
}

interface Mounted {
  kind: TvKind;
  el: HTMLElement;
  update(view: TvView, ctx: UiContext): void;
  /** Tears down listeners the view added (How to play's keys and gamepad). */
  destroy?(): void;
}

function overlayFor(view: TvView): QuadrantOverlay {
  if (view.kind === 'headStart') return { kind: 'countdown', seconds: secondsLeft(view.endsInMs) };
  if (view.kind === 'go') return { kind: 'go' };
  return { kind: 'none' };
}

export function createTvUi(parent: HTMLElement, origin: string): TvUi {
  const root = h('div', 'tv-ui');
  parent.append(root);
  let lobby: Lobby | null = null;
  let mounted: Mounted | null = null;

  function mountLobby(kind: 'title' | 'lobby'): Mounted {
    lobby ??= createLobby(root, origin);
    lobby.setKind(kind);
    return {
      kind,
      el: lobby.root,
      update(view, ctx) {
        const code = ctx.code ?? null;
        if (view.kind === 'lobby') {
          lobby!.update({
            code,
            players: view.players,
            canStart: view.canStart,
            minPlayers: view.minPlayers,
          });
        } else {
          lobby!.update({ code, players: [], canStart: false, minPlayers: 0 });
        }
      },
    };
  }

  function mountSection(kind: TvKind): Mounted {
    const el = h('section', 'tv-view');
    el.dataset.tv = kind;
    let hud: Hud | null = null;
    if (HUD_KINDS.has(kind)) {
      hud = createHud();
      el.append(hud.el);
    }
    const text = h('div', 'tv-center');
    const main = h('h1', 'banner tv-banner raised');
    main.dataset.role = 'banner';
    const sub = h('p', 'label tv-sub');
    sub.dataset.role = 'sub';
    text.append(main, sub);
    el.append(text);
    return {
      kind,
      el,
      update(view, ctx) {
        hud?.update(ctx.hud ?? { ...EMPTY_HUD, code: ctx.code ?? null }, overlayFor(view));
        text.hidden = false;
        main.className = 'banner tv-banner raised';
        delete el.dataset.color;
        switch (view.kind) {
          case 'pick':
            setText(main, `${view.monkeyName} is the monkey!`);
            main.classList.add('tv-banner-monkey');
            setText(sub, 'Zookeepers, get ready.');
            break;
          case 'caught': {
            setText(main, CAUGHT_TEXT);
            // §6.9: "Caught!" in the catching keeper's player color.
            main.classList.add('tv-caught', `pc-${view.catcherColor}`);
            el.dataset.color = view.catcherColor;
            setText(sub, `${view.catcherName} got him!`);
            break;
          }
          case 'timeUp':
            setText(main, TIME_UP_TEXT);
            setText(sub, '');
            break;
          case 'paused':
            setText(main, WAITING_MONKEY_TEXT);
            setText(sub, `Round called off in ${secondsLeft(view.endsInMs)} s`);
            break;
          case 'resume':
            setText(main, String(secondsLeft(view.endsInMs)));
            setText(sub, 'The monkey is back!');
            break;
          case 'calledOff':
            setText(main, CALLED_OFF_TEXT);
            setText(sub, 'Back to the lobby…');
            break;
          default:
            // intro, headStart, go, chase: the HUD (or CTM12's intro) carries it.
            text.hidden = true;
        }
      },
    };
  }

  function mountHowTo(ctx: UiContext): Mounted {
    const howTo = createHowTo(ctx.onControl);
    return {
      kind: 'howToPlay',
      el: howTo.el,
      update(view) {
        if (view.kind === 'howToPlay') howTo.show(view.card, view.cards);
      },
      destroy: () => howTo.destroy(),
    };
  }

  function mountResults(): Mounted {
    const el = h('section', 'tv-view tv-results');
    el.dataset.tv = 'results';
    return {
      kind: 'results',
      el,
      update(view, ctx) {
        if (view.kind !== 'results') return;
        const colors: Record<string, PlayerColorId> = ctx.colors ?? {};
        renderResults(el, { record: view.record, names: view.names, colors });
      },
    };
  }

  return {
    root,
    current: () => mounted?.kind ?? null,
    show(view, ctx = {}) {
      const toLobby = isLobbyKind(view.kind);
      const same =
        mounted !== null && (mounted.kind === view.kind || (toLobby && isLobbyKind(mounted.kind)));
      if (!same) {
        // Different screen: swap it. The lobby element stays built but hidden.
        if (mounted) {
          if (mounted.el === lobby?.root) mounted.el.hidden = true;
          else {
            mounted.destroy?.();
            mounted.el.remove();
          }
        }
        if (view.kind === 'title' || view.kind === 'lobby') {
          mounted = mountLobby(view.kind);
          mounted.el.hidden = false;
        } else {
          mounted =
            view.kind === 'results'
              ? mountResults()
              : view.kind === 'howToPlay'
                ? mountHowTo(ctx)
                : mountSection(view.kind);
          root.append(mounted.el);
        }
      } else if (view.kind === 'title' || view.kind === 'lobby') {
        lobby?.setKind(view.kind);
        mounted!.kind = view.kind;
      }
      mounted!.update(view, ctx);
    },
  };
}

function isLobbyKind(kind: TvKind | undefined): boolean {
  return kind === 'title' || kind === 'lobby';
}
