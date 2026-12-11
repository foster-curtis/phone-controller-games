// Merchant rework on real phones and the TV (BUILD_PLAN TF12-fix-1; SPEC §6.5, §6.6, §6.11, §6.17;
// user C2 notes): (a) walking up opens the stall view (no BROWSE), walking along the counter keeps it,
// stepping past either end or a short way "down" closes it; (b) "Just browsing" gets the merchant's
// reply on that phone alone (gone after ~4 s, or on Close), nothing on the TV or other phones;
// (c) a glance is aimed on the TV at the player at his counter (head, arm, swoosh from `plan.aim`) and
// a release during the wind-up is safe (TF12-fix-3: while he serves B at the other end, since a grab
// in his front arc is caught at once and he glances only at someone he isn't facing, SPEC §6.6, §11
// #39); (d) an emptied counter spot is refilled from back stock;
// (e) the dialog has no Leave. Host debug hooks: debugHooks/slice.ts and debugHooks/merchants.ts.
import type { Browser, Page } from '@playwright/test';
import { closeContexts, expect, joinPhone, pcg, skipRules, test, type Phone } from './helpers';
import { openSpikeHost, phoneId } from './helpers-tf7';

test.afterEach(closeContexts);

/** Ground factor of the TV projection (render/camera.ts `GROUND_FACTOR`). */
const GROUND_FACTOR = 0.6;
/** The phone's reply timer (controller/state.ts `MERCHANT_REPLY_MS`). */
const REPLY_MS = 4000;

interface StallSpot {
  id: number;
  x: number;
  y: number;
}
interface Zone {
  x0: number;
  x1: number;
  counterY: number;
  customer: { x0: number; x1: number; y: number };
  zone: { margin: number; depth: number; sideExit: number; downExit: number };
}
interface TvEv {
  e: string;
  seq: number;
  [k: string]: unknown;
}
interface Probe {
  count: number;
  stage: string;
  angle: number;
  dir: { x: number; y: number };
  head: string;
  arm: string;
  clip: string;
  toward: { x: number; y: number } | null;
}

const ENTITY_KEYS = ['by', 'at', 'thief', 'to', 'character', 'guard', 'merchant'];
const names = (e: TvEv, id: number) => ENTITY_KEYS.some((k) => e[k] === id);
const sheet = (p: Phone, name: string) => p.page.locator(`[data-sheet=${name}]`);
const tvLog = (tv: Page) => pcg<TvEv[]>(tv, 'tvLog');
const lastSeq = async (tv: Page) => Math.max(0, ...(await tvLog(tv)).map((e) => e.seq));

/** Two phones in a running round, guards off duty, merchants quiet, NPCs kept off the stall. */
async function round(browser: Browser) {
  const host = await openSpikeHost(browser, '?debug=1&timeScale=2');
  const tv = host.page;
  const A = await joinPhone(browser, host.code, 'Aulus');
  const B = await joinPhone(browser, host.code, 'Brutus');
  const lobby = (p: Phone) => p.page.locator('[data-screen=lobby]');
  for (const p of [A, B]) await lobby(p).locator('[data-action=ready]').click();
  await expect(lobby(A).locator('[data-action=start]')).toBeEnabled();
  await lobby(A).locator('[data-action=start]').click();
  await skipRules(A.page); // first Start: How to play (SPEC §6.19)
  await expect.poll(() => pcg(tv, 'matchPhase'), { timeout: 15_000 }).toBe('play');
  for (const p of [A, B]) await expect(p.page.locator('[data-screen=play]')).toBeVisible();
  await pcg(tv, 'setTimeScale', 1);
  await expect.poll(async () => (await pcg<unknown[]>(tv, 'guards')).length).toBeGreaterThan(0);
  await pcg(tv, 'parkGuards');
  await pcg(tv, 'calmMerchants', 600_000);
  const stalls = await pcg<StallSpot[]>(tv, 'stalls');
  expect(stalls.length).toBeGreaterThanOrEqual(2);
  const [a, b] = await Promise.all([A, B].map(phoneId));
  return { host, tv, A, B, a: a!, b: b!, stalls };
}

