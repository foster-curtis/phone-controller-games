// Merchant glance timing, suspicion and target (SPEC §6.6, §7): a random base interval per glance (4–8 s),
// made shorter by "just browsing" suspicion of a customer at his counter: the glance rate is ×2 at first
// and decays linearly back to ×1 over `suspicion.decayMs`; and whom he glances at (TF8-fix-1). Pure
// functions, so the rules test headless. TF8-fix-4 (SPEC §11 #47): the interval range is a parameter (the
// serving glance and the away glance-back use their own ranges).
import type { Rng } from '@pcg/game-kit';
import type { Balance } from '../../../content/types';
import type { EntityId, Merchant, Tick } from '../types';

/** The glance-rate multiplier for one suspicion entry at `tick` (1 = none left). */
export function suspicionFactor(
  until: Tick,
  tick: Tick,
  glanceMult: number,
  decayTicks: number,
): number {
  const left = Math.min(1, Math.max(0, (until - tick) / Math.max(1, decayTicks)));
  return 1 + (glanceMult - 1) * left;
}

/** The strongest suspicion he holds of anyone in `present` now, and who it is (null = nobody). */
export function strongestSuspicion(
  m: Pick<Merchant, 'suspicion'>,
  present: readonly EntityId[],
  tick: Tick,
  glanceMult: number,
  decayTicks: number,
): { of: EntityId | null; factor: number } {
  let best: { of: EntityId | null; factor: number } = { of: null, factor: 1 };
  for (const s of m.suspicion) {
    if (!present.includes(s.of)) continue;
    const f = suspicionFactor(s.until, tick, glanceMult, decayTicks);
    if (f > best.factor || (f === best.factor && best.of !== null && s.of < best.of)) {
      best = { of: s.of, factor: f };
    }
  }
  return best;
}

/**
 * Ticks to the next glance: a fresh interval from `rng`, divided by the suspicion factor. `range`
 * defaults to the base interval (TF8-fix-4: the serving or away-glance range, SPEC §7, §11 #47).
 */
export function glanceIntervalTicks(
  rng: Rng,
  b: Balance['merchants'],
  factor: number,
  ticks: (ms: number) => Tick,
  range: readonly [number, number] = b.glanceIntervalMs,
): Tick {
  const [lo, hi] = range;
  const base = lo + (hi - lo) * rng.next();
  return Math.max(1, Math.round(ticks(base) / factor));
}

/** One character at his counter, as the glance target rule sees it (TF8-fix-1). */
export interface GlanceCandidate {
  id: EntityId;
  /** Driven by a phone (`control: player`). */
  player: boolean;
  /** Holding a GRAB at his stall. */
  grabbing: boolean;
  /** The customer he's standing facing (serving, showing, nodding to). */
  faced: boolean;
  /** Distance from him, tiles. */
  d: number;
}

/**
 * Whom a glance is aimed at (SPEC §6.6, TF8-fix-1), or null for no glance: always someone at his
 * counter he isn't facing (a grab at his stall counts even face to face), never empty space. If any
 * player is at his counter the target is a player (the grabbing one, else the nearest) and NPCs are
 * never targeted; with no player there he glances at the nearest NPC customer. Ties break by id.
 */
export function pickGlanceTarget(at: readonly GlanceCandidate[]): EntityId | null {
  const better = (a: GlanceCandidate, b: GlanceCandidate) =>
    a.grabbing !== b.grabbing ? a.grabbing : a.d !== b.d ? a.d < b.d : a.id < b.id;
  const players = at.some((c) => c.player);
  let best: GlanceCandidate | null = null;
  for (const c of at) {
    if (c.player !== players) continue;
    if (c.faced && !c.grabbing) continue;
    if (best === null || better(c, best)) best = c;
  }
  return best?.id ?? null;
}
