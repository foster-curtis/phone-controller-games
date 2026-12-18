// Audio engine (SPEC §6.16, §12.9; BUILD_PLAN CTM14): one AudioContext, unlocked on a gesture; ZzFX
// one-shots built from parameter arrays; sample playback for files named in the cue file; a music
// backend (Tone.js, TV only) loaded lazily; ducking. No game imports: cue tables, volumes and the
// ZzFX/Tone loaders are passed in, so tests run it on a fake context.
import type { CueName, CueOptions, MusicState, Sfx } from '../sfx';

/* eslint-disable @typescript-eslint/no-explicit-any -- nodes are duck-typed so tests can fake them */
/** The slice of the Web Audio API the engine uses. */
export interface AudioCtxLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  createGain(): any;
  createBuffer(channels: number, length: number, rate: number): any;
  createBufferSource(): any;
  createStereoPanner?(): any;
  decodeAudioData?(data: ArrayBuffer): Promise<any>;
}

export interface CueSpec {
  zzfx?: readonly number[];
  sample?: string;
  level?: number;
  duckS?: number;
}

/** Builds ZzFX samples from parameters (`ZZFX.buildSamples`), plus its sample rate. */
export interface ZzfxBuilder {
  build(params: readonly number[]): ArrayLike<number>;
  sampleRate: number;
}

/** A music player (Tone.js on the TV). It plays into `output` and follows the state. */
export interface MusicBackend {
  set(state: MusicState): void;
  bpm?(): number;
}

export interface EngineOptions {
  cues: Readonly<Record<CueName, CueSpec>>;
  /** Cues this engine plays; others are silent (the monkey phone). Default: all. */
  allow?: readonly CueName[];
  createContext?: () => AudioCtxLike | null;
  /** Lazy ZzFX loader, started on unlock. */
  loadZzfx: () => Promise<ZzfxBuilder>;
  /** Lazy music loader (TV only), started on unlock. Omit for no music. */
  loadMusic?: (ctx: AudioCtxLike, output: unknown) => Promise<MusicBackend>;
  /** Fetches a sample file (default `fetch`). */
  fetchSample?: (path: string) => Promise<ArrayBuffer>;
  nav?: { audioSession?: { type: string } };
  master?: number;
  sfx?: number;
  music?: number;
  duck?: { level: number; attackS: number; releaseS: number };
  /** Called after every state change (button and debug hook). */
  onChange?: () => void;
}

export interface Engine extends Sfx {
  /** True once the lazy loaders have finished (tests wait on it). */
  ready(): Promise<void>;
  /** Cue names played since unlock (debug and e2e). */
  readonly played: readonly CueName[];
}

function defaultContext(): AudioCtxLike | null {
  const w = globalThis as unknown as {
    AudioContext?: new () => AudioCtxLike;
    webkitAudioContext?: new () => AudioCtxLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}

export function createEngine(opts: EngineOptions): Engine {
  const allow = opts.allow ? new Set<CueName>(opts.allow) : null;
  const duck = opts.duck ?? { level: 0.3, attackS: 0.04, releaseS: 0.6 };
  let ctx: AudioCtxLike | null = null;
  let master: any = null;
  let sfxGain: any = null;
  let musicGain: any = null;
  let builder: ZzfxBuilder | null = null;
  let music: MusicBackend | null = null;
  let wanted: MusicState = 'off';
  let unlocked = false;
  let loading: Promise<unknown> = Promise.resolve();
  const buffers = new Map<CueName, any>();
  const played: CueName[] = [];

  function unlock(): void {
    if (unlocked) return;
    ctx = (opts.createContext ?? defaultContext)();
    if (!ctx) return;
    unlocked = true;
    try {
      if (opts.nav ?? typeof navigator !== 'undefined') {
        const nav = (opts.nav ?? navigator) as { audioSession?: { type: string } };
        if (nav.audioSession) nav.audioSession.type = 'playback';
      }
    } catch {
      /* not supported */
    }
    void ctx.resume().catch(() => {});
    master = ctx.createGain();
    master.gain.value = opts.master ?? 1;
    master.connect(ctx.destination);
    sfxGain = ctx.createGain();
    sfxGain.gain.value = opts.sfx ?? 1;
    sfxGain.connect(master);
    musicGain = ctx.createGain();
    musicGain.gain.value = opts.music ?? 1;
    musicGain.connect(master);
    const c = ctx;
    loading = Promise.all([
      opts.loadZzfx().then((b) => {
        builder = b;
      }),
      opts.loadMusic?.(c, musicGain).then((m) => {
        music = m;
        m.set(wanted);
      }),
    ]).catch(() => {
      /* a failed lazy chunk leaves that part silent */
    });
    opts.onChange?.();
  }

  function bufferFor(name: CueName, spec: CueSpec): any {
    const hit = buffers.get(name);
    if (hit) return hit;
    if (!ctx || !builder || !spec.zzfx) return null;
    const samples = builder.build(spec.zzfx);
    const buf = ctx.createBuffer(1, samples.length, builder.sampleRate);
    const data = buf.getChannelData(0) as Float32Array;
    for (let i = 0; i < samples.length; i++) data[i] = samples[i]!;
    buffers.set(name, buf);
    return buf;
  }

  function duckFor(seconds: number): void {
    if (!ctx || !musicGain) return;
    const g = musicGain.gain;
    const now = ctx.currentTime;
    const base = opts.music ?? 1;
    g.cancelScheduledValues?.(now);
    g.setValueAtTime(g.value ?? base, now);
    g.linearRampToValueAtTime(base * duck.level, now + duck.attackS);
    g.setValueAtTime(base * duck.level, now + seconds);
    g.linearRampToValueAtTime(base, now + seconds + duck.releaseS);
  }

  function play(buf: any, level: number, pan: number): void {
    const c = ctx!;
    const src = c.createBufferSource();
    src.buffer = buf;
    const g = c.createGain();
    g.gain.value = level;
    src.connect(g);
    let out = g;
    if (pan !== 0 && c.createStereoPanner) {
      const p = c.createStereoPanner();
      p.pan.value = pan;
      g.connect(p);
      out = p;
    }
    out.connect(sfxGain);
    src.start();
  }

  function cue(name: CueName, o: CueOptions = {}): void {
    if (!unlocked || !ctx) return;
    if (allow && !allow.has(name)) return;
    const spec = opts.cues[name];
    if (!spec) return;
    const level = (spec.level ?? 1) * (o.volume ?? 1);
    if (spec.sample) {
      const path = spec.sample;
      const fetcher = opts.fetchSample ?? ((p) => fetch(p).then((r) => r.arrayBuffer()));
      const c = ctx;
      void fetcher(path)
        .then((ab) => c.decodeAudioData?.(ab))
        .then((buf) => {
          if (buf) play(buf, level, o.pan ?? 0);
        })
        .catch(() => {});
    } else {
      const buf = bufferFor(name, spec);
      if (!buf) return; // ZzFX still loading: this cue is skipped
      play(buf, level, o.pan ?? 0);
    }
    played.push(name);
    if (spec.duckS) duckFor(spec.duckS);
  }

  return {
    unlock,
    cue,
    music(state) {
      wanted = state;
      music?.set(state);
    },
    get unlocked() {
      return unlocked;
    },
    ready: () => loading.then(() => undefined),
    played,
  };
}
