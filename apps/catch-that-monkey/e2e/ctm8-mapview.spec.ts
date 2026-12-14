// CTM8: the map viewer (SPEC §12.11, BUILD_PLAN CTM8): `/mapview` draws each zoo top-down, a new seed
// changes gate states but never gate positions, walk mode moves a body, and `?3d=1` renders the zoo
// from the art boundary. Headless WebGL is SwiftShader: no frame-rate assertions.
import type { Page } from '@playwright/test';
import { expect, test, TV_VIEWPORT, watchErrors } from './helpers';

interface Hooks {
  mapId: string;
  seed: number;
  frames: number;
  threeFrames: number;
  gateStates(): Record<string, 'open' | 'closed'>;
  gatePositions(): { id: string; x: number; z: number; axis: string }[];
  vines(): string[];
  validation(): { ok: boolean; problems: string[]; rolls: number };
  walking(): { on: boolean; x: number; z: number; walked: number };
  next(): void;
}
type HookWindow = { __pcg?: Hooks };

const snapshot = (page: Page) =>
  page.evaluate(() => {
    const h = (window as HookWindow).__pcg!;
    return {
      mapId: h.mapId,
      seed: h.seed,
      frames: h.frames,
      gates: h.gateStates(),
      positions: h.gatePositions(),
      vines: h.vines(),
      validation: h.validation(),
      walking: h.walking(),
    };
  });

test('/mapview?map=zoo3&seed=1 draws, and next seed changes gate states but not positions', async ({
  page,
}) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=zoo3&seed=1');
  await expect(page.locator('body[data-entry=mapview]')).toBeVisible();
  await expect(page.locator('canvas.mv-canvas')).toBeVisible();
  await expect.poll(async () => (await snapshot(page)).frames).toBeGreaterThan(0);
  const first = await snapshot(page);
  expect(first.mapId).toBe('zoo3');
  expect(first.seed).toBe(1);
  expect(first.validation.ok).toBe(true);
  expect(Object.keys(first.gates).length).toBeGreaterThanOrEqual(4);
  await expect(page.locator('[data-role=verdict]')).toContainText('valid');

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

  // Step through seeds with the button: states change somewhere, positions never do.
  const stateSets = new Set([JSON.stringify(first.gates)]);
  let prev = first;
  for (let i = 0; i < 6; i++) {
    await page.locator('[data-action=next]').click();
    const now = await snapshot(page);
    expect(now.seed).toBe(prev.seed + 1);
    expect(now.positions).toEqual(first.positions);
    expect(Object.keys(now.gates)).toEqual(Object.keys(first.gates));
    expect(now.validation.ok).toBe(true);
    stateSets.add(JSON.stringify(now.gates));
    prev = now;
  }
  expect(stateSets.size).toBeGreaterThan(1);
  await page.evaluate(() => (window as HookWindow).__pcg!.next());
  expect((await snapshot(page)).seed).toBe(prev.seed + 1);
  expect(errors).toEqual([]);
});

test('every zoo draws with a valid roll and its landmark list', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  for (const [map, landmarks] of [
    ['zoo2', 6],
    ['zoo3', 6],
    ['zoo4', 6],
  ] as const) {
    await page.goto(`/mapview.html?map=${map}&seed=3`);
    await expect.poll(async () => (await snapshot(page)).frames).toBeGreaterThan(0);
    const s = await snapshot(page);
    expect(s.mapId).toBe(map);
    expect(s.validation.ok).toBe(true);
    expect(await page.locator('.mv-table tbody tr').count()).toBeGreaterThanOrEqual(landmarks);
  }
  expect(errors).toEqual([]);
});

test('walk mode moves the body with the keyboard', async ({ page }) => {
  const errors = watchErrors(page);
  await page.setViewportSize(TV_VIEWPORT);
  await page.goto('/mapview.html?map=zoo2&seed=1&walk=1');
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
  await page.goto('/mapview.html?map=zoo4&seed=2&3d=1');
  await expect(page.locator('canvas.mapview-gl')).toBeVisible();
  await expect
    .poll(async () => page.evaluate(() => (window as HookWindow).__pcg!.threeFrames))
    .toBeGreaterThan(0);
  expect(errors).toEqual([]);
});
