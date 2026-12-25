// Music host (SPEC §6.10.6, PLATFORM decision #14): Tone.js loaded lazily and bound to the engine's
// one AudioContext, songs on the engine's music bus, intensity on the next bar line, levels, fades
// and stings. Never throws: without Tone or an unlocked context every call is a no-op or queues.
import type * as ToneNs from 'tone';
import type {
  AudioEngine,
  MusicHost,
  MusicHostOptions,
  MusicLevel,
  MusicPlayOptions,
  Song,
  SongInstance,
  ToneModule,
} from '../types';
import { loadTone } from './loadTone';
import { nextBarTime } from './time';

/** Bar 0 starts this far after `Tone.now()` (already past the look-ahead), so beat 1 isn't clipped. */
const START_DELAY_S = 0.05;
/** A sting's own output gain is disposed this long after the sting's reported length (release tails). */
const STING_TAIL_S = 0.5;
const DEFAULT_LEVEL_RAMP_MS = 500;

const dbToGain = (db: number): number => Math.pow(10, db / 20);

export function createMusicHost(engine: AudioEngine, options: MusicHostOptions = {}): MusicHost {
  const load = options.loadTone ?? loadTone;

  let tone: ToneModule | null = null;
  let loadResult: Promise<boolean> | null = null;
  let bus: GainNode | null = null;
  let output: ToneNs.Gain | null = null;
  let bound = false;
  let broken = false;
  let disposed = false;

  let song: Song | null = null;
  let lastSong: Song | null = null;
  let instance: SongInstance | null = null;
  let queued: Song | null = null;
  let startTime = 0;
  let intensity = 0;
  let level: MusicLevel = 'full';
  let intensityEvent: number | null = null;
  let stopTimer: number | null = null;
  const stingGains = new Set<ToneNs.Gain>();

  const safe = (fn: () => void): void => {
    try {
      fn();
    } catch {
      // Music is never worth an error: a broken node or a missing API just means silence.
    }
  };

  const clampLevel = (n: number, s: Song): number =>
    Math.min(Math.max(Math.round(n), 0), Math.max(s.intensities - 1, 0));

  const levelGain = (s: Song): number => (level === 'lobby' ? dbToGain(s.lobbyDb) : 1);

  const bind = (): void => {
    if (bound || broken || disposed || !tone) return;
    const context = engine.context;
    const musicBus = engine.bus('music');
    if (!context || !musicBus || !engine.unlocked) return;
    try {
      tone.setContext(new tone.Context(context));
      output = new tone.Gain(0);
      tone.connect(output, musicBus);
      bus = musicBus;
      bound = true;
    } catch {
      broken = true;
      return;
    }
    if (queued) {
      const s = queued;
      queued = null;
      start(s);
    }
  };

  // Tone is imported only once the engine is unlocked: the import itself makes an AudioContext, which
  // must not happen before a gesture (it broke page load in WebKit).
  let releaseUnlockWait: (() => void) | null = null;
  const unlocked = (): Promise<void> =>
    engine.unlocked ? Promise.resolve() : new Promise((resolve) => (releaseUnlockWait = resolve));

  const unsubscribe = engine.onChange(() => {
    if (engine.unlocked) releaseUnlockWait?.();
    bind();
  });

  /** Stops the Transport, clears every event on it and disposes the song (no fade). */
  const teardown = (): void => {
    if (!tone) return;
    const t = tone;
    if (stopTimer !== null) {
      const id = stopTimer;
      stopTimer = null;
      safe(() => t.getContext().clearTimeout(id));
    }
    safe(() => {
      const transport = t.getTransport();
      if (intensityEvent !== null) transport.clear(intensityEvent);
      transport.stop();
      transport.cancel(0);
    });
    intensityEvent = null;
    const inst = instance;
    instance = null;
    song = null;
    if (inst) safe(() => inst.dispose());
  };

  const start = (s: Song): void => {
    if (!tone || !output) return;
    const t = tone;
    const out = output;
    teardown();
    lastSong = s;
    intensity = clampLevel(intensity, s);
    try {
      const transport = t.getTransport();
      transport.bpm.value = s.bpm;
      transport.swing = s.swing ?? 0;
      transport.swingSubdivision = s.swingSubdivision ?? '8n';
      const inst = s.create({ tone: t, output: out });
      instance = inst;
      song = s;
      const now = t.now();
      startTime = now + START_DELAY_S;
      out.gain.cancelScheduledValues(now);
      out.gain.setValueAtTime(levelGain(s), now);
      inst.setIntensity(intensity, startTime);
      transport.start(startTime);
    } catch {
      teardown();
    }
  };

  const host: MusicHost = {
    load() {
      if (!loadResult) {
        loadResult = (async () => {
          await unlocked();
          if (disposed) return false;
          try {
            tone = await load();
          } catch {
            return false;
          }
          bind();
          return !broken;
        })();
      }
      return loadResult;
    },
    get loaded() {
      return tone !== null && !broken;
    },
    play(s: Song, opts: MusicPlayOptions = {}) {
      if (disposed) return;
      if (opts.intensity !== undefined && Number.isFinite(opts.intensity)) {
        intensity = opts.intensity;
      }
      if (opts.level) level = opts.level;
      if (!bound) {
        // Starts once Tone has loaded and the engine reports the unlock (bind()).
        queued = s;
        void host.load();
        return;
      }
      start(s);
    },
    setIntensity(n: number) {
      if (disposed || !Number.isFinite(n)) return;
      const s = song ?? queued ?? lastSong;
      intensity = s ? clampLevel(n, s) : Math.max(Math.round(n), 0);
      if (!tone || !instance || !song || stopTimer !== null) return;
      const t = tone;
      const inst = instance;
      const target = intensity;
      const bar = nextBarTime(t.now(), startTime, song.bpm, song.beatsPerBar ?? 4);
      safe(() => {
        const transport = t.getTransport();
        // One pending change at a time: a later call before the bar line replaces it.
        if (intensityEvent !== null) transport.clear(intensityEvent);
        intensityEvent = transport.scheduleOnce((time) => {
          intensityEvent = null;
          safe(() => inst.setIntensity(target, time));
        }, bar - startTime);
      });
    },
    get intensity() {
      return intensity;
    },
    setLevel(l: MusicLevel, rampMs = DEFAULT_LEVEL_RAMP_MS) {
      if (disposed) return;
      level = l;
      if (!tone || !output || !song || stopTimer !== null) return;
      const t = tone;
      const out = output;
      const value = levelGain(song);
      safe(() => {
        if (rampMs > 0) {
          out.gain.rampTo(value, rampMs / 1000);
        } else {
          const now = t.now();
          out.gain.cancelScheduledValues(now);
          out.gain.setValueAtTime(value, now);
        }
      });
    },
    stop(fadeMs = 0) {
      if (disposed) return;
      queued = null;
      if (!tone || !instance || stopTimer !== null) return;
      const t = tone;
      if (!(fadeMs > 0) || !output) {
        teardown();
        return;
      }
      const out = output;
      safe(() => {
        const transport = t.getTransport();
        if (intensityEvent !== null) transport.clear(intensityEvent);
        intensityEvent = null;
        out.gain.rampTo(0, fadeMs / 1000);
        stopTimer = t.getContext().setTimeout(() => {
          stopTimer = null;
          teardown();
        }, fadeMs / 1000);
      });
      // If scheduling the fade failed, stop at once rather than leave the song running.
      if (stopTimer === null) teardown();
    },
    sting(id: string) {
      if (disposed || !tone || !bound || !bus) return;
      const s = song ?? lastSong;
      const fn = s?.stings?.[id];
      if (!fn) return;
      const t = tone;
      const musicBus = bus;
      safe(() => {
        // Its own gain on the music bus, so it plays after stop() faded the song's output to 0.
        const gain = new t.Gain(1);
        stingGains.add(gain);
        t.connect(gain, musicBus);
        let length = 0;
        try {
          length = fn({ tone: t, output: gain }, t.now());
        } finally {
          const after = (Number.isFinite(length) && length > 0 ? length : 0) + STING_TAIL_S;
          t.getContext().setTimeout(() => {
            stingGains.delete(gain);
            safe(() => gain.dispose());
          }, after);
        }
      });
    },
    setLayerMuted(name: string, muted: boolean) {
      const inst = instance;
      if (inst) safe(() => inst.setLayerMuted(name, muted));
    },
    get layerNames() {
      return instance?.layerNames ?? [];
    },
    get playing() {
      return instance !== null && stopTimer === null;
    },
    dispose() {
      if (disposed) return;
      queued = null;
      teardown();
      disposed = true;
      releaseUnlockWait?.();
      safe(unsubscribe);
      for (const gain of stingGains) safe(() => gain.dispose());
      stingGains.clear();
      const out = output;
      output = null;
      if (out) safe(() => out.dispose());
      // The Tone Context wraps the engine's AudioContext: disposing it would close that context.
    },
  };
  return host;
}
