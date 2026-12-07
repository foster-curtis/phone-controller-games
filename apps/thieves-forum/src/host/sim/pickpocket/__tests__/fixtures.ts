// Test fixtures for pickpocketing and tip-offs (SPEC §6.8, §6.13): a quiet play-phase sim with player
// characters and a fake ledger (guards/__tests__/fixtures.ts), standalone NPC copies, and a runner for
// the steps these rules touch (input → holds → guards → pickpocket → catches → movement) with inputs.
import { stepInput } from '../../input';
import * as catches from '../../catches';
import * as guards from '../../guards';
import { harness as guardHarness, type Harness } from '../../guards/__tests__/fixtures';
import * as holds from '../../holds';
import { stepMovement } from '../../movement';
import type { Character, PlayerInput, SimCommand, SimEvent } from '../../types';
import { step } from '../index';

export const UPPER_Y = 14;

export interface PHarness extends Harness {
  /** A standalone NPC (its own mind) at (x, y), facing `facing`. */
  npcAt(x: number, y: number, facing?: number, purse?: number): Character;
  /** Runs input → holds → guards → pickpocket → catches → movement `n` times with these inputs. */
  tick(n?: number, inputs?: Map<string, PlayerInput>, commands?: SimCommand[]): SimEvent[];
}

export const holdIn = (hold = true, move = { x: 0, y: 0 }): PlayerInput => ({
  move,
  hold,
  catch: false,
});

export function harness(players = 2): PHarness {
  const h = guardHarness(players) as PHarness;
  const w = h.sim.world;
  h.npcAt = (x, y, facing = 0, purse = 40) => {
    const base = w.characters[0]!;
    const c: Character = {
      ...structuredClone(base),
      id: w.nextId++,
      x,
      y,
      facing,
      control: { k: 'npc' },
      side: null,
      activity: { k: 'free' },
      hotUntil: -1,
      holdEndedAt: -1,
    };
    c.npc.purse = purse;
    c.npc.alertUntil = -1;
    c.npc.glance = null;
    w.characters.push(c);
    return c;
  };
  h.tick = (n = 1, inputs = new Map(), commands = []) => {
    const all: SimEvent[] = [];
    for (let i = 0; i < n; i++) {
      w.events.length = 0;
      const ctx = { ...h.sim.context(), inputs, commands: i === 0 ? commands : [] };
      stepInput(ctx);
      holds.step(ctx);
      guards.step(ctx);
      step(ctx);
      catches.step(ctx);
      stepMovement(ctx);
      all.push(...w.events);
      w.tick += 1;
    }
    return all;
  };
  return h;
}

export const phoneOf = (events: SimEvent[], player: string) =>
  events.filter((e) => e.ch === 'phone' && e.player === player);
export const tvOf = (events: SimEvent[]) => events.filter((e) => e.ch === 'tv');
