// How to play (BUILD_PLAN TF15; SPEC §6.19): the leader opens How to play from the lobby on their
// phone, steps through the seven cards with Next (the TV follows), and lands back in the lobby.
// The room's first Start opens How to play too (TF12-fix-2); Skip goes on to the round.
import { mkdirSync } from 'node:fs';
import { closeContexts, expect, joinPhone, openHost, skipRules, test } from './helpers';
import { canvasVsSlot, collectErrors, openHdHost, sceneSlot, seekStill } from './helpers-tf15';

/** Where the review screenshots go (gitignored). */
const SHOTS = new URL('./__screens__/tf15', import.meta.url).pathname;
/** Cards that perform an action show the phone-controls panel; the first two are scene only. */
const CONTROLS = ['', '', 'grab', 'stick main', 'toss ask grab', 'stick', 'catch tip'];

test.afterEach(closeContexts);

test('leader opens How to play, Nexts through 7 cards, and is back in the lobby', async ({
  browser,
}) => {
  const host = await openHost(browser);
  const errors = collectErrors(host.page);
  const leader = await joinPhone(browser, host.code, 'Ada');
  const how = leader.page.locator('[data-action=howToPlay]');
  await expect(how).toBeVisible();
  await how.click();

  const tv = host.page.locator('.tv-rules');
  const phone = leader.page.locator('[data-screen=rules]');
  for (let i = 0; i < 7; i++) {
    await expect(tv).toHaveAttribute('data-card', String(i));
    await expect(phone).toBeVisible();
    // A running scene canvas: its clock advances, and only this card's scene is mounted.
    const slot = sceneSlot(host.page);
    await expect(slot.locator('canvas')).toBeVisible();
    await expect(slot).toHaveAttribute('data-rules-mode', 'loop');
    await expect(slot).toHaveAttribute('data-rules-controls', CONTROLS[i]!);
    await expect(host.page.locator('.tv-rules canvas')).toHaveCount(1);
    const clock = () => slot.locator('canvas').getAttribute('data-t');
    await expect.poll(async () => (await clock()) !== null).toBe(true);
    const first = Number(await clock());
    await expect.poll(async () => Number(await clock()) !== first).toBe(true);
    await leader.page.locator('[data-action=next]').click();
  }
  await expect(host.page.locator('[data-tv=lobby]')).toBeVisible();
  await expect(host.page.locator('.tv-rules')).toHaveCount(0);
  await expect(how).toBeVisible();
  expect(errors).toEqual([]);
});

// Review screenshots (1920 × 1080, scale 1): each card's scene frozen mid-action with its control lit.
test('each How to play card draws its scene; screenshots for review', async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const host = await openHdHost(browser);
  const errors = collectErrors(host.page);
  const leader = await joinPhone(browser, host.code, 'Ada');
  await leader.page.locator('[data-action=howToPlay]').click();
  const tv = host.page.locator('.tv-rules');
  for (let i = 0; i < 7; i++) {
    await expect(tv).toHaveAttribute('data-card', String(i));
    await expect(sceneSlot(host.page).locator('canvas')).toBeVisible();
    await seekStill(host.page);
    await host.page.waitForTimeout(250);
    await host.page.screenshot({ path: `${SHOTS}/card-${i + 1}.png` });
    await leader.page.locator('[data-action=next]').click();
  }
  await expect(host.page.locator('[data-tv=lobby]')).toBeVisible();
  expect(errors).toEqual([]);
});

test("the room's first Start opens How to play; Skip goes on to the round", async ({ browser }) => {
  const host = await openHost(browser);
  const A = await joinPhone(browser, host.code, 'Ada');
  const B = await joinPhone(browser, host.code, 'Bo');
  for (const p of [A, B]) await p.page.locator('[data-screen=lobby] [data-action=ready]').click();
  const start = A.page.locator('[data-screen=lobby] [data-action=start]');
  await expect(start).toBeEnabled();
  await start.click();
  // First Start: the TV shows the rules cards, both phones the rules screen (SPEC §6.19, TF12-fix-2).
  await expect(host.page.locator('.tv-rules')).toHaveAttribute('data-card', '0');
  for (const p of [A, B]) await expect(p.page.locator('[data-screen=rules]')).toBeVisible();
  await skipRules(A.page);
  await expect(host.page.locator('.tv-rules')).toHaveCount(0);
  for (const p of [A, B]) await expect(p.page.locator('[data-screen=roundStart]')).toBeVisible();
});

