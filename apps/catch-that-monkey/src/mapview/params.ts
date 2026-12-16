// Map viewer URL params (BUILD_PLAN CTM8, CTMR0; SPEC §12.11 `/mapview`). Pure.
// `?map=` a registry or debug map id (`fixture` until CTMR1); `?3d=1` the three.js zoo from the art
// boundary instead of the top-down canvas; `?walk=1` starts in walk mode. No seed: rev 7 maps are
// fixed (no per-round roll).
import { allMaps, DEBUG_MAPS, mapById, type MapDef } from '../content/maps';

export interface MapviewParams {
  map: string;
  threeD: boolean;
  walk: boolean;
}

export const MAPVIEW_DEFAULTS: MapviewParams = { map: 'fixture', threeD: false, walk: false };

/** Ids the viewer lists: the registry's maps plus the debug maps, each once. */
export function viewerMapIds(): string[] {
  return [...new Set([...allMaps(), ...DEBUG_MAPS].map((m) => m.id))];
}

export function parseMapviewParams(search: string): MapviewParams {
  const q = new URLSearchParams(search);
  const id = q.get('map') ?? '';
  return {
    map: mapById(id) ? id : MAPVIEW_DEFAULTS.map,
    threeD: q.get('3d') === '1',
    walk: q.get('walk') === '1',
  };
}

/** The query string for `params` with some fields changed (links, history). */
export function mapviewSearch(params: MapviewParams, change: Partial<MapviewParams> = {}): string {
  const p = { ...params, ...change };
  const q = new URLSearchParams({ map: p.map });
  if (p.threeD) q.set('3d', '1');
  if (p.walk) q.set('walk', '1');
  return `?${q.toString()}`;
}

export function mapForParams(params: MapviewParams): MapDef {
  return mapById(params.map) ?? mapById(MAPVIEW_DEFAULTS.map)!;
}
