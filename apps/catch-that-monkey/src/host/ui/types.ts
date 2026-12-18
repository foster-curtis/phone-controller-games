// View models for the TV's HUD overlays (SPEC §6.9, §6.12, BUILD_PLAN CTM6). CTM9's split-screen
// renderer owns the 3D viewports and hands these over; the DOM components only read them. By design
// nothing here carries the monkey's position (§6.12 "The TV never shows the monkey's position"): a
// keeper's meter is a distance, which §6.9 shows on purpose, and the overview slot is a bare
// rectangle for CTM9's canvas.
import type { PlayerColorId } from '../../shared/theme';

/** CSS pixels, relative to the TV root. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One keeper's quadrant (or half): who it follows and what the HUD says there. */
export interface QuadrantVM {
  playerId: string;
  name: string;
  color: PlayerColorId;
  /** Straight-line meters to the monkey (§6.9), or null before the first snapshot. */
  distanceM: number | null;
  /** The keeper's phone dropped: "Reconnecting…" over their view (§6.14). */
  reconnecting: boolean;
}

/** A keeper's quadrant: the rectangle CTM9 gives and the view model for it. */
export interface QuadrantModel {
  rect: Rect;
  vm: QuadrantVM;
}

/** Everything the in-round overlays need (§6.12). Sim keeper index order. */
export interface HudModel {
  keepers: 2 | 3 | 4;
  quadrants: QuadrantModel[];
  /** The panel quadrant (3 keepers), or null. */
  panel: Rect | null;
  /** Round clock left, ms. */
  timerMs: number;
  /** Where the round timer sits (top center for 2 and 4); null puts it large in the panel. */
  timerRect: Rect | null;
  /** Where the overview map sits, for CTM9's canvas. The DOM draws nothing in it. */
  overview: Rect | null;
  /** Room code, small in a corner (in the panel with 3 keepers). */
  code: string | null;
}

/** The big text over each quadrant (§6.12): the head-start countdown, then GO!. */
export type QuadrantOverlay =
  { kind: 'none' } | { kind: 'countdown'; seconds: number } | { kind: 'go' };

/** Extra things the TV UI needs that `TvView` doesn't carry. */
export interface UiContext {
  code?: string | null;
  /** In-round overlays (CTM9 supplies them; the gallery uses fixtures). */
  hud?: HudModel;
  /** Player id → color, for results tags (`TvView` results carries names only). */
  colors?: Record<string, PlayerColorId>;
  /**
   * How to play's keyboard and gamepad (Enter / → = next, Esc = skip, A / B): the host wiring routes
   * them into the round machine as `rulesNext` / `rulesSkip` (CTM13, additive). Omitted: no listeners.
   */
  onControl?: (action: 'next' | 'skip') => void;
}
