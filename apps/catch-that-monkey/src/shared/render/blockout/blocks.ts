// Block-out blocks (SPEC §6.5 "exactly two kinds of block", enclosures "a low wall, animals on raised
// ground behind it, and a tall core", §6.17 budget; BUILD_PLAN CTMR4): every block is extruded from
// its outline as **one mesh**, so each camera can cull it and fade it on its own. Solid: a low wall
// round the raised ground, and a tall core. Court: a paved floor and its low kiosks.
import * as THREE from 'three';
import type { Block, MapDef } from '../../../content/maps/types';
import { heightAt, type Vec2 } from '../../sim/geom';
import { BIOME_COLORS, FEATURE_COLORS } from './colors';
import { addDetailLevels } from '../models/detail';
import { dressBlock } from '../models/dress';
import { GeoBuilder } from './mesh';
import { centroid, inset } from './poly';

/** Block-out sizes (m), until the art pass dresses the footprints (CTM17). */
export const BLOCK_SIZES = {
  /** A solid block's low wall and raised ground, above its floor. */
  lowWallM: 0.9,
  /** A solid block's core top, above its floor: tall enough to hide the far side. */
  coreM: 4.2,
  /** The core's outline, shrunk toward the block's centroid by this factor. */
  coreInset: 0.5,
  /** Kiosk height above the court floor. */
  kioskM: 1.4,
  /** The paved court floor sits this far over the ground (no z-fighting). */
  courtFloorLiftM: 0.03,
} as const;

/** The lowest ground just outside an outline: the block's sides reach down to it. */
export function groundUnder(map: MapDef, outline: readonly Vec2[]): number {
  const c = centroid(outline);
  let lo = Infinity;
  for (const p of outline) {
    const dx = p.x - c.x;
    const dz = p.z - c.z;
    const l = Math.hypot(dx, dz) || 1;
    lo = Math.min(lo, heightAt(map, p.x + (dx / l) * 0.4, p.z + (dz / l) * 0.4));
  }
  return lo;
}

/** One block as one mesh named `block-<id>` (`userData.blockId`). */
export function buildBlockMesh(map: MapDef, block: Block, material: THREE.Material): THREE.Mesh {
  const dressed = dressBlock(map, block);
  if (dressed) {
    const mesh = blockMesh(block, dressed, material);
    addDetailLevels(mesh, block.kind);
    return mesh;
  }
  const b = new GeoBuilder();
  const accent = BIOME_COLORS[block.biome].accent;
  const floor = block.floorHeight;
  const y0 = Math.min(floor, groundUnder(map, block.outline)) - 0.05;
  if (block.kind === 'solid') {
    const top = floor + BLOCK_SIZES.lowWallM;
    b.prism(block.outline, y0, top, FEATURE_COLORS.ledge, accent);
    b.prism(
      inset(block.outline, BLOCK_SIZES.coreInset),
      top - 0.01,
      floor + BLOCK_SIZES.coreM,
      accent,
      accent,
    );
  } else {
    b.flat(block.outline, floor + BLOCK_SIZES.courtFloorLiftM, FEATURE_COLORS.plaza);
    for (const k of block.kiosks)
      b.prism(k, floor - 0.05, floor + BLOCK_SIZES.kioskM, FEATURE_COLORS.ledge, accent);
  }
  return blockMesh(block, b.geometry(), material);
}

function blockMesh(
  block: Block,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = `block-${block.id}`;
  mesh.userData['blockId'] = block.id;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}
