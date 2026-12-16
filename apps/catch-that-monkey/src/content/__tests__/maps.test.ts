// The map registry (SPEC §12.7, BUILD_PLAN CTMR0): keyed by keeper count, filled by the v2 fixture
// until CTMR1's generated zoos land, and the fixture is a well-formed `MapDef` v2.
import { describe, expect, it } from 'vitest';
import { pointInPoly } from '../../shared/sim/geom';
import { toZooMap } from '../../shared/sim/map';
import { FIXTURE_ZOO } from '../../shared/sim/zoo';
import { allMaps, DEBUG_MAPS, FIXTURE_MAP, KEEPER_COUNTS, MAPS, mapById, mapsFor } from '../maps';

describe('map registry (§12.7)', () => {
  it('has at least one map for every keeper count, with room for its keepers', () => {
    for (const n of KEEPER_COUNTS) {
      expect(MAPS[n].length).toBeGreaterThan(0);
      for (const m of MAPS[n]) expect(m.keeperSpawns.length).toBeGreaterThanOrEqual(n);
    }
    expect(mapsFor(1)).toEqual([]);
    expect(mapsFor(5)).toEqual([]);
  });

  it('finds maps by id (debug maps too); ids are unique', () => {
    const ids = allMaps().map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(mapById(id)?.id).toBe(id);
    for (const m of DEBUG_MAPS) expect(mapById(m.id)).toBe(m);
    expect(mapById('fixture')).toBe(FIXTURE_MAP);
    expect(mapById('nope')).toBeUndefined();
  });
});

describe('the v2 fixture map (CTMR0)', () => {
  const def = FIXTURE_MAP;

  it('has a plaza, two rings (one raised), a ramp, a ledge, a slide and two blocks', () => {
    expect(def.rings.map((r) => r.height)).toEqual([0, 1]);
    expect(def.ramps).toHaveLength(1);
    expect(def.ledges).toHaveLength(1);
    expect(def.slides).toHaveLength(1);
    expect(def.blocks.map((b) => b.kind).sort()).toEqual(['court', 'solid']);
    expect(def.plaza.fountainRadius).toBeLessThan(def.plaza.radius);
  });

  it('ids are unique and every block is named', () => {
    const ids = [...def.blocks, ...def.paths, ...def.ramps, ...def.ledges, ...def.slides].map(
      (x) => x.id,
    );
    expect(new Set(ids).size).toBe(ids.length);
    for (const b of def.blocks) expect(b.name.length).toBeGreaterThan(0);
  });

  it('spawns everyone on the plaza, inside the wall', () => {
    const c = def.plaza.center;
    for (const p of [...def.keeperSpawns, def.monkeySpawn]) {
      expect(Math.hypot(p.x - c.x, p.z - c.z)).toBeLessThan(def.plaza.radius);
      expect(pointInPoly(p, def.wall.outline)).toBe(true);
    }
  });

  it('slides run downhill', () => {
    for (const s of def.slides) expect(s.fromH).toBeGreaterThan(s.toH);
  });

  it('compiles to the map the sim and renderer use', () => {
    const map = toZooMap(def);
    expect(map).toEqual(FIXTURE_ZOO);
    expect(map.width).toBe(def.across);
    expect(map.spawns.monkey).toEqual(def.monkeySpawn);
    expect(map.colliders.length).toBeGreaterThan(def.blocks.length);
  });
});
