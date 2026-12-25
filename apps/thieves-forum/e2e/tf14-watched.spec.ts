// No pickpocket starts while seen (TF14-fix-4; SPEC §6.8, §6.17, §11 #49, E2/E3): B faces A in reach, so
// the host calls the button watched; A's press does nothing, even after B turns away with A's thumb
// still down; a new press at B's back starts. Nothing on the TV names either (SPEC §6.11).
// TF14-fix-5 (SPEC §6.6): the same at a counter whose real merchant faces the thief: GRAB greyed with the
// banner, a raced press does nothing at all, and once he turns away a fresh press completes the grab.
import { closeContexts, expect, pcg, test, type Phone } from './helpers';
import {
  charOf,
  hideWatched,
  holding,
  lastSeq,
  names,
  pressMain,
  startMatch,
  tvLog,
} from './helpers-tf14';
import { dearestTile, press, sheet, stand, tf8Round } from './helpers-tf8';

test.afterEach(closeContexts);

/** A clear spot in the upper lane. */
const SPOT = { x: 20, y: 14 };

test('a pickpocket can’t start on someone facing you, and the press is spent', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, phones, ids } = await startMatch(browser, ['Aulus', 'Brutus']);
  const [A] = phones as [Phone];
  const [a, b] = ids as [string, string];
  const aId = (await charOf(tv, a)).id;
  const bId = (await charOf(tv, b)).id;
  await pcg(tv, 'shoo', SPOT.x, SPOT.y, 4);
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, Math.PI);
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  const mark = await lastSeq(tv);
  const context = () => pcg(tv, 'mainContext', a);
  await expect.poll(context).toEqual({ main: 'pickpocket', watched: true });

  const box = (await A.page.locator('[data-role=main]').boundingBox())!;
  await A.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await A.page.mouse.down();
  await tv.waitForTimeout(500);
  expect((await charOf(tv, a)).activity).toBe('free');
  // B turns away: the button goes live, the spent press doesn't start by itself.
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, 0);
  await expect.poll(context).toEqual({ main: 'pickpocket', watched: false });
  await tv.waitForTimeout(500);
  expect((await charOf(tv, a)).activity).toBe('free');
  await A.page.mouse.up();
  await tv.waitForTimeout(200); // the release reaches the host before the next press

  await pressMain(A, 'pickpocket');
  await holding(tv, a);
  await A.page.mouse.up();
  const during = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(during.filter((e) => names(e, aId) || names(e, bId))).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('a grab can’t start while the merchant faces you; it can once he turns away', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await tf8Round(browser);
  await pcg(tv, 'brokeShoppers'); // a sale would move the tiles under A's press
  const s = stalls[0]!;
  const aId = (await charOf(tv, a)).id;
  await stand(tv, a, s.x, s.y);
  // He comes over first: pick "Just browsing" and close his reply, so no sheet covers the tiles.
  await expect(sheet(A, 'dialog')).toBeVisible({ timeout: 20_000 });
  await sheet(A, 'dialog').locator('[data-pick=browsing]').click();
  await sheet(A, 'reply').locator('[data-pick=close]').click();
  await expect(sheet(A, 'reply')).toHaveCount(0);
  await pcg(tv, 'calmMerchants', 600_000);
  const sees = () => pcg<boolean>(tv, 'seesThief', s.id, a);
  const turnAway = async () => {
    await pcg(tv, 'faceCounter', s.id, false);
    const back = () => pcg<boolean>(tv, 'turnBack', s.id, true);
    await expect.poll(back, { timeout: 15_000 }).toBe(true);
    expect(await sees()).toBe(false);
  };
  const face = async () => {
    await pcg(tv, 'turnBack', s.id, false);
    await pcg(tv, 'faceCounter', s.id);
    await expect.poll(sees, { timeout: 15_000 }).toBe(true);
  };
  const tiles = sheet(A, 'stall').locator('.tiles.counter .tile[data-state=free]');
  const greyed = tiles.and(A.page.locator('[aria-disabled=true]'));
  const banner = sheet(A, 'stall').locator('.watch-banner');

  // ---- He faces A: every free counter tile greyed, with the banner ----
  await face();
  await expect(banner).toHaveText('The merchant is watching');
  await expect(tiles.first()).toBeVisible();
  await expect(greyed).toHaveCount(await tiles.count());
  await A.page.screenshot({ path: 'e2e/__screens__/tf14-fix-5-merchant-watching.png' });
  await turnAway();
  await expect(banner).toHaveText('');
  await expect(greyed).toHaveCount(0);

  // ---- A raced press: he faces A, A's phone hasn't heard ----
  // "Just browsing" left him suspicious for 20 s: let that run out first, so it can't end between the
  // two traces compared below.
  const trace = () => pcg<{ holds: number; suspicion: unknown[] }>(tv, 'stealTrace', s.id, a);
  await pcg(tv, 'setTimeScale', 4);
  await expect.poll(async () => (await trace()).suspicion, { timeout: 15_000 }).toEqual([]);
  await pcg(tv, 'setTimeScale', 1);
  await hideWatched(A, true);
  await face();
  await expect(greyed).toHaveCount(0);
  const bag = async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items.length;
  const before = await trace();
  const mark = await lastSeq(tv);
  const tile = await dearestTile(A);
  const bar = tile.locator('.hold-bar');
  await press(A, tile);
  // The refusal takes the bar away with A's thumb still down (TF14-fix-6), and it stays away.
  await expect(bar).toBeHidden();
  await tv.waitForTimeout(2500); // longer than any grab
  await expect(bar).toBeHidden();
  await expect(A.page.locator('.pcg-toast')).toHaveCount(0);
  expect(await trace()).toEqual(before);
  // He turns away with A's thumb still down: the spent press starts nothing.
  await turnAway();
  await tv.waitForTimeout(500);
  expect(await trace()).toEqual(before);
  await A.page.mouse.up();
  await expect(bar).toBeHidden();
  expect(await bag()).toBe(0);
  await hideWatched(A, false);
  await tv.waitForTimeout(200); // the release reaches the host before the next press

  // ---- A fresh press behind his back completes ----
  await expect(greyed).toHaveCount(0);
  await press(A, await dearestTile(A));
  await holding(tv, a);
  await expect.poll(bag, { timeout: 6000 }).toBe(1);
  await A.page.mouse.up();
  const log = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(log.filter((e) => names(e, aId))).toEqual([]);
  expect(host.errors).toEqual([]);
});
