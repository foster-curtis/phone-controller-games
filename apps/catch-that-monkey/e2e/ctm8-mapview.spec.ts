// CTM8 / CTMR7: the map viewer (SPEC §12.11, BUILD_PLAN CTMR7): `/mapview?map=zoo-r2|zoo-r3|zoo-r4|
// fixture` draws top-down with its size panel, legend and map checks; walk mode drives the real sim
// (a body goes down a slide); `?3d=1` renders the block-out with names and the walk camera.
// Headless WebGL is SwiftShader: no frame-rate assertions.
import type { Page } from '@playwright/test';
import { expect, test, TV_VIEWPORT, watchErrors } from './helpers';

interface Hooks {
  mapId: string;
  frames: number;
  threeFrames: number;
  walking(): {
    on: boolean;
    x: number;
    z: number;
    y: number;
    walked: number;
    sliding: string | null;
  };
  slides(): {
    id: string;
    top: { x: number; z: number };
    bottom: { x: number; z: number };
    dir: { x: number; z: number };
  }[];
  place(x: number, z: number): void;
  autoStick(s: { x: number; z: number } | null): void;
  checks(): { id: string; ok: boolean }[];
}
type HookWindow = { __pcg?: Hooks };

const snapshot = (page: Page) =>
  page.evaluate(() => {
    const h = (window as HookWindow).__pcg!;
    return { mapId: h.mapId, frames: h.frames, walking: h.walking() };
  });

const SIZES = [
  { id: 'zoo-r2', slides: 4 },
  { id: 'zoo-r3', slides: 4 },
  { id: 'zoo-r4', slides: 8 },
  { id: 'fixture', slides: -1 },
];

for (const size of SIZES) {
  test(`/mapview?map=${size.id} draws top-down with panel, legend and checks`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize(TV_VIEWPORT);
    await page.goto(`/mapview.html?map=${size.id}`);
    await expect(page.locator('body[data-entry=mapview]')).toBeVisible();
    await expect(page.locator('canvas.mv-canvas')).toBeVisible();
    await expect.poll(async () => (await snapshot(page)).frames).toBeGreaterThan(0);
    expect((await snapshot(page)).mapId).toBe(size.id);
    expect(await page.locator('.mv-table tbody tr').count()).toBeGreaterThanOrEqual(2);
    await expect(page.locator('[data-action=next]')).toHaveCount(0);
    await expect(page.locator('.mv-legend li')).not.toHaveCount(0);
    await expect(page.locator('[data-role=size]')).toContainText('junction spacing');
    if (size.slides > 0) {
      await expect(page.locator('[data-role=size] dt', { hasText: /^slides$/ })).toBeVisible();
      const hooks = await page.evaluate(() => (window as HookWindow).__pcg!.slides().length);
      expect(hooks).toBe(size.slides);
      expect(
        (await page.evaluate(() => (window as HookWindow).__pcg!.checks())).every((c) => c.ok),
      ).toBe(true);
    }

    // The canvas has real pixels: several distinct colors, not a blank frame.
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

  test(`/mapview?map=${size.id}&3d=1 draws the block-out`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.setViewportSize(TV_VIEWPORT);
    await page.goto(`/mapview.html?map=${size.id}&3d=1`);
    await expect(page.locator('canvas.mapview-gl')).toBeVisible();
    await expect
      .poll(async () => page.evaluate(() => (window as HookWindow).__pcg!.threeFrames))
      .toBeGreaterThan(10);
    expect(errors).toEqual([]);
  });
}

test('walk mode moves the body with the keyboard', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=zoo-r3&walk=1');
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

test('walk mode moves the body down a slide (real sim, debug hook)', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=zoo-r3&walk=1');
  await expect.poll(async () => (await snapshot(page)).walking.on).toBe(true);
  const slide = (await page.evaluate(() => (window as HookWindow).__pcg!.slides()))[0]!;
  await page.evaluate((s) => {
    const h = (window as HookWindow).__pcg!;
    h.place(s.top.x - s.dir.x * 1.5, s.top.z - s.dir.z * 1.5);
    h.autoStick(s.dir);
  }, slide);
  await expect
    .poll(async () => (await snapshot(page)).walking.sliding, { timeout: 5000 })
    .toBe(slide.id);
  const top = (await snapshot(page)).walking;
  await expect
    .poll(async () => (await snapshot(page)).walking.sliding, { timeout: 8000 })
    .toBeNull();
  const end = (await snapshot(page)).walking;
  await page.evaluate(() => (window as HookWindow).__pcg!.autoStick(null));
  expect(end.y).toBeLessThan(top.y);
  expect(Math.hypot(end.x - slide.top.x, end.z - slide.top.z)).toBeGreaterThan(2);
  expect(errors).toEqual([]);
});

test('3D walk camera follows the body', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=zoo-r2&3d=1&walk=1');
  await expect
    .poll(async () => page.evaluate(() => (window as HookWindow).__pcg!.threeFrames))
    .toBeGreaterThan(10);
  const before = (await snapshot(page)).walking;
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(600);
  await page.keyboard.up('KeyW');
  expect((await snapshot(page)).walking.walked).toBeGreaterThan(before.walked + 0.5);
  expect(errors).toEqual([]);
});
