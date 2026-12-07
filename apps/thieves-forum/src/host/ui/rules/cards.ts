// How to play cards (SPEC §6.19): `src/content/rules.ts` copy plus an illustration per card, composed
// from the delivered `art/forum/**` SVGs (used as-is). Fed to the kit shell by `createTvUi`.
import type { RulesCard, RulesIllustration } from '@pcg/game-kit';
import { RULES_COPY, type RulesCopy } from '../../../content/rules';

const URLS = import.meta.glob<string>(
  [
    '../../../../art/forum/characters/*/*.svg',
    '../../../../art/forum/effects/*.svg',
    '../../../../art/forum/items/*/*.svg',
    '../../../../art/forum/stalls/*.svg',
  ],
  { query: '?url', import: 'default', eager: true },
);

/** URL of a delivered SVG named "<folder>/<file>" (no extension), or null when it is missing. */
export function artUrl(name: string): string | null {
  return URLS[`../../../../art/forum/${name}.svg`] ?? null;
}

function illustrate(art: readonly string[]): RulesIllustration {
  return {
    mount(slot) {
      const row = document.createElement('div');
      row.className = 'tv-rules-row';
      row.style.cssText =
        'display:flex;align-items:center;justify-content:center;gap:4%;height:100%';
      for (const name of art) {
        const url = artUrl(name);
        if (!url) continue; // dev-only gap: a missing piece just leaves the row shorter
        const img = document.createElement('img');
        img.className = 'tv-rules-art';
        img.style.cssText = 'flex:1 1 0;min-width:0;width:auto;max-width:30%';
        img.src = url;
        img.alt = '';
        row.append(img);
      }
      slot.append(row);
      return { destroy: () => row.remove() };
    },
  };
}

export const toCard = (c: RulesCopy): RulesCard => ({
  title: c.title,
  body: c.body,
  ...(c.note ? { note: c.note } : {}),
  illustration: illustrate(c.art),
});

export const RULES_CARDS: readonly RulesCard[] = RULES_COPY.map(toCard);
