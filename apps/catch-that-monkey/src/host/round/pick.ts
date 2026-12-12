// Picking the monkey (SPEC §6.3): random among eligible volunteers, with fair rotation. The room
// remembers who has been the monkey this cycle (`Player.beenMonkey`); the cycle resets the moment
// no eligible volunteer is left, checked after every change (toggles, joins, leaves, picks), not
// only at pick time. Pure functions over the player list.
import type { Rng } from '@pcg/game-kit';
import type { Player } from './types';

/** Players who can take part in the next round: connected and not waiting (§6.14). */
export function roundPool(players: readonly Player[]): Player[] {
  return players.filter((p) => p.connected && !p.waiting).sort((a, b) => a.joinIndex - b.joinIndex);
}

/**
 * The §6.3 reset: when some pool player volunteers and every volunteer has been the monkey this
 * cycle, the whole room's history clears. With no volunteers there is nothing to reset on (the
 * no-volunteer pick handles its own exhaustion). Returns whether it reset.
 */
export function settleCycle(players: readonly Player[]): boolean {
  const volunteers = roundPool(players).filter((p) => p.monkeyToggle);
  if (volunteers.length === 0 || volunteers.some((p) => !p.beenMonkey)) return false;
  for (const p of players) p.beenMonkey = false;
  return true;
}

/**
 * Who the next pick chooses from, in join order: volunteers not yet the monkey; with nobody toggled
 * on, every pool player not yet the monkey; if all have been, everyone (the pick resets the cycle).
 */
export function monkeyCandidates(players: readonly Player[]): Player[] {
  const pool = roundPool(players);
  const volunteers = pool.filter((p) => p.monkeyToggle);
  const from = volunteers.length > 0 ? volunteers : pool;
  const fresh = from.filter((p) => !p.beenMonkey);
  return fresh.length > 0 ? fresh : from;
}

/** Picks the monkey (null for an empty pool). Doesn't mark it: the round's end does. */
export function pickMonkey(players: readonly Player[], rng: Rng): Player | null {
  settleCycle(players);
  const candidates = monkeyCandidates(players);
  if (candidates.length === 0) return null;
  if (candidates.every((p) => p.beenMonkey)) for (const p of players) p.beenMonkey = false;
  return rng.pick(candidates);
}

/** A finished round counts for its monkey; the cycle may reset at once. */
export function markMonkey(players: readonly Player[], id: string): void {
  const p = players.find((q) => q.id === id);
  if (p) p.beenMonkey = true;
  settleCycle(players);
}
