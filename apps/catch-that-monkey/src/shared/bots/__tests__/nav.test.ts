// The bots' nav over the rev 7 zoos (BUILD_PLAN CTMR6; SPEC §6.5 heights, ledges, ramps, slides):
// slides are one-way links, ledges are walls, ramps are walkable, and a route that follows a flow
// field never goes up a slide or across a ledge.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { ZOO_R2, ZOO_R3, ZOO_R4 } from '../../../content/maps';
import { dist, heightAt, type Vec2 } from '../../sim/geom';
import { ledgeBetween } from '../../sim/ledges';
import { toZooMap } from '../../sim/map';
import {
  buildGrid,
  cellCenter,
  cellIndex,
  distanceField,
  downhill,
  nearestFree,
  slideRoute,
  type NavGrid,
} from '../../sim/nav';
import { createBotWorld } from '../world';

const SLOW = 120_000;
const MAPS = [ZOO_R2, ZOO_R3, ZOO_R4].map(toZooMap);

/** Follows a field toward `to` from `from` in 0.3 m steps; a slide jumps to its landing. */
function route(g: NavGrid, field: Float32Array, from: Vec2, to: Vec2) {
  const pts: Vec2[] = [from];
  const slides: string[] = [];
  let p = from;
  for (let n = 0; n < 4000 && dist(p, to) > 1; n++) {
    const l = slideRoute(g, field, p);
    if (l) {
      slides.push(l.slide);
      p = cellCenter(g, l.to);
      pts.push(p);
      continue;
    }
    const d = downhill(g, field, p);
    if (!d) break;
    p = { x: p.x + d.x * 0.3, z: p.z + d.z * 0.3 };
    pts.push(p);
  }
  return { pts, slides, arrived: dist(p, to) <= 1.5 };
}

describe('nav', () => {
  it('links every slide one way, from just uphill of its top to its landing', () => {
    for (const map of MAPS) {
      const w = createBotWorld(map);
      for (const g of [w.grid, w.coarse]) {
        for (const s of map.slides) {
          const ls = (g.links ?? []).filter((l) => l.slide === s.id);
          expect(ls.length, `${map.id} ${s.id}`).toBeGreaterThan(0);
          for (const l of ls) {
            expect(dist(cellCenter(g, l.from), s.top)).toBeLessThan(2);
            expect(dist(cellCenter(g, l.to), s.bottom)).toBeLessThan(1.5);
            // Faster than running the lane.
            expect(l.cost * (g.cell ?? 0.5)).toBeLessThan(dist(s.top, s.bottom) + 2);
          }
        }
      }
    }
  });

  it('keeps heights per cell, walls at every ledge and walkable ramps', () => {
    const map = MAPS[2]!;
    const g = createBotWorld(map).grid;
    for (const r of map.def.ramps) {
      const mid = { x: (r.from.at.x + r.to.at.x) / 2, z: (r.from.at.z + r.to.at.z) / 2 };
      const i = cellIndex(g, mid);
      expect(g.free[i], r.id).toBe(1);
      expect(g.height![i]).toBeCloseTo(heightAt(map, cellCenter(g, i).x, cellCenter(g, i).z), 5);
    }
    // No two neighbouring free cells sit on either side of a ledge.
    let pairs = 0;
    for (let i = 0; i < g.free.length; i++) {
      if (!g.free[i] || i % g.cols === g.cols - 1) continue;
      for (const j of [i + 1, i + g.cols]) {
        if (j >= g.free.length || !g.free[j]) continue;
        pairs++;
        expect(ledgeBetween(map, cellCenter(g, i), cellCenter(g, j))).toBe(false);
      }
    }
    expect(pairs).toBeGreaterThan(1000);
  });

  it(
    'never routes up a slide or across a ledge; routes down a slide where it is the way',
    () => {
      for (const map of MAPS) {
        const w = createBotWorld(map);
        const g = w.grid;
        for (const s of map.slides) {
          const top = cellCenter(g, nearestFree(g, s.top));
          const bottom = cellCenter(g, nearestFree(g, s.bottom));
          // Up: from the landing back to the top, the long way round on foot.
          const upField = distanceField(g, [cellIndex(g, top)], { toSources: true });
          const up = route(g, upField, bottom, top);
          expect(up.arrived, `${map.id} ${s.id} up`).toBe(true);
          expect(up.slides).toEqual([]);
          for (let i = 1; i < up.pts.length; i++)
            expect(ledgeBetween(map, up.pts[i - 1]!, up.pts[i]!)).toBe(false);
          expect(up.pts.length * 0.3).toBeGreaterThan(dist(s.top, s.bottom) * 1.5);
          // Down: from the top to the landing, down the slide.
          const downField = distanceField(g, [cellIndex(g, bottom)], { toSources: true });
          const down = route(g, downField, top, bottom);
          expect(down.slides, `${map.id} ${s.id} down`).toEqual([s.id]);
        }
      }
    },
    SLOW,
  );

  it('fields from a source go down slides only (forward), fields to it up them only', () => {
    const map = MAPS[0]!;
    const g = createBotWorld(map).grid;
    const s = map.slides[0]!;
    const top = nearestFree(g, s.top);
    const bottom = nearestFree(g, s.bottom);
    const from = distanceField(g, [top]);
    const back = distanceField(g, [bottom]);
    // From the top the landing is near (the slide); from the landing the top is far (on foot).
    expect(from[bottom]!).toBeLessThan(back[top]! / 1.5);
    // A grid with no links is symmetric.
    const plain = buildGrid(map.width, map.depth, map.colliders, BALANCE.keeperRadius);
    expect(distanceField(plain, [top])[bottom]).toBeCloseTo(
      distanceField(plain, [bottom])[top]!,
      3,
    );
  });
});
