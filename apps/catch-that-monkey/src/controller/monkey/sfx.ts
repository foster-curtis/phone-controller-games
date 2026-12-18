// The monkey phone's sound (SPEC §6.16, §12.9; BUILD_PLAN CTM14): a few quiet ZzFX cues of its own
// (slide, catch, time up), loaded lazily in the monkey's chunk; no music. It unlocks on the first
// tap or key (the role reveal tap, SPEC §6.16). Keeper phones never load this file or the engine.
import { CUES, MIX, MONKEY_CUES } from '../../content/cues';
import { createEngine } from '../../shared/audio/engine';
import { loadZzfx } from '../../shared/audio/zzfxLoader';
import type { Sfx } from '../../shared/sfx';

/** The monkey phone's `Sfx`: slide, catch and time up only, at a low level. */
export function createMonkeySfx(): Sfx {
  const engine = createEngine({
    cues: CUES,
    allow: MONKEY_CUES,
    master: MIX.master * MIX.monkey,
    sfx: MIX.sfx,
    loadZzfx,
  });
  if (typeof document !== 'undefined') {
    const go = (): void => engine.unlock();
    for (const type of ['pointerdown', 'keydown'] as const) {
      document.addEventListener(type, go, { once: true, capture: true });
    }
  }
  return engine;
}

/** The cue a host message gives the monkey's phone: its own catch and time-up screens (§6.16). */
export function monkeyCueFor(data: unknown): 'thwomp' | 'timeUpSting' | null {
  if (typeof data !== 'object' || data === null) return null;
  const m = data as { t?: unknown; screen?: { kind?: unknown } };
  if (m.t !== 'screen') return null;
  if (m.screen?.kind === 'caught') return 'thwomp';
  if (m.screen?.kind === 'timeUp') return 'timeUpSting';
  return null;
}

/** Cues the phone's catch and time-up screens as they arrive; returns the unsubscribe. */
export function bindMonkeySfx(
  sfx: Sfx,
  onMessage: (cb: (data: unknown) => void) => () => void,
): () => void {
  return onMessage((data) => {
    const c = monkeyCueFor(data);
    if (c) sfx.cue(c);
  });
}
