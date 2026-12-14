// Steering (SPEC §12.6, BUILD_PLAN CTM3 acceptance): a held stick doesn't drift while the camera
// swings, release + re-press rebases, zero in → zero out, the stick's length is never changed (#3).
import { describe, expect, it } from 'vitest';
import {
  basisToWorld,
  createSteering,
  DEFAULT_STEER_MODE,
  STEER_DEFAULTS,
  wrapAngle,
  type ScreenStick,
  type WorldStick,
} from '../steering';

const DT = 1 / 60;
const FROZEN = { mode: 'frozen' } as const;
const deg = (r: number) => (r * 180) / Math.PI;
const rad = (d: number) => (d * Math.PI) / 180;
const heading = (w: WorldStick) => Math.atan2(w.x, w.z);
const angleBetween = (a: WorldStick, b: WorldStick) =>
  Math.abs(deg(wrapAngle(heading(a) - heading(b))));

const sticks: ScreenStick[] = [
  { x: 0, y: -1 },
  { x: 1, y: 0 },
  { x: -0.6, y: 0.8 },
  { x: 0.5, y: -0.5 },
];

describe('defaults', () => {
  it('steer live by default (C2, SPEC §12.6)', () => {
    expect(DEFAULT_STEER_MODE).toBe('live');
    expect(STEER_DEFAULTS.mode).toBe('live');
    expect(createSteering(0).config.mode).toBe('live');
  });
});

describe('basisToWorld', () => {
  it('reads "up" along the camera forward and "right" to its right', () => {
    // Yaw 0 looks along +z; right of that (three.js, y up) is −x.
    const up = basisToWorld({ x: 0, y: -1 }, 0);
    expect(up.x).toBeCloseTo(0);
    expect(up.z).toBeCloseTo(1);
    const right = basisToWorld({ x: 1, y: 0 }, 0);
    expect(right.x).toBeCloseTo(-1);
    expect(right.z).toBeCloseTo(0);
    // Yaw π looks north (−z): up is north, right is east.
    const north = basisToWorld({ x: 1, y: 0 }, Math.PI);
    expect(north.x).toBeCloseTo(1);
  });
});

describe('frozen steering', () => {
  for (const stick of sticks) {
    it(`keeps a held stick (${stick.x}, ${stick.y}) within 2° while the camera sweeps 90°`, () => {
      const s = createSteering(0, FROZEN);
      const first = s.update(stick, 0, DT);
      // Sweep the camera yaw 0 → 90° over 1.5 s with the stick held.
      for (let i = 1; i <= 90; i++) {
        const w = s.update(stick, rad(i), DT);
        expect(angleBetween(w, first)).toBeLessThan(2);
      }
    });
  }

  it('keeps the direction through a sweep the other way too', () => {
    const s = createSteering(rad(30), FROZEN);
    const first = s.update({ x: 0.3, y: -0.9 }, rad(30), DT);
    for (let i = 0; i <= 120; i++) {
      const w = s.update({ x: 0.3, y: -0.9 }, rad(30 - i * 0.75), DT);
      expect(angleBetween(w, first)).toBeLessThan(2);
    }
  });

  it('rebases to the new camera yaw after a release, then re-press', () => {
    const s = createSteering(0, FROZEN);
    s.update({ x: 0, y: -1 }, 0, DT);
    for (let i = 1; i <= 90; i++) s.update({ x: 0, y: -1 }, rad(i), DT);
    // Release for half a second with the camera now at 90°.
    for (let i = 0; i < 30; i++) s.update({ x: 0, y: 0 }, rad(90), DT);
    const w = s.update({ x: 0, y: -1 }, rad(90), DT);
    const expected = basisToWorld({ x: 0, y: -1 }, rad(90));
    expect(angleBetween(w, expected)).toBeLessThan(2);
    expect(Math.abs(deg(wrapAngle(s.state.basis - rad(90))))).toBeLessThan(2);
  });

  it('eases the basis on release instead of jumping', () => {
    const s = createSteering(0, FROZEN);
    s.update({ x: 0, y: -1 }, rad(90), DT);
    s.update({ x: 0, y: 0 }, rad(90), DT);
    const b = deg(s.state.basis);
    expect(b).toBeGreaterThan(0);
    expect(b).toBeLessThan(45);
  });

  it('re-bases smoothly while held after a very large swing', () => {
    const s = createSteering(0, FROZEN);
    s.update({ x: 0, y: -1 }, 0, DT);
    // A snap of 170° (an outside swing): past swingRad, so the held basis starts to follow.
    s.update({ x: 0, y: -1 }, rad(170), DT);
    expect(s.state.rebasing).toBe(true);
    let prev = s.state.basis;
    for (let i = 0; i < 600 && s.state.rebasing; i++) {
      s.update({ x: 0, y: -1 }, rad(170), DT);
      // Smooth: no single frame turns the basis more than a few degrees.
      expect(Math.abs(deg(wrapAngle(s.state.basis - prev)))).toBeLessThanOrEqual(
        deg(STEER_DEFAULTS.swingMaxRate) * DT + 1e-9,
      );
      prev = s.state.basis;
    }
    expect(s.state.rebasing).toBe(false);
    expect(Math.abs(deg(wrapAngle(s.state.basis - rad(170))))).toBeLessThan(
      deg(STEER_DEFAULTS.settleRad) + 0.01,
    );
  });
});

describe('every mode', () => {
  it('a zero-length frame (dt 0) keeps the basis finite', () => {
    const s = createSteering(0, FROZEN);
    s.update({ x: 0, y: 0 }, 1, 0);
    s.update({ x: 0, y: -1 }, 1, 0);
    expect(Number.isFinite(s.state.basis)).toBe(true);
  });

  for (const mode of ['frozen', 'live', 'fixed'] as const) {
    it(`${mode}: zero stick → zero vector`, () => {
      const s = createSteering(1.2, { mode });
      for (let i = 0; i < 10; i++) {
        const w = s.update({ x: 0, y: 0 }, 1.2 + i * 0.1, DT);
        expect(w).toEqual({ x: 0, z: 0 });
      }
      expect(s.update({ x: Number.NaN, y: 0 }, 0, DT)).toEqual({ x: 0, z: 0 });
    });

    it(`${mode}: never changes the stick's length (equal speed, #3)`, () => {
      const s = createSteering(0.4, { mode });
      for (let i = 0; i < 200; i++) {
        const a = i * 0.37;
        const len = (i % 11) / 10;
        const stick = { x: Math.cos(a) * len, y: Math.sin(a) * len };
        const w = s.update(stick, i * 0.05, DT);
        expect(Math.hypot(w.x, w.z)).toBeCloseTo(len, 10);
      }
    });
  }

  it('live turns with the camera every frame', () => {
    const s = createSteering(0, { mode: 'live' });
    s.update({ x: 0, y: -1 }, 0, DT);
    const w = s.update({ x: 0, y: -1 }, rad(90), DT);
    expect(angleBetween(w, basisToWorld({ x: 0, y: -1 }, rad(90)))).toBeLessThan(0.01);
  });

  it('fixed ignores the camera (map north up)', () => {
    const s = createSteering(0, { mode: 'fixed' });
    const w = s.update({ x: 0, y: -1 }, rad(77), DT);
    expect(w.x).toBeCloseTo(0);
    expect(w.z).toBeCloseTo(-1);
  });
});
