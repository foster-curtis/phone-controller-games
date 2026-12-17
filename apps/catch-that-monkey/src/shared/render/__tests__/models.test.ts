// The zoo's art (SPEC §6.5, §6.17): every block on every map is dressed inside its own footprint, the
// centerpieces leave the animals room, and every animal stands in its pen.
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { ZOO_R4 } from '../../../content/maps';
import { pointInPoly, type Vec2 } from '../../sim/geom';
import { theme } from '../../theme';
import { inset } from '../blockout/poly';
import { buildBlockMesh } from '../blockout/blocks';
import { blockoutMaterial, GeoBuilder } from '../blockout/mesh';
import { buildAnimals, PENS, SPECIES, speciesGeometry, type SpeciesId } from '../models/animals';
import { PEN_GROUND_M } from '../models/common';
import { dressBlock, DRESSED_KINDS, spotIn } from '../models/dress';
import { dressPlaza, fountainGeometry, PLAZA_STYLES } from '../models/plaza';

const dressed = ZOO_R4.blocks.map((block) => ({ block, geo: dressBlock(ZOO_R4, block)! }));

/** Distance from a point to an outline's nearest edge. */
function edge(p: Vec2, pts: readonly Vec2[]): number {
  return Math.min(
    ...pts.map((a, i) => {
      const b = pts[(i + 1) % pts.length]!;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1);
      const k = Math.min(1, Math.max(0, t));
      return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
    }),
  );
}

describe('dressed blocks', () => {
  it('has art for every silhouette kind on the biggest zoo', () => {
    const kinds = new Set(ZOO_R4.blocks.map((b) => b.silhouette));
    expect(kinds.size).toBe(48);
    for (const k of kinds) expect(DRESSED_KINDS, k).toContain(k);
  });

  it('keeps to the footprint below head height, so what you bump into is what you see', () => {
    for (const { block, geo } of dressed) {
      if (block.kind === 'court') continue;
      const pos = geo.getAttribute('position');
      let worst = 0;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i) - block.floorHeight;
        const p = { x: pos.getX(i), z: pos.getZ(i) };
        if (y > 0.1 && y < 2 && !pointInPoly(p, block.outline))
          worst = Math.max(worst, edge(p, block.outline));
      }
      expect(worst, block.name).toBeLessThan(0.3);
    }
  });

  it("leaves at least half of every pen's ground open from above", () => {
    for (const { block, geo } of dressed) {
      if (block.landmark !== 'enclosure') continue;
      const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
      const inner = inset(block.outline, 0.88);
      const xs = inner.map((p) => p.x);
      const zs = inner.map((p) => p.z);
      let n = 0;
      let covered = 0;
      for (let x = Math.min(...xs); x < Math.max(...xs); x += 0.4)
        for (let z = Math.min(...zs); z < Math.max(...zs); z += 0.4) {
          if (!pointInPoly({ x, z }, inner)) continue;
          n++;
          const ray = new THREE.Raycaster(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0));
          const hit = ray.intersectObject(mesh)[0];
          if (hit && hit.point.y - block.floorHeight > PEN_GROUND_M + 0.5) covered++;
        }
      expect(covered / n, block.name).toBeLessThanOrEqual(0.5);
    }
  }, 60_000);

  it('never paints the scenery in a player color', () => {
    const hats = Object.values(theme.players).map((p) => new THREE.Color(p.fill.num));
    for (const { block, geo } of dressed) {
      const col = geo.getAttribute('color');
      const c = new THREE.Color();
      for (let i = 0; i < col.count; i++) {
        c.fromBufferAttribute(col, i);
        for (const h of hats)
          expect(Math.abs(c.r - h.r) + Math.abs(c.g - h.g) + Math.abs(c.b - h.b)).toBeGreaterThan(
            0.02,
          );
      }
      expect(block.name).toBeTruthy();
    }
  });
});

