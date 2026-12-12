// Bare results screen (SPEC §6.11, BUILD_PLAN CTM6): the headline and the two sides, keepers on the
// left and the monkey on the right, with placeholder stats (CTM13 fills in the full stat list, the
// feedback QR and the art). The headline is amber for "KEEPERS WIN!" and leaf green for "THE MONKEY
// ESCAPES!" (brand/README.md).
import { ASSETS_2D } from '../../assets/2d';
import { PLAYER_COLOR_IDS, type PlayerColorId } from '../../shared/theme';
import type { RoundRecord } from '../round/types';
import { h } from './dom';
import { formatClock } from './format';

export const HEADLINE_KEEPERS = 'KEEPERS WIN!';
export const HEADLINE_MONKEY = 'THE MONKEY ESCAPES!';

export interface ResultsData {
  record: RoundRecord;
  names: Record<string, string>;
  colors?: Record<string, PlayerColorId>;
}

function stat(label: string, value: string): HTMLElement {
  const row = h('li', 'tv-stat');
  row.dataset.placeholder = 'true';
  row.append(h('span', 'caption', label), h('span', 'label', value));
  return row;
}

/** Fills `root` from the record. Placeholder stats: survival, distance and the catcher only. */
export function renderResults(root: HTMLElement, data: ResultsData): void {
  const { record, names, colors = {} } = data;
  const caught = record.outcome === 'caught';

  const headline = h('h1', `banner tv-headline raised ${caught ? '' : 'tv-headline-monkey'}`);
  headline.dataset.outcome = record.outcome;
  headline.textContent = caught ? HEADLINE_KEEPERS : HEADLINE_MONKEY;

  const keeperIds = Object.keys(record.stats).filter((id) => id !== record.monkeyId);

  const keepers = h('section', 'tv-side tv-side-keepers block-surface');
  keepers.dataset.side = 'keepers';
  keepers.append(h('h2', 'h2', 'Zookeepers'));
  const keeperList = h('ul', 'tv-side-list');
  keeperIds.forEach((id, i) => {
    const li = h('li', 'tv-result-row');
    li.dataset.role = 'keeper';
    const color = colors[id] ?? PLAYER_COLOR_IDS[i % PLAYER_COLOR_IDS.length]!;
    const tag = h('span', `tv-tag pc-${color}`, names[id] ?? 'Keeper');
    li.append(tag);
    if (caught && record.catcherId === id) {
      li.dataset.catcher = 'true';
      li.append(h('span', 'tv-badge block', 'Made the catch'));
    }
    const s = record.stats[id];
    const list = h('ul', 'tv-stat-list');
    list.append(stat('Distance run', `${Math.round(s?.distanceM ?? 0)} m`));
    li.append(list);
    keeperList.append(li);
  });
  keepers.append(keeperList);

  const monkey = h('section', 'tv-side tv-side-monkey block-surface');
  monkey.dataset.side = 'monkey';
  monkey.append(h('h2', 'h2 tv-monkey-heading', 'The monkey'));
  const face = h('img', 'tv-monkey-face');
  face.src = ASSETS_2D.monkeyFace;
  face.alt = '';
  const monkeyName = h('p', 'name-tv', names[record.monkeyId] ?? 'Monkey');
  monkeyName.dataset.role = 'monkey-name';
  const monkeyStats = h('ul', 'tv-stat-list');
  monkeyStats.append(
    stat('Survived', formatClock(record.survivalMs)),
    stat('Distance run', `${Math.round(record.stats[record.monkeyId]?.distanceM ?? 0)} m`),
  );
  monkey.append(face, monkeyName, monkeyStats);

  const sides = h('div', 'tv-sides');
  sides.append(keepers, monkey);
  root.replaceChildren(headline, sides);
}
