// Map-building helpers for the three zoos (SPEC §6.5 "shared kit of parts", §12.7): enclosures, pens
// and tree rings written once so each map file stays readable layout data. Pure functions that
// return plain `MapDef` pieces; nothing here runs at play time.
import { circle, rect, v, type Rect } from '../../shared/sim/geom';
import type { Enclosure, Line, Prop } from './types';

/** The monkey enclosure's four stone walls (the door gap is cut by the compiled map, §12.7). */
export function enclosureWalls(a: Rect): Line[] {
  return [
    { kind: 'wall', a: v(a.x0, a.z0), b: v(a.x1, a.z0) },
    { kind: 'wall', a: v(a.x0, a.z1), b: v(a.x1, a.z1) },
    { kind: 'wall', a: v(a.x0, a.z0), b: v(a.x0, a.z1) },
    { kind: 'wall', a: v(a.x1, a.z0), b: v(a.x1, a.z1) },
  ];
}

/** An enclosure with its door in the south wall and four keepers' spots in its corners. */
export function southDoorEnclosure(x0: number, z0: number, x1: number, z1: number): Enclosure {
  const area = rect(x0, z0, x1, z1);
  const mx = (x0 + x1) / 2;
  const q = (x1 - x0) / 4;
  const zA = z0 + (z1 - z0) * 0.3;
  const zB = z0 + (z1 - z0) * 0.7;
  return {
    area,
    door: v(mx, z1),
    doorAxis: 'x',
    keeperSpawns: [v(mx - q, zA), v(mx + q, zA), v(mx - q, zB), v(mx + q, zB)],
  };
}

/** Fence segments from a list of corner points (open polyline). */
export function fencePath(...pts: [number, number][]): Line[] {
  const out: Line[] = [];
  for (let i = 1; i < pts.length; i++) {
    const [ax, az] = pts[i - 1]!;
    const [bx, bz] = pts[i]!;
    out.push({ kind: 'fence', a: v(ax, az), b: v(bx, bz) });
  }
  return out;
}

/** Wall segments from a list of corner points (open polyline). */
export function wallPath(...pts: [number, number][]): Line[] {
  return fencePath(...pts).map((l) => ({ ...l, kind: 'wall' as const }));
}

/** Trees as small structures (radius 0.7): each one is a tight loop to run around (§6.5). */
export function trees(...at: [number, number][]): Prop[] {
  return at.map(([x, z]) => ({ kind: 'tree' as const, shape: circle(x, z, 0.7) }));
}
