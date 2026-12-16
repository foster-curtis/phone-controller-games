// The block-out (SPEC §5 heights, §6.5, §6.17; BUILD_PLAN CTMR4): built from `MapDef` v2 with one
// mesh per block, the terrain surface matches `heightAt` everywhere (painter's order, ramps, a raised
// plaza), ledges get faces, slides get chevrons, colors come from the brand tokens, and the culler
// drops blocks beyond the far distance per view.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { allMaps, FIXTURE_MAP } from '../../../../content/maps';
import type { MapDef } from '../../../../content/maps/types';
import { heightAt, pointInPoly } from '../../../sim/geom';
import { theme } from '../../../theme';
import { BlockCuller, buildBlockout } from '..';
import { BIOME_COLORS } from '../colors';
import { circlePts, subtract, triangulate, signedArea } from '../poly';

/** The fixture with a raised plaza (one step up), as SPEC §6.5's real maps have it. */
const PLAZA_UP: MapDef = {
  ...FIXTURE_MAP,
  id: 'fixture-plaza-up',
  plaza: { ...FIXTURE_MAP.plaza, height: 1 },
  heightField: {
    base: FIXTURE_MAP.heightField.base,
    regions: [
      ...FIXTURE_MAP.heightField.regions,
      { outline: circlePts(FIXTURE_MAP.center, FIXTURE_MAP.plaza.radius, 32), h: 1 },
    ],
  },
};

/** The terrain's top surface height at (x, z), by a ray straight down. */
function surfaceAt(mesh: THREE.Mesh, x: number, z: number): number | null {
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 50, z), new THREE.Vector3(0, -1, 0));
  const hit = ray.intersectObject(mesh, false)[0];
  return hit ? hit.point.y : null;
}

function surfaceMismatches(map: MapDef): { checked: number; bad: string[] } {
  const zoo = buildBlockout(map);
  zoo.root.updateMatrixWorld(true);
  const bad: string[] = [];
  let checked = 0;
  for (let x = 0.37; x < map.across; x += 0.9)
    for (let z = 0.41; z < map.across; z += 0.9) {
      if (!pointInPoly({ x, z }, map.wall.outline)) continue;
      const h = heightAt(map, x, z);
      // Points right at a height step can land on either side's face; skip those.
      const near = [-0.06, 0.06].some(
        (d) =>
          Math.abs(heightAt(map, x + d, z) - h) > 0.01 ||
          Math.abs(heightAt(map, x, z + d) - h) > 0.01,
      );
      if (near) continue;
      checked++;
      const y = surfaceAt(zoo.terrain, x, z);
      // The ledge coping sits 2 cm over the high side.
      if (y === null || Math.abs(y - h) > 0.03)
        bad.push(`(${x.toFixed(2)}, ${z.toFixed(2)}): ${y} vs ${h}`);
    }
  zoo.dispose();
  return { checked, bad };
}

describe('polygon pieces', () => {
  it('subtracting a shape keeps exactly the area outside it', () => {
    const square = [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 10 },
      { x: 0, z: 10 },
    ];
    const hole = circlePts({ x: 5, z: 5 }, 3, 24);
    const left = subtract(triangulate(square), hole);
    const area = left.reduce((a, p) => a + Math.abs(signedArea(p)), 0);
    expect(area).toBeCloseTo(100 - Math.abs(signedArea(hole)), 6);
  });
});

