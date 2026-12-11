// The round transition in the scene (SPEC §6.14): the guard rush itself is sim movement (guards charge,
// players run off the map; `sim/lifecycle`), so the scene only adds the fade to black at its end. It is
// timed from the world's own tick (game time), so it keeps step with the match's `transitionMs` under
// the debug `timeScale`. Reads only `WorldView` (SPEC §6.11), so the match's `transitionMs` and the
// sim's step are mirrored here; `scene/__tests__/transition.test.ts` keeps them in step.
import type * as Phaser from 'phaser';
import { CONTENT } from '../../content';
import { theme } from '../../shared/theme';
import type { SceneModule } from './modules';

/** The match's round transition, game ms (`MATCH_TUNING.transitionMs`). */
export const TRANSITION_MS = 5000;
/** One fixed sim step, ms (60 Hz, SPEC §12.3). */
export const TICK_MS = 1000 / 60;
/** The fade runs this long and ends this long before the transition does (game ms). */
export const FADE_MS = 1200;
export const FADE_END_BEFORE_MS = 300;

/** Black's opacity `rushMs` into the rush (0 → 1 over the fade, then held). */
export function fadeAlpha(rushMs: number, transitionMs: number = TRANSITION_MS): number {
  const end = transitionMs - FADE_END_BEFORE_MS;
  const start = end - FADE_MS;
  return Math.min(1, Math.max(0, (rushMs - start) / FADE_MS));
}

let veil: Phaser.GameObjects.Rectangle | null = null;
let startTick: number | null = null;

const transition: SceneModule = {
  frame(view, _dt, kit) {
    if (view.phase !== 'rush') {
      veil?.setVisible(false);
      startTick = null;
      return;
    }
    if (startTick === null || view.tick < startTick) startTick = view.tick;
    if (!veil || veil.scene !== kit.scene || !veil.active) {
      // The whole market and its edges, where the runners leave.
      const { w, h } = CONTENT.layout.size;
      const a = kit.toScreen({ x: -8, y: -8 });
      const b = kit.toScreen({ x: w + 8, y: h + 8 });
      veil = kit.scene.add
        .rectangle(a.x, a.y, b.x - a.x, b.y - a.y, theme.color.background.num)
        .setOrigin(0, 0);
      kit.world.layers.overlay.add(veil);
    }
    veil.setVisible(true);
    veil.setAlpha(fadeAlpha((view.tick - startTick) * TICK_MS));
  },
};

export default transition;
