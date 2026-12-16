// Roles and abilities as data (SPEC §6.8, §6.9, §9 "Penguin character", "Walkie-talkie ping",
// "Banana peel"): what each side can do and which phone button drives it, so a second animal or a
// second button is data, not a rewrite. v1: the monkey only moves, with no action button (decision
// #68; its free primary slot is room for §9's banana peel); a keeper moves, dives and has the
// distance meter (decision #9). Slides are map geometry, for everyone (§6.5), not an ability.
import { BTN_DIVE, type Role } from '../shared/messages';

export type { Role };

export type AbilityId = 'move' | 'dive' | 'meter';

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
  buttons: readonly ButtonSlot[];
}

export const ROLES: Readonly<Record<Role, RoleDef>> = {
  monkey: {
    role: 'monkey',
    abilities: ['move'],
    buttons: [],
  },
  keeper: {
    role: 'keeper',
    abilities: ['move', 'dive', 'meter'],
    buttons: [{ slot: 'primary', ability: 'dive', bit: BTN_DIVE, label: 'DIVE' }],
  },
};

export function hasAbility(role: Role, ability: AbilityId): boolean {
  return ROLES[role].abilities.includes(ability);
}
