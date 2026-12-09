// Merchant C4 redesign on real phones and the TV (BUILD_PLAN TF8-fix-2; SPEC §6.6, §6.7, §11 #39, #43;
// user C4 notes): (D1) a grab the merchant sees (the customer he is serving, or in his front arc) is
// caught at once, no glance: THIEF! and the guard alert; (D2) while he serves another customer, a player
// beside them grabs from the counter and sees the back shelf open, the served one doesn't; (D13) Ask
// about gives the asker one safe counter grab while he fetches; a restock trip walks out round the
// counter end and behind the stall for at most 4 s, and no trip out (restock, NPC call, commotion) ever
// goes through the counter. Host debug hooks: debugHooks/slice.ts, debugHooks/merchants.ts and the
// `world` view's tick (helpers-tf8.ts). The commotion chance itself is a unit test (c4.test.ts): the
// hooks can't stage a THIEF! shout.
import { closeContexts, expect, pcg, test } from './helpers';
import {
  dearestTile,
  lastSeq,
  merchantNow,
  press,
  sheet,
  stand,
  tf8Round,
  tvLog,
  type MerchantNow,
  type Zone,
} from './helpers-tf8';

test.afterEach(closeContexts);

/**
 * He never walks through the counter (SPEC §6.6): no sample stands inside it (within a tile behind its
 * front edge, between its ends), and no two samples a few steps apart straddle its front edge inside
 * it. Samples further apart aren't judged: a straight line between them cuts the corner where he turns
 * round the counter end (TF8-fix-3; every step is checked headless in c4.test.ts).
 */
function neverThroughCounter(z: Zone, path: readonly MerchantNow[]) {
  const inside = (x: number) => x > z.customer.x0 && x < z.customer.x1;
  for (const p of path) {
    const inCounter = inside(p.x) && p.y > z.counterY - 1 && p.y < z.counterY;
    expect(inCounter, `inside the counter at ${p.x}, ${p.y}`).toBe(false);
  }
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!];
    if (b.tick - a.tick > 6) continue;
    if ((a.y - z.counterY) * (b.y - z.counterY) > 0 || a.y === b.y) continue;
    const x = a.x + ((b.x - a.x) * (z.counterY - a.y)) / (b.y - a.y);
    expect(inside(x), `crossed at x ${x}`).toBe(false);
  }
}

test('(D1) a grab at his counter, in his front arc, is caught at once: no glance, THIEF!', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await tf8Round(browser);
  const s = stalls[0]!;
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;
  const mId = (await pcg<{ id: number }>(tv, 'merchant', s.id)).id;
  await stand(tv, a, s.x, s.y);
  // He comes over to A: "Just browsing", and his reply is closed; he stays facing A.
  await expect(sheet(A, 'dialog')).toBeVisible({ timeout: 20_000 });
  await sheet(A, 'dialog').locator('[data-pick=browsing]').click();
  await sheet(A, 'reply').locator('[data-pick=close]').click();
  await expect(sheet(A, 'reply')).toHaveCount(0);
  await pcg(tv, 'calmMerchants', 600_000);
  const mark = await lastSeq(tv);
  const caught = async () =>
    (await tvLog(tv)).some((e) => e.seq > mark && e.e === 'shout' && e.at === aId);
  const bag = async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items;
  // Press while he faces his counter (not on a shelf check or refill, his back turned). A stall-view
  // refresh mid-press can drop a press under load (tf12-slice), so press again.
  let before = await bag();
  // TF12-fix-3: `wait` and `callOut` face the counter too, and an idle-cycle task can start between
  // the poll and the press, so up to 5 tries (the full-suite run was flaky with 3 and no `wait`).
  for (let i = 0; i < 5 && !(await caught()); i++) {
    await expect
      .poll(async () => (await merchantNow(tv, s.id)).task, { timeout: 30_000 })
      .toMatch(/^(idle|serve|nod|wait|callOut)$/);
    before = await bag();
    await press(A, await dearestTile(A));
    await expect
      .poll(caught, { timeout: 3000, intervals: [20] })
      .toBe(true)
      .catch(() => A.page.mouse.up());
  }
  await expect.poll(caught).toBe(true);
  await A.page.mouse.up();
  const log = (await tvLog(tv)).filter((e) => e.seq > mark);
  const shout = log.find((e) => e.e === 'shout' && e.at === aId)!;
  expect(shout.by).toBe(mId);
  // No wind-up and no look before the shout: caught by sight, not by a glance.
  expect(log.filter((e) => e.by === mId && /^glance/.test(e.e) && e.seq < shout.seq)).toEqual([]);
  expect((await pcg<{ items: string[] }>(tv, 'bag', a)).items).toEqual(before);
  await tv.screenshot({ path: 'e2e/__screens__/tf8-fix-2-sight-catch-tv.png' });
  expect(host.errors).toEqual([]);
});

