// The map registry (SPEC §12.7): keyed by keeper count, and every map passes the layout validator.
import { describe, expect, it } from 'vitest';
import { generateLayout, validateLayout } from '../../shared/sim/layout';
import { toZooMap } from '../../shared/sim/map';
import { TEST_ZOO } from '../../shared/sim/zoo';
import { allMaps, KEEPER_COUNTS, MAPS, mapById, mapsFor, TEST_ZOO_MAP } from '../maps';

describe('map registry (§12.7)', () => {
  it('has at least one map for every keeper count, with room for its keepers', () => {
    for (const n of KEEPER_COUNTS) {
      expect(MAPS[n].length).toBeGreaterThan(0);
      for (const m of MAPS[n]) expect(m.enclosure.keeperSpawns.length).toBeGreaterThanOrEqual(n);
    }
    expect(mapsFor(1)).toEqual([]);
    expect(mapsFor(5)).toEqual([]);
  });

  it('finds maps by id; ids are unique', () => {
    const ids = allMaps().map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(mapById(id)?.id).toBe(id);
    expect(mapById('nope')).toBeUndefined();
  });

  it('every map passes the validator for a run of seeds', () => {
    for (const def of allMaps()) {
      const map = toZooMap(def);
      for (let seed = 1; seed <= 25; seed++) {
        const layout = generateLayout(map, seed);
        const v = validateLayout(map, layout);
        expect(v.problems, `${def.id} seed ${seed}`).toEqual([]);
      }
    }
  });

  it('every map is well formed: ranges, ids, door outside the gates', () => {
    for (const def of allMaps()) {
      const gateIds = def.gates.map((g) => g.id);
      expect(new Set(gateIds).size).toBe(gateIds.length);
      const vineIds = def.vineSlots.map((s) => s.id);
      expect(new Set(vineIds).size).toBe(vineIds.length);
      const [cMin, cMax] = def.closedGates;
      expect(cMin).toBeGreaterThanOrEqual(1);
      expect(cMax).toBeLessThan(def.gates.length);
      expect(cMin).toBeLessThanOrEqual(cMax);
      const [vMin, vMax] = def.vines;
      expect(vMin).toBeLessThanOrEqual(vMax);
      expect(vMax).toBeLessThanOrEqual(def.vineSlots.length);
      const landmarkIds = def.landmarks.map((l) => l.id);
      expect(new Set(landmarkIds).size).toBe(landmarkIds.length);
      for (const l of def.landmarks) expect(l.name.length).toBeGreaterThan(0);
    }
  });

  it('the test zoo compiles to the spike map the sim and renderer use', () => {
    expect(toZooMap(TEST_ZOO_MAP)).toEqual(TEST_ZOO);
    expect(TEST_ZOO.lines.slice(0, 4).every((l) => l.kind === 'hedge')).toBe(true);
    expect(TEST_ZOO.props[0]!.kind).toBe('giftShop');
  });
});
