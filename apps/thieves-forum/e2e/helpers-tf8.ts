// TF8-fix-2 e2e helpers (BUILD_PLAN §2: a parallel milestone's own helper file; SPEC §6.6, §6.7): a
// round with two phones and quiet guards and merchants, the stall view and dialog sheets, a tile press,
// and a merchant's state with the sim tick, read through the host's debug hooks (`?debug=1`: `merchant`
// and the `world` view; the hooks are read-only here, so restock trips are waited for, not forced).
import type { Browser, Locator, Page } from '@playwright/test';
import { expect, joinPhone, pcg, skipRules, type Phone } from './helpers';
import { openSpikeHost, phoneId } from './helpers-tf7';

export interface StallSpot {
  id: number;
  x: number;
  y: number;
}

export interface Zone {
  x0: number;
  x1: number;
  counterY: number;
  customer: { x0: number; x1: number; y: number };
}

export interface TvEv {
  e: string;
  seq: number;
  [k: string]: unknown;
}

export const sheet = (p: Phone, name: string) => p.page.locator(`[data-sheet=${name}]`);
export const tvLog = (tv: Page) => pcg<TvEv[]>(tv, 'tvLog');
export const lastSeq = async (tv: Page) => Math.max(0, ...(await tvLog(tv)).map((e) => e.seq));

/** Two phones in a running round, guards parked, merchants' glances quiet. */
export async function tf8Round(browser: Browser) {
  const host = await openSpikeHost(browser, '?debug=1&timeScale=2');
  const tv = host.page;
  const A = await joinPhone(browser, host.code, 'Aulus');
  const B = await joinPhone(browser, host.code, 'Brutus');
  const lobby = (p: Phone) => p.page.locator('[data-screen=lobby]');
  for (const p of [A, B]) await lobby(p).locator('[data-action=ready]').click();
  await expect(lobby(A).locator('[data-action=start]')).toBeEnabled();
  await lobby(A).locator('[data-action=start]').click();
  await skipRules(A.page);
  await expect.poll(() => pcg(tv, 'matchPhase'), { timeout: 15_000 }).toBe('play');
  for (const p of [A, B]) await expect(p.page.locator('[data-screen=play]')).toBeVisible();
  await pcg(tv, 'setTimeScale', 1);
  await expect.poll(async () => (await pcg<unknown[]>(tv, 'guards')).length).toBeGreaterThan(0);
  await pcg(tv, 'parkGuards');
  await pcg(tv, 'calmMerchants', 600_000);
  const stalls = await pcg<StallSpot[]>(tv, 'stalls');
  const [a, b] = await Promise.all([A, B].map(phoneId));
  return { host, tv, A, B, a: a!, b: b!, stalls };
}

/** Stands `player` at (x, y), facing the counter, with a clear spot around it. */
export async function stand(tv: Page, player: string, x: number, y: number) {
  await pcg(tv, 'shoo', x, y, 2.5);
  await pcg(tv, 'place', player, x, y, -Math.PI / 2);
}

/** The slowest free counter tile (the dearest), so a grab stays live a while. */
export async function dearestTile(p: Phone, row: 'counter' | 'shelf' = 'counter') {
  const tiles = sheet(p, 'stall').locator(`.tiles.${row} .tile[data-state=free]`);
  await expect(tiles.first()).toBeVisible();
  const prices = (await tiles.locator('.price').allTextContents()).map((t) =>
    Number(t.replace(/\D/g, '')),
  );
  return tiles.nth(prices.indexOf(Math.max(...prices)));
}

/** Presses a tile (mouse down) and holds it; the caller releases with `p.page.mouse.up()`. */
export async function press(p: Phone, tile: Locator) {
  const box = (await tile.boundingBox())!;
  await p.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.page.mouse.down();
}

export interface MerchantNow {
  tick: number;
  x: number;
  y: number;
  spot: string;
  task: string;
}

type Hooks = {
  __pcg: {
    world(): { tick: number } | null;
    merchant(stall: number): { task: string; spot: string; x: number; y: number } | null;
  };
};

/** The stall's merchant now, with the sim tick (one page call, so the two agree). */
export const merchantNow = (tv: Page, stall: number) =>
  tv.evaluate((s) => {
    const api = (window as unknown as Hooks).__pcg;
    const m = api.merchant(s)!;
    return {
      tick: api.world()!.tick,
      x: m.x,
      y: m.y,
      spot: m.spot,
      task: m.task,
    } satisfies MerchantNow;
  }, stall);

/**
 * TF8-fix-6: `StallView.watched` of every stall view the phone receives from now on (SPEC §6.17, §11
 * #49), read off its WebSocket (a CDP session sees the frames of a socket already open).
 */
export async function watchedLog(p: Phone): Promise<boolean[]> {
  const out: boolean[] = [];
  const cdp = await p.context.newCDPSession(p.page);
  cdp.on('Network.webSocketFrameReceived', ({ response }) => {
    const view = /"t":"stallView","view":\{.*/.exec(response.payloadData);
    if (view) out.push(view[0].includes('"watched":true'));
  });
  await cdp.send('Network.enable');
  return out;
}

/** TF8-fix-6: waits until the host is timing `player`'s hold (so what follows happens mid-hold). */
export const untilHolding = (tv: Page, player: string) =>
  expect
    .poll(async () => (await pcg<{ activity: string }>(tv, 'character', player)).activity, {
      timeout: 5000,
      intervals: [16],
    })
    .toBe('holding');

/** TF14-fix-9: waits until the host has ended `player`'s hold (the release has arrived). */
export const untilLetGo = (tv: Page, player: string) =>
  expect
    .poll(async () => (await pcg<{ activity: string }>(tv, 'character', player)).activity, {
      timeout: 5000,
      intervals: [16],
    })
    .not.toBe('holding');
