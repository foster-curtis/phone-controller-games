// CTM14 audio (BUILD_PLAN CTM14; SPEC §6.16, §12.9): "Sound on" unlocks the TV's audio, a round
// plays with no console errors, and keeper phones request no Tone.js or ZzFX file.
import {
  closeContexts,
  expect,
  hook,
  keeperPhone,
  startWiredRound,
  test,
  watchErrors,
} from './helpers';

test.afterEach(closeContexts);

test('Sound on unlocks the TV; a round plays clean; keeper phones stay light', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { host, phones } = await startWiredRound(browser);
  const errors = watchErrors(host.page);
  const sfxUnlocked = () =>
    host.page.evaluate(() =>
      (window as unknown as { __pcg: { sfxUnlocked(): boolean } }).__pcg.sfxUnlocked(),
    );
  expect(await sfxUnlocked()).toBe(false);
  await host.page.locator('[data-action=sound-on]').click();
  await expect.poll(sfxUnlocked).toBe(true);
  await expect(host.page.locator('[data-action=sound-on]')).toHaveCount(0);

  await expect.poll(() => hook(host, 'phase'), { timeout: 20_000 }).toBe('chase');
  expect(await hook(host, 'forceCatch')).toBe(true);
  await expect.poll(() => hook(host, 'phase'), { timeout: 5000 }).toBe('caught');
  expect(errors).toEqual([]);

  for (const i of [0, 1]) {
    const k = await keeperPhone(host, phones, i);
    expect(k.requests.filter((u) => /tone|zzfx/i.test(new URL(u).pathname))).toEqual([]);
  }
});
