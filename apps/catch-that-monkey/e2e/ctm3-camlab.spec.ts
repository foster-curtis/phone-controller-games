// CTM3: the camera lab (SPEC §12.11, BUILD_PLAN CTM3): both views draw, keyboard input moves the
// keeper, and no console errors. Headless WebGL is SwiftShader: no frame-rate assertions.
import type { Page } from '@playwright/test';
import { PHONE_VIEWPORT, TV_VIEWPORT, expect, test, watchErrors } from './helpers';

interface LabHooks {
  frames: number;
  calls: number;
  triangles: number;
  player: { x: number; z: number };
  camDistance: number;
  rigDistance: number;
  faded: number;
}
type LabWindow = { __camlab?: LabHooks };

const hooks = (page: Page) =>
  page.evaluate(() => {
    const h = (window as LabWindow).__camlab;
    return h ? { ...h, player: { ...h.player } } : null;
  });

for (const view of ['tv', 'phone'] as const) {
  test(`/camlab?view=${view} draws`, async ({ page }) => {
    await page.setViewportSize(view === 'tv' ? TV_VIEWPORT : PHONE_VIEWPORT);
    const errors = watchErrors(page);
    await page.goto(`/camlab.html?view=${view}`);
    await expect(page.locator('body[data-entry=camlab]')).toBeVisible();
    await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(10);
    const h = (await hooks(page))!;
    expect(h.calls).toBeGreaterThan(0);
    expect(h.triangles).toBeGreaterThan(0);
    expect(Number.isFinite(h.camDistance)).toBe(true);
    await expect(page.locator('.camlab-gl')).toBeVisible();
    if (view === 'phone') await expect(page.locator('.camlab-climb')).toBeVisible();
    console.log(`camlab ${view}: ${h.calls} draw calls, ${h.triangles} triangles`);
    expect(errors).toEqual([]);
  });
}

test('/camlab?view=tv: the keyboard moves the keeper', async ({ page }) => {
  await page.setViewportSize(TV_VIEWPORT);
  const errors = watchErrors(page);
  // No bots: only the keyboard moves the keeper.
  await page.goto('/camlab.html?view=tv&bots=0');
  await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(5);
  const before = (await hooks(page))!.player;
  await page.locator('body').click();
  await page.keyboard.down('KeyS');
  await expect
    .poll(
      async () => {
        const p = (await hooks(page))!.player;
        return Math.hypot(p.x - before.x, p.z - before.z);
      },
      { timeout: 20_000 },
    )
    .toBeGreaterThan(1);
  await page.keyboard.up('KeyS');
  expect(errors).toEqual([]);
});

test('/camlab with no params uses the C2 modes (steer live, occlusion both)', async ({ page }) => {
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/camlab.html');
  await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(2);
  const current = page.locator('.camlab-hud b');
  await expect(current.filter({ hasText: /^live$/ })).toHaveCount(1);
  await expect(current.filter({ hasText: /^both$/ })).toHaveCount(1);
});

for (const [steer, occlusion] of [
  ['live', 'pull'],
  ['fixed', 'fade'],
  ['frozen', 'off'],
] as const) {
  test(`/camlab?steer=${steer}&occlusion=${occlusion} runs`, async ({ page }) => {
    await page.setViewportSize(TV_VIEWPORT);
    const errors = watchErrors(page);
    await page.goto(`/camlab.html?view=tv&steer=${steer}&occlusion=${occlusion}`);
    await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(5);
    expect(errors).toEqual([]);
  });
}
