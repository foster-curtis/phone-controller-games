// AU0 contract checks: entry kinds and the Save endpoint's path rule (bankFile.ts).
import { describe, expect, it } from 'vitest';
import { BANK_PATH_PATTERN, bankPath, entryKind } from '../src/index';

describe('entryKind', () => {
  it('tells the four entry kinds apart', () => {
    expect(entryKind([1, 0, 440])).toBe('zzfx');
    expect(entryKind({ layers: [{ at: 0, sound: 'a' }] })).toBe('layered');
    expect(entryKind({ sequence: [{ at: 0, sound: 'a' }] })).toBe('sequence');
    expect(entryKind({ file: 'a.ogg' })).toBe('file');
  });
});

describe('bank paths', () => {
  it('accepts only apps/<app>/src/audio/sounds.ts', () => {
    expect(BANK_PATH_PATTERN.test(bankPath('sunny-side'))).toBe(true);
    for (const bad of [
      'apps/sunny-side/src/audio/sounds.js',
      'apps/../package.json',
      'apps/sunny-side/src/audio/../host/main.ts',
      'packages/audio-kit/src/audio/sounds.ts',
      '/apps/sunny-side/src/audio/sounds.ts',
      'apps/Sunny/src/audio/sounds.ts',
    ]) {
      expect(BANK_PATH_PATTERN.test(bad), bad).toBe(false);
    }
  });
});
