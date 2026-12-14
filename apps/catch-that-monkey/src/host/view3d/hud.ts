// Glue from the renderer's rectangles to CTM6's HUD components (SPEC §6.12; BUILD_PLAN CTM9): the
// renderer publishes where things are (`HudRects`), the host supplies who and what (names, meters,
// clock), and `toHudModel` joins them into the `HudModel` the DOM overlays read.
import type { HudModel, QuadrantVM, Rect } from '../ui/types';
import type { TvKeeperCount } from './layout';

/** Everything the renderer decides about the overlays, in CSS pixels. */
export interface HudRects {
  keepers: TvKeeperCount;
  /** Indexed by keeper (sim order); empty while one full-screen shot is up. */
  quadrants: Rect[];
  panel: Rect | null;
  timerRect: Rect | null;
  overview: Rect | null;
}

export function toHudModel(
  rects: HudRects,
  vms: readonly QuadrantVM[],
  timerMs: number,
  code: string | null,
): HudModel {
  return {
    keepers: rects.keepers,
    quadrants: rects.quadrants.map((rect, i) => ({ rect, vm: vms[i]! })),
    panel: rects.panel,
    timerMs,
    timerRect: rects.timerRect,
    overview: rects.overview,
    code,
  };
}
