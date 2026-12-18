// Bots and the harness on the rev 7 zoos (BUILD_PLAN CTM7, CTMR6, CTM15; SPEC §6.5, §6.9, §7, §10.5,
// §12.11): same seed, same numbers; no bot stick longer than 1; the keepers spread out on zoo-r3 and
// the monkey takes slides; nobody walks up a slide or across a ledge; no dive at a sliding monkey.
import { beforeAll, describe, expect, it } from 'vitest';
import { BALANCE, ticks } from '../../../content/balance';
import { ZOO_R2, ZOO_R3, ZOO_R4 } from '../../../content/maps';
import { ledgeBetween } from '../../sim/ledges';
import { toZooMap, type ZooMap } from '../../sim/map';
import { createSim } from '../../sim/sim';
import type { Inputs, StickInput } from '../../sim/types';
import { neighbourCounts, runRound, runSuite, summarize, type SuiteResult } from '../harness';
import { createBotSet, fillBotInputs } from '../index';
import { flags, prettyJson, reportData, reportMarkdown } from '../report';
import { Delay, skillOf, stick } from '../skill';

const SLOW = 300_000;
const R2 = toZooMap(ZOO_R2);
const R3 = toZooMap(ZOO_R3);
const R4 = toZooMap(ZOO_R4);

/**
 * Mean pairwise keeper spread floor for 3 keepers on zoo-r3 over 50 rounds at skill 0.7 (measured
 * at CTMR6: 13.8 m; BUILD_PLAN §8). The legacy (spike) keepers spread 5.7 m there.
 */
const SPREAD_FLOOR_M = 10;

