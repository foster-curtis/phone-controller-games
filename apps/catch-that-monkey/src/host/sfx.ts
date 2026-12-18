// The TV's sound (SPEC §6.16, §12.9; BUILD_PLAN CTM14): `createHostSfx()` is the engine with every
// cue, ZzFX and Tone.js (both lazy, after the first gesture). The wiring calls `cue()` at every
// §6.16 moment; the maps below say which cues a sim event or a TV view plays, and the round
// machine's own `sfx` / `music` effects (the "GO!" beat, music states) go straight through.
// Unlock: any key or click, or the "Sound on" button (shown until sound is on).
import { CUES, DUCK, MIX, MUSIC_BPM } from '../content/cues';
import { createEngine, type Engine } from '../shared/audio/engine';
import { loadZzfx } from '../shared/audio/zzfxLoader';
import type { CueName, Sfx } from '../shared/sfx';
import type { SimEvent } from '../shared/sim/types';
import type { TvView } from './round/types';

let current: Engine | null = null;

/** True once the TV's sound is on (the debug hook `sfxUnlocked`). */
export function hostSfxUnlocked(): boolean {
  return current?.unlocked ?? false;
}

/** Cue names played so far (debug hook `sfxPlayed`). */
export function hostSfxPlayed(): readonly CueName[] {
  return current?.played ?? [];
}

/** The TV's `Sfx`: ZzFX cues, Tone.js music after the first gesture. */
export function createHostSfx(): Sfx {
  let button: HTMLButtonElement | null = null;
  const engine = createEngine({
    cues: CUES,
    master: MIX.master,
    sfx: MIX.sfx,
    music: MIX.music,
    duck: DUCK,
    loadZzfx,
    loadMusic: async (ctx, output) => {
      const { createToneMusic } = await import('../shared/audio/toneMusic');
      return createToneMusic(ctx, output, MUSIC_BPM);
    },
    onChange: () => button?.remove(),
  });
  current = engine;
  if (typeof document !== 'undefined') {
    const go = (): void => engine.unlock();
    for (const type of ['keydown', 'pointerdown'] as const) {
      document.addEventListener(type, go, { once: true, capture: true });
    }
    button = document.createElement('button');
    button.type = 'button';
    button.className = 'button';
    button.dataset.action = 'sound-on';
    button.textContent = 'Sound on';
    button.style.cssText = 'position:fixed;right:16px;bottom:16px;z-index:50';
    button.addEventListener('click', go);
    document.body.append(button);
  }
  return engine;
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
