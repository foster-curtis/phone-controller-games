// The compiled zoo map (SPEC §6.5, §6.6, §12.7): a `MapDef` v2 turned into the shapes the sim, the
// bots and the renderers read. No per-round part (decision #79): one `ZooMap` per map, built once.
// Compiles the fixture and the generated zoos (CTMR1): polygon colliders, the height field behind
// `heightAt`, slide lanes and the plaza spawns.
import type { MapDef, Slide } from '../../content/maps/types';
import { circle, poly, type HeightSource, type Shape, type Vec2 } from './geom';

/**
 * The compiled map every runtime module reads (SPEC §12.7). It is a `HeightSource`, so
 * `heightAt(map, x, z)` works on it as on the `MapDef`.
 */
export interface ZooMap extends HeightSource {
  id: string;
  /** Bounding square: the map lies inside [0, width] × [0, depth] (both `MapDef.across`). */
  width: number;
  depth: number;
  /** The data it was compiled from (renderers and the overview draw from it). */
  def: MapDef;
  /**
   * Everything nobody walks through: solid blocks, kiosks, the fountain, water, ledges and the
   * octagon wall (SPEC §6.5 "ledges block everyone, both ways").
   */
  colliders: Shape[];
  slides: Slide[];
  /** Each slide's lane as a polygon (`slides` order): the strip a sliding body follows. */
  slideLanes: Vec2[][];
  spawns: { monkey: Vec2; keepers: Vec2[] };
  /** Loop points for the bots (dev only; never drawn). */
  waypoints: Vec2[];
}

/** Ledge colliders are this thick (meters), centered on the ledge line. */
export const LEDGE_THICKNESS = 0.3;

/**
 * The outline wound clockwise on a north-up map (positive shoelace area with x east, z south, the
 * order the ring outlines run in): `pts` itself if it already is, else a reversed copy. Every map
 * outline is simple and wound this way (CTMR1-fix-1), so code that walks an outline's edges can rely
 * on the inside lying on one side.
 */
export function clockwise<T extends Vec2>(pts: readonly T[]): T[] {
  let a = 0;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    a += pts[j]!.x * pts[i]!.z - pts[i]!.x * pts[j]!.z;
  }
  return a < 0 ? [...pts].reverse() : [...pts];
}

/** A segment a→b as a quad `t` thick (walls, ledges), wound clockwise. */
export function segmentQuad(a: Vec2, b: Vec2, t: number): Vec2[] {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l = Math.hypot(dx, dz) || 1;
  const nx = (-dz / l) * (t / 2);
  const nz = (dx / l) * (t / 2);
  return clockwise([
    { x: a.x + nx, z: a.z + nz },
    { x: b.x + nx, z: b.z + nz },
    { x: b.x - nx, z: b.z - nz },
    { x: a.x - nx, z: a.z - nz },
  ]);
}

/**
 * A slide's lane as one polygon `width` wide (out along the lane, back along its other side), wound
 * clockwise.
 */
export function laneStrip(s: Slide): Vec2[] {
  const left: Vec2[] = [];
  const right: Vec2[] = [];
  const pts = s.lane;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[Math.max(0, i - 1)]!;
    const b = pts[Math.min(pts.length - 1, i + 1)]!;
    const l = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    const nx = (-(b.z - a.z) / l) * (s.width / 2);
    const nz = ((b.x - a.x) / l) * (s.width / 2);
    left.push({ x: pts[i]!.x + nx, z: pts[i]!.z + nz });
    right.push({ x: pts[i]!.x - nx, z: pts[i]!.z - nz });
  }
  return clockwise([...left, ...right.reverse()]);
}

/** Compiles map data into the runtime map. */
export function toZooMap(def: MapDef): ZooMap {
  const colliders: Shape[] = [];
  for (const b of def.blocks) {
    if (b.kind === 'solid') colliders.push(poly(b.outline));
    for (const k of b.kiosks) colliders.push(poly(k));
  }
  colliders.push(circle(def.plaza.center.x, def.plaza.center.z, def.plaza.fountainRadius));
  for (const w of def.water) colliders.push(poly(w));
  for (const l of def.ledges) {
    for (let i = 1; i < l.line.length; i++) {
      colliders.push(poly(segmentQuad(l.line[i - 1]!, l.line[i]!, LEDGE_THICKNESS)));
    }
  }
  const w = def.wall.outline;
  for (let i = 0; i < w.length; i++) {
    colliders.push(poly(segmentQuad(w[i]!, w[(i + 1) % w.length]!, def.wall.thickness)));
  }
  return {
    id: def.id,
    width: def.across,
    depth: def.across,
    def,
    colliders,
    slides: def.slides,
    slideLanes: def.slides.map(laneStrip),
    heightField: def.heightField,
    ramps: def.ramps,
    spawns: { monkey: def.monkeySpawn, keepers: def.keeperSpawns },
    waypoints: def.waypoints ?? [],
  };
}

/** Everything that never moves (the walking colliders; nothing is rolled per round, #79). */
export function staticColliders(map: ZooMap): Shape[] {
  return map.colliders;
}
