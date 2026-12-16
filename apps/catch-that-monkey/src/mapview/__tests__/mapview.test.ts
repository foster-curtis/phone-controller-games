// Map viewer (BUILD_PLAN CTM8, CTMR0): URL params, the map model and walk mode on the v2 fixture.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/balance';
import { mapById } from '../../content/maps';
import { distToShape } from '../../shared/sim/geom';
import { fitTransform } from '../draw';
import { mapStats } from '../model';
import { mapForParams, mapviewSearch, parseMapviewParams, viewerMapIds } from '../params';
import { newBody, stepWalk, walkWorld } from '../walk';

describe('mapview params', () => {
  it('parses map, 3d and walk, with fallbacks', () => {
    expect(parseMapviewParams('?map=fixture&3d=1&walk=1')).toEqual({
      map: 'fixture',
      threeD: true,
      walk: true,
    });
    expect(parseMapviewParams('')).toEqual({ map: 'fixture', threeD: false, walk: false });
    expect(parseMapviewParams('?map=nope').map).toBe('fixture');
    expect(mapForParams(parseMapviewParams('?map=fixture')).id).toBe('fixture');
  });

  it('round-trips through the query string and lists every viewer map once', () => {
    const p = parseMapviewParams('?map=fixture&walk=1');
    expect(parseMapviewParams(mapviewSearch(p))).toEqual(p);
    expect(mapviewSearch(p)).not.toContain('seed');
    expect(viewerMapIds()).toEqual(['zoo-r2', 'zoo-r3', 'zoo-r4', 'fixture']);
  });

  it('fits the map inside the canvas', () => {
    const t = fitTransform(54, 40, 800, 600);
    expect(t.ox).toBeGreaterThanOrEqual(0);
    expect(t.oz).toBeGreaterThanOrEqual(0);
    expect(t.ox + 54 * t.scale).toBeLessThanOrEqual(800);
    expect(t.oz + 40 * t.scale).toBeLessThanOrEqual(600);
  });
});

describe('walk mode', () => {
  const stats = mapStats(mapById('fixture')!);
  const world = walkWorld(stats.map);

  it('moves at run speed and never enters a blocker', () => {
    const body = newBody(stats.map);
    for (let i = 0; i < 600; i++) stepWalk(body, world, { x: 0.3, z: 1 }, 1 / 60);
    for (const s of world.colliders)
      expect(distToShape(body.pos, s)).toBeGreaterThanOrEqual(BALANCE.keeperRadius - 1e-6);
    expect(body.pos.z).toBeLessThan(stats.map.depth - 0.5);
    const free = newBody(stats.map);
    const moved = stepWalk(free, world, { x: 1, z: 0 }, 0.1);
    expect(moved).toBeCloseTo(BALANCE.runSpeed * 0.1, 3);
  });

  it('ignores a stick inside the dead zone', () => {
    const body = newBody(stats.map);
    expect(stepWalk(body, world, { x: 0.05, z: 0 }, 1)).toBe(0);
  });
});
