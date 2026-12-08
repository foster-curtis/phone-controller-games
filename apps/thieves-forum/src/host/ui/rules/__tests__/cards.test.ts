// @vitest-environment jsdom
// How to play cards (SPEC §6.19): seven cards, each with a title and a body of at most 160 characters,
// every card backed by a scripted scene, and an illustration that mounts and cleans up.
import { describe, expect, it } from 'vitest';
import { RULES_COPY, RULES_COPY_STATUS } from '../../../../content/rules';
import { RULES_CARDS, sceneFor } from '../cards';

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

  it('stays marked DRAFT until C3 approves the wording', () => {
    expect(RULES_COPY_STATUS).toBe('DRAFT');
  });

  it('every card has a scene script of the same id', () => {
    for (const c of RULES_COPY) expect(sceneFor(c.id).id).toBe(c.id);
  });

  it('destroying a card before its scene loads leaves nothing in the slot', () => {
    const slot = document.createElement('div');
    const h = RULES_CARDS[0]!.illustration.mount(slot, { reducedMotion: false });
    h.destroy();
    h.destroy();
    expect(slot.children.length).toBe(0);
  });
});
