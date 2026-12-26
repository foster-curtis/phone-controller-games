// TF16 e2e helpers (BUILD_PLAN §2: a parallel milestone's own helper file; SPEC §6.14, §6.17, §6.18):
// a phone whose sockets the test can drop (for a real offline spell), the match phase poll and the
// round finisher. Host hooks are `window.__pcg` (`?debug=1`).
import type { Browser, Page } from '@playwright/test';
import { dropSockets, installSocketControl, setOffline } from '@pcg/game-kit/e2e';
import { blockFonts, expect, noFullscreen, pcg, PHONE_VIEWPORT, type Phone } from './helpers';

/** Like `joinPhone`, with socket control installed so `goOffline` can cut the connection. */
export async function joinDroppablePhone(
  browser: Browser,
  code: string,
  name: string,
): Promise<Phone> {
  const context = await browser.newContext({ viewport: PHONE_VIEWPORT, hasTouch: true });
  await blockFonts(context);
  await noFullscreen(context);
  await installSocketControl(context);
  const page = await context.newPage();
  await page.goto(`/play?code=${code}`);
  await expect(page.locator('[data-screen=join]')).toBeVisible();
  await page.locator('input[name=name]').fill(name);
  await page.locator('[data-action=join]').click();
  return { context, page, name };
}

/** The phone's network goes away (its socket closes, so the relay tells the host it left). */
export async function goOffline(p: Phone): Promise<void> {
  await setOffline(p.context, p.page, true);
  await dropSockets(p.page);
}

export const goOnline = (p: Phone) => setOffline(p.context, p.page, false);

export const matchPhase = (tv: Page) => pcg<string>(tv, 'matchPhase');

/** Waits for the match phase. */
export const phaseIs = (tv: Page, phase: string, timeout = 30_000) =>
  expect.poll(() => matchPhase(tv), { timeout, intervals: [50] }).toBe(phase);
