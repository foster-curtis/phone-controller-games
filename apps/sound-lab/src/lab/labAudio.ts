// The lab's one engine, music host and lint (PLATFORM decision #14). The engine, lint and music
// host come from @pcg/audio-kit; every call is guarded so a missing or failing piece shows up as a
// message in the header instead of breaking the UI.
import { createAudioEngine, createMusicHost } from '@pcg/audio-kit';
import type {
  AudioEngine,
  LintResult,
  MusicHost,
  MusicPlayOptions,
  PlayOptions,
  Song,
  SoundBankFile,
} from '@pcg/audio-kit';
import { lintBank, renderEntry } from '@pcg/audio-kit/lint';

export const STORAGE_KEY = 'pcg:audio:sound-lab';
/** Spacing of Play ×5, on the audio clock. */
export const REPEAT_GAP_MS = 120;

export interface LabAudio {
  readonly engine: AudioEngine | null;
  /** Latest problem from the engine, lint or music host, for the header. */
  readonly error: string;
  onError(fn: (message: string) => void): void;
  /** Call from any user gesture. */
  unlock(): void;
  setBank(bank: SoundBankFile): void;
  play(id: string, opts?: PlayOptions): boolean;
  /** `n` plays `gapMs` apart (Play ×5). */
  repeat(id: string, n: number, gapMs?: number, opts?: PlayOptions): void;
  /** `n` plays at once (Burst ×20: shows what the cap drops). */
  burst(id: string, n: number, opts?: PlayOptions): void;
  stopAll(): void;
  duck(db: number, ms: number): void;
  lint(bank: SoundBankFile): ReadonlyMap<string, LintResult>;
  wave(bank: SoundBankFile, id: string): Float32Array | null;
  readonly music: MusicHost | null;
  playSong(song: Song, opts?: MusicPlayOptions): void;
  stopSong(fadeMs?: number): void;
}

export function createLabAudio(bank: SoundBankFile): LabAudio {
  let error = '';
  const listeners: Array<(m: string) => void> = [];
  const fail = (what: string, err: unknown): void => {
    error = `${what}: ${err instanceof Error ? err.message : String(err)}`;
    for (const l of listeners) l(error);
  };
  const guard = <T>(what: string, fallback: T, fn: () => T): T => {
    try {
      return fn();
    } catch (err) {
      fail(what, err);
      return fallback;
    }
  };

  const engine = guard<AudioEngine | null>('engine', null, () =>
    createAudioEngine({ bank, storageKey: STORAGE_KEY }),
  );
  let music: MusicHost | null = null;
  let musicTried = false;
  const musicHost = (): MusicHost | null => {
    if (!music && engine && !musicTried) {
      musicTried = true;
      music = guard('music host', null, () => createMusicHost(engine));
    }
    return music;
  };

  let lintFor: SoundBankFile | null = null;
  let lintOut: ReadonlyMap<string, LintResult> = new Map();

  const api: LabAudio = {
    engine,
    get error() {
      return error;
    },
    onError: (fn) => void listeners.push(fn),
    unlock: () => guard('unlock', undefined, () => engine?.unlock()),
    setBank: (b) => guard('setBank', undefined, () => engine?.setBank(b)),
    play: (id, opts) => guard('play', false, () => engine?.play(id, opts) ?? false),
    repeat: (id, n, gap = REPEAT_GAP_MS, opts) => {
      for (let i = 0; i < n; i++)
        api.play(id, { ...opts, delayMs: (opts?.delayMs ?? 0) + i * gap });
    },
    burst: (id, n, opts) => {
      for (let i = 0; i < n; i++) api.play(id, opts);
    },
    stopAll: () => guard('stopAll', undefined, () => engine?.stopAll()),
    duck: (db, ms) => guard('duck', undefined, () => engine?.duck(db, ms)),
    lint: (b) => {
      if (lintFor === b) return lintOut;
      lintFor = b;
      lintOut = guard('lint', new Map<string, LintResult>(), () => {
        return new Map(lintBank(b.sounds, { tuning: b.tuning }).map((r) => [r.id, r]));
      });
      return lintOut;
    },
    wave: (b, id) => guard('render', null, () => renderEntry(b.sounds, id)),
    get music() {
      return musicHost();
    },
    playSong: (song, opts) => guard('music', undefined, () => musicHost()?.play(song, opts)),
    stopSong: (fadeMs = 300) => guard('music', undefined, () => music?.stop(fadeMs)),
  };
  return api;
}
