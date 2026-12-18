// Setup smoke (scaffold): the TV opens a room, shows its code and QR, and renders the three.js title
// scene with no console errors; two phones join by code and name, never load three.js, and see
// "Connected"; the TV lists both names.
import {
  closeContexts,
  expect,
  hostPlayers,
  hostScene,
  joinPhone,
  openHost,
  screen,
  test,
} from './helpers';

test.afterEach(closeContexts);

/** three.js as Vite serves it: the prebundled dep in dev, a chunk name or its source in a build. */
const THREE_URL = /[/.]three([./@-]|$)|three\.module|three\.core/;

test('host renders the title scene and a room code; two phones join and the host lists both names', async ({
  browser,
}) => {
  const host = await openHost(browser);
  await expect(host.page.locator('[data-role=room-code]')).toHaveText(host.code);
  await expect(host.page.locator('.lobby-qr svg')).toBeVisible();
  await expect(host.page.locator('.lobby-wordmark')).toBeVisible();
  await expect(host.page.locator('.lobby-tagline')).toHaveText('Net him if you can!');
  await expect(host.page.locator('canvas.tv-gl')).toHaveCount(1);
  // The three.js scene is drawing: frames advance and the zoo puts geometry on screen.
  await expect.poll(async () => (await hostScene(host))?.frames ?? 0).toBeGreaterThan(2);
  const scene = (await hostScene(host))!;
  expect(scene.calls).toBeGreaterThan(5);
  expect(scene.triangles).toBeGreaterThan(1000);

  const phones = [
    await joinPhone(browser, host.code, 'Sam'),
    await joinPhone(browser, host.code, 'Robin'),
  ];
  for (const phone of phones) {
    await expect(screen(phone.page, 'connected')).toBeVisible();
    await expect(screen(phone.page, 'connected')).toContainText(phone.name);
    await expect(screen(phone.page, 'connected')).toContainText('Watch the TV');
  }

  await expect(host.page.locator('[data-role=player]')).toHaveText(['Sam', 'Robin']);
  expect((await hostPlayers(host)).map((p) => p.name)).toEqual(['Sam', 'Robin']);

  // Keeper phones never load three.js (SPEC §3, §5; check:bundle guards the build).
  for (const phone of phones) {
    expect(phone.requests.length).toBeGreaterThan(0);
    expect(phone.requests.filter((u) => THREE_URL.test(new URL(u).pathname))).toEqual([]);
    expect(phone.errors).toEqual([]);
  }
  expect(host.errors).toEqual([]);

  // For review (gitignored): the TV lobby over the zoo and a joined phone.
  await host.page.screenshot({ path: 'e2e/__screens__/smoke-tv-lobby.png' });
  await phones[0]!.page.screenshot({ path: 'e2e/__screens__/smoke-phone-connected.png' });
});
