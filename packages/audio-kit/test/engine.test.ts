// Engine tests against a fake AudioContext (SPEC §6.10): unlock and silence, caps, scheduling on
// the audio clock, ducking, stopAll / pause, hot swap, settings, voice limit, amount scaling.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createAudioEngine } from '../src/index';
import type { AudioEngineOptions, SoundBankFile } from '../src/types';
import { FakeAudioContext, memoryStorage, type FakeSource } from './fakes/audioContext';

const beep = [1, 0, 784, 0, 0.06, 0.08, 1];
const thump = [1, 0.1, 140, 0, 0.02, 0.05];

const BANK: SoundBankFile = {
  sounds: {
    beep,
    thump,
    hiss: [1, 0, 1200, 0, 0.05, 0.05, 4],
    click: {
      layers: [
        { at: 0, sound: 'beep' },
        { at: 20, sound: 'thump' },
      ],
    },
    count: {
      sequence: [
        { at: 0, sound: 'beep' },
        { at: 1000, sound: 'click' },
        { at: 2950, sound: 'beep' },
      ],
    },
    tape: { file: 'tape.ogg' },
  },
  tuning: {
    beep: { volume: 0.5, max: 2, windowMs: 100 },
    count: { volume: 0.7, max: 1, windowMs: 3000, priority: 7, nominalMs: 3000 },
    thump: {
      volume: 0.6,
      max: 99,
      windowMs: 1,
      priority: 5,
      variation: 0,
      scale: { volume: [0.3, 0.9], pitch: [1.2, 0.8] },
    },
    hiss: { volume: 1, max: 99, windowMs: 1, priority: 1, bus: 'music' },
    click: { volume: 1, max: 99, windowMs: 1, priority: 9 },
  },
};

const QUANTUM = 128 / 44100;

function setup(extra: Partial<AudioEngineOptions> = {}, fakeOpts = {}) {
  const fake = new FakeAudioContext(fakeOpts);
  const storage = memoryStorage();
  const engine = createAudioEngine({
    bank: BANK,
    storageKey: 'pcg:audio:test',
    storage,
    createContext: () => fake.asContext(),
    ...extra,
  });
  return { fake, storage, engine };
}

async function unlocked(extra: Partial<AudioEngineOptions> = {}) {
  const s = setup(extra);
  s.engine.unlock();
  await Promise.resolve();
  return s;
}

/** Sources created by the last `n` plays, newest last. */
const newSources = (fake: FakeAudioContext, before: number): FakeSource[] =>
  fake.sources.slice(before);

