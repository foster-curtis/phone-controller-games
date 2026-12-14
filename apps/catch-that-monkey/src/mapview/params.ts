// Map viewer URL params (BUILD_PLAN CTM8, SPEC §12.11 `/mapview`, checkpoint C3). Pure.
// `?map=` a registry id (`zoo2`, `zoo3`, `zoo4`) or `test`; `?seed=` the round seed; `?3d=1` the
// three.js zoo from the art boundary instead of the top-down canvas; `?walk=1` starts in walk mode.
import { allMaps, mapById, type MapDef } from '../content/maps';

export interface MapviewParams {
  map: string;
  seed: number;
  threeD: boolean;
  walk: boolean;
}

export const MAPVIEW_DEFAULTS: MapviewParams = { map: 'zoo3', seed: 1, threeD: false, walk: false };

/** Ids the viewer lists: the registry's maps plus the debug test zoo. */
export function viewerMapIds(): string[] {
  return [...allMaps().map((m) => m.id), 'test'];
}

export function parseMapviewParams(search: string): MapviewParams {
  const q = new URLSearchParams(search);
  const id = q.get('map') ?? '';
  const seed = Number(q.get('seed'));
  return {
    map: mapById(id) ? id : MAPVIEW_DEFAULTS.map,
    seed: q.has('seed') && Number.isInteger(seed) ? seed : MAPVIEW_DEFAULTS.seed,
    threeD: q.get('3d') === '1',
    walk: q.get('walk') === '1',
  };
}

/** The query string for `params` with some fields changed (links, history). */
export function mapviewSearch(params: MapviewParams, change: Partial<MapviewParams> = {}): string {
  const p = { ...params, ...change };
  const q = new URLSearchParams({ map: p.map, seed: String(p.seed) });
  if (p.threeD) q.set('3d', '1');
  if (p.walk) q.set('walk', '1');
  return `?${q.toString()}`;
}

export function mapForParams(params: MapviewParams): MapDef {
  return mapById(params.map) ?? mapById(MAPVIEW_DEFAULTS.map)!;
}
