// Calling out (SPEC §6.6 idle cycle, TF8-fix-1): while a merchant calls out to the crowd, NPCs within
// `merchants.callOut.radius` of his counter may turn and visit the stall even when it isn't on their
// list. The NPC brain asks this before its usual passing-a-stall detour (technique 3), so the pull reads
// only world state and imports no merchant code (no cycle).
import type { Content, StallId } from '../../../content/types';
import { STEP_MS, type World } from '../types';
import { toCustomerLine } from './browse';

/** True while the stall's merchant is calling out. */
export function callingOut(world: World, stall: StallId): boolean {
  return world.merchants.some((m) => m.stall === stall && m.desk?.task.k === 'callOut');
}

/**
 * This step's pull toward `stall` on a passer-by at (x, y) because its merchant is calling out:
 * `callOut.pullPerS` per second within `callOut.radius` of the counter, else 0. The NPC brain scales it
 * by the shopper's distractibility, so focused shoppers stay on their list.
 */
export function callOutPull(
  world: World,
  content: Content,
  stall: StallId,
  x: number,
  y: number,
): number {
  if (!callingOut(world, stall)) return 0;
  const c = content.balance.merchants.callOut;
  if (toCustomerLine(content.layout.stalls[stall]!, x, y) > c.radius) return 0;
  return (c.pullPerS * STEP_MS) / 1000;
}