beforeEach(() => {
  vi.spyOn(Math, 'random').mockReturnValue(0.5); // rate jitter (r × (2·0.5 − 1)) = 0
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('locked and missing Web Audio', () => {
  it('is silent and never throws before unlock', () => {
    const { fake, engine } = setup();
    expect(engine.unlocked).toBe(false);
    expect(engine.context).toBeNull();
    expect(engine.bus('sfx')).toBeNull();
    expect(engine.play('beep')).toBe(false);
    expect(() => {
      engine.duck(6, 600);
      engine.stopAll();
      engine.setPaused(true);
      engine.setPaused(false);
    }).not.toThrow();
    expect(fake.sources).toHaveLength(0);
  });

  it('stays silent when createContext returns null or throws', () => {
    for (const createContext of [
      () => null,
      () => {
        throw new Error('no audio');
      },
    ]) {
      const engine = createAudioEngine({
        bank: BANK,
        storageKey: 'k',
        storage: null,
        createContext,
      });
      expect(() => engine.unlock()).not.toThrow();
      expect(engine.unlocked).toBe(false);
      expect(engine.play('beep')).toBe(false);
      expect(engine.bus('master')).toBeNull();
    }
  });

  it('defaults to silence where there is no AudioContext global', () => {
    const engine = createAudioEngine({ bank: BANK, storageKey: 'k', storage: null });
    expect(() => engine.unlock()).not.toThrow();
    expect(engine.play('beep')).toBe(false);
  });

  it('survives storage that throws', () => {
    const storage = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('quota');
      },
    };
    const engine = createAudioEngine({ bank: BANK, storageKey: 'k', storage });
    expect(engine.getVolume('master')).toBe(1);
    expect(() => engine.setVolume('sfx', 0.5)).not.toThrow();
    expect(engine.getVolume('sfx')).toBe(0.5);
  });

  it('stays locked when resume is refused', async () => {
    const { engine } = setup({}, { rejectResume: true });
    engine.unlock();
    await Promise.resolve();
    await Promise.resolve();
    expect(engine.unlocked).toBe(false);
    expect(engine.play('beep')).toBe(false);
  });

  it('unlocks, builds the bus graph with a limiter, and notifies', async () => {
    const { fake, engine } = setup();
    const onChange = vi.fn();
    engine.onChange(onChange);
    engine.unlock();
    engine.unlock(); // idempotent
    await Promise.resolve();
    expect(engine.unlocked).toBe(true);
    expect(fake.resumeCalls).toBe(1);
    expect(onChange).toHaveBeenCalled();
    expect(fake.compressor?.ratio.value).toBe(20);
    expect(fake.compressor?.threshold.value).toBe(-3);
    expect(fake.compressor?.connections).toContain(fake.destination);
    const master = engine.bus('master') as unknown as { connections: unknown[] };
    expect(master.connections).toContain(fake.compressor);
    expect(engine.play('beep')).toBe(true);
  });

  it('play right after unlock (same gesture, resume pending) still schedules', () => {
    const { engine } = setup();
    engine.unlock();
    expect(engine.play('beep')).toBe(true);
  });

  it('drops unknown ids and file entries', async () => {
    const { engine } = await unlocked();
    expect(engine.play('nope')).toBe(false);
    expect(engine.play('tape')).toBe(false);
  });
});

describe('caps', () => {
  it('drops plays past max within the window, allows them after it', async () => {
    const { fake, engine } = await unlocked();
    expect(engine.play('beep')).toBe(true);
    expect(engine.play('beep')).toBe(true);
    expect(engine.play('beep')).toBe(false);
    fake.advance(0.05);
    expect(engine.play('beep')).toBe(false);
    fake.advance(0.051);
    expect(engine.play('beep')).toBe(true);
  });
});

describe('scheduling on the audio clock', () => {
  it('starts every layer at the same t0 plus its offset', async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 2;
    const n = fake.sources.length;
    expect(engine.play('click')).toBe(true);
    const [a, b] = newSources(fake, n);
    expect(a!.startAt).toBe(2);
    expect(b!.startAt).toBeCloseTo(2.02, 9);
  });

  it("schedules a sequence's last step at start + at, and timeScale stretches it", async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 1;
    let n = fake.sources.length;
    engine.play('count');
    let srcs = newSources(fake, n);
    expect(srcs).toHaveLength(4); // beep, click's two layers, beep
    const start = srcs[0]!.startAt!;
    expect(srcs[1]!.startAt! - start).toBeCloseTo(1, 9);
    expect(srcs[2]!.startAt! - start).toBeCloseTo(1.02, 9);
    expect(Math.abs(srcs.at(-1)!.startAt! - (start + 2.95))).toBeLessThanOrEqual(QUANTUM);

    fake.advance(3.1);
    n = fake.sources.length;
    engine.play('count', { timeScale: 2 });
    srcs = newSources(fake, n);
    const s2 = srcs[0]!.startAt!;
    expect(Math.abs(srcs.at(-1)!.startAt! - (s2 + 5.9))).toBeLessThanOrEqual(QUANTUM);
    // a layered step's inner offset isn't stretched
    expect(srcs[2]!.startAt! - srcs[1]!.startAt!).toBeCloseTo(0.02, 9);
  });

  it('a delayed play starts at now + delayMs', async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 3;
    const n = fake.sources.length;
    engine.play('beep', { delayMs: 500 });
    expect(newSources(fake, n)[0]!.startAt).toBeCloseTo(3.5, 9);
  });

  it('routes a cue to its bus and keeps the voice gain at the cue volume', async () => {
    const { fake, engine } = await unlocked();
    const n = fake.sources.length;
    engine.play('hiss');
    engine.play('beep', { volume: 0.5 });
    const [hiss, b] = newSources(fake, n);
    const hissGain = hiss!.connections[0] as unknown as { connections: unknown[] };
    expect(hissGain.connections).toContain(engine.bus('music'));
    const beepGain = b!.connections[0] as unknown as {
      gain: { value: number };
      connections: unknown[];
    };
    expect(beepGain.connections).toContain(engine.bus('sfx'));
    expect(beepGain.gain.value).toBeCloseTo(0.25, 9);
  });

  it('varies pitch by ± randomness × variation', async () => {
    const { fake, engine } = await unlocked();
    vi.spyOn(Math, 'random').mockReturnValue(1); // +r
    let n = fake.sources.length;
    engine.play('click'); // thump layer: randomness 0.1, variation 1 (click's tuning)
    expect(newSources(fake, n)[1]!.playbackRate.value).toBeCloseTo(1.1, 9);
    n = fake.sources.length;
    engine.play('thump'); // variation 0: exact
    expect(newSources(fake, n)[0]!.playbackRate.value).toBeCloseTo(1, 9);
  });
});

