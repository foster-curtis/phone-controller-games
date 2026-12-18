// How to play on the TV (SPEC §6.15, PLATFORM decision #12): the game-kit rules shell with this
// game's six cards (`src/content/howto.ts`, DRAFT copy) and manifest illustrations. The round
// machine owns which card is up; this only draws it. Keys and gamepad are wired to the host's
// controls only when `onAction` is given (the gallery and tests leave them off).
import { createRulesShell, type RulesAction, type RulesCard, type RulesShell } from '@pcg/game-kit';
import { ASSETS_2D } from '../../../assets/2d';
import { HOWTO_CARDS } from '../../../content/howto';
import './howto.css';

/** One card's picture: the manifest image for its name, so the art pass swaps it in. */
function illustration(card: (typeof HOWTO_CARDS)[number]): RulesCard['illustration'] {
  return {
    mount(slot) {
      const img = document.createElement('img');
      img.className = 'tv-howto-img';
      img.src = ASSETS_2D[card.image];
      img.alt = '';
      img.dataset.asset = card.image;
      slot.append(img);
      return { destroy: () => img.remove() };
    },
  };
}

export const RULES_CARD_DEFS: readonly RulesCard[] = HOWTO_CARDS.map((c) => ({
  title: c.title,
  body: c.body,
  ...(c.note ? { note: c.note } : {}),
  illustration: illustration(c),
}));

export interface HowTo {
  readonly el: HTMLElement;
  show(card: number, cards: number): void;
  destroy(): void;
}

export function createHowTo(onAction?: (a: RulesAction) => void): HowTo {
  const shell: RulesShell = createRulesShell({
    cards: RULES_CARD_DEFS,
    onAction: onAction ?? (() => undefined),
    keys: !!onAction,
    gamepad: !!onAction,
    classes: { root: 'tv-howto', title: 'banner raised', body: 'name-tv' },
  });
  const el = document.createElement('section');
  el.className = 'tv-view tv-howto-view';
  el.dataset.tv = 'howToPlay';
  el.append(shell.element);
  return {
    el,
    show: (card, cards) => shell.show({ card, cards }, { playerCount: 0 }),
    destroy: () => shell.destroy(),
  };
}