describe('animals', () => {
  it('gives every enclosure its own species', () => {
    const pens = ZOO_R4.blocks.filter((b) => b.landmark === 'enclosure');
    const species = pens.map((b) => PENS[b.silhouette!]?.species);
    expect(pens).toHaveLength(24);
    expect(new Set(species).size).toBe(24);
    expect(species).not.toContain(undefined);
  });

  it('stands every animal inside its wall', () => {
    for (const block of ZOO_R4.blocks)
      for (const [x, z] of PENS[block.silhouette ?? '']?.homes ?? []) {
        const p = spotIn(ZOO_R4, block, x, z);
        expect(pointInPoly(p, block.outline), `${block.name} ${x},${z}`).toBe(true);
        expect(edge(p, block.outline), `${block.name} ${x},${z}`).toBeGreaterThan(0.5);
      }
  });

  it('keeps the closed shapes wound outward, so dropping undersides never opens a back', () => {
    for (const id of ['camel', 'lion'] as const) {
      const g = speciesGeometry(id).body;
      g.computeBoundingBox();
      const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial());
      const top = g.boundingBox!.max.y;
      const ray = new THREE.Raycaster(
        new THREE.Vector3(0.02, top + 1, 0),
        new THREE.Vector3(0, -1, 0),
      );
      expect(ray.intersectObject(mesh)[0]?.point.y ?? 0, id).toBeGreaterThan(top * 0.5);
    }
  });

  it('keeps each species light, and draws them all with one mesh', () => {
    for (const id of Object.keys(SPECIES) as SpeciesId[]) {
      const g = speciesGeometry(id);
      const tris = (g.body.index!.count + g.head.index!.count) / 3;
      expect(tris, id).toBeLessThan(1400);
    }
    const a = buildAnimals(ZOO_R4, blockoutMaterial());
    expect(a.root.children).toHaveLength(1);
    expect(a.count).toBeGreaterThan(70);
    a.update(1.5);
    a.dispose();
  });
});

describe('detail levels', () => {
  it('draws less far away and in the shadow pass, and leaves the whole block for rays', () => {
    const block = ZOO_R4.blocks.find((b) => b.silhouette === 'pebble-beach')!;
    const mesh = buildBlockMesh(ZOO_R4, block, blockoutMaterial());
    const full = mesh.geometry.index!.count;
    const drawnFrom = (d: number): number => {
      const cam = new THREE.PerspectiveCamera();
      cam.position.copy(mesh.geometry.boundingSphere!.center).add(new THREE.Vector3(d, 0, 0));
      cam.updateMatrixWorld();
      const call = [null, null, cam, mesh.geometry, mesh.material, null] as unknown as Parameters<
        typeof mesh.onBeforeRender
      >;
      mesh.onBeforeRender(...call);
      const n = Math.min(full, mesh.geometry.drawRange.count);
      mesh.onAfterRender(...call);
      return n;
    };
    expect(drawnFrom(8)).toBe(full);
    expect(drawnFrom(25)).toBeLessThan(full);
    expect(drawnFrom(50)).toBeLessThan(drawnFrom(25));
    expect(drawnFrom(50)).toBeGreaterThan(0);
    expect(mesh.geometry.drawRange.count).toBe(Infinity);
  });
});

describe('plaza', () => {
  const { center, height, fountainRadius } = ZOO_R4.plaza;

  it('keeps every railing, pot and lamp out of reach: on the ledge or past it', () => {
    for (const style of PLAZA_STYLES) {
      const geo = dressPlaza(ZOO_R4, new GeoBuilder(), style)!;
      const pos = geo.getAttribute('position');
      let nearest = Infinity;
      for (let i = 0; i < pos.count; i++)
        nearest = Math.min(nearest, Math.hypot(pos.getX(i) - center.x, pos.getZ(i) - center.z));
      // The plaza's edge is 9 m out at its closest and a body's middle stops half a meter short.
      expect(nearest, style).toBeGreaterThan(8.45);
    }
  });

  it('keeps ramps and slide mouths clear', () => {
    for (const style of PLAZA_STYLES) {
      const pos = dressPlaza(ZOO_R4, new GeoBuilder(), style)!.getAttribute('position');
      for (let i = 0; i < pos.count; i++) {
        const p = { x: pos.getX(i), z: pos.getZ(i) };
        for (const r of ZOO_R4.ramps) expect(pointInPoly(p, r.region), style).toBe(false);
        for (const s of ZOO_R4.slides) {
          if (s.kind !== 'plaza') continue;
          const l = Math.hypot(s.bottom.x - s.top.x, s.bottom.z - s.top.z);
          const ux = (s.bottom.x - s.top.x) / l;
          const uz = (s.bottom.z - s.top.z) / l;
          const t = (p.x - s.top.x) * ux + (p.z - s.top.z) * uz;
          const off = Math.abs((p.x - s.top.x) * -uz + (p.z - s.top.z) * ux);
          expect(t > 0 && t < l && off < s.width / 2, `${style} ${s.id}`).toBe(false);
        }
      }
    }
  });

  it('keeps the fountain on its own footprint up to head height', () => {
    for (const style of PLAZA_STYLES) {
      const pos = fountainGeometry(ZOO_R4, style).getAttribute('position');
      for (let i = 0; i < pos.count; i++)
        if (pos.getY(i) - height < 2)
          expect(Math.hypot(pos.getX(i) - center.x, pos.getZ(i) - center.z)).toBeLessThan(
            fountainRadius + 0.2,
          );
    }
  });
});