describe('stereo pan', () => {
  const voiceGain = (src: FakeSource) => src.connections[0]!;

  it('puts one panner between the voice gain and its bus, shared by every layer', async () => {
    const { fake, engine } = await unlocked();
    const n = fake.sources.length;
    expect(engine.play('click', { pan: -0.4 })).toBe(true);
    const [a, b] = newSources(fake, n);
    expect(fake.panners).toHaveLength(1);
    const panner = fake.panners[0]!;
    expect(panner.pan.value).toBe(-0.4);
    expect(voiceGain(b!)).toBe(voiceGain(a!));
    expect(voiceGain(a!).connections).toEqual([panner]);
    expect(panner.connections).toEqual([engine.bus('sfx')]);

    engine.play('hiss', { pan: 0.4 }); // a music-bus cue pans into the music bus
    expect(fake.panners[1]!.connections).toEqual([engine.bus('music')]);
  });

  it('clamps out-of-range pan', async () => {
    const { fake, engine } = await unlocked();
    engine.play('thump', { pan: 3 });
    engine.play('thump', { pan: -3 });
    expect(fake.panners.map((p) => p.pan.value)).toEqual([1, -1]);
  });

  it('makes no node for pan 0, no pan or a non-finite pan', async () => {
    const { fake, engine } = await unlocked();
    for (const pan of [0, undefined, NaN, Infinity, -Infinity]) {
      const n = fake.sources.length;
      expect(engine.play('thump', { pan })).toBe(true);
      expect(voiceGain(newSources(fake, n)[0]!).connections).toEqual([engine.bus('sfx')]);
    }
    expect(fake.panners).toHaveLength(0);
  });

  it('plays centered where createStereoPanner is missing or throws', async () => {
    for (const createStereoPanner of [
      undefined,
      () => {
        throw new Error('NotSupportedError');
      },
    ]) {
      const { fake, engine } = await unlocked();
      Object.assign(fake, { createStereoPanner });
      const n = fake.sources.length;
      expect(engine.play('beep', { pan: 0.5 })).toBe(true);
      const src = newSources(fake, n)[0]!;
      expect(src.startAt).not.toBeNull();
      expect(voiceGain(src).connections).toEqual([engine.bus('sfx')]);
    }
  });

  it("keeps a panned sequence's step times, and drops the panner with the voice", async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 1;
    const n = fake.sources.length;
    engine.play('count', { pan: 0.8 });
    const starts = newSources(fake, n).map((s) => s.startAt!);
    [1, 2, 2.02, 3.95].forEach((at, i) => expect(starts[i]).toBeCloseTo(at, 9));
    expect(starts).toHaveLength(4);
    expect(fake.panners).toHaveLength(1);
    expect(fake.panners[0]!.disconnected).toBe(false);
    fake.advance(3.5);
    expect(fake.panners[0]!.disconnected).toBe(true);
  });
});

