// How to play (BUILD_PLAN TF15; SPEC §6.19): the leader opens How to play from the lobby on their
// phone, steps through the seven cards with Next (the TV follows), and lands back in the lobby.
// The room's first Start opens How to play too (TF12-fix-2); Skip goes on to the round.
import { closeContexts, expect, joinPhone, openHost, skipRules, test } from './helpers';

test.afterEach(closeContexts);

test('leader opens How to play, Nexts through 7 cards, and is back in the lobby', async ({
  browser,
}) => {
  const host = await openHost(browser);
  const leader = await joinPhone(browser, host.code, 'Ada');
  const how = leader.page.locator('[data-action=howToPlay]');
  await expect(how).toBeVisible();
  await how.click();

  const tv = host.page.locator('.tv-rules');
  const phone = leader.page.locator('[data-screen=rules]');
  for (let i = 0; i < 7; i++) {
    await expect(tv).toHaveAttribute('data-card', String(i));
    await expect(phone).toBeVisible();
    await expect(tv.locator('img').first()).toBeVisible();
    if (i === 0) await host.page.screenshot({ path: 'e2e/__screens__/tf15-card-1.png' });
    await leader.page.locator('[data-action=next]').click();
  }
  await expect(host.page.locator('[data-tv=lobby]')).toBeVisible();
  await expect(host.page.locator('.tv-rules')).toHaveCount(0);
  await expect(how).toBeVisible();
});

test("the room's first Start opens How to play; Skip goes on to the round", async ({ browser }) => {
  const host = await openHost(browser);
  const A = await joinPhone(browser, host.code, 'Ada');
  const B = await joinPhone(browser, host.code, 'Bo');
  for (const p of [A, B]) await p.page.locator('[data-screen=lobby] [data-action=ready]').click();
  const start = A.page.locator('[data-screen=lobby] [data-action=start]');
  await expect(start).toBeEnabled();
  await start.click();
  // First Start: the TV shows the rules cards, both phones the rules screen (SPEC §6.19, TF12-fix-2).
  await expect(host.page.locator('.tv-rules')).toHaveAttribute('data-card', '0');
  for (const p of [A, B]) await expect(p.page.locator('[data-screen=rules]')).toBeVisible();
  await skipRules(A.page);
  await expect(host.page.locator('.tv-rules')).toHaveCount(0);
  for (const p of [A, B]) await expect(p.page.locator('[data-screen=roundStart]')).toBeVisible();
});
