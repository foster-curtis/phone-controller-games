// Public surface of the TV's 3D side (SPEC §12.8; BUILD_PLAN CTM9): the split-screen renderer, its
// layout and the HUD glue. CTM10 wires it to the round machine.
export { toHudModel, type HudRects } from './hud';
export {
  computeLayout,
  isKeeperCount,
  overlaps,
  type LayoutOptions,
  type TvKeeperCount,
  type TvLayout,
  type Viewport,
} from './layout';
export { applyTvShot } from './shots';
export { createTvOverview, type TvOverview } from './overview';
export {
  createTvRenderer,
  LOST_TEXT,
  TV_FAR,
  TV_WORLD_OPTIONS,
  type TvKeeper,
  type TvRenderer,
  type TvRendererOptions,
  type TvRendererStats,
} from './renderer';
