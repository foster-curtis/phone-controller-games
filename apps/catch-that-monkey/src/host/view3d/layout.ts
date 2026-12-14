// TV split-screen layout (SPEC §6.12, §6.7, §12.8; BUILD_PLAN CTM9): from the TV size and the keeper
// count, a list of viewports (each says which keeper's camera it shows, so nothing assumes "one
// keeper per quadrant", §9 prep), the panel quadrant (3 keepers), the overview rectangle where the
// views meet and the round timer's rectangle. Plain numbers in CSS pixels, no DOM and no three.js, so
// the rectangles are unit-testable and are the same ones handed to CTM6's HUD (`HudModel`).
import { BALANCE } from '../../content/balance';
import type { Rect } from '../ui/types';

export type TvKeeperCount = 2 | 3 | 4;

/** One 3D view: the keeper whose follow camera fills `rect`. */
export interface Viewport {
  keeper: number;
  rect: Rect;
}

export interface TvLayout {
  keepers: TvKeeperCount;
  width: number;
  height: number;
  /** Where the 3D views go. */
  viewports: Viewport[];
  /** The panel quadrant (3 keepers): no 3D, the HUD's clock, logo and room code. */
  panel: Rect | null;
  /** Overview map slot, centered where the views meet (§6.7). */
  overview: Rect;
  /** Round timer chip (top center for 2 and 4); null puts the clock in the panel (3). */
  timerRect: Rect | null;
}

export interface LayoutOptions {
  /** Overview map aspect, width over height (the map's width / depth). Default 1. */
  overviewAspect?: number;
  /** Overview height as a fraction of TV height; default `BALANCE.overviewTvHeight`. */
  overviewHeight?: number;
}

const rect = (x: number, y: number, w: number, h: number): Rect => ({ x, y, w, h });

/** Timer chip size and top margin as fractions of TV height (CTM6's fixture proportions at 720 p). */
const TIMER = { w: 140 / 720, h: 52 / 720, top: 12 / 720 } as const;

export function isKeeperCount(n: number): n is TvKeeperCount {
  return n === 2 || n === 3 || n === 4;
}

export function computeLayout(
  width: number,
  height: number,
  keepers: TvKeeperCount,
  opts: LayoutOptions = {},
): TvLayout {
  const W = Math.max(2, Math.round(width));
  const H = Math.max(2, Math.round(height));
  const hw = Math.floor(W / 2);
  const hh = Math.floor(H / 2);
  const left = hw;
  const right = W - hw;
  const top = hh;
  const bottom = H - hh;

  const cells: Rect[] =
    keepers === 2
      ? [rect(0, 0, left, H), rect(left, 0, right, H)]
      : [
          rect(0, 0, left, top),
          rect(left, 0, right, top),
          rect(0, top, left, bottom),
          rect(left, top, right, bottom),
        ];
  // 3 keepers: the fourth cell is the panel, the others are views. No assumption elsewhere that the
  // list index is the cell: each viewport names its keeper.
  const viewports: Viewport[] = cells.slice(0, keepers).map((r, keeper) => ({ keeper, rect: r }));
  const panel = keepers === 3 ? cells[3]! : null;

  const oh = Math.round(H * (opts.overviewHeight ?? BALANCE.overviewTvHeight));
  const ow = Math.round(oh * (opts.overviewAspect ?? 1));
  const overview = rect(Math.round(W / 2 - ow / 2), Math.round(H / 2 - oh / 2), ow, oh);

  const tw = Math.round(H * TIMER.w);
  const th = Math.round(H * TIMER.h);
  const gap = Math.round(H * TIMER.top);
  let timerRect: Rect | null = null;
  if (keepers === 2) timerRect = rect(Math.round(W / 2 - tw / 2), gap, tw, th);
  // 4 keepers: just above the map (§6.12).
  else if (keepers === 4)
    timerRect = rect(Math.round(W / 2 - tw / 2), overview.y - th - gap, tw, th);

  return { keepers, width: W, height: H, viewports, panel, overview, timerRect };
}

/** Whether two rectangles share area (touching edges don't count). */
export function overlaps(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}
