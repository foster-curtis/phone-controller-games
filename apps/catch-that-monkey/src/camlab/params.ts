// Camera lab URL params (BUILD_PLAN CTM3, SPEC §12.11 `/camlab`, checkpoint C2): which view, which
// steering and occlusion mode, how many keepers (the TV quadrant's aspect), bots, seed, and (CTMR4)
// which map from the registry: `?map=<id>`, default `zoo-r4` once CTMR1 registers it, the v2 fixture
// before. Pure.
import { FIXTURE_MAP, mapById } from '../content/maps';
import type { MapDef } from '../content/maps/types';
import {
  DEFAULT_OCCLUSION_MODE,
  OCCLUSION_MODES,
  type OcclusionMode,
} from '../shared/render/cameras';
import { DEFAULT_STEER_MODE, STEER_MODES, type SteerMode } from '../shared/input/steering';

export type CamlabView = 'tv' | 'phone';

export interface CamlabParams {
  /** `tv`: one keeper's quadrant, keyboard or gamepad; `phone`: the monkey with the touch joystick. */
  view: CamlabView;
  steer: SteerMode;
  occlusion: OcclusionMode;
  /** Keepers in the sim (2–4): sets the TV view's real split-screen aspect (SPEC §6.12). */
  keepers: 2 | 3 | 4;
  /** Bot opponents on (default) or everyone else standing still. */
  bots: boolean;
  seed: number;
  /** A registry map id (`?map=`); unknown ids fall back to the default map. */
  map: string;
}

/** The lab's default map: the 4-keeper zoo (CTMR1), or the v2 fixture until it is registered. */
export const CAMLAB_DEFAULT_MAP = mapById('zoo-r4') ? 'zoo-r4' : FIXTURE_MAP.id;

/** The map for `params.map`, from the registry (debug maps included), else the default. */
export function camlabMap(params: CamlabParams): MapDef {
  return mapById(params.map) ?? mapById(CAMLAB_DEFAULT_MAP) ?? FIXTURE_MAP;
}

export const CAMLAB_DEFAULTS: CamlabParams = {
  view: 'tv',
  // The game's modes (C2): no query params shows what players get.
  steer: DEFAULT_STEER_MODE,
  occlusion: DEFAULT_OCCLUSION_MODE,
  keepers: 4,
  bots: true,
  seed: 1,
  map: CAMLAB_DEFAULT_MAP,
};

function pick<T extends string>(value: string | null, options: readonly T[], fallback: T): T {
  return options.find((o) => o === value) ?? fallback;
}

export function parseCamlabParams(search: string): CamlabParams {
  const q = new URLSearchParams(search);
  const keepers = Number(q.get('keepers'));
  const seed = Number(q.get('seed'));
  return {
    view: pick(q.get('view'), ['tv', 'phone'] as const, CAMLAB_DEFAULTS.view),
    steer: pick(q.get('steer'), STEER_MODES, CAMLAB_DEFAULTS.steer),
    occlusion: pick(q.get('occlusion'), OCCLUSION_MODES, CAMLAB_DEFAULTS.occlusion),
    keepers: keepers === 2 || keepers === 3 || keepers === 4 ? keepers : CAMLAB_DEFAULTS.keepers,
    bots: q.get('bots') !== '0',
    seed: Number.isInteger(seed) && q.has('seed') ? seed : CAMLAB_DEFAULTS.seed,
    map: mapById(q.get('map') ?? '') ? q.get('map')! : CAMLAB_DEFAULTS.map,
  };
}

/** The query string for `params` with one field changed (the HUD's mode links). */
export function camlabSearch(params: CamlabParams, change: Partial<CamlabParams>): string {
  const p = { ...params, ...change };
  const q = new URLSearchParams({
    view: p.view,
    steer: p.steer,
    occlusion: p.occlusion,
    keepers: String(p.keepers),
    bots: p.bots ? '1' : '0',
    seed: String(p.seed),
    map: p.map,
  });
  return `?${q.toString()}`;
}

/**
 * The TV view's size inside a `w`×`h` window: the window as a 16:9 TV, then one keeper's share of
 * it (two halves side by side at 2 keepers, quadrants at 3 and 4), so the lab shows the real aspect
 * at the real scale.
 */
export function tvViewSize(w: number, h: number, keepers: 2 | 3 | 4): { w: number; h: number } {
  const tvW = Math.min(w, (h * 16) / 9);
  const tvH = (tvW * 9) / 16;
  return keepers === 2
    ? { w: Math.floor(tvW / 2), h: Math.floor(tvH) }
    : { w: Math.floor(tvW / 2), h: Math.floor(tvH / 2) };
}

/** Phone landscape aspect for the phone view on a laptop (a 19.5:9 phone). */
export const PHONE_ASPECT = 19.5 / 9;

export function phoneViewSize(w: number, h: number, fill: boolean): { w: number; h: number } {
  if (fill) return { w: Math.floor(w), h: Math.floor(h) };
  const pw = Math.min(w, h * PHONE_ASPECT);
  return { w: Math.floor(pw), h: Math.floor(pw / PHONE_ASPECT) };
}
