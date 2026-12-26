// Merchant C4 redesign on real phones and the TV (BUILD_PLAN TF8-fix-2; SPEC §6.6, §6.7, §11 #39, #43;
// user C4 notes): (D1) a running grab the merchant turns to is caught as he turns, with no look: THIEF! and
// the guard alert (TF8-fix-6, §11 #49: it starts behind his back, none starts while he sees it); (F1,
// TF8-fix-7, §11 #51) he warns first: held through the warning it is caught, let go it isn't; and (E3) the
// phone's stall view is told when he starts and stops watching (debugHooks/tf8fix6.ts); (D2) while he
// serves another customer, a player beside them grabs from the counter and sees the back shelf open, the
// served one doesn't; (C4b-3, TF8-fix-4, §11 #47) Ask about has no safe grab: a quick grab while he
// fetches is kept, one still running when he turns back is caught; (D13) a restock trip walks out round
// the counter end and behind the stall for at most 4 s, and no trip out (restock, NPC call, commotion)
// ever goes through the counter. Host debug hooks: debugHooks/slice.ts, debugHooks/merchants.ts and the
// `world` view's tick (helpers-tf8.ts). The commotion chance and the serving and away glance intervals
// (C4b-1, C4b-2) are unit tests (c4.test.ts, c4b.test.ts): the hooks can't stage a THIEF! shout, and the
// e2e round keeps glances quiet.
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
  untilHolding,
  untilLetGo,
  watchedLog,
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

test('(D1, F1, E3) a grab held through his warning is caught as he turns, one let go is not; the phone is told he is watching', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await tf8Round(browser);
  await pcg(tv, 'brokeShoppers'); // a sale would move the tiles under A's press
  const s = stalls[0]!;
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;
  const mId = (await pcg<{ id: number }>(tv, 'merchant', s.id)).id;
  const watched = await watchedLog(A);
  await stand(tv, a, s.x, s.y);
  // He comes over to A first: "Just browsing", and his reply is closed, so no sheet covers the tiles.
  await expect(sheet(A, 'dialog')).toBeVisible({ timeout: 20_000 });
  await sheet(A, 'dialog').locator('[data-pick=browsing]').click();
  await sheet(A, 'reply').locator('[data-pick=close]').click();
  await expect(sheet(A, 'reply')).toHaveCount(0);
  await pcg(tv, 'calmMerchants', 600_000);
  const sees = () => pcg<boolean>(tv, 'seesThief', s.id, a);
  // Facing his counter he sees A, and the stall view says so (E3); his back turned, it clears.
  await pcg(tv, 'faceCounter', s.id);
  await expect.poll(sees).toBe(true);
  await expect.poll(() => watched.at(-1), { timeout: 2000 }).toBe(true);
  await pcg(tv, 'faceCounter', s.id, false);
  await expect.poll(() => pcg<boolean>(tv, 'turnBack', s.id, true), { timeout: 15_000 }).toBe(true);
  expect(await sees()).toBe(false);
  await expect.poll(() => watched.at(-1), { timeout: 2000 }).toBe(false);
  // A grab starts unseen; on that step he is done at the shelf (`turnOnHold`), so he warns, then turns.
  const bag = async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items;
  const before = await bag();
  type Warning = { ticks: number; facing: number } | null;
  const warning = () => pcg<Warning>(tv, 'turnWarning', s.id);
  const glances = async (from: number) =>
    (await tvLog(tv)).filter((e) => e.seq > from && e.by === mId && /^glance/.test(e.e));
  const shoutsAt = async (from: number) =>
    (await tvLog(tv)).filter((e) => e.seq > from && e.e === 'shout' && e.at === aId);
  // Let go during the warning: he turns, sees A, and there is nothing to catch.
  // Slow motion until the release has reached the host, so it lands inside the warning (1.2 s of game
  // time) on a slow machine too.
  let mark = await lastSeq(tv);
  await pcg(tv, 'setTimeScale', 0.2);
  await pcg(tv, 'turnOnHold', s.id, a);
  await press(A, await dearestTile(A));
  let told: Warning = null;
  const warned = () =>
    expect
      .poll(async () => (told = await warning()), { timeout: 5000, intervals: [16] })
      .not.toBeNull();
  await warned();
  await A.page.mouse.up();
  expect(told!.facing).toBeCloseTo(-Math.PI / 2, 3); // his body was still turned away
  await untilLetGo(tv, a);
  await pcg(tv, 'setTimeScale', 1);
  await expect.poll(warning, { timeout: 5000 }).toBeNull();
  await pcg(tv, 'turnBack', s.id, false);
  await pcg(tv, 'faceCounter', s.id);
  await expect.poll(sees).toBe(true);
  expect(await shoutsAt(mark)).toEqual([]);
  expect(await bag()).toEqual(before);
  await pcg(tv, 'faceCounter', s.id, false);
  // Held through it: caught as he turns.
  await expect.poll(() => pcg<boolean>(tv, 'turnBack', s.id, true), { timeout: 15_000 }).toBe(true);
  await expect.poll(sees).toBe(false);
  mark = await lastSeq(tv);
  await pcg(tv, 'turnOnHold', s.id, a);
  await press(A, await dearestTile(A));
  await warned();
  await tv.screenshot({ path: 'e2e/__screens__/tf8-fix-7-turn-warning-tv.png' });
  await expect.poll(async () => (await shoutsAt(mark)).length, { timeout: 6000 }).toBe(1);
  await A.page.mouse.up();
  const shout = (await shoutsAt(mark))[0]!;
  expect(shout.by).toBe(mId);
  // The warning is a wind-up with no look: caught by sight as he turns, not by a glance.
  const tells = (await glances(mark)).filter((e) => e.seq < shout.seq);
  expect(tells.map((e) => e.e)).toEqual(['glanceWindup']);
  expect(await bag()).toEqual(before);
  await tv.screenshot({ path: 'e2e/__screens__/tf8-fix-2-sight-catch-tv.png' });
  expect(host.errors).toEqual([]);
});

