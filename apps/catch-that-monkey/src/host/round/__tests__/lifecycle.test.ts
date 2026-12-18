// Lifecycle (SPEC §6.3, §6.14, §12.3; BUILD_PLAN CTM11): room full, late joins, keeper disconnects
// and rejoins by player key, the monkey pause (relay `left` or a stall), resume and call-off, Leave
// game, the hidden host tab, and the rotation history dropping leavers. One test per rule.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { CTM_PROTOCOL, MAX_PLAYERS } from '../../../shared/messages';
import { PHASE_MS } from '../config';
import { driver, ofType } from './helpers';

/** p1..p3 ready, p1 picked as the monkey (scripted), into the chase. */
function chase(monkey = 'p1', n = 3) {
  const d = driver({ monkeys: [monkey] });
  d.lobby(n);
  d.start();
  d.toChase();
  return d;
}

const keepersOf = (d: ReturnType<typeof driver>) => d.state.round!.keepers;

describe('room full (SPEC §6.14, decision #41)', () => {
  it(`a phone past ${MAX_PLAYERS} players gets "Room full" and no seat`, () => {
    const d = driver();
    d.lobby(MAX_PLAYERS);
    const out = d.join('p6');
    expect(d.state.players).toHaveLength(MAX_PLAYERS);
    expect(ofType(out, 'screen')).toContainEqual({
      type: 'screen',
      to: 'p6',
      screen: { kind: 'roomFull', max: MAX_PLAYERS },
    });
    expect(d.room.screenFor('p6')).toEqual({ kind: 'roomFull', max: MAX_PLAYERS });
  });

  it('at the cap, a seat held by someone gone (outside a round) goes to the joiner', () => {
    const d = driver();
    d.lobby(MAX_PLAYERS);
    d.peer('left', 'p2');
    d.join('p6');
    expect(d.state.players.map((p) => p.id)).toEqual(['p1', 'p3', 'p4', 'p5', 'p6']);
  });
});

describe('late joins (SPEC §6.14, decision #50)', () => {
  it('a joiner mid-round waits, then is in the lobby and the next count', () => {
    const d = chase();
    d.join('p4');
    expect(d.room.screenFor('p4')).toEqual({ kind: 'waiting' });
    d.ev({ type: 'timeUp', tick: 6000 });
    expect(d.room.screenFor('p4')).toEqual({ kind: 'waiting' }); // ending
    d.timer('ending');
    expect(d.room.screenFor('p4')).toEqual({ kind: 'waiting' }); // results
    expect(d.state.lastRecord!.stats.p4).toBeUndefined();
    d.timer('results');
    expect(d.state.phase).toBe('lobby');
    expect(d.room.screenFor('p4')).toMatchObject({ kind: 'lobby' });
    d.msg('p4', { t: 'ready', ready: true });
    d.start();
    expect(d.state.round!.keepers).toHaveLength(3);
  });
});

describe('keeper disconnect (SPEC §6.14)', () => {
  it('the body goes idle and still plays; the same id back takes control', () => {
    const d = chase();
    const k = keepersOf(d)[0]!;
    d.peer('left', k);
    expect(d.state.phase).toBe('chase');
    expect(d.state.round!.sources!.keepers[0]).toBe('idle');
    d.peer('rejoined', k);
    expect(d.state.round!.sources!.keepers[0]).toBe('human');
  });

  it('a keeper rejoining under a new relay id (same key) gets its body back', () => {
    const d = chase();
    d.peer('left', 'p2');
    const out = d.room.dispatch({
      type: 'peer',
      event: 'joined',
      playerId: 'p9',
      playerKey: 'k-p2',
    });
    expect(ofType(out, 'rekey')).toEqual([{ type: 'rekey', from: 'p2', to: 'p9' }]);
    d.msg('p9', { t: 'join', name: 'p2', v: CTM_PROTOCOL });
    expect(keepersOf(d)).toContain('p9');
    expect(keepersOf(d)).not.toContain('p2');
    expect(d.state.round!.sources!.keepers[keepersOf(d).indexOf('p9')]).toBe('human');
    expect(d.room.screenFor('p9')).toMatchObject({ kind: 'keeper' });
    expect(d.state.players).toHaveLength(3);
  });

  it('a keeper still gone at the round end leaves the next count', () => {
    const d = chase('p1', 4);
    d.peer('left', 'p4');
    d.ev({ type: 'timeUp', tick: 6000 });
    d.timer('ending');
    d.timer('results');
    expect(d.state.players.map((p) => p.id)).toEqual(['p1', 'p2', 'p3']);
  });
});

