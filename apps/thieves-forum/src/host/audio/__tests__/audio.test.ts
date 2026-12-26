// Forum audio wiring (SPEC §6.11, §6.20, §12.8, §12.9): cue table, cue moments, one-shot scheduler, music
// director, ducking, and silence before the first gesture. Fakes only; no Web Audio.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AudioEngine, MusicHost, Song } from '@pcg/audio-kit';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bank } from '../../../audio/sounds';
import { forumLobby, forumPodium, forumRound } from '../../../audio/music';
import { seeded } from '../../../audio/music/dsp';
import { balance } from '../../../content/balance';
import { SFX_CUES } from '../../../shared/sfx';
import type { TvEvent } from '../../sim/snapshot';
import type { TvPodiumRow, TvView } from '../../ui/types';
import { createOneShots, ONE_SHOTS, PAN_RANGE } from '../ambience';
import { cuesBetween, cuesFor } from '../cues';
import { createDirector, FADE_MS, SCENES, type TvPhase } from '../director';
import { createSfx, CUES, installUnlock } from '../sfx';

const PHASES = Object.keys(SCENES) as TvPhase[];
const podium = (step: number, rows: TvPodiumRow[] = []): TvView => ({
  phase: 'podium',
  rows,
  feedbackUrl: 'x',
  step,
});

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

/** Just enough AudioContext for the kit's engine; records each source's start time. */
function fakeContext() {
  const starts: number[] = [];
  const duckTo: number[] = [];
  const param = (v = 0) => ({
    value: v,
    setValueAtTime() {},
    linearRampToValueAtTime: (x: number) => void duckTo.push(x),
    cancelScheduledValues() {},
  });
  const node = () => ({ connect() {}, disconnect() {}, gain: param(1), pan: param() });
  const ctx = {
    currentTime: 0,
    state: 'suspended',
    sampleRate: 44100,
    destination: node(),
    onstatechange: null,
    createGain: node,
    createStereoPanner: node,
    createDynamicsCompressor: () => ({
      ...node(),
      threshold: param(),
      knee: param(),
      ratio: param(),
      attack: param(),
      release: param(),
    }),
    createBuffer: (_c: number, length: number, rate: number) => ({
      duration: length / rate,
      getChannelData: () => new Float32Array(length),
    }),
    createBufferSource: () => ({
      ...node(),
      playbackRate: param(1),
      buffer: null,
      onended: null,
      start: (t = 0) => void starts.push(t),
      stop() {},
    }),
    resume() {
      ctx.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      ctx.state = 'suspended';
      return Promise.resolve();
    },
    close: () => Promise.resolve(),
  };
  return { ctx: ctx as unknown as AudioContext, starts, duckTo };
}

function setup() {
  const fake = fakeContext();
  const createContext = vi.fn(() => fake.ctx);
  const loadTone = vi.fn(() => Promise.reject(new Error('offline')));
  const sfx = createSfx({ createContext, loadTone, storage: null, rng: seeded(5) });
  return { ...fake, sfx, createContext, loadTone };
}

