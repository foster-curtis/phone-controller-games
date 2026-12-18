// PICK UP on the main button (SPEC §6.9, §6.17; §11 #41): near a coin lying on the ground (within
// `coins.pickUpReach`, nobody already picking it up), free to act, in play. The same rule the sim's
// `pickUp` command uses (`distractions.pickableCoin`). First in priority (PICK UP > SELL >
// PICKPOCKET): `MAIN_PRIORITY` doesn't list `pickUp`, and an action it doesn't list ranks first
// (BUILD_PLAN §8 [TF13-fix-1]).
import { pickableCoin } from '../../sim/distractions';
import type { ContextProvider } from '../types';

const provider: ContextProvider = {
  action: 'pickUp',
  available: ({ world, character, content }) =>
    world.phase === 'play' &&
    character.control.k === 'player' &&
    pickableCoin(world, character, content) !== null,
};

export default provider;