/** Stands `player` at (x, y) with a clear spot around it. */
async function stand(tv: Page, player: string, x: number, y: number) {
  await pcg(tv, 'shoo', x, y, 2);
  await pcg(tv, 'place', player, x, y, -Math.PI / 2);
}

/** Waits for the merchant's dialog on this phone (he walks over to a browsing customer). */
async function dialogOpens(p: Phone) {
  await expect(sheet(p, 'dialog')).toBeVisible({ timeout: 20_000 });
}

test('(a) walking up opens the stall view; along the counter keeps it; past an end or down closes it', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await round(browser);
  const s = stalls[0]!;
  const z = await pcg<Zone>(tv, 'stallZone', s.id);
  const view = sheet(A, 'stall');
  const browsing = () => pcg<number | null>(tv, 'browsing', a);

  // No BROWSE button: the stall view opens as A arrives.
  await expect(A.page.locator('[data-role=main]')).not.toHaveAttribute('data-main', 'browse');
  await stand(tv, a, s.x, s.y);
  await expect(view).toBeVisible();
  await expect(view).toHaveAttribute('data-stall', String(s.id));
  expect(await browsing()).toBe(s.id);

  // Along the counter, end to end: the view stays open on this stall. (Just past an end, a
  // neighbouring open stall's zone may take over: SPEC §6.6 walking on to the next stall.)
  for (const x of [z.x0 + 0.05, (z.x0 + z.x1) / 2, z.x1 - 0.05]) {
    await pcg(tv, 'place', a, x, z.customer.y);
    await A.page.waitForTimeout(250);
    expect(await browsing()).toBe(s.id);
    await expect(view).toHaveAttribute('data-stall', String(s.id));
  }

  // One body width past the end: this stall's view closes (a neighbour's may open instead).
  await pcg(tv, 'place', a, z.x1 + z.zone.sideExit + 0.2, z.customer.y);
  await expect.poll(browsing).not.toBe(s.id);
  await expect(A.page.locator(`[data-sheet=stall][data-stall="${s.id}"]`)).toHaveCount(0);

  // Back at the counter, then a short step straight "down", away from it: closed.
  await stand(tv, a, s.x, s.y);
  await expect(view).toHaveAttribute('data-stall', String(s.id));
  await pcg(tv, 'place', a, s.x, z.counterY + z.zone.depth + z.zone.downExit + 0.2);
  await expect.poll(browsing).toBeNull();
  await expect(view).toHaveCount(0);
  await A.page.screenshot({ path: 'e2e/__screens__/tf12-fix-1-closed.png' });
  expect(host.errors).toEqual([]);
});

