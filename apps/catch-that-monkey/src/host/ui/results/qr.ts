// Feedback QR for the results screen (SPEC §6.11, PLATFORM decision #11): the catalog's pre-filled
// form link as inline SVG, black on white with a 2-module quiet zone, like the lobby's join QR.
import { feedbackUrl } from '@pcg/catalog';
import { qrMatrix } from '@pcg/game-kit';
import { GAME_ID } from '../../../shared/messages';

const SVG = 'http://www.w3.org/2000/svg';

export const FEEDBACK_URL = feedbackUrl(GAME_ID);

/** Error level L keeps the long form URL small enough to scan off a TV. */
export function feedbackQrSvg(): SVGSVGElement {
  const { size, modules } = qrMatrix(FEEDBACK_URL, 'L');
  const pad = 2;
  const full = String(size + pad * 2);
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('class', 'qr tv-feedback-qr');
  svg.setAttribute('viewBox', `0 0 ${full} ${full}`);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'QR code to give feedback');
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
