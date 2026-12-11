// Debug hook group "params" (SPEC §12.11): the parsed debug URL params, for e2e to confirm a run is
// in debug mode with the seed, map, bots and time scale it asked for.
import type { DebugGroup } from './index';

export const group: DebugGroup = {
  name: 'params',
  hooks: (ctx) => ({ params: () => ({ ...ctx.params }) }),
};
