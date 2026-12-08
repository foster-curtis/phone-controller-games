// Mid-round walk-on (SPEC §6.18): the outfit card and where the character appears ("You're walking in
// at the top left") while NPC behavior walks it on; when the host hands control over the phone gets its
// play screen and a short "Your turn!" toast, and this screen says it too if that arrives late. The
// countdown runs from receipt (`endsInMs`, SPEC §12.5). Moved here from `round.ts` (TF5) in TF16.
// Never imports host code.
import type { Screen } from '../../shared/messages';
import type { Ctx, View } from '../ctx';
import { outfitCard } from '../outfit';
import { el, setText } from '../ui';

type WalkOn = Extract<Screen, { s: 'walkOn' }>;

export const walkOnLine = (label: string, over: boolean): string =>
  over ? 'Your turn!' : `You're walking in at the ${label}`;

export function walkOnView(ctx: Ctx, first: WalkOn): View {
  const root = el('section', { class: 'screen walk-on', 'data-screen': 'walkOn' });
  const line = el('h1', { class: 'banner' });
  let until = 0;
  let label = '';
  const render = (s: WalkOn) => {
    until = ctx.now() + s.endsInMs;
    label = s.label;
    root.dataset.entry = s.entry;
    root.replaceChildren(outfitCard(s.outfit), el('div', { class: 'walk-text' }, line));
    tick(ctx.now());
  };
  const tick = (now: number) => {
    const over = now >= until;
    root.dataset.phase = over ? 'go' : 'wait';
    setText(line, walkOnLine(label, over));
  };
  render(first);
  return {
    el: root,
    update: (s) => s.s === 'walkOn' && render(s),
    tick,
    destroy: () => root.remove(),
  };
}
