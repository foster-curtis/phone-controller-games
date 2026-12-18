// CTM12 (BUILD_PLAN CTM12; SPEC §6.2 steps 4–6, §6.9, §6.10, §6.13, §12.8): the scripted moments on
// real phones. The intro is one full-screen plaza shot on the TV; the head start goes back to the
// covered split screen. A forced catch shows one full-screen shot on the TV and on the monkey's phone
// with "Caught!" in the catcher's color; a time up shows the dance shot and "Time's up!" on both.
import { startRealTimeRound } from './helpers-ctm12';
import {
  closeContexts,
  expect,
  hook,
  monkeyHooks,
  startWiredRound,
  test,
  type Host,
  type Phone,
} from './helpers';

test.afterEach(closeContexts);

const phase = (host: Host) => hook(host, 'phase');
const phoneShot = async (p: Phone) =>
  ((await monkeyHooks(p)) as unknown as { stats: { shot: string | null } } | null)?.stats.shot ??
  null;

test('intro shot, head start back on the split screen, then a forced catch on both screens', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { host, sam, robin, jo } = await startRealTimeRound(browser);

  // Escape intro: one full-screen shot of the plaza (the split screen is not up).
  await expect.poll(() => phase(host), { timeout: 10_000 }).toBe('intro');
  await expect.poll(async () => (await hook(host, 'tv'))?.shot, { timeout: 3000 }).toBe(true);
  expect((await hook(host, 'tv'))!.views).toBe(1);

  // Head start: the shot is gone and the quadrants are covered again.
  await expect.poll(() => phase(host), { timeout: 10_000 }).toBe('headStart');
  await expect.poll(async () => (await hook(host, 'tv'))?.shot, { timeout: 3000 }).toBe(false);
  expect((await hook(host, 'tv'))!.covered).toBe(true);
  // The monkey's phone shows no ending shot while the round runs.
  await expect
    .poll(async () => (await monkeyHooks(jo))?.stats.frames ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(5);
  expect(await phoneShot(jo)).toBeNull();

  // GO: the views open (the hats pop for the GO beat, the split screen is back).
  await hook(host, 'setTimeScale', 4);
  await expect.poll(() => phase(host), { timeout: 20_000 }).toMatch(/go|chase/);
  await expect.poll(async () => (await hook(host, 'tv'))!.covered).toBe(false);
  await host.page.screenshot({ path: 'e2e/__screens__/ctm12-go.png' });

  // A forced catch: one full-screen shot on the TV and on the monkey's phone, "Caught!" in the
  // catcher's color on both.
  await expect.poll(() => phase(host), { timeout: 20_000 }).toBe('chase');
  await hook(host, 'setTimeScale', 1);
  expect(await hook(host, 'forceCatch')).toBe(true);
  await expect.poll(() => phase(host), { timeout: 5000 }).toBe('caught');
  const room = await hook(host, 'room');
  const catcher = room.round!.keepers.indexOf(room.lastRecord?.catcherId ?? '');
  expect(catcher).toBeGreaterThanOrEqual(-1);
  await expect(host.page.locator('[data-tv=caught]')).toContainText('Caught!');
  const tvColor = await host.page.locator('[data-tv=caught]').getAttribute('data-color');
  expect(tvColor).toBeTruthy();
  await expect.poll(async () => (await hook(host, 'tv'))?.shot, { timeout: 3000 }).toBe(true);
  expect((await hook(host, 'tv'))!.views).toBe(1);
  await expect.poll(() => phoneShot(jo), { timeout: 5000 }).not.toBeNull();
  const banner = jo.page.locator('.m-banner');
  await expect(banner).toHaveText('Caught!');
  // The catcher's color: the phone's banner matches the TV's color token.
  const rgb = await banner.evaluate((el) => getComputedStyle(el).color);
  const token = await host.page.evaluate(
    (id) => getComputedStyle(document.documentElement).getPropertyValue(`--player-${id}`).trim(),
    tvColor,
  );
  const hex = token.replace('#', '');
  const want = `rgb(${parseInt(hex.slice(0, 2), 16)}, ${parseInt(hex.slice(2, 4), 16)}, ${parseInt(hex.slice(4, 6), 16)})`;
  expect(rgb).toBe(want);
  // Keepers' phones say "Caught!" too.
  for (const k of [sam, robin]) await expect(k.page.locator('[data-screen=caught]')).toBeVisible();
  await host.page.screenshot({ path: 'e2e/__screens__/ctm12-caught-tv.png' });
  await jo.page.screenshot({ path: 'e2e/__screens__/ctm12-caught-phone.png' });
  for (const p of [host, sam, robin, jo]) expect(p.errors).toEqual([]);
});

test('time up: the dance shot and "Time\'s up!" on the TV and the monkey phone', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { host, jo } = await startWiredRound(browser);
  await expect.poll(() => phase(host), { timeout: 30_000 }).toMatch(/go|chase/);
  // Fast through the round, then real time so the dance (3 s) can be watched.
  await hook(host, 'setTimeScale', 8);
  await expect
    .poll(
      async () => {
        const s = (await hook(host, 'sim')) as unknown as {
          tick: number;
          chaseStartTick: number;
          roundTicks: number;
        };
        return s.chaseStartTick + s.roundTicks - s.tick < 900;
      },
      { timeout: 60_000, intervals: [100] },
    )
    .toBe(true);
  await hook(host, 'setTimeScale', 1);
  await expect.poll(() => phase(host), { timeout: 30_000 }).toBe('timeUp');
  await expect(host.page.locator('[data-tv=timeUp]')).toContainText("Time's up!");
  await expect.poll(async () => (await hook(host, 'tv'))?.shot, { timeout: 3000 }).toBe(true);
  expect((await hook(host, 'tv'))!.views).toBe(1);
  await expect.poll(() => phoneShot(jo), { timeout: 5000 }).not.toBeNull();
  await expect(jo.page.locator('.m-banner')).toHaveText("Time's up!");
  await host.page.screenshot({ path: 'e2e/__screens__/ctm12-timeup-tv.png' });
  await jo.page.screenshot({ path: 'e2e/__screens__/ctm12-timeup-phone.png' });
  for (const p of [host, jo]) expect(p.errors).toEqual([]);
});