test('(C4b-3) Ask about: a quick grab while he fetches is kept; one still live when he turns back is caught', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await tf8Round(browser);
  await pcg(tv, 'brokeShoppers'); // a sale would move the tiles under A's press
  const s = stalls[0]!;
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;
  const mId = (await pcg<{ id: number }>(tv, 'merchant', s.id)).id;
  await stand(tv, a, s.x, s.y);
  await expect(sheet(A, 'dialog')).toBeVisible({ timeout: 20_000 });
  await sheet(A, 'dialog').locator('[data-pick=ask]').click();
  const ask = sheet(A, 'dialog').locator('button[data-slot]');
  await expect(ask.first()).toBeVisible();
  const mark = await lastSeq(tv);
  // He turns back a time rolled per ask in `askAboutMs` (0.9–3.4 s, §11 #49; 60 ticks a second at time
  // scale 1). On the step he starts fetching, the debug hook pushes the turn-back far off, so the quick
  // grab below fits on a slow machine; it is pinned again once the late grab runs.
  await pcg(tv, 'pinNextAsk', s.id, 1200);
  await ask.first().click();
  await expect(sheet(A, 'dialog')).toHaveCount(0);
  type Pin = { rolled: number; tick: number; until: number; warned: boolean } | null;
  let pin: Pin = null;
  await expect
    .poll(async () => (pin = await pcg<Pin>(tv, 'askPinned', s.id)), {
      timeout: 5000,
      intervals: [16],
    })
    .not.toBeNull();
  const { rolled, tick, warned } = pin!;
  expect(rolled - tick).toBeLessThanOrEqual(204); // the roll was in range (at most 3.4 s)
  expect(rolled).toBeGreaterThan(tick);
  const bag = async () => (await pcg<{ items: string[] }>(tv, 'bag', a)).items.length;
  const caught = async () =>
    (await tvLog(tv)).some((e) => e.seq > mark && e.e === 'shout' && e.at === aId);
  // His back is turned: a quick grab right away ends in the bag (no shout).
  await press(A, await dearestTile(A));
  await expect.poll(bag, { timeout: 5000 }).toBe(1);
  await A.page.mouse.up();
  expect(await caught()).toBe(false);
  // A second grab is still running when he turns back: caught (no safe grab, SPEC §6.6, §11 #47).
  // The turn-back is pinned 1.5 s off just before the press, so any grab (at least 1.5 s) outlasts it.
  const late = await dearestTile(A);
  expect(await pcg<Pin>(tv, 'pinAskTurnBack', s.id, 90)).not.toBeNull();
  await press(A, late);
  await untilHolding(tv, a);
  await expect.poll(caught, { timeout: 5000 }).toBe(true);
  await A.page.mouse.up();
  expect(await bag()).toBe(1);
  const log = (await tvLog(tv)).filter((e) => e.seq > mark);
  const shout = log.find((e) => e.e === 'shout' && e.at === aId)!;
  expect(shout.by).toBe(mId);
  // Caught by sight on the turn back: no look while he fetched, only the warning before it (§11 #51).
  const told = log.filter((e) => e.by === mId && /^glance/.test(e.e) && e.seq < shout.seq);
  // The shortest rolls start it on the fetch's first step, before the pin calls it off.
  expect(told.map((e) => e.e)).toEqual([...(warned ? ['glanceWindup'] : []), 'glanceWindup']);
  await tv.screenshot({ path: 'e2e/__screens__/tf8-fix-4-ask-turn-back-tv.png' });
  expect(host.errors).toEqual([]);
});

test('(D2) while he serves B, A grabs beside B; the back shelf opens for A, not for B', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, B, a, b, stalls } = await tf8Round(browser);
  await pcg(tv, 'brokeShoppers'); // a sale would move the tiles under A's press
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