describe('cues', () => {
  it('every cue maps to its own bank cue with tuning', () => {
    expect(Object.keys(CUES).sort()).toEqual([...SFX_CUES].sort());
    for (const { id } of Object.values(CUES)) {
      expect(bank.sounds).toHaveProperty(id);
      expect(bank.tuning).toHaveProperty(id);
    }
    // Every tuned id is a cue or a market one-shot: nothing else can be played.
    const known = [...Object.values(CUES).map((c) => c.id), ...ONE_SHOTS].sort();
    expect(Object.keys(bank.tuning).sort()).toEqual(known);
  });

  it('no cue suggests a grab, a pickpocket or a tip payout', () => {
    for (const cue of SFX_CUES) expect(cue).not.toMatch(/grab|steal|pocket|loot|payout|tip/i);
  });

  it('the whistle follows a shout by 150 ms; a catch ducks and a coin toss does not', () => {
    const shout = cuesFor({ ch: 'tv', e: 'shout', by: 1, at: 2 } as unknown as TvEvent);
    expect(shout.map((c) => [c.cue, c.delayMs ?? 0])).toEqual([
      ['thiefShout', 0],
      ['guardWhistle', 150],
    ]);
    const caught = cuesFor({ ch: 'tv', e: 'caught', thief: 1, to: 2, coins: 3 } as TvEvent);
    expect(caught).toEqual([{ cue: 'coinClink', at: 2, duck: true }]);
    const toss = cuesFor({ ch: 'tv', e: 'coinToss', by: 1, coin: 1 } as unknown as TvEvent);
    expect(toss).toEqual([{ cue: 'coinClink', at: 1 }]);
  });

  it('first place plays one fanfare', () => {
    const views = [podium(0), podium(1), podium(2), podium(3), podium(3), podium(3)];
    let prev: TvView | null = { phase: 'transition', round: 3, rounds: 3 };
    const heard = views.flatMap((v) => {
      const cues = cuesBetween(prev, v);
      prev = v;
      return cues;
    });
    expect(heard).toEqual(['fanfare']);
  });
});

describe('one-shots', () => {
  it('leave 2–6 s gaps and never repeat at once, over 500 draws', () => {
    expect(balance.ambience.oneShotMs).toEqual([2000, 6000]);
    const played: { id: string; at: number; pan: number; pitch: number; volume: number }[] = [];
    const shots = createOneShots({
      play: (id, o) =>
        void played.push({
          id,
          at: Date.now(),
          pan: o.pan!,
          pitch: o.pitch!,
          volume: o.volume!,
        }),
      gapMs: balance.ambience.oneShotMs,
      rng: seeded(11),
    });
    shots.setOn(true);
    shots.setOn(true); // no second schedule
    while (played.length < 500) vi.advanceTimersToNextTimer();
    for (let i = 1; i < played.length; i++) {
      const gap = played[i]!.at - played[i - 1]!.at;
      expect(gap).toBeGreaterThanOrEqual(1999); // fake timers round down
      expect(gap).toBeLessThanOrEqual(6000);
      expect(played[i]!.id).not.toBe(played[i - 1]!.id);
    }
    expect(new Set(played.map((p) => p.id)).size).toBe(ONE_SHOTS.length);
    for (const p of played) {
      expect(Math.abs(p.pan)).toBeLessThanOrEqual(PAN_RANGE);
      expect(Math.abs(p.pitch - 1)).toBeLessThan(0.1);
      expect(p.volume).toBeLessThanOrEqual(1);
    }
    expect(Math.min(...played.map((p) => p.pan))).toBeLessThan(-0.6);
    expect(Math.max(...played.map((p) => p.pan))).toBeGreaterThan(0.6);
  });

  it('stop when off or paused, and carry on after', () => {
    const play = vi.fn();
    const shots = createOneShots({ play, gapMs: [2000, 6000], rng: seeded(2) });
    vi.advanceTimersByTime(60_000);
    expect(play).not.toHaveBeenCalled();
    shots.setOn(true);
    shots.setPaused(true);
    vi.advanceTimersByTime(60_000);
    expect(play).not.toHaveBeenCalled();
    shots.setPaused(false);
    vi.advanceTimersByTime(6000);
    expect(play).toHaveBeenCalled();
    shots.setOn(false);
    play.mockClear();
    vi.advanceTimersByTime(60_000);
    expect(play).not.toHaveBeenCalled();
  });
});

