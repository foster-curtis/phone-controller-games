// Pickpocket arcs (SPEC §6.8, §7 "Citizen front arc"; §11 #42): behind someone within reach (where a
// pickpocket starts and must stay), and a citizen's front arc (facing the thief = a catch). Plain
// geometry with no system imports, so the hold machine can test a pocket hold without importing the
// pickpocket step (which imports the machine).
import type { Balance } from '../../../content/types';
import { angleDiff, dist } from '../geometry';
import type { Character } from '../types';

type Body = Pick<Character, 'x' | 'y' | 'facing'>;

/** `actor` stands behind `victim` within reach: within `behindDeg` of the victim's back (SPEC §6.8). */
export function isBehind(actor: Body, victim: Body, b: Balance): boolean {
  const d = dist(actor.x, actor.y, victim.x, victim.y);
  if (d > b.pickpocket.reach || d < 1e-6) return false;
  const back = victim.facing + Math.PI;
  const toActor = Math.atan2(actor.y - victim.y, actor.x - victim.x);
  return Math.abs(angleDiff(toActor, back)) <= (b.pickpocket.behindDeg * Math.PI) / 180 + 1e-9;
}

/** `other` is inside `watcher`'s front arc (±`npcGlance.frontArcDeg` of its facing; SPEC §7). */
export function inFrontArc(watcher: Body, other: Body, b: Balance): boolean {
  if (dist(watcher.x, watcher.y, other.x, other.y) < 1e-6) return false;
  const to = Math.atan2(other.y - watcher.y, other.x - watcher.x);
  return (
    Math.abs(angleDiff(to, watcher.facing)) <= (b.npcGlance.frontArcDeg * Math.PI) / 180 + 1e-9
  );
}
