// Test fixtures for the sim's round rules (SPEC §6.2, §6.4, §6.9, §12.3): an open walled arena on
// the v2 map shape (no blocks, flat), and input helpers.
import type { MapDef } from '../../../content/maps';
import type { Vec2 } from '../geom';
import { toZooMap, type ZooMap } from '../map';
import { IDLE, type Inputs, type Sim, type StickInput } from '../sim';

/**
 * An `across` × `across` arena walled on its edges (the wall's inner face 0.25 m in), flat at height
 * 0, with nothing inside. The plaza (and its fountain collider) sits far off the map so it never
 * touches a body.
 */
export function openArena(across: number, monkey: Vec2, keepers: Vec2[]): ZooMap {
  const def: MapDef = {
    id: `arena-${across}`,
    rings: [],
    across,
    center: { x: across / 2, z: across / 2 },
    biomes: [],
    blocks: [],
    paths: [],
    plaza: { center: { x: -1000, z: -1000 }, radius: 1, height: 0, fountainRadius: 0.5 },
    water: [],
    ramps: [],
    ledges: [],
    slides: [],
    wall: {
      outline: [
        { x: 0, z: 0 },
        { x: across, z: 0 },
        { x: across, z: across },
        { x: 0, z: across },
      ],
      thickness: 0.5,
    },
    keeperSpawns: keepers,
    monkeySpawn: monkey,
    heightField: { base: 0, regions: [] },
  };
  return toZooMap(def);
}

/** 30 × 30 open arena: keepers spawn north, the monkey in the middle. */
export const PEN: ZooMap = openArena(30, { x: 15, z: 13 }, [
  { x: 13, z: 6 },
  { x: 17, z: 6 },
  { x: 11, z: 6 },
  { x: 19, z: 6 },
]);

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
