// Map checks on the generated zoos (SPEC §6.5, §6.6, §7, §12.7; decisions #79, #81–#86): every map
// rule, once per map. BUILD_PLAN CTMR1 acceptance. Slides never count as a way out.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../balance';
import { heightAt, pointInPoly } from '../../../shared/sim/geom';
import { PLAZA_HEIGHT_STEPS, ringHeightSteps, rowFloorSteps } from '../../../shared/sim/heights';
import { toZooMap } from '../../../shared/sim/map';
import {
  bridges,
  centroid,
  courtFrontage,
  degrees,
  ledgeFindings,
  longestJunctionGap,
  pathGraph,
  pathWalk,
  polygonFindings,
  quarterTurnMisfits,
  samplePolyline,
  simpleFinding,
  slideFindings,
  unreachable,
} from '../checks';
import { generateZoo } from '../generate';
import { BLOCK_NAMES } from '../names';
import { FIXTURE_MAP, MAPS, mapById, mapsFor, ZOO_R2, ZOO_R3, ZOO_R4 } from '..';
import type { MapDef, RingCount } from '../types';

const ZOOS: [RingCount, MapDef][] = [
  [2, ZOO_R2],
  [3, ZOO_R3],
  [4, ZOO_R4],
];
const STEP = BALANCE.heightStepM;
/** Junction spacing limit: the top of the 2–3 s band at run speed, +20% (BUILD_PLAN §8 Q3/Q4). */
const MAX_JUNCTION_GAP_M = BALANCE.junctionSpacingS[1] * BALANCE.runSpeed * 1.2;
const angleOf = (def: MapDef, p: { x: number; z: number }): number =>
  ((Math.atan2(p.z - def.center.z, p.x - def.center.x) * 180) / Math.PI + 360) % 360;

describe('the zoo registry (§6.5, §12.7)', () => {
  it('maps each keeper count to its ring count, and finds every size by id', () => {
    for (const n of [2, 3, 4] as const) {
      expect(mapsFor(n)[0]!.id).toBe(`zoo-r${BALANCE.ringsByKeepers[n]}`);
      expect(MAPS[n][0]!.keeperSpawns.length).toBeGreaterThanOrEqual(4);
    }
    for (const [r, def] of ZOOS) expect(mapById(`zoo-r${r}`)).toBe(def);
  });

  it('plays zoo-r3 with 2 keepers and zoo-r4 with 3 or 4; zoo-r2 stays by id only (C3)', () => {
    expect(mapsFor(2)[0]!.id).toBe('zoo-r3');
    expect(mapsFor(3)[0]!.id).toBe('zoo-r4');
    expect(mapsFor(4)[0]!.id).toBe('zoo-r4');
    expect(mapById('zoo-r2')).toBe(ZOO_R2);
  });

  it('is deterministic: two builds deep-equal (#79)', () => {
    for (const [r, def] of ZOOS) expect(generateZoo(r)).toEqual(def);
  });

  it('smaller zoos are the 4-ring zoo with the outer rings and rows removed', () => {
    const big = new Map(ZOO_R4.blocks.map((b) => [b.id, b]));
    for (const def of [ZOO_R2, ZOO_R3]) {
      const dx = ZOO_R4.center.x - def.center.x;
      const dz = ZOO_R4.center.z - def.center.z;
      for (const b of def.blocks) {
        const twin = big.get(b.id)!;
        expect(twin.name).toBe(b.name);
        expect(twin.outline.length).toBe(b.outline.length);
        b.outline.forEach((p, i) => {
          expect(twin.outline[i]!.x - dx).toBeCloseTo(p.x, 6);
          expect(twin.outline[i]!.z - dz).toBeCloseTo(p.z, 6);
        });
      }
      expect(ZOO_R4.blocks.filter((b) => b.row < def.rings.length)).toHaveLength(def.blocks.length);
    }
  });

  it('reads its dimensions from the arguments (CTM15 can vary them)', () => {
    const wide = generateZoo(2, {
      pathWidthM: 5,
      blockDepthM: 8,
      plazaDiameterM: 18,
      plazaWaterDiameterM: 28,
      heightStepM: 1,
    });
    expect(wide.paths[0]!.width).toBe(5);
    expect(wide.across).toBeGreaterThan(ZOO_R2.across);
  });
});

