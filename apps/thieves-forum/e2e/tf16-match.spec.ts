// Full match flow (BUILD_PLAN TF16; SPEC §6.14, §6.17, §6.18): four phones play three short rounds to
// the podium (`timeScale`, the debug `endRound`); a fifth phone joins mid-round and walks on (the walk-on
// screen names its entry, then "Your turn!" and the play screen); one phone goes offline mid-hold and
// comes back (the hold is cancelled, NPC behavior moved its character meanwhile, the phone reclaims
// it); every phone shows its own "Your match" panel at the end and the TV never does; Play again
// returns everyone to the lobby.
import type { Page } from '@playwright/test';
import { closeContexts, expect, pcg, skipRules, test, type Phone } from './helpers';
import { goOffline, goOnline, joinDroppablePhone, phaseIs } from './helpers-tf16';
import { openSpikeHost, phoneId } from './helpers-tf7';

test.afterEach(closeContexts);

const FAST = 4;
const SPOT = { x: 20, y: 14 };

const screenOf = (p: Phone, kind: string) => p.page.locator(`[data-screen=${kind}]`);
const charOf = async (tv: Page, player: string) =>
  (await pcg<{ id: number; x: number; y: number; activity: string } | null>(
    tv,
    'character',
    player,
  ))!;

async function pressMain(p: Phone, action: string) {
  const main = p.page.locator('[data-role=main]');
  await expect(main).toHaveAttribute('data-main', action);
  const box = (await main.boundingBox())!;
  await p.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await p.page.mouse.down();
}

/** Ends the round now and fast-forwards hands up, the reveal and the transition. */
async function finishRound(tv: Page, next: 'play' | 'podium') {
  await pcg(tv, 'setTimeScale', FAST);
  await pcg(tv, 'endRound');
  await phaseIs(tv, 'handsUp');
  await phaseIs(tv, 'transition', 60_000);
  await phaseIs(tv, next, 60_000);
}

test('four phones play three rounds; a walk-on, an offline spell, stats on phones only, Play again', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const host = await openSpikeHost(browser, `?debug=1&timeScale=${FAST}`);
  const tv = host.page;
  const phones: Phone[] = [];
  for (const n of ['Aulus', 'Brutus', 'Cassia', 'Decima'])
    phones.push(await joinDroppablePhone(browser, host.code, n));
  for (const p of phones) await screenOf(p, 'lobby').locator('[data-action=ready]').click();
  const start = screenOf(phones[0]!, 'lobby').locator('[data-action=start]');
  await expect(start).toBeEnabled();
  await start.click();
  await skipRules(phones[0]!.page);
  await phaseIs(tv, 'play');
  for (const p of phones) await expect(screenOf(p, 'play')).toBeVisible();
  const ids = await Promise.all(phones.map(phoneId));
  const A = phones[1]!;
  const [, a, b] = ids as [string, string, string, string];
  await pcg(tv, 'setTimeScale', 1);
  await expect.poll(async () => (await pcg<unknown[]>(tv, 'guards')).length).toBeGreaterThan(0);
  await pcg(tv, 'parkGuards');
  await pcg(tv, 'calmMerchants', 600_000);

  // ---- A fifth phone joins mid-round and walks on (SPEC §6.18) ----
  const E = await joinDroppablePhone(browser, host.code, 'Ennia');
  const walk = screenOf(E, 'walkOn');
  await expect(walk).toBeVisible();
  await expect(walk.locator('.banner')).toHaveText(
    /^You're walking in at the (top|bottom) (left|right)$/,
  );
  await expect(walk.locator('.outfit-card')).toHaveCount(1);
  const e = await phoneId(E);
  await expect.poll(() => pcg<number | null>(tv, 'characterOf', e)).not.toBeNull();
  await expect(screenOf(E, 'play')).toBeVisible({ timeout: 15_000 });
  // The TV's world view never names a player (SPEC §6.11).
  expect(JSON.stringify(await pcg(tv, 'world'))).not.toContain(e);

  // ---- A goes offline mid-hold and comes back (SPEC §6.18) ----
  await pcg(tv, 'shoo', SPOT.x, SPOT.y, 3);
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, 0);
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  // A slow clock, so the 2 s pickpocket hold is still running when the phone drops.
  await pcg(tv, 'setTimeScale', 0.25);
  await pressMain(A, 'pickpocket');
  await expect
    .poll(async () => (await charOf(tv, a)).activity, { intervals: [10], timeout: 5000 })
    .toBe('holding');
  const aId = (await charOf(tv, a)).id;
  const bPurse = (await pcg<{ purse: number }>(tv, 'bag', b)).purse;
  await goOffline(A);
  await A.page.mouse.up();
  await expect
    .poll(async () => (await charOf(tv, a)).activity, { timeout: 10_000 })
    .not.toBe('holding');
  // NPC behavior walks the character about while the phone is away.
  await pcg(tv, 'setTimeScale', 1);
  const at = await charOf(tv, a);
  await expect
    .poll(
      async () => {
        const c = await charOf(tv, a);
        return Math.hypot(c.x - at.x, c.y - at.y);
      },
      { timeout: 20_000 },
    )
    .toBeGreaterThan(1);
  // The hold was cancelled: nothing was taken from B.
  expect((await pcg<{ purse: number }>(tv, 'bag', b)).purse).toBe(bPurse);
  await goOnline(A);
  await expect(screenOf(A, 'play')).toBeVisible({ timeout: 20_000 });
  expect(await pcg(tv, 'characterOf', a)).toBe(aId);
  expect((await charOf(tv, a)).activity).not.toBe('holding');

  // ---- Three rounds to the podium ----
  await finishRound(tv, 'play');
  for (const p of [...phones, E]) await expect(screenOf(p, 'play')).toBeVisible();
  await finishRound(tv, 'play');
  await finishRound(tv, 'podium');

  // ---- Every phone gets its own "Your match" panel; the TV never shows one ----
  for (const p of [...phones, E]) {
    const panel = screenOf(p, 'matchEnd').locator('[data-panel=matchStats]');
    await expect(panel).toBeVisible({ timeout: 15_000 });
    await expect(panel.locator('h2')).toHaveText('Your match');
    await expect(panel.locator('[data-stat]')).toHaveCount(9);
  }
  await expect(tv.locator('[data-panel=matchStats]')).toHaveCount(0);
  await expect(tv.getByText('Your match')).toHaveCount(0);
  expect(JSON.stringify(await pcg(tv, 'tvView'))).not.toMatch(/theftsSucceeded|closeCalls/);

  // ---- Play again: everyone back in the lobby ----
  await screenOf(phones[0]!, 'matchEnd').locator('[data-action=playAgain]').click();
  await phaseIs(tv, 'lobby');
  for (const p of [...phones, E]) await expect(screenOf(p, 'lobby')).toBeVisible();
  expect(host.errors).toEqual([]);
});
