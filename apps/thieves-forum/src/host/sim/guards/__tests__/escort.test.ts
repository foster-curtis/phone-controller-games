// The march to the stocks (SPEC §6.13, §7 Guard escort speed; TF9-fix-1): the escort runs at its own
// speed, at least 1.5 × the patrol walk, for the guard and the marched thief alike, so a cross-map
// march arrives proportionally sooner than it did at the walk speed.
import { describe, expect, it } from 'vitest';
import { CONTENT } from '../../../../content';
import type { Content } from '../../../../content/types';
import { roundStart } from '../../__tests__/helpers';
import { attachLedger } from '../../catches';
import { STEP_MS } from '../../types';
import { createSim } from '../../world';
import { spawnPatrolGuard } from '../index';
import { fakeLedger, place } from './fixtures';

const b = CONTENT.balance;

/** Content whose march runs at `escortSpeed` (everything else as shipped). */
function withEscort(escortSpeed: number): Content {
  return { ...CONTENT, balance: { ...b, guards: { ...b.guards, escortSpeed } } };
}

/** Catches a thief on the far side of the lower lane and counts ticks from the march to the stocks. */
function marchTicks(content: Content): { ticks: number; guardMax: number; thiefMax: number } {
  const sim = createSim(roundStart(1, 1, [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]), content);
  const w = sim.world;
  w.phase = 'play';
  w.phaseEndsAt = 1_000_000;
  w.plannedNpcs = 0;
  sim.step();
  w.guards.length = 0;
  attachLedger(w, fakeLedger());
  const g = spawnPatrolGuard(sim.context(), 0);
  const thief = w.characters.find((c) => c.id === 1)!;
  place(g, 24, 31.5);
  place(thief, 24.6, 31.5);
  g.mode = { k: 'chase', thief: 1, lastSeen: { x: 24.6, y: 31.5 }, unseenTicks: 0 };
  let start = -1;
  let guardMax = 0;
  let thiefMax = 0;
  for (let i = 0; i < 60 * 40; i++) {
    sim.step();
    if (start < 0 && thief.activity.k === 'marched') start = w.tick;
    if (start >= 0) {
      guardMax = Math.max(guardMax, Math.hypot(g.vx, g.vy));
      thiefMax = Math.max(thiefMax, Math.hypot(thief.vx, thief.vy));
    }
    if (sim.events().some((e) => e.e === 'stocksIn'))
      return { ticks: w.tick - start, guardMax, thiefMax };
  }
  throw new Error('the march never reached the stocks');
}

describe('escort to the stocks (SPEC §6.13, §7; TF9-fix-1)', () => {
  it('marches at ≥ 1.5 × the patrol walk', () => {
    // The march used to run at the patrol walk; 1e-9 absorbs float rounding (2.4 / 1.6).
    expect(b.guards.escortSpeed / b.guards.walkSpeed).toBeGreaterThanOrEqual(1.5 - 1e-9);
  });

  it('a cross-map march arrives proportionally sooner, guard and thief both at the escort speed', () => {
    const before = marchTicks(withEscort(b.guards.walkSpeed));
    const after = marchTicks(CONTENT);
    // The old march finished on foot, not by the 20 s give-up.
    expect(before.ticks * STEP_MS).toBeLessThan(20_000);
    const ratio = b.guards.escortSpeed / b.guards.walkSpeed;
    // Arrival time scales with 1 / speed (a little slack for the start-up and the final step).
    expect(after.ticks).toBeLessThanOrEqual(Math.ceil((before.ticks / ratio) * 1.1));
    expect(after.guardMax).toBeCloseTo(b.guards.escortSpeed, 5);
    expect(after.thiefMax).toBeGreaterThanOrEqual(b.guards.escortSpeed);
    expect(before.thiefMax).toBeLessThan(b.guards.escortSpeed);
  });
});
