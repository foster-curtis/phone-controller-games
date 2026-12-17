// The TV's sound (SPEC §6.16, §12.9): `createHostSfx()` is `noopSfx` until CTM14 builds the engine,
// and the wiring already calls `cue()` at every §6.16 moment, so CTM14 only swaps this factory. The
// maps below say which cues a sim event or a TV view plays; the round machine's own `sfx` / `music`
// effects (the "GO!" beat, music states) go straight through.
import { noopSfx, type CueName, type Sfx } from '../shared/sfx';
import type { SimEvent } from '../shared/sim/types';
import type { TvView } from './round/types';

/** The TV's `Sfx`. CTM14 replaces the body (ZzFX cues, Tone.js music after the first gesture). */
export function createHostSfx(): Sfx {
  return noopSfx;
}

/** Cues for one sim event (§6.16): net whoosh per dive, THWOMP + sting, thud, alarm, slides. */
export function simEventCues(e: SimEvent): CueName[] {
  switch (e.type) {
    case 'diveStart':
      return ['netWhoosh'];
    case 'catch':
      return ['thwomp', 'caughtSting'];
    case 'miss':
      return ['diveThud'];
    case 'timeUp':
      return ['alarmBell', 'timeUpSting'];
    case 'slideStart':
      return ['slideWhoosh'];
    case 'slideEnd':
      return ['slideLand'];
    case 'go':
      return []; // the round machine cues "GO!" (hatsUp, goSting) itself
  }
}

/** Cues when the TV moves to a view (§6.16): the intro's key swipe, jingle and a hat pop per keeper; results pops. */
export function viewCues(view: TvView, keepers: number): CueName[] {
  switch (view.kind) {
    case 'intro':
      return [
        'keySwipe',
        'keyJingle',
        ...Array.from({ length: keepers }, () => 'hatShove' as const),
      ];
    case 'results':
      return ['resultsPop'];
    default:
      return [];
  }
}