test('(D13) Ask about: the asker’s counter grab while he fetches is safe', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await tf8Round(browser);
  const s = stalls[0]!;
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;
  await stand(tv, a, s.x, s.y);
  await expect(sheet(A, 'dialog')).toBeVisible({ timeout: 20_000 });
  await sheet(A, 'dialog').locator('[data-pick=ask]').click();
  const ask = sheet(A, 'dialog').locator('button[data-slot]');
  await expect(ask.first()).toBeVisible();
  const mark = await lastSeq(tv);
  await ask.first().click();
  await expect(sheet(A, 'dialog')).toHaveCount(0);
  await expect.poll(async () => (await merchantNow(tv, s.id)).task).toBe('fetch');
  // His back is turned: A holds GRAB on a counter tile until it's in the bag.
  await press(A, await dearestTile(A));
  await expect
    .poll(async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items.length, {
      timeout: 10_000,
    })
    .toBe(1);
  await A.page.mouse.up();
  const log = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(log.filter((e) => e.e === 'shout' || e.e === 'caught')).toEqual([]);
  expect(log.filter((e) => e.at === aId || e.thief === aId)).toEqual([]);
  // He comes back to show the item (about 3 s after the ask).
  await expect
    .poll(async () => (await merchantNow(tv, s.id)).task, { timeout: 10_000 })
    .toMatch(/^(show|fetch|idle|serve|nod)$/);
  expect(host.errors).toEqual([]);
});

test('(D2) while he serves B, A grabs beside B; the back shelf opens for A, not for B', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, B, a, b, stalls } = await tf8Round(browser);
  const s = stalls[0]!;
  const z = await pcg<Zone>(tv, 'stallZone', s.id);
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;
  await stand(tv, b, s.x, s.y);
  await expect(sheet(B, 'dialog')).toBeVisible({ timeout: 20_000 });
  const ax = Math.min(s.x + 1.2, z.customer.x1);
  await pcg(tv, 'place', a, ax, z.customer.y, -Math.PI / 2);
  await expect(sheet(A, 'stall')).toBeVisible();
  // The shelf row: open for A (he serves someone else), still out of reach for B (his customer).
  await expect(
    sheet(A, 'stall').locator('.tiles.shelf .tile[data-state=free]').first(),
  ).toBeVisible();
  await expect(sheet(B, 'stall').locator('.tiles.shelf .tile[data-state=free]')).toHaveCount(0);
  await A.page.screenshot({ path: 'e2e/__screens__/tf8-fix-2-serving-another.png' });
  const mark = await lastSeq(tv);
  await press(A, await dearestTile(A));
  await expect
    .poll(async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items.length, {
      timeout: 6000,
    })
    .toBe(1);
  await A.page.mouse.up();
  expect(await sheet(B, 'dialog').isVisible()).toBe(true); // still serving B throughout
  const log = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(log.filter((e) => e.e === 'shout' && e.at === aId)).toEqual([]);
  expect(host.errors).toEqual([]);
});

test('(D13) restock trip: out round the counter end and behind the stall, back within 4 s', async ({
  browser,
}) => {
  test.setTimeout(180_000);
  const { host, tv, stalls } = await tf8Round(browser);
  const s = stalls[0]!;
  const z = await pcg<Zone>(tv, 'stallZone', s.id);
  const cx = (z.customer.x0 + z.customer.x1) / 2;
  const scale = 3;
  await pcg(tv, 'setTimeScale', scale);
  // His first trip is due 45 to 75 s (sim) into the round, once nobody is at his counter. Every trip
  // out before it (an NPC calling him over, a commotion) is checked too: none crosses the counter.
  let restock: MerchantNow[] | null = null;
  let trip: MerchantNow[] = [];
  let prev = await merchantNow(tv, s.id);
  let shooAt = 0;
  const end = Date.now() + 120_000;
  while (!restock && Date.now() < end) {
    if (Date.now() > shooAt) {
      await pcg(tv, 'shoo', cx, z.customer.y, 4);
      shooAt = Date.now() + 500;
    }
    const now = await merchantNow(tv, s.id);
    if (now.task === 'away') {
      if (trip.length === 0) trip.push(prev);
      trip.push(now);
    } else if (trip.length > 0) {
      trip.push(now);
      neverThroughCounter(z, trip);
      if (trip.every((p) => p.y <= z.counterY)) restock = trip;
      trip = [];
    }
    prev = now;
  }
  await pcg(tv, 'setTimeScale', 1);
  expect(restock, 'a restock trip in time').not.toBeNull();
  // Out of the space behind his counter (the shelf open to all) for at most 4 s.
  const out = restock!.filter((p) => p.spot === 'away').map((p) => p.tick);
  expect(out.length).toBeGreaterThan(0);
  expect(Math.max(...out) - Math.min(...out)).toBeLessThanOrEqual(Math.round(4000 / (1000 / 60)));
  // Round the counter end: the walk passes beyond one end of the counter.
  expect(restock!.some((p) => p.x <= z.customer.x0 || p.x >= z.customer.x1)).toBe(true);
  await tv.screenshot({ path: 'e2e/__screens__/tf8-fix-2-restock-tv.png' });
  expect(host.errors).toEqual([]);
});
