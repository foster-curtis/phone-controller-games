// Match lifecycle (SPEC §6.14, §6.17, §6.18): mid-round walk-ons and their screens, joiners outside a
// round seated at the next round start, takeover and reclaim, the transition's top earners, the
// last-round outfit kept for the podium, and the private stats panel at match end (never the TV).
import { rngStream } from '@pcg/game-kit';
import { describe, expect, it } from 'vitest';
import { balance } from '../../../content/balance';
import type { Outfit } from '../../../content/types';
import { createMatch, type Effect } from '../match';
import { MATCH_TUNING as T } from '../tuning';
import type { MatchPhase, RoundHaul } from '../types';

function started(n = 3) {
  let t = 1000;
  const m = createMatch({ rng: rngStream(7, 'tf16'), now: () => t });
  const advance = (ms: number) => {
    t += ms;
    return m.dispatch({ type: 'tick' });
  };
  const ids = Array.from({ length: n }, (_, i) => `p${i}`);
  for (const id of ids) m.dispatch({ type: 'join', id, name: `Name ${id}` });
  for (const id of ids) m.dispatch({ type: 'ready', id, ready: true });
  m.dispatch({ type: 'leader', id: 'p0', action: 'start' });
  m.dispatch({ type: 'leader', id: 'p0', action: 'skip' });
  return { m, advance, ids, now: () => t };
}
type S = ReturnType<typeof started>;
const phase = (s: S): MatchPhase => s.m.state().phase;
const kinds = (fx: Effect[]) => fx.map((e) => e.k);

const hauls = (ids: string[], values: number[]): RoundHaul[] =>
  ids.map((id, i) => ({ side: { kind: 'player', id }, bag: 20, items: [], haul: values[i] ?? 0 }));
const chars = (ids: string[]) => Object.fromEntries(ids.map((id, i) => [id, 100 + i]));

/** play → handsUp → reveal; returns the effects of the step into the transition. */
function finishRound(s: S, ids: string[], values: number[]): Effect[] {
  s.advance(balance.match.roundMs);
  s.m.dispatch({
    type: 'hauls',
    round: s.m.state().round,
    hauls: hauls(ids, values),
    characters: chars(ids),
  });
  s.advance(T.handsUpMs);
  let fx: Effect[] = [];
  for (let i = 0; i < 20 && phase(s) === 'reveal'; i++) fx = s.advance(T.revealCrownMs);
  expect(phase(s)).toBe('transition');
  return fx;
}

const OUTFIT: Outfit = {
  body: 'body-1',
  hat: 'hat-1',
  top: 'top-1',
  bottom: 'bottom-1',
} as unknown as Outfit;

