// Engine tests on a fake AudioContext (BUILD_PLAN CTM14 acceptance).
import { describe, expect, it, vi } from 'vitest';
import { CUES, MIX, MONKEY_CUES, MUSIC_BPM } from '../../../content/cues';
import { bindMonkeySfx, createMonkeySfx, monkeyCueFor } from '../../../controller/monkey/sfx';
import type { CueName, MusicState } from '../../sfx';
import { createEngine, type AudioCtxLike, type EngineOptions, type MusicBackend } from '../engine';

const ALL_CUES = Object.keys(CUES) as CueName[];

function fake() {
  const gains: { gain: ReturnType<typeof param> }[] = [];
  function param() {
    return {
      value: 1,
      setValueAtTime: vi.fn(),
      cancelScheduledValues: vi.fn(),
      linearRampToValueAtTime: vi.fn(),
    };
  }
  const sources: { start: ReturnType<typeof vi.fn> }[] = [];
  const ctx = {
    currentTime: 10,
    sampleRate: 44100,
    state: 'running',
    destination: {},
    resume: vi.fn(() => Promise.resolve()),
    createGain: () => {
      const g = { gain: param(), connect: vi.fn() };
      gains.push(g);
      return g;
    },
    createBuffer: () => ({ getChannelData: () => new Float32Array(64) }),
    createBufferSource: () => {
      const s = { buffer: null, connect: vi.fn(), start: vi.fn() };
      sources.push(s);
      return s;
    },
  };
  return { ctx: ctx as unknown as AudioCtxLike, gains, sources, resume: ctx.resume };
}

function make(extra: Partial<EngineOptions> = {}, music?: MusicBackend) {
  const f = fake();
  const engine = createEngine({
    cues: CUES,
    createContext: () => f.ctx,
    nav: {},
    loadZzfx: () => Promise.resolve({ build: () => [0, 0.1, 0], sampleRate: 44100 }),
    ...(music ? { loadMusic: () => Promise.resolve(music) } : {}),
    music: MIX.music,
    ...extra,
  });
  return { f, engine };
}

describe('engine', () => {
  it('a cue before unlock is a silent no-op', () => {
    const { f, engine } = make();
    for (const c of ALL_CUES) engine.cue(c);
    engine.music('chase');
    expect(f.sources).toHaveLength(0);
    expect(engine.unlocked).toBe(false);
  });

  it('after unlock every cue plays once the ZzFX chunk is in', async () => {
    const { f, engine } = make();
    engine.unlock();
    engine.unlock();
    expect(engine.unlocked).toBe(true);
    expect(f.resume).toHaveBeenCalledTimes(1);
    await engine.ready();
    for (const c of ALL_CUES) engine.cue(c);
    expect(f.sources).toHaveLength(ALL_CUES.length);
    expect(f.sources.every((s) => s.start.mock.calls.length === 1)).toBe(true);
  });

  it('sets the audio session to playback where present', () => {
    const nav = { audioSession: { type: 'auto' } };
    const { engine } = make({ nav });
    engine.unlock();
    expect(nav.audioSession.type).toBe('playback');
  });

  it('every CueName has an entry with a sound', () => {
    const names: Record<CueName, true> = {
      keySwipe: true,
      keyJingle: true,
      goSting: true,
      footstep: true,
      netWhoosh: true,
      thwomp: true,
      diveThud: true,
      caughtSting: true,
      alarmBell: true,
      timeUpSting: true,
      resultsPop: true,
      uiClick: true,
      hatShove: true,
      hatsUp: true,
      slideWhoosh: true,
      slideLand: true,
    };
    for (const n of Object.keys(names) as CueName[]) {
      expect(CUES[n], n).toBeDefined();
      expect(CUES[n].zzfx?.length || CUES[n].sample, n).toBeTruthy();
    }
    expect(Object.keys(CUES).sort()).toEqual(Object.keys(names).sort());
  });

  it('ducks the music gain under THWOMP and restores it', async () => {
    const { f, engine } = make();
    engine.unlock();
    await engine.ready();
    // gains: master, sfx, music (created in that order)
    const musicGain = f.gains[2]!.gain;
    engine.cue('thwomp');
    const ramps = musicGain.linearRampToValueAtTime.mock.calls as [number, number][];
    expect(ramps[0]![0]).toBeCloseTo(MIX.music * 0.3);
    expect(ramps.at(-1)![0]).toBe(MIX.music);
    expect(ramps.at(-1)![1]).toBeGreaterThan(ramps[0]![1]);
    musicGain.linearRampToValueAtTime.mockClear();
    engine.cue('uiClick');
    expect(musicGain.linearRampToValueAtTime).not.toHaveBeenCalled();
  });

  it('music states reach the backend, also those asked before it loaded', async () => {
    const set = vi.fn();
    const { engine } = make({}, { set });
    engine.unlock();
    engine.music('chase');
    await engine.ready();
    expect(set).toHaveBeenLastCalledWith('chase');
    engine.music('chaseFast');
    engine.music('chaseFaster');
    expect(set.mock.calls.map((c) => c[0])).toEqual(['chase', 'chaseFast', 'chaseFaster']);
  });

  it('tempo steps up at the 60 s and 30 s states', () => {
    const order: MusicState[] = ['chase', 'chaseFast', 'chaseFaster'];
    const bpms = order.map((s) => MUSIC_BPM[s as keyof typeof MUSIC_BPM]);
    expect(bpms[1]!).toBeGreaterThan(bpms[0]!);
    expect(bpms[2]!).toBeGreaterThan(bpms[1]!);
  });
});

describe('monkey phone sfx', () => {
  it('plays only slide, catch and time up', async () => {
    const f = fake();
    const engine = createEngine({
      cues: CUES,
      allow: MONKEY_CUES,
      createContext: () => f.ctx,
      nav: {},
      loadZzfx: () => Promise.resolve({ build: () => [0, 0.1], sampleRate: 44100 }),
    });
    engine.unlock();
    await engine.ready();
    for (const c of ALL_CUES) engine.cue(c);
    expect(engine.played.slice().sort()).toEqual([...MONKEY_CUES].sort());
  });

  it('maps the catch and time-up screens to cues and is silent before unlock', () => {
    expect(monkeyCueFor({ t: 'screen', screen: { kind: 'caught' } })).toBe('thwomp');
    expect(monkeyCueFor({ t: 'screen', screen: { kind: 'timeUp' } })).toBe('timeUpSting');
    expect(monkeyCueFor({ t: 'screen', screen: { kind: 'lobby' } })).toBeNull();
    expect(monkeyCueFor(null)).toBeNull();
    const sfx = createMonkeySfx();
    const cue = vi.spyOn(sfx, 'cue');
    let cb: (d: unknown) => void = () => {};
    bindMonkeySfx(sfx, (c) => ((cb = c), () => {}));
    cb({ t: 'screen', screen: { kind: 'caught' } });
    expect(cue).toHaveBeenCalledWith('thwomp');
    expect(sfx.unlocked).toBe(false);
  });
});