describe('monkey pause (SPEC §6.14, decision #46; BUILD_PLAN §8)', () => {
  it('a relay drop pauses: sim stopped, keepers and TV wait, the monkey keeps its view', () => {
    const d = chase();
    const out = d.peer('left', 'p1');
    expect(d.state.phase).toBe('paused');
    expect(ofType(out, 'simRunning')).toEqual([{ type: 'simRunning', running: false }]);
    expect(ofType(out, 'startTimer')).toContainEqual({
      type: 'startTimer',
      timer: 'pause',
      ms: PHASE_MS.monkeyWindow,
    });
    expect(d.room.tvView()).toMatchObject({ kind: 'paused', endsInMs: PHASE_MS.monkeyWindow });
    expect(d.room.screenFor('p2')).toMatchObject({ kind: 'paused' });
    expect(d.room.screenFor('p1')).toEqual({ kind: 'monkey' });
  });

  it('the monkey back within the window: a 3 s countdown, then play resumes', () => {
    const d = chase();
    d.peer('left', 'p1');
    d.tick(5000);
    const out = d.peer('rejoined', 'p1');
    expect(d.state.phase).toBe('resume');
    expect(ofType(out, 'startTimer')).toContainEqual({
      type: 'startTimer',
      timer: 'resume',
      ms: BALANCE.resumeCountdownS * 1000,
    });
    expect(d.room.screenFor('p2')).toMatchObject({ kind: 'resume' });
    const back = d.timer('resume');
    expect(d.state.phase).toBe('chase');
    expect(ofType(back, 'simRunning')).toEqual([{ type: 'simRunning', running: true }]);
    expect(d.state.pause).toBeNull();
  });

  it('a pause keeps the held phase timer and restarts it with its time left', () => {
    const d = driver({ monkeys: ['p1'] });
    d.lobby(3);
    d.start();
    d.timer('intro'); // head start
    d.tick(4000);
    d.peer('left', 'p1');
    d.tick(10_000);
    d.peer('rejoined', 'p1');
    const out = d.timer('resume');
    expect(d.state.phase).toBe('headStart');
    expect(ofType(out, 'startTimer')).toContainEqual({
      type: 'startTimer',
      timer: 'headStart',
      ms: PHASE_MS.headStart - 4000,
    });
  });

  it('no return within the window: called off, no results, not been the monkey, then the lobby', () => {
    const d = chase();
    d.peer('left', 'p1');
    const out = d.timer('pause');
    expect(d.state.phase).toBe('calledOff');
    expect(ofType(out, 'endRound')).toHaveLength(1);
    expect(d.room.screenFor('p2')).toEqual({ kind: 'calledOff' });
    expect(d.room.tvView()).toEqual({ kind: 'calledOff' });
    expect(d.state.lastRecord).toBeNull();
    d.timer('calledOff');
    expect(d.state.phase).toBe('lobby');
    // The dropped monkey is gone from the room; nobody was marked.
    expect(d.state.players.map((p) => p.id)).toEqual(['p2', 'p3']);
    expect(d.state.players.every((p) => !p.beenMonkey)).toBe(true);
  });

  it('a monkey that returns to the lobby after a call-off is not marked as been', () => {
    const d = chase();
    d.peer('left', 'p1');
    d.timer('pause');
    d.peer('rejoined', 'p1'); // back during "called off"
    d.timer('calledOff');
    expect(d.state.players.find((p) => p.id === 'p1')!.beenMonkey).toBe(false);
  });

  it('a stall (no input for monkeyStallMs) pauses; the next input resumes', () => {
    const d = chase();
    d.room.dispatch({ type: 'monkeyStall' });
    expect(d.state.phase).toBe('paused');
    d.room.dispatch({ type: 'monkeyInput' });
    expect(d.state.phase).toBe('resume');
    d.timer('resume');
    expect(d.state.phase).toBe('chase');
  });

  it('a stall outside the running sim, or of a bot monkey, is ignored', () => {
    const d = driver({ monkeys: ['p1'] });
    d.lobby(3);
    d.room.dispatch({ type: 'monkeyStall' });
    expect(d.state.phase).toBe('lobby');
    d.start();
    d.room.dispatch({ type: 'monkeyStall' });
    expect(d.state.phase).toBe('intro');
    const b = driver({ bots: 3, monkeys: ['bot-1'] });
    b.join('p1');
    b.msg('p1', { t: 'ready', ready: true });
    b.start();
    b.toChase();
    b.room.dispatch({ type: 'monkeyStall' });
    expect(b.state.phase).toBe('chase');
  });

  it('a catch while paused (a slide finishing) still ends the round', () => {
    const d = chase();
    d.peer('left', 'p1');
    d.ev({ type: 'catch', tick: 700, keeper: 0, at: { x: 0, z: 0 } });
    expect(d.state.phase).toBe('caught');
    expect(d.state.pause).toBeNull();
  });
});

