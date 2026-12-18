// CTM13 (BUILD_PLAN CTM13; SPEC §6.11, §6.15): a forced-catch round's results show the catcher, the
// stats and the feedback QR on the TV and Give feedback / Continue on phones; How to play from the
// lobby steps through six cards and returns to the lobby; the gallery pins both views by name.
import {
  closeContexts,
  expect,
  hook,
  joinPhoneWith,
  openHostAt,
  readyAll,
  startWiredRound,
  test,
  TV_VIEWPORT,
  WIRED_HOST_QUERY,
  watchErrors,
} from './helpers';

test.afterEach(closeContexts);

test('a forced catch: results show the catcher, the stats and the feedback QR', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { host, sam, phones } = await startWiredRound(browser);
  await expect.poll(() => hook(host, 'phase'), { timeout: 30_000 }).toBe('chase');
  // Real-time ending and results timers, so the screen stays up while we read it.
  await hook(host, 'setTimeScale', 1);
  expect(await hook(host, 'forceCatch')).toBe(true);
  await expect.poll(() => hook(host, 'phase'), { timeout: 15_000 }).toBe('results');

  const tv = host.page.locator('[data-tv=results]');
  await expect(tv).toBeVisible();
  await expect(tv.locator('h1')).toHaveText('KEEPERS WIN!');
  await expect(tv.locator('[data-catcher]')).toHaveCount(1);
  await expect(tv.locator('[data-catcher]')).toContainText('Made the catch');
  await expect(tv.locator('[data-side=monkey] [data-stat=survival]')).toBeVisible();
  await expect(tv.locator('[data-role=keeper]')).toHaveCount(2);
  await expect(tv.locator('[data-role=feedback] svg.qr')).toBeVisible();
  await host.page.screenshot({ path: 'e2e/__screens__/ctm13-results.png' });

  for (const p of phones) {
    await expect(p.page.locator('[data-screen=results]')).toBeVisible();
    await expect(p.page.locator('[data-action=feedback]')).toBeVisible();
  }
  // The leader continues back to the lobby.
  await sam.page.locator('[data-action=continue]').click();
  await expect.poll(() => hook(host, 'phase'), { timeout: 10_000 }).toBe('lobby');
  for (const p of [host, ...phones]) expect(p.errors).toEqual([]);
});

test('How to play from the lobby steps through six cards and returns to the lobby', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const host = await openHostAt(browser, WIRED_HOST_QUERY);
  const sam = await joinPhoneWith(browser, host.code, 'Sam', 'debug=1');
  await expect(sam.page.locator('[data-screen=lobby]')).toBeVisible();
  await readyAll([sam]);
  await sam.page.locator('[data-action=howToPlay]').click();

  const title = host.page.locator('[data-tv=howToPlay] .pcg-rules__title');
  const seen: string[] = [];
  for (let i = 0; i < 6; i++) {
    await expect(host.page.locator('[data-tv=howToPlay] .tv-howto-img')).toHaveAttribute(
      'data-asset',
      `howto${i + 1}`,
    );
    seen.push((await title.textContent()) ?? '');
    await expect(sam.page.locator('[data-screen=rules]')).toBeVisible();
    await sam.page.locator('#next').click();
  }
  expect(new Set(seen).size).toBe(6);
  await expect.poll(() => hook(host, 'phase'), { timeout: 10_000 }).toBe('lobby');
  await expect(sam.page.locator('[data-screen=lobby]')).toBeVisible();
  for (const p of [host, sam]) expect(p.errors).toEqual([]);
});

test('the gallery pins How to play and both results endings by name', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/?gallery=1&view=howto');
  await expect(page.locator('[data-tv=howToPlay]')).toBeVisible();
  await page.goto('/?gallery=1&view=results');
  await expect(page.locator('[data-tv=results] h1')).toHaveText('KEEPERS WIN!');
  await page.goto('/?gallery=1&view=' + encodeURIComponent('results time up'));
  await expect(page.locator('[data-tv=results] h1')).toHaveText('THE MONKEY ESCAPES!');
  expect(errors).toEqual([]);
});
