// CTM14 audio (BUILD_PLAN CTM14; SPEC §6.16, §12.9): "Sound on" unlocks the TV's audio, a round
// plays with no console errors, and keeper phones request no Tone.js or ZzFX file. CTM14-fix-2: with
// sound on, three rounds in a row release the keepers and the lobby and chase music sound in each.
import {
  closeContexts,
  expect,
  hook,
  keeperPhone,
  startWiredRound,
  test,
  watchErrors,
  type Host,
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

/**
 * Taps the TV's music bus with an analyser. The engine connects its master gain to the destination,
 * then the sfx gain and the music gain to the master, in that order (engine.ts `unlock`).
 */
async function tapMusic(host: Host): Promise<void> {
  await host.page.evaluate(() => {
    const w = window as unknown as { __musicTap?: AnalyserNode };
    const connect = AudioNode.prototype.connect as (...a: unknown[]) => unknown;
    const master: AudioNode[] = [];
    let inputs = 0;
    AudioNode.prototype.connect = function (this: AudioNode, ...args: unknown[]) {
      if (!master[0] && args[0] instanceof AudioDestinationNode) master.push(this);
      else if (master[0] && args[0] === master[0] && ++inputs === 2) {
        w.__musicTap = this.context.createAnalyser();
        w.__musicTap.fftSize = 32768;
        connect.call(this, w.__musicTap);
      }
      return connect.apply(this, args);
    } as typeof AudioNode.prototype.connect;
  });
}

/** Peak level on the music bus over the last ~0.7 s. */
const musicPeak = (host: Host) =>
  host.page.evaluate(() => {
    const tap = (window as unknown as { __musicTap?: AnalyserNode }).__musicTap;
    if (!tap) return -1;
    const buf = new Float32Array(tap.fftSize);
    tap.getFloatTimeDomainData(buf);
    return buf.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
  });

/** Well above the silence between loops, well below the quietest placeholder note. */
const AUDIBLE = 0.005;

test('sound on, three rounds: keepers move and the music plays in each', async ({ browser }) => {
  test.setTimeout(240_000);
  const { host, sam, phones } = await startWiredRound(browser);
  await tapMusic(host);
  await host.page.locator('[data-action=sound-on]').click();

  for (const round of [1, 2, 3]) {
    await test.step(`round ${round}`, async () => {
      if (round > 1) await sam.page.locator('[data-action=start]').click();
      await expect.poll(() => hook(host, 'phase'), { timeout: 30_000 }).toBe('chase');
      await expect
        .poll(() => musicPeak(host), { message: 'chase music', timeout: 10_000 })
        .toBeGreaterThan(AUDIBLE);

      for (const i of [0, 1]) {
        const k = await keeperPhone(host, phones, i);
        await expect(k.page.locator('[data-screen=keeper]')).toBeVisible();
        const from = (await hook(host, 'sim'))!.keepers[i]!.pos;
        // Thumb on the stick, pushed up: run straight ahead.
        const zone = (await k.page.locator('[data-role=stick-zone]').boundingBox())!;
        const [x, y] = [zone.x + zone.width / 2, zone.y + zone.height / 2];
        await k.page.mouse.move(x, y);
        await k.page.mouse.down();
        await k.page.mouse.move(x, y - 80, { steps: 3 });
        await expect
          .poll(async () => {
            const to = (await hook(host, 'sim'))!.keepers[i]!.pos;
            return Math.hypot(to.x - from.x, to.z - from.z);
          })
          .toBeGreaterThan(0.5);
        await k.page.mouse.up();
      }

      expect(await hook(host, 'forceCatch')).toBe(true);
      // The music is off through the ending, then the lobby loop starts.
      await expect
        .poll(() => musicPeak(host), { message: 'ending: music off', timeout: 10_000 })
        .toBeLessThan(AUDIBLE);
      await expect.poll(() => hook(host, 'phase'), { timeout: 30_000 }).toBe('lobby');
      await expect
        .poll(() => musicPeak(host), { message: 'lobby music', timeout: 10_000 })
        .toBeGreaterThan(AUDIBLE);
    });
  }

  for (const p of [host, ...phones]) expect(p.errors).toEqual([]);
});
