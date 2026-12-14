// Map viewer (BUILD_PLAN CTM8): URL params, the roll model and walk mode.
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/balance';
import { mapById } from '../../content/maps';
import { distToShape } from '../../shared/sim/geom';
import { fitTransform } from '../draw';
import { rollView } from '../model';
import { mapForParams, mapviewSearch, parseMapviewParams, viewerMapIds } from '../params';
import { newBody, stepWalk, walkClimb, walkWorld } from '../walk';

describe('mapview params', () => {
  it('parses map, seed, 3d and walk, with fallbacks', () => {
    expect(parseMapviewParams('?map=zoo2&seed=7&3d=1&walk=1')).toEqual({
      map: 'zoo2',
      seed: 7,
      threeD: true,
      walk: true,
    });
    expect(parseMapviewParams('')).toEqual({ map: 'zoo3', seed: 1, threeD: false, walk: false });
    expect(parseMapviewParams('?map=nope&seed=x').map).toBe('zoo3');
    expect(parseMapviewParams('?map=test').map).toBe('test');
    expect(mapForParams(parseMapviewParams('?map=test')).id).toBe('test-zoo-4');
  });

  it('round-trips through the query string and lists every viewer map', () => {
    const p = parseMapviewParams('?map=zoo4&seed=12&walk=1');
    expect(parseMapviewParams(mapviewSearch(p))).toEqual(p);
    expect(mapviewSearch(p, { seed: 13 })).toContain('seed=13');
    expect(viewerMapIds()).toEqual(['zoo2', 'zoo3', 'zoo4', 'test']);
  });

  it('fits the map inside the canvas', () => {
    const t = fitTransform(54, 40, 800, 600);
    expect(t.ox).toBeGreaterThanOrEqual(0);
    expect(t.oz).toBeGreaterThanOrEqual(0);
    expect(t.ox + 54 * t.scale).toBeLessThanOrEqual(800);
    expect(t.oz + 40 * t.scale).toBeLessThanOrEqual(600);
  });
});

describe('mapview roll', () => {
  it('rolls deterministically per seed and keeps gate positions', () => {
    const def = mapById('zoo3')!;
    const a = rollView(def, 4);
    const b = rollView(def, 4);
    const c = rollView(def, 5);
    expect(a.layout).toEqual(b.layout);
    expect(a.validation.ok).toBe(true);
    expect(c.stats.map.gateSlots).toEqual(a.stats.map.gateSlots);
    expect(Object.keys(c.layout.gates)).toEqual(Object.keys(a.layout.gates));
  });
});

describe('walk mode', () => {
  const def = mapById('zoo2')!;
  const { stats, layout } = rollView(def, 1);
  const world = walkWorld(stats.map, layout);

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

  it('climbs a closed gate and swings a vine end, only within reach', () => {
    const closed = stats.map.gateSlots.find((s) => layout.gates[s.id] === 'closed')!;
    const body = newBody(stats.map);
    expect(walkClimb(body, world)).toBeNull();
    body.pos = { x: closed.center.x + 0.2, z: closed.center.z + 0.2 };
    expect(walkClimb(body, world)).toBe('gate');
    expect(Math.hypot(body.pos.x - closed.center.x, body.pos.z - closed.center.z)).toBeGreaterThan(
      1,
    );
    const slot = stats.map.vineSlots.find((s) => layout.vines.includes(s.id))!;
    body.pos = { ...slot.a };
    expect(walkClimb(body, world)).toBe('vine');
    expect(body.pos).toEqual(slot.b);
  });
});
