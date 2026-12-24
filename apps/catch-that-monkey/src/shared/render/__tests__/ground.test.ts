// The bucketed ground lookup (SPEC §12.8; BUILD_PLAN CTM17) is `heightAt`, only faster.
import { describe, expect, it } from 'vitest';
import { allMaps } from '../../../content/maps';
import { heightAt } from '../../sim/geom';
import { groundLookup } from '../ground';

describe('groundLookup', () => {
  it('equals heightAt everywhere on every map, outside it too', () => {
    for (const map of allMaps()) {
      const ground = groundLookup(map);
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 4000; i++) {
        const x = rnd() * (map.across + 10) - 5;
        const z = rnd() * (map.across + 10) - 5;
        expect(ground(x, z)).toBe(heightAt(map, x, z));
      }
    }
  });
});