// The C5 beats on cards 3 and 4 (SPEC §6.19): greyed with its banner, then live. And every turn
// warning (F1, F3): cards 2 to 5.
test('cards 3 and 4 show the watched phone; screenshots for review', async ({ browser }) => {
  mkdirSync(SHOTS, { recursive: true });
  const host = await openHdHost(browser);
  const errors = collectErrors(host.page);
  const leader = await joinPhone(browser, host.code, 'Ada');
  await leader.page.locator('[data-action=howToPlay]').click();
  const tv = host.page.locator('.tv-rules');
  const beats: Record<number, number[]> = {
    1: [8200],
    2: [2000, 3900, 5200, 8600],
    3: [2500, 4100, 5200, 9100],
    4: [8300],
  };
  for (let i = 0; i < 5; i++) {
    await expect(tv).toHaveAttribute('data-card', String(i));
    await expect(sceneSlot(host.page).locator('canvas')).toBeVisible();
    await seekStill(host.page);
    for (const ms of beats[i] ?? []) {
      await host.page.evaluate(
        (t) => (window as unknown as { __pcgRules: { seek(ms: number): void } }).__pcgRules.seek(t),
        ms,
      );
      await expect(sceneSlot(host.page).locator('canvas')).toHaveAttribute('data-t', String(ms));
      await host.page.waitForTimeout(200);
      await host.page.screenshot({ path: `${SHOTS}/card-${i + 1}-t${ms}.png` });
    }
    await leader.page.locator('[data-action=next]').click();
  }
  expect(errors).toEqual([]);
});

// TF15-fix-2 root cause: Phaser's RESIZE mode measured the slot after the TV frame's CSS scale, so
// the canvas was drawn smaller than the slot in any window but 1920 x 1080. It must fill the slot.
const SIZES = [
  { name: '1920x1080', viewport: { width: 1920, height: 1080 }, dpr: 1 },
  { name: '1280x720', viewport: { width: 1280, height: 720 }, dpr: 1 },
  { name: 'dpr2', viewport: { width: 1280, height: 720 }, dpr: 2 },
];

for (const size of SIZES) {
  test(`the scene canvas fills its slot at ${size.name}`, async ({ browser }) => {
    mkdirSync(SHOTS, { recursive: true });
    const host = await openHdHost(browser, size.viewport, size.dpr);
    const leader = await joinPhone(browser, host.code, 'Ada');
    await leader.page.locator('[data-action=howToPlay]').click();
    await expect(host.page.locator('.tv-rules')).toHaveAttribute('data-card', '0');
    for (let i = 0; i < 7; i++) {
      await expect(sceneSlot(host.page).locator('canvas')).toBeVisible();
      await seekStill(host.page);
      await host.page.waitForTimeout(200);
      const { slot, canvas } = await canvasVsSlot(host.page);
      for (const k of ['x', 'y', 'w', 'h'] as const)
        expect(Math.abs(slot[k] - canvas[k]), `card ${i + 1} ${k}`).toBeLessThanOrEqual(2);
      if (size.name !== '1920x1080' && (i === 2 || i === 5))
        await host.page.screenshot({ path: `${SHOTS}/card-${i + 1}-${size.name}.png` });
      await leader.page.locator('[data-action=next]').click();
    }
  });
}

test('the scene canvas follows a window resize', async ({ browser }) => {
  const host = await openHdHost(browser);
  const leader = await joinPhone(browser, host.code, 'Ada');
  await leader.page.locator('[data-action=howToPlay]').click();
  await expect(sceneSlot(host.page).locator('canvas')).toBeVisible();
  for (const viewport of [
    { width: 1000, height: 600 },
    { width: 1600, height: 900 },
  ]) {
    await host.page.setViewportSize(viewport);
    await expect
      .poll(async () => {
        const { slot, canvas } = await canvasVsSlot(host.page);
        return Math.max(
          ...(['x', 'y', 'w', 'h'] as const).map((k) => Math.abs(slot[k] - canvas[k])),
        );
      })
      .toBeLessThanOrEqual(2);
  }
});
