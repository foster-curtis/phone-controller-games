// CTM12 e2e helpers (additive; `helpers.ts` stays untouched in a parallel wave, BUILD_PLAN §2): a
// wired round whose timers run in real time, so the intro and GO beat can be watched.
import type { Browser } from '@playwright/test';
import { expect, joinPhoneWith, openHostAt, readyAll } from './helpers';

/** Real-time timers (timeScale 1), seed 1, a small TV canvas. */
export const REAL_TIME_HOST_QUERY = 'debug=1&timeScale=1&seed=1&e2e=1';

/** As `startWiredRound`, with real-time timers. */
export async function startRealTimeRound(browser: Browser) {
  const host = await openHostAt(browser, REAL_TIME_HOST_QUERY);
  const sam = await joinPhoneWith(browser, host.code, 'Sam', 'debug=1');
  const robin = await joinPhoneWith(browser, host.code, 'Robin', 'debug=1');
  const jo = await joinPhoneWith(browser, host.code, 'Jo', 'debug=1');
  const phones = [sam, robin, jo];
  for (const p of phones) await expect(p.page.locator('[data-screen=lobby]')).toBeVisible();
  await jo.page.locator('[data-action=monkeyToggle]').click();
  await readyAll(phones);
  await sam.page.locator('[data-action=start]').click();
  await sam.page.getByRole('button', { name: /skip/i }).click();
  return { host, sam, robin, jo, phones };
}
