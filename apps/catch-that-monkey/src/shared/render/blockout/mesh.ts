// A small vertex-colored triangle builder for the block-out (SPEC §5 "merged per object into
// vertex-colored meshes that share one flat-shaded material", §12.8; BUILD_PLAN CTMR4). Every
// block-out piece is triangles with a color per vertex; one material per zoo draws them all.
import * as THREE from 'three';
import type { Vec2 } from '../../sim/geom';
import { triangulate } from './poly';

export class GeoBuilder {
  private readonly pos: number[] = [];
  private readonly col: number[] = [];
  private readonly c = new THREE.Color();

  get triangles(): number {
    return this.pos.length / 9;
  }

  /** One triangle; faces up/out don't matter (the material is double-sided and flat-shaded). */
  tri(a: THREE.Vector3Like, b: THREE.Vector3Like, c: THREE.Vector3Like, color: number): void {
    this.c.setHex(color);
    for (const p of [a, b, c]) {
      this.pos.push(p.x, p.y, p.z);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }

  quad(
    a: THREE.Vector3Like,
    b: THREE.Vector3Like,
    c: THREE.Vector3Like,
    d: THREE.Vector3Like,
    color: number,
  ): void {
    this.tri(a, b, c, color);
    this.tri(a, c, d, color);
  }

  /** A convex polygon as a fan, each corner at `y(p)`. */
  convex(pts: readonly Vec2[], y: (p: Vec2) => number, color: number): void {
    const v = pts.map((p) => ({ x: p.x, y: y(p), z: p.z }));
    for (let i = 1; i + 1 < v.length; i++) this.tri(v[0]!, v[i]!, v[i + 1]!, color);
  }

  /** A simple (maybe concave) polygon, flat at height `y`. */
  flat(pts: readonly Vec2[], y: number, color: number): void {
    for (const t of triangulate(pts)) this.convex(t, () => y, color);
  }

  /** Vertical wall a→b from `y0` up to `y1` (both per end). */
  wall(a: Vec2, b: Vec2, y0a: number, y0b: number, y1a: number, y1b: number, color: number): void {
    this.quad(
      { x: a.x, y: y0a, z: a.z },
      { x: b.x, y: y0b, z: b.z },
      { x: b.x, y: y1b, z: b.z },
      { x: a.x, y: y1a, z: a.z },
      color,
    );
  }

  /** An outline extruded from `y0` to `y1`: sides in `side`, the top cap in `top`. */
  prism(pts: readonly Vec2[], y0: number, y1: number, side: number, top: number): void {
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++)
      this.wall(pts[j]!, pts[i]!, y0, y0, y1, y1, side);
    this.flat(pts, y1, top);
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.computeBoundingSphere();
    g.computeBoundingBox();
    return g;
  }
}

/** The one material a zoo's block-out shares (fading clones it per blocker, cameras.ts). */
export function blockoutMaterial(): THREE.MeshLambertMaterial {
  return new THREE.MeshLambertMaterial({
    vertexColors: true,
    flatShading: true,
    side: THREE.DoubleSide,
  });
}
