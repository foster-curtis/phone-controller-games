// The balance sheet carries every SPEC §7 value as a named key (frozen names, CTM0).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../balance';

/** SPEC §7 rows → keys ("Players" comes from game.meta.ts, PLATFORM decision #9). */
const SPEC_7: Record<string, readonly (keyof typeof BALANCE)[]> = {
  'Escape intro': ['escapeIntroS'],
  'Head start': ['headStartS'],
  'Gate-open beat': ['gateOpenBeatS'],
  'Round length': ['roundS'],
  'Music speed-ups': ['musicSpeedUpsS'],
  'Run speed': ['runSpeed'],
  'Dive distance': ['diveDistance', 'netReach', 'netRadius'],
  'Dive duration': ['diveS'],
  'Net catch window': ['catchWindow'],
  'Missed-dive recovery': ['missRecoveryS'],
  'Gate climb time': ['gateClimbS'],
  'Vine swing time': ['vineSwingS'],
  'Catchable start / landing': ['climbCatchableS'],
  'Climb/swing cooldown': ['climbCooldownS'],
  'Gates per map': ['gatesPerMap'],
  'Closed gates per round': ['closedFraction'],
  'Vines per round': ['vinesPerRound'],
  'Overview map size (TV)': ['overviewTvHeight'],
  'Overview map size (phone)': ['overviewPhoneSize'],
  'Distance meter: red glow': ['meterGlowM'],
  'Distance meter: bright glow + shake': ['meterShakeM'],
  'Catch cam': ['catchCamS', 'catchGetUpS'],
  'Victory dance': ['victoryDanceS'],
  'Results screen': ['resultsS'],
  'Monkey reconnect window': ['monkeyReconnectS'],
  'Resume countdown': ['resumeCountdownS'],
  'Viewer snapshot rate': ['snapshotHz'],
};

/** Build keys (BUILD_PLAN CTM0): viewer, monkey stall, quality defaults. */
const BUILD_KEYS: readonly (keyof typeof BALANCE)[] = [
  'interpDelayMs',
  'predictSnapM',
  'predictCorrectRate',
  'monkeyStallMs',
  'tvPixelRatio',
  'phonePixelRatio',
  'tvShadows',
  'phoneShadows',
  'phoneDrawDistanceM',
];

describe('balance (SPEC §7)', () => {
  it('has a key for every §7 row and every build key', () => {
    for (const [row, keys] of Object.entries(SPEC_7)) {
      for (const k of keys) expect(BALANCE[k], `${row}: ${k}`).toBeDefined();
    }
    for (const k of BUILD_KEYS) expect(BALANCE[k], k).toBeDefined();
  });

  it('uses the decision #58 meter thresholds', () => {
    expect(BALANCE.meterGlowM).toBe(15);
    expect(BALANCE.meterShakeM).toBe(7);
    expect(BALANCE).not.toHaveProperty('meterFar');
    expect(BALANCE).not.toHaveProperty('meterNear');
  });

  it('keeps the settled starting values', () => {
    expect(BALANCE.roundS).toBe(90);
    expect(BALANCE.headStartS).toBe(10);
    expect(BALANCE.monkeyReconnectS).toBe(15);
    expect(BALANCE.resumeCountdownS).toBe(3);
    expect(BALANCE.musicSpeedUpsS).toEqual([60, 30]);
    expect(BALANCE.snapshotHz).toBeGreaterThanOrEqual(15);
    expect(BALANCE.snapshotHz).toBeLessThanOrEqual(20);
  });
});
