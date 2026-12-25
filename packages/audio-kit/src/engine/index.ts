// Audio engine (SPEC §6.10, PLATFORM decision #14): one AudioContext, unlock, busses, caps,
// scaled / delayed play, layered + sequence scheduling on the audio clock, ducking, pause.
//
// Graph: voice gain → (panner, if the play has a pan) → sfx (or music) gain; music gain → duck
// gain → master; master → limiter → destination. Every source is started with `start(when)` on the audio clock (no timers), and
// kept in a live set until 'ended', so stopAll() also cancels steps that haven't started yet.
// Nothing here throws: a missing or broken Web Audio means silence.
import { entryKind } from '../bank';
import { flattenParts, paramsKey, renderZzfx, zzfxRandomness, type Part } from '../bank/render';
import { ZZFX_SAMPLE_RATE } from '../bank/zzfx';
import type {
  AudioEngine,
  AudioEngineOptions,
  BusId,
  BusSettings,
  CueTuning,
  PlayOptions,
  ScaleRange,
  SoundBankFile,
  StorageLike,
} from '../types';

const DEFAULT_MAX_VOICES = 24;
const BUS_IDS: readonly BusId[] = ['master', 'sfx', 'music'];
const DEFAULT_SETTINGS: BusSettings = {
  master: { volume: 1, muted: false },
  sfx: { volume: 1, muted: false },
  music: { volume: 1, muted: false },
};
/** Duck ramps: quick dip, slower recovery so the music doesn't pump. */
const DUCK_ATTACK_S = 0.03;
const DUCK_RELEASE_S = 0.15;

interface Voice {
  readonly cue: string;
  readonly priority: number;
  readonly order: number;
  readonly gain: GainNode;
  readonly panner: StereoPannerNode | null;
  readonly sources: Set<AudioBufferSourceNode>;
}

interface CachedBuffer {
  readonly key: string;
  /** null = renders to nothing (zero length) or createBuffer failed. */
  readonly buffer: AudioBuffer | null;
}

