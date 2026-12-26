// Economy harness under the C5 follow-up rules (BUILD_PLAN TF17-fix-5; SPEC §6.6, §6.8, §11 #51, #52): F1
// and F3 bots let go at a merchant's turn warning, a victim's and a bystander's, or, under the second
// policy, hold on when the bar fills first; F2 no restock trip starts with a player at the counter; the
// report's first section.
import { rngStream } from '@pcg/game-kit';
import { describe, expect, it, vi } from 'vitest';
import type { Hold, World } from '../../types';
import { createBotPolicy } from '../brain';
import { C5_REPORT } from '../c5Report';
import {
  beyondChance,
  buildFollowUp,
  followUpMarkdown,
  overLine,
  POLICIES,
  range95,
  SKILLS,
} from '../followUp';
import { runHarness, SPOTS, WINDUPS, type HarnessRun } from '../harness';
import { PRESET_WEIGHTS } from '../index';
import { createSim } from '../../world';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const only = (k: 'grab' | 'pickpocket', holdsOn?: boolean) => ({
  id: k,
  skill: 1,
  weights: { grab: 0, pickpocket: 0, trade: 0, toss: 0, tip: 0, catch: 0, [k]: 1 },
  ...(holdsOn ? { holdsOn } : {}),
});

/**
 * Plays one bot until a steal of its runs, then freezes the world, shows it a warning ending `leftMs`
 * from now with the bar `barMs` from full, and returns whether it still holds after 700 ms (any skill 1
 * reaction).
 */
function holdsThrough(
  k: 'grab' | 'pickpocket',
  holdsOn: boolean,
  barMs: number,
  leftMs: number,
  warn: (w: World, h: Hold, me: number, until: number) => void,
): boolean {
  const sim = createSim({
    seed: 4,
    round: 1,
    players: [{ id: 'p1', side: { kind: 'player', id: 'p1' } }],
    openStalls: [0, 1, 2, 3, 4, 5],
    guards: 0,
  });
  const w = sim.world;
  const bot = createBotPolicy(only(k, holdsOn));
  const rng = rngStream(4, 'bot:p1');
  const ticks = (ms: number) => Math.round((ms * 60) / 1000);
  let live: Hold | undefined;
  for (let i = 0; i < ticks(120_000) && !live; i++) {
    const d = bot.decide(w, 'p1', rng);
    sim.step(new Map([['p1', d.input]]), d.commands);
    live = w.holds.find((h) => h.result === null);
  }
  expect(live).toBeDefined();
  // Nobody else is warning it.
  for (const m of w.merchants) m.glance = null;
  for (const c of w.characters) c.npc.glance = null;
  const me = w.characters.find((c) => c.control.k === 'player')!;
  live!.endTick = w.tick + ticks(barMs);
  warn(w, live!, me.id, w.tick + ticks(leftMs));
  let hold = true;
  for (let i = 0; i < ticks(700); i++) {
    hold = bot.decide(w, 'p1', rng).input.hold;
    w.tick++;
  }
  return hold;
}

const merchantTurns = (w: World, h: Hold, _me: number, until: number) => {
  const m = w.merchants.find((x) => h.target.k === 'item' && x.stall === h.target.stall)!;
  m.glance = { stage: 'windup', at: null, until }; // the tell of a turn: aimed at nobody (§6.6)
};
const victimTurns = (w: World, h: Hold, me: number, until: number) => {
  const v = w.characters.find((c) => h.target.k === 'pocket' && c.id === h.target.victim)!;
  v.npc.glance = { stage: 'windup', at: me, until, hold: h.id };
};
const bystanderTurns = (w: World, h: Hold, me: number, until: number) => {
  const v = h.target.k === 'pocket' ? h.target.victim : -1;
  const by = w.characters.find((c) => c.control.k === 'npc' && c.id !== v)!;
  by.npc.glance = { stage: 'windup', at: me, until, hold: h.id };
};

