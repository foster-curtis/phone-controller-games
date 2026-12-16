// Room roster (SPEC §6.1, §6.13, §6.14, §9 "bench"): join, cap, colors, looks, leader, Start.
import { describe, expect, it } from 'vitest';
import { CTM_PROTOCOL, MAX_PLAYERS, MIN_PLAYERS } from '../../../shared/messages';
import { lowestFreeColor, resolveLeader } from '../roster';
import { driver, ofType, player } from './helpers';

describe('join', () => {
  it('lists players in join order with cleaned names', () => {
    const d = driver();
    d.join('p1', '  Sam   Lee ');
    d.join('p2', 'Ana');
    expect(d.state.players.map((p) => [p.id, p.name, p.joinIndex, p.key])).toEqual([
      ['p1', 'Sam Lee', 0, 'k-p1'],
      ['p2', 'Ana', 1, 'k-p2'],
    ]);
  });

  it('ignores an empty name; a second join renames in the lobby', () => {
    const d = driver();
    d.join('p1', '   ');
    expect(d.state.players).toEqual([]);
    d.join('p1', 'Sam');
    d.msg('p1', { t: 'join', name: 'Samuel', v: CTM_PROTOCOL });
    expect(d.state.players.map((p) => p.name)).toEqual(['Samuel']);
  });

  it('answers a v1 join (an old phone) with the outdated screen and no seat (§12.4)', () => {
    const d = driver();
    d.peer('joined', 'old');
    const out = d.msg('old', { t: 'join', name: 'Old', v: 1 });
    expect(d.state.players).toEqual([]);
    expect(ofType(out, 'screen')).toEqual([
      { type: 'screen', to: 'old', screen: { kind: 'outdated' } },
    ]);
  });

  it('caps the room at MAX_PLAYERS: a 6th join is refused with roomFull', () => {
    const d = driver();
    expect(d.state.cap).toBe(MAX_PLAYERS);
    for (let i = 1; i <= 5; i++) d.join(`p${i}`);
    const out = d.join('p6');
    expect(d.state.players).toHaveLength(5);
    expect(ofType(out, 'screen')).toEqual([
      { type: 'screen', to: 'p6', screen: { kind: 'roomFull', max: 5 } },
    ]);
    expect(d.room.screenFor('p6')).toEqual({ kind: 'roomFull', max: 5 });
  });

  it('sends each joiner its lobby screen and the TV its lobby', () => {
    const d = driver();
    const out = d.join('p1', 'Sam');
    const [screen] = ofType(out, 'screen');
    expect(screen?.to).toBe('p1');
    expect(screen?.screen.kind).toBe('lobby');
    expect(ofType(out, 'tv')[0]?.view.kind).toBe('lobby');
  });
});

describe('colors (SPEC §6.0, §6.14)', () => {
  it('gives the lowest free color in brand order', () => {
    const d = driver();
    for (let i = 1; i <= 5; i++) d.join(`p${i}`);
    expect(d.state.players.map((p) => p.color)).toEqual([
      'cobalt',
      'crimson',
      'berry',
      'sky',
      'rose',
    ]);
  });

  it('lowestFreeColor skips colors held by anyone', () => {
    expect(
      lowestFreeColor([player('a', { color: 'cobalt' }), player('b', { color: 'berry' })]),
    ).toBe('crimson');
  });

  it('a player takes a free color, never a taken one', () => {
    const d = driver();
    d.join('p1');
    d.join('p2');
    d.msg('p2', { t: 'color', color: 'cobalt' });
    expect(d.state.players[1]!.color).toBe('crimson');
    d.msg('p2', { t: 'color', color: 'rose' });
    expect(d.state.players[1]!.color).toBe('rose');
    d.join('p3');
    expect(d.state.players[2]!.color).toBe('crimson'); // freed by p2
  });

  it('the lobby screen lists the colors others hold', () => {
    const d = driver();
    d.join('p1');
    d.join('p2');
    const s = d.room.screenFor('p1');
    expect(s.kind === 'lobby' && s.lobby.takenColors).toEqual(['crimson']);
  });
});

