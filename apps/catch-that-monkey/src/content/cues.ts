// Placeholder cue parameters, music tempi and mix levels in one file (SPEC §6.16, §12.9; BUILD_PLAN
// CTM14). CTM18 swaps in the delivered sounds: a `sample` path replaces a cue's `zzfx` array.
// Tuning values only: change them freely, the engine (`src/shared/audio/`) knows none of them.
import type { CueName, MusicState } from '../shared/sfx';

/** ZzFX parameter order: volume, randomness, frequency, attack, sustain, release, shape, shapeCurve,
 *  slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise, modulation, bitCrush, delay,
 *  sustainVolume, decay, tremolo, filter. */
export interface CueDef {
  /** ZzFX parameters (placeholder sound). */
  zzfx?: readonly number[];
  /** A file under `audio/` (none yet); wins over `zzfx` when set. */
  sample?: string;
  /** Own level 0..1 (default 1). */
  level?: number;
  /** Seconds the music stays ducked under this cue (absent: no ducking). */
  duckS?: number;
}

export const CUES: Record<CueName, CueDef> = {
  keySwipe: { zzfx: [0.6, 0.05, 700, 0.01, 0.04, 0.12, 1, 1.5, 12, 0, 0, 0, 0, 0.1] },
  keyJingle: { zzfx: [0.5, 0, 1568, 0.01, 0.1, 0.3, 0, 1.2, 0, 0, 440, 0.06, 0.1, 0, 0, 0, 0.05] },
  goSting: {
    zzfx: [0.8, 0, 392, 0.02, 0.18, 0.4, 2, 1.4, 0, 0, 262, 0.08, 0.12, 0, 0, 0, 0.1, 0.9],
    duckS: 0.8,
  },
  footstep: { zzfx: [0.25, 0.3, 120, 0, 0.01, 0.05, 4, 1, 0, 0, 0, 0, 0, 1.5], level: 0.6 },
  netWhoosh: {
    zzfx: [0.5, 0.1, 300, 0.05, 0.06, 0.2, 4, 2, -6, 0, 0, 0, 0, 2, 0, 0, 0, 1, 0, 0, 800],
  },
  thwomp: {
    zzfx: [1.2, 0.05, 70, 0.005, 0.08, 0.35, 4, 2.5, -4, 0, 0, 0, 0, 1.2, 0, 0.3],
    duckS: 0.6,
  },
  diveThud: { zzfx: [0.8, 0.1, 90, 0.005, 0.03, 0.18, 4, 1.8, -3, 0, 0, 0, 0, 0.8] },
  caughtSting: {
    zzfx: [0.8, 0, 523, 0.01, 0.2, 0.5, 1, 1.2, 0, 0, -200, 0.12, 0.15, 0, 0, 0, 0.1, 0.9],
    duckS: 1.4,
  },
  alarmBell: {
    zzfx: [0.9, 0, 880, 0.001, 0.4, 0.6, 0, 1, 0, 0, 0, 0, 0.12, 0, 0, 0, 0.2, 0.8, 0.05, 0.3],
    duckS: 2,
  },
  timeUpSting: {
    zzfx: [0.8, 0, 392, 0.02, 0.3, 0.6, 2, 1.3, 0, 0, -120, 0.2, 0, 0, 0, 0, 0.15, 0.8],
    duckS: 1.6,
  },
  resultsPop: { zzfx: [0.6, 0.1, 600, 0.005, 0.03, 0.12, 0, 1.5, 0, 0, 300, 0.04, 0, 0, 0, 0] },
  uiClick: { zzfx: [0.4, 0, 1000, 0.001, 0.01, 0.04, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0] },
  hatShove: { zzfx: [0.6, 0.1, 220, 0.005, 0.03, 0.1, 4, 1.4, -8, 0, 0, 0, 0, 0.5] },
  hatsUp: { zzfx: [0.6, 0.05, 330, 0.01, 0.05, 0.15, 0, 1.4, 20, 0, 150, 0.05, 0, 0, 0, 0] },
  slideWhoosh: {
    zzfx: [0.5, 0.1, 200, 0.05, 0.15, 0.3, 4, 2, 3, 0, 0, 0, 0, 2.5, 0, 0, 0, 1, 0, 0, 600],
  },
  slideLand: { zzfx: [0.5, 0.1, 110, 0.005, 0.02, 0.12, 4, 1.6, -3, 0, 0, 0, 0, 0.9] },
};

/** The monkey phone plays only these, quietly (SPEC §6.16: slide, catch, time up). */
export const MONKEY_CUES: readonly CueName[] = ['slideWhoosh', 'thwomp', 'timeUpSting'];

/** Chase loop tempo per music state: the 60 s and 30 s speed-ups step it up (SPEC §6.16). */
export const MUSIC_BPM: Record<Exclude<MusicState, 'off'>, number> = {
  lobby: 108,
  chase: 132,
  chaseFast: 150,
  chaseFaster: 170,
};

/** Mix levels 0..1. */
export const MIX = {
  master: 0.9,
  sfx: 1,
  music: 0.5,
  /** The monkey phone's extra attenuation (quiet cues). */
  monkey: 0.35,
};

/** Music ducking under THWOMP, the alarm and the stings. */
export const DUCK = { level: 0.3, attackS: 0.04, releaseS: 0.6 };
