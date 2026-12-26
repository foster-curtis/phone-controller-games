// Forum audio on the shared kit (SPEC §6.20, §12.8): the `Sfx` the TV plays through, over
// `@pcg/audio-kit`'s engine and music host, with the one-shot scheduler and the music director. TV only;
// phones use `noopSfx`. Everything is silent until the first gesture, and Tone.js loads only after it; if
// that fails the effects still play. No engine or music failure gets out of here (guard.ts). No cue exists for
// a grab, a pickpocket or a tip payout (SPEC §6.11).
import {
  createAudioEngine,
  createMusicHost,
  type AudioEngine,
  type AudioEngineOptions,
  type MusicHost,
  type MusicHostOptions,
  type MusicLevel,
  type Song,
} from '@pcg/audio-kit';
import { bank, type CueId } from '../../audio/sounds';
import { balance } from '../../content/balance';
import type { Sfx, SfxCue, SfxOptions } from '../../shared/sfx';
import type { TvView } from '../ui/types';
import { createOneShots } from './ambience';
import { PODIUM_FIRST_STEP } from './cues';
import { createDirector, type TvPhase } from './director';
import { createFailures } from './guard';

/** Bank id per cue, and how long it ducks the crowd, one-shots and music (SPEC §6.20). */
export const CUES: Readonly<Record<SfxCue, { id: CueId; duckMs?: number }>> = {
  coinClink: { id: 'coin_clink' },
  glanceSwoosh: { id: 'glance_swoosh' },
  thiefShout: { id: 'thief_shout', duckMs: balance.ambience.duckMs },
  guardWhistle: { id: 'guard_whistle', duckMs: balance.ambience.duckMs },
  gateCreak: { id: 'gate_creak' },
  stocksClank: { id: 'stocks_clank', duckMs: balance.ambience.duckMs },
  roundBell: { id: 'round_bell' },
  revealPop: { id: 'reveal_pop' },
  fanfare: { id: 'fanfare', duckMs: 1500 },
  firework: { id: 'firework' },
};
const DUCK_DB = -balance.ambience.duckDb;

const STORAGE_KEY = 'pcg:audio:thieves-forum';
const RECENT_MAX = 32;
const SCENE_PHASE = {
  silent: 'transition',
  play: 'play',
  reveal: 'reveal',
  podium: 'podium',
} as const satisfies Record<string, TvPhase>;

export interface PlayCueOptions extends SfxOptions {
  delayMs?: number;
  /** Duck under this play even though the cue doesn't always: a catch's coins. */
  duck?: boolean;
}

/** What `__pcg.audio()` reports. */
export interface AudioState {
  unlocked: boolean;
  /** The song sounding now, or null (locked, still loading, fading or silent). */
  song: string | null;
  intensity: number;
  paused: boolean;
  /** Bank ids started, oldest first, each with whether it ducked the music. */
  recent: { id: CueId; ducked: boolean }[];
}

export interface ForumSfx extends Sfx {
  play(cue: SfxCue, opts?: PlayCueOptions): void;
  /** The view on the TV now: picks the music and one-shots (director.ts). */
  show(view: TvView): void;
  /** Call from a user gesture. */
  unlock(): void;
  readonly unlocked: boolean;
  /** Hidden tab: everything holds its place. */
  setPaused(paused: boolean): void;
  state(): AudioState;
}

export interface CreateSfxOptions
  extends Pick<AudioEngineOptions, 'createContext' | 'storage'>, MusicHostOptions {
  /** Sound variation only: never sim state, so not seeded. */
  rng?: () => number;
  /** Tests only: stand-ins for the kit's engine and music host. */
  engine?: AudioEngine;
  music?: MusicHost;
}

