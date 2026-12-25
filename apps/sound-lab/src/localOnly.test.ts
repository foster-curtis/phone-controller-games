// The lab is never deployed or cataloged (PLATFORM decision #14): no vercel.json (Vercel never
// builds it), no play.html (bundle / route / e2e scripts skip it), no game.meta.ts (not in the
// catalog).
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const here = (p: string): string => fileURLToPath(new URL(`../${p}`, import.meta.url));

describe('sound lab stays local-only', () => {
  it.each(['vercel.json', 'play.html', 'game.meta.ts'])('has no %s', (f) => {
    expect(existsSync(here(f))).toBe(false);
  });
  it('is an app with an index.html', () => {
    expect(existsSync(here('index.html'))).toBe(true);
  });
});
