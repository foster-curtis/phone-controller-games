// The balance sheet carries every SPEC §7 (rev 7) value as a named key (frozen names, CTMR0), and
// none of the keys rev 7 removed (gates, vines, climbs, per-round rolls).
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../balance';

/** SPEC §7 rows → keys ("Players" comes from game.meta.ts, PLATFORM decision #9). */
const SPEC_7: Record<string, readonly (keyof typeof BALANCE)[]> = {
  'Escape intro': ['escapeIntroS'],
  'Head start': ['headStartS'],
  '"GO!" beat': ['goBeatS'],
  'Round length': ['roundS'],
  'Music speed-ups': ['musicSpeedUpsS'],
  'Run speed': ['runSpeed'],
  'Dive distance': ['diveDistance', 'netReach', 'netRadius'],
  'Dive duration': ['diveS'],
  'Net catch window': ['catchWindow'],
  'Missed-dive recovery': ['missRecoveryS'],
  'Map size (2 / 3 / 4 rings)': ['mapAcrossM'],
  'Map per keeper count (`ringsByKeepers`)': ['ringsByKeepers'],
  'Path width': ['pathWidthM'],
  'Block depth (row)': ['blockDepthM'],
  'Distance between junctions': ['junctionSpacingS'],
  Plaza: ['plazaDiameterM', 'plazaWaterDiameterM'],
  'Height step': ['heightStepM'],
  'Slide speed': ['slideSpeedMult'],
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

/** Removed in rev 7 (BUILD_PLAN CTMR0): none of these may come back (some spelled in parts so the
 * CTMR0 removal grep stays clean). */
const REMOVED = [
  'gate' + 'ClimbS',
  'vine' + 'SwingS',
  'climbCooldownS',
  'climbReach',
  'gateLandOffset',
  'gatesPerMap',
  'closedFraction',
  'vinesPerRound',
  'gatesPerRound',
  'maxRunTo' + 'LoopM',
  'climbCatchableS',
  'gateOpenBeatS',
  'slideCatchableS',
  'netHeightTolM',
];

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

  it('has none of the keys rev 7 removed', () => {
    for (const k of REMOVED) expect(BALANCE, k).not.toHaveProperty(k);
  });

  it('uses the rev 7 map values (§7, #81 on)', () => {
    expect(BALANCE.ringsByKeepers).toEqual({ 2: 3, 3: 4, 4: 4 });
    expect(BALANCE.mapAcrossM).toEqual({ 2: 60, 3: 84, 4: 108 });
    expect(BALANCE.pathWidthM).toBe(4);
    expect(BALANCE.blockDepthM).toBe(8);
    expect(BALANCE.plazaDiameterM).toBe(18);
    expect(BALANCE.plazaWaterDiameterM).toBe(28);
    expect(BALANCE.heightStepM).toBe(1);
    expect(BALANCE.slideSpeedMult).toBe(1.5);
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
