// The dev-only art review page (dev/review.html, art/README.md) renders every animation and its art
// checks pass as the last art pass left them: no frame below the floor by more than 2 cm, and the
// caught monkey at most 5% outside the catch net.
import { expect, test, watchErrors } from './helpers';

interface Review {
  [anim: string]: { floor: number[]; netOutside?: number[] };
}

test('review page: floor clearance and catch-net coverage', async ({ page }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto('/dev/review.html?frames=6&cell=160');
  await expect(page.locator('body[data-ready="1"]')).toBeAttached({ timeout: 150_000 });
  const review = await page.evaluate(() => (window as unknown as { __review: Review }).__review);
  const anims = Object.keys(review);
  expect(anims.length).toBeGreaterThan(10);
  for (const [name, r] of Object.entries(review)) {
    expect(Math.min(...r.floor), `${name} floor`).toBeGreaterThanOrEqual(-0.02);
    if (r.netOutside) expect(Math.max(...r.netOutside), `${name} net`).toBeLessThanOrEqual(0.05);
  }
  expect(anims.some((n) => review[n]!.netOutside)).toBe(true);
  expect(errors).toEqual([]);
  await page.screenshot({ path: 'e2e/__screens__/review.png', fullPage: true });
});
