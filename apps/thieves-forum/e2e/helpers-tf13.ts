// TF13 e2e helpers (BUILD_PLAN §2: a parallel milestone's own helper file): a running round with two
// phones, guards off duty and merchants calm, standing a player somewhere, and reading a phone's bag.
// Host hooks: debugHooks/slice.ts, debugHooks/merchants.ts, debugHooks/economy.ts (`?debug=1`).
import type { Browser, Page } from '@playwright/test';
import { expect, joinPhone, pcg, skipRules, type Phone } from './helpers';
import { openSpikeHost, phoneId, type SpikeHost } from './helpers-tf7';

export interface StallSpot {
  id: number;
  shop: string;
  x: number;
  y: number;
}

export interface Round {
  host: SpikeHost;
  tv: Page;
  A: Phone;
  B: Phone;
  a: string;
  b: string;
  stalls: StallSpot[];
}

/** Two phones in a running round at `timeScale` 1, guards off duty, merchants not glancing. */
export async function economyRound(browser: Browser): Promise<Round> {
  const host = await openSpikeHost(browser, '?debug=1&timeScale=2');
  const tv = host.page;
  const A = await joinPhone(browser, host.code, 'Aulus');
  const B = await joinPhone(browser, host.code, 'Brutus');
  const lobby = (p: Phone) => p.page.locator('[data-screen=lobby]');
  for (const p of [A, B]) await lobby(p).locator('[data-action=ready]').click();
  await expect(lobby(A).locator('[data-action=start]')).toBeEnabled();
  await lobby(A).locator('[data-action=start]').click();
  await skipRules(A.page); // first Start: How to play (SPEC §6.19, TF12-fix-2)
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

/** Stands `player` at (x, y) facing `facing` (radians), with NPCs moved off the spot. */
export async function standAt(
  tv: Page,
  player: string,
  x: number,
  y: number,
  facing = -Math.PI / 2,
) {
  await pcg(tv, 'shoo', x, y, 2);
  await pcg(tv, 'place', player, x, y, facing);
}

export interface Bag {
  purse: number;
  items: string[];
}

export const bagOf = (tv: Page, player: string) => pcg<Bag>(tv, 'bag', player);

/** A sheet on the phone (`[data-sheet=name]`). */
export const sheetOf = (p: Phone, name: string) => p.page.locator(`[data-sheet=${name}]`);

/** The main button (SELL / PICKPOCKET / blank). */
export const mainButton = (p: Phone) => p.page.locator('[data-role=main]');
