// The block-out renderer (SPEC §5, §6.5, §6.17 "re-check frame rate … with the block-out map, before
// the art is made", §12.8; BUILD_PLAN CTMR4, §8 `[plan]` block-out row): a plain 3D zoo from any
// `MapDef` v2. Outside the art boundary; `createZooModel(map)` (boundary.ts) adapts it, and the art
// pass (CTM17) dresses the same footprints. Draw calls: one terrain, one for water and slides, the
// wall, the fountain, and one mesh per block (culled and faded per camera).
import * as THREE from 'three';
import type { MapDef } from '../../../content/maps/types';
import { buildAnimals, type AnimalsModel } from '../models/animals';
import { addRampPlanks } from '../models/ground';
import { addDetailLevels } from '../models/detail';
import { dressPlaza, fountainGeometry } from '../models/plaza';
import { buildBlockMesh } from './blocks';
import { addSlide, addWall, addWater } from './features';
import { blockoutMaterial, GeoBuilder } from './mesh';
import { buildTerrain, type TerrainStats } from './terrain';

export interface Blockout {
  readonly root: THREE.Group;
  /** The ground: walkable, never a camera blocker. */
  readonly terrain: THREE.Mesh;
  /** Water and slide lanes: on the ground, never blockers. */
  readonly features: THREE.Mesh;
  readonly wall: THREE.Mesh;
  readonly fountain: THREE.Mesh;
  /** One mesh per block, by block id. */
  readonly blocks: ReadonlyMap<string, THREE.Mesh>;
  /** What a camera ray may hit: every block, the fountain and the wall. */
  readonly blockers: readonly THREE.Mesh[];
  /** The animals in the enclosures: decoration, never blockers. */
  readonly animals: AnimalsModel;
  readonly stats: TerrainStats & { slides: number; chevrons: number };
  dispose(): void;
}

function meshOf(b: GeoBuilder, material: THREE.Material, name: string): THREE.Mesh {
  const m = new THREE.Mesh(b.geometry(), material);
  m.name = name;
  return m;
}

export function buildBlockout(map: MapDef): Blockout {
  const material = blockoutMaterial();
  const root = new THREE.Group();
  root.name = 'blockout';

  const tb = new GeoBuilder();
  const terrainStats = buildTerrain(map, tb);
  const terrain = meshOf(tb, material, 'zoo-ground');
  terrain.receiveShadow = true;

  const fb = new GeoBuilder();
  addWater(map, fb);
  addRampPlanks(map, fb);
  const railings = dressPlaza(map, fb);
  let chevrons = 0;
  for (const sl of map.slides) chevrons += addSlide(map, sl, fb);
  const features = meshOf(fb, material, 'zoo-features');
  features.receiveShadow = true;

  const wb = new GeoBuilder();
  addWall(map, wb);
  const wall = meshOf(wb, material, 'zoo-wall');
  wall.castShadow = true;
  wall.receiveShadow = true;

  const fountain = new THREE.Mesh(fountainGeometry(map), material);
  fountain.name = 'zoo-fountain';
  fountain.castShadow = true;
  fountain.receiveShadow = true;
  addDetailLevels(fountain, 'solid');

  const blocks = new Map<string, THREE.Mesh>();
  for (const block of map.blocks) blocks.set(block.id, buildBlockMesh(map, block, material));

  const animals = buildAnimals(map, material, blocks);
  if (railings) {
    const m = new THREE.Mesh(railings, material);
    m.name = 'zoo-plaza';
    m.castShadow = true;
    m.receiveShadow = true;
    addDetailLevels(m, 'solid');
    root.add(m);
  }

  root.add(terrain, features, wall, fountain, ...blocks.values(), animals.root);
  return {
    root,
    terrain,
    features,
    wall,
    fountain,
    blocks,
    animals,
    blockers: [...blocks.values(), fountain, wall],
    stats: { ...terrainStats, slides: map.slides.length, chevrons },
    dispose() {
      animals.dispose();
      root.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.geometry.dispose();
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.dispose();
      });
      material.dispose();
    },
  };
}

export { BlockCuller, MAX_VIEWS } from './cull';
export { lanePoint, laneHeight } from './features';
export { BIOME_COLORS, FEATURE_COLORS } from './colors';