describe('Leave game (SPEC §6.14)', () => {
  it('a keeper leaving mid-round: idle body, kicked, never back, removed at the round end', () => {
    const d = chase('p1', 4);
    const out = d.msg('p4', { t: 'leave' });
    expect(ofType(out, 'kick')).toEqual([{ type: 'kick', to: 'p4' }]);
    expect(d.state.phase).toBe('chase');
    expect(d.state.round!.sources!.keepers[keepersOf(d).indexOf('p4')]).toBe('idle');
    // The same phone's key no longer takes the seat back.
    d.room.dispatch({ type: 'peer', event: 'joined', playerId: 'p9', playerKey: 'k-p4' });
    expect(keepersOf(d)).toContain('p4');
    d.ev({ type: 'timeUp', tick: 6000 });
    d.timer('ending');
    d.timer('results');
    expect(d.state.players.map((p) => p.id)).not.toContain('p4');
  });

  it('the monkey leaving mid-round calls the round off', () => {
    const d = chase();
    d.msg('p1', { t: 'leave' });
    expect(d.state.phase).toBe('calledOff');
    d.timer('calledOff');
    expect(d.state.players.map((p) => p.id)).toEqual(['p2', 'p3']);
  });

  it('the cycle history drops leavers (the reset is checked again)', () => {
    const d = driver({ monkeys: ['p1', 'p2'] });
    d.lobby(3, ['p1', 'p2', 'p3']);
    d.playRound();
    d.playRound();
    expect(d.state.players.map((p) => p.beenMonkey)).toEqual([true, true, false]);
    d.msg('p3', { t: 'leave' }); // only p1 and p2 volunteer now, both been: the cycle resets
    expect(d.state.players.map((p) => p.beenMonkey)).toEqual([false, false]);
    d.join('p5', 'p3'); // back as a new player: not yet been
    expect(d.state.players.find((p) => p.id === 'p5')!.beenMonkey).toBe(false);
  });
});

describe('host tab hidden (SPEC §6.14)', () => {
  it('pauses the round with every phone told, the monkey included; showing it resumes', () => {
    const d = chase();
    const out = d.room.dispatch({ type: 'hidden', hidden: true });
    expect(d.state.phase).toBe('paused');
    expect(ofType(out, 'simRunning')).toEqual([{ type: 'simRunning', running: false }]);
    for (const id of ['p1', 'p2', 'p3']) {
      expect(d.room.screenFor(id)).toEqual({ kind: 'paused', endsInMs: 0, reason: 'tv' });
    }
    d.room.dispatch({ type: 'hidden', hidden: false });
    expect(d.state.phase).toBe('resume');
    d.timer('resume');
    expect(d.state.phase).toBe('chase');
  });

  it('does nothing in the lobby', () => {
    const d = driver();
    d.lobby(3);
    d.room.dispatch({ type: 'hidden', hidden: true });
    expect(d.state.phase).toBe('lobby');
  });

  it('a hidden TV holds the monkey window; back, the window counts on from where it was', () => {
    const d = chase();
    d.peer('left', 'p1');
    d.tick(5000);
    d.room.dispatch({ type: 'hidden', hidden: true });
    expect(d.state.pause!.reason).toBe('tv');
    d.tick(60_000);
    const out = d.room.dispatch({ type: 'hidden', hidden: false });
    expect(d.state.pause!.reason).toBe('monkey');
    expect(ofType(out, 'startTimer')).toContainEqual({
      type: 'startTimer',
      timer: 'pause',
      ms: PHASE_MS.monkeyWindow - 5000,
    });
  });
});

describe('leader handoff (SPEC §6.14)', () => {
  it('the leader dropping hands the role to the earliest connected; no snap-back', () => {
    const d = driver();
    d.lobby(3);
    d.peer('left', 'p1');
    expect(d.state.leader).toBe('p2');
    expect(d.room.screenFor('p2')).toMatchObject({ kind: 'lobby', lobby: { leader: true } });
    d.peer('rejoined', 'p1');
    expect(d.state.leader).toBe('p2');
  });
});