describe('director', () => {
  const make = () => {
    const log: unknown[][] = [];
    const music = {
      play: (s: Song, o: unknown) => void log.push(['play', s.id, o]),
      stop: (ms?: number) => void log.push(['stop', ms]),
      setIntensity: (n: number) => void log.push(['intensity', n]),
      setLevel: (l: string) => void log.push(['level', l]),
    };
    const setOn = vi.fn();
    return { log, setOn, director: createDirector({ music, oneShots: { setOn } }) };
  };
  const SONG: Record<TvPhase, Song | null> = {
    lobby: forumLobby,
    rules: forumLobby,
    roundStart: forumRound,
    play: forumRound,
    handsUp: forumRound,
    reveal: null,
    transition: null,
    podium: forumPodium,
  };

  it.each(PHASES)('%s has its §11 song, level and one-shots', (phase) => {
    const { log, setOn, director } = make();
    director.show(phase);
    const song = SONG[phase];
    const level = phase === 'rules' ? 'lobby' : 'full';
    expect(log).toEqual(song ? [['play', song.id, { intensity: 0, level }]] : []);
    const round = ['roundStart', 'play', 'handsUp'].includes(phase);
    expect(setOn.mock.calls).toEqual(round ? [[true]] : []);
  });

  it('the crowd and one-shots are off in the reveal and on the podium', () => {
    const { director, setOn } = make();
    director.show('play');
    director.show('reveal');
    expect(setOn).toHaveBeenLastCalledWith(false);
    for (const p of ['reveal', 'transition', 'podium'] as const) {
      expect(SCENES[p].oneShots).toBe(false);
      expect(SCENES[p].song).not.toBe(forumLobby);
      expect(SCENES[p].song).not.toBe(forumRound);
    }
  });

  it('fades before each change, over a whole match', () => {
    const { log, director } = make();
    const play = (id: string, intensity = 0) => ['play', id, { intensity, level: 'full' }];
    const go = (phase: TvPhase, first = false) => {
      log.length = 0;
      director.show(phase, first);
      director.show(phase, first); // the TV renders at 10 Hz: repeats do nothing
      const now = [...log];
      log.length = 0;
      vi.advanceTimersByTime(FADE_MS - 1);
      expect(log).toEqual([]);
      vi.advanceTimersByTime(5000);
      return [now, [...log]];
    };
    const stop = ['stop', FADE_MS];
    expect(go('lobby')).toEqual([[play('forum-lobby')], []]);
    expect(go('rules')).toEqual([[['level', 'lobby']], []]);
    expect(go('roundStart')).toEqual([[stop], [play('forum-round')]]);
    expect(go('play')).toEqual([[], []]);
    expect(go('handsUp')).toEqual([[], []]);
    expect(go('reveal')).toEqual([[stop], []]);
    expect(go('transition')).toEqual([[], []]);
    expect(go('podium')).toEqual([[play('forum-podium')], []]);
    expect(go('podium', true)).toEqual([[['intensity', 1]], []]);
    expect(go('lobby')).toEqual([[stop], [play('forum-lobby')]]);
  });

  it('drops a change the phase has moved on from', () => {
    const { log, director } = make();
    director.show('lobby');
    director.show('play'); // fading the lobby out
    vi.advanceTimersByTime(300);
    director.show('reveal'); // before the round song could start
    vi.advanceTimersByTime(5000);
    expect(log.map((l) => l[0])).toEqual(['play', 'stop']);
    // And when the phase moves on to another song, only that one plays.
    director.show('lobby');
    director.show('play');
    vi.advanceTimersByTime(300);
    director.show('podium', true);
    vi.advanceTimersByTime(5000);
    expect(log.at(-1)).toEqual(['play', 'forum-podium', { intensity: 1, level: 'full' }]);
    expect(log.filter((l) => l[1] === 'forum-round')).toEqual([]);
  });

  it("the round song's only input is the TV phase", () => {
    // Nothing during a round reaches the music: same phase, no calls, whatever else is passed.
    const { log, director } = make();
    director.show('play');
    log.length = 0;
    for (let i = 0; i < 50; i++) director.show(i % 2 ? 'play' : 'handsUp', i % 3 === 0);
    vi.advanceTimersByTime(60_000);
    expect(log).toEqual([]);
    expect(createDirector.length).toBe(1);
    // And its files know nothing of the sim.
    const src = (f: string) => readFileSync(join(import.meta.dirname, '..', f), 'utf8');
    expect(src('director.ts')).not.toMatch(/from '[^']*(sim|match|net|game)[/']/);
    expect(src('../../audio/music/forumRound.ts')).not.toMatch(/from '[^']*(host|content)/);
  });
});

