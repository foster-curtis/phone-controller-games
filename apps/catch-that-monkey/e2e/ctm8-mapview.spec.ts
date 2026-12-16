// CTM8 (CTMR0 stub): the map viewer (SPEC §12.11, BUILD_PLAN CTM8, CTMR7): `/mapview` draws the v2
// fixture top-down, walk mode moves a body, and `?3d=1` renders the zoo from the art boundary.
// Headless WebGL is SwiftShader: no frame-rate assertions. CTMR7 rebuilds this for the real maps.
import type { Page } from '@playwright/test';
import { expect, test, TV_VIEWPORT, watchErrors } from './helpers';

interface Hooks {
  mapId: string;
  frames: number;
  threeFrames: number;
  walking(): { on: boolean; x: number; z: number; walked: number };
}
type HookWindow = { __pcg?: Hooks };

const snapshot = (page: Page) =>
  page.evaluate(() => {
    const h = (window as HookWindow).__pcg!;
    return { mapId: h.mapId, frames: h.frames, walking: h.walking() };
  });

test('/mapview?map=fixture draws top-down with its block list', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=fixture');
  await expect(page.locator('body[data-entry=mapview]')).toBeVisible();
  await expect(page.locator('canvas.mv-canvas')).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).frames).toBeGreaterThan(0);
  expect((await snapshot(page)).mapId).toBe('fixture');
  expect(await page.locator('.mv-table tbody tr').count()).toBeGreaterThanOrEqual(2);
  await expect(page.locator('[data-action=next]')).toHaveCount(0);

  // The canvas has real pixels: a few distinct colors, not a blank frame.
  const colors = await page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>('canvas.mv-canvas')!;
    const data = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    const seen = new Set<number>();
    for (let i = 0; i < data.length; i += 4 * 97)
      seen.add((data[i]! << 16) | (data[i + 1]! << 8) | data[i + 2]!);
    return seen.size;
  });
  expect(colors).toBeGreaterThan(5);
  expect(errors).toEqual([]);
});

test('walk mode moves the body with the keyboard', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=fixture&walk=1');
  await expect.poll(async () => (await snapshot(page)).walking.on).toBe(true);
  const before = (await snapshot(page)).walking;
  await page.keyboard.down('KeyD');
  await page.waitForTimeout(500);
  await page.keyboard.up('KeyD');
  const after = (await snapshot(page)).walking;
  expect(after.x).toBeGreaterThan(before.x + 0.5);
  expect(after.walked).toBeGreaterThan(0.5);
  expect(errors).toEqual([]);
});

test('/mapview?3d=1 renders the zoo from the art boundary', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=fixture&3d=1');
  await expect(page.locator('canvas.mapview-gl')).toBeVisible();
  await expect
    .poll(async () => page.evaluate(() => (window as HookWindow).__pcg!.threeFrames))
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
