// @vitest-environment jsdom
// How to play cards (SPEC §6.19): seven cards, each with a title and a body of at most 160 characters,
// and an illustration that mounts delivered art and cleans up.
import { describe, expect, it } from 'vitest';
import { RULES_COPY } from '../../../../content/rules';
import { artUrl, RULES_CARDS } from '../cards';

describe('How to play cards', () => {
  it('has seven cards with a title and a body of at most 160 characters', () => {
    expect(RULES_CARDS).toHaveLength(7);
    for (const c of RULES_CARDS) {
      expect(c.title.length).toBeGreaterThan(0);
      const body = typeof c.body === 'function' ? c.body({ playerCount: 4 }) : c.body;
      expect(body.length).toBeGreaterThan(0);
      expect(body.length).toBeLessThanOrEqual(160);
    }
  });

  it('every art name resolves to a delivered SVG', () => {
    for (const c of RULES_COPY) for (const a of c.art) expect(artUrl(a), a).not.toBeNull();
  });

  it('mounts images and destroys them', () => {
    const slot = document.createElement('div');
    const h = RULES_CARDS[0]!.illustration.mount(slot, { reducedMotion: false });
    expect(slot.querySelectorAll('img').length).toBe(RULES_COPY[0]!.art.length);
    h.destroy();
    expect(slot.children.length).toBe(0);
  });
});
