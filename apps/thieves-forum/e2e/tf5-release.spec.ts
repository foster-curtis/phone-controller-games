// TF5-fix-5 e2e: letting go always registers (SPEC §6.7, §6.17, §12.5). Real touches (CDP), so the browser's own
// pointer capture decides where the release lands: another item leaves the counter beside a held tile, a
// sheet opens over it, the held tile itself goes, and PICKPOCKET's button loses its action (Chromium
// already got that last one right; the others failed before the fix). Shoppers buy as usual.
import type { Browser, Page } from '@playwright/test';
import { closeContexts, expect, pcg, test, type Phone } from './helpers';
import { dearestTile, sheet, stand, tf8Round, untilLetGo } from './helpers-tf8';
import { holding } from './helpers-tf14';
import { BIT_HOLD } from '../src/shared/messages';

test.afterEach(closeContexts);

/**
 * A finger on `p`'s screen: down on the middle of `sel`, up wherever it was put down. `holdBit` is the
 * `hold` bit of the last input the phone sent.
 */
async function finger(p: Phone) {
  const cdp = await p.context.newCDPSession(p.page);
  let bits = 0;
  await cdp.send('Network.enable');
  cdp.on('Network.webSocketFrameSent', ({ response }) => {
    const m = /"t":"input".*"bits":(\d+)/.exec(response.payloadData);
    if (m) bits = Number(m[1]);
  });
  const send = (type: 'touchStart' | 'touchEnd', touchPoints: { x: number; y: number }[]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  return {
    async down(sel: ReturnType<Page['locator']>) {
      const box = (await sel.boundingBox())!;
      await send('touchStart', [{ x: box.x + box.width / 2, y: box.y + box.height / 2 }]);
    },
    up: () => send('touchEnd', []),
    holdBit: () => (bits & BIT_HOLD) !== 0,
  };
}

/** A at the first stall with its merchant's back turned, no sheet over the tiles. */
async function atCounter(browser: Browser) {
  const r = await tf8Round(browser);
  const { tv, A, a } = r;
  const s = r.stalls[0]!;
  await stand(tv, a, s.x, s.y);
  await expect(sheet(A, 'dialog')).toBeVisible({ timeout: 20_000 });
  await sheet(A, 'dialog').locator('[data-pick=browsing]').click();
  await sheet(A, 'reply').locator('[data-pick=close]').click();
  await pcg(tv, 'calmMerchants', 600_000);
  const back = () => pcg<boolean>(tv, 'turnBack', s.id, true);
  await expect.poll(back, { timeout: 15_000 }).toBe(true);
  const items = async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items.length;
  const tile = (slot: string) => sheet(A, 'stall').locator(`.tile[data-slot="${slot}"]`);
  /** A fresh press on a free tile starts a hold at the host. */
  const pressWorks = async (f: Awaited<ReturnType<typeof finger>>) => {
    await expect(sheet(A, 'stall').locator('.tile.pressed')).toHaveCount(0);
    await f.down(await dearestTile(A));
    await holding(tv, a);
    await f.up();
    await untilLetGo(tv, a);
  };
  return { ...r, s, items, tile, pressWorks };
}

test('another item leaves the counter while A holds a tile: letting go ends the grab', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, b, s, items, tile, pressWorks } = await atCounter(browser);
  const free = sheet(A, 'stall').locator('.tiles.counter .tile[data-state=free]');
  const first = (await free.first().getAttribute('data-slot'))!;
  const held = tile((await free.last().getAttribute('data-slot'))!);
  const f = await finger(A);
  await pcg(tv, 'setTimeScale', 0.2); // the grab outlasts the beat on a slow machine
  await f.down(held);
  await holding(tv, a);
  expect(await pcg(tv, 'takeSlot', s.id, Number(first))).not.toBeNull();
  await pcg(tv, 'place', b, s.x + 1.2, s.y, -Math.PI / 2); // B steps up: the host sends the view again
  await expect(tile(first)).toHaveCount(0);
  await expect(held).toHaveClass(/pressed/); // still held: the change alone ends nothing
  await f.up();
  await untilLetGo(tv, a);
  expect(await items()).toBe(0);
  await pressWorks(f);
  expect(await items()).toBe(0);
  expect(host.errors).toEqual([]);
});

test('a sheet opens over the held tile: letting go ends the grab', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, items } = await atCounter(browser);
  const held = await dearestTile(A);
  const f = await finger(A);
  await pcg(tv, 'setTimeScale', 0.2);
  await f.down(held);
  await holding(tv, a);
  await A.page.locator('[data-role=coin-pill]').dispatchEvent('click');
  await expect(sheet(A, 'pack')).toBeVisible();
  await f.up();
  await untilLetGo(tv, a);
  expect(await items()).toBe(0);
  expect(host.errors).toEqual([]);
});

test('the held tile itself goes (its grab completes): lifting the thumb after frees the next press', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, items, tile, pressWorks } = await atCounter(browser);
  const slot = (await (await dearestTile(A)).getAttribute('data-slot'))!;
  const f = await finger(A);
  await f.down(tile(slot));
  await expect.poll(items, { timeout: 8000 }).toBe(1);
  await expect(tile(slot)).toHaveCount(0); // sold out from under the thumb
  await f.up();
  await expect.poll(f.holdBit).toBe(false);
  await pcg(tv, 'setTimeScale', 0.2);
  await pressWorks(f);
  expect(host.errors).toEqual([]);
});

test('PICKPOCKET loses its action under the thumb: lifting it frees the next press', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, b } = await tf8Round(browser);
  const main = A.page.locator('[data-role=main]');
  const behindB = async () => {
    const { main: action } = await pcg<{ main: string | null }>(tv, 'mainContext', a);
    if (action === 'pickpocket') return action;
    await pcg(tv, 'shoo', 20, 14, 4);
    await pcg(tv, 'place', b, 20, 14, 0);
    await pcg(tv, 'place', a, 19.2, 14, 0);
    return action;
  };
  await expect.poll(behindB, { intervals: [100] }).toBe('pickpocket');
  await expect(main).toHaveAttribute('data-main', 'pickpocket');
  const f = await finger(A);
  await f.down(main);
  await holding(tv, a);
  await pcg(tv, 'place', b, 30, 14, 0); // out of reach: the hold ends, the button goes blank
  await pcg(tv, 'shoo', 20, 14, 4);
  await expect(main).toHaveAttribute('data-main', 'none');
  await f.up();
  await expect(main).not.toHaveClass(/pressed/);
  await expect.poll(behindB, { intervals: [100] }).toBe('pickpocket');
  await expect(main).toHaveAttribute('data-main', 'pickpocket');
  await f.down(main);
  await holding(tv, a);
  await f.up();
  expect(host.errors).toEqual([]);
});
