// @pcg/audio-kit public types (Sunny Side SPEC §6.10, PLATFORM decision #14). Frozen at AU0:
// additive changes only. Host-only, renderer-agnostic: nothing here knows about a game.
import type * as ToneNs from 'tone';

// ---------------------------------------------------------------------------------------------
// Sound bank: the file format the sound lab reads and writes (apps/<game>/src/audio/sounds.ts).
// ---------------------------------------------------------------------------------------------

/**
 * A ZzFX parameter array, in ZzFX 1.4.0 order: [volume, randomness, frequency, attack, sustain,
 * release, shape, shapeCurve, slide, deltaSlide, pitchJump, pitchJumpTime, repeatTime, noise,
 * modulation, bitCrush, delay, sustainVolume, decay, tremolo, filter]. Trailing entries may be
 * left off (ZzFX defaults apply). `randomness` is not baked into the rendered buffer: each play
 * varies its playback rate by ± that fraction instead (as ZzFX's own `ZZFXSound` does), so one
 * cached buffer serves every play.
 */
export type ZzfxParams = readonly number[];

/** One timed step: `sound` is the id of another bank entry, started `at` ms after the cue starts. */
export interface SoundStep {
  readonly at: number;
  readonly sound: string;
}

/**
 * Several sounds played together as one sound (e.g. a snap over a thump). Layers reference ZzFX
 * entries only. A layered sound can be a cue itself or a step of a sequence.
 */
export interface LayeredSound {
  readonly layers: readonly SoundStep[];
}

/**
 * A timed list of steps played as one cue with one cap (e.g. a countdown). Steps reference ZzFX or
 * layered entries, never another sequence. Every step is scheduled on the AudioContext clock.
 */
export interface SequenceSound {
  readonly sequence: readonly SoundStep[];
}

/** A decoded audio file (type only for now, so Fort Frenzy can migrate without a format change). */
export interface FileSound {
  readonly file: string;
}

export type BankEntry = ZzfxParams | LayeredSound | SequenceSound | FileSound;
export type BankEntryKind = 'zzfx' | 'layered' | 'sequence' | 'file';

/** Every sound by id: cues and the parts (layers, steps) they are built from. */
export type SoundBank = Readonly<Record<string, BankEntry>>;

/** Linear map of a caller's 0..1 `amount` onto a value: amount 0 → `[0]`, amount 1 → `[1]`. */
export type ScaleRange = readonly [number, number];

/** Per-cue tuning: only ids that callers `play()` need an entry; parts don't. */
export interface CueTuning {
  /** Gain on its bus, before scaling (0..1, may exceed 1 slightly). */
  readonly volume: number;
  /** Cap: at most `max` plays per `windowMs`; extra plays are dropped, never queued. */
  readonly max: number;
  readonly windowMs: number;
  /** Multiplies every part's ZzFX randomness (0 = exact pitch every play). Default 1. */
  readonly variation?: number;
  /** When the voice limit is hit, lower priorities are dropped first. Default 0. */
  readonly priority?: number;
  /** Which bus it plays on. Default `sfx`. */
  readonly bus?: 'sfx' | 'music';
  /**
   * `PlayOptions.amount` (0..1) maps through these: `volume` replaces `volume` above, `pitch` is a
   * playback-rate multiplier. E.g. a bump: volume [0.3, 0.9], pitch [1.2, 0.85].
   */
  readonly scale?: { readonly volume?: ScaleRange; readonly pitch?: ScaleRange };
  /**
   * Sequences: the design length in ms that `PlayOptions.timeScale` stretches (e.g. a countdown
   * whose last step lands at 3000). Lets a caller fit the steps to a live duration.
   */
  readonly nominalMs?: number;
}

/**
 * The whole bank file's data: what `apps/<game>/src/audio/sounds.ts` exports as `bank`, between
 * the generated markers (see `bankFile.ts`).
 */
export interface SoundBankFile {
  readonly sounds: SoundBank;
  readonly tuning: Readonly<Record<string, CueTuning>>;
  /** Free-text notes per id, shown in the lab (the generated file keeps no comments). */
  readonly notes?: Readonly<Record<string, string>>;
}

// ---------------------------------------------------------------------------------------------
// Engine
// ---------------------------------------------------------------------------------------------

export type BusId = 'master' | 'sfx' | 'music';