describe.each(ZOOS)('zoo-r%i map checks (§6.5, §6.6)', (rings, def) => {
  const map = toZooMap(def);
  const graph = pathGraph(def);

  it('is the right size: across within ±5% of mapAcrossM, rings at the table radii', () => {
    const target = BALANCE.mapAcrossM[rings];
    expect(Math.abs(def.across - target) / target).toBeLessThanOrEqual(0.05);
    expect(def.rings.map((r) => r.index)).toEqual(Array.from({ length: rings }, (_, i) => i + 1));
    const ringStep = BALANCE.pathWidthM + BALANCE.blockDepthM;
    def.rings.forEach((r, i) => {
      expect(r.radius).toBeCloseTo(
        BALANCE.plazaWaterDiameterM / 2 + BALANCE.pathWidthM / 2 + i * ringStep,
        6,
      );
    });
    for (const p of [...def.wall.outline, ...def.paths.flatMap((x) => x.centerline)]) {
      expect(p.x).toBeGreaterThanOrEqual(0);
      expect(p.z).toBeGreaterThanOrEqual(0);
      expect(p.x).toBeLessThanOrEqual(def.across);
      expect(p.z).toBeLessThanOrEqual(def.across);
    }
  });

  it('has the rows table: 3 / 7 / 12 blocks per biome, courts only in rows 1 and 3', () => {
    const perBiome = { 2: 3, 3: 7, 4: 12 }[rings];
    for (const b of def.biomes)
      expect(def.blocks.filter((x) => x.biome === b.id)).toHaveLength(perBiome);
    for (const b of def.blocks) {
      expect(b.row).toBeLessThan(rings);
      if (b.kind === 'court') expect([1, 3]).toContain(b.row);
      expect(b.kind === 'court').toBe(b.landmark === 'court');
    }
    if (rings === 2) expect(def.blocks.some((b) => b.landmark === 'natural')).toBe(false);
  });

  it('never puts two courts in the same column', () => {
    for (const biome of def.biomes) {
      const courts = def.blocks.filter((b) => b.biome === biome.id && b.kind === 'court');
      for (const a of courts) {
        for (const b of courts) {
          if (a === b) continue;
          const span = a.outline.map((p) => angleOf(def, p));
          const lo = Math.min(...span);
          const hi = Math.max(...span);
          // No court spans east (0°/360°), so plain angles compare.
          expect(hi - lo).toBeLessThan(90);
          const at = angleOf(def, centroid(b.outline));
          const inside = at >= lo && at <= hi;
          expect(inside).toBe(false);
        }
      }
    }
  });

  it('every block has a unique name and a distinct silhouette', () => {
    const names = def.blocks.map((b) => b.name);
    expect(new Set(names).size).toBe(names.length);
    const sil = def.blocks.map((b) => b.silhouette);
    expect(new Set(sil).size).toBe(sil.length);
    for (const b of def.blocks) expect(b.name.length).toBeGreaterThan(0);
  });

  it('every path point is reachable on foot from the plaza, without slides', () => {
    expect(unreachable(graph)).toEqual([]);
    expect(graph.edges.length).toBeGreaterThan(0);
    const walk = pathWalk(map);
    // Clear of every collider by more than a keeper, and no step along any path.
    expect(walk.minClearance).toBeGreaterThan(BALANCE.keeperRadius);
    expect(walk.maxJump).toBeLessThan(0.15);
  });

  it('has no dead end: the path graph without slides is 2-edge-connected', () => {
    expect(bridges(graph)).toEqual([]);
    expect(Math.min(...degrees(graph))).toBeGreaterThanOrEqual(3);
  });

  it(`has a junction at least every ${MAX_JUNCTION_GAP_M.toFixed(1)} m along every path`, () => {
    const worst = longestJunctionGap(graph);
    expect(worst.len, worst.path).toBeLessThanOrEqual(MAX_JUNCTION_GAP_M);
  });

  it('maps onto itself under a quarter turn (every biome has the same layout)', () => {
    expect(quarterTurnMisfits(def)).toEqual([]);
  });

  it('heights match the §6.5 table', () => {
    for (const r of def.rings) {
      expect(r.height).toBe(ringHeightSteps(r.index) * STEP);
      const ring = def.paths.find((p) => p.id === `ring-${r.index}`)!;
      for (const p of samplePolyline(ring.centerline, true, 2))
        expect(heightAt(def, p.x, p.z)).toBe(r.height);
    }
    expect(def.plaza.height).toBe(PLAZA_HEIGHT_STEPS * STEP);
    expect(heightAt(def, def.center.x + 4, def.center.z)).toBe(def.plaza.height);
    for (const b of def.blocks) {
      expect(b.floorHeight).toBe(rowFloorSteps(b.row) * STEP);
      const c = centroid(b.outline);
      expect(pointInPoly(c, b.outline)).toBe(true);
      expect(heightAt(def, c.x, c.z)).toBe(b.floorHeight);
    }
    if (rings === 2) {
      const heights = new Set([
        ...def.rings.map((r) => r.height),
        ...def.blocks.map((b) => b.floorHeight),
      ]);
      expect([...heights]).toEqual([0]);
    }
  });

  it('every ledge separates two heights and never cuts a path', () => {
    expect(ledgeFindings(def)).toEqual([]);
    if (rings === 2) expect(def.ledges).toEqual([]);
    else expect(def.ledges.length).toBeGreaterThan(0);
  });

  it('ramps: four from the plaza, one per path crossing a raised row, each climbing', () => {
    expect(def.ramps.filter((r) => r.id.startsWith('ramp-plaza-'))).toHaveLength(4);
    const raisedCrossings = { 2: 0, 3: 4 * 4, 4: 4 * 4 + 4 * 5 }[rings];
    expect(def.ramps).toHaveLength(4 + raisedCrossings);
    for (const r of def.ramps) expect(r.from.h).not.toBe(r.to.h);
  });

  it('slides: 4 / 4 / 8, strictly downhill, landing on a path', () => {
    expect(def.slides).toHaveLength({ 2: 4, 3: 4, 4: 8 }[rings]);
    expect(def.slides.filter((s) => s.kind === 'plaza')).toHaveLength(4);
    expect(slideFindings(map, BALANCE.keeperRadius)).toEqual([]);
    for (const s of def.slides.filter((x) => x.kind === 'court')) {
      const court = def.blocks.find((b) => s.id === `slide-${b.id}`)!;
      expect(court.kind).toBe('court');
      expect(court.row).toBe(3);
      expect(pointInPoly(s.top, court.outline)).toBe(true);
    }
  });

  it('courts are frontage, never pockets: a long side open to level ground', () => {
    for (const b of def.blocks.filter((x) => x.kind === 'court')) {
      expect(courtFrontage(map, b.id), b.id).toBeGreaterThanOrEqual(6);
    }
  });

  it('spawns everyone on the plaza, clear of the fountain and each other', () => {
    for (const p of [...def.keeperSpawns, def.monkeySpawn]) {
      expect(Math.hypot(p.x - def.center.x, p.z - def.center.z)).toBeLessThan(def.plaza.radius);
      expect(Math.hypot(p.x - def.center.x, p.z - def.center.z)).toBeGreaterThan(
        def.plaza.fountainRadius + 1,
      );
      expect(heightAt(def, p.x, p.z)).toBe(def.plaza.height);
    }
  });

  it('compiles: solid blocks, kiosks, ledges, water, fountain and wall as colliders; slide lanes', () => {
    const kiosks = def.blocks.reduce((n, b) => n + b.kiosks.length, 0);
    const solid = def.blocks.filter((b) => b.kind === 'solid').length;
    expect(map.colliders.length).toBeGreaterThan(solid + kiosks + def.water.length + 8);
    expect(map.slideLanes).toHaveLength(def.slides.length);
    expect(map.spawns.keepers).toEqual(def.keeperSpawns);
    expect(map.width).toBe(def.across);
  });
});

