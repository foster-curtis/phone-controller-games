// The final screen's private "Your match" panel (SPEC §6.17, C2): this player's own stats for the whole
// match, shown only on their phone after the match (never on the TV, never mid-round, SPEC §6.11). It
// scrolls when it doesn't fit the landscape screen. Colors and fonts come from controller.css classes
// (`.row`, `.caption`, `.money`); only layout is set here. Never imports host code.
import type { MatchStats } from '../../shared/messages';
import { el, itemIcon, money } from '../ui';

const DASH = '—';

/** The panel's rows, in the §6.17 order: [label, value, data key]. */
export function statRows(s: MatchStats): [string, string, string][] {
  return [
    ['Thefts succeeded', String(s.theftsSucceeded), 'theftsSucceeded'],
    ['Thefts failed', String(s.theftsFailed), 'theftsFailed'],
    ['Pickpockets', String(s.pickpockets), 'pickpockets'],
    [
      'Average pickpocket',
      s.pickpocketAvg === null ? DASH : money(s.pickpocketAvg),
      'pickpocketAvg',
    ],
    ['Times caught', String(s.timesCaught), 'timesCaught'],
    ['Close calls', String(s.closeCalls), 'closeCalls'],
    ['Catch!es made', String(s.catches), 'catches'],
    ['Tip-offs paid', String(s.tipOffs), 'tipOffs'],
    [
      'Biggest haul item',
      s.biggest === null ? DASH : `${s.biggest.name} · ${money(s.biggest.value)}`,
      'biggest',
    ],
  ];
}

/** The match-end screen in two columns: place, total and buttons left; the stats panel right. */
export function matchEndColumns(
  main: readonly (HTMLElement | null)[],
  panel: HTMLElement,
): HTMLElement[] {
  const left = el('div', { class: 'match-end-main' }, ...main);
  Object.assign(left.style, { display: 'grid', gap: 'var(--space-3)', justifyItems: 'center' });
  const cols = el('div', { class: 'match-end-cols' }, left, panel);
  Object.assign(cols.style, {
    display: 'grid',
    gridTemplateColumns: '1fr 1fr',
    gap: 'var(--space-6)',
    alignItems: 'center',
  });
  return [cols];
}

export function matchStatsPanel(s: MatchStats): HTMLElement {
  const rows = statRows(s).map(([label, value, key]) => {
    const icon = key === 'biggest' && s.biggest ? itemIcon(s.biggest.item, 'icon sm') : null;
    return el(
      'div',
      { class: 'row', 'data-stat': key },
      el('span', { class: 'grow body', text: label }),
      icon,
      el('b', { class: 'money', text: value }),
    );
  });
  const panel = el(
    'section',
    { class: 'match-stats', 'data-panel': 'matchStats', 'aria-label': 'Your match' },
    el('h2', { class: 'h2', text: 'Your match' }),
    el('div', { class: 'list' }, ...rows),
  );
  // Layout only: a scrolling column beside the place and total (landscape, SPEC §6.17).
  Object.assign(panel.style, {
    display: 'grid',
    gap: 'var(--space-2)',
    maxHeight: '78vh',
    overflowY: 'auto',
    touchAction: 'pan-y',
    textAlign: 'left',
  });
  const list = panel.lastElementChild as HTMLElement;
  Object.assign(list.style, { display: 'grid', gap: 'var(--space-1)' });
  return panel;
}
