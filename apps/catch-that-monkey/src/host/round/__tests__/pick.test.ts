// Monkey pick and fair rotation (SPEC §6.3), as pure functions and through the room reducer.
import { describe, expect, it } from 'vitest';
import { monkeyCandidates, markMonkey, pickMonkey, settleCycle } from '../pick';
import { removePlayer } from '../roster';
import type { Player } from '../types';
import { driver, player, scriptRng } from './helpers';

const ids = (ps: readonly Player[]) => ps.map((p) => p.id);
const toggle = (ps: Player[], id: string, on: boolean) => {
  ps.find((p) => p.id === id)!.monkeyToggle = on;
  settleCycle(ps);
};
const been = (ps: readonly Player[]) => ids(ps.filter((p) => p.beenMonkey));

function four(on = true): Player[] {
  return ['p1', 'p2', 'p3', 'p4'].map((id) => player(id, { monkeyToggle: on }));
}

describe('pick rules (SPEC §6.3)', () => {
  it('picks from eligible volunteers only', () => {
    const ps = four(false);
    ps[1]!.monkeyToggle = true;
    ps[3]!.monkeyToggle = true;
    expect(ids(monkeyCandidates(ps))).toEqual(['p2', 'p4']);
  });

  it('worked example: {1,2,3,4} → 2, {1,3,4} → 1, {3,4} even if 2 toggles back on', () => {
    const ps = four();
    expect(ids(monkeyCandidates(ps))).toEqual(['p1', 'p2', 'p3', 'p4']);
    markMonkey(ps, 'p2');
    expect(ids(monkeyCandidates(ps))).toEqual(['p1', 'p3', 'p4']);
    markMonkey(ps, 'p1');
    toggle(ps, 'p2', false);
    expect(ids(monkeyCandidates(ps))).toEqual(['p3', 'p4']);
    toggle(ps, 'p2', true);
    expect(ids(monkeyCandidates(ps))).toEqual(['p3', 'p4']);
    expect(been(ps)).toEqual(['p1', 'p2']);
  });

  it('variant: only 2 left on resets the cycle at once; then {2,3,4}', () => {
    const ps = four();
    markMonkey(ps, 'p2');
    markMonkey(ps, 'p1');
    toggle(ps, 'p1', false);
    expect(been(ps)).toEqual(['p1', 'p2']); // 3 and 4 still eligible
    toggle(ps, 'p3', false);
    expect(been(ps)).toEqual(['p1', 'p2']); // 4 still eligible
    toggle(ps, 'p4', false); // only 2 on, and 2 has been: no eligible volunteer left
    expect(been(ps)).toEqual([]);
    expect(ids(monkeyCandidates(ps))).toEqual(['p2']);
    toggle(ps, 'p3', true);
    toggle(ps, 'p4', true);
    expect(ids(monkeyCandidates(ps))).toEqual(['p2', 'p3', 'p4']);
  });

  it('the cycle resets the moment the last eligible volunteer has been the monkey', () => {
    const ps = four();
    markMonkey(ps, 'p1');
    markMonkey(ps, 'p2');
    markMonkey(ps, 'p3');
    expect(been(ps)).toEqual(['p1', 'p2', 'p3']);
    markMonkey(ps, 'p4');
    expect(been(ps)).toEqual([]);
  });

  it('the reset clears the whole room history, volunteers or not', () => {
    const ps = four(false);
    ps[0]!.beenMonkey = true; // p1 was the monkey while nobody volunteered
    ps[1]!.monkeyToggle = true;
    markMonkey(ps, 'p2');
    expect(been(ps)).toEqual([]);
  });

  it('nobody toggled on: picks from all players under the same rotation', () => {
    const ps = four(false);
    expect(ids(monkeyCandidates(ps))).toEqual(['p1', 'p2', 'p3', 'p4']);
    markMonkey(ps, 'p3');
    expect(been(ps)).toEqual(['p3']); // no volunteers: no reset
    expect(ids(monkeyCandidates(ps))).toEqual(['p1', 'p2', 'p4']);
    markMonkey(ps, 'p1');
    markMonkey(ps, 'p2');
    expect(ids(monkeyCandidates(ps))).toEqual(['p4']);
    markMonkey(ps, 'p4');
    // Everyone has been: the pick resets the cycle and offers everyone.
    expect(ids(monkeyCandidates(ps))).toEqual(['p1', 'p2', 'p3', 'p4']);
    const rng = scriptRng(['p3']);
    expect(pickMonkey(ps, rng)?.id).toBe('p3');
    expect(been(ps)).toEqual([]);
  });

  it('a joiner counts as not yet the monkey', () => {
    const ps = four();
    markMonkey(ps, 'p1');
    markMonkey(ps, 'p2');
    markMonkey(ps, 'p3');
    ps.push(player('p5', { monkeyToggle: true }));
    settleCycle(ps);
    expect(ids(monkeyCandidates(ps))).toEqual(['p4', 'p5']);
  });

  it('a leaver is dropped from the history, which can reset the cycle', () => {
    const ps = four();
    markMonkey(ps, 'p1');
    markMonkey(ps, 'p2');
    markMonkey(ps, 'p3');
    const room = { players: ps, leader: 'p1' };
    removePlayer(room, 'p4'); // the last eligible volunteer leaves
    expect(ids(room.players)).toEqual(['p1', 'p2', 'p3']);
    expect(been(room.players)).toEqual([]);
  });

  it('disconnected and waiting players are not candidates', () => {
    const ps = four();
    ps[0]!.connected = false;
    ps[1]!.waiting = true;
    expect(ids(monkeyCandidates(ps))).toEqual(['p3', 'p4']);
  });
});

describe('pick through the room', () => {
  it('runs the worked example round by round', () => {
    const d = driver({ monkeys: ['p2', 'p1', 'p3'] });
    d.lobby(4, ['p1', 'p2', 'p3', 'p4']);
    d.playRound();
    expect(d.state.lastRecord?.monkeyId).toBe('p2');
    d.playRound();
    expect(d.state.lastRecord?.monkeyId).toBe('p1');
    d.msg('p2', { t: 'monkeyToggle', on: false });
    d.msg('p2', { t: 'monkeyToggle', on: true });
    d.playRound();
    expect(d.rng.offered).toEqual([
      ['p1', 'p2', 'p3', 'p4'],
      ['p1', 'p3', 'p4'],
      ['p3', 'p4'],
    ]);
    expect(d.state.lastRecord?.monkeyId).toBe('p3');
  });

  it('runs the variant: the toggle-off reset shows in the lobby rows', () => {
    const d = driver({ monkeys: ['p2', 'p1', 'p4'] });
    d.lobby(4, ['p1', 'p2', 'p3', 'p4']);
    d.playRound();
    d.playRound();
    for (const id of ['p1', 'p3', 'p4']) d.msg(id, { t: 'monkeyToggle', on: false });
    const view = d.room.tvView();
    expect(view.kind === 'lobby' && view.players.every((r) => !r.beenMonkey)).toBe(true);
    d.msg('p3', { t: 'monkeyToggle', on: true });
    d.msg('p4', { t: 'monkeyToggle', on: true });
    d.playRound();
    expect(d.rng.offered[2]).toEqual(['p2', 'p3', 'p4']);
  });

  it('the monkey toggle is ignored during a round', () => {
    const d = driver();
    d.lobby(3);
    d.start();
    d.msg('p2', { t: 'monkeyToggle', on: true });
    expect(d.state.players.find((p) => p.id === 'p2')!.monkeyToggle).toBe(false);
  });
});
