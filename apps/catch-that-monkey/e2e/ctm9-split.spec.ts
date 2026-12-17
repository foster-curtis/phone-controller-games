// CTM9: the split-screen TV renderer (SPEC §6.12, §12.8; BUILD_PLAN CTM9): `/?gallery=1&view3d=1` at
// 2, 3 and 4 keepers draws, the HUD overlay count matches the keeper count (the panel only at 3), the
// overview sits where the views meet, and a simulated `webglcontextlost` + restore keeps drawing.
// CTMR4: a covered head start (`&headStart=1`) draws the overlays only (no 3D view, no draw call),
// then "GO!" opens every view; the maps come from the registry (`&map=`).
// Headless WebGL is SwiftShader: no frame-rate assertions.
import type { Page } from '@playwright/test';
import { TV_VIEWPORT, expect, test, watchErrors } from './helpers';

interface Hooks {
  map: string;
  views: number;
  covered: boolean;
  simPhase: string;
  blocks: number;
  blocksDrawn: number;
  keepers: number;
  frames: number;
  calls: number;
  contextLosses: number;
  contextRestores: number;
  lost: boolean;
}
type HookWindow = { __view3d?: Hooks };

const hooks = (page: Page) =>
  page.evaluate(() => {
    const h = (window as HookWindow).__view3d;
    return h ? { ...h } : null;
  });

for (const keepers of [2, 3, 4]) {
  test(`gallery view3d draws ${keepers} keepers`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize(TV_VIEWPORT);
    await page.goto(`/?gallery=1&view3d=1&keepers=${keepers}`);
    await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(10);
    const h = (await hooks(page))!;
    expect(h.keepers).toBe(keepers);
    expect(h.calls).toBeGreaterThan(0);
    expect(h.views).toBe(keepers);
    console.log(
      `view3d ${keepers} keepers on ${h.map}: ${h.calls} draw calls, ` +
        `blocks ${h.blocksDrawn} drawn over ${keepers} views (${h.blocks} in the zoo)`,
    );

    await expect(page.locator('canvas.tv-gl')).toHaveCount(1);
    await expect(page.locator('[data-role=quadrant]')).toHaveCount(keepers);
    await expect(page.locator('[data-role=panel]:visible')).toHaveCount(keepers === 3 ? 1 : 0);
    await expect(page.locator('[data-role=timer]:visible')).toHaveCount(keepers === 3 ? 0 : 1);

    // The overview map sits where the views meet, at 1.5× its C3 size (27% of TV height;
    // CTMR4-fix-1), clear of the timer chip.
    const box = (await page.locator('[data-role=tv-overview] canvas').boundingBox())!;
    expect(Math.abs(box.x + box.width / 2 - TV_VIEWPORT.width / 2)).toBeLessThan(2);
    expect(Math.abs(box.y + box.height / 2 - TV_VIEWPORT.height / 2)).toBeLessThan(2);
    expect(box.height / TV_VIEWPORT.height).toBeGreaterThanOrEqual(0.25);
    expect(box.height / TV_VIEWPORT.height).toBeLessThanOrEqual(0.29);
    if (keepers !== 3) {
      const t = (await page.locator('[data-role=timer]').boundingBox())!;
      expect(t.y + t.height).toBeLessThanOrEqual(box.y);
    }
    await page.screenshot({ path: `e2e/__screens__/ctmr4-fix-1-view3d-${keepers}.png` });
    expect(errors).toEqual([]);
  });
}

test('a simulated context loss and restore keeps drawing', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/?gallery=1&view3d=1&keepers=4');
  await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(10);

  await page.evaluate(() => {
    const canvas = document.querySelector<HTMLCanvasElement>('canvas.tv-gl')!;
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    (window as unknown as { __lose: unknown }).__lose = gl?.getExtension('WEBGL_lose_context');
    (window as unknown as { __lose: { loseContext(): void } }).__lose.loseContext();
  });
  await expect.poll(async () => (await hooks(page))?.contextLosses ?? 0).toBe(1);
  await expect(page.locator('[data-role=tv-lost]')).toBeVisible();
  expect((await hooks(page))!.lost).toBe(true);

  await page.evaluate(() =>
    (window as unknown as { __lose: { restoreContext(): void } }).__lose.restoreContext(),
  );
  await expect.poll(async () => (await hooks(page))?.contextRestores ?? 0).toBe(1);
  await expect(page.locator('[data-role=tv-lost]')).toBeHidden();
  const before = (await hooks(page))!.frames;
  await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(before + 10);
  expect(errors).toEqual([]);
});

test('a covered head start draws the overlays only, then GO! opens the views', async ({ page }) => {
  test.setTimeout(120_000);
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/?gallery=1&view3d=1&keepers=4&headStart=1');
  await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(10);
  const h = (await hooks(page))!;
  expect(h.simPhase).toBe('headStart');
  expect(h.covered).toBe(true);
  expect(h.views).toBe(0);
  expect(h.calls).toBe(0);
  // The HUD's quadrants (the countdown cover) and the overview are up.
  await expect(page.locator('[data-role=quadrant]')).toHaveCount(4);
  await expect(page.locator('[data-role=tv-overview] canvas')).toBeVisible();
  // "GO!": the sim starts the chase and every view draws again.
  await expect.poll(async () => (await hooks(page))?.simPhase, { timeout: 90_000 }).toBe('chase');
  await expect.poll(async () => (await hooks(page))?.views ?? 0).toBe(4);
  expect((await hooks(page))!.calls).toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
