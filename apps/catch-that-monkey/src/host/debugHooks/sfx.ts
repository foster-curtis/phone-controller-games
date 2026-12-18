// Debug hook group "sfx" (SPEC §12.11; BUILD_PLAN CTM14): whether the TV's sound is on and which
// cues have played, for e2e.
import { hostSfxPlayed, hostSfxUnlocked } from '../sfx';
import type { DebugGroup } from './index';

export const group: DebugGroup = {
  name: 'sfx',
  hooks: () => ({
    sfxUnlocked: () => hostSfxUnlocked(),
    sfxPlayed: () => [...hostSfxPlayed()],
  }),
};
