// Test fixtures for the sim's round rules (SPEC §6.2, §6.6, §6.8, §12.3): a small zoo with a real
// enclosure and door, and input helpers.
import { circle, rect, v, type Vec2 } from '../geom';
import { toZooMap, type Layout, type ZooMap } from '../map';
import { IDLE, type Inputs, type Sim, type StickInput } from '../sim';

/**
 * 30 × 30. Enclosure walls around [10, 20] × [2, 10], door in the south wall at (15, 10); keepers
 * spawn inside, the monkey just outside the door. A fence across z = 20 with gates `w` (x = 6) and
 * `e` (x = 24). A pond at (25, 5) with vine slot `vp` across it, and slot `vt` whose trunks stand
 * at (6, 12) and (4, 12) on open ground.
 */
export const PEN: ZooMap = toZooMap({
  id: 'pen',
  keepers: 2,
  boundary: { width: 30, depth: 30 },
  landmarks: [{ id: 'pond', kind: 'pond', name: 'pond', shape: circle(25, 5, 2) }],
  props: [],
  lines: [
    { kind: 'wall', a: v(10, 2), b: v(20, 2) },
    { kind: 'wall', a: v(10, 10), b: v(20, 10) },
    { kind: 'wall', a: v(10, 2), b: v(10, 10) },
    { kind: 'wall', a: v(20, 2), b: v(20, 10) },
    { kind: 'fence', a: v(0, 20), b: v(30, 20) },
  ],
  gates: [
    { id: 'w', center: v(6, 20), axis: 'x' },
    { id: 'e', center: v(24, 20), axis: 'x' },
  ],
  closedGates: [1, 1],
  vineSlots: [
    { id: 'vp', over: 'pond', a: v(25, 1.8), b: v(25, 8.2), trunkSide: 1 },
    // a→b runs west; trunkSide 1 stands the trunks 1 m north of the ends.
    { id: 'vt', over: 'path', a: v(6, 13), b: v(4, 13), trunkSide: 1 },
  ],
  vines: [1, 2],
  enclosure: {
    area: rect(10, 2, 20, 10),
    door: v(15, 10),
    doorAxis: 'x',
    keeperSpawns: [v(13, 6), v(17, 6)],
  },
  monkeySpawn: v(15, 13),
});

export const penLayout = (w: 'open' | 'closed', vines: string[] = ['vp']): Layout => ({
  seed: 1,
  gates: { w, e: w === 'open' ? 'closed' : 'open' },
  vines,
  attempts: 1,
});

export const stick = (x: number, z: number, button = false): StickInput => ({ x, z, button });

/** Teleports bodies (at rest: their commanded velocity is cleared). */
export function place(sim: Sim, monkey: Vec2 | null, keepers: (Vec2 | null)[] = []): void {
  if (monkey) {
    sim.state.monkey.pos = { ...monkey };
    sim.state.monkey.cmd = { x: 0, z: 0 };
  }
  keepers.forEach((p, i) => {
    if (!p) return;
    sim.state.keepers[i]!.pos = { ...p };
    sim.state.keepers[i]!.cmd = { x: 0, z: 0 };
  });
}

/** Steps `n` ticks with fixed inputs; returns every event in order. */
export function run(
  sim: Sim,
  n: number,
  monkey: StickInput = IDLE,
  keepers: StickInput[] = [],
): ReturnType<Sim['step']>[number][] {
  const out: ReturnType<Sim['step']>[number][] = [];
  for (let i = 0; i < n; i++) {
    const inputs: Inputs = { monkey, keepers: sim.state.keepers.map((_, k) => keepers[k] ?? IDLE) };
    out.push(...sim.step(inputs));
  }
  return out;
}

/** One tick with a button press for the monkey or keeper `who` (stick optional). */
export function tap(sim: Sim, who: 'monkey' | number, s: Vec2 = { x: 0, z: 0 }) {
  const press = stick(s.x, s.z, true);
  if (who === 'monkey') return run(sim, 1, press);
  return run(
    sim,
    1,
    IDLE,
    sim.state.keepers.map((_, i) => (i === who ? press : IDLE)),
  );
}
