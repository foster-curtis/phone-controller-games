// TF18 e2e helpers (SPEC §6.14, §6.15): open a `?ui=` fixture while collecting console errors, and read
// what the podium's character stage drew through `window.__pcgPodium()` (on with `?debug=1`).
import type { Page } from '@playwright/test';

export interface PodiumProbeEntry {
  key: string;
  place: number;
  crown: boolean;
  outfit: { tunic: string; mantle: string; hair: number; skin: number } | null;
  tints: Record<string, number>;
  clip: string | null;
  x: number;
  y: number;
}

/** Console errors and uncaught page errors seen so far (the fixtures must stay silent). */
export function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    // The helpers abort Google Fonts on purpose (offline runs); that is not a page error.
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location().url))
      errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  return errors;
}

/** The stage's characters once it has drawn `count` of them. */
export async function podiumProbe(page: Page, count: number): Promise<PodiumProbeEntry[]> {
  await page.waitForFunction(
    (n) => {
      const f = (window as unknown as { __pcgPodium?: () => unknown[] }).__pcgPodium;
      return !!f && f().length === n;
    },
    count,
    { timeout: 20_000 },
  );
  return page.evaluate(() =>
    (window as unknown as { __pcgPodium: () => PodiumProbeEntry[] }).__pcgPodium(),
  );
}
