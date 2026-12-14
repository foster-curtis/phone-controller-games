// The TV's overview map (SPEC §6.7, §12.8; BUILD_PLAN CTM9): the shared `OverviewMap` renderer built
// with `showMonkey: false`, always, and fed keeper dots only, so the TV can't show the monkey or a
// vine by any path. This is the one place a TV overview is constructed (a unit test checks that).
import { OverviewMap } from '../../shared/render/overview';
import type { Layout, ZooMap } from '../../shared/sim/map';
import type { Vec2 } from '../../shared/sim/geom';

export interface TvOverview {
  readonly canvas: HTMLCanvasElement;
  /** Keeper dots only, in player colors. */
  draw(keepers: { pos: Vec2; color: string }[]): void;
}

export function createTvOverview(map: ZooMap, layout: Layout, heightPx: number): TvOverview {
  const map2d = new OverviewMap(map, layout, {
    showMonkey: false,
    height: heightPx,
    translucent: true,
  });
  return {
    canvas: map2d.canvas,
    // The monkey argument is always null: the TV never shows it (§6.7).
    draw: (keepers) => map2d.draw(keepers, null),
  };
}
