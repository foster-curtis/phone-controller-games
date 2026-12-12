// Results phone screen (SPEC §6.11, §6.13): the player's own stats in compact form, Give feedback
// (the catalog's `feedbackUrl`, opened in a new tab so the controller stays in the room, PLATFORM
// decision #11) and, for the leader, Continue. The monkey's half is leaf green, the keepers' amber.
import { feedbackUrl } from '@pcg/catalog';
import { GAME_ID, type PhoneScreen, type PhoneStats, type Role } from '../../shared/messages';
import { button, el, type ScreenCtx, type View } from '../ui';

type ResultsScreen = Extract<PhoneScreen, { kind: 'results' }>;

/** "88.2 s" for the monkey's survival (SPEC §6.11). */
export const formatSeconds = (ms: number): string => `${(ms / 1000).toFixed(1)} s`;
export const formatMeters = (m: number): string => `${Math.round(m)} m`;

/** [label, value] rows for one player's stats; only what applies to the role. */
export function statRows(role: Role, s: PhoneStats): Array<[string, string]> {
  const rows: Array<[string, string]> = [['Distance run', formatMeters(s.distanceM)]];
  if (role === 'monkey') {
    if (s.survivalMs !== undefined) rows.unshift(['Survived', formatSeconds(s.survivalMs)]);
    if (s.gatesClimbed !== undefined) rows.push(['Gates climbed', String(s.gatesClimbed)]);
    if (s.vinesSwung !== undefined) rows.push(['Vines swung', String(s.vinesSwung)]);
  } else {
    if (s.dives !== undefined) rows.push(['Dives', String(s.dives)]);
    if (s.misses !== undefined) rows.push(['Misses', String(s.misses)]);
  }
  return rows;
}

export function createResultsView(screen: ResultsScreen, ctx: ScreenCtx): View<PhoneScreen> {
  const root = el('section', { class: 'screen results', 'data-screen': 'results' });

  function render(s: ResultsScreen): void {
    // The headline's side follows who won: caught = the keepers, time up = the monkey.
    const monkeyWon = s.outcome === 'timeUp';
    const headline = el(
      'h1',
      { class: `banner raised headline ${monkeyWon ? 'raised-paper' : ''}`.trim() },
      monkeyWon ? 'THE MONKEY ESCAPES!' : 'KEEPERS WIN!',
    );
    headline.dataset.side = monkeyWon ? 'monkey' : 'keepers';

    const stats = el('dl', { class: 'stats' });
    for (const [k, v] of statRows(s.role, s.stats)) {
      stats.append(el('dt', { class: 'caption' }, k), el('dd', { class: 'label' }, v));
    }
    if (s.role === 'monkey') stats.dataset.side = 'monkey';

    const badges = el('div', { class: 'badges' });
    if (s.stats.madeCatch)
      badges.append(el('span', { class: 'badge block' }, 'You made the catch!'));
    if (s.stats.closestForLongest)
      badges.append(el('span', { class: 'badge block-surface' }, 'Closest for longest'));

    const feedback = el(
      'a',
      {
        class: 'btn block-surface button',
        href: feedbackUrl(GAME_ID),
        target: '_blank',
        rel: 'noopener noreferrer',
        'data-action': 'feedback',
      },
      'Give feedback',
    );
    const actions = el('div', { class: 'lobby-actions' }, feedback);
    if (s.leader)
      actions.append(
        button('Continue', 'primary', () => ctx.send({ t: 'continue' }), {
          'data-action': 'continue',
        }),
      );

    root.dataset.role = s.role;
    root.replaceChildren(headline, el('div', { class: 'results-body' }, stats, badges), actions);
  }

  render(screen);
  return {
    el: root,
    update(s) {
      if (s.kind === 'results') render(s);
    },
    destroy() {
      root.remove();
    },
  };
}
