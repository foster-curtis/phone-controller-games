// Spike smoke (README "Checks" 4): every page loads and renders with no console errors, and
// screenshots land in screens/ (committed, so they can be viewed on GitHub).
import { expect, test, type Page } from '@playwright/test';

const SCREENS = 'screens';

/** Fails the test on console errors and page errors. Driver perf warnings are not errors. */
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(`HTTP ${r.status()} ${r.url()}`);
  });
  return errors;
}

async function tickAtLeast(page: Page, ticks: number): Promise<void> {
  await page.waitForFunction(
    (n) =>
      ((window as unknown as { __ctm?: { state: { tick: number } } }).__ctm?.state.tick ?? 0) >= n,
    ticks,
    { timeout: 60_000 },
  );
}

async function shot(page: Page, name: string): Promise<void> {
  await page.screenshot({ path: `${SCREENS}/${name}.jpg`, type: 'jpeg', quality: 82 });
}

test.describe('tv.html split screen (SPEC §6.12)', () => {
  for (const keepers of [2, 3, 4] as const) {
    test(`${keepers} keepers`, async ({ page }) => {
      const errors = watchErrors(page);
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.goto(`/tv.html?keepers=${keepers}&hud=1`);
      await tickAtLeast(page, 60 * 6);
      await expect(page.locator('.quad')).toHaveCount(keepers);
      await expect(page.locator('.overview')).toBeVisible();
      if (keepers === 3) await expect(page.locator('.panel .big-timer')).toBeVisible();
      else await expect(page.locator('.timer')).toBeVisible();
      await shot(page, `tv-${keepers}-keepers`);
      expect(errors).toEqual([]);
    });
  }

  test('catch cam (?catch=1)', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/tv.html?keepers=4&catch=1');
    await expect(page.locator('.banner')).toContainText('Caught!', { timeout: 30_000 });
    await page.waitForTimeout(900);
    await shot(page, 'tv-catch-cam');
    expect(errors).toEqual([]);
  });

  test('time up: victory dance (?round=6)', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/tv.html?keepers=2&round=6&monkey=keys');
    await expect(page.locator('.banner')).toContainText("Time's up!", { timeout: 40_000 });
    await page.waitForTimeout(1200);
    await shot(page, 'tv-time-up-dance');
    expect(errors).toEqual([]);
  });
});

test.describe('phone.html monkey view (SPEC §6.13)', () => {
  test.use({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });

  test('start screen, then the lazy scene', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/phone.html?hud=1');
    await expect(page.getByRole('button', { name: 'Start' })).toBeVisible();
    await shot(page, 'phone-start');
    await page.getByRole('button', { name: 'Start' }).tap();
    await tickAtLeast(page, 60 * 2);
    await expect(page.locator('.p-climb')).toBeVisible();
    await expect(page.locator('.p-map canvas')).toBeVisible();
    await shot(page, 'phone-monkey-view');
    expect(errors).toEqual([]);
  });

  test('climb, swing and the catch cam on the phone (bench script)', async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto('/phone.html?autostart=1&bench=1');
    const climbing = (k: string) => {
      const s = (
        window as unknown as {
          __ctm?: {
            state: {
              tick: number;
              monkey: { move: { kind: string; start: number; end: number } | null };
            };
          };
        }
      ).__ctm?.state;
      const m = s?.monkey.move;
      return !!m && m.kind === k && (s!.tick - m.start) / (m.end - m.start) > 0.4;
    };
    await page.waitForFunction(climbing, 'gate', { timeout: 60_000 });
    await shot(page, 'phone-gate-climb');
    await page.waitForFunction(climbing, 'vine', { timeout: 60_000 });
    await shot(page, 'phone-vine-swing');
    await expect(page.locator('.banner')).toContainText('Caught!', { timeout: 60_000 });
    await page.waitForTimeout(700);
    await shot(page, 'phone-catch-cam');
    expect(errors).toEqual([]);
  });
});

test('poses.html: every animation', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1440, height: 600 });
  await page.goto('/poses.html?t=0.6');
  await page.waitForTimeout(1500);
  await shot(page, 'poses-front');
  await page.goto('/poses.html?t=0.6&back=1');
  await page.waitForTimeout(1500);
  await shot(page, 'poses-back');
  expect(errors).toEqual([]);
});

test.describe('bench card (?bench=1)', () => {
  test('tv, 4 keepers', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.goto('/tv.html?keepers=4&bench=1');
    await expect(page.locator('.bench-card')).toBeVisible({ timeout: 70_000 });
    const summary = await page.locator('.bench-card').getAttribute('data-summary');
    expect(summary).toMatch(/1 gate climb\(s\), 1 vine swing\(s\), \d+ dive\(s\), caught/);
    await shot(page, 'tv-bench-card');
    expect(errors).toEqual([]);
  });

  test('phone', async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize({ width: 844, height: 390 });
    await page.goto('/phone.html?autostart=1&bench=1');
    await expect(page.locator('.bench-card')).toBeVisible({ timeout: 70_000 });
    await shot(page, 'phone-bench-card');
    expect(errors).toEqual([]);
  });
});
