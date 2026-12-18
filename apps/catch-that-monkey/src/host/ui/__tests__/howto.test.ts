// @vitest-environment jsdom
// How to play on the TV (SPEC §6.15, BUILD_PLAN CTM13): six cards in order, each with its manifest
// illustration; the draft copy keeps SPEC §6.15's card 5 wording.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HOWTO_CARDS, HOWTO_COPY_STATUS } from '../../../content/howto';
import { createTvUi, type TvUi } from '../tvUi';

let ui: TvUi;
beforeEach(() => {
  document.head.replaceChildren();
  document.body.replaceChildren();
  ui = createTvUi(document.body, 'https://example.test');
});
const q = (sel: string) => document.body.querySelector<HTMLElement>(sel);

describe('how to play', () => {
  it('has six cards in SPEC §6.15 order, marked DRAFT', () => {
    expect(HOWTO_COPY_STATUS).toBe('DRAFT');
    expect(HOWTO_CARDS.map((c) => c.image)).toEqual([
      'howto1',
      'howto2',
      'howto3',
      'howto4',
      'howto5',
      'howto6',
    ]);
    expect(HOWTO_CARDS[4]!.body).toBe(
      "Ramps go both ways. Slides only go down, and once you're on one you can't stop. Wait at the bottom!",
    );
  });

  it('shows each card in turn with its illustration', () => {
    HOWTO_CARDS.forEach((card, i) => {
      ui.show({ kind: 'howToPlay', card: i, cards: 6 });
      expect(q('[data-tv=howToPlay]')).not.toBeNull();
      expect(q('.pcg-rules__title')!.textContent).toBe(card.title);
      expect(q('.pcg-rules__body')!.textContent).toBe(card.body);
      expect(q('.tv-howto-img')!.dataset.asset).toBe(card.image);
      expect(document.body.querySelectorAll('.pcg-rules__dot.is-on')).toHaveLength(1);
    });
  });

  it('routes keys to onControl only when given, and stops on leave', () => {
    const onControl = vi.fn();
    ui.show({ kind: 'howToPlay', card: 0, cards: 6 }, { onControl });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(onControl.mock.calls.map((c) => c[0])).toEqual(['next', 'skip']);
    ui.show({ kind: 'lobby', players: [], canStart: false, minPlayers: 3 });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(onControl).toHaveBeenCalledTimes(2);
  });
});
