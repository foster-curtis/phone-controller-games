// CTM3: the camera lab (SPEC §12.11, BUILD_PLAN CTM3): both views draw, keyboard input moves the
// keeper, and no console errors. CTMR4: on `&map=zoo-r4` (the fixture until CTMR1 registers it) the
// block-out draws, the camera stays over the terrain and blocks are culled per camera; draw calls are
// logged. Headless WebGL is SwiftShader: no frame-rate assertions.
import type { Page } from '@playwright/test';
import { PHONE_VIEWPORT, TV_VIEWPORT, expect, test, watchErrors } from './helpers';

interface LabHooks {
  map: string;
  camClearance: number;
  blocks: number;
  blocksDrawn: number;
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
  test(`/camlab?view=${view}&map=zoo-r4 draws`, async ({ page }) => {
    await page.setViewportSize(view === 'tv' ? TV_VIEWPORT : PHONE_VIEWPORT);
    const errors = watchErrors(page);
    await page.goto(`/camlab.html?view=${view}&map=zoo-r4`);
    await expect(page.locator('body[data-entry=camlab]')).toBeVisible();
    await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(10);
    const h = (await hooks(page))!;
    expect(h.calls).toBeGreaterThan(0);
    expect(h.triangles).toBeGreaterThan(0);
    expect(Number.isFinite(h.camDistance)).toBe(true);
    await expect(page.locator('.camlab-gl')).toBeVisible();
    // The block-out: blocks drawn per camera, never more than the zoo has; camera over the ground.
    expect(h.blocks).toBeGreaterThan(0);
    expect(h.blocksDrawn).toBeLessThanOrEqual(h.blocks);
    expect(h.camClearance).toBeGreaterThan(0.5);
    await page.screenshot({ path: `e2e/__screens__/ctmr4-camlab-${view}.png` });
    console.log(
      `camlab ${view} on ${h.map}: ${h.calls} draw calls, ${h.triangles} triangles, ` +
        `blocks ${h.blocksDrawn}/${h.blocks}`,
    );
    expect(errors).toEqual([]);
  });
}

test('/camlab?view=phone: the camera stays over the terrain while the bots play', async ({
  page,
}) => {
  await page.setViewportSize(PHONE_VIEWPORT);
  const errors = watchErrors(page);
  await page.goto('/camlab.html?view=phone&map=zoo-r4&seed=3');
  await expect.poll(async () => (await hooks(page))?.frames ?? 0).toBeGreaterThan(5);
  let lowest = Infinity;
  const until = Date.now() + 6_000;
  while (Date.now() < until) {
    lowest = Math.min(lowest, (await hooks(page))!.camClearance);
    await page.waitForTimeout(150);
  }
  expect(lowest).toBeGreaterThan(0.5);
  expect(errors).toEqual([]);
});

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
