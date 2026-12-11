// Roles and abilities as data (SPEC §6.8, §6.9, §9 "Penguin character", "Walkie-talkie ping",
// "Banana peel"): what each side can do and which phone button drives it, so a second animal or a
// second button is data, not a rewrite. v1: the monkey moves and climbs closed gates and vines; a
// keeper moves, dives and has the distance meter (decision #9).
import { BTN_CLIMB, BTN_DIVE, type Role } from '../shared/messages';

export type { Role };

export type AbilityId = 'move' | 'climb' | 'dive' | 'meter';

/** What a climb can go over (§6.8). Per animal: a penguin might slide instead (§9). */
export type ClimbTarget = 'gate' | 'vine';

/** A phone button slot. `secondary` is the room left for a v2 button (ping, banana peel). */
export interface ButtonSlot {
  slot: 'primary' | 'secondary';
  ability: AbilityId;
  /** Bit in the input tuple's buttons (src/shared/messages.ts). */
  bit: number;
  label: string;
}

export interface RoleDef {
  role: Role;
  abilities: readonly AbilityId[];
  /** Climb targets (monkey only). */
  climb: readonly ClimbTarget[];
  buttons: readonly ButtonSlot[];
}

export const ROLES: Readonly<Record<Role, RoleDef>> = {
  monkey: {
    role: 'monkey',
    abilities: ['move', 'climb'],
    climb: ['gate', 'vine'],
    buttons: [{ slot: 'primary', ability: 'climb', bit: BTN_CLIMB, label: 'CLIMB' }],
  },
  keeper: {
    role: 'keeper',
    abilities: ['move', 'dive', 'meter'],
    climb: [],
    buttons: [{ slot: 'primary', ability: 'dive', bit: BTN_DIVE, label: 'DIVE' }],
  },
};

export function hasAbility(role: Role, ability: AbilityId): boolean {
  return ROLES[role].abilities.includes(ability);
}
