// Polygon shapes and the height lookup (SPEC §5, §6.5, §12.3; BUILD_PLAN CTMR0): `distToShape` and
// `pushOut` on a convex and a concave polygon, and `heightAt` on the v2 fixture map.
import { describe, expect, it } from 'vitest';
import { FIXTURE_MAP } from '../../../content/maps';
import { distToShape, heightAt, poly, pushOut, v, type Vec2 } from '../geom';
import { FIXTURE_ZOO } from '../zoo';

const square = poly([v(0, 0), v(4, 0), v(4, 4), v(0, 4)]);
// An L: the 4 × 4 square without its north-east 2 × 2 quarter (concave corner at (2, 2)).
const ell = poly([v(0, 0), v(2, 0), v(2, 2), v(4, 2), v(4, 4), v(0, 4)]);

describe('polygon distToShape', () => {
  it('is 0 inside and on the edge, the edge distance outside', () => {
    expect(distToShape(v(2, 2), square)).toBe(0);
    expect(distToShape(v(1, 3), ell)).toBe(0);
    expect(distToShape(v(6, 2), square)).toBeCloseTo(2, 9);
    expect(distToShape(v(7, 8), square)).toBeCloseTo(5, 9); // nearest the corner (4, 4)
    // In the L's notch: nearest the inner edges, not inside.
    expect(distToShape(v(3, 1), ell)).toBeCloseTo(1, 9);
    expect(distToShape(v(2.5, 1.5), ell)).toBeCloseTo(0.5, 9);
  });
});

describe('polygon pushOut', () => {
  it('leaves a body that is clear alone', () => {
    const p = v(6, 2);
    expect(pushOut(p, 1, square)).toBe(false);
    expect(p).toEqual(v(6, 2));
  });

  it('pushes a body touching an edge out to exactly its radius', () => {
    const p = v(4.5, 2);
    expect(pushOut(p, 1, square)).toBe(true);
    expect(p.x).toBeCloseTo(5, 9);
    expect(p.z).toBeCloseTo(2, 9);
    expect(distToShape(p, square)).toBeCloseTo(1, 9);
  });

  it('pushes a body whose center is inside out through the nearest edge', () => {
    const p = v(3.6, 1.5);
    expect(pushOut(p, 0.5, square)).toBe(true);
    expect(p.x).toBeCloseTo(4.5, 9);
    expect(p.z).toBeCloseTo(1.5, 9);
  });

  it('keeps a body in the concave notch clear of both inner edges', () => {
    const p: Vec2 = v(2.3, 1.7);
    for (let i = 0; i < 4; i++) pushOut(p, 0.5, ell);
    expect(distToShape(p, ell)).toBeGreaterThanOrEqual(0.5 - 1e-9);
  });
});

describe('heightAt on the fixture (§5, §6.5)', () => {
  const c = FIXTURE_MAP.center;
  const at = (r: number, deg: number) => ({
    x: c.x + Math.cos((deg * Math.PI) / 180) * r,
    z: c.z + Math.sin((deg * Math.PI) / 180) * r,
  });
  const h = (r: number, deg: number) => {
    const p = at(r, deg);
    return heightAt(FIXTURE_MAP, p.x, p.z);
  };

  it('the plaza and ring 1 are ground; ring 2 is one step up', () => {
    expect(h(0, 0)).toBe(0);
    expect(h(11, 45)).toBe(0);
    expect(h(23, 45)).toBe(1);
    expect(h(23, 180)).toBe(1);
  });

  it('the ramp blends from ground to one step: half way up at its middle', () => {
    expect(h(17, 270)).toBeCloseTo(0.5, 6);
    expect(h(13.2, 270)).toBeCloseTo(0.025, 6);
    expect(h(20.8, 270)).toBeCloseTo(0.975, 6);
  });

  it('either side of the ledge at 21 m: low inside, high outside', () => {
    expect(h(20.5, 0)).toBe(0);
    expect(h(21.5, 0)).toBe(1);
    expect(h(20.5, 180)).toBe(0);
    expect(h(21.5, 180)).toBe(1);
  });

  it('the compiled map reads the same heights', () => {
    const p = at(17, 270);
    expect(heightAt(FIXTURE_ZOO, p.x, p.z)).toBeCloseTo(0.5, 6);
  });
});