describe('mid-round walk-on (SPEC §6.18)', () => {
  it('a join in play walks on: joining, then the walk-on screen, then play after the hand-off', () => {
    const s = started();
    s.advance(balance.match.openingMs);
    expect(phase(s)).toBe('play');
    const fx = s.m.dispatch({ type: 'join', id: 'late', name: 'Late' });
    expect(fx).toContainEqual({ k: 'walkOn', id: 'late', side: { kind: 'player', id: 'late' } });
    const late = s.m.state().players.find((p) => p.id === 'late')!;
    expect(late).toMatchObject({ waiting: false, joinedRound: 1 });
    expect(s.m.screenFor('late')).toEqual({ s: 'joining' });
    const shown = s.m.dispatch({
      type: 'walkedOn',
      id: 'late',
      outfit: OUTFIT,
      entry: 'lowerRight',
      label: 'bottom right',
      handOffAt: s.now() + 2500,
    });
    expect(shown).toEqual([
      {
        k: 'screen',
        to: 'late',
        screen: {
          s: 'walkOn',
          outfit: OUTFIT,
          entry: 'lowerRight',
          label: 'bottom right',
          endsInMs: 2500,
        },
      },
    ]);
    expect(s.m.state().players.find((p) => p.id === 'late')!.outfit).toEqual(OUTFIT);
    const after = s.m.dispatch({ type: 'handOff', id: 'late' });
    expect(after).toEqual([
      { k: 'screen', to: 'late', screen: expect.objectContaining({ s: 'play' }) },
    ]);
    // The TV never learns who walked on.
    expect(JSON.stringify(s.m.tvView())).not.toContain('OUTFIT');
  });

  it('a join during round start walks on once play begins', () => {
    const s = started();
    expect(phase(s)).toBe('roundStart');
    const fx = s.m.dispatch({ type: 'join', id: 'late', name: 'Late' });
    expect(kinds(fx)).toContain('walkOn');
    expect(s.m.screenFor('late')).toEqual({ s: 'joining' });
  });

  it('a joiner during the reveal waits and is seated at the next round start', () => {
    const s = started();
    s.advance(balance.match.openingMs);
    s.advance(balance.match.roundMs);
    s.m.dispatch({
      type: 'hauls',
      round: 1,
      hauls: hauls(s.ids, [1, 2, 3]),
      characters: chars(s.ids),
    });
    s.advance(T.handsUpMs);
    expect(phase(s)).toBe('reveal');
    const fx = s.m.dispatch({ type: 'join', id: 'late', name: 'Late' });
    expect(kinds(fx)).not.toContain('walkOn');
    expect(s.m.state().players.find((p) => p.id === 'late')).toMatchObject({
      waiting: true,
      joinedRound: 2,
    });
    expect(s.m.screenFor('late')).toEqual({ s: 'waiting', reason: 'nextRound' });
    for (let i = 0; i < 20 && phase(s) === 'reveal'; i++) s.advance(T.revealCrownMs);
    const next = s.advance(T.transitionMs);
    expect(phase(s)).toBe('roundStart');
    const rs = next.find((e) => e.k === 'roundStart');
    expect(rs?.k === 'roundStart' && rs.start.players.map((p) => p.id)).toContain('late');
    expect(s.m.screenFor('late')).toMatchObject({ s: 'roundStart', round: 2 });
  });

  it('a mid-round walk-on has part-round match totals', () => {
    const s = started(2);
    s.advance(balance.match.openingMs);
    s.m.dispatch({ type: 'join', id: 'late', name: 'Late' });
    const all = [...s.ids, 'late'];
    finishRound(s, all, [10, 20, 5]);
    for (let r = 2; r <= 3; r++) {
      s.advance(T.transitionMs);
      s.advance(balance.match.openingMs);
      finishRound(s, all, [10, 20, 5]);
    }
    s.advance(T.transitionMs);
    expect(phase(s)).toBe('podium');
    const late = s.m.screenFor('late');
    expect(late).toMatchObject({ s: 'matchEnd', total: 15, place: 3 });
  });
});

describe('takeover, reclaim and the transition (SPEC §6.14, §6.18)', () => {
  it('a drop asks for a takeover and a return for a reclaim', () => {
    const s = started();
    s.advance(balance.match.openingMs);
    expect(kinds(s.m.dispatch({ type: 'disconnect', id: 'p1' }))[0]).toBe('takeover');
    expect(kinds(s.m.dispatch({ type: 'reconnect', id: 'p1' }))[0]).toBe('reclaim');
    // A late rejoin (a fresh join handshake for a dropped player) reclaims as well.
    s.m.dispatch({ type: 'disconnect', id: 'p2' });
    expect(kinds(s.m.dispatch({ type: 'join', id: 'p2', name: 'Name p2' }))).toContain('reclaim');
  });

  it('the transition names the top earners for the main guard', () => {
    const s = started();
    s.advance(balance.match.openingMs);
    const fx = finishRound(s, s.ids, [5, 30, 12]);
    expect(fx).toContainEqual({ k: 'transition', round: 1, top: [101] });
  });

  it('keeps each player’s last-round outfit for the podium, and the stats panel goes to phones only', () => {
    const s = started(2);
    for (let r = 1; r <= 3; r++) {
      if (r > 1) s.advance(T.transitionMs);
      expect(phase(s)).toBe('roundStart');
      const outfit = s.m.screenFor('p0');
      s.advance(balance.match.openingMs);
      s.m.dispatch({
        type: 'events',
        events: [{ ch: 'phone', player: 'p0', e: 'grabbed', item: 'honey-jar', value: 10 + r }],
      });
      finishRound(s, s.ids, [r, 0]);
      expect(outfit?.s === 'roundStart' && outfit.outfits[0]).toEqual(
        s.m.state().players[0]!.outfit,
      );
    }
    s.advance(T.transitionMs);
    expect(phase(s)).toBe('podium');
    for (const p of s.m.state().players) expect(p.outfit).toBeDefined();
    const tv = s.m.tvView();
    expect(tv.phase === 'podium' && tv.rows.map((r) => r.outfit)).toEqual(
      s.m.state().players.map((p) => p.outfit),
    );
    expect(s.m.screenFor('p0')).toMatchObject({
      s: 'matchEnd',
      stats: { theftsSucceeded: 3, biggest: { item: 'honey-jar', value: 13 } },
    });
    expect(s.m.screenFor('p1')).toMatchObject({ s: 'matchEnd', stats: { theftsSucceeded: 0 } });
    expect(JSON.stringify(s.m.tvView())).not.toMatch(/theftsSucceeded|stats/);
  });
});
