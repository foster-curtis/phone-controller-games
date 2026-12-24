// TV title / lobby (SPEC §6.12, §6.13, §6.14, §6.3; brand/README.md "TV title screen"): the wordmark
// lockup, the tagline, the room code card and join QR, and one row per joined player with color,
// name, keeper look, Ready, the monkey toggle and the "been the monkey" mark. The title view is the
// same screen before anyone has joined. DOM over the three.js title scene.
import { joinUrl, qrMatrix } from '@pcg/game-kit';
import wordmarkUrl from '../../brand/wordmark.svg?url';
import { title } from '../../game.meta';
import { ASSETS_2D } from '../assets/2d';
import { fillKeeperArt } from '../shared/keeperLook';
import type { TvLobbyRow } from './round/types';
import { h } from './ui/dom';

/** SPEC §6.0 (decision #61). */
export const TAGLINE = 'Net him if you can!';

const SVG = 'http://www.w3.org/2000/svg';

/** What the title and lobby show: the room code and the joined rows (none = the title view). */
export interface LobbyView {
  code: string | null;
  players: TvLobbyRow[];
  canStart: boolean;
  minPlayers: number;
}

export interface Lobby {
  readonly root: HTMLElement;
  update(view: LobbyView): void;
  /** `title` before anyone joined, `lobby` after (the `data-tv` marker). */
  setKind(kind: 'title' | 'lobby'): void;
}

/** The join link as inline SVG: black on white with a 2-module quiet zone. */
export function qrSvg(text: string): SVGSVGElement {
  const { size, modules } = qrMatrix(text);
  const pad = 2;
  const full = String(size + pad * 2);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'qr');
  svg.setAttribute('viewBox', `0 0 ${full} ${full}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'Join QR code');
  const bg = document.createElementNS(SVG, 'rect');
  bg.setAttribute('width', full);
  bg.setAttribute('height', full);
  bg.setAttribute('fill', '#fff');
  const path = document.createElementNS(SVG, 'path');
  let d = '';
  modules.forEach((m, i) => {
    if (m) d += `M${(i % size) + pad} ${Math.floor(i / size) + pad}h1v1h-1z`;
  });
  path.setAttribute('d', d);
  path.setAttribute('fill', '#000');
  svg.append(bg, path);
  return svg;
}

/** The start hint under the rows (§6.14: Start needs 3+ players). */
export function startHint(view: Pick<LobbyView, 'players' | 'canStart' | 'minPlayers'>): string {
  if (view.canStart) return 'Leader: press START on your phone!';
  const missing = Math.max(1, view.minPlayers - view.players.length);
  return missing === 1 ? 'Need 1 more player to start' : `Need ${missing} more players to start`;
}

function row(p: TvLobbyRow): HTMLElement {
  const li = h('li', `tv-row block-surface pc-${p.color}`);
  li.dataset.role = 'row';
  li.dataset.color = p.color;
  if (!p.connected) li.dataset.offline = 'true';

  const swatch = h('span', 'tv-swatch');
  swatch.dataset.role = 'color';
  const look = h('span', 'tv-look');
  fillKeeperArt(look, p.look, p.look === 'woman' ? 'Keeper (woman)' : 'Keeper (man)');
  look.dataset.role = 'look';
  look.dataset.look = p.look;
  // `data-role=player` holds the name alone (the smoke spec reads it).
  const name = h('span', 'name-tv', p.name);
  name.dataset.role = 'player';

  const chips = h('span', 'tv-chips');
  if (p.leader) chips.append(h('span', 'caption tv-leader', 'Leader'));
  const ready = h(
    'span',
    p.ready ? 'tv-chip tv-ready block button' : 'tv-chip tv-chip-off caption',
    p.ready ? 'Ready' : 'Not ready',
  );
  ready.dataset.role = 'ready';
  ready.dataset.ready = String(p.ready);
  const toggle = h(
    'span',
    p.monkeyToggle ? 'tv-chip tv-monkey-on block-leaf button' : 'tv-chip tv-chip-off caption',
    p.monkeyToggle ? 'Monkey!' : 'Keeper',
  );
  toggle.dataset.role = 'monkey-toggle';
  toggle.dataset.on = String(p.monkeyToggle);
  chips.append(ready, toggle);
  if (p.beenMonkey) {
    // §6.3: a small monkey face for "has been the monkey this cycle".
    const mark = h('img', 'tv-been');
    mark.src = ASSETS_2D.monkeyFace;
    mark.alt = 'Has been the monkey';
    mark.title = 'Has been the monkey';
    mark.dataset.role = 'been-monkey';
    chips.append(mark);
  }
  li.append(swatch, look, name, chips);
  return li;
}

export function createLobby(parent: HTMLElement, origin: string): Lobby {
  const root = h('section', 'lobby');
  root.dataset.screen = 'lobby';
  root.dataset.tv = 'title';
  // Shown by tv.css while the screen is the title (SPEC §6.12 title art, §12.8).
  root.style.setProperty('--title-art', `url("${ASSETS_2D.title}")`);

  const brand = h('div', 'lobby-brand');
  // The wordmark's text is outlined in the SVG; the <h1> carries the title for screen readers.
  const heading = h('h1', 'lobby-title');
  const wordmark = h('img', 'lobby-wordmark');
  wordmark.src = wordmarkUrl;
  wordmark.alt = title;
  heading.append(wordmark);
  brand.append(heading, h('p', 'lobby-tagline banner raised-paper', TAGLINE));

  const join = h('div', 'lobby-join block-surface');
  const qr = h('div', 'lobby-qr');
  const code = h('div', 'lobby-code code-tv');
  code.dataset.role = 'room-code';
  join.append(h('p', 'label', 'Scan to join, or enter the code'), qr, code);

  const players = h('div', 'lobby-players block-surface');
  const list = h('ul', 'lobby-list');
  list.dataset.role = 'players';
  const empty = h('p', 'caption lobby-empty', 'Waiting for players…');
  const hint = h('p', 'label lobby-hint');
  hint.dataset.role = 'start-hint';
  players.append(h('h2', 'h2', 'Players'), list, empty, hint);

  root.append(brand, join, players);
  parent.append(root);

  let shownCode: string | null = null;
  return {
    root,
    setKind(kind) {
      root.dataset.tv = kind;
    },
    update(view) {
      if (view.code !== shownCode) {
        shownCode = view.code;
        code.textContent = view.code ?? '····';
        qr.replaceChildren(...(view.code ? [qrSvg(joinUrl(origin, view.code))] : []));
      }
      list.replaceChildren(...view.players.map(row));
      empty.hidden = view.players.length > 0;
      hint.textContent = startHint(view);
      hint.dataset.canStart = String(view.canStart);
      hint.hidden = view.players.length === 0;
    },
  };
}
