// The round record (SPEC §6.11, §9 "scored matches"): built from the host sim's events plus its
// end-of-round totals, kept in room state, shown on the TV and each phone's results.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { driver, fakeSim } from './helpers';

const GO = 600;
const msAt = (tick: number) => ((tick - GO) * 1000) / BALANCE.tickHz;

/** p2 is the monkey; keepers p1 (index 0), p3 (1), p4 (2). */
function chase(totals = {}) {
  const d = driver({
    monkeys: ['p2'],
    sim: fakeSim({
      monkeyDistanceM: 210.4,
      keeperDistanceM: [180, 150.5, 99],
      keeperNearestMs: [20000, 41000, 3000],
      ...totals,
    }),
  });
  d.lobby(4, ['p2']);
  d.start();
  d.toChase();
  // Stats events: dives and misses per keeper.
  d.ev({ type: 'diveStart', tick: 700, keeper: 0, dir: { x: 1, z: 0 } });
  d.ev({ type: 'miss', tick: 730, keeper: 0, netDistance: 0.9 });
  d.ev({ type: 'diveStart', tick: 900, keeper: 2, dir: { x: 1, z: 0 } });
  d.ev({ type: 'miss', tick: 930, keeper: 2, netDistance: 0.4 });
  d.ev({ type: 'diveStart', tick: 1000, keeper: 0, dir: { x: 1, z: 0 } });
  d.ev({ type: 'miss', tick: 1030, keeper: 0, netDistance: 0.6 });
  return d;
}

