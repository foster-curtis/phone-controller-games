// CTM17: the delivered art in the real pages (SPEC §6.12, §6.15, §6.17, §12.8; BUILD_PLAN CTM17):
// the title art behind the title screen, the hat-only tint on the keeper looks, the How to play
// pictures, the results backdrop, a real round on the dressed zoo, and the see-through fade beside a
// dressed block. Phones never download the TV's pictures. Headless WebGL: no frame-rate assertions.
import type { Page } from '@playwright/test';
import {
  TV_VIEWPORT,
  closeContexts,
  expect,
  hook,
  joinPhoneWith,
  openHostAt,
  readyAll,
  test,
  watchErrors,
} from './helpers';

test.afterEach(closeContexts);

// The image files themselves; the dev server's `?import` modules only carry their URL strings.
const TV_ONLY = /\/(title|howto\d|resultsBg)[^/?]*\.webp(?!\?import)/;

/** Loads the image behind a CSS `url(...)` or an `<img>` src and returns its natural width. */
const widthOf = (page: Page, url: string) =>
  page.evaluate(
    (src) =>
      new Promise<number>((done) => {
        const img = new Image();
        img.onload = () => done(img.naturalWidth);
        img.onerror = () => done(0);
        img.src = src;
      }),
    url,
  );

const backgroundUrl = async (page: Page, selector: string, name: string): Promise<string> => {
  const css = await page.locator(selector).evaluate((e) => getComputedStyle(e).backgroundImage);
  const url = [...css.matchAll(/url\("([^"]+)"\)/g)]
    .map((m) => m[1]!)
    .find((u) => u.includes(name));
  expect(url, `${selector} shows ${name}`).toBeDefined();
  return url!;
};

test('title art, hat-only tint, a real round, results; phones skip the TV pictures', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const host = await openHostAt(browser, 'debug=1&timeScale=4&seed=1&e2e=1');
  const title = '.lobby[data-tv=title]';
  await expect(host.page.locator(title)).toBeVisible();
  expect(await widthOf(host.page, await backgroundUrl(host.page, title, 'title'))).toBe(1920);
  await host.page.screenshot({ path: 'e2e/__screens__/ctm17-title.png' });

  const sam = await joinPhoneWith(browser, host.code, 'Sam', 'debug=1');
  const robin = await joinPhoneWith(browser, host.code, 'Robin', 'debug=1');
  const jo = await joinPhoneWith(browser, host.code, 'Jo', 'debug=1');
  const phones = [sam, robin, jo];
  for (const p of phones) await expect(p.page.locator('[data-screen=lobby]')).toBeVisible();
  // Once anyone has joined the lobby shows the live zoo, not the title art.
  await expect(host.page.locator('.lobby[data-tv=lobby]')).toBeVisible();

  // The hat alone takes the player color, through the hat picture as a mask.
  for (const page of [sam.page, host.page]) {
    const art = page.locator('.keeper-art').first();
    await expect(art.locator('img')).toHaveJSProperty('naturalWidth', 512);
    const hat = await art.locator('.keeper-hat').evaluate((e) => {
      const s = getComputedStyle(e);
      return { mask: s.maskImage, blend: s.mixBlendMode, color: s.backgroundColor };
    });
    expect(hat.mask).toContain('url(');
    expect(hat.blend).toBe('multiply');
    expect(hat.color).not.toBe('rgba(0, 0, 0, 0)');
    expect(await art.locator('img').evaluate((e) => getComputedStyle(e).mixBlendMode)).toBe(
      'normal',
    );
  }
  await sam.page.screenshot({ path: 'e2e/__screens__/ctm17-phone-lobby.png' });

  await jo.page.locator('[data-action=monkeyToggle]').click();
  await readyAll(phones);
  await sam.page.locator('[data-action=start]').click();
  await sam.page.getByRole('button', { name: /skip/i }).click();
  await expect.poll(() => hook(host, 'phase'), { timeout: 30_000 }).toBe('chase');
  await expect.poll(async () => (await hook(host, 'tv'))!.covered).toBe(false);
  await host.page.screenshot({ path: 'e2e/__screens__/ctm17-round-tv.png' });
  await jo.page.screenshot({ path: 'e2e/__screens__/ctm17-round-phone.png' });

  await hook(host, 'forceCatch');
  await expect.poll(() => hook(host, 'phase'), { timeout: 20_000 }).toBe('results');
  const results = '[data-tv=results]';
  await expect(host.page.locator(results)).toBeVisible();
  expect(await widthOf(host.page, await backgroundUrl(host.page, results, 'resultsBg'))).toBe(1920);
  await host.page.screenshot({ path: 'e2e/__screens__/ctm17-results.png' });

  for (const p of phones) expect(p.requests.filter((u) => TV_ONLY.test(u))).toEqual([]);
  for (const p of [host, ...phones]) expect(p.errors).toEqual([]);
});

test('How to play shows its six pictures; the results QR fits a 720p TV', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  for (let card = 1; card <= 6; card++) {
    await page.goto(`/?gallery=1&view=howtoplaycard${card}`);
    const img = page.locator('.tv-howto-img');
    await expect(img).toHaveAttribute('data-asset', `howto${card}`);
    await expect(img).toHaveJSProperty('naturalWidth', 1600);
    await page.screenshot({ path: `e2e/__screens__/ctm17-howto${card}.png` });
  }
  await page.goto('/?gallery=1&view=4keepersresultscaught');
  const feedback = (await page.locator('[data-role=feedback]').boundingBox())!;
  expect(feedback.y + feedback.height).toBeLessThanOrEqual(TV_VIEWPORT.height);
  await page.screenshot({ path: 'e2e/__screens__/ctm17-results-4.png' });
  expect(errors).toEqual([]);
});

test('beside a dressed block the camera sees through it', async ({ page }) => {
  test.setTimeout(150_000);
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/camlab?view=tv&map=zoo-r4&keepers=2&bots=0&seed=1');
  const hooks = () =>
    page.evaluate(() => {
      const h = (window as unknown as { __camlab?: { frames: number; faded: number } }).__camlab;
      return h ? { frames: h.frames, faded: h.faded } : null;
    });
  await expect.poll(async () => (await hooks())?.frames ?? 0).toBeGreaterThan(2);
  // Just outside the giant tree (jungle) and the parrots' dome, each facing away from it.
  const spots = [
    { name: 'tree', x: 45.22, z: 7.69, facing: -1.7 },
    { name: 'aviary', x: 47.21, z: 35.48, facing: -0.57 },
  ];
  for (const s of spots) {
    await page.evaluate(
      ({ x, z, facing }) =>
        (
          window as unknown as { __camlab: { place(x: number, z: number, f: number): void } }
        ).__camlab.place(x, z, facing),
      s,
    );
    await expect.poll(async () => (await hooks())?.faded ?? 0).toBeGreaterThan(0);
    const at = (await hooks())!.frames;
    await expect.poll(async () => (await hooks())?.frames ?? 0).toBeGreaterThan(at + 3);
    await page.screenshot({ path: `e2e/__screens__/ctm17-fade-${s.name}.png` });
  }
  expect(errors).toEqual([]);
});
