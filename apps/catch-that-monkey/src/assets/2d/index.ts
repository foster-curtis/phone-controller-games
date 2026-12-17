// The 2D asset manifest (SPEC §6.17 "2D", §12.8). Frozen at CTM0 with the art boundary (BUILD_PLAN
// §3): names are append-only and the art agent keeps every one; it swaps the files behind them.
// Each value is a URL (Vite asset import). Keeper phones may use these (no three.js here): the keeper
// look previews in the lobby are 2D (BUILD_PLAN §8). Every picture is a posed 3D shot rendered from
// the game's own models (`/dev/review.html?scene=<name>`, art/README.md).
import howto1 from './howto1.webp?url';
import howto2 from './howto2.webp?url';
import howto3 from './howto3.webp?url';
import howto4 from './howto4.webp?url';
import howto5 from './howto5.webp?url';
import howto6 from './howto6.webp?url';
import keeperMan from './keeperMan.webp?url';
import keeperManHat from './keeperManHat.webp?url';
import keeperWoman from './keeperWoman.webp?url';
import keeperWomanHat from './keeperWomanHat.webp?url';
import monkeyFace from './monkeyFace.svg?url';
import resultsBg from './resultsBg.webp?url';
import title from './title.webp?url';

export const ASSETS_2D = {
  /** Title screen art (zoo gate and the logo, §6.12): 1920×1080, sky kept clear across the top third for the logo. */
  title,
  /** How to play illustrations, one per card (§6.15): 1600×900. */
  howto1,
  howto2,
  howto3,
  howto4,
  howto5,
  howto6,
  /**
   * Keeper look previews (lobby, role reveal, §6.13): 512×640, clear background, the hat white.
   * Tint the hat with its mask below; the rest of the art keeps its own colors.
   */
  keeperMan,
  keeperWoman,
  /** The hat alone, white on clear, matching `keeperMan`/`keeperWoman` pixel for pixel (a CSS mask). */
  keeperManHat,
  keeperWomanHat,
  /** The monkey face (role reveal, toggle, map icon art): flat cartoon, the brand mark's face without the keys. */
  monkeyFace,
  /** Results screen backdrop (§6.11): 1920×1080, the plaza from above. */
  resultsBg,
} as const;

export type Asset2DName = keyof typeof ASSETS_2D;
