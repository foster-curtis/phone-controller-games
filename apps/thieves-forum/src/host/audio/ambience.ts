// Market one-shots (SPEC §6.20, §7, §12.8): the bank's `amb_*` cues at random gaps, at a random place in
// the stereo field, a little higher or lower and louder or softer each time, and never the same one twice
// running. They are tuned onto the music bus, so one duck covers them, the crowd and the music.
import type { PlayOptions } from '@pcg/audio-kit';
import { bank, type CueId } from '../../audio/sounds';

export type OneShotId = Extract<CueId, `amb_${string}`>;
export const ONE_SHOTS = Object.keys(bank.tuning).filter((id): id is OneShotId =>
  id.startsWith('amb_'),
);

// ---- Tuning (the gaps are SPEC §7's, in content/balance.ts) ------------------------------------------
export const PAN_RANGE = 0.8;
const PITCH = [0.94, 1.06] as const;
const VOLUME = [0.65, 1] as const;

export interface OneShotDeps {
  play(id: OneShotId, opts: PlayOptions): void;
  /** Shortest and longest gap, ms. */
  gapMs: readonly [number, number];
  /** Sound variation only, never game state. */
  rng: () => number;
}

export interface OneShots {
  /** On during a round; idempotent. */
  setOn(on: boolean): void;
  /** Hidden tab: holds everything until visible again. */
  setPaused(paused: boolean): void;
}

export function createOneShots({ play, gapMs, rng }: OneShotDeps): OneShots {
  let on = false;
  let paused = false;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let last: OneShotId | null = null;
  const between = ([a, b]: readonly [number, number]): number => a + (b - a) * rng();

  const next = (): void => {
    timer = setTimeout(() => {
      const pool = ONE_SHOTS.filter((id) => id !== last);
      last = pool[Math.floor(rng() * pool.length)]!;
      play(last, {
        pan: between([-PAN_RANGE, PAN_RANGE]),
        pitch: between(PITCH),
        volume: between(VOLUME),
      });
      next();
    }, between(gapMs));
  };
  const sync = (): void => {
    const run = on && !paused;
    if (run && timer === null) next();
    else if (!run && timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  return {
    setOn(v) {
      on = v;
      sync();
    },
    setPaused(v) {
      paused = v;
      sync();
    },
  };
}
