// The simple one-message screens (SPEC §6.13, §6.14): frozen, "Caught!", "Time's up!", waiting (late
// join), room full, paused ("Waiting for the monkey…"), resume, called off, outdated. One view, so
// consecutive status screens update in place.
import type { PhoneScreen } from '../../shared/messages';
import { button, createCountdown, el, playerStyle, type ScreenCtx, type View } from '../ui';

type StatusKind =
  | 'frozen'
  | 'caught'
  | 'timeUp'
  | 'waiting'
  | 'roomFull'
  | 'paused'
  | 'resume'
  | 'calledOff'
  | 'outdated';
export type StatusScreen = Extract<PhoneScreen, { kind: StatusKind }>;

const STATUS_KINDS: ReadonlySet<string> = new Set<StatusKind>([
  'frozen',
  'caught',
  'timeUp',
  'waiting',
  'roomFull',
  'paused',
  'resume',
  'calledOff',
  'outdated',
]);
export const isStatusScreen = (s: PhoneScreen): s is StatusScreen => STATUS_KINDS.has(s.kind);

export function createStatusView(screen: StatusScreen, ctx: ScreenCtx): View<PhoneScreen> {
  const root = el('section', { class: 'screen status', 'data-screen': screen.kind });
  let seconds: HTMLElement | null = null;
  // The ticker writes the live number into whichever status shows one.
  const countdown = createCountdown((n) => {
    if (seconds) seconds.textContent = String(n);
  });
  const h = (text: string) => el('h1', { class: 'banner raised headline' }, text);
  const p = (text: string) => el('p', { class: 'body muted' }, text);

  function render(s: StatusScreen): void {
    root.dataset.screen = s.kind;
    seconds = null;
    switch (s.kind) {
      case 'frozen':
        root.replaceChildren(h('Hold on…'));
        break;
      case 'caught': {
        const tag = el(
          'p',
          { class: 'catcher block label', 'data-role': 'catcher' },
          `${s.catcher.name} got him`,
        );
        playerStyle(tag, s.catcher.color);
        root.replaceChildren(h('Caught!'), tag);
        break;
      }
      case 'timeUp':
        root.replaceChildren(h("Time's up!"));
        break;
      case 'waiting':
        root.replaceChildren(h("You're in next round!"), p('Watch the TV.'));
        break;
      case 'roomFull':
        root.replaceChildren(h(`Room full: ${s.max} players max`));
        break;
      case 'paused':
      case 'resume':
        if (s.kind === 'paused' && s.reason === 'tv') {
          // The host tab is hidden (§6.14): nothing counts down until it is back.
          root.replaceChildren(h('Game paused'), p('Bring the TV back to keep playing.'));
          break;
        }
        seconds = el('p', { class: 'meter', 'data-role': 'seconds' });
        root.replaceChildren(
          h(s.kind === 'paused' ? 'Waiting for the monkey…' : 'Back in…'),
          seconds,
        );
        countdown.set(s.endsInMs);
        break;
      case 'calledOff':
        root.replaceChildren(h('Round called off'), p('Back to the lobby.'));
        break;
      case 'outdated':
        root.replaceChildren(
          h('Out of date'),
          p('This game was updated. Reload to join.'),
          button('Reload', 'primary', () => ctx.reload(), { 'data-action': 'reload' }),
        );
        break;
    }
  }

  render(screen);
  return {
    el: root,
    update(s) {
      if (isStatusScreen(s)) render(s);
    },
    destroy() {
      countdown.destroy();
      root.remove();
    },
  };
}
