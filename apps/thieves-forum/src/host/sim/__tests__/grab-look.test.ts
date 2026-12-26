// Browsing and stealing look identical on the TV (SPEC §6.6, §6.11; TF2-fix-5): the same seeded sim runs
// twice with the same sticks, once with a thief who presses GRAB and once with a twin who only browses,
// and every step the two views must match. The twin is what a watcher would see of an honest customer, so
// any difference is a tell: pose, clip (gait sets its rate), facing, place, or an event on the TV.
import { afterEach, describe, expect, it } from 'vitest';
import { CONTENT } from '../../../content';
import {
  BAKERY,
  backTurned,
  noGlances,
  rig,
  waiting,
  withLedger,
} from '../merchants/__tests__/fixtures';
import { THEFT_HOOKS } from '../stalls';
import type { HoldResult } from '../../../shared/hold';
import type { SimCommand, Vec2 } from '../types';

afterEach(() => {
  THEFT_HOOKS.ledger = null;
});

/** One player's phone at a step: stick, button, commands. */
interface Act {
  move?: Vec2;
  hold?: boolean;
  commands?: SimCommand[];
}
type Script = (t: number) => Act;

interface Shot {
  /** The thief's view without its position, and everything else the TV gets: merchants, TV events. */
  look: string;
  tv: string;
  x: number;
  y: number;
  pose: string;
}

function play(script: Script, steps: number, steals: boolean, seen = false) {
  withLedger();
  const r = rig(1);
  noGlances(r);
  if (seen) waiting(r);
  else backTurned(r);
  // Beside the bakery's counter, inside its browse zone, already standing there.
  r.browse(1, BAKERY, 0.3);
  r.run(30);
  const slot = r.stall(BAKERY).slots.find((s) => s.row === 'counter' && s.item !== null)!.slot;
  const shots: Shot[] = [];
  const results: HoldResult[] = [];
  let held = 0;
  for (let t = 0; t < steps; t++) {
    const a = script(t);
    r.input.set('p1', {
      move: a.move ?? { x: 0, y: 0 },
      hold: steals && (a.hold ?? false),
      catch: false,
    });
    const press = steals && a.hold && !(t > 0 && script(t - 1).hold);
    const ev = r.step([
      ...(a.commands ?? []),
      ...(press ? [{ k: 'grab', player: 'p1', stall: BAKERY, slot } as const] : []),
    ]);
    for (const e of ev) if (e.ch === 'phone' && e.e === 'holdEnd') results.push(e.result);
    if (r.player(1).activity.k === 'holding') held++;
    const v = r.sim.view();
    shots.push({
      // A completed grab empties a counter spot: a visible act of the stall, not of the thief.
      look: JSON.stringify({ ...v.characters[0]!, x: 0, y: 0 }),
      tv: JSON.stringify([v.merchants, ev.filter((e) => e.ch === 'tv' && e.e !== 'stallChanged')]),
      x: v.characters[0]!.x,
      y: v.characters[0]!.y,
      pose: v.characters[0]!.pose,
    });
  }
  return { shots, results, held };
}

/**
 * Plays `script` with and without the theft and compares every step. `lag`: a press with the stick on
 * brakes for the one step its hold lasts, so gait may change a step (17 ms) sooner than the twin's.
 */
function twins(script: Script, steps: number, { seen = false, lag = 0 } = {}) {
  const thief = play(script, steps, true, seen);
  const twin = play(script, steps, false, seen);
  thief.shots.forEach((s, t) => {
    const o = twin.shots[t]!;
    const later = twin.shots[Math.min(t + lag, steps - 1)]!;
    expect(s.tv, `step ${t}`).toBe(o.tv);
    expect([o.look, later.look], `step ${t}`).toContain(s.look);
    // At most one step of walking, about a pixel.
    expect(Math.hypot(s.x - o.x, s.y - o.y), `step ${t}`).toBeLessThan(0.03);
  });
  return thief;
}

const RIGHT = { x: 0.6, y: 0 };

describe('a GRAB hold looks exactly like browsing (SPEC §6.6, §6.11)', () => {
  it('standing at the counter: start, hold and completion', () => {
    const { shots, results, held } = twins((t) => ({ hold: t >= 20 && t < 260 }), 300);
    expect(results).toEqual(['complete']);
    expect(held).toBeGreaterThan(60);
    expect(new Set(shots.map((s) => s.pose))).toEqual(new Set(['browse']));
  });

  it('let go part-way', () => {
    const { results, held } = twins((t) => ({ hold: t >= 20 && t < 60 }), 120);
    expect(results).toEqual(['cancelled']);
    expect(held).toBeGreaterThan(30);
  });

  it('refused while the merchant looks on (a spent press)', () => {
    const { results, held } = twins((t) => ({ hold: t >= 20 && t < 60 }), 120, { seen: true });
    expect(results).toEqual(['cancelled']);
    expect(held).toBe(0);
  });

  it('pressed at any moment of stopping, or while still walking along the counter', () => {
    let held = 0;
    // The stick is let go at step 40; the press lands from well before to well after it.
    for (let at = 34; at <= 60; at++)
      held += twins((t) => ({ move: t < 40 ? RIGHT : undefined, hold: t >= at }), 110, {
        lag: 1,
      }).held;
    expect(held).toBeGreaterThan(500);
  });

  it('a nudge of the stick just before the press: it turns back to the counter like a browser', () => {
    for (const press of [21, 22])
      twins((t) => ({ move: t === 21 ? RIGHT : undefined, hold: t >= press }), 90);
  });

  it('broken by walking off', () => {
    const { results } = twins((t) => ({ move: t >= 60 ? RIGHT : undefined, hold: t >= 20 }), 120);
    expect(results).toEqual(['cancelled']);
  });
});

describe('other waits at a counter look like browsing', () => {
  it('with the dialog open, and while he fetches after an Ask about', () => {
    withLedger();
    const r = rig(1);
    noGlances(r);
    r.browse(1, BAKERY);
    const m = r.merchant(BAKERY);
    const poses = { dialog: new Set<string>(), ask: new Set<string>() };
    const dialog = () => m.desk!.task.k === 'serve' && m.desk!.task.dialog;
    for (let t = 0; t < 600 && !dialog(); t++) r.step();
    expect(dialog()).toBe(true);
    for (let t = 0; t < 60 && dialog(); t++) {
      r.step();
      poses.dialog.add(r.player(1).pose);
    }
    const slot = r.stall(BAKERY).slots.find((s) => s.row === 'shelf' && s.item !== null)!.slot;
    r.step([{ k: 'dialog', player: 'p1', pick: 'ask', slot }]);
    expect(m.desk!.task.k).not.toBe('serve');
    const max = Math.round((CONTENT.balance.merchants.askAboutMs[1] / 1000) * 60);
    for (let t = 0; t < max; t++) {
      r.step();
      poses.ask.add(r.player(1).pose);
    }
    expect([...poses.dialog]).toEqual(['browse']);
    expect([...poses.ask]).toEqual(['browse']);
  });
});
