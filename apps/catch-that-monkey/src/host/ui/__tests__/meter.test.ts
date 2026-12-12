// @vitest-environment jsdom
// Distance meter (SPEC §6.9, decision #58): plain at 15 m and over, red glow under 15 m, brighter
// glow + shake under 7 m, thresholds from balance.ts; reduced motion drops the shake.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../../content/balance';
import { formatClock, formatMeters, meterState } from '../format';
import { createDistanceMeter } from '../hud';

describe('meterState', () => {
  it('reads its thresholds from balance.ts', () => {
    expect(BALANCE.meterGlowM).toBe(15);
    expect(BALANCE.meterShakeM).toBe(7);
  });

  it.each([
    [15.0, 'plain'],
    [14.9, 'near'],
    [7.0, 'near'],
    [6.9, 'close'],
    [60, 'plain'],
    [0, 'close'],
  ] as const)('%f m is %s', (m, state) => {
    expect(meterState(m)).toBe(state);
  });
});

describe('distance meter element', () => {
  const classOf = (m: number | null) => {
    const meter = createDistanceMeter();
    meter.update(m);
    return meter.el.querySelector<HTMLElement>('[data-role=meter]')!;
  };

  it('uses the brand classes: plain, red glow, glow + shake', () => {
    expect([...classOf(15.0).classList]).toEqual(['meter']);
    expect([...classOf(14.9).classList]).toEqual(['meter', 'meter-near']);
    expect([...classOf(7.0).classList]).toEqual(['meter', 'meter-near']);
    expect([...classOf(6.9).classList]).toEqual(['meter', 'meter-close']);
  });

  it('marks the state and updates in place when it changes', () => {
    const meter = createDistanceMeter();
    meter.update(20);
    const readout = meter.el.querySelector<HTMLElement>('[data-role=meter]')!;
    expect(readout.dataset.meter).toBe('plain');
    expect(meter.update(12.3)).toBe('near');
    expect(meter.el.querySelector('[data-role=meter]')).toBe(readout);
    expect(readout.dataset.meter).toBe('near');
    expect(readout.textContent).toBe('12 m');
  });

  it('shows the number as whole meters, floored so the label matches the glow', () => {
    expect(formatMeters(14.9)).toBe('14 m');
    expect(formatMeters(15)).toBe('15 m');
    expect(formatMeters(null)).toBe('… m');
  });

  it('formats the round clock as m:ss, rounding up', () => {
    expect(formatClock(90_000)).toBe('1:30');
    expect(formatClock(43_001)).toBe('0:44');
    expect(formatClock(0)).toBe('0:00');
  });

  it('the shake drops under prefers-reduced-motion (brand.css)', () => {
    const css = readFileSync(resolve(process.cwd(), 'src/styles/brand.css'), 'utf8');
    expect(css).toMatch(/\.meter-close\s*\{[^}]*animation:\s*meter-shake/);
    expect(css).toMatch(
      /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.meter-close\s*\{\s*animation:\s*none/,
    );
  });
});
