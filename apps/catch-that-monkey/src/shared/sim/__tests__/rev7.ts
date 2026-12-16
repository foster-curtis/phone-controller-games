// Helpers for the rev 7 rule tests on the v2 fixture map (SPEC §6.5, §6.9; BUILD_PLAN CTMR2): polar
// points round the plaza, the fixture's one slide, and chase-ready sims.
import { FIXTURE_MAP } from '../../../content/maps';
import { BALANCE } from '../../../content/balance';
import type { Vec2 } from '../geom';
import { createSim, type Sim } from '../sim';
import { FIXTURE_ZOO } from '../zoo';

export const C = FIXTURE_MAP.center;
export const SLIDE = FIXTURE_MAP.slides[0]!;
export const RAMP = FIXTURE_MAP.ramps[0]!;
/** The fixture's ledge circle (BUILD_PLAN §8 CTMR0: ring 2 one step up behind a ledge at 21 m). */
export const LEDGE_R = 21;

const deg = (d: number): number => (d * Math.PI) / 180;
/** The point at radius r, angle a (degrees; 0 = east, 90 = south), as the fixture builds them. */
export const at = (r: number, a: number): Vec2 => ({
  x: C.x + Math.cos(deg(a)) * r,
  z: C.z + Math.sin(deg(a)) * r,
});
/** Distance from the plaza center. */
export const radius = (p: Vec2): number => Math.hypot(p.x - C.x, p.z - C.z);

/** Unit stick from the center outward (sign 1) or inward (−1) at angle a. */
export const radial = (a: number, sign: 1 | -1) => ({
  x: Math.cos(deg(a)) * sign,
  z: Math.sin(deg(a)) * sign,
  button: false,
});

/** The fixture's slide runs radially inward on the south avenue (90°). */
export const SOUTH = 90;
export const NORTH = 270;
/** Downhill on the fixture slide: north (−z). */
export const DOWNHILL = { x: 0, z: -1, button: false };
export const UPHILL = { x: 0, z: 1, button: false };

export const slideSpeed = BALANCE.slideSpeedMult * BALANCE.runSpeed;

/** A fixture sim already past "GO!". */
export function chaseSim(keepers: number): Sim {
  const sim = createSim(FIXTURE_ZOO, keepers);
  sim.startChase();
  return sim;
}

/** Parks every keeper from `from` on far out of the way (west on ring 1, spaced). */
export function parkKeepers(sim: Sim, from = 0): void {
  for (let i = from; i < sim.state.keepers.length; i++) {
    sim.state.keepers[i]!.pos = at(11, 200 + i * 15);
    sim.state.keepers[i]!.cmd = { x: 0, z: 0 };
  }
}
