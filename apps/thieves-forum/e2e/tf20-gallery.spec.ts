// TF20 effects (SPEC §6.21, §6.11; BUILD_PLAN TF20, C7): the gallery's `effects` and `confetti` pages play
// every effect kind with no console errors and no fallback shapes, `prefers-reduced-motion` drops the
// party effects, and the market shows a glance warning and a catch. Screenshots, taken at exact moments
// with the gallery's `step`, go to e2e/__screens__/tf20-*.png (gitignored) for C7.
import type { Page } from '@playwright/test';
import { EFFECT_KINDS } from '../src/host/render/types';
import { closeContexts, expect, pcg, test } from './helpers';
import { startMatch } from './helpers-tf14';
import { watchErrors } from './helpers-tf18';

test.use({ viewport: { width: 1920, height: 1080 } });
test.afterEach(closeContexts);

interface Probe {
  ready: boolean;
  page: string;
  fallbacks: number;
  missing: string[];
  effects: string[];
  step(ms: number): void;
}
type GalleryWindow = { __pcgGallery?: Probe };

async function openPage(tab: Page, page: string) {
  await tab.goto(`/?gallery=1&debug=1&atlas=1&page=${page}`);
  await expect
    .poll(() => tab.evaluate(() => (window as GalleryWindow).__pcgGallery?.ready ?? false), {
      timeout: 30_000,
    })
    .toBe(true);
}

/** Advances the page's clock by `ms` and waits for the frame to be drawn. */
const step = (tab: Page, ms: number) =>
  tab.evaluate((n) => {
    (window as GalleryWindow).__pcgGallery!.step(n);
    return new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
  }, ms);

const probe = (tab: Page) =>
  tab.evaluate(() => {
    const { fallbacks, missing, effects } = (window as GalleryWindow).__pcgGallery!;
    return { fallbacks, missing, effects };
  });

/** Moments to shoot, ms after the page starts. */
const SHOTS: Record<string, number[]> = {
  effects: [500, 900, 1300, 1700, 2100],
  confetti: [150, 550, 1200, 2400],
};

test('the gallery plays every effect with no errors or fallbacks', async ({ page: tab }) => {
  const errors = watchErrors(tab);
  const seen = new Set<string>();
  for (const [page, shots] of Object.entries(SHOTS)) {
    await openPage(tab, page);
    let now = 0;
    for (const ms of shots) {
      await step(tab, ms - now);
      now = ms;
      await tab.screenshot({ path: `e2e/__screens__/tf20-${page}-${ms}.png` });
    }
    // Two full loops, so everything has started, ended and started again.
    await step(tab, 9000);
    const p = await probe(tab);
    expect(p.missing).toEqual([]);
    expect(p.fallbacks).toBe(0);
    for (const k of p.effects) seen.add(k);
  }
  expect([...seen].sort()).toEqual([...EFFECT_KINDS].sort());
  expect(errors).toEqual([]);
});

test('reduced motion plays both pages without errors', async ({ page: tab }) => {
  await tab.emulateMedia({ reducedMotion: 'reduce' });
  const errors = watchErrors(tab);
  for (const page of Object.keys(SHOTS)) {
    await openPage(tab, page);
    await step(tab, 1200);
    await tab.screenshot({ path: `e2e/__screens__/tf20-${page}-reduced.png` });
    await step(tab, 5000);
    expect((await probe(tab)).fallbacks).toBe(0);
  }
  expect(errors).toEqual([]);
});

test('in the market: a glance warning and a catch', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, tv, ids } = await startMatch(browser, ['Aulus', 'Brutus']);
  await tv.setViewportSize({ width: 1920, height: 1080 });
  const stalls = await pcg<{ id: number; x: number; y: number }[]>(tv, 'stalls');
  await pcg(tv, 'setTimeScale', 0.25);
  // Three warnings at once: more than a busy round shows together.
  for (const s of stalls.slice(0, 3)) await pcg(tv, 'forceGlance', s.id, 1200);
  await tv.waitForTimeout(700);
  await tv.screenshot({ path: 'e2e/__screens__/tf20-market-glance.png' });
  await pcg(tv, 'setTimeScale', 1);
  const [a] = ids as [string];
  // A landed tip: a guard jogs over and collects, so lines, starburst and coins all play.
  await pcg(tv, 'place', a, 20, 14, 0);
  await pcg(tv, 'placeGuard', 0, 12, 14, 0);
  await pcg(tv, 'collect', a, ids[1]);
  await expect
    .poll(async () => (await pcg<{ e: string }[]>(tv, 'tvLog')).some((e) => e.e === 'caught'), {
      timeout: 20_000,
      intervals: [20],
    })
    .toBe(true);
  await tv.waitForTimeout(150);
  await tv.screenshot({ path: 'e2e/__screens__/tf20-market-catch.png' });
  expect(host.errors).toEqual([]);
});