describe('every polygon is simple and wound clockwise (CTMR1-fix-1)', () => {
  it.each([...ZOOS.map(([, d]) => d), FIXTURE_MAP].map((d) => [d.id, d] as const))(
    '%s: blocks, kiosks, ramps, ledges, slides, water, regions, wall and colliders',
    (_id, def) => {
      expect(polygonFindings(toZooMap(def))).toEqual([]);
    },
  );

  it('finds crossings, folds, touching edges and repeated points', () => {
    const p = (x: number, z: number): { x: number; z: number } => ({ x, z });
    expect(simpleFinding([p(0, 0), p(4, 0), p(4, 4), p(0, 4)])).toBeUndefined();
    expect(simpleFinding([p(0, 0), p(4, 4), p(4, 0), p(0, 3)])).toMatch(/meet/);
    // Doubling back along a side (what point-by-point clamping did to block outlines).
    expect(simpleFinding([p(0, 0), p(3, 0), p(2, 0), p(4, 0), p(4, 4), p(0, 4)])).toBeDefined();
    expect(simpleFinding([p(0, 0), p(4, 0), p(4, 0), p(0, 4)])).toMatch(/zero-length/);
    expect(simpleFinding([p(0, 0), p(4, 0), p(8, 0)])).toBe('no area');
    // A polygon touching itself at a vertex.
    expect(simpleFinding([p(0, 0), p(4, 0), p(2, 2), p(4, 4), p(0, 4), p(2, 2)])).toBeDefined();
    expect(simpleFinding([p(0, 0), p(4, 0), p(4, 4)], false)).toBeUndefined();
    expect(simpleFinding([p(0, 0), p(4, 0), p(4, 4), p(2, -1)], false)).toMatch(/meet/);
  });
});

describe('block names (§6.5 landmarks)', () => {
  it('cover every row slot with the right landmark kind, all names distinct', () => {
    const all = Object.values(BLOCK_NAMES).flat(2);
    expect(new Set(all.map((n) => n.name)).size).toBe(all.length);
    expect(new Set(all.map((n) => n.silhouette)).size).toBe(all.length);
    expect(all).toHaveLength(48);
  });
});