describe('keeper looks (SPEC §6.13, decision #65)', () => {
  it('start random from the seeded RNG; picking one and going back to random', () => {
    const d = driver();
    d.join('p1');
    const p = d.state.players[0]!;
    expect(p.lookRandom).toBe(true);
    expect(p.look).toBe('man'); // scriptRng picks the first look
    d.msg('p1', { t: 'look', look: 'woman' });
    expect([p.look, p.lookRandom]).toEqual(['woman', false]);
    d.msg('p1', { t: 'look', look: 'random' });
    expect(p.lookRandom).toBe(true);
  });

  it('a random look is rolled again for each round; a chosen one stays', () => {
    const d = driver();
    d.lobby(3);
    d.msg('p2', { t: 'look', look: 'woman' });
    d.state.players[0]!.look = 'woman'; // pretend the last roll said woman
    d.start();
    expect(d.state.players.map((p) => p.look)).toEqual(['man', 'woman', 'man']);
  });
});

describe('leader (SPEC §6.14)', () => {
  it('is the earliest connected player; no snap-back when they return', () => {
    const d = driver();
    d.join('p1');
    d.join('p2');
    d.join('p3');
    expect(d.state.leader).toBe('p1');
    d.peer('left', 'p1');
    expect(d.state.leader).toBe('p2');
    d.peer('rejoined', 'p1');
    expect(d.state.leader).toBe('p2');
    d.peer('left', 'p2');
    expect(d.state.leader).toBe('p1');
  });

  it('resolveLeader keeps a connected leader and never picks a bot', () => {
    const ps = [player('b0', { bot: true, joinIndex: 0 }), player('p1'), player('p2')];
    expect(resolveLeader(null, ps)).toBe('p1');
    expect(resolveLeader('p2', ps)).toBe('p2');
    ps[2]!.connected = false;
    expect(resolveLeader('p2', ps)).toBe('p1');
    expect(resolveLeader('p1', [player('p1', { connected: false })])).toBeNull();
  });

  it('the leave hook only clears connected (full removal is CTM11)', () => {
    const d = driver();
    d.join('p1');
    d.join('p2');
    d.msg('p1', { t: 'leave' });
    expect(d.state.players.map((p) => [p.id, p.connected])).toEqual([
      ['p1', false],
      ['p2', true],
    ]);
    expect(d.state.leader).toBe('p2');
  });
});

describe('Start (SPEC §6.2, §6.14)', () => {
  it(`needs ${MIN_PLAYERS}+ players, everyone Ready`, () => {
    const d = driver();
    d.join('p1');
    d.join('p2');
    d.msg('p1', { t: 'ready', ready: true });
    d.msg('p2', { t: 'ready', ready: true });
    const lobby = () => d.room.screenFor('p1');
    expect(lobby().kind === 'lobby' && lobby()).toMatchObject({ lobby: { canStart: false } });
    d.msg('p1', { t: 'start' });
    expect(d.state.phase).toBe('lobby');
    d.join('p3');
    d.msg('p1', { t: 'start' });
    expect(d.state.phase).toBe('lobby'); // p3 not ready
    d.msg('p3', { t: 'ready', ready: true });
    expect(lobby()).toMatchObject({ lobby: { canStart: true, minPlayers: MIN_PLAYERS } });
    d.msg('p1', { t: 'start' });
    expect(d.state.phase).not.toBe('lobby');
  });

  it('only the leader starts from a phone; the host control always may', () => {
    const d = driver();
    d.lobby(3);
    d.msg('p2', { t: 'start' });
    expect(d.state.phase).toBe('lobby');
    d.room.dispatch({ type: 'control', control: 'start' });
    expect(d.state.phase).toBe('howToPlay');
  });

  it('a disconnected player is left out of the count and the Ready check', () => {
    const d = driver();
    d.lobby(4);
    d.msg('p4', { t: 'ready', ready: false });
    d.peer('left', 'p4');
    d.start();
    expect(d.state.round?.keepers).toHaveLength(2);
  });

  it('debug bots fill the room, always ready, never leader', () => {
    const d = driver({ bots: 2 });
    expect(d.state.players.map((p) => [p.name, p.bot, p.ready])).toEqual([
      ['Bot 1', true, true],
      ['Bot 2', true, true],
    ]);
    expect(d.state.leader).toBeNull();
    d.join('p1');
    expect(d.state.leader).toBe('p1');
    d.msg('p1', { t: 'ready', ready: true });
    d.start();
    expect(d.state.phase).toBe('intro');
  });
});
