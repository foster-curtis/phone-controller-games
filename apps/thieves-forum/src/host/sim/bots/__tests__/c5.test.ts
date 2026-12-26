// Economy harness under the C5 rules (BUILD_PLAN TF17-fix-4; SPEC §6.6–§6.8, §11 #49): E2 bots see the
// greyed GRAB and never start a steal while seen; E1 a glance wind-up is let go of in time.
import { rngStream } from '@pcg/game-kit';
import { describe, expect, it, vi } from 'vitest';
import { CONTENT } from '../../../../content';
import { createBotPolicy } from '../brain';
import { runHarness, SPOTS } from '../harness';
import { PRESET_WEIGHTS } from '../index';
import { BOT_TUNING } from '../tuning';
import { createSim } from '../../world';
import { stalls } from '../../stalls';
import { STEP_MS, type PlayerInput, type SimCommand } from '../../types';

// These tests simulate up to whole rounds, seconds each on an idle machine and several times that on a
// loaded one. Nothing they check depends on wall-clock time, so Vitest's 5 s limit is raised (TF2-fix-4).
vi.setConfig({ testTimeout: 30_000 });

const thief = (skill: number) => ({ id: 'thief', skill, weights: PRESET_WEIGHTS.thief! });

describe('TF17-fix-4: bots under the C5 rules (SPEC §11 #49)', () => {
  it('E2: a bot at the counter never presses GRAB while its phone shows it greyed', () => {
    // Bots at the counter of every kind of merchant moment; each press is checked against the view.
    let presses = 0;
    let watched = 0;
    for (const seed of [1, 2, 3]) {
      const sim = createSim({
        seed,
        round: 1,
        players: [{ id: 'p1', side: { kind: 'player', id: 'p1' } }],
        openStalls: [0, 1, 2, 3, 4, 5],
        guards: 0,
      });
      const w = sim.world;
      const bot = createBotPolicy({
        id: 'grabber',
        skill: 0,
        weights: { grab: 1, pickpocket: 0, trade: 0, toss: 0, tip: 0, catch: 0 },
      });
      const rng = rngStream(seed, 'bot:p1');
      for (let i = 0; i < 90_000 / STEP_MS; i++) {
        const d = bot.decide(w, 'p1', rng);
        const me = w.characters.find((c) => c.control.k === 'player')!;
        for (const c of d.commands) {
          if (c.k !== 'grab') continue;
          presses++;
          expect(stalls.view(w, c.stall, me.id, CONTENT).watched).toBeUndefined();
        }
        for (const s of w.stalls)
          if (s.open && me.browseAt === s.id && stalls.view(w, s.id, me.id, CONTENT).watched)
            watched++;
        const cmds: SimCommand[] = d.commands;
        sim.step(new Map<string, PlayerInput>([['p1', d.input]]), cmds);
      }
    }
    expect(presses).toBeGreaterThan(3);
    expect(watched).toBeGreaterThan(0); // the greyed state did come up at its counters
  }, 60_000);

  it('E2: no hold starts in the merchant front arc over a harness run', () => {
    const run = runHarness({
      players: 4,
      seeds: [3],
      rounds: 1,
      bots: [thief(0.2)],
      roundMs: 90_000,
    });
    const sum = (f: (p: (typeof run.players)[number]) => number) =>
      run.players.reduce((a, p) => a + f(p), 0);
    expect(sum((p) => p.holds.grab.started)).toBeGreaterThan(0);
    expect(sum((p) => p.methods['counter:faced'].attempts)).toBe(0);
    // Every caught hold is booked to what caught it.
    for (const k of ['grab', 'pickpocket'] as const)
      expect(
        sum((p) => {
          const s = p.detail.spotted[k];
          return SPOTS.reduce((n, h) => n + s[h], 0);
        }),
      ).toBe(sum((p) => p.holds[k].caught));
  }, 60_000);

  it('E1: a middling bot’s reaction fits the longer wind-up, for merchants and shoppers', () => {
    const { min, max } = BOT_TUNING.reactMs;
    const slowest = (min + max) / 2 + BOT_TUNING.reactJitterMs;
    expect(slowest).toBeLessThan(CONTENT.balance.merchants.windupMs);
    expect(slowest).toBeLessThan(CONTENT.balance.npcGlance.windupMs);
  });
});
