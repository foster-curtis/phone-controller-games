// TF14 e2e helpers (BUILD_PLAN §2: a parallel milestone's own helper file): start a match with N phones,
// hold the main button, read the TV event log, and tap a suspect in the phone's tip-off snapshot at a
// snapshot pixel. Host hooks are `window.__pcg` (debugHooks/slice.ts, debugHooks/tf14.ts).
import type { Browser, Page } from '@playwright/test';
import { expect, joinPhone, pcg, skipRules, type Phone } from './helpers';
import { openSpikeHost, phoneId, type SpikeHost } from './helpers-tf7';

export interface TvEv {
  e: string;
  seq: number;
  [k: string]: unknown;
}

/** Whether a TV event names this entity (its entity fields; `stall` and `coin` are other ids). */
const ENTITY_KEYS = ['by', 'at', 'thief', 'to', 'character', 'guard', 'merchant'];
export const names = (e: TvEv, id: number) => ENTITY_KEYS.some((k) => e[k] === id);

export const tvLog = (tv: Page) => pcg<TvEv[]>(tv, 'tvLog');
export const lastSeq = async (tv: Page) => Math.max(0, ...(await tvLog(tv)).map((e) => e.seq));

export async function logHas(tv: Page, pred: (e: TvEv) => boolean, timeout = 15_000) {
  try {
    await expect
      .poll(async () => (await tvLog(tv)).some(pred), { timeout, intervals: [20] })
      .toBe(true);
  } catch (err) {
    console.log('tv log tail:', JSON.stringify((await tvLog(tv)).slice(-12)));
    throw err;
  }
}

export interface Match {
  host: SpikeHost;
  tv: Page;
  phones: Phone[];
  ids: string[];
}

/** TV with `?debug=1`, `names.length` phones ready, Start, and the round in `play`. */
export async function startMatch(browser: Browser, names: string[]): Promise<Match> {
  const host = await openSpikeHost(browser, '?debug=1&timeScale=2');
  const tv = host.page;
  const phones: Phone[] = [];
  for (const n of names) phones.push(await joinPhone(browser, host.code, n));
  const lobby = (p: Phone) => p.page.locator('[data-screen=lobby]');
  for (const p of phones) await lobby(p).locator('[data-action=ready]').click();
  const start = lobby(phones[0]!).locator('[data-action=start]');
  await expect(start).toBeEnabled();
  await start.click();
  await skipRules(phones[0]!.page); // first Start: How to play (SPEC §6.19, TF12-fix-2)
  await expect.poll(() => pcg(tv, 'matchPhase'), { timeout: 20_000 }).toBe('play');
  for (const p of phones) await expect(p.page.locator('[data-screen=play]')).toBeVisible();
  const ids = await Promise.all(phones.map(phoneId));
  await pcg(tv, 'setTimeScale', 1);
  await expect.poll(async () => (await pcg<unknown[]>(tv, 'guards')).length).toBeGreaterThan(0);
  await pcg(tv, 'parkGuards');
  await pcg(tv, 'calmMerchants', 600_000);
  return { host, tv, phones, ids };
}

export const charOf = async (tv: Page, player: string) =>
  (await pcg<{ id: number; x: number; y: number; activity: string }>(tv, 'character', player))!;

/** Presses the main button (mouse down) once it reads `action`. */
export async function pressMain(p: Phone, action: string) {
  const main = p.page.locator('[data-role=main]');
  await expect(main).toHaveAttribute('data-main', action);
  const box = (await main.boundingBox())!;
  await p.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.page.mouse.down();
}

/** Waits until the host has a live hold for this phone. */
export const holding = (tv: Page, player: string, timeout = 5000) =>
  expect
    .poll(async () => (await charOf(tv, player)).activity, { intervals: [10], timeout })
    .toBe('holding');

/** Taps the phone's tip snapshot at snapshot pixel (px, py), through the image's contain fit. */
export async function tapSnapshot(p: Phone, px: number, py: number, w: number, h: number) {
  const stage = p.page.locator('[data-sheet=tip] [data-role=stage]');
  const r = (await stage.boundingBox())!;
  const scale = Math.min(r.width / w, r.height / h);
  const ox = (r.width - w * scale) / 2;
  const oy = (r.height - h * scale) / 2;
  await p.page.mouse.click(r.x + ox + px * scale, r.y + oy + py * scale);
}
