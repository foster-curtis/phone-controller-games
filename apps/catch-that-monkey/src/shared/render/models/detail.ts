// Level of detail for dressed blocks (SPEC §6.17 budget, §12.8): the TV draws one scene up to four
// times a frame and a phone draws it too, and a block across the zoo is a few dozen pixels. Each
// block's pieces are ordered big to small, so a far view or the shadow pass simply stops drawing
// partway down the list. Still one mesh and one draw call per block, chosen per camera.
import * as THREE from 'three';
import type { BlockKind } from '../../../content/maps/types';

/** From this far (m) pieces smaller than this (m) aren't drawn: 8 px or less on a TV quadrant. */
const FAR: readonly [from: number, size: number][] = [
  [45, 1.3],
  [32, 0.8],
  [21, 0.45],
  [12, 0.22],
];
/** Pieces smaller than this cast no shadow (m); a court's kiosks are all small pieces. */
const SHADOW_SIZE = { solid: 1.7, court: 1.15 } as const;
/**
 * Camera rays skip pieces smaller than this (m): a leaf or a pebble never hides a character, and the
 * ray index is built from fewer triangles when a round loads.
 */
const BLOCKER_SIZE = 0.45;

/** Geometry `userData` key: how many leading indices camera rays test (`BlockerIndex`, cameras.ts). */
export const BLOCKER_INDICES = 'ctmBlockerIndices';

/** Orders an indexed geometry's connected pieces big to small; returns each size's index count. */
export function sortPieces(geo: THREE.BufferGeometry): (size: number) => number {
  const index = geo.index!;
  const pos = geo.getAttribute('position');
  const parent = Array.from({ length: pos.count }, (_, i) => i);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]!]!;
      i = parent[i]!;
    }
    return i;
  };
  for (let i = 0; i < index.count; i += 3) {
    const a = root(index.getX(i));
    parent[root(index.getX(i + 1))] = a;
    parent[root(index.getX(i + 2))] = a;
  }
  const boxes = new Map<number, THREE.Box3>();
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    const r = root(i);
    const box = boxes.get(r) ?? new THREE.Box3();
    boxes.set(r, box.expandByPoint(v.fromBufferAttribute(pos, i)));
  }
  const sizes = new Map([...boxes].map(([r, b]) => [r, b.getSize(v).length()]));
  const tris = Array.from({ length: index.count / 3 }, (_, i) => {
    const at = index.getX(i * 3);
    return { i, size: sizes.get(root(at))! };
  }).sort((a, b) => b.size - a.size);
  const next = new Uint32Array(index.count);
  tris.forEach((t, k) => {
    for (let j = 0; j < 3; j++) next[k * 3 + j] = index.getX(t.i * 3 + j);
  });
  geo.setIndex(new THREE.BufferAttribute(next, 1));
  return (size) => {
    const n = tris.findIndex((t) => t.size < size);
    return (n < 0 ? tris.length : n) * 3;
  };
}

/** Makes a block's mesh draw less of itself far away and in the shadow pass. */
export function addDetailLevels(mesh: THREE.Mesh, kind: BlockKind): void {
  const geo = mesh.geometry;
  const upTo = sortPieces(geo);
  const levels = FAR.map(([from, size]) => [from, upTo(size)] as const);
  const shadow = upTo(SHADOW_SIZE[kind]);
  geo.userData[BLOCKER_INDICES] = upTo(BLOCKER_SIZE);
  geo.computeBoundingSphere();
  const middle = geo.boundingSphere!.center;
  const eye = new THREE.Vector3();
  const all = (): void => geo.setDrawRange(0, Infinity);
  mesh.onBeforeRender = (_r, _s, camera) => {
    const d = eye.setFromMatrixPosition(camera.matrixWorld).distanceTo(middle);
    const level = levels.find(([from]) => d > from);
    if (level) geo.setDrawRange(0, level[1]);
  };
  mesh.onAfterRender = all; // rays and the other views see the whole block
  mesh.onBeforeShadow = () => geo.setDrawRange(0, shadow);
  mesh.onAfterShadow = all;
}