describe('createSfx', () => {
  const recent = (sfx: ReturnType<typeof createSfx>) => sfx.state().recent;

  it('is a silent no-op before the first gesture, and makes no context', () => {
    const { sfx, createContext, loadTone, starts } = setup();
    sfx.show({ phase: 'play', round: 1, rounds: 3, timeLeftMs: 1, code: null });
    for (const cue of SFX_CUES) expect(() => sfx.play(cue, { pan: 1 })).not.toThrow();
    vi.advanceTimersByTime(30_000);
    expect(createContext).not.toHaveBeenCalled();
    expect(loadTone).not.toHaveBeenCalled();
    expect(starts).toEqual([]);
    expect(sfx.state()).toEqual({
      unlocked: false,
      song: null,
      intensity: 0,
      paused: false,
      recent: [],
    });
  });

  it('plays effects after the unlock even when Tone.js fails to load', async () => {
    const { sfx, starts, loadTone } = setup();
    sfx.show({ phase: 'play', round: 1, rounds: 3, timeLeftMs: 1, code: null });
    sfx.unlock();
    await vi.advanceTimersByTimeAsync(0);
    expect(loadTone).toHaveBeenCalledTimes(1);
    expect(sfx.unlocked).toBe(true);
    sfx.play('roundBell');
    expect(starts.length).toBeGreaterThan(0);
    expect(recent(sfx)).toEqual([{ id: 'round_bell', ducked: false }]);
    // The one-shots run too.
    vi.advanceTimersByTime(6000);
    expect(recent(sfx).some((r) => r.id.startsWith('amb_'))).toBe(true);
  });

  it('ducks by 8 dB under the shout, whistle, stocks, catches and fanfare, and nothing else', async () => {
    for (const cue of SFX_CUES) {
      const { sfx, duckTo } = setup();
      sfx.unlock();
      await vi.advanceTimersByTimeAsync(0);
      sfx.play(cue);
      const ducks = ['thiefShout', 'guardWhistle', 'stocksClank', 'fanfare'].includes(cue);
      expect(recent(sfx)[0]?.ducked, cue).toBe(ducks);
      if (ducks) expect(Math.min(...duckTo), cue).toBeCloseTo(10 ** (-8 / 20), 3);
      else expect(duckTo, cue).toEqual([]);
    }
    const { sfx } = setup();
    sfx.unlock();
    await vi.advanceTimersByTimeAsync(0);
    sfx.play('coinClink', { duck: true });
    expect(recent(sfx)).toEqual([{ id: 'coin_clink', ducked: true }]);
  });

  it('a hidden tab plays nothing; the whistle waits its delay', async () => {
    const { sfx, starts } = setup();
    sfx.unlock();
    await vi.advanceTimersByTimeAsync(0);
    sfx.play('guardWhistle', { delayMs: 150 });
    expect(Math.min(...starts)).toBeCloseTo(0.15, 3);
    sfx.setPaused(true);
    sfx.play('roundBell');
    expect(recent(sfx).map((r) => r.id)).toEqual(['guard_whistle']);
    expect(sfx.state().paused).toBe(true);
    sfx.setPaused(false);
    await vi.advanceTimersByTimeAsync(0);
    sfx.play('roundBell');
    expect(recent(sfx).map((r) => r.id)).toEqual(['guard_whistle', 'round_bell']);
  });
});