/** Persisted per game: volume 0..1 and mute per bus. */
export type BusSettings = Readonly<
  Record<BusId, { readonly volume: number; readonly muted: boolean }>
>;

export type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export interface AudioEngineOptions {
  bank: SoundBankFile;
  /** localStorage key for bus settings, one per game, e.g. `pcg:audio:sunny-side`. */
  storageKey: string;
  /** Default: `globalThis.localStorage`; every access is wrapped in try/catch. null = don't persist. */
  storage?: StorageLike | null;
  /**
   * Makes the one AudioContext, called once from `unlock()` (inside the user gesture). Default:
   * `new AudioContext()` when the global exists, else null (the engine stays silent). Tests inject
   * a fake.
   */
  createContext?: () => AudioContext | null;
  /** Most sounds at once; past it, the lowest-priority oldest voice is dropped. Default 24. */
  maxVoices?: number;
}

export interface PlayOptions {
  /** Gain multiplier on top of the cue's volume (or its scaled volume). Default 1. */
  volume?: number;
  /** Playback-rate multiplier (1 = as rendered). Default 1. */
  pitch?: number;
  /** 0..1, mapped through the cue's `scale` ranges (impact speed, slam charge…). */
  amount?: number;
  /** Start this long from now, on the audio clock. Dropped by `stopAll()` / pause. Default 0. */
  delayMs?: number;
  /** Sequences: multiply every step's `at` (e.g. live countdown ms / `nominalMs`). Default 1. */
  timeScale?: number;
  /**
   * Stereo position of the whole cue, −1 (left) to 1 (right), clamped. Default 0 (center), which is
   * also what plays where the browser has no `StereoPannerNode`.
   */
  pan?: number;
}

export interface AudioEngine {
  /** The one AudioContext; null before `unlock()` or where Web Audio is missing. */
  readonly context: AudioContext | null;
  /** True once the context exists and is running. */
  readonly unlocked: boolean;
  /** Call from a real user gesture (click, key). Idempotent; never throws. */
  unlock(): void;
  /**
   * Starts a cue. Returns false when it was dropped: locked, no context, paused, unknown id,
   * capped, or a `file` entry with no decoder yet. Never throws.
   */
  play(id: string, opts?: PlayOptions): boolean;
  /** Hot swap (the lab): re-renders entries whose data changed, keeps the rest cached. */
  setBank(bank: SoundBankFile): void;
  readonly bank: SoundBankFile;
  getVolume(bus: BusId): number;
  /** 0..1, persisted. */
  setVolume(bus: BusId, volume: number): void;
  isMuted(bus: BusId): boolean;
  /** Persisted. */
  setMuted(bus: BusId, muted: boolean): void;
  readonly settings: BusSettings;
  /** Fires after any settings or unlock change (for settings UI). Returns an unsubscribe. */
  onChange(listener: () => void): () => void;
  /** Dips the music bus by `db` dB (positive number) for `ms`, with short ramps; overlapping calls extend. */
  duck(db: number, ms: number): void;
  /**
   * Host pause (tab hidden): drops every pending and sounding SFX and suspends the context, so
   * music holds its place; `false` resumes. Plays while paused are dropped.
   */
  setPaused(paused: boolean): void;
  readonly paused: boolean;
  /** Stops everything sounding and every pending step / delayed play. Music is not touched. */
  stopAll(): void;
  /** The bus input nodes, for the music host (null before unlock). */
  bus(id: BusId): GainNode | null;
  dispose(): void;
}

// ---------------------------------------------------------------------------------------------
// Bank lint (test helper; also the lab's live readout)
// ---------------------------------------------------------------------------------------------

/**
 * Peaks are measured as the engine plays them: ZzFX output × `ZZFX_VOLUME` (ZzFX's own master
 * level, 0.3), so a sound peaks the same in the lab, the game and the ZzFX designer. ZzFX and file
 * entries fail on clipping or silence; layered sounds and sequences only warn (see `warnings`).
 */
export interface LintOptions {
  /** Default 44100. */
  sampleRate?: number;
  /** Fail when the peak is above this. Default 1 (clipping). */
  maxPeak?: number;
  /** Fail when the peak is below this. Default 0.05 (near silence). */
  minPeak?: number;
  /** Bounds for ZzFX and layered entries, in seconds. Default 0.01..1. */
  minLengthS?: number;
  maxLengthS?: number;
  /** Bound for sequences, in seconds. Default 4. */
  maxSequenceS?: number;
  /**
   * The bank file's cue tuning (AU1, additive): a layered / sequence mix warns when its peak ×
   * its cue `volume` goes over `maxPeak`. Without it, the raw mix peak is checked.
   */
  tuning?: Readonly<Record<string, CueTuning>>;
}

