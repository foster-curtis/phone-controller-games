// CTM2 (BUILD_PLAN CTM2, SPEC §2, §3, §12.5, §12.10): the prediction spike end to end through the
// relay. The phone's scene draws, its stick moves the monkey in the host's sim within 1 s, its debug
// overlay shows the snapshot stream at ~20 Hz, and a keeper phone on /play loads no 3D or audio code.
// CTMR3: on `zoo-r4` (the default) with bot keepers; the monkey stands on the raised plaza and the
// phone's camera stays over the ground.
import { closeContexts, expect, joinPhone, test } from './helpers';
import { hostState, hostStats, openSpikeHost, openSpikePhone, phoneScene } from './helpers-ctm2';

test.afterEach(closeContexts);

test('spike: the monkey phone predicts and streams; keeper phones stay light', async ({
  browser,
}) => {
  const host = await openSpikeHost(browser);
  const phone = await openSpikePhone(browser, host.code);

  // The host takes the phone as its monkey and the phone's canvas draws.
  await expect
    .poll(async () => (await hostStats(host)).monkeyId, { timeout: 20_000 })
    .not.toBeNull();
  await expect
    .poll(async () => (await phoneScene(phone))?.frames ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(10);
  const scene = (await phoneScene(phone))!;
  expect(scene.warmedUp).toBe(true);
  expect(scene.predict).toBe(true);
  expect((await hostStats(host)).mapId).toBe('zoo-r4');
  expect(scene.mapId).toBe('zoo-r4');
  // The plaza is one step up (SPEC §6.5): the monkey's feet and the camera follow the terrain.
  expect(scene.monkeyY).toBeGreaterThan(0.5);
  expect(scene.camClearance).toBeGreaterThan(0.5);
  expect(scene.blocks).toBeGreaterThan(40);

  // Stick input (the keyboard fallback) moves the monkey on the TV's debug state within 1 s.
  const start = (await hostState(host)).monkey.pos;
  await phone.page.keyboard.down('ArrowUp');
  const t0 = Date.now();
  await expect
    .poll(
      async () => {
        const p = (await hostState(host)).monkey.pos;
        return Math.hypot(p.x - start.x, p.z - start.z);
      },
      { timeout: 1000, intervals: [50] },
    )
    .toBeGreaterThan(0.3);
  expect(Date.now() - t0).toBeLessThan(1000);
  // The phone moved its own monkey too (prediction).
  await phone.page.keyboard.up('ArrowUp');

  // The overlay's snapshot rate sits between 12 and 25 Hz.
  const overlay = phone.page.locator('[data-debug=overlay]');
  await expect(overlay).toBeVisible();
  await expect
    .poll(
      async () => {
        const hz = Number(await overlay.getAttribute('data-snap-hz'));
        return hz >= 12 && hz <= 25 ? 'in range' : hz;
      },
      { timeout: 15_000 },
    )
    .toBe('in range');
  await expect(overlay).toContainText('RTT');
  await expect(overlay).toContainText('prediction error');
  await expect(overlay.getByRole('button', { name: 'Copy' })).toBeVisible();
  expect(Number(await overlay.getAttribute('data-snap-bytes'))).toBeGreaterThan(0);

  await phone.page.screenshot({ path: 'e2e/__screens__/ctm2-spike-phone.png' });
  await host.page.screenshot({ path: 'e2e/__screens__/ctm2-spike-host.png' });

  // A keeper phone on /play requests nothing 3D or audio.
  const keeper = await joinPhone(browser, host.code, 'Kim');
  // (The spike host answers only its monkey, so this phone stays on its join screen.)
  await keeper.page.waitForLoadState('load');
  await keeper.page.waitForTimeout(2000);
  expect(keeper.requests.filter((u) => /three|tone|zzfx/i.test(u))).toEqual([]);
  // The monkey phone did load three.js (lazily, in its scene chunk).
  expect(phone.requests.some((u) => /three/i.test(u))).toBe(true);

  expect(host.errors).toEqual([]);
  expect(phone.errors).toEqual([]);
  expect(keeper.errors).toEqual([]);
});
