// The 2D asset manifest (SPEC §6.17 "2D", §12.8). Frozen at CTM0 with the art boundary (BUILD_PLAN
// §3): names are append-only and the art agent keeps every one; it swaps the files behind them.
// Each value is a URL (Vite asset import). Keeper phones may use these (no three.js here): the keeper
// look previews in the lobby are 2D (BUILD_PLAN §8). Until the art pass they are placeholder SVGs.
import howto1 from './placeholder/howto1.svg?url';
import howto2 from './placeholder/howto2.svg?url';
import howto3 from './placeholder/howto3.svg?url';
import howto4 from './placeholder/howto4.svg?url';
import howto5 from './placeholder/howto5.svg?url';
import howto6 from './placeholder/howto6.svg?url';
import keeperMan from './placeholder/keeper-man.svg?url';
import keeperWoman from './placeholder/keeper-woman.svg?url';
import monkeyFace from './placeholder/monkey-face.svg?url';
import resultsBg from './placeholder/results-bg.svg?url';
import title from './placeholder/title.svg?url';

export const ASSETS_2D = {
  /** Title screen art (zoo gate and the logo, §6.12). */
  title,
  /** How to play illustrations, one per card (§6.15). */
  howto1,
  howto2,
  howto3,
  howto4,
  howto5,
  howto6,
  /** Keeper look previews (lobby, §6.13); the phone frames them in the player color. */
  keeperMan,
  keeperWoman,
  /** The monkey face (role reveal, toggle, map icon art). */
  monkeyFace,
  /** Results screen backdrop (§6.11). */
  resultsBg,
} as const;

export type Asset2DName = keyof typeof ASSETS_2D;