describe('amount scaling', () => {
  it('maps amount 0..1 through the scale ranges', async () => {
    const { fake, engine } = await unlocked();
    for (const [amount, vol, rate] of [
      [0, 0.3, 1.2],
      [1, 0.9, 0.8],
      [0.5, 0.6, 1.0],
      [2, 0.9, 0.8], // clamped
    ] as const) {
      const n = fake.sources.length;
      engine.play('thump', { amount, pitch: 1 });
      const src = newSources(fake, n)[0]!;
      const gain = src.connections[0] as unknown as { gain: { value: number } };
      expect(gain.gain.value).toBeCloseTo(vol, 9);
      expect(src.playbackRate.value).toBeCloseTo(rate, 9);
    }
    const n = fake.sources.length;
    engine.play('thump', { pitch: 2, volume: 0.5 }); // no amount: tuning volume, opts multiply
    const src = newSources(fake, n)[0]!;
    expect((src.connections[0] as unknown as { gain: { value: number } }).gain.value).toBeCloseTo(
      0.3,
      9,
    );
    expect(src.playbackRate.value).toBeCloseTo(2, 9);
  });
});

describe('ducking', () => {
  it('ramps down over ~30 ms, holds, and ramps back over ~150 ms', async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 10;
    engine.duck(6, 600);
    const duck = fake.gains.find((g) => g.gain.calls.length > 0)!;
    const target = 10 ** (-6 / 20);
    const expected = [
      ['cancel', NaN, 10],
      ['set', 1, 10],
      ['linear', target, 10.03],
      ['set', target, 10.63],
      ['linear', 1, 10.78],
    ] as const;
    expect(duck.gain.calls).toHaveLength(expected.length);
    expected.forEach(([kind, value, time], i) => {
      const call = duck.gain.calls[i]!;
      expect(call.kind).toBe(kind);
      if (!Number.isNaN(value)) expect(call.value).toBeCloseTo(value, 9);
      expect(call.time).toBeCloseTo(time, 9);
    });
  });

  it('an overlapping duck extends the hold without jumping the gain', async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 10;
    engine.duck(6, 600);
    const duck = fake.gains.find((g) => g.gain.calls.length > 0)!;
    fake.currentTime = 10.4;
    engine.duck(6, 600);
    const target = 10 ** (-6 / 20);
    const calls = duck.gain.calls.slice(5);
    expect(calls[1]!.kind).toBe('set'); // continues from the hold, no jump
    expect(calls[1]!.value).toBeCloseTo(target, 9);
    expect(calls[1]!.time).toBeCloseTo(10.4, 9);
    expect(calls[3]!.time).toBeCloseTo(11.03, 9); // hold now ends 0.6 s after the second call
    expect(calls[4]!.time).toBeCloseTo(11.18, 9);
    // a shorter duck inside the hold keeps the longer hold
    fake.currentTime = 10.5;
    engine.duck(3, 100);
    const last = duck.gain.calls.slice(10);
    expect(last[3]!.time).toBeCloseTo(11.03, 9);
    expect(last[3]!.value).toBeCloseTo(target, 9); // keeps the deeper dip
  });
});

describe('stopAll and pause', () => {
  it('stopAll stops sounding and not-yet-started sequence steps', async () => {
    const { fake, engine } = await unlocked();
    fake.currentTime = 1;
    const n = fake.sources.length;
    engine.play('count');
    fake.advance(0.05); // the first beep is sounding, the rest are pending
    engine.stopAll();
    const srcs = newSources(fake, n);
    expect(srcs.every((s) => s.stopAt !== null)).toBe(true);
    expect(srcs.filter((s) => s.cancelledBeforeStart)).toHaveLength(3);
    expect(fake.live()).toHaveLength(0);
  });

  it('setPaused drops pending steps, suspends, refuses plays, and resumes', async () => {
    const { fake, engine } = await unlocked();
    engine.play('count');
    engine.play('beep', { delayMs: 2000 });
    engine.setPaused(true);
    expect(engine.paused).toBe(true);
    expect(fake.suspendCalls).toBe(1);
    expect(fake.live()).toHaveLength(0);
    expect(engine.play('beep')).toBe(false);
    engine.setPaused(false);
    await Promise.resolve();
    expect(fake.state).toBe('running');
    expect(engine.play('beep')).toBe(true);
  });

  it('removes finished sources from the live set', async () => {
    const { fake, engine } = await unlocked();
    engine.play('beep');
    fake.advance(1);
    engine.stopAll();
    expect(fake.sources.at(-1)!.stopAt).toBeNull(); // ended on its own; nothing to stop
  });
});