describe('TF17-fix-5: bots answer the warnings (SPEC §11 #51)', () => {
  for (const [name, k, warn] of [
    ['F1: a merchant about to turn', 'grab', merchantTurns],
    ['F3: a victim about to turn', 'pickpocket', victimTurns],
    ['F3: a bystander who noticed', 'pickpocket', bystanderTurns],
  ] as const) {
    it(`${name}: lets go by default, even when the bar would fill first`, () => {
      expect(holdsThrough(k, false, 900, 1200, warn)).toBe(false);
    }, 30_000);
    it(`${name}: the second policy holds on only when the bar fills first`, () => {
      expect(holdsThrough(k, true, 900, 1200, warn)).toBe(true);
      expect(holdsThrough(k, true, 1300, 1200, warn)).toBe(false);
    }, 30_000);
  }
});

const play = (skill: number, holdsOn: boolean): HarnessRun =>
  runHarness({
    players: 2,
    seeds: [5],
    rounds: 1,
    bots: [{ id: 'thief', skill, weights: PRESET_WEIGHTS.thief!, ...(holdsOn ? { holdsOn } : {}) }],
    roundMs: 60_000,
  });

describe('TF17-fix-5: what the harness counts', () => {
  const run = runHarness({
    players: 4,
    seeds: [3],
    rounds: 1,
    bots: [{ id: 'thief', skill: 0.2, weights: PRESET_WEIGHTS.thief! }],
    roundMs: 90_000,
  });

  it('F1: counts the merchants’ warnings, and books every caught hold once', () => {
    const { windups } = run.rounds[0]!;
    expect(Object.keys(windups)).toEqual([...WINDUPS]);
    expect(windups.turn).toBeGreaterThan(0);
    for (const k of ['grab', 'pickpocket'] as const)
      for (const p of run.players)
        expect(SPOTS.reduce((n, h) => n + p.detail.spotted[k][h], 0)).toBe(p.holds[k].caught);
  });

  it('F2: no restock trip sets off with a player at the counter', () => {
    const { restock } = run.rounds[0]!.trips;
    expect(restock.trips).toBeGreaterThan(0);
    expect(restock.withPlayer).toBe(0);
  });
});

describe('TF17-fix-5: the before-and-after section', () => {
  it('compares both policies at three skills with the C5 report', () => {
    for (const p of POLICIES) expect(Object.keys(C5_REPORT[p])).toEqual(SKILLS.map(String));
    const md = followUpMarkdown(
      buildFollowUp({
        letsGo: new Map(SKILLS.map((k) => [k, play(k, false)])),
        holdsOn: new Map(SKILLS.map((k) => [k, play(k, true)])),
      }),
    ).join('\n');
    for (const h of [
      '## Is stealing fair now?',
      '### Per method, before and after',
      '**Lets go at every warning**',
      '**Holds on when the bar fills first**',
      '### Catches with no warning',
      '### Methods over about 70%, and one fix each',
      '### Warnings on the TV',
    ])
      expect(md).toContain(h);
    expect(md).not.toMatch(/NaN|undefined/);
  }, 60_000);

  it('calls a change real only beyond chance, and states a sample’s range', () => {
    expect(beyondChance(39, 100, 7, 100)).toBe(true);
    expect(beyondChance(8, 11, 9, 10)).toBe(false); // too few to tell
    expect(beyondChance(0, 0, 9, 10)).toBe(false);
    const [lo, hi] = range95(9, 10);
    expect(lo).toBeCloseTo(0.596, 2);
    expect(hi).toBeCloseTo(0.982, 2);
  });

  it('puts a method over the line at any one skill or over all three', () => {
    const base = C5_REPORT.holdsOn['0.5']!;
    const with_ = (x: readonly [number, number, number]) => ({
      ...base,
      methods: { askWindow: x },
    });
    expect(overLine({ a: with_([10, 8, 0]), b: with_([90, 30, 0]) })).toEqual(['askWindow']);
    expect(overLine({ a: with_([9, 9, 0]), b: with_([90, 30, 0]) })).toEqual([]);
  });
});
