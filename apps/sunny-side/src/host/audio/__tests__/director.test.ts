// Audio director: replays hand-built sim / match event streams against fake engine and music hosts.
import type { Song } from '@pcg/audio-kit';
import { describe, expect, it } from 'vitest';
import { bank } from '../../../audio/sounds';
import { COUNTDOWN_MS, STEP_MS } from '../../match/config';
import type { MatchEvent, MatchPhase, MatchView } from '../../match/types';
import { SIM_CONFIG } from '../../sim/config';
import type { EggState, GhostState, SimEvent, SimSnapshot } from '../../sim/types';
import {
  BOIL_OVER_EGGS,
  BUMP_SPEED,
  COUNTDOWN_DUCK_DB,
  DUCK,
  KO_DELAY_MS,
  SHRINK_WARN_LEAD_MS,
  SLAM_TICK_PITCH,
} from '../cues';
import { createAudioDirector } from '../director';

const song = { id: 'fake', bpm: 120, intensities: 3, lobbyDb: -12 } as unknown as Song;

function setup() {
  const calls: [string, ...unknown[]][] = [];
  const engine = {
    play: (id: string, opts?: unknown) => (calls.push(['play', id, opts]), true),
    duck: (db: number, ms: number) => void calls.push(['duck', db, ms]),
    setPaused: (p: boolean) => void calls.push(['setPaused', p]),
    stopAll: () => void calls.push(['stopAll']),
  };
  const music = {
    play: (_s: Song, o: unknown) => void calls.push(['music.play', o]),
    setIntensity: (n: number) => void calls.push(['music.intensity', n]),
    setLevel: (l: string) => void calls.push(['music.level', l]),
    stop: (ms?: number) => void calls.push(['music.stop', ms]),
    sting: (id: string) => void calls.push(['music.sting', id]),
  };
  const d = createAudioDirector({
    engine,
    music,
    song,
    countdownMs: COUNTDOWN_MS,
    holdMs: SIM_CONFIG.arena.holdMs,
    countdownNominalMs: bank.tuning.countdown.nominalMs,
  });
  let phase: MatchPhase = 'lobby';
  const view = () => ({ phase }) as MatchView;
  const h = {
    d,
    calls,
    plays: (id?: string) =>
      calls.filter((c) => c[0] === 'play' && (!id || c[1] === id)) as [
        'play',
        string,
        Record<string, number>,
      ][],
    ids: () => h.plays().map((c) => c[1]),
    phase(p: MatchPhase) {
      phase = p;
      d.onMatchEvent({ type: 'phase', phase: p }, view());
    },
    match(e: MatchEvent) {
      d.onMatchEvent(e, view());
    },
    /** One fixed step. */
    step(events: SimEvent[] = [], snap: SimSnapshot = snapshot()) {
      d.onSimEvents(events, snap);
    },
    clear: () => (calls.length = 0),
  };
  return h;
}

const egg = (id: string, over: Partial<EggState> = {}): EggState =>
  ({ id, slamCharge: 0, slamMax: false, ...over }) as EggState;
const ghost = (id: string, windup: number): GhostState => ({ id, windup }) as GhostState;
function snapshot(
  eggs: EggState[] = [egg('a'), egg('b'), egg('c')],
  ghosts: GhostState[] = [],
  shrinking = false,
): SimSnapshot {
  return { tick: 0, arena: { radius: 1, startRadius: 1, shrinking }, eggs, ghosts };
}
const collision = (speed: number): SimEvent => ({ type: 'collision', a: 'a', b: 'b', speed });
const out = (id = 'a'): SimEvent => ({ type: 'eliminated', id, by: null, respawnMs: 5000 });

describe('bumps and slams', () => {
  it('scales egg_bump by speed and is silent below the threshold', () => {
    const h = setup();
    h.step([collision(BUMP_SPEED.min - 1)]);
    expect(h.plays()).toHaveLength(0);
    h.step([collision(BUMP_SPEED.min)]);
    h.step([collision((BUMP_SPEED.min + BUMP_SPEED.full) / 2)]);
    h.step([collision(BUMP_SPEED.full * 3)]);
    expect(h.plays('egg_bump').map((c) => c[2].amount)).toEqual([0, 0.5, 1]);
  });

  it('plays slam_release with the charge as amount', () => {
    const h = setup();
    h.step([{ type: 'slam', id: 'a', charge: 0.4, max: false }]);
    expect(h.plays('slam_release')[0]![2]).toEqual({ amount: 0.4 });
  });

  it('ticks on upward crossings only, with rising pitch, and dings once on slamMax', () => {
    const h = setup();
    const at = (c: number, max = false) =>
      h.step([], snapshot([egg('a', { slamCharge: c, slamMax: max })]));
    at(0.1);
    at(0.34); // crosses 0.33
    at(0.5);
    at(0.7); // crosses 0.66
    at(1, true);
    at(1, true); // still max: no second ding
    at(0.2); // release
    at(0.4); // crosses 0.33 again
    expect(h.plays('slam_tick').map((c) => c[2].pitch)).toEqual([
      SLAM_TICK_PITCH[0],
      SLAM_TICK_PITCH[1],
      SLAM_TICK_PITCH[0],
    ]);
    expect(h.plays('slam_max')).toHaveLength(1);
  });
});