describe('buildBlockout', () => {
  it('builds every block as one mesh, named and keyed by its id', () => {
    const zoo = buildBlockout(FIXTURE_MAP);
    expect([...zoo.blocks.keys()].sort()).toEqual(FIXTURE_MAP.blocks.map((b) => b.id).sort());
    for (const [id, mesh] of zoo.blocks) {
      expect(mesh).toBeInstanceOf(THREE.Mesh);
      expect(mesh.name).toBe(`block-${id}`);
      expect(mesh.children).toHaveLength(0);
      const pos = mesh.geometry.getAttribute('position');
      expect(pos.count).toBeGreaterThan(0);
      for (let i = 0; i < pos.array.length; i++) expect(Number.isFinite(pos.array[i])).toBe(true);
    }
    expect(zoo.blockers).toContain(zoo.fountain);
    expect(zoo.blockers).toContain(zoo.wall);
    expect(zoo.blockers).not.toContain(zoo.terrain);
    zoo.dispose();
  });

  it("a solid block's core stands tall; a court's kiosks stay low", () => {
    const zoo = buildBlockout(FIXTURE_MAP);
    const solid = FIXTURE_MAP.blocks.find((b) => b.kind === 'solid')!;
    const court = FIXTURE_MAP.blocks.find((b) => b.kind === 'court')!;
    const top = (id: string) => zoo.blocks.get(id)!.geometry.boundingBox!.max.y;
    expect(top(solid.id) - solid.floorHeight).toBeGreaterThan(3.5);
    expect(top(court.id) - court.floorHeight).toBeLessThan(2);
    zoo.dispose();
  });

  it('the terrain surface is heightAt everywhere inside the wall', () => {
    const { checked, bad } = surfaceMismatches(FIXTURE_MAP);
    expect(checked).toBeGreaterThan(1500);
    expect(bad).toEqual([]);
  });

  it('a raised plaza and the ramp: the surface still follows heightAt', () => {
    const { checked, bad } = surfaceMismatches(PLAZA_UP);
    expect(checked).toBeGreaterThan(1500);
    expect(bad).toEqual([]);
  });

  it('the ledge face is closed all the way round (no gaps to see under the high ground)', () => {
    const zoo = buildBlockout(FIXTURE_MAP);
    zoo.root.updateMatrixWorld(true);
    const C = FIXTURE_MAP.center;
    const ramp = FIXTURE_MAP.ramps[0]!.region;
    const gaps: string[] = [];
    for (let a = 0; a < 360; a += 0.7) {
      const d = new THREE.Vector3(Math.cos((a * Math.PI) / 180), 0, Math.sin((a * Math.PI) / 180));
      for (const y of [0.15, 0.5, 0.85]) {
        const from = new THREE.Vector3(C.x, y, C.z).addScaledVector(d, 15);
        // Under the ramp there's nothing to see: it is solid to the eye from its sides.
        if (pointInPoly({ x: from.x, z: from.z }, ramp)) continue;
        if (!new THREE.Raycaster(from, d, 0, 8).intersectObject(zoo.terrain)[0])
          gaps.push(`${a.toFixed(1)}° @ ${y} m`);
      }
    }
    expect(gaps).toEqual([]);
    zoo.dispose();
  });

  for (const map of allMaps().filter((m) => m.id !== FIXTURE_MAP.id))
    it(`${map.id}: the terrain follows heightAt, one mesh per block`, () => {
      const { checked, bad } = surfaceMismatches(map);
      expect(checked).toBeGreaterThan(1000);
      expect(bad).toEqual([]);
      const zoo = buildBlockout(map);
      expect(zoo.blocks.size).toBe(map.blocks.length);
      expect(zoo.stats.chevrons).toBeGreaterThanOrEqual(map.slides.length);
      zoo.dispose();
    }, 60_000);

  it('draws ledge faces, slide chevrons and the brand colors', () => {
    const zoo = buildBlockout(FIXTURE_MAP);
    expect(zoo.stats.ledgeFaces).toBeGreaterThan(10);
    expect(zoo.stats.chevrons).toBeGreaterThan(2);
    // Every terrain vertex color is one of the token colors (pale biome grounds, plaza, ramp, ledge).
    const allowed = [
      ...Object.values(BIOME_COLORS).map((c) => c.ground),
      theme.zoo.plaza.num,
      theme.zoo.ramp.num,
      theme.zoo.ledge.num,
    ].map((n) => new THREE.Color(n));
    const col = zoo.terrain.geometry.getAttribute('color');
    const c = new THREE.Color();
    const seen = new Set<number>();
    for (let i = 0; i < col.count; i++) {
      c.fromBufferAttribute(col, i);
      const k = allowed.findIndex(
        (a) => Math.abs(a.r - c.r) + Math.abs(a.g - c.g) + Math.abs(a.b - c.b) < 1e-4,
      );
      expect(k).toBeGreaterThanOrEqual(0);
      seen.add(k);
    }
    // All four biome tints show on the fixture.
    for (let k = 0; k < 4; k++) expect(seen.has(k)).toBe(true);
    zoo.dispose();
  });
});

describe('BlockCuller', () => {
  function twoBlocks(): THREE.Mesh[] {
    return [0, 80].map((x) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(4, 4, 4));
      m.position.set(x, 2, 0);
      return m;
    });
  }

  it('drops blocks beyond the far distance, per view', () => {
    const [near, far] = twoBlocks();
    const culler = new BlockCuller([near!, far!]);
    const eye = new THREE.Vector3(0, 6, -8);
    expect(culler.update(0, eye, 60)).toBe(1);
    expect(culler.visibleIn(0, near!)).toBe(true);
    expect(culler.visibleIn(0, far!)).toBe(false);
    // Another view standing by the far block sees only that one.
    expect(culler.update(1, new THREE.Vector3(80, 6, -8), 60)).toBe(1);
    expect(culler.visibleIn(1, far!)).toBe(true);
    expect(culler.visibleIn(1, near!)).toBe(false);
    // View 0 is untouched by view 1's pass.
    expect(culler.visibleIn(0, near!)).toBe(true);
  });

  it("a view's camera sees a block only while it is on that view's layer", () => {
    const [near, far] = twoBlocks();
    const culler = new BlockCuller([near!, far!]);
    const cam = new THREE.PerspectiveCamera();
    BlockCuller.setupCamera(cam, 2);
    culler.update(2, new THREE.Vector3(0, 6, -8), 60);
    expect(near!.layers.test(cam.layers)).toBe(true);
    expect(far!.layers.test(cam.layers)).toBe(false);
    // A default camera (layer 0 only) sees no blocks; the shadow camera (all layers) sees both.
    expect(near!.layers.test(new THREE.PerspectiveCamera().layers)).toBe(false);
    const all = new THREE.Layers();
    all.enableAll();
    expect(far!.layers.test(all)).toBe(true);
  });
});
