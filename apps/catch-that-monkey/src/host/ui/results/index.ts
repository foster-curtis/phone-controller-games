// Results screen (SPEC §6.11, BUILD_PLAN CTM13): the headline, the keepers on the left and the
// monkey on the right, every §6.11 stat, and the feedback QR. The headline is amber for "KEEPERS
// WIN!" and leaf green for "THE MONKEY ESCAPES!" (brand/README.md). Backdrop and monkey face come
// from the 2D manifest, so the art pass swaps them in (CTM17).
import { ASSETS_2D } from '../../../assets/2d';
import type { PlayerColorId } from '../../../shared/theme';
import type { RoundRecord } from '../../round/types';
import { h } from '../dom';
import { formatClock } from '../format';
import './results.css';
import { feedbackQrSvg } from './qr';
import { resultsModel, type KeeperResult, type ResultsModel } from './model';

export { HEADLINE_KEEPERS, HEADLINE_MONKEY, resultsModel } from './model';
export type { ResultsModel } from './model';

export interface ResultsData {
  record: RoundRecord;
  names: Record<string, string>;
  colors?: Record<string, PlayerColorId>;
}

export const CONTINUE_HINT = 'Leader: tap Continue on your phone';

function stat(label: string, value: string, role: string): HTMLElement {
  const row = h('li', 'tv-stat');
  row.dataset.stat = role;
  row.append(h('span', 'caption', label), h('span', 'label', value));
  return row;
}

function keeperRow(k: KeeperResult): HTMLElement {
  const li = h('li', 'tv-result-row');
  li.dataset.role = 'keeper';
  li.dataset.player = k.id;
  li.append(h('span', `tv-tag pc-${k.color}`, k.name));
  const badges = h('span', 'tv-badges');
  if (k.catcher) {
    li.dataset.catcher = 'true';
    badges.append(h('span', 'tv-badge block', 'Made the catch'));
  }
  if (k.closest) {
    li.dataset.closest = 'true';
    badges.append(h('span', 'tv-badge tv-badge-closest block-surface', 'Closest for longest'));
  }
  li.append(badges);
  const list = h('ul', 'tv-stat-list');
  list.append(
    stat('Distance run', `${Math.round(k.distanceM)} m`, 'distance'),
    stat('Dives', String(k.dives), 'dives'),
    stat('Misses', String(k.misses), 'misses'),
  );
  li.append(list);
  return li;
}

/** Fills `root` from the view model. */
export function renderResultsModel(root: HTMLElement, m: ResultsModel): void {
  const caught = m.outcome === 'caught';
  root.style.backgroundImage = `linear-gradient(var(--map-backdrop), var(--map-backdrop)), url("${ASSETS_2D.resultsBg}")`;

  const headline = h('h1', `banner tv-headline raised ${caught ? '' : 'tv-headline-monkey'}`);
  headline.dataset.outcome = m.outcome;
  headline.textContent = m.headline;

  const keepers = h('section', 'tv-side tv-side-keepers block-surface');
  keepers.dataset.side = 'keepers';
  keepers.append(h('h2', 'h2', 'Zookeepers'));
  const keeperList = h('ul', 'tv-side-list');
  keeperList.append(...m.keepers.map(keeperRow));
  keepers.append(keeperList);
  if (m.nearMiss) {
    const miss = h('p', 'label tv-near-miss', m.nearMiss);
    miss.dataset.role = 'near-miss';
    keepers.append(miss);
  }

  const monkey = h('section', 'tv-side tv-side-monkey block-surface');
  monkey.dataset.side = 'monkey';
  monkey.append(h('h2', 'h2 tv-monkey-heading', 'The monkey'));
  const face = h('img', 'tv-monkey-face');
  face.src = ASSETS_2D.monkeyFace;
  face.alt = '';
  const monkeyName = h('p', 'name-tv', m.monkey.name);
  monkeyName.dataset.role = 'monkey-name';
  const monkeyStats = h('ul', 'tv-stat-list');
  monkeyStats.append(
    stat('Survived', formatClock(m.survivalMs), 'survival'),
    stat('Distance run', `${Math.round(m.monkey.distanceM)} m`, 'distance'),
  );
  monkey.append(face, monkeyName, monkeyStats);

  const sides = h('div', 'tv-sides');
  sides.append(keepers, monkey);

  const footer = h('footer', 'tv-results-footer');
  const feedback = h('div', 'tv-feedback');
  feedback.dataset.role = 'feedback';
  feedback.append(
    feedbackQrSvg(),
    h('p', 'label', 'Tell us what you thought!'),
    h('p', 'caption', 'Scan to give feedback'),
  );
  const cont = h('p', 'caption tv-continue', CONTINUE_HINT);
  cont.dataset.role = 'continue-hint';
  footer.append(cont, feedback);

  root.replaceChildren(headline, sides, footer);
}

/** Fills `root` from the record. */
export function renderResults(root: HTMLElement, data: ResultsData): void {
  renderResultsModel(root, resultsModel(data.record, data.names, data.colors));
}
