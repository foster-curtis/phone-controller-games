// Map viewer (BUILD_PLAN CTM8, CTMR0, CTMR7; SPEC §6.5, §12.7): URL params, the size numbers and map
// checks per size, the height raster, the view transform, and walk mode on the real sim (ramps,
// ledges, slides).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/balance';
import { allMaps, mapById, ZOO_R2, ZOO_R3, ZOO_R4 } from '../../content/maps';
import { heightAt } from '../../shared/sim/geom';
import { slideDir } from '../../shared/sim/slides';
import {
  fitTransform,
  heightGrid,
  initialView,
  legendItems,
  polyCentroid,
  screenToWorld,
  viewTransform,
  ZOOM_MAX,
} from '../draw';
import { mapStats } from '../model';
import { mapForParams, mapviewSearch, parseMapviewParams, viewerMapIds } from '../params';
import { createWalk, placeAt, resetWalk, stepWalk, walkView } from '../walk';

describe('mapview params', () => {
  it('parses map, 3d and walk, with fallbacks to zoo-r3', () => {
    expect(parseMapviewParams('?map=fixture&3d=1&walk=1')).toEqual({
      map: 'fixture',
      threeD: true,
      walk: true,
    });
    expect(parseMapviewParams('')).toEqual({ map: 'zoo-r3', threeD: false, walk: false });
    expect(parseMapviewParams('?map=nope').map).toBe('zoo-r3');
    expect(mapForParams(parseMapviewParams('?map=zoo-r2')).id).toBe('zoo-r2');
  });

  it('round-trips through the query string and lists every viewer map once', () => {
    const p = parseMapviewParams('?map=zoo-r4&walk=1');
    expect(parseMapviewParams(mapviewSearch(p))).toEqual(p);
    expect(mapviewSearch(p)).not.toContain('seed');
    expect(viewerMapIds()).toEqual(['zoo-r2', 'zoo-r3', 'zoo-r4', 'fixture']);
  });
});

describe('view transform', () => {
  it('fits the map inside the canvas', () => {
    const t = fitTransform(54, 40, 800, 600);
    expect(t.ox).toBeGreaterThanOrEqual(0);
    expect(t.oz).toBeGreaterThanOrEqual(0);
    expect(t.ox + 54 * t.scale).toBeLessThanOrEqual(800);
    expect(t.oz + 40 * t.scale).toBeLessThanOrEqual(600);
  });

  it('zooms about the view center and maps screen points back', () => {
    const v = initialView(100, 100);
    const fit = viewTransform(100, 100, 800, 600, v);
    expect(fit).toEqual(fitTransform(100, 100, 800, 600));
    const zoomed = viewTransform(100, 100, 800, 600, { ...v, zoom: 4 });
    expect(zoomed.scale).toBeCloseTo(fit.scale * 4);
    const mid = screenToWorld(zoomed, 400, 300);
    expect(mid.x).toBeCloseTo(50);
    expect(mid.z).toBeCloseTo(50);
    expect(ZOOM_MAX).toBeGreaterThan(1);
  });
});

describe.each([
  ['zoo-r2', ZOO_R2],
  ['zoo-r3', ZOO_R3],
  ['zoo-r4', ZOO_R4],
])('%s size panel and checks', (id, def) => {
  const stats = mapStats(def);

  it('reports the size numbers from the map', () => {
    expect(stats.size.across).toBe(def.across);
    expect(stats.size.ringRadii).toEqual(def.rings.map((r) => r.radius));
    expect(stats.size.slides).toBe({ 'zoo-r2': 4, 'zoo-r3': 4, 'zoo-r4': 8 }[id]);
    expect(stats.size.junctionMin).toBeGreaterThan(0);
    expect(stats.size.junctionMax).toBeGreaterThanOrEqual(stats.size.junctionMin);
    expect(stats.size.junctionMax).toBeLessThanOrEqual(stats.size.junctionLimit);
    expect(stats.junctions.length).toBe(stats.size.junctions);
  });

  it('passes every map check', () => {
    expect(stats.checks.length).toBeGreaterThanOrEqual(7);
    expect(stats.checks.filter((c) => !c.ok)).toEqual([]);
  });

  it('rasters heights as heightAt does, and names every block', () => {
    const grid = heightGrid(def);
    expect(grid.data.length).toBe(grid.w * grid.h);
    const i = Math.floor(def.center.x * 2);
    const j = Math.floor((def.center.z + def.plaza.radius - 1) * 2);
    expect(grid.data[j * grid.w + i]).toBe(heightAt(def, (i + 0.5) / 2, (j + 0.5) / 2));
    for (const b of def.blocks) {
      const c = polyCentroid(b.outline);
      expect(Number.isFinite(c.x + c.z)).toBe(true);
      expect(b.name.length).toBeGreaterThan(0);
    }
  });
});

describe('legend', () => {
  it('lists the features the review reads, with unique ids', () => {
    const ids = legendItems().map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const k of ['ramp', 'ledge', 'slide', 'junction', 'solid', 'court', 'water'])
      expect(ids).toContain(k);
  });
});

describe('walk mode (the real sim)', () => {
  const map = mapStats(mapById('zoo-r4')!).map;

  it('moves at run speed and counts meters', () => {
    const w = createWalk(map);
    expect(w.sim.state.simPhase).toBe('chase');
    const start = walkView(w);
    for (let i = 0; i < BALANCE.tickHz; i++) stepWalk(w, { x: 1, z: 0 });
    // Ramping up to run speed, so a bit under 1 s of it.
    const v = walkView(w);
    expect(v.walked).toBeGreaterThan(1);
    expect(Math.hypot(v.x - start.x, v.z - start.z)).toBeGreaterThan(1);
    resetWalk(w);
    expect(walkView(w).walked).toBe(0);
  });

  it('is stopped by a ledge and by the octagon wall', () => {
    for (const m of allMaps()) {
      const ms = mapStats(m).map;
      const w = createWalk(ms);
      for (let i = 0; i < BALANCE.tickHz * 40; i++) stepWalk(w, { x: -1, z: 0 });
      const v = walkView(w);
      expect(v.x).toBeGreaterThan(0);
      expect(v.x).toBeLessThan(ms.width);
    }
  });

  it('takes a slide down: committed, ends lower at the bottom', () => {
    const slide = map.slides[0]!;
    const d = slideDir(slide);
    const w = createWalk(map);
    placeAt(w, slide.top.x - d.x * 1.5, slide.top.z - d.z * 1.5);
    let slid = false;
    for (let i = 0; i < BALANCE.tickHz * 12; i++) {
      stepWalk(w, d);
      if (walkView(w).sliding === slide.id) slid = true;
    }
    expect(slid).toBe(true);
    const v = walkView(w);
    expect(v.sliding).toBeNull();
    expect(v.y).toBeLessThan(slide.fromH);
    expect(Math.hypot(v.x - slide.bottom.x, v.z - slide.bottom.z)).toBeLessThan(8);
  });
});
