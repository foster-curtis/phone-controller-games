// Per-player match stats (SPEC §6.17 "Your match"): a scripted three-round match of sim events gives
// the expected count for every stat, kept across rounds; part-round players; reset and forget.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../content';
import type { SimEvent } from '../../sim/events';
import { createStatsTally } from '../stats';

type Ph = Extract<SimEvent, { ch: 'phone' }>;
const ph = (player: string, e: Omit<Ph, 'ch' | 'player'>): SimEvent =>
  ({ ch: 'phone', player, ...e }) as SimEvent;
const start = (p: string, hold: number, kind: 'grab' | 'pickpocket' | 'catch') =>
  ph(p, { e: 'holdStart', hold, kind, durationMs: 1000 } as Omit<Ph, 'ch' | 'player'>);
const end = (p: string, hold: number, result: 'success' | 'cancelled' | 'caught') =>
  ph(p, { e: 'holdEnd', hold, result } as Omit<Ph, 'ch' | 'player'>);
const ev = (p: string, e: Record<string, unknown>) => ph(p, e as Omit<Ph, 'ch' | 'player'>);

describe('match stats (SPEC §6.17)', () => {
  it('a scripted match gives the expected count for every stat', () => {
    const s = createStatsTally(CONTENT);
    // Round 1.
    s.round();
    s.step([start('a', 1, 'grab')]);
    s.step([end('a', 1, 'success'), ev('a', { e: 'grabbed', item: 'honey-jar', value: 14 })]);
    s.step([start('a', 2, 'pickpocket')]);
    s.step([end('a', 2, 'success'), ev('a', { e: 'pickpocketed', amount: 10, lucky: false })]);
    s.step([ev('b', { e: 'robbed', amount: 10 })]);
    // The merchant turns round mid-grab: a failed theft and a catch, no in-person catch alongside.
    s.step([start('b', 3, 'grab')]);
    s.step([end('b', 3, 'caught')]);
    s.step([ev('a', { e: 'closeCall', cause: 'npcGlance' })]);
    // Round 2: hold ids start again.
    s.round();
    s.step([start('a', 1, 'grab')]);
    // Caught in person mid-grab: one catch for a, not a failed theft too.
    s.step([
      end('a', 1, 'caught'),
      ev('a', { e: 'caught', pot: 30, by: 'player' }),
      ev('b', { e: 'rightGrab', pot: 30 }),
    ]);
    s.step([start('a', 2, 'pickpocket')]);
    s.step([end('a', 2, 'success'), ev('a', { e: 'pickpocketed', amount: 15, lucky: true })]);
    s.step([ev('a', { e: 'pickpocketFailed' })]);
    // Round 3.
    s.round();
    s.step([start('a', 1, 'grab')]);
    s.step([end('a', 1, 'success'), ev('a', { e: 'grabbed', item: 'loaf-of-bread', value: 3 })]);
    s.step([start('a', 2, 'grab')]);
    s.step([end('a', 2, 'cancelled'), ev('a', { e: 'closeCall', cause: 'merchantGlance' })]);
    s.step([ev('a', { e: 'closeCall', cause: 'guardEscape' })]);
    s.step([ev('b', { e: 'tipPaid', tip: 20, fee: 5, landed: true })]);
    s.step([ev('b', { e: 'tipPaid', tip: 20, fee: 5, landed: false })]);
    s.step([ev('a', { e: 'caught', pot: 12, by: 'guard' })]);
    // TV events are never read.
    s.step([{ ch: 'tv', e: 'guardGiveUp', guard: 1 } as SimEvent]);

    expect(s.view('a')).toEqual({
      theftsSucceeded: 2,
      theftsFailed: 0,
      pickpockets: 2,
      pickpocketAvg: 13, // (10 + 15) / 2 = 12.5 → 13
      timesCaught: 3, // in person, failed pickpocket, guard
      closeCalls: 3,
      catches: 0,
      tipOffs: 0,
      biggest: { item: 'honey-jar', name: 'Honey jar', value: 14 },
    });
    expect(s.view('b')).toEqual({
      theftsSucceeded: 0,
      theftsFailed: 1,
      pickpockets: 0,
      pickpocketAvg: null,
      timesCaught: 1,
      closeCalls: 0,
      catches: 1,
      tipOffs: 2,
      biggest: null,
    });
  });

  it('part-round players count only what they did, and zeros show for no one', () => {
    const s = createStatsTally(CONTENT);
    s.round();
    s.step([ev('a', { e: 'pickpocketed', amount: 8, lucky: false })]);
    s.round();
    // A mid-round walk-on in round 2 joins the tally from its first event.
    s.step([ev('late', { e: 'grabbed', item: 'cheese-wheel', value: 22 })]);
    s.step([ev('late', { e: 'pickpocketed', amount: 5, lucky: false })]);
    s.round();
    s.step([ev('late', { e: 'pickpocketed', amount: 6, lucky: false })]);
    expect(s.view('late')).toMatchObject({
      theftsSucceeded: 1,
      pickpockets: 2,
      pickpocketAvg: 6, // 5.5 → 6
      biggest: { item: 'cheese-wheel', value: 22 },
    });
    expect(s.view('a')).toMatchObject({ pickpockets: 1, pickpocketAvg: 8 });
    expect(s.view('nobody')).toMatchObject({
      theftsSucceeded: 0,
      pickpocketAvg: null,
      biggest: null,
    });
  });

  it('forgets a leaver, and a new match starts from zero', () => {
    const s = createStatsTally(CONTENT);
    s.step([ev('a', { e: 'rightGrab', pot: 4 }), ev('b', { e: 'rightGrab', pot: 4 })]);
    s.forget('a');
    expect(s.view('a').catches).toBe(0);
    expect(s.view('b').catches).toBe(1);
    s.reset();
    expect(s.view('b').catches).toBe(0);
  });
});