describe('a broken engine and music host (TF19-fix-1)', () => {
  /** Every method throws, and so does reading `unlocked`. */
  const broken = <T extends object>(calls: string[]) =>
    new Proxy({} as T, {
      get: (_t, name) => {
        if (name === 'unlocked') throw new Error('unlocked');
        return () => {
          calls.push(String(name));
          throw new Error(String(name));
        };
      },
    });
  const VIEWS = [
    { phase: 'lobby' },
    { phase: 'rules' },
    { phase: 'roundStart' },
    { phase: 'play' },
    { phase: 'handsUp' },
    { phase: 'reveal' },
    { phase: 'transition' },
    { phase: 'podium', step: 0 },
    { phase: 'podium', step: 3 },
  ] as TvView[];

  afterEach(() => void vi.restoreAllMocks());

  it('never throws into the host, keeps going, and logs each kind once', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const engineCalls: string[] = [];
    const musicCalls: string[] = [];
    const sfx = createSfx({
      engine: broken<AudioEngine>(engineCalls),
      music: broken<MusicHost>(musicCalls),
    });
    installUnlock({ addEventListener: (_t, fn) => fn(), removeEventListener() {} }, sfx);
    expect(sfx.unlocked).toBe(false);
    for (let match = 0; match < 3; match++)
      for (const view of VIEWS) {
        sfx.show(view);
        for (const cue of SFX_CUES) sfx.play(cue, { pan: 0.5, duck: true });
        sfx.setPaused(true);
        sfx.setPaused(false);
        // The fades and the one-shots run on timers: those can't throw either.
        vi.advanceTimersByTime(10_000);
      }
    // It went on trying: a song for every change of scene, a cue every time.
    expect(musicCalls.filter((c) => c === 'play').length).toBe(9);
    expect(engineCalls.filter((c) => c === 'play').length).toBeGreaterThan(
      3 * VIEWS.length * SFX_CUES.length,
    );
    const kinds = log.mock.calls.map(([text]) => String(text));
    expect(new Set(kinds).size).toBe(kinds.length);
    expect(kinds.map((k) => /\((.*)\)/.exec(k)?.[1]).sort()).toEqual([
      'music intensity',
      'music level',
      'music play',
      'music stop',
      'pause',
      'play',
      'unlock',
      'unlocked',
    ]);
  });

  it('a duck that throws still leaves its sound played', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const engine = {
      play: () => true,
      duck: () => {
        throw new Error('duck');
      },
      unlocked: true,
      paused: false,
    } as unknown as AudioEngine;
    const music = {
      stop() {},
      setIntensity() {},
      setLevel() {},
      play() {},
    } as unknown as MusicHost;
    const sfx = createSfx({ engine, music });
    sfx.play('thiefShout');
    sfx.play('thiefShout');
    expect(sfx.state().recent.map((r) => r.id)).toEqual(['thief_shout', 'thief_shout']);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('says so when a song fails to build, which the music host keeps to itself', () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const play = vi.fn((song: Song) => {
      try {
        song.create({} as Parameters<Song['create']>[0]); // no Tone in it: throws
      } catch {
        // as the kit's host does
      }
    });
    const music = {
      stop() {},
      setIntensity() {},
      setLevel() {},
      play,
    } as unknown as MusicHost;
    const sfx = createSfx({ engine: { play: () => false } as unknown as AudioEngine, music });
    for (const phase of ['play', 'reveal', 'play'] as const) {
      sfx.show({ phase } as TvView);
      vi.advanceTimersByTime(5000);
    }
    expect(play).toHaveBeenCalledTimes(2);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log.mock.calls[0]![0]).toContain('song forum-round');
  });
});

describe('installUnlock', () => {
  it('unlocks on a gesture, tries again if refused, and then stops listening', () => {
    const handlers = new Map<string, () => void>();
    const target = {
      addEventListener: (t: string, fn: () => void) => void handlers.set(t, fn),
      removeEventListener: (t: string) => void handlers.delete(t),
    };
    const sfx = { unlocked: false, unlock: vi.fn() };
    installUnlock(target, sfx);
    handlers.get('pointerdown')!();
    handlers.get('click')!();
    expect(sfx.unlock).toHaveBeenCalledTimes(2);
    sfx.unlocked = true;
    handlers.get('keydown')!();
    expect(sfx.unlock).toHaveBeenCalledTimes(2);
    expect(handlers.size).toBe(0);
  });
});
