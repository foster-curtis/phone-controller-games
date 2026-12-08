// The final screen's "Your match" panel (SPEC §6.17) and the walk-on screen's entry (SPEC §6.18):
// every stat row in order, "—" for an empty average or biggest item, two columns beside the place and
// total, none without stats. jsdom (src/controller/**).
import { describe, expect, it } from 'vitest';
import type { MatchStats } from '../../shared/messages';
import { OUTFIT } from '../samples';
import { statRows } from '../screens/matchStats';
import { walkOnLine } from '../screens/walkOn';
import { mountApp } from './helpers';

const STATS: MatchStats = {
  theftsSucceeded: 4,
  theftsFailed: 1,
  pickpockets: 3,
  pickpocketAvg: 12,
  timesCaught: 2,
  closeCalls: 5,
  catches: 1,
  tipOffs: 2,
  biggest: { item: 'honey-jar', name: 'Honey jar', value: 14 },
};

describe('Your match panel (SPEC §6.17)', () => {
  it('lists every stat in order', () => {
    expect(statRows(STATS).map(([, , k]) => k)).toEqual([
      'theftsSucceeded',
      'theftsFailed',
      'pickpockets',
      'pickpocketAvg',
      'timesCaught',
      'closeCalls',
      'catches',
      'tipOffs',
      'biggest',
    ]);
    const empty = statRows({ ...STATS, pickpockets: 0, pickpocketAvg: null, biggest: null });
    expect(empty.find(([, , k]) => k === 'pickpocketAvg')![1]).toBe('—');
    expect(empty.find(([, , k]) => k === 'biggest')![1]).toBe('—');
  });

  it('shows beside the place and total on match end, and only when stats came', () => {
    const rig = mountApp();
    rig.emit({
      t: 'screen',
      screen: { s: 'matchEnd', place: 1, total: 99, tied: false, leader: true, stats: STATS },
    });
    const panel = rig.q('[data-panel=matchStats]');
    expect(panel.querySelector('h2')!.textContent).toBe('Your match');
    expect(rig.qa('[data-panel=matchStats] [data-stat]')).toHaveLength(9);
    expect(rig.q('[data-stat=theftsSucceeded] b').textContent).toBe('4');
    expect(rig.q('[data-stat=biggest]').textContent).toContain('Honey jar');
    expect(rig.q('.match-end-cols').children).toHaveLength(2);
    expect(rig.qa('[data-action=playAgain]')).toHaveLength(1);
    rig.emit({
      t: 'screen',
      screen: { s: 'matchEnd', place: 2, total: 5, tied: false, leader: false },
    });
    expect(rig.qa('[data-panel=matchStats]')).toHaveLength(0);
  });
});

describe('walk-on screen (SPEC §6.18)', () => {
  it('names the entry, then says Your turn!', () => {
    expect(walkOnLine('bottom right', false)).toBe("You're walking in at the bottom right");
    expect(walkOnLine('bottom right', true)).toBe('Your turn!');
    const rig = mountApp();
    rig.emit({
      t: 'screen',
      screen: {
        s: 'walkOn',
        outfit: OUTFIT,
        entry: 'lowerRight',
        label: 'bottom right',
        endsInMs: 1500,
      },
    });
    const s = rig.q('[data-screen=walkOn]');
    expect(s.dataset.entry).toBe('lowerRight');
    expect(s.dataset.phase).toBe('wait');
    expect(rig.qa('[data-screen=walkOn] .outfit-card')).toHaveLength(1);
    rig.advance(1600);
    expect(s.dataset.phase).toBe('go');
  });
});
