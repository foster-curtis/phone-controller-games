// PICKPOCKET on the main button (SPEC §6.8, §6.17): behind someone within reach, free to act, in play.
// The same test the pickpocket step arms the hold with (`pickpocket.targetFor`). It stays PICKPOCKET
// through a live pocket hold, now that the thief walks with the victim (C4, §11 #42), so the button
// under the player's thumb doesn't change mid-hold.
import { holds } from '../../sim/holds';
import { pickpocket } from '../../sim/pickpocket';
import type { ContextProvider } from '../types';

const provider: ContextProvider = {
  action: 'pickpocket',
  available: ({ world, character, content }) =>
    world.phase === 'play' &&
    character.control.k === 'player' &&
    (holds.activeFor(world, character.id)?.target.k === 'pocket' ||
      pickpocket.targetFor(world, character.id, content) !== null),
};

export default provider;
