// Music host (SPEC §6.10.6) against a fake Tone module and a fake engine: next-bar intensity,
// lazy load + unlock, levels, fades, stings, and no Transport events left behind.
import { describe, expect, it, vi } from 'vitest';
import { createMusicHost, nextBarTime } from '../src/index';
import type { Song, SongContext, ToneModule } from '../src/types';
import { createFakeEngine } from './fakes/musicEngine';
import { createFakeTone } from './fakes/musicTone';

const BAR_120 = 2; // 4 beats at 120 BPM

describe('nextBarTime', () => {
  it('returns the first bar line strictly after now', () => {
    expect(nextBarTime(0.1, 0, 120)).toBe(2);
    expect(nextBarTime(1.999, 0, 120)).toBe(2);
    expect(nextBarTime(2, 0, 120)).toBe(4);
    expect(nextBarTime(5, 1, 120)).toBe(7);
    expect(nextBarTime(1, 0, 120, 3)).toBe(1.5);
    expect(nextBarTime(3.1, 0.5, 116)).toBeCloseTo(0.5 + 2 * (240 / 116), 9);
  });

  it('is the start itself before the song starts', () => {
    expect(nextBarTime(0, 3, 120)).toBe(3);
    expect(nextBarTime(2.99, 3, 120)).toBe(3);
  });
});

/** A test song: one repeating Transport event per bar, recording what the host asks of it. */
function makeSong(over: Partial<Song> = {}) {
  const log = {
    created: 0,
    disposed: 0,
    intensity: [] as [number, number][],
    muted: [] as [string, boolean][],
    stings: [] as { id: string; time: number; ctx: SongContext }[],
  };
  const song: Song = {
    id: 'test',
    bpm: 120,
    intensities: 3,
    lobbyDb: -12,
    swing: 0.5,
    create(ctx) {
      log.created++;
      const id = ctx.tone.getTransport().scheduleRepeat(() => undefined, BAR_120, 0);
      return {
        layerNames: ['a', 'b'],
        setIntensity: (level, time) => log.intensity.push([level, time]),
        setLayerMuted: (name, muted) => log.muted.push([name, muted]),
        dispose: () => {
          log.disposed++;
          ctx.tone.getTransport().clear(id);
        },
      };
    },
    stings: {
      round: (ctx, time) => {
        log.stings.push({ id: 'round', time, ctx });
        return 2;
      },
    },
    ...over,
  };
  return { song, log };
}

async function setup(opts: { unlocked?: boolean } = {}) {
  const fake = createFakeTone();
  const eng = createFakeEngine();
  if (opts.unlocked ?? true) eng.engine.unlock();
  const loadTone = vi.fn(async () => fake.tone);
  const host = createMusicHost(eng.engine, { loadTone });
  const { song, log } = makeSong();
  return { fake, eng, host, song, log, loadTone };
}

