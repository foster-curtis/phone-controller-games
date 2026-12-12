// How to play on the phone (SPEC §6.15, PLATFORM decision #12): the controller-kit rules screen,
// "Watch the TV" for everyone and Next / Skip for the leader, styled with the brand buttons.
import { createRulesPhoneScreen, el } from '@pcg/controller-kit';
import type { PhoneScreen } from '../../shared/messages';
import { button, type ScreenCtx, type View } from '../ui';

type RulesScreen = Extract<PhoneScreen, { kind: 'rules' }>;

export function createRulesView(screen: RulesScreen, ctx: ScreenCtx): View<PhoneScreen> {
  const state = (s: RulesScreen) => ({ card: s.card, cards: s.cards, isLeader: s.leader });
  const rules = createRulesPhoneScreen(state(screen), {
    className: 'screen rules',
    onAction: (a) => ctx.send({ t: a === 'next' ? 'rulesNext' : 'rulesSkip' }),
    heading: (text) => el('h1', { class: 'banner raised' }, text),
    text: (text, kind) => el('p', { class: kind === 'body' ? 'body' : 'caption muted' }, text),
    button: (b, onClick) => button(b.label, b.quiet ? 'quiet' : 'primary', onClick, { id: b.id }),
  });
  return {
    el: rules.element,
    update(s) {
      if (s.kind === 'rules') rules.update(state(s));
    },
    destroy: () => rules.destroy(),
  };
}
