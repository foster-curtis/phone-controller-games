// How to play cards (SPEC §6.19): `src/content/rules.ts` copy plus a scripted, looping Phaser scene
// per card (`src/host/scene/rules/`, C3 note: no more still images). Fed to the kit shell by
// `createTvUi`. The scene's game loads on demand (the shell mounts a card, and destroys it on the
// next one), so the card list itself stays plain data for tests and the lobby.
import type { RulesCard, RulesIllustration } from '@pcg/game-kit';
import { RULES_COPY, type RulesCopy } from '../../../content/rules';
import { RULES_SCRIPTS } from '../../scene/rules/scripts';
import type { RulesSceneHandle } from '../../scene/rules/runner';

/** The scripted scene for the card with this `id`; throws on a copy entry with no scene. */
export function sceneFor(id: string) {
  const s = RULES_SCRIPTS.find((x) => x.id === id);
  if (!s) throw new Error(`How to play: no scene script for card "${id}"`);
  return s;
}

function illustrate(id: string): RulesIllustration {
  const script = sceneFor(id);
  return {
    mount(slot, opts) {
      let handle: RulesSceneHandle | null = null;
      let dead = false;
      import('../../scene/rules/runner')
        .then((m) => {
          if (!dead) handle = m.mountRulesScene(script, slot, opts);
        })
        .catch((e) => console.error('How to play scene failed to load', e));
      return {
        destroy() {
          dead = true;
          handle?.destroy();
          handle = null;
        },
      };
    },
  };
}

export const toCard = (c: RulesCopy): RulesCard => ({
  title: c.title,
  body: c.body,
  ...(c.note ? { note: c.note } : {}),
  illustration: illustrate(c.id),
});

export const RULES_CARDS: readonly RulesCard[] = RULES_COPY.map(toCard);