describe('hot swap', () => {
  it('re-renders only changed entries and drops removed ones', async () => {
    const { fake, engine } = await unlocked();
    const zzfxCount = 3;
    expect(fake.buffers).toHaveLength(zzfxCount); // warmed at unlock
    engine.play('count');
    expect(fake.buffers).toHaveLength(zzfxCount); // cached
    const { hiss: _gone, ...rest } = BANK.sounds;
    engine.setBank({ ...BANK, sounds: { ...rest, beep: [1, 0, 523, 0, 0.06, 0.08, 1] } });
    expect(fake.buffers).toHaveLength(zzfxCount + 1); // beep only
    engine.play('click');
    engine.play('beep');
    expect(fake.buffers).toHaveLength(zzfxCount + 1);
    expect(engine.play('hiss')).toBe(false);
    expect(engine.bank.sounds.beep).toEqual([1, 0, 523, 0, 0.06, 0.08, 1]);
  });
});

describe('settings', () => {
  it('persist and reload; bad stored data falls back to defaults', () => {
    const { storage, engine } = setup();
    const onChange = vi.fn();
    engine.onChange(onChange);
    engine.setVolume('music', 0.4);
    engine.setMuted('sfx', true);
    engine.setVolume('master', 7); // clamped
    expect(onChange).toHaveBeenCalledTimes(3);
    const again = createAudioEngine({ bank: BANK, storageKey: 'pcg:audio:test', storage });
    expect(again.getVolume('music')).toBe(0.4);
    expect(again.isMuted('sfx')).toBe(true);
    expect(again.getVolume('master')).toBe(1);

    for (const bad of ['{nope', '[]', '{"master":{"volume":"x","muted":3}}', 'null']) {
      const e = createAudioEngine({
        bank: BANK,
        storageKey: 'k',
        storage: memoryStorage({ k: bad }),
      });
      expect(e.settings).toEqual({
        master: { volume: 1, muted: false },
        sfx: { volume: 1, muted: false },
        music: { volume: 1, muted: false },
      });
    }
  });

  it('applies volume and mute to the bus gains', async () => {
    const { engine } = await unlocked();
    engine.setVolume('sfx', 0.5);
    const sfx = engine.bus('sfx') as unknown as { gain: { value: number } };
    expect(sfx.gain.value).toBe(0.5);
    engine.setMuted('sfx', true);
    expect(sfx.gain.value).toBe(0);
    engine.setMuted('sfx', false);
    expect(sfx.gain.value).toBe(0.5);
  });
});

describe('voice limit', () => {
  it('drops the lowest-priority oldest voice, refuses lower-priority newcomers', async () => {
    const { fake, engine } = await unlocked({ maxVoices: 2 });
    const n = fake.sources.length;
    engine.play('hiss'); // priority 1
    engine.play('thump'); // priority 5
    const [hiss, thumpSrc] = newSources(fake, n);
    expect(engine.play('click')).toBe(true); // priority 9: evicts hiss
    expect(hiss!.stopAt).not.toBeNull();
    expect(thumpSrc!.stopAt).toBeNull();
    expect(engine.play('hiss')).toBe(false); // lower than every voice
    expect(engine.play('thump')).toBe(true); // ties the lowest: evicts the older thump
    expect(thumpSrc!.stopAt).not.toBeNull();
  });
});

describe('dispose', () => {
  it('closes the context and goes silent', async () => {
    const { fake, engine } = await unlocked();
    engine.dispose();
    expect(fake.closed).toBe(true);
    expect(engine.context).toBeNull();
    expect(engine.play('beep')).toBe(false);
    expect(() => engine.dispose()).not.toThrow();
  });
});
