// Lifecycle API (SPEC §6.2, §6.10, §6.11, §6.18): outfits, crowd size, walk-on joins, takeover, leave.
// `assignOutfit` is one function callable mid-round (SPEC §9 outfit-stall prep).
// Frozen at TF0 (BUILD_PLAN §3): additive changes only.
import type { Rng } from '@pcg/game-kit';
import type { EntryId, Outfit, OutfitPool, Vec2 } from '../../../content/types';
import type { EntityId, PlayerId, Tick } from '../types';

/** Draws a fresh outfit from the shared pool (players and NPCs alike, SPEC §6.11). */
export type AssignOutfit = (rng: Rng, pool: OutfitPool) => Outfit;

/** The planned NPC count and its tolerance band (SPEC §6.10). */
export interface CrowdBand {
  planned: number;
  min: number;
  max: number;
}

// ---- TF16 additions (SPEC §6.14, §6.18) --------------------------------------------------------

/** A mid-round join walking on (SPEC §6.18): control passes to the phone at `handOffAt`. */
export interface WalkOnRecord {
  player: PlayerId;
  entry: EntryId;
  handOffAt: Tick;
  /** The phone has control (the hand-off happened). */
  done: boolean;
}

/** A player running from the rush (SPEC §6.14): their way off the map, next waypoint first. */
export interface FleeRecord {
  character: EntityId;
  path: Vec2[];
}

/** The end-of-round guard rush (SPEC §6.14 round transition). */
export interface RushState {
  /** The round's top earners' characters; the main guard charges the first. */
  top: EntityId[];
  /** Tick the rush began, or −1 until the lifecycle step sets it up. */
  startedAt: Tick;
  /** Who each rushing guard chases (null = the nearest player). */
  targets: { guard: EntityId; target: EntityId | null }[];
  /** Players running off the map; empty until they react. */
  fleeing: FleeRecord[];
}

/** The lifecycle step's own round state (`World.lifecycle`, TF16 contract+). */
export interface LifecycleState {
  /** This round's walk-ons: each took an NPC's place in the crowd budget (SPEC §6.18). */
  walkOns: WalkOnRecord[];
  /** Leavers still caught, marched or in the stocks; they walk off once free. */
  leaving: PlayerId[];
  rush: RushState | null;
}
