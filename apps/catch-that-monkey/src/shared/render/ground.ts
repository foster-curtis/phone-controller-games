// The render-side ground lookup (SPEC §5 heights, §12.8; BUILD_PLAN CTM17): `heightAt` with the map
// bucketed into a coarse grid, so each query tests only the ramps and regions near it. The dressed
// zoo asks for the ground under tens of thousands of blocker triangles when a round loads. The
// height logic stays `heightAt`'s own (sim/geom.ts); this only narrows what it reads.
import { heightAt, type HeightSource, type Vec2 } from '../sim/geom';

const CELL_M = 4;

interface Box {
  x0: number;
  z0: number;
  x1: number;
  z1: number;
}

function boxOf(pts: readonly Vec2[]): Box {
  const xs = pts.map((p) => p.x);
  const zs = pts.map((p) => p.z);
  return { x0: Math.min(...xs), z0: Math.min(...zs), x1: Math.max(...xs), z1: Math.max(...zs) };
}

/** A function equal to `heightAt(map, x, z)` for any point; cells are filled as they're asked for. */
export function groundLookup(map: HeightSource): (x: number, z: number) => number {
  const ramps = map.ramps.map((r) => ({ r, box: boxOf(r.region) }));
  const regions = map.heightField.regions.map((g) => ({ g, box: boxOf(g.outline) }));
  const cells = new Map<number, HeightSource>();
  return (x, z) => {
    const cx = Math.floor(x / CELL_M);
    const cz = Math.floor(z / CELL_M);
    const key = cx * 4096 + cz;
    let cell = cells.get(key);
    if (!cell) {
      const near = (b: Box): boolean =>
        b.x1 >= cx * CELL_M &&
        b.x0 <= (cx + 1) * CELL_M &&
        b.z1 >= cz * CELL_M &&
        b.z0 <= (cz + 1) * CELL_M;
      cell = {
        heightField: {
          base: map.heightField.base,
          regions: regions.filter((e) => near(e.box)).map((e) => e.g),
        },
        ramps: ramps.filter((e) => near(e.box)).map((e) => e.r),
      };
      cells.set(key, cell);
    }
    return heightAt(cell, x, z);
  };
}
