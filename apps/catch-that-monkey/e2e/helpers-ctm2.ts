// CTM2 e2e helpers (BUILD_PLAN §2: a parallel milestone's helpers live in their own file): the
// prediction spike's laptop page and monkey phone, and their `window.__pcg` hooks.
import type { Browser, BrowserContext, Page } from '@playwright/test';
import {
  blockFonts,
  expect,
  noFullscreen,
  PHONE_VIEWPORT,
  TV_VIEWPORT,
  watchErrors,
} from './helpers';

export interface SpikeHostHooks {
  code(): string | null;
  state(): { tick: number; simPhase: string; monkey: { pos: { x: number; z: number } } };
  stats(): {
    sent: number;
    bytes: number;
    inputs: number;
    monkeyId: string | null;
    roundId: number;
    /** The spike's map id (CTMR3: `zoo-r4` by default). */
    mapId: string;
  };
}
export interface SpikeSceneStats {
  frames: number;
  snapshots: number;
  snapHz: number;
  snapBytes: number;
  warmedUp: boolean;
  predict: boolean;
  seq: number;
  monkey: { x: number; z: number };
  mapId: string;
  monkeyY: number;
  camClearance: number;
  blocksDrawn: number;
  blocks: number;
}
export interface SpikePhoneHooks {
  status(): string;
  scene(): SpikeSceneStats | null;
}

export interface SpikePage {
  context: BrowserContext;
  page: Page;
  errors: string[];
  requests: string[];
}

async function open(browser: Browser, url: string, phone: boolean): Promise<SpikePage> {
  const context = await browser.newContext(
    phone ? { viewport: PHONE_VIEWPORT, hasTouch: true } : { viewport: TV_VIEWPORT },
  );
  await blockFonts(context);
  await noFullscreen(context);
  const page = await context.newPage();
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(url);
  return { context, page, errors, requests };
}

/** `/spike` on the laptop: waits for the room code. */
export async function openSpikeHost(
  browser: Browser,
  extra = '',
): Promise<SpikePage & { code: string }> {
  const host = await open(browser, `/spike?debug=1${extra}`, false);
  await expect
    .poll(
      () => host.page.evaluate(() => (window as { __pcg?: SpikeHostHooks }).__pcg?.code() ?? null),
      {
        timeout: 20_000,
      },
    )
    .toMatch(/^[A-Z]{4}$/);
  const code = (await host.page.evaluate(() =>
    (window as { __pcg?: SpikeHostHooks }).__pcg!.code(),
  ))!;
  return { ...host, code };
}

/** `/spike?code=…&debug=1` on a phone. */
export function openSpikePhone(browser: Browser, code: string, extra = ''): Promise<SpikePage> {
  return open(browser, `/spike?code=${code}&debug=1${extra}`, true);
}

export const hostState = (p: SpikePage) =>
  p.page.evaluate(() => (window as { __pcg?: SpikeHostHooks }).__pcg!.state());
export const hostStats = (p: SpikePage) =>
  p.page.evaluate(() => (window as { __pcg?: SpikeHostHooks }).__pcg!.stats());
export const phoneScene = (p: SpikePage) =>
  p.page.evaluate(() => (window as { __pcg?: SpikePhoneHooks }).__pcg?.scene() ?? null);
