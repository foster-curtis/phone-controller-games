// TV title / lobby (SPEC §6.12, §6.14; brand/README.md "TV title screen"): the wordmark lockup, the
// tagline, the room code card and join QR, and the joined players' names. DOM over the three.js
// title scene. Setup shell: no player colors, keeper looks, monkey toggle, Ready or Start yet.
import { joinUrl, qrMatrix } from '@pcg/game-kit';
import wordmarkUrl from '../../brand/wordmark.svg?url';
import { title } from '../../game.meta';

/** SPEC §6.0 (decision #61). */
export const TAGLINE = 'Net him if you can!';

const SVG = 'http://www.w3.org/2000/svg';

export interface LobbyView {
  code: string | null;
  names: string[];
}

export interface Lobby {
  readonly root: HTMLElement;
  update(view: LobbyView): void;
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  cls: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  el.className = cls;
  if (text !== undefined) el.textContent = text;
  return el;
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

export function createLobby(parent: HTMLElement, origin: string): Lobby {
  const root = h('section', 'lobby');
  root.dataset.screen = 'lobby';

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
  players.append(h('h2', 'h2', 'Players'), list, empty);

  root.append(brand, join, players);
  parent.append(root);

  let shownCode: string | null = null;
  return {
    root,
    update(view) {
      if (view.code !== shownCode) {
        shownCode = view.code;
        code.textContent = view.code ?? '····';
        qr.replaceChildren(...(view.code ? [qrSvg(joinUrl(origin, view.code))] : []));
      }
      list.replaceChildren(
        ...view.names.map((n) => {
          const li = h('li', 'name-tv block-surface', n);
          li.dataset.role = 'player';
          return li;
        }),
      );
      empty.hidden = view.names.length > 0;
    },
  };
}
