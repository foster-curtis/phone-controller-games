// CTM7 acceptance for the bots and the harness (BUILD_PLAN CTM7; SPEC §7, §12.11): same seed, same
// numbers; the keeper team spreads out (≥ 2× the legacy spike bots' pairwise distance); the monkey
// climbs gates and swings vines; and no bot stick is ever longer than 1.
import { describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { generateLayout } from '../../sim/layout';
import { createSim } from '../../sim/sim';
import type { Inputs, StickInput } from '../../sim/types';
import { TEST_ZOO } from '../../sim/zoo';
import { runRound, runSuite, summarize } from '../harness';
import { createBotSet, fillBotInputs } from '../index';
import { prettyJson, reportData, reportMarkdown } from '../report';
import { Delay, skillOf, stick } from '../skill';

const SLOW = 180_000;
const SEEDS = 50;

const suite = (brain: 'team' | 'legacy', keepers: number, rounds: number, seed = 1) =>
  runSuite({
    maps: [{ keepers, map: TEST_ZOO }],
    rounds,
    seed,
    keeperSkill: 0.7,
    monkeySkill: 0.7,
    brain,
  });

describe('skill', () => {
  it('slows reactions and adds noise as skill drops, clamped to 0–1', () => {
    const lo = skillOf(0);
    const hi = skillOf(1);
    expect(lo.reactionTicks).toBeGreaterThan(hi.reactionTicks);
    expect(lo.aimNoise).toBeGreaterThan(hi.aimNoise);
    expect(lo.planHorizonS).toBeLessThan(hi.planHorizonS);
    expect(skillOf(-3)).toEqual(lo);
    expect(skillOf(7)).toEqual(hi);
  });

  it('never makes a stick longer than 1', () => {
    expect(Math.hypot(stick(3, 4, false).x, stick(3, 4, false).z)).toBeCloseTo(1, 9);
    const s = stick(0.3, 0.4, true);
    expect([s.x, s.z, s.button]).toEqual([0.3, 0.4, true]);
  });

  it('delays a value by the asked number of pushes', () => {
    const d = new Delay<number>(4);
    for (let i = 1; i <= 6; i++) d.push(i);
    expect(d.get(0)).toBe(6);
    expect(d.get(2)).toBe(4);
    expect(d.get(99)).toBe(3);
  });
});

describe('harness', () => {
  it(
    'gives the same numbers for the same seed',
    () => {
      const a = suite('team', 3, 3, 7);
      const b = suite('team', 3, 3, 7);
      expect(b).toEqual(a);
      const c = suite('team', 3, 3, 8);
      expect(c.cells[0]!.results).not.toEqual(a.cells[0]!.results);
    },
    SLOW,
  );

  it(
    'runs the real head start: the round clock starts at the door',
    () => {
      const r = runRound({
        map: TEST_ZOO,
        keepers: 2,
        seed: 3,
        keeperSkill: 0.7,
        monkeySkill: 0.7,
        brain: 'team',
      });
      expect(r.survivalS).toBeGreaterThan(0);
      expect(r.survivalS).toBeLessThanOrEqual(BALANCE.roundS);
    },
    SLOW,
  );

  it('writes a report from a summary', () => {
    const results = [
      {
        mapId: 'm',
        keepers: 2,
        seed: 1,
        outcome: 'caught' as const,
        survivalS: 12,
        dives: 2,
        misses: 1,
        missGaps: [0.3],
        gatesClimbed: 1,
        vinesSwung: 1,
        spreadM: 6,
        nearestShare: [0.5, 0.5],
      },
    ];
    const s = { cells: [{ summary: summarize(results), results }] };
    const meta = {
      date: '2026-01-01',
      command: 'harness',
      map: 'm',
      keepers: [2],
      rounds: 1,
      seed: 1,
      keeperSkill: 0.7,
      monkeySkill: 0.7,
      brain: 'team' as const,
    };
    expect(reportMarkdown(meta, s)).toContain('| m ');
    const json = prettyJson(reportData(meta, s));
    expect(JSON.parse(json).cells[0].summary.nearMiss).toEqual([0, 1, 0, 0, 0]);
  });
});

describe('keeper team vs the legacy spike bots, 3 keepers, TEST_ZOO, 50 seeded rounds', () => {
  let team: ReturnType<typeof summarize>;
  it(
    'spreads the keepers to at least twice the legacy mean pairwise distance',
    () => {
      team = suite('team', 3, SEEDS).cells[0]!.summary;
      const legacy = suite('legacy', 3, SEEDS).cells[0]!.summary;
      expect(team.spreadM).toBeGreaterThanOrEqual(2 * legacy.spreadM);
    },
    SLOW,
  );

  it('has the monkey climb a gate and swing a vine in at least half the rounds', () => {
    expect(team.roundsWithBoth).toBeGreaterThanOrEqual(0.5);
  });
});

describe('bot sticks', () => {
  it(
    'are never longer than 1, for every body, brain and keeper count',
    () => {
      let longest = 0;
      let checked = 0;
      const check = (s: StickInput) => {
        longest = Math.max(longest, Math.hypot(s.x, s.z));
        checked++;
      };
      for (const brain of ['team', 'legacy'] as const)
        for (const keepers of [1, 2, 4]) {
          const seed = keepers * 10;
          const sim = createSim(TEST_ZOO, generateLayout(TEST_ZOO, seed), keepers);
          const bots = createBotSet(sim, { brain, keeperSkill: 0.2, monkeySkill: 0.2, seed });
          const inputs: Inputs = {
            monkey: { x: 0, z: 0, button: false },
            keepers: sim.state.keepers.map(() => ({ x: 0, z: 0, button: false })),
          };
          const end = ticks(BALANCE.headStartS) + ticks(30);
          while (sim.state.simPhase !== 'frozen' && sim.state.tick < end) {
            if (sim.state.simPhase === 'headStart' && sim.state.tick >= ticks(BALANCE.headStartS))
              sim.openDoor();
            fillBotInputs(bots, sim.state, inputs);
            check(inputs.monkey);
            inputs.keepers.forEach(check);
            sim.step(inputs);
          }
        }
      expect(checked).toBeGreaterThan(1000);
      expect(longest).toBeLessThanOrEqual(1 + 1e-9);
    },
    SLOW,
  );
});