export interface LintResult {
  id: string;
  kind: BankEntryKind;
  /** Highest |sample| of the rendered (layers / steps mixed) sound. NaN if it rendered NaN. */
  peak: number;
  lengthS: number;
  /** Empty = passes. E.g. "clips (peak 1.21)", "unknown step sound 'x'". */
  problems: string[];
  /**
   * Shown, never failing: a layered sound or sequence whose mix (× its cue volume, when it has
   * tuning) goes over `maxPeak`. The engine's master limiter catches those; tune them by ear.
   */
  warnings: string[];
}

// ---------------------------------------------------------------------------------------------
// Music (Tone.js, lazy)
// ---------------------------------------------------------------------------------------------

/** The Tone.js module, as the music host's dynamic import resolves it. */
export type ToneModule = typeof ToneNs;

/** What a song is handed when it is built: Tone, where to connect, and its timing. */
export interface SongContext {
  readonly tone: ToneModule;
  /** Connect every instrument here (it feeds the engine's music bus). */
  readonly output: ToneNs.ToneAudioNode;
}

/**
 * One adaptive song, plain TS in the game (e.g. `src/audio/music/skilletShuffle.ts`). It must
 * not import `tone` itself (type imports only): the host hands it the lazily loaded module.
 */
export interface Song {
  readonly id: string;
  readonly bpm: number;
  /** Default 4. */
  readonly beatsPerBar?: number;
  /** Transport swing, 0..1 (a shuffle is about 0.5). Default 0. Added at AU2. */
  readonly swing?: number;
  /** The note value `swing` applies to. Default `8n`. Added at AU2. */
  readonly swingSubdivision?: '8n' | '16n';
  /** Intensity levels, 0-based: `intensities` = 3 means 0, 1, 2. */
  readonly intensities: number;
  /** The quiet lobby level, in dB relative to full. E.g. -12. */
  readonly lobbyDb: number;
  /** Builds instruments and loops on the Transport, connected to `ctx.output`. */
  create(ctx: SongContext): SongInstance;
  /** Stings by id: schedule at `time` (Tone seconds) and return their length in seconds. */
  readonly stings?: Readonly<Record<string, (ctx: SongContext, time: number) => number>>;
}

export interface SongInstance {
  /** Named parts the lab can solo / mute (e.g. bass, hat, marimba, clap). */
  readonly layerNames: readonly string[];
  /** Apply an intensity at `time` (Tone seconds; the host passes the next bar line). */
  setIntensity(level: number, time: number): void;
  setLayerMuted(name: string, muted: boolean): void;
  /** Disconnect and dispose every node and Transport event it created. */
  dispose(): void;
}

export type MusicLevel = 'lobby' | 'full';

export interface MusicPlayOptions {
  intensity?: number;
  level?: MusicLevel;
}

export interface MusicHost {
  /**
   * Dynamic-imports Tone.js once the engine is unlocked (waits for that, so nothing makes an
   * AudioContext before a gesture). Resolves false if it can't. Idempotent.
   */
  load(): Promise<boolean>;
  readonly loaded: boolean;
  /** Starts the song; waits for `load()` and the engine's unlock if needed. Replaces a playing song. */
  play(song: Song, opts?: MusicPlayOptions): void;
  /** Takes effect on the next bar line, so nothing jumps mid-beat. */
  setIntensity(level: number): void;
  readonly intensity: number;
  /** Lobby = the song's quiet `lobbyDb`; ramps over `rampMs` (default 500). */
  setLevel(level: MusicLevel, rampMs?: number): void;
  /** Fades out over `fadeMs` (default 0), then stops the Transport and disposes the song. */
  stop(fadeMs?: number): void;
  /** Plays the current (or last) song's sting `id` on the music bus. */
  sting(id: string): void;
  /** The lab's solo / mute: forwarded to the song instance. */
  setLayerMuted(name: string, muted: boolean): void;
  readonly layerNames: readonly string[];
  readonly playing: boolean;
  dispose(): void;
}

export interface MusicHostOptions {
  /** Default: `() => import('tone')`. Tests inject a fake. */
  loadTone?: () => Promise<ToneModule>;
}