describe('createMusicHost', () => {
  it('loads Tone once and binds it to the engine context and music bus', async () => {
    const { fake, eng, host, loadTone } = await setup();
    expect(host.loaded).toBe(false);
    const [a, b] = await Promise.all([host.load(), host.load()]);
    expect([a, b]).toEqual([true, true]);
    expect(loadTone).toHaveBeenCalledTimes(1);
    expect(host.loaded).toBe(true);
    expect(fake.contexts.some((c) => (c as { raw?: unknown }).raw === eng.context)).toBe(true);
    expect(fake.connections.some((c) => c.dst === eng.musicBus)).toBe(true);
  });

  it('starts the song: bpm, swing, intensity at bar 0, Transport running', async () => {
    const { fake, host, song, log } = await setup();
    await host.load();
    host.play(song, { intensity: 1 });
    expect(host.playing).toBe(true);
    expect(fake.transport.state).toBe('started');
    expect(fake.transport.bpm.value).toBe(120);
    expect(fake.transport.swing).toBe(0.5);
    expect(log.intensity).toEqual([[1, fake.transport.startedAt]]);
    expect(host.layerNames).toEqual(['a', 'b']);
    host.setLayerMuted('a', true);
    expect(log.muted).toEqual([['a', true]]);
  });

  it('lands intensity changes on the next bar line and coalesces to the last call', async () => {
    const { fake, host, song, log } = await setup();
    await host.load();
    host.play(song);
    const start = fake.transport.startedAt;
    fake.advance(start + 0.7);
    host.setIntensity(1);
    host.setIntensity(2);
    host.setIntensity(9); // clamps to 2
    expect(host.intensity).toBe(2);
    fake.advance(start + BAR_120 - 0.01);
    expect(log.intensity).toEqual([[0, start]]);
    fake.advance(start + BAR_120 + 0.01);
    expect(log.intensity).toEqual([
      [0, start],
      [2, start + BAR_120],
    ]);
    // Mid bar 2 → bar 3; negative clamps to 0.
    fake.advance(start + 2.5 * BAR_120);
    host.setIntensity(-3);
    fake.advance(start + 4 * BAR_120);
    expect(log.intensity.at(-1)).toEqual([0, start + 3 * BAR_120]);
  });

  it('play before load and unlock waits, then starts once the engine reports unlocked', async () => {
    const { fake, eng, host, song, log, loadTone } = await setup({ unlocked: false });
    host.play(song, { level: 'lobby' });
    expect(loadTone).not.toHaveBeenCalled(); // play asks for Tone, which waits for the unlock
    expect(log.created).toBe(0);
    expect(host.playing).toBe(false);
    host.setIntensity(1); // remembered for the start
    eng.engine.unlock();
    expect(await host.load()).toBe(true);
    expect(loadTone).toHaveBeenCalledTimes(1);
    expect(log.created).toBe(1);
    expect(host.playing).toBe(true);
    expect(fake.transport.state).toBe('started');
    expect(log.intensity).toEqual([[1, fake.transport.startedAt]]);
    const out = fake.connections.find((c) => c.dst === eng.musicBus)?.src as {
      gain: { value: number };
    };
    expect(out.gain.value).toBeCloseTo(Math.pow(10, -12 / 20), 6);
  });

  it("load() doesn't reach for Tone until the engine is unlocked", async () => {
    const { eng, host, loadTone } = await setup({ unlocked: false });
    const loaded = host.load();
    await new Promise((r) => setTimeout(r, 0));
    expect(loadTone).not.toHaveBeenCalled();
    eng.engine.unlock();
    expect(await loaded).toBe(true);
    expect(loadTone).toHaveBeenCalledTimes(1);
  });

  it('dispose() while waiting for the unlock resolves load() false and never loads Tone', async () => {
    const { eng, host, loadTone } = await setup({ unlocked: false });
    const loaded = host.load();
    host.dispose();
    expect(await loaded).toBe(false);
    eng.engine.unlock();
    expect(loadTone).not.toHaveBeenCalled();
  });

  it('stop() before the start drops the queued song', async () => {
    const { eng, host, song, log } = await setup({ unlocked: false });
    host.play(song);
    host.stop();
    eng.engine.unlock();
    await host.load();
    expect(log.created).toBe(0);
    expect(host.playing).toBe(false);
  });

  it('setLevel ramps the output between full and the song lobby level', async () => {
    const { fake, eng, host, song } = await setup();
    await host.load();
    host.play(song);
    const out = fake.connections.find((c) => c.dst === eng.musicBus)?.src as {
      gain: { value: number; calls: { op: string; value?: number; ramp?: number }[] };
    };
    expect(out.gain.value).toBe(1);
    host.setLevel('lobby');
    expect(out.gain.calls.at(-1)).toEqual({ op: 'ramp', value: Math.pow(10, -12 / 20), ramp: 0.5 });
    host.setLevel('full', 200);
    expect(out.gain.calls.at(-1)).toEqual({ op: 'ramp', value: 1, ramp: 0.2 });
  });

  it('stop(fade) ramps to silence, then leaves no Transport events and disposes the song', async () => {
    const { fake, host, song, log } = await setup();
    await host.load();
    host.play(song);
    fake.advance(fake.transport.startedAt + 0.5);
    host.setIntensity(2); // pending at the next bar; the stop must cancel it
    expect(fake.liveEvents()).toBe(2);
    host.stop(2000);
    expect(host.playing).toBe(false);
    expect(log.disposed).toBe(0);
    fake.advance(fake.now() + 2.01);
    expect(log.disposed).toBe(1);
    expect(fake.transport.state).toBe('stopped');
    expect(fake.liveEvents()).toBe(0);
    expect(fake.counts.scheduled).toBe(fake.counts.cleared);
    expect(fake.pendingTimers()).toBe(0);
    expect(log.intensity.map(([l]) => l)).toEqual([0]);
  });

  it('play() replaces a playing song and a fading one without leaking events', async () => {
    const { fake, host, song, log } = await setup();
    await host.load();
    host.play(song);
    host.play(song);
    expect(log.created).toBe(2);
    expect(log.disposed).toBe(1);
    host.stop(1000);
    host.play(song);
    expect(log.disposed).toBe(2);
    expect(fake.pendingTimers()).toBe(0);
    expect(host.playing).toBe(true);
    expect(fake.liveEvents()).toBe(1);
    host.stop();
    expect(fake.liveEvents()).toBe(0);
    expect(log.created).toBe(log.disposed);
  });

  it('stings play on their own music-bus gain, after stop too, and dispose it after their length', async () => {
    const { fake, eng, host, song, log } = await setup();
    await host.load();
    host.play(song);
    host.stop();
    fake.advance(10);
    host.sting('round');
    host.sting('nope');
    expect(log.stings).toHaveLength(1);
    expect(log.stings[0]?.time).toBe(10);
    const stingOut = log.stings[0]?.ctx.output;
    expect(fake.connections.some((c) => c.src === stingOut && c.dst === eng.musicBus)).toBe(true);
    const gain = fake.gains.find((g) => g === (stingOut as unknown));
    expect(gain?.disposed).toBe(false);
    fake.advance(12.6);
    expect(gain?.disposed).toBe(true);
    expect(fake.liveEvents()).toBe(0);
    expect(fake.pendingTimers()).toBe(0);
  });

  it('load() failure resolves false and everything stays silent', async () => {
    const eng = createFakeEngine();
    eng.engine.unlock();
    const host = createMusicHost(eng.engine, {
      loadTone: () => Promise.reject(new Error('offline')),
    });
    const { song, log } = makeSong();
    expect(await host.load()).toBe(false);
    expect(host.loaded).toBe(false);
    expect(() => {
      host.play(song);
      host.setIntensity(2);
      host.setLevel('lobby');
      host.sting('round');
      host.setLayerMuted('a', true);
      host.stop(500);
      host.dispose();
    }).not.toThrow();
    expect(log.created).toBe(0);
    expect(log.stings).toHaveLength(0);
    expect(host.playing).toBe(false);
  });

  it('a Tone that throws while binding leaves the host silent, not broken', async () => {
    const fake = createFakeTone();
    const eng = createFakeEngine();
    eng.engine.unlock();
    const bad = {
      ...(fake.tone as unknown as Record<string, unknown>),
      setContext: () => {
        throw new Error('no');
      },
    } as unknown as ToneModule;
    const host = createMusicHost(eng.engine, { loadTone: async () => bad });
    const { song, log } = makeSong();
    expect(await host.load()).toBe(false);
    host.play(song);
    expect(log.created).toBe(0);
  });

  it('a song that throws in create() leaves nothing running', async () => {
    const { fake, host } = await setup();
    await host.load();
    const { song } = makeSong({
      create: () => {
        throw new Error('bad song');
      },
    });
    expect(() => host.play(song)).not.toThrow();
    expect(host.playing).toBe(false);
    expect(fake.transport.state).toBe('stopped');
  });

  it('dispose() tears everything down and unsubscribes', async () => {
    const { fake, eng, host, song, log } = await setup();
    await host.load();
    host.play(song);
    host.sting('round');
    host.dispose();
    expect(log.disposed).toBe(1);
    expect(fake.liveEvents()).toBe(0);
    expect(eng.listenerCount()).toBe(0);
    expect(fake.gains.every((g) => g.disposed)).toBe(true);
    host.play(song);
    expect(log.created).toBe(1);
  });
});