test('(b, e) Just browsing: the reply shows on that phone only, ~4 s or Close; no Leave', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, B, a, b, stalls } = await round(browser);
  const [s1, s2] = [stalls[0]!, stalls.at(-1)!];
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;

  await stand(tv, a, s1.x, s1.y);
  await dialogOpens(A);
  // (e) No Leave in the dialog: walking away ends it.
  await expect(sheet(A, 'dialog').locator('[data-pick=leave]')).toHaveCount(0);
  await expect(sheet(A, 'dialog')).not.toContainText('Leave');
  await expect(sheet(A, 'dialog').locator('[data-pick=browsing]')).toBeVisible();
  await A.page.screenshot({ path: 'e2e/__screens__/tf12-fix-1-dialog.png' });

  const mark = await lastSeq(tv);
  await sheet(A, 'dialog').locator('[data-pick=browsing]').click();
  const reply = sheet(A, 'reply');
  await expect(reply).toBeVisible();
  const shownAt = Date.now();
  const line = (await reply.locator('[data-role=reply]').textContent())!.trim();
  expect(line.length).toBeGreaterThan(5);
  await expect(sheet(A, 'dialog')).toHaveCount(0);
  await A.page.screenshot({ path: 'e2e/__screens__/tf12-fix-1-reply.png' });
  // Nobody else: B's phone shows no reply; the TV shows neither the line nor anything naming A.
  await expect(sheet(B, 'reply')).toHaveCount(0);
  expect(await tv.locator('body').innerText()).not.toContain(line);
  const after = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(after.filter((e) => names(e, aId))).toEqual([]);
  expect(JSON.stringify(after)).not.toContain(line);
  // It closes by itself after about 4 s.
  await expect(reply).toHaveCount(0, { timeout: REPLY_MS + 2000 });
  const shownMs = Date.now() - shownAt;
  expect(shownMs).toBeGreaterThan(REPLY_MS - 800);
  expect(shownMs).toBeLessThan(REPLY_MS + 2000);

  // B at another stall: the reply closes at once on Close; A sees nothing of it.
  await pcg(tv, 'calmMerchants', 600_000);
  await stand(tv, b, s2.x, s2.y);
  await dialogOpens(B);
  await sheet(B, 'dialog').locator('[data-pick=browsing]').click();
  await expect(sheet(B, 'reply')).toBeVisible();
  await expect(sheet(A, 'reply')).toHaveCount(0);
  await sheet(B, 'reply').locator('[data-pick=close]').click();
  await expect(sheet(B, 'reply')).toHaveCount(0);
  await expect(sheet(B, 'stall')).toBeVisible(); // the stall view stays under it
  expect(host.errors).toEqual([]);
});

test('(c) the TV glance aims at the player at the counter; a release in the wind-up is safe', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, B, a, b, stalls } = await round(browser);
  const s = stalls[0]!;
  const z = await pcg<Zone>(tv, 'stallZone', s.id);
  const aId = (await pcg<{ id: number }>(tv, 'character', a)).id;
  // A near one end of the counter, so the aim has a clear side.
  const ax = z.customer.x0 + 0.2;
  await stand(tv, a, ax, z.customer.y);
  await dialogOpens(A);
  await sheet(A, 'dialog').locator('[data-pick=browsing]').click();
  await sheet(A, 'reply').locator('[data-pick=close]').click();
  await pcg(tv, 'calmMerchants', 600_000);
  await pcg(tv, 'place', a, ax, z.customer.y, -Math.PI / 2);
  // B at the other end: he walks over and serves B (dialog open), so A's grab isn't caught by sight
  // and his glance is the only watch on A (SPEC §6.6 "serving another customer"; TF12-fix-3).
  await stand(tv, b, z.customer.x1 - 0.2, z.customer.y);
  await dialogOpens(B);

  // A holds GRAB on the dearest tile, slowed down; the merchant's wind-up starts, A lets go in it.
  await pcg(tv, 'setTimeScale', 0.5);
  const tiles = sheet(A, 'stall').locator('.tiles.counter .tile[data-state=free]');
  await expect(tiles.first()).toBeVisible();
  const prices = (await tiles.locator('.price').allTextContents()).map((t) =>
    Number(t.replace(/\D/g, '')),
  );
  const tile = tiles.nth(prices.indexOf(Math.max(...prices)));
  const box = (await tile.boundingBox())!;
  const before = (await pcg<{ count: number } | null>(tv, 'glanceProbe', s.id))?.count ?? 0;
  const mark = await lastSeq(tv);
  await A.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await A.page.mouse.down();
  await expect
    .poll(async () => (await pcg<{ activity: string }>(tv, 'character', a)).activity, {
      intervals: [10],
    })
    .toBe('holding');
  expect(await pcg<boolean>(tv, 'glanceAt', s.id, a, 1400)).toBe(true);
  const m = await pcg<{ x: number; y: number; glance: string }>(tv, 'merchant', s.id);
  expect(m.glance).toBe('windup');
  await A.page.mouse.up();
  await expect
    .poll(async () => (await pcg<{ activity: string }>(tv, 'character', a)).activity)
    .not.toBe('holding');

  // The TV planned the wind-up toward A: the aim point is A's spot, the arc's angle points there.
  await expect
    .poll(async () => (await pcg<Probe | null>(tv, 'glanceProbe', s.id))?.count ?? 0)
    .toBeGreaterThan(before);
  const probe = (await pcg<Probe>(tv, 'glanceProbe', s.id))!;
  const at = await pcg<{ x: number; y: number }>(tv, 'character', a);
  expect(probe.toward).not.toBeNull();
  expect(Math.hypot(probe.toward!.x - at.x, probe.toward!.y - at.y)).toBeLessThan(0.3);
  expect(Math.hypot(probe.dir.x - (at.x - m.x), probe.dir.y - (at.y - m.y))).toBeLessThan(0.5);
  expect(probe.angle).toBeCloseTo(Math.atan2(probe.dir.y * GROUND_FACTOR, probe.dir.x), 5);
  if (Math.abs(at.x - m.x) > 0.3)
    expect(Math.sign(Math.cos(probe.angle))).toBe(Math.sign(at.x - m.x));
  expect(Math.sin(probe.angle)).toBeGreaterThan(0); // A stands in front of (below) his counter
  expect(probe.clip).toMatch(/^glanceShoulder/);
  await tv.screenshot({ path: 'e2e/__screens__/tf12-fix-1-glance-tv.png' });

  // The look comes and goes with no catch: A let go during the wind-up (SPEC §6.6).
  await expect
    .poll(async () => (await pcg<{ glance: string }>(tv, 'merchant', s.id)).glance, {
      timeout: 15_000,
    })
    .toBe('look');
  await expect
    .poll(async () => (await pcg<{ glance: string }>(tv, 'merchant', s.id)).glance, {
      timeout: 15_000,
    })
    .toBe('none');
  const log = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(log.filter((e) => e.e === 'shout' || e.e === 'caught')).toEqual([]);
  expect(log.filter((e) => names(e, aId))).toEqual([]);
  expect((await pcg<{ items: string[] }>(tv, 'bag', a)).items).toEqual([]);
  await expect(A.page.locator('.caught-banner')).toBeHidden();
  expect(host.errors).toEqual([]);
});

