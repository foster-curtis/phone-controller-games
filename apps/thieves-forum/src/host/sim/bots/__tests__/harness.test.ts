// Economy harness (SPEC §12.9, BUILD_PLAN TF17): the same seed and config give an identical report;
// bots play through phone input (they start steal holds and move money); the §7 fee rule's arithmetic;
// grab times come from the content the harness runs (TF17-fix-3).
import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import type { Content } from '../../../../content/types';
import { BOT_POLICIES, PRESET_WEIGHTS, parseWeights, type BotSpec } from '../index';
import { runHarness, type HarnessConfig } from '../harness';
import { buildReport, gini, percentiles, proposeFees, reportMarkdown } from '../report';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const bots: BotSpec[] = ['balanced', 'thief', 'pickpocket', 'watcher'].map((id) => ({
  id,
  skill: 0.5,
  weights: PRESET_WEIGHTS[id]!,
}));
const sum = (xs: number[]) => xs.reduce((a, x) => a + x, 0);
const config: HarnessConfig = { players: 4, seeds: [7], rounds: 1, bots, roundMs: 45_000 };
const render = (c: HarnessConfig) => {
  const rep = buildReport(runHarness(c));
  return { json: JSON.stringify(rep), md: reportMarkdown(rep, 'test') };
};

describe('economy harness', () => {
  it('gives an identical report for the same seed and config', () => {
    const a = render(config);
    const b = render(config);
    expect(b.json).toBe(a.json);
    expect(b.md).toBe(a.md);
  }, 60_000);

  it('plays through phone input: steals start, money moves, hauls reconcile', () => {
    const run = runHarness(config);
    const started = run.players.reduce(
      (s, p) => s + p.holds.grab.started + p.holds.pickpocket.started,
      0,
    );
    expect(started).toBeGreaterThan(0);
    for (const p of run.players) {
      const booked = Object.values(p.money).reduce((s, x) => s + x, 0);
      expect(booked).toBe(p.haul);
    }
    const md = reportMarkdown(buildReport(run), 'cmd');
    for (const h of [
      '## §7 fee rule applied',
      '## Earnings per minute by action',
      '## Catch rate by catcher type',
      '## Escape rate',
      '## Haul percentiles',
      '## Gini of match totals',
      '## Activations and guards over time',
    ])
      expect(md).toContain(h);
  }, 60_000);

  it('takes grab times from the content it runs (TF17-fix-3: the TF17-fix-2 snag)', () => {
    const run = (content = CONTENT) =>
      runHarness({ ...config, bots: [bots[1]!], players: 2, roundMs: 30_000 }, content);
    const slow: Content = {
      ...CONTENT,
      balance: { ...CONTENT.balance, grab: { ...CONTENT.balance.grab, baseMs: 10_000 } },
    };
    const grabs = (r: ReturnType<typeof run>) => sum(r.players.map((p) => p.holds.grab.started));
    expect(grabs(run())).toBeGreaterThan(0);
    // Every grab now outlasts what a bot will try (`maxGrabMs`), so none starts.
    expect(grabs(run(slow))).toBe(0);
  }, 60_000);

  it('has one preset policy per play style', () => {
    expect(BOT_POLICIES.map((p) => p.id)).toEqual(Object.keys(PRESET_WEIGHTS));
  });
});

describe('report math', () => {
  it('applies the §7 rule: fee ≈ 17.5 s of earnings, wrong grab a bit higher, pickpocket scaled', () => {
    // The arithmetic, on the sheet it was written for (tip fee 5 d; the user set 3 d since, §11 #53).
    const b = { ...CONTENT.balance, tip: { ...CONTENT.balance.tip, fee: 5 } };
    const f = proposeFees(40, 50, 10, b);
    expect(f.tipFee.proposed).toBe(12); // 40 × 17.5 / 60 = 11.67
    expect(f.feeWindow).toEqual([10, 13.33]);
    expect(f.wrongGrab.proposed).toBe(14); // + round(12 × 0.2)
    expect(f.pickpocket.proposed).toEqual([10, 24]); // 8–20 × 12 / 10
    expect(proposeFees(0, 0, 0).tipFee.proposed).toBe(1);
    // F5 (TF17-fix-5): "a bit higher" stays +20% on the 3 d sheet, whose own margin is +100%.
    expect(proposeFees(40, 50, 10).wrongGrab.proposed).toBe(14);
  });

  it('computes percentiles and Gini', () => {
    expect(percentiles([5, 1, 4, 2, 3]).p50).toBe(3);
    expect(gini([10, 10, 10])).toBe(0);
    expect(gini([0, 0, 0, 12])).toBeCloseTo(0.75);
  });

  it('parses strategy weights over a base', () => {
    expect(parseWeights('grab=0,tip=4', PRESET_WEIGHTS.balanced!)).toMatchObject({
      grab: 0,
      tip: 4,
      pickpocket: 2,
    });
    expect(() => parseWeights('nope=1', PRESET_WEIGHTS.balanced!)).toThrow();
  });
});
