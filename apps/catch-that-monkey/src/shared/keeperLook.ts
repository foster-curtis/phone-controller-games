// The keeper look preview (SPEC §6.13, §12.8; BUILD_PLAN CTM17), shared by the TV lobby and the
// phones: the manifest picture with its own colors and a white hat, and the hat alone on top, used
// as a CSS mask so only the hat takes the player color. The frame sets `--pc`. No three.js.
import { ASSETS_2D } from '../assets/2d';
import type { KeeperLook } from './messages';
import '../styles/keeperLook.css';

/** Fills `frame` (a positioned box, styled by `.keeper-art`) with the look. */
export function fillKeeperArt(frame: HTMLElement, look: KeeperLook, alt: string): void {
  frame.classList.add('keeper-art');
  const art = document.createElement('img');
  art.src = look === 'woman' ? ASSETS_2D.keeperWoman : ASSETS_2D.keeperMan;
  art.alt = alt;
  art.draggable = false;
  const hat = document.createElement('span');
  hat.className = 'keeper-hat';
  hat.setAttribute('aria-hidden', 'true');
  const mask = `url("${look === 'woman' ? ASSETS_2D.keeperWomanHat : ASSETS_2D.keeperManHat}")`;
  hat.style.setProperty('--hat', mask);
  frame.append(art, hat);
}