const suite = (map: ZooMap, keepers: number, rounds: number, seed = 1, skill = 0.7) =>
  runSuite({
    maps: [{ keepers, map }],
    rounds,
    seed,
    keeperSkill: skill,
    monkeySkill: skill,
    brain: 'team',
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
      const a = suite(R2, 2, 3, 7);
      const b = suite(R2, 2, 3, 7);
      expect(b).toEqual(a);
      const c = suite(R2, 2, 3, 8);
      expect(c.cells[0]!.results).not.toEqual(a.cells[0]!.results);
    },
    SLOW,
  );

  it(
    'runs the real head start: the round clock starts at GO!',
    () => {
      const r = runRound({
        map: R2,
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

  it('tests each size at its own keeper count and the neighbours (SPEC §10.5)', () => {
    expect(neighbourCounts(2, [2, 3, 4])).toEqual([2, 3]);
    expect(neighbourCounts(3, [2, 3, 4])).toEqual([2, 3, 4]);
    expect(neighbourCounts(4, [2, 3, 4])).toEqual([3, 4]);
  });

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
        spreadM: 6,
        nearestShare: [0.5, 0.5],
        monkeySlides: 1,
        keeperSlides: 2,
      },
    ];
    const summary = summarize(results, { keeperSkill: 0.5, monkeySkill: 0.5 });
    expect(summary.divesPerCatch).toBe(2);
    expect(summary.monkeySlideRounds).toBe(1);
    const s: SuiteResult = { cells: [{ summary, results, runS: 1.5 }] };
    const meta = {
      date: '2026-01-01',
      command: 'harness',
      map: 'm',
      keepers: [2],
      rounds: 1,
      seed: 1,
      skills: [{ keeperSkill: 0.5, monkeySkill: 0.5 }],
      brain: 'team',
      homes: { m: 2 },
    };
    const md = reportMarkdown(meta, s);
    expect(md).toContain('Bot numbers, not tuning');
    expect(md).toContain('## Headline');
    expect(md).toContain('| 2       | 0.5   |');
    expect(flags([summary], meta.homes).join('\n')).toContain('catch 100%');
    const json = JSON.parse(prettyJson(reportData(meta, s)));
    expect(json.cells[0].summary.nearMiss).toEqual([0, 1, 0, 0, 0]);
    expect(json.cells[0].runS).toBe(1.5);
  });

  it('lists a map with several keeper counts as home and writes the sensitivity section (CTM15)', () => {
    const result = {
      mapId: 'm',
      keepers: 3,
      seed: 1,
      outcome: 'timeUp' as const,
      survivalS: 90,
      dives: 1,
      misses: 1,
      missGaps: [1.2],
      spreadM: 9,
      nearestShare: [0.4, 0.3, 0.3],
      monkeySlides: 1,
      keeperSlides: 1,
    };
    const skills = { keeperSkill: 0.8, monkeySkill: 0.8 };
    const summary = summarize([result], skills);
    const varied = summarize([{ ...result, outcome: 'caught' as const, survivalS: 20 }], skills);
    const s: SuiteResult = { cells: [{ summary, results: [result] }] };
    const meta = {
      date: '2026-01-01',
      command: 'harness',
      map: 'all',
      keepers: [3],
      rounds: 1,
      seed: 1,
      skills: [skills],
      brain: 'team',
      homes: { m: [3, 4] },
      name: 'c6',
      set: { blockDepthM: 9 },
    };
    const sens = [
      {
        key: 'pathWidth',
        label: 'Path width',
        factor: 1.2,
        values: { pathWidthM: 4.8 },
        summary: varied,
      },
    ];
    const md = reportMarkdown(meta, s, undefined, sens);
    expect(md).toContain('bot numbers for C6');
    expect(md).toContain(
      'Values changed for this run (`balance.ts` itself unchanged): `blockDepthM` 9',
    );
    expect(md).toContain('## m (the 3 and 4-keeper map)');
    expect(md).toMatch(/\| m +\| 3 +\| 0\.8 +\| 0% +\| 100% +\|/);
    expect(md).toContain('## Sensitivity (±20%)');
    expect(md).toMatch(/\| Base \(`balance.ts`\) +\| – +\| 100% · 90\.0 s \|/);
    expect(md).toMatch(/\| Path width \+20% +\| pathWidthM 4\.8 +\| 0% · 20\.0 s +\|/);
    const json = JSON.parse(prettyJson(reportData(meta, s, sens)));
    expect(json.sensitivity[0]).toMatchObject({ key: 'pathWidth', factor: 1.2, catchRate: 1 });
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
      for (const map of [R2, R4])
        for (const brain of ['team', 'legacy'] as const)
          for (const keepers of [1, 2, 4]) {
            const seed = keepers * 10;
            const sim = createSim(map, keepers);
            const bots = createBotSet(sim, { brain, keeperSkill: 0.2, monkeySkill: 0.2, seed });
            const inputs: Inputs = {
              monkey: { x: 0, z: 0, button: false },
              keepers: sim.state.keepers.map(() => ({ x: 0, z: 0, button: false })),
            };
            const end = ticks(BALANCE.headStartS) + ticks(20);
            while (sim.state.simPhase !== 'frozen' && sim.state.tick < end) {
              if (sim.state.simPhase === 'headStart' && sim.state.tick >= ticks(BALANCE.headStartS))
                sim.startChase();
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

describe('bots on zoo-r3 with 3 keepers, 50 rounds', () => {
  let result: SuiteResult;
  beforeAll(() => {
    result = suite(R3, 3, 50, 1);
  }, SLOW);

  it('keep the keepers spread out (mean pairwise spread ≥ the floor)', () => {
    const s = result.cells[0]!.summary;
    expect(s.rounds).toBe(50);
    expect(s.spreadM).toBeGreaterThanOrEqual(SPREAD_FLOOR_M);
  });

  it('have the monkey take a slide in at least 30% of rounds', () => {
    expect(result.cells[0]!.summary.monkeySlideRounds).toBeGreaterThanOrEqual(0.3);
  });
});

describe('bot routes in the sim', () => {
  it(
    'never cross a ledge or go up a slide, and never dive at a monkey well into a slide',
    () => {
      let steps = 0;
      let slid = 0;
      for (const [map, keepers] of [
        [R3, 3],
        [R4, 4],
      ] as const)
        for (let seed = 1; seed <= 4; seed++) {
          const sim = createSim(map, keepers);
          const bots = createBotSet(sim, { keeperSkill: 0.5, monkeySkill: 0.5, seed });
          const reaction = skillOf(0.5).reactionTicks;
          const inputs: Inputs = {
            monkey: { x: 0, z: 0, button: false },
            keepers: sim.state.keepers.map(() => ({ x: 0, z: 0, button: false })),
          };
          const bodies = () => [sim.state.monkey, ...sim.state.keepers];
          const sliding = (b: (typeof sim.state.keepers)[number] | typeof sim.state.monkey) =>
            'mode' in b ? b.slide : b.move;
          let prev = bodies().map((b) => ({ ...b.pos }));
          while (sim.state.simPhase !== 'frozen') {
            if (sim.state.simPhase === 'headStart' && sim.state.tick >= ticks(BALANCE.headStartS))
              sim.startChase();
            fillBotInputs(bots, sim.state, inputs);
            const was = bodies().map((b) => sliding(b) !== null);
            const monkeyMove = sim.state.monkey.move;
            for (const e of sim.step(inputs)) {
              if (e.type === 'slideStart') slid++;
              if (e.type === 'diveStart' && monkeyMove)
                expect(sim.state.tick - monkeyMove.start).toBeLessThanOrEqual(reaction + 2);
            }
            bodies().forEach((b, i) => {
              const now = sliding(b);
              if (now) {
                // On a slide: always downhill along its lane.
                const s = map.slides.find((x) => x.id === now.id)!;
                expect(s.fromH).toBeGreaterThan(s.toH);
              } else if (!was[i]) {
                // Walking: never across a ledge.
                expect(ledgeBetween(map, prev[i]!, b.pos)).toBe(false);
                steps++;
              }
            });
            prev = bodies().map((b) => ({ ...b.pos }));
          }
        }
      expect(steps).toBeGreaterThan(10_000);
      expect(slid).toBeGreaterThan(0);
    },
    SLOW,
  );
});
