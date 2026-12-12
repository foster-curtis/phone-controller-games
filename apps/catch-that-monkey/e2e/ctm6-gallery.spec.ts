// CTM6 gallery (BUILD_PLAN CTM6): `/?gallery=1` renders every TV view offline, with no relay, no
// WebGL canvas and no console errors; the pinned `view=` param shows a single entry.
import { expect, test, TV_VIEWPORT, watchErrors } from './helpers';

test('the gallery steps through every TV view with no errors', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/?gallery=1&view=0');
  await expect(page.locator('[data-tv=title]')).toBeVisible();
  await expect(page.locator('canvas.tv-gl')).toHaveCount(0);
  const label = page.locator('[data-role=gallery-label]');
  const total = Number(((await label.textContent()) ?? '').match(/\/(\d+)/)?.[1]);
  expect(total).toBeGreaterThan(20);

  const seen = new Set<string>();
  // Walk the whole list with the arrow keys, from the start.
  await page.goto('/?gallery=1');
  for (let i = 0; i < total; i++) {
    const kind = await page.locator('[data-tv]:visible').first().getAttribute('data-tv');
    seen.add(kind!);
    await page.keyboard.press('ArrowRight');
  }
  expect([...seen].sort()).toEqual(
    [
      'calledOff',
      'caught',
      'chase',
      'gateOpen',
      'headStart',
      'howToPlay',
      'intro',
      'lobby',
      'paused',
      'pick',
      'results',
      'resume',
      'timeUp',
      'title',
    ].sort(),
  );
  expect(errors).toEqual([]);
});

test('a pinned 3-keeper chase shows the panel and three quadrants, for the screenshot', async ({
  page,
}) => {
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/?gallery=1&view=16');
  await expect(page.locator('[data-tv=chase]')).toBeVisible();
  await expect(page.locator('[data-role=quadrant]')).toHaveCount(3);
  await expect(page.locator('[data-role=panel]')).toBeVisible();
  await page.screenshot({ path: 'e2e/__screens__/ctm6-chase-3.png' });
});