describe('ghosts', () => {
  it('plays ghost_windup on the 0 to >0 edge per ghost, spawn and pulse from events', () => {
    const h = setup();
    const w = (a: number, b = 0) => h.step([], snapshot([], [ghost('a', a), ghost('b', b)]));
    w(0);
    w(0.1);
    w(0.5);
    w(0.9, 0.2); // b starts its own wind-up
    w(0);
    w(0.1); // a again
    expect(h.plays('ghost_windup')).toHaveLength(3);
    h.step([
      { type: 'ghostSpawned', id: 'a' },
      { type: 'pulse', id: 'a' },
    ]);
    expect(h.ids().slice(-2)).toEqual(['ghost_spawn', 'ghost_pulse']);
  });
});

describe('ring-outs, scoring and ducking', () => {
  it('picks ring_out before shrinkStart and ring_out_hot after, resetting each countdown', () => {
    const h = setup();
    h.phase('countdown');
    h.step([out('a')]);
    h.step([{ type: 'shrinkStart' }]);
    h.step([out('b')]);
    expect(h.ids().filter((i) => i.startsWith('ring_out'))).toEqual(['ring_out', 'ring_out_hot']);
    h.phase('countdown');
    h.clear();
    h.step([out('c')]);
    expect(h.ids()).toEqual(['ring_out']);
  });

  it('ducks the music on ring-out and on the survivor bonus', () => {
    const h = setup();
    h.step([out()]);
    expect(h.calls.filter((c) => c[0] === 'duck')).toEqual([['duck', DUCK.db, DUCK.ms]]);
    h.clear();
    h.match({ type: 'score', playerId: 'a', delta: 3, reason: 'survivor' });
    expect(h.ids()).toEqual(['score_survivor']);
    expect(h.calls.filter((c) => c[0] === 'duck')).toEqual([['duck', DUCK.db, DUCK.ms]]);
  });

  it('delays the KO chime by KO_DELAY_MS', () => {
    const h = setup();
    h.match({ type: 'score', playerId: 'a', delta: 1, reason: 'knockout' });
    expect(h.plays('score_ko')[0]![2]).toEqual({ delayMs: KO_DELAY_MS });
  });

  it('emoji_pop plays', () => {
    const h = setup();
    h.match({ type: 'emoji', playerId: 'a', i: 0 });
    expect(h.ids()).toEqual(['emoji_pop']);
  });
});

describe('countdown', () => {
  it('stretches the sequence so its boom lands on go, and ducks the music for the countdown', () => {
    const h = setup();
    h.phase('countdown');
    const opts = h.plays('countdown')[0]![2];
    expect(opts.timeScale).toBeCloseTo(COUNTDOWN_MS / bank.tuning.countdown.nominalMs);
    const boom = bank.sounds.countdown;
    expect('sequence' in boom).toBe(true);
    // burner_ignite's boom lands 50 ms after its step; the step is 50 ms before nominal end.
    expect(bank.tuning.countdown.nominalMs * opts.timeScale).toBe(COUNTDOWN_MS);
    expect(h.calls).toContainEqual(['duck', COUNTDOWN_DUCK_DB, COUNTDOWN_MS]);
    h.phase('playing');
    expect(h.plays('burner_ignite')).toHaveLength(0); // part of the sequence, never separate
  });

  it('scales with a different countdown length', () => {
    const calls: unknown[] = [];
    const d = createAudioDirector({
      engine: { play: (_i, o) => (calls.push(o), true), duck() {}, setPaused() {}, stopAll() {} },
      music: { play() {}, setIntensity() {}, setLevel() {}, stop() {}, sting() {} },
      song,
      countdownMs: 1500,
      holdMs: 10_000,
      countdownNominalMs: 3000,
    });
    d.onMatchEvent({ type: 'phase', phase: 'countdown' }, { phase: 'countdown' } as MatchView);
    expect(calls).toEqual([{ timeScale: 0.5 }]);
  });
});

