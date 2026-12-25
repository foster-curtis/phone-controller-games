// Host audio start-up (SPEC §6.10.6): nothing makes an AudioContext before a gesture (Tone.js makes
// one on import, which broke page load in WebKit), and after one only the kit's context is left open.
import { expect } from '@playwright/test';
import { blockFonts, closeContexts, noFullscreen, test } from './helpers';

test.afterEach(closeContexts);

test('no AudioContext before a gesture; one open context and Tone loaded after it', async ({
  browser,
  impact,
}) => {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  impact.watch(context);
  await blockFonts(context);
  await noFullscreen(context);
  await context.addInitScript(() => {
    const made: AudioContext[] = [];
    (window as unknown as { __contexts: AudioContext[] }).__contexts = made;
    window.AudioContext = class extends AudioContext {
      constructor(options?: AudioContextOptions) {
        super(options);
        made.push(this);
      }
    };
  });
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  let toneLoaded = false;
  page.on('console', (m) => {
    if (m.text().includes('Tone.js')) toneLoaded = true;
  });
  const states = () =>
    page.evaluate(() =>
      (window as unknown as { __contexts: AudioContext[] }).__contexts.map((c) => c.state),
    );

  await page.goto('/');
  await expect
    .poll(() => page.evaluate(() => window.__pcg?.code() ?? null), { timeout: 20_000 })
    .toMatch(/^[A-Z]{4}$/);
  await page.waitForTimeout(1500); // long enough for an eager Tone import to show up
  expect(await states()).toEqual([]);
  expect(toneLoaded).toBe(false);

  await page.mouse.click(5, 5);
  await expect.poll(() => toneLoaded, { timeout: 20_000 }).toBe(true);
  await expect
    .poll(async () => (await states()).filter((s) => s !== 'closed'), { timeout: 10_000 })
    .toEqual(['running']);
  expect(errors).toEqual([]);
});
