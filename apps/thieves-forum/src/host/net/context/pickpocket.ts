// PICKPOCKET on the main button (SPEC §6.8, §6.17): behind someone within reach, free to act, in play.
// The same test the pickpocket step arms the hold with (`pickpocket.targetFor`).
import { pickpocket } from '../../sim/pickpocket';
import type { ContextProvider } from '../types';

const provider: ContextProvider = {
  action: 'pickpocket',
  available: ({ world, character, content }) =>
    world.phase === 'play' &&
    character.control.k === 'player' &&
    pickpocket.targetFor(world, character.id, content) !== null,
};

export default provider;