export function createSfx({
  rng = Math.random,
  loadTone,
  engine,
  music,
  ...engineOptions
}: CreateSfxOptions = {}): ForumSfx {
  const { guard, report } = createFailures();
  const kit = engine ?? createAudioEngine({ bank, storageKey: STORAGE_KEY, ...engineOptions });
  const host = music ?? createMusicHost(kit, loadTone ? { loadTone } : {});
  /** The music host drops a song that fails to build without a word, so say so on its way through. */
  const reported = (song: Song): Song => ({
    ...song,
    create(ctx) {
      try {
        return song.create(ctx);
      } catch (e) {
        report(`song ${song.id}`, e);
        throw e;
      }
    },
  });
  // Guarded one call at a time, so whatever follows a failed one still happens: a dead song doesn't take the
  // effects with it, and the director still knows which phase it is in.
  const playSound = guard('play', (...a: Parameters<AudioEngine['play']>) => kit.play(...a), false);
  const duckMusic = guard('duck', (db: number, ms: number) => kit.duck(db, ms), undefined);
  const safeMusic = {
    play: guard<Parameters<MusicHost['play']>, void>(
      'music play',
      (song, opts) => host.play(reported(song), opts),
      undefined,
    ),
    stop: guard('music stop', (ms?: number) => host.stop(ms), undefined),
    setIntensity: guard('music intensity', (n: number) => host.setIntensity(n), undefined),
    setLevel: guard('music level', (l: MusicLevel) => host.setLevel(l), undefined),
  };
  const pauseSound = guard('pause', (on: boolean) => kit.setPaused(on), undefined);
  const isUnlocked = guard('unlocked', () => kit.unlocked, false);

  const recent: AudioState['recent'] = [];
  const start = (id: CueId, opts: Parameters<AudioEngine['play']>[1], duckMs = 0): void => {
    if (!playSound(id, opts)) return;
    if (duckMs > 0) duckMusic(DUCK_DB, duckMs);
    recent.push({ id, ducked: duckMs > 0 });
    if (recent.length > RECENT_MAX) recent.shift();
  };
  const oneShots = createOneShots({
    play: (id, opts) => start(id, opts),
    gapMs: balance.ambience.oneShotMs,
    rng,
  });
  const director = createDirector({ music: safeMusic, oneShots });

  return {
    play(cue, { duck, ...opts } = {}) {
      const { id, duckMs } = CUES[cue];
      start(id, opts, duckMs ?? (duck ? balance.ambience.duckMs : 0));
    },
    scene: (name) => director.show(SCENE_PHASE[name]),
    show: (view) =>
      director.show(view.phase, view.phase === 'podium' && view.step >= PODIUM_FIRST_STEP),
    unlock: guard('unlock', () => kit.unlock(), undefined),
    get unlocked() {
      return isUnlocked();
    },
    setPaused(paused) {
      pauseSound(paused);
      oneShots.setPaused(paused);
    },
    state: () => ({
      unlocked: isUnlocked(),
      song: host.playing ? (director.song?.id ?? null) : null,
      intensity: host.intensity,
      paused: kit.paused,
      recent: recent.map((r) => ({ ...r })),
    }),
  };
}

interface GestureTarget {
  addEventListener(type: string, fn: () => void, opts?: { capture?: boolean }): void;
  removeEventListener(type: string, fn: () => void, opts?: { capture?: boolean }): void;
}

/** Unlock on the first click, key press or touch on `target` (browsers need a gesture). Returns a remover. */
export function installUnlock(
  target: GestureTarget,
  sfx: Pick<ForumSfx, 'unlock' | 'unlocked'>,
  events: readonly string[] = ['pointerdown', 'click', 'keydown'],
): () => void {
  const off = () =>
    events.forEach((e) => target.removeEventListener(e, onGesture, { capture: true }));
  function onGesture(): void {
    // Keeps listening until a gesture finds it unlocked, in case the browser refused the first one.
    if (sfx.unlocked) off();
    else sfx.unlock();
  }
  events.forEach((e) => target.addEventListener(e, onGesture, { capture: true }));
  return off;
}