test('(d) an emptied counter spot is refilled from back stock', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, tv, stalls } = await round(browser);
  const s = stalls[0]!;
  type Stock = {
    slots: { slot: number; row: string; item: string | null; forward: boolean }[];
    reserve: { item: string; count: number }[];
  };
  const stock = () => pcg<Stock>(tv, 'stallStock', s.id);
  const first = await stock();
  const left = (st: Stock, item: string) => st.reserve.find((r) => r.item === item)?.count ?? 0;
  const slot = first.slots.find(
    (x) => x.row === 'counter' && !x.forward && x.item !== null && left(first, x.item) > 0,
  )!;
  expect(slot).toBeTruthy();
  const item = slot.item!;
  await pcg(tv, 'shoo', s.x, s.y, 4);
  expect(await pcg<string | null>(tv, 'takeSlot', s.id, slot.slot)).toBe(item);
  const before = left(await stock(), item);

  // He fetches one from the back shelf and carries it to the empty spot (SPEC §6.5, §6.6).
  await expect
    .poll(
      async () => {
        await pcg(tv, 'shoo', s.x, s.y, 4); // NPC customers would keep him busy serving
        return (await stock()).slots.find((x) => x.slot === slot.slot)!.item;
      },
      { timeout: 60_000, intervals: [50] },
    )
    .toBe(item);
  expect(left(await stock(), item)).toBeLessThanOrEqual(before - 1);
  expect(left(await stock(), item)).toBeGreaterThanOrEqual(before - 2);
  await tv.screenshot({ path: 'e2e/__screens__/tf12-fix-1-refill-tv.png' });
  expect(host.errors).toEqual([]);
});
