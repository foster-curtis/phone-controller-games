// Room roster (SPEC §6.1, §6.13, §6.14, §9 "bench"): listed players in join order, the cap as one
// value (`Room.cap`), player colors (lowest free in brand order), keeper looks (random by default
// from the seeded RNG, decision #65), the leader (earliest connected, no snap-back) and Start
// (3+ players, everyone Ready). Pure functions over the room.
import type { Rng } from '@pcg/game-kit';
import { KEEPER_LOOKS, MIN_PLAYERS } from '../../shared/messages';
import { PLAYER_COLOR_IDS, type PlayerColorId } from '../../shared/theme';
import { roundPool, settleCycle } from './pick';
import type { Player, Room } from './types';

/** The first brand color nobody listed holds (null when all five are taken). */
export function lowestFreeColor(players: readonly Player[]): PlayerColorId | null {
  return PLAYER_COLOR_IDS.find((c) => !players.some((p) => p.color === c)) ?? null;
}

export interface NewPlayer {
  id: string;
  key: string;
  name: string;
  bot?: boolean;
  waiting?: boolean;
}

/** Adds a listed player; null when the room is at its cap. */
export function addPlayer(room: Room, np: NewPlayer, rng: Rng): Player | null {
  const color = lowestFreeColor(room.players);
  if (room.players.length >= room.cap || color === null) return null;
  const p: Player = {
    id: np.id,
    key: np.key,
    name: np.name,
    color,
    look: rng.pick(KEEPER_LOOKS),
    lookRandom: true,
    monkeyToggle: false,
    beenMonkey: false,
    ready: !!np.bot,
    connected: true,
    waiting: !!np.waiting,
    joinIndex: room.nextJoinIndex++,
    ...(np.bot ? { bot: true } : {}),
  };
  room.players.push(p);
  return p;
}

/** Full removal: off the list and out of the rotation history (§6.3), which may reset the cycle. */
export function removePlayer(room: Pick<Room, 'players' | 'leader'>, id: string): void {
  room.players = room.players.filter((p) => p.id !== id);
  room.leader = resolveLeader(room.leader, room.players);
  settleCycle(room.players);
}

/** Keeps a connected leader; otherwise the earliest-joined connected human (bots never lead). */
export function resolveLeader(current: string | null, players: readonly Player[]): string | null {
  const candidates = players.filter((p) => p.connected && !p.bot);
  if (current !== null && candidates.some((p) => p.id === current)) return current;
  let best: Player | null = null;
  for (const p of candidates) if (!best || p.joinIndex < best.joinIndex) best = p;
  return best?.id ?? null;
}

/** Start: MIN_PLAYERS+ in the pool and every one of them Ready (§6.2, §6.14). */
export function canStart(room: Room): boolean {
  const pool = roundPool(room.players);
  return pool.length >= MIN_PLAYERS && pool.length <= room.cap && pool.every((p) => p.ready);
}

/** A random look is rolled again each round; a chosen look stays (decision #65). */
export function rollLooks(players: readonly Player[], rng: Rng): void {
  for (const p of players) if (p.lookRandom) p.look = rng.pick(KEEPER_LOOKS);
}
