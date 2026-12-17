// Host timers and sound maps (BUILD_PLAN CTM10; SPEC §6.16, §12.3): one timeout per id, restart
// replaces, clear cancels, the debug factor scales new timers; every sim event kind maps to its cues.
import { describe, expect, it } from 'vitest';
import { simEventCues, viewCues } from '../sfx';
import { createTimers, type TimerEnv } from '../timers';

function env() {
  const calls: { ms: number; fn: () => void; live: boolean }[] = [];
  const e: TimerEnv = {
    setTimeout: (fn, ms) => calls.push({ ms, fn, live: true }) - 1,
    clearTimeout: (h) => void (calls[h as number]!.live = false),
  };
  return { e, calls };
}

describe('host timers', () => {
  it('replaces, clears and scales', () => {
    const { e, calls } = env();
    const fired: string[] = [];
    const t = createTimers((id) => fired.push(id), e);
    t.start('intro', 3000);
    t.start('intro', 1000);
    expect(calls[0]!.live).toBe(false);
    t.extra = 2;
    t.start('results', 1000);
    expect(calls[2]!.ms).toBe(500);
    t.clear('results');
    expect(t.pending()).toEqual(['intro']);
    calls[1]!.fn();
    expect(fired).toEqual(['intro']);
    expect(t.pending()).toEqual([]);
  });
});

describe('host cues (§6.16)', () => {
  it('maps sim events and views to cues', () => {
    expect(simEventCues({ type: 'diveStart', tick: 1, keeper: 0, dir: { x: 0, z: 1 } })).toEqual([
      'netWhoosh',
    ]);
    expect(simEventCues({ type: 'catch', tick: 1, keeper: 0, at: { x: 0, z: 0 } })).toContain(
      'thwomp',
    );
    expect(simEventCues({ type: 'miss', tick: 1, keeper: 0, netDistance: 1 })).toEqual([
      'diveThud',
    ]);
    expect(simEventCues({ type: 'timeUp', tick: 1 })).toContain('alarmBell');
    expect(simEventCues({ type: 'slideStart', tick: 1, body: -1, id: 's' })).toEqual([
      'slideWhoosh',
    ]);
    expect(simEventCues({ type: 'slideEnd', tick: 1, body: -1, id: 's' })).toEqual(['slideLand']);
    expect(viewCues({ kind: 'intro' }, 3).filter((c) => c === 'hatShove')).toHaveLength(3);
  });
});
