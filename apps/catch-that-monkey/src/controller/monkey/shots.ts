// The monkey phone's catch cam and dance shot (SPEC §6.9, §6.13, §12.5; BUILD_PLAN CTM12): once the
// snapshot stream shows an ending, the whole screen switches from the follow camera to the same
// full-screen shot the TV shows. The shot is derived here by the same deterministic picker from the
// same state (`World.ending`: the sim state and the static zoo only), not sent. "Caught!" takes the
// catcher's player color, like the TV (§6.9 step 4). Mounted by `scene.ts`.
import type * as THREE from 'three';
import { theme, type PlayerColorId } from '../../shared/theme';
import type { SimState } from '../../shared/sim/sim';
import type { World } from '../../shared/render/world';

export interface MonkeyShots {
  /**
   * Aims `camera` at the ending shot and returns true while the round is over; false (camera
   * untouched) while it runs. Sets the banner's color to the catcher's.
   */
  apply(state: SimState): boolean;
}

/** `colors`: each keeper's player color id in sim order (`RoundSetup.keepers`). */
export function createMonkeyShots(
  world: World,
  camera: THREE.PerspectiveCamera,
  banner: HTMLElement,
  colors: readonly string[],
): MonkeyShots {
  return {
    apply(state) {
      const e = world.ending(state);
      if (!e) {
        banner.style.removeProperty('color');
        return false;
      }
      camera.position.copy(e.shot.position);
      camera.lookAt(e.shot.target);
      const id = colors[state.caughtBy] as PlayerColorId | undefined;
      const token = state.phase === 'caught' && id ? theme.players[id] : undefined;
      if (token) banner.style.color = token.fill.hex;
      else banner.style.removeProperty('color');
      return true;
    },
  };
}
