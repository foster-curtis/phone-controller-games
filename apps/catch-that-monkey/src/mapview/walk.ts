// Walk mode (BUILD_PLAN CTM8, CTMR0, CTMR7; SPEC §6.4, §6.5, §12.7): one body you drive around the zoo
// to feel its distances, on the real sim (`createSim`), so ramps, ledges and slides behave exactly as
// in a round. The body is the monkey (equal run speed, decision #3); one idle keeper makes the sim
// valid and stands on the plaza. The chase starts at once and the round clock is set long. Pure; the
// page feeds it a stick, one `stepWalk` per fixed tick.
import { BALANCE } from '../content/balance';
import { dirOf, heightAt, type Vec2 } from '../shared/sim/geom';
import type { ZooMap } from '../shared/sim/map';
import { createSim, IDLE } from '../shared/sim/sim';
import type { Sim } from '../shared/sim/types';

export interface Walk {
  map: ZooMap;
  sim: Sim;
  /** Meters moved since the last reset (slides count). */
  walked: number;
}

export interface WalkView {
  x: number;
  z: number;
  /** Ground height under the body, meters. */
  y: number;
  /** Id of the slide the body is on, else null. */
  sliding: string | null;
  /** Facing as a unit vector (x right, z down). */
  facing: Vec2;
  walked: number;
}

/** A long round so the clock never ends a review walk. */
const WALK_ROUND_S = 3600;

export function createWalk(map: ZooMap): Walk {
  const sim = createSim(map, 1, { roundS: WALK_ROUND_S });
  sim.startChase();
  return { map, sim, walked: 0 };
}

/** One fixed tick. `stick` is x right, z down (length ≤ 1). Returns the distance moved. */
export function stepWalk(w: Walk, stick: Vec2): number {
  const m = w.sim.state.monkey;
  const fx = m.pos.x;
  const fz = m.pos.z;
  w.sim.step({ monkey: { x: stick.x, z: stick.z, button: false }, keepers: [{ ...IDLE }] });
  const moved = Math.hypot(m.pos.x - fx, m.pos.z - fz);
  w.walked += moved;
  return moved;
}

export function walkView(w: Walk): WalkView {
  const m = w.sim.state.monkey;
  // On a slide the body is carried down its lane (fromH → toH by progress), not at ground height.
  const slide =
    m.move && m.move.kind === 'slide' ? w.map.slides.find((s) => s.id === m.move!.id) : undefined;
  const t = m.move ? (w.sim.state.tick - m.move.start) / Math.max(1, m.move.end - m.move.start) : 0;
  return {
    x: m.pos.x,
    z: m.pos.z,
    y: slide
      ? slide.fromH + (slide.toH - slide.fromH) * Math.min(1, Math.max(0, t))
      : heightAt(w.map, m.pos.x, m.pos.z),
    sliding: m.move && m.move.kind === 'slide' ? m.move.id : null,
    facing: dirOf(m.facing),
    walked: w.walked,
  };
}

/** Puts the body at (x, z), at rest and off any slide (debug hook, e2e). */
export function placeAt(w: Walk, x: number, z: number): void {
  const m = w.sim.state.monkey;
  m.pos = { x, z };
  m.vel = { x: 0, z: 0 };
  m.cmd = { x: 0, z: 0 };
  m.move = null;
}

/** Back to the plaza spawn with the distance counter at 0. */
export function resetWalk(w: Walk): void {
  placeAt(w, w.map.spawns.monkey.x, w.map.spawns.monkey.z);
  w.walked = 0;
}

/** Seconds to cover `meters` at run speed. */
export const runSeconds = (meters: number): number => meters / BALANCE.runSpeed;
