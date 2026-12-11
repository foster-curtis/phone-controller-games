// Sound interface (SPEC §6.16, §12.9). Frozen at CTM0 (BUILD_PLAN §3): `CueName` is append-only.
// Game code calls `Sfx`; the engine (CTM14: ZzFX cues, Tone.js music on the TV only) implements it,
// and `noopSfx` stands in until then and wherever sound is off (keeper phones stay silent).

/** Every cue in SPEC §6.16. Stings are cues; the music loop is `music(state)`. */
export type CueName =
  // Escape intro
  | 'keySwipe'
  | 'keyJingle'
  | 'doorSlam'
  | 'lockClang'
  // Head start
  | 'gateRattle'
  // Gate-open beat
  | 'spareKeys'
  | 'doorCreak'
  | 'goSting'
  // Chase
  | 'footstep'
  | 'netWhoosh'
  | 'thwomp'
  | 'diveThud'
  | 'climbClatter'
  | 'vineCreak'
  | 'swingWhoosh'
  // Endings
  | 'caughtSting'
  | 'alarmBell'
  | 'timeUpSting'
  // Results and UI
  | 'resultsPop'
  | 'uiClick';

/** The music loop's state (§6.16): the chase loop speeds up at 60 s and 30 s left. */
export type MusicState = 'off' | 'lobby' | 'chase' | 'chaseFast' | 'chaseFaster';

export interface CueOptions {
  /** 0..1 on top of the cue's own level. */
  volume?: number;
  /** -1 (left) .. 1 (right). */
  pan?: number;
}

export interface Sfx {
  /** Starts audio after a user gesture (browsers block it before). Safe to call repeatedly. */
  unlock(): void;
  cue(name: CueName, opts?: CueOptions): void;
  music(state: MusicState): void;
  readonly unlocked: boolean;
}

/** Silent `Sfx`: keeper phones, tests, and everything before CTM14. */
export const noopSfx: Sfx = {
  unlock() {},
  cue() {},
  music() {},
  unlocked: false,
};