describe('round record (SPEC §6.11)', () => {
  it('records a catch: monkey, survival from GO!, catcher, stats, badges', () => {
    const d = chase();
    d.ev({ type: 'diveStart', tick: 1310, keeper: 1, dir: { x: 0, z: 1 } });
    d.ev({ type: 'catch', tick: 1320, keeper: 1, at: { x: 3, z: 4 } });
    const r = d.state.lastRecord!;
    expect(r).toEqual({
      roundId: 1,
      mapId: d.state.round!.mapId,
      monkeyId: 'p2',
      outcome: 'caught',
      survivalMs: msAt(1320),
      catcherId: 'p3',
      stats: {
        p2: {
          distanceM: 210.4,
          dives: 0,
          misses: 0,
          nearestMs: 0,
          closestMissM: null,
        },
        p1: {
          distanceM: 180,
          dives: 2,
          misses: 2,
          nearestMs: 20000,
          closestMissM: 0.6,
        },
        p3: {
          distanceM: 150.5,
          dives: 1,
          misses: 0,
          nearestMs: 41000,
          closestMissM: null,
        },
        p4: {
          distanceM: 99,
          dives: 1,
          misses: 1,
          nearestMs: 3000,
          closestMissM: 0.4,
        },
      },
      closestForLongestId: 'p3',
      nearMiss: { keeperId: 'p4', distanceM: 0.4 },
    });
  });

  it('records a time up: the full round, no catcher', () => {
    const d = chase();
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    const r = d.state.lastRecord!;
    expect(r.outcome).toBe('timeUp');
    expect(r.survivalMs).toBe(BALANCE.roundS * 1000);
    expect(r.catcherId).toBeNull();
  });

  it('no misses → no near-miss; no nearest time → no badge', () => {
    const d = driver({ sim: fakeSim({ keeperNearestMs: [0, 0] }) });
    d.lobby(3);
    d.start();
    d.toChase();
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    expect(d.state.lastRecord?.nearMiss).toBeNull();
    expect(d.state.lastRecord?.closestForLongestId).toBeNull();
  });

  it('a blocked miss still counts as a miss but never as the closest near-miss', () => {
    const d = driver({ monkeys: ['p2'], sim: fakeSim({ keeperNearestMs: [0, 0, 0] }) });
    d.lobby(4, ['p2']);
    d.start();
    d.toChase();
    d.ev({ type: 'diveStart', tick: GO + 100, keeper: 0, dir: { x: 1, z: 0 } });
    d.ev({ type: 'miss', tick: GO + 130, keeper: 0, netDistance: 0.1, blocked: true });
    d.ev({ type: 'diveStart', tick: GO + 200, keeper: 0, dir: { x: 1, z: 0 } });
    d.ev({ type: 'miss', tick: GO + 230, keeper: 0, netDistance: 0.8 });
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    const r = d.state.lastRecord!;
    expect(r.stats['p1']).toMatchObject({ dives: 2, misses: 2, closestMissM: 0.8 });
    expect(r.nearMiss).toEqual({ keeperId: 'p1', distanceM: 0.8 });
  });

  it('only blocked misses leave no near-miss', () => {
    const d = driver({ monkeys: ['p2'], sim: fakeSim({ keeperNearestMs: [0, 0, 0] }) });
    d.lobby(4, ['p2']);
    d.start();
    d.toChase();
    d.ev({ type: 'miss', tick: GO + 130, keeper: 0, netDistance: 0.1, blocked: true });
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    const r = d.state.lastRecord!;
    expect(r.stats['p1']).toMatchObject({ misses: 1, closestMissM: null });
    expect(r.nearMiss).toBeNull();
  });

  it('a nearest-time tie goes to the lower keeper index', () => {
    const d = driver({ monkeys: ['p3'], sim: fakeSim({ keeperNearestMs: [5000, 5000] }) });
    d.lobby(3, ['p3']);
    d.start();
    d.toChase();
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    expect(d.state.lastRecord?.closestForLongestId).toBe('p1');
  });

  it('marks the monkey as been-the-monkey once the round ends', () => {
    const d = chase();
    expect(d.state.players.find((p) => p.id === 'p2')!.beenMonkey).toBe(false);
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    // p2 was the only volunteer: marking it leaves none eligible, so the cycle resets at once.
    expect(d.state.players.find((p) => p.id === 'p2')!.beenMonkey).toBe(false);

    const e = driver({ monkeys: ['p2'] });
    e.lobby(3, ['p1', 'p2']);
    e.start();
    e.toChase();
    expect(e.state.players[1]!.beenMonkey).toBe(false);
    e.ev({ type: 'timeUp', tick: GO + 5400 });
    expect(e.state.players.map((p) => p.beenMonkey)).toEqual([false, true, false]);
  });

  it('stays in room state after the lobby, until the next round ends', () => {
    const d = chase();
    d.ev({ type: 'timeUp', tick: GO + 5400 });
    d.timer('ending');
    d.timer('results');
    expect(d.state.phase).toBe('lobby');
    expect(d.state.lastRecord?.monkeyId).toBe('p2');
    d.start();
    expect(d.state.lastRecord?.monkeyId).toBe('p2');
  });

  it('feeds the TV results and each phone its own stats', () => {
    const d = chase();
    d.ev({ type: 'catch', tick: 1320, keeper: 1, at: { x: 3, z: 4 } });
    d.timer('ending');
    const tv = d.room.tvView();
    expect(tv.kind).toBe('results');
    if (tv.kind === 'results') {
      expect(tv.record).toBe(d.state.lastRecord);
      expect(tv.names).toEqual({ p1: 'p1', p2: 'p2', p3: 'p3', p4: 'p4' });
    }
    expect(d.room.screenFor('p2')).toEqual({
      kind: 'results',
      outcome: 'caught',
      role: 'monkey',
      leader: false,
      stats: { distanceM: 210.4, survivalMs: msAt(1320) },
    });
    expect(d.room.screenFor('p3')).toEqual({
      kind: 'results',
      outcome: 'caught',
      role: 'keeper',
      leader: false,
      stats: { distanceM: 150.5, dives: 0, misses: 0, madeCatch: true, closestForLongest: true },
    });
    expect(d.room.screenFor('p1')).toMatchObject({
      leader: true,
      stats: { madeCatch: false, closestForLongest: false },
    });
  });

  it('ignores stats events outside the round', () => {
    const d = driver();
    d.lobby(3);
    d.ev({ type: 'diveStart', tick: 1, keeper: 0, dir: { x: 1, z: 0 } });
    expect(d.state.lastRecord).toBeNull();
  });
});