interface DuckState {
  readonly start: number;
  readonly from: number;
  readonly target: number;
  readonly holdEnd: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (r: ScaleRange, t: number): number => r[0] + (r[1] - r[0]) * t;
const finiteOr = (v: number | undefined, d: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : d;

function defaultContext(): AudioContext | null {
  const g = globalThis as {
    AudioContext?: typeof AudioContext;
    webkitAudioContext?: typeof AudioContext;
  };
  const Ctor = g.AudioContext ?? g.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

function defaultStorage(): StorageLike | null {
  try {
    return (globalThis as { localStorage?: StorageLike }).localStorage ?? null;
  } catch {
    return null;
  }
}

function loadSettings(storage: StorageLike | null, key: string): BusSettings {
  let raw: unknown;
  try {
    const text = storage?.getItem(key);
    raw = text ? JSON.parse(text) : null;
  } catch {
    raw = null; // unreadable storage or bad JSON: defaults
  }
  const src = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const out = {} as Record<BusId, { volume: number; muted: boolean }>;
  for (const id of BUS_IDS) {
    const b = (src[id] && typeof src[id] === 'object' ? src[id] : {}) as Record<string, unknown>;
    const v = b.volume;
    out[id] = {
      volume:
        typeof v === 'number' && Number.isFinite(v) ? clamp01(v) : DEFAULT_SETTINGS[id].volume,
      muted: typeof b.muted === 'boolean' ? b.muted : DEFAULT_SETTINGS[id].muted,
    };
  }
  return out;
}

export function createAudioEngine(options: AudioEngineOptions): AudioEngine {
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const createContext = options.createContext ?? defaultContext;
  const maxVoices = Math.max(1, Math.floor(finiteOr(options.maxVoices, DEFAULT_MAX_VOICES)));

  let bank: SoundBankFile = options.bank;
  let settings = loadSettings(storage, options.storageKey);
  let ctx: AudioContext | null = null;
  let resuming = false;
  let paused = false;
  let disposed = false;
  let order = 0;
  let duckState: DuckState | null = null;
  const nodes: Partial<Record<BusId | 'duck' | 'limiter', AudioNode>> = {};
  const voices = new Set<Voice>();
  const buffers = new Map<string, CachedBuffer>();
  const capStarts = new Map<string, number[]>();
  const listeners = new Set<() => void>();

  const emit = (): void => {
    for (const l of [...listeners]) {
      try {
        l();
      } catch {
        // a broken listener must not break audio or other listeners
      }
    }
  };

  const gainOf = (id: BusId): GainNode | null =>
    ctx ? ((nodes[id] as GainNode | undefined) ?? null) : null;

  function applyBus(id: BusId): void {
    const g = gainOf(id);
    if (!g) return;
    const b = settings[id];
    try {
      g.gain.value = b.muted ? 0 : b.volume;
    } catch {
      // ignore
    }
  }

  function persist(): void {
    try {
      storage?.setItem(options.storageKey, JSON.stringify(settings));
    } catch {
      // private mode / quota: settings just don't persist
    }
  }

  function buildGraph(c: AudioContext): void {
    const master = c.createGain();
    const sfx = c.createGain();
    const music = c.createGain();
    const duck = c.createGain();
    sfx.connect(master);
    music.connect(duck);
    duck.connect(master);
    let out: AudioNode;
    try {
      // A limiter so stacked hits squash instead of clipping.
      const lim = c.createDynamicsCompressor();
      lim.threshold.value = -3;
      lim.knee.value = 0;
      lim.ratio.value = 20;
      lim.attack.value = 0.002;
      lim.release.value = 0.1;
      master.connect(lim);
      nodes.limiter = lim;
      out = lim;
    } catch {
      out = master;
    }
    out.connect(c.destination);
    Object.assign(nodes, { master, sfx, music, duck });
    for (const id of BUS_IDS) applyBus(id);
  }

  function resume(c: AudioContext): void {
    if (c.state === 'running') return;
    resuming = true;
    let p: Promise<void> | undefined;
    try {
      p = c.resume();
    } catch {
      resuming = false;
      return;
    }
    Promise.resolve(p).then(
      () => {
        resuming = false;
        emit();
      },
      () => {
        resuming = false;
        emit();
      },
    );
  }

  function canPlay(): boolean {
    if (disposed || paused || !ctx) return false;
    const state = ctx.state as string;
    return state === 'running' || (state === 'suspended' && resuming);
  }

  // ---- buffers ----------------------------------------------------------------------------

  function bufferFor(part: Part): AudioBuffer | null {
    const key = paramsKey(part.params);
    const hit = buffers.get(part.id);
    if (hit && hit.key === key) return hit.buffer;
    let buffer: AudioBuffer | null = null;
    try {
      const samples = renderZzfx(part.params);
      if (samples.length > 0 && ctx) {
        // Rendered at ZzFX's rate (bit crush and noise depend on it); the context resamples.
        buffer = ctx.createBuffer(1, samples.length, ZZFX_SAMPLE_RATE);
        buffer.getChannelData(0).set(samples);
      }
    } catch {
      buffer = null;
    }
    buffers.set(part.id, { key, buffer });
    return buffer;
  }

  /** Renders every ZzFX entry not cached yet (after unlock and hot swaps), off the first play. */
  function warm(): void {
    if (!ctx) return;
    for (const [id, entry] of Object.entries(bank.sounds)) {
      if (entryKind(entry) === 'zzfx')
        bufferFor({ id, params: entry as readonly number[], offsetS: 0 });
    }
  }

  // ---- voices -----------------------------------------------------------------------------

  function stopVoice(v: Voice): void {
    for (const s of v.sources) {
      try {
        s.onended = null;
        s.stop(); // also cancels a source whose start time is still ahead
      } catch {
        // already stopped
      }
      try {
        s.disconnect();
      } catch {
        // ignore
      }
    }
    v.sources.clear();
    try {
      v.gain.disconnect();
      v.panner?.disconnect();
    } catch {
      // ignore
    }
    voices.delete(v);
  }

  /** A panner feeding `bus`, or null to play centered (no pan asked, or no StereoPannerNode). */
  function pannerFor(c: AudioContext, pan: number, bus: AudioNode): StereoPannerNode | null {
    if (pan === 0) return null;
    try {
      const panner = c.createStereoPanner();
      panner.pan.value = pan;
      panner.connect(bus);
      return panner;
    } catch {
      return null;
    }
  }

  /** Makes room for one voice at `priority`; false if every voice outranks it. */
  function makeRoom(priority: number): boolean {
    if (voices.size < maxVoices) return true;
    let victim: Voice | null = null;
    for (const v of voices) {
      if (
        !victim ||
        v.priority < victim.priority ||
        (v.priority === victim.priority && v.order < victim.order)
      ) {
        victim = v;
      }
    }
    if (!victim || priority < victim.priority) return false;
    stopVoice(victim);
    return true;
  }

  function capAllows(id: string, tuning: CueTuning | undefined, now: number): boolean {
    if (!tuning) return true;
    const windowS = Math.max(0, finiteOr(tuning.windowMs, 0)) / 1000;
    const starts = (capStarts.get(id) ?? []).filter((t) => now - t < windowS);
    capStarts.set(id, starts);
    return starts.length < Math.max(0, finiteOr(tuning.max, Infinity));
  }

  function playInner(id: string, opts: PlayOptions): boolean {
    if (!canPlay() || !ctx) return false;
    const entry = bank.sounds[id];
    if (entry === undefined) return false;
    if (entryKind(entry) === 'file') return false; // no decoder yet (types.ts FileSound)

    const tuning = bank.tuning[id];
    const now = ctx.currentTime;
    if (!capAllows(id, tuning, now)) return false;

    const amount = opts.amount === undefined ? undefined : clamp01(finiteOr(opts.amount, 0));
    const scale = tuning?.scale;
    const baseVolume =
      scale?.volume && amount !== undefined
        ? lerp(scale.volume, amount)
        : finiteOr(tuning?.volume, 1);
    const volume = Math.max(0, baseVolume * finiteOr(opts.volume, 1));
    const pitch =
      Math.max(0.01, finiteOr(opts.pitch, 1)) *
      (scale?.pitch && amount !== undefined ? lerp(scale.pitch, amount) : 1);
    const variation = Math.max(0, finiteOr(tuning?.variation, 1));
    const timeScale = finiteOr(opts.timeScale, 1) > 0 ? finiteOr(opts.timeScale, 1) : 1;
    const t0 = now + Math.max(0, finiteOr(opts.delayMs, 0)) / 1000;

    const parts = flattenParts(bank.sounds, entry, id, timeScale)
      .map((p) => ({ part: p, buffer: bufferFor(p) }))
      .filter((p): p is { part: Part; buffer: AudioBuffer } => p.buffer !== null);
    if (parts.length === 0) return false;

    const priority = finiteOr(tuning?.priority, 0);
    if (!makeRoom(priority)) return false;

    const gain = ctx.createGain();
    gain.gain.value = volume;
    const bus = gainOf(tuning?.bus === 'music' ? 'music' : 'sfx');
    const pan = Math.min(1, Math.max(-1, finiteOr(opts.pan, 0)));
    const panner = bus ? pannerFor(ctx, pan, bus) : null;
    if (bus) gain.connect(panner ?? bus);
    const voice: Voice = { cue: id, priority, order: order++, gain, panner, sources: new Set() };
    voices.add(voice);

    for (const { part, buffer } of parts) {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      const r = zzfxRandomness(part.params) * variation;
      src.playbackRate.value = Math.max(0.01, pitch * (1 + r * (Math.random() * 2 - 1)));
      src.connect(gain);
      src.onended = () => {
        voice.sources.delete(src);
        if (voice.sources.size === 0) stopVoice(voice);
      };
      voice.sources.add(src);
      src.start(t0 + part.offsetS);
    }

    if (tuning) capStarts.get(id)?.push(now);
    return true;
  }

  // ---- ducking ----------------------------------------------------------------------------

  function duckValueAt(d: DuckState, t: number): number {
    const attackEnd = d.start + DUCK_ATTACK_S;
    if (t <= d.start) return d.from;
    if (t < attackEnd) return d.from + (d.target - d.from) * ((t - d.start) / DUCK_ATTACK_S);
    if (t <= d.holdEnd) return d.target;
    if (t < d.holdEnd + DUCK_RELEASE_S) {
      return d.target + (1 - d.target) * ((t - d.holdEnd) / DUCK_RELEASE_S);
    }
    return 1;
  }

  function duckInner(db: number, ms: number): void {
    const g = nodes.duck as GainNode | undefined;
    if (!ctx || !g || disposed || !(db > 0) || !Number.isFinite(db)) return;
    const now = ctx.currentTime;
    const holdS = Math.max(0, finiteOr(ms, 0)) / 1000;
    let target = 10 ** (-db / 20);
    let holdEnd = now + DUCK_ATTACK_S + holdS;
    const prev = duckState;
    const overlapping = prev !== null && now < prev.holdEnd + DUCK_RELEASE_S;
    if (overlapping) {
      // Extend the hold and keep the deeper dip; never jump the gain.
      target = Math.min(target, prev.target);
      holdEnd = Math.max(holdEnd, prev.holdEnd);
    }
    const from = prev ? duckValueAt(prev, now) : 1;
    const p = g.gain;
    p.cancelScheduledValues(now);
    p.setValueAtTime(from, now);
    p.linearRampToValueAtTime(target, now + DUCK_ATTACK_S);
    p.setValueAtTime(target, holdEnd);
    p.linearRampToValueAtTime(1, holdEnd + DUCK_RELEASE_S);
    duckState = { start: now, from, target, holdEnd };
  }

  // ---- API --------------------------------------------------------------------------------

  function stopAllInner(): void {
    for (const v of [...voices]) stopVoice(v);
  }

  const engine: AudioEngine = {
    get context() {
      return ctx;
    },
    get unlocked() {
      return !disposed && ctx !== null && (ctx.state as string) === 'running';
    },
    unlock() {
      if (disposed) return;
      try {
        if (!ctx) {
          const c = createContext();
          if (!c) return;
          ctx = c;
          buildGraph(c);
          try {
            c.onstatechange = () => emit();
          } catch {
            // ignore
          }
          warm();
          emit();
        }
        if (!paused) resume(ctx);
      } catch {
        // a context that can't be made or resumed leaves the engine silent
      }
    },
    play(id, opts = {}) {
      try {
        return playInner(id, opts);
      } catch {
        return false;
      }
    },
    setBank(next) {
      try {
        bank = next;
        const keep = new Set<string>();
        for (const [id, entry] of Object.entries(next.sounds)) {
          if (entryKind(entry) !== 'zzfx') continue;
          const hit = buffers.get(id);
          if (hit && hit.key === paramsKey(entry as readonly number[])) keep.add(id);
        }
        for (const id of [...buffers.keys()]) if (!keep.has(id)) buffers.delete(id);
        warm();
      } catch {
        // ignore
      }
    },
    get bank() {
      return bank;
    },
    getVolume: (bus) => settings[bus]?.volume ?? 1,
    setVolume(bus, volume) {
      if (!BUS_IDS.includes(bus) || !Number.isFinite(volume)) return;
      settings = { ...settings, [bus]: { ...settings[bus], volume: clamp01(volume) } };
      applyBus(bus);
      persist();
      emit();
    },
    isMuted: (bus) => settings[bus]?.muted ?? false,
    setMuted(bus, muted) {
      if (!BUS_IDS.includes(bus)) return;
      settings = { ...settings, [bus]: { ...settings[bus], muted: Boolean(muted) } };
      applyBus(bus);
      persist();
      emit();
    },
    get settings() {
      return settings;
    },
    onChange(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    duck(db, ms) {
      try {
        duckInner(db, ms);
      } catch {
        // ignore
      }
    },
    setPaused(next) {
      if (disposed || next === paused) return;
      paused = next;
      try {
        if (paused) {
          stopAllInner();
          void Promise.resolve(ctx?.suspend()).catch(() => undefined);
        } else if (ctx) {
          resume(ctx);
        }
      } catch {
        // ignore
      }
      emit();
    },
    get paused() {
      return paused;
    },
    stopAll() {
      try {
        stopAllInner();
      } catch {
        // ignore
      }
    },
    bus: (id) => gainOf(id),
    dispose() {
      if (disposed) return;
      try {
        stopAllInner();
      } catch {
        // ignore
      }
      disposed = true;
      const c = ctx;
      ctx = null;
      buffers.clear();
      try {
        if (c) void Promise.resolve(c.close()).catch(() => undefined);
      } catch {
        // ignore
      }
      emit();
      listeners.clear();
    },
  };
  return engine;
}
