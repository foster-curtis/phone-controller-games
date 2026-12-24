// Dressed zoo blocks (SPEC §6.5 "Landmarks and dressing", §6.17): each silhouette kind from the block
// name list (src/content/maps/names.ts) gets a builder that fills the block's own footprint. Looks
// only: outlines, floors and kiosk footprints come from the map and never change here. A kind
// without a builder keeps its block-out. One geometry per block, so it culls and fades on its own.
import type * as THREE from 'three';
import type { Block, MapDef } from '../../../content/maps/types';
import { heightAt } from '../../sim/geom';
import { GeoBuilder } from '../blockout/mesh';
import { centroid } from '../blockout/poly';
import { Kit } from '../kit';
import * as arctic from './arctic';
import { dropUndersides, hash, reach, share, simplify, TONES, type Ctx, type Pt } from './common';
import { court } from './courts';
import * as desert from './desert';
import * as jungle from './jungle';
import * as savannah from './savannah';

const DRESSERS: Readonly<Record<string, (c: Ctx) => void>> = {
  'gorilla-rock': jungle.gorillaGrove,
  'giant-roots': jungle.kapokRoots,
  'aviary-dome': jungle.parrotPerch,
  'temple-ruin': jungle.tigerTemple,
  'rope-towers': jungle.orangutanTowers,
  'bamboo-clump': jungle.bambooThicket,
  'mud-pool': jungle.hippoWallow,
  waterfall: jungle.vineFalls,
  'log-shelter': jungle.tapirTrail,
  'giant-tree': jungle.stranglerFig,
  'ice-floe': arctic.penguinPoint,
  'ice-arch': arctic.icicleGate,
  'seal-rock': arctic.sealRock,
  'ice-cliff': arctic.polarBearPeak,
  'snow-boulders': arctic.snowballStack,
  'pebble-beach': arctic.walrusBeach,
  'den-mound': arctic.foxDen,
  glacier: arctic.frostbiteRidge,
  'sea-stack': arctic.puffinCliffs,
  'ice-spikes': arctic.iceSpikes,
  'shell-dome': desert.tortoiseGarden,
  mesa: desert.redMesa,
  'coil-tower': desert.snakeHouse,
  'basking-rocks': desert.lizardLounge,
  'stone-keep': desert.komodoKeep,
  'cactus-field': desert.cactusPatch,
  'canyon-pen': desert.gilaGulch,
  'rock-arch': desert.rockArch,
  'corral-dunes': desert.camelCorral,
  hoodoos: desert.hoodooSpires,
  'tall-trees': savannah.giraffeHeights,
  'boulder-pile': savannah.balancingRocks,
  'grass-plain': savannah.zebraPlains,
  'pride-rock': savannah.lionRock,
  waterhole: savannah.elephantWaterhole,
  'termite-mounds': savannah.termiteMounds,
  'mud-wallow': savannah.rhinoRange,
  baobab: savannah.baobab,
  'burrow-mound': savannah.meerkatMound,
  acacia: savannah.acaciaGrove,
  'market-stalls': court,
  'kiosk-row': court,
  'adobe-stalls': court,
  'safari-tents': court,
  'hut-cafe': court,
  igloo: court,
  'tent-bazaar': court,
  'lookout-tower': court,
};

/** The silhouette kinds that have art; any other shows its block-out. */
export const DRESSED_KINDS: readonly string[] = Object.keys(DRESSERS);

/**
 * A block's own (x, z) in the world: +z outward from the plaza, +x along the ring, meters from the
 * block's middle (the same directions its builder uses).
 */
export function spotIn(map: MapDef, block: Block, x: number, z: number): Pt & { yaw: number } {
  const o = centroid(block.outline);
  const yaw = Math.atan2(o.x - map.center.x, o.z - map.center.z);
  return {
    x: o.x + Math.sin(yaw) * z + Math.cos(yaw) * x,
    z: o.z + Math.cos(yaw) * z - Math.sin(yaw) * x,
    yaw,
  };
}

/** A block's art in world space, or null while its kind has none. */
export function dressBlock(map: MapDef, block: Block): THREE.BufferGeometry | null {
  const build = DRESSERS[block.silhouette ?? ''];
  if (!build) return null;
  const o = centroid(block.outline);
  const outline = simplify(block.outline).map((p) => ({ x: p.x - o.x, z: p.z - o.z }));
  const yaw = Math.atan2(o.x - map.center.x, o.z - map.center.z);
  let low = 0;
  for (const p of outline) {
    const l = Math.hypot(p.x, p.z) || 1;
    const h = heightAt(map, o.x + p.x + (p.x / l) * 0.4, o.z + p.z + (p.z / l) * 0.4);
    low = Math.min(low, h - block.floorHeight);
  }
  let seed = hash(block.id);
  const k = new Kit();
  const b = new GeoBuilder();
  build({
    k,
    b,
    block,
    outline,
    y0: low - 0.05,
    tone: TONES[block.biome],
    out: { x: Math.sin(yaw), z: Math.cos(yaw) },
    yaw,
    rnd: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    at: (a, f) => {
      const dx = Math.sin(yaw + a);
      const dz = Math.cos(yaw + a);
      const r = reach(outline, dx, dz) * f;
      return { x: dx * r, z: dz * r };
    },
  });
  // Only the kit's closed pieces have undersides; the builder's caps are wound either way.
  const all = new Kit().raw(b.geometry());
  if (!k.empty) all.raw(dropUndersides(k.build()));
  const g = share(all.build());
  g.translate(o.x, block.floorHeight, o.z);
  g.computeBoundingBox();
  g.computeBoundingSphere();
  return g;
}
