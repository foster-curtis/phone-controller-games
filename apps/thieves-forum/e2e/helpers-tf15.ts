// TF15-fix-1 e2e helpers (BUILD_PLAN §2: a milestone's own helper file): a 1920 × 1080 TV for the
// How to play screenshots, console-error collection, and the scene probe (`window.__pcgRules`, on in
// dev; `data-rules-*` attributes on the card's slot).
import type { Browser, Page } from '@playwright/test';
import { blockFonts, expect, noFullscreen, type Host } from './helpers';

export const HD_VIEWPORT = { width: 1920, height: 1080 };

/** Opens the TV at 1920 × 1080, device scale factor 1 (screenshots for review), and waits for its code. */
export async function openHdHost(browser: Browser): Promise<Host> {
  const context = await browser.newContext({ viewport: HD_VIEWPORT, deviceScaleFactor: 1 });
  await blockFonts(context);
  await noFullscreen(context);
  const page = await context.newPage();
  await page.goto('/');
  await expect
    .poll(
      () =>
        page.evaluate(
          () => (window as unknown as { __pcg?: { code(): string | null } }).__pcg?.code() ?? null,
        ),
      { timeout: 20_000 },
    )
    .toMatch(/^[A-Z]{4}$/);
  const code = await page.evaluate(() =>
    (window as unknown as { __pcg: { code(): string } }).__pcg.code(),
  );
  return { context, page, code };
}

/** Console errors and page errors on `page`, minus the blocked-font fetches every e2e aborts. */
export function collectErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() !== 'error') return;
    if (/Failed to load resource/.test(m.text())) return;
    errors.push(m.text());
  });
  return errors;
}

/** The card's scene slot on the TV. */
export const sceneSlot = (tv: Page) => tv.locator('.tv-rules .pcg-rules__slot');

/** Seeks the scene to its still key frame (mid-action), waits until it is drawn, returns its id. */
export async function seekStill(tv: Page): Promise<string> {
  await expect
    .poll(() =>
      tv.evaluate(() => (window as unknown as { __pcgRules?: unknown }).__pcgRules != null),
    )
    .toBe(true);
  const { id, stillMs } = await tv.evaluate(() => {
    const p = (
      window as unknown as { __pcgRules: { id: string; stillMs: number; seek(ms: number): void } }
    ).__pcgRules;
    p.seek(p.stillMs);
    return { id: p.id, stillMs: p.stillMs };
  });
  // A seek before the atlases load is applied when the scene is built: wait for the clock to say so.
  await expect
    .poll(async () => Number(await sceneSlot(tv).locator('canvas').getAttribute('data-t')))
    .toBeGreaterThan(stillMs - 30);
  return id;
}
