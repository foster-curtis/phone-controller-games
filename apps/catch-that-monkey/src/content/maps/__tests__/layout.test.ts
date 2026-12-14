// The three zoos (SPEC §6.5, §12.7; BUILD_PLAN CTM8): every map passes the validator for 500 seeds
// with few re-rolls, gate positions never change, counts stay in range, every structure of 2 m or
// more has a walkable loop, no walkable point is far from one, and bigger crews get bigger maps.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../balance';
import { generateLayout, validateLayout } from '../../../shared/sim/layout';
import { toZooMap, type ZooMap } from '../../../shared/sim/map';
import { distToShape } from '../../../shared/sim/geom';
import {
  allOpen,
  countLoops,
  LOOP_BAND_M,
  LOOP_MIN_WIDTH_M,
  runToLoop,
  structuresOf,
  walkableArea,
  walkGrid,
} from '../analysis';
import { mapById, mapsFor, type MapDef } from '..';

const SEEDS = 500;
const REROLLS_MAX = 20;
const REAL: readonly MapDef[] = [2, 3, 4].map((n) => {
  const m = mapById(`zoo${n}`);
  if (!m) throw new Error(`zoo${n} is not registered`);
  return m;
});

describe.each(REAL.map((m) => [m.id, m] as const))('%s', (_id, def) => {
  const map: ZooMap = toZooMap(def);

  it('is in the registry for its keeper count', () => {
    expect(mapsFor(def.keepers)).toContain(def);
    expect(def.enclosure.keeperSpawns.length).toBeGreaterThanOrEqual(4);
  });

  it(`passes the validator for ${SEEDS} seeds within ${REROLLS_MAX} re-rolls`, () => {
    const cache = new Map();
    let worst = 0;
    for (let seed = 1; seed <= SEEDS; seed++) {
      const layout = generateLayout(map, seed);
      worst = Math.max(worst, layout.attempts);
      expect(layout.attempts, `seed ${seed}`).toBeLessThanOrEqual(REROLLS_MAX);
      expect(validateLayout(map, layout, cache).problems, `seed ${seed}`).toEqual([]);
    }
    console.log(`${def.id}: worst re-roll count ${worst}`);
  });

  it('keeps gate positions and counts: only states and vines change', () => {
    const [cMin, cMax] = def.closedGates;
    const [vMin, vMax] = def.vines;
    expect(def.gates.length).toBeGreaterThanOrEqual(4);
    expect(def.gates.length).toBeLessThanOrEqual(8);
    const ids = def.gates.map((g) => g.id);
    const before = JSON.stringify(map.gateSlots);
    const states = new Set<string>();
    for (let seed = 1; seed <= SEEDS; seed++) {
      const layout = generateLayout(map, seed);
      expect(Object.keys(layout.gates)).toEqual(ids);
      const closed = Object.values(layout.gates).filter((s) => s === 'closed').length;
      expect(closed).toBeGreaterThanOrEqual(cMin);
      expect(closed).toBeLessThanOrEqual(cMax);
      expect(layout.vines.length).toBeGreaterThanOrEqual(vMin);
      expect(layout.vines.length).toBeLessThanOrEqual(vMax);
      states.add(Object.values(layout.gates).join(','));
    }
    expect(JSON.stringify(map.gateSlots)).toBe(before);
    expect(states.size, 'rolls vary').toBeGreaterThan(3);
  });

  it('has 6–10 named landmarks with distinct shapes, and enough vine slots', () => {
    expect(def.landmarks.length).toBeGreaterThanOrEqual(6);
    expect(def.landmarks.length).toBeLessThanOrEqual(10);
    const names = def.landmarks.map((l) => l.name);
    expect(new Set(names).size).toBe(names.length);
    const shapes = def.landmarks.map((l) => JSON.stringify(l.shape));
    expect(new Set(shapes).size).toBe(shapes.length);
    const overs = new Set(def.vineSlots.map((s) => s.over));
    expect(overs.size).toBeGreaterThanOrEqual(def.vines[1]);
  });

  it('keeps everything inside the boundary and off the spawns', () => {
    const { width, depth } = def.boundary;
    const inside = (x: number, z: number) =>
      x > 0.5 && z > 0.5 && x < width - 0.5 && z < depth - 0.5;
    for (const s of structuresOf(def)) {
      const c = s.shape;
      const [x0, z0, x1, z1] =
        c.type === 'circle'
          ? [c.x - c.r, c.z - c.r, c.x + c.r, c.z + c.r]
          : [c.x0, c.z0, c.x1, c.z1];
      expect(inside(x0, z0) && inside(x1, z1), s.id).toBe(true);
    }
    for (const p of [def.monkeySpawn, ...def.enclosure.keeperSpawns]) {
      for (const s of map.props)
        expect(distToShape(p, s.shape)).toBeGreaterThan(BALANCE.keeperRadius);
    }
  });

  it(`every structure ${LOOP_MIN_WIDTH_M} m or wider has a walkable loop within ${LOOP_BAND_M} m`, () => {
    const report = runToLoop(map, structuresOf(def), allOpen(map));
    for (const s of structuresOf(def)) {
      if (s.widthM < LOOP_MIN_WIDTH_M) continue;
      expect(report.perStructure.get(s.id), `${def.id} ${s.id}`).not.toBeNull();
    }
  });

  it(`no walkable point is farther than ${BALANCE.maxRunToLoopM} m from a loop`, () => {
    const report = runToLoop(map, structuresOf(def), allOpen(map));
    expect(report.maxRunToLoopM, JSON.stringify(report.where)).toBeLessThanOrEqual(
      BALANCE.maxRunToLoopM,
    );
  });

  it('has lots of small loops', () => {
    expect(countLoops(walkGrid(map, allOpen(map)))).toBeGreaterThanOrEqual(10 + def.keepers * 2);
  });
});

describe('the three zoos together', () => {
  it('map area grows with keeper count', () => {
    const maps = REAL.map((d) => toZooMap(d));
    const area = (m: ZooMap) => m.width * m.depth;
    const walk = maps.map((m) => walkableArea(m, allOpen(m)));
    for (let i = 1; i < maps.length; i++) {
      expect(area(maps[i]!)).toBeGreaterThan(area(maps[i - 1]!));
      expect(walk[i]!).toBeGreaterThan(walk[i - 1]!);
    }
  });

  it('gates, vines and landmarks scale with the map', () => {
    for (let i = 1; i < REAL.length; i++) {
      expect(REAL[i]!.gates.length).toBeGreaterThanOrEqual(REAL[i - 1]!.gates.length);
      expect(REAL[i]!.vines[1]).toBeGreaterThanOrEqual(REAL[i - 1]!.vines[1]);
      expect(REAL[i]!.landmarks.length).toBeGreaterThanOrEqual(REAL[i - 1]!.landmarks.length);
    }
  });
});