describe('shrink warning', () => {
  it('fires once when play time reaches holdMs minus the lead, counted in fixed steps', () => {
    const h = setup();
    h.phase('countdown');
    const warnStep = Math.ceil((SIM_CONFIG.arena.holdMs - SHRINK_WARN_LEAD_MS) / STEP_MS);
    for (let i = 1; i < warnStep; i++) h.step();
    expect(h.plays('shrink_warn')).toHaveLength(0);
    h.step();
    expect(h.plays('shrink_warn')).toHaveLength(1);
    for (let i = 0; i < 600; i++) h.step();
    expect(h.plays('shrink_warn')).toHaveLength(1);
    h.phase('countdown'); // next round re-arms
    for (let i = 0; i < warnStep; i++) h.step();
    expect(h.plays('shrink_warn')).toHaveLength(2);
  });
});

describe('music', () => {
  it('lobby and rules: quiet layer 0 once; countdown goes full; results and matchEnd sting', () => {
    const h = setup();
    h.d.startMusic({ phase: 'lobby' } as MatchView);
    h.phase('rules');
    expect(h.calls.filter((c) => c[0] === 'music.play')).toEqual([
      ['music.play', { intensity: 0, level: 'lobby' }],
    ]);
    h.clear();
    h.phase('countdown');
    expect(h.calls).toContainEqual(['music.level', 'full']);
    expect(h.calls).toContainEqual(['music.intensity', 0]);
    h.clear();
    h.phase('results');
    expect(h.calls).toEqual([
      ['music.stop', 2000],
      ['music.sting', 'round'],
    ]);
    h.clear();
    h.phase('countdown'); // next round after results: the song starts again at full level
    expect(h.calls[0]).toEqual(['music.play', { intensity: 0, level: 'full' }]);
    h.phase('matchEnd');
    expect(h.calls.at(-1)).toEqual(['music.sting', 'match']);
    h.clear();
    h.phase('lobby');
    expect(h.calls).toEqual([['music.play', { intensity: 0, level: 'lobby' }]]);
  });

  it('steps intensity up: shrinkStart 1, then few eggs or the end of the shrink 2', () => {
    const h = setup();
    h.phase('countdown');
    h.clear();
    h.step([{ type: 'shrinkStart' }]);
    h.step([], snapshot([egg('a'), egg('b'), egg('c')], [], true));
    expect(h.calls.filter((c) => c[0] === 'music.intensity')).toEqual([['music.intensity', 1]]);
    // A ring-out leaves BOIL_OVER_EGGS on the pan.
    const left = Array.from({ length: BOIL_OVER_EGGS }, (_, i) => egg(`e${i}`));
    h.step([out('x')], snapshot(left, [], true));
    expect(h.calls.filter((c) => c[0] === 'music.intensity').at(-1)).toEqual([
      'music.intensity',
      2,
    ]);
    h.clear();
    h.step([], snapshot(left, [], true)); // already 2: no repeat
    expect(h.calls.filter((c) => c[0] === 'music.intensity')).toHaveLength(0);
  });

  it('boils over when the shrink finishes, not at the start of a two-player round', () => {
    const h = setup();
    h.phase('countdown');
    h.clear();
    h.step([], snapshot([egg('a'), egg('b')])); // 2 players, nobody out yet
    h.step([{ type: 'shrinkStart' }], snapshot([egg('a'), egg('b')], [], true));
    h.step([], snapshot([egg('a'), egg('b')], [], false)); // shrinking true → false
    expect(h.calls.filter((c) => c[0] === 'music.intensity')).toEqual([
      ['music.intensity', 1],
      ['music.intensity', 2],
    ]);
  });
});

describe('lobby sounds', () => {
  it('plays join and ready (turning true) only in the lobby', () => {
    const h = setup();
    h.match({ type: 'joined', playerId: 'a' });
    h.match({ type: 'ready', playerId: 'a', ready: true });
    h.match({ type: 'ready', playerId: 'a', ready: false });
    expect(h.ids()).toEqual(['player_join', 'ready']);
    h.clear();
    h.phase('results');
    h.clear();
    h.match({ type: 'joined', playerId: 'b' });
    h.match({ type: 'ready', playerId: 'b', ready: true });
    expect(h.ids()).toEqual([]);
  });
});

describe('pause', () => {
  it('plays nothing while paused and tells the engine', () => {
    const h = setup();
    h.d.setPaused(true);
    h.step([collision(900), out()]);
    h.match({ type: 'emoji', playerId: 'a', i: 0 });
    h.match({ type: 'score', playerId: 'a', delta: 3, reason: 'survivor' });
    h.phase('countdown');
    expect(h.plays()).toHaveLength(0);
    expect(h.calls.filter((c) => c[0] === 'duck')).toHaveLength(0);
    expect(h.calls).toContainEqual(['setPaused', true]);
    h.d.setPaused(false);
    h.step([collision(900)]);
    expect(h.ids()).toEqual(['egg_bump']);
  });
});
