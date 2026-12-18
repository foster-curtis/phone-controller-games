// The TV's full-screen shots (SPEC §6.2 step 4, §6.9, §6.10, §12.8; BUILD_PLAN CTM12): which shot the
// renderer shows for each TV view. The intro is a wide plaza shot, the catch cam and the dance use
// the shared picker (`World.ending`: the same angle the monkey's phone derives), and the chase
// views go back to the split screen. Other views (results, pauses) leave the shot as it was.
import type { SimState } from '../../shared/sim/sim';
import { introShot } from '../../shared/render/timeline';
import type { World } from '../../shared/render/world';
import type { TvView } from '../round/types';
import type { TvRenderer } from './renderer';

/** Views that put the split screen (or nothing but it) back. */
const SPLIT_KINDS: ReadonlySet<TvView['kind']> = new Set(['headStart', 'go', 'chase', 'resume']);

/** Sets or clears the renderer's full-screen shot for a TV view; true when a shot is up. */
export function applyTvShot(
  view: TvView,
  renderer: Pick<TvRenderer, 'setShot'>,
  world: World,
  state: SimState,
): boolean {
  if (view.kind === 'intro') {
    renderer.setShot(introShot(world.map), 1);
    return true;
  }
  if (view.kind === 'caught' || view.kind === 'timeUp') {
    const e = world.ending(state);
    renderer.setShot(e ? e.shot : null, 1);
    return e !== null;
  }
  if (SPLIT_KINDS.has(view.kind)) renderer.setShot(null);
  return false;
}
