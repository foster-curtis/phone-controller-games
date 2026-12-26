// Effect timing (SPEC §6.16, §6.21; BUILD_PLAN TF20): the glance swoosh sweeps once and then holds a
// single mark until the look, pops settle at full size, the pot's coins run from thief to catcher, and
// fireworks open fast and burn out inside their lifetime.
import { describe, expect, it } from 'vitest';
import { balance } from '../../../content';
import { GLANCE_FREEZE_MS } from '../glance';
import { swooshArc } from '../swoosh';
import {
  FIREWORK,
  SHOWER,
  fadeTail,
  fireworkRing,
  fireworkSpark,
  glintAt,
  popScale,
  showerCoin,
} from '../timing';

const at = (n = 100) => Array.from({ length: n + 1 }, (_, i) => i / n);

describe('glance swoosh', () => {
  const visible = (ms: number) =>
    swooshArc(0, ms / balance.merchants.windupMs).filter((p) => p.alpha > 0.05).length;

  it('sweeps while the head snaps round, then leaves one mark up until the look', () => {
    expect(visible(30)).toBe(1); // at once, inside the freeze
    expect(visible(GLANCE_FREEZE_MS * 2)).toBeGreaterThan(1);
    for (let ms = 520; ms < 1150; ms += 30) expect(visible(ms), `${ms} ms`).toBe(1);
    expect(visible(balance.merchants.windupMs)).toBe(0);
  });

  it('holds the mark at full strength for at least half the wind-up', () => {
    const full = at().filter((u) => swooshArc(1, u)[2]!.alpha > 0.95).length;
    expect(full).toBeGreaterThanOrEqual(50);
  });
});

describe('pops, fades and the glint', () => {
  it('pops past full size and settles on it', () => {
    expect(popScale(0)).toBeCloseTo(0);
    expect(Math.max(...at().map((u) => popScale(u * 220)))).toBeGreaterThan(1.05);
    expect(popScale(5000)).toBe(1);
  });

  it('fades only over the tail', () => {
    expect(fadeTail(0.7)).toBe(1);
    expect(fadeTail(1)).toBe(0);
  });

  it('grows, then shrinks away', () => {
    expect(glintAt(0).scale).toBe(0);
    expect(glintAt(0.35).scale).toBeCloseTo(1);
    expect(glintAt(1).scale).toBe(0);
  });
});

describe('coin shower', () => {
  it('takes every coin from the thief to the catcher, up and over', () => {
    for (let i = 0; i < SHOWER.coins; i++) {
      const [a, m, b] = [0, 0.5, 1].map((u) => showerCoin(i, u));
      expect([a!.along, b!.along]).toEqual([0, 1]);
      expect(a!.lift).toBeCloseTo(0);
      expect(b!.lift).toBeCloseTo(0);
      expect(b!.dx).toBeCloseTo(0);
      expect(m!.lift).toBeGreaterThanOrEqual(SHOWER.liftPx);
    }
  });

  it('fans out to both sides', () => {
    const dx = Array.from({ length: SHOWER.coins }, (_, i) => showerCoin(i, 0.5).dx);
    expect(Math.min(...dx)).toBeLessThan(-15);
    expect(Math.max(...dx)).toBeGreaterThan(15);
  });
});

describe('fireworks', () => {
  it('are open by 40% of the lifetime and gone by the end', () => {
    expect(fireworkRing(0).scale).toBeLessThan(0.2);
    expect(fireworkRing(0.4)).toMatchObject({ scale: 1, alpha: 1 });
    expect(fireworkRing(1).alpha).toBe(0);
  });

  it('drop sparks from the ray tips', () => {
    for (let i = 0; i < FIREWORK.sparks; i++) {
      expect(fireworkSpark(i, 0.2).alpha).toBe(0);
      expect(fireworkSpark(i, 0.35).alpha).toBeGreaterThan(0.9);
      expect(fireworkSpark(i, 1).alpha).toBe(0);
      expect(fireworkSpark(i, 1).dy).toBeGreaterThan(fireworkSpark(i, 0.3).dy);
    }
  });
});
