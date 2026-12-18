// CTM11 (BUILD_PLAN CTM11; SPEC §6.14): the room's lifecycle through the relay (2 s player window).
// (a) a 6th phone sees "Room full"; (f) the host tab hidden pauses the round on every phone; (b) a
// phone joining mid-round waits and is in the lobby after results; (c) a keeper's network goes away
// and comes back: "Reconnecting…" on its quadrant, then control back; (d) the monkey's network goes
// away: the TV and keepers wait, the phone back within the window → resume countdown → play; (e) the
// monkey gone past the window → called off, lobby, the dropped monkey out of the room. Round 1 runs
// at `timeScale=1` (real reconnect window), round 2 at 4× (`setTimeScale`; window 3.75 s).
import {
  blockFonts,
  closeContexts,
  expect,
  hook,
  joinPhoneWith,
  keeperPhone,
  openHostAt,
  PHONE_VIEWPORT,
  readyAll,
  test,
  WIRED_HOST_QUERY,
  type Host,
  type Phone,
} from './helpers';
import {
  goOffline,
  goOnline,
  joinControlledPhone,
  keeperSource,
  setVisibility,
} from './helpers-ctm11';

test.afterEach(closeContexts);

const phase = (host: Host) => hook(host, 'phase');

/** The phone showing the leader's `action` button (the leader can change on a drop, §6.14). */
async function leaderWith(phones: Phone[], action: string): Promise<Phone> {
  await expect
    .poll(async () => {
      for (const p of phones) if (await p.page.locator(`[data-action=${action}]`).count()) return 1;
      return 0;
    })
    .toBe(1);
  for (const p of phones) if (await p.page.locator(`[data-action=${action}]`).count()) return p;
  throw new Error(`no phone shows ${action}`);
}

test('(a) a 6th phone sees "Room full: 5 players max"', async ({ browser }) => {
  const host = await openHostAt(browser, WIRED_HOST_QUERY);
  for (let i = 1; i <= 5; i++) {
    const p = await joinPhoneWith(browser, host.code, `P${i}`, 'debug=1');
    await expect(p.page.locator('[data-screen=lobby]')).toBeVisible();
  }
  // The relay refuses the 6th phone on connect, before any join form (SPEC §6.14).
  const ctx = await browser.newContext({ viewport: PHONE_VIEWPORT, hasTouch: true });
  await blockFonts(ctx);
  const sixth = { page: await ctx.newPage() };
  await sixth.page.goto(`/play?code=${host.code}&debug=1`);
  await expect(sixth.page.locator('[data-screen=roomFull]')).toBeVisible();
  await expect(sixth.page.locator('[data-screen=roomFull]')).toContainText(
    'Room full: 5 players max',
  );
  expect((await hook(host, 'room')).round).toBeNull();
  expect(await hook(host, 'players')).toHaveLength(5);
  expect(host.errors).toEqual([]);
});

test('(b)–(f) late join, keeper and monkey drops, tab hidden, call-off', async ({ browser }) => {
  test.setTimeout(300_000);
  const host = await openHostAt(browser, 'debug=1&timeScale=1&seed=1&e2e=1');
  const sam = await joinControlledPhone(browser, host.code, 'Sam');
  const robin = await joinControlledPhone(browser, host.code, 'Robin');
  const jo = await joinControlledPhone(browser, host.code, 'Jo');
  const phones = [sam, robin, jo];
  for (const p of phones) await expect(p.page.locator('[data-screen=lobby]')).toBeVisible();
  await jo.page.locator('[data-action=monkeyToggle]').click();
  await expect(jo.page.locator('[data-action=monkeyToggle]')).toHaveAttribute(
    'aria-pressed',
    'true',
  );
  await readyAll(phones);
  await sam.page.locator('[data-action=start]').click();
  await sam.page.getByRole('button', { name: /skip/i }).click();
  await expect.poll(() => phase(host), { timeout: 15_000 }).toBe('headStart');
  const monkeyId = (await hook(host, 'room')).round!.monkey;
  expect(await jo.page.evaluate(() => document.getElementById('app')?.dataset.playerId)).toBe(
    monkeyId,
  );

  // (f) The host tab hidden: every phone is told, the monkey's too; shown again, a countdown.
  await setVisibility(host.page, 'hidden');
  await expect.poll(() => phase(host)).toBe('paused');
  for (const p of phones) {
    await expect(p.page.locator('[data-screen=paused]')).toContainText('Game paused');
  }
  await setVisibility(host.page, 'visible');
  await expect.poll(() => phase(host)).toBe('resume');
  await expect(sam.page.locator('[data-screen=resume]')).toBeVisible();
  await expect.poll(() => phase(host), { timeout: 30_000 }).toBe('chase');

  // (b) A phone joining mid-round waits.
  const lee = await joinPhoneWith(browser, host.code, 'Lee', 'debug=1');
  await expect(lee.page.locator('[data-screen=waiting]')).toContainText("You're in next round!");

  // (c) A keeper's network goes away: idle body, "Reconnecting…"; back, control returns.
  const keeper = await keeperPhone(host, phones, 0);
  await goOffline(keeper);
  await expect(host.page.locator('[data-role=reconnecting]:visible')).toHaveCount(1);
  await expect.poll(() => keeperSource(host, 0)).toBe('idle');
  expect(await phase(host)).toBe('chase');
  await goOnline(keeper);
  await expect(host.page.locator('[data-role=reconnecting]:visible')).toHaveCount(0, {
    timeout: 20_000,
  });
  await expect.poll(() => keeperSource(host, 0)).toBe('human');
  await expect(keeper.page.locator('[data-screen=keeper]')).toBeVisible();

  // (d) The monkey's network goes away: the round waits; back within the window, a countdown.
  await goOffline(jo);
  await expect.poll(() => phase(host)).toBe('paused');
  await expect(host.page.locator('[data-tv=paused]')).toContainText('Waiting for the monkey');
  for (const k of [sam, robin]) {
    await expect(k.page.locator('[data-screen=paused]')).toContainText('Waiting for the monkey');
  }
  const frozen = (await hook(host, 'sim'))!.tick;
  await host.page.waitForTimeout(1000);
  expect((await hook(host, 'sim'))!.tick).toBe(frozen);
  await goOnline(jo);
  await expect.poll(() => phase(host), { timeout: 15_000 }).toMatch(/resume|chase/);
  await expect.poll(() => phase(host), { timeout: 15_000 }).toBe('chase');
  for (const k of [sam, robin]) await expect(k.page.locator('[data-screen=keeper]')).toBeVisible();

  // Round 1 ends; (b) the late joiner is in the lobby after results.
  expect(await hook(host, 'forceCatch')).toBe(true);
  await expect.poll(() => phase(host), { timeout: 15_000 }).toBe('results');
  await (await leaderWith(phones, 'continue')).page.locator('[data-action=continue]').click();
  await expect.poll(() => phase(host)).toBe('lobby');
  await expect(lee.page.locator('[data-screen=lobby]')).toBeVisible();
  expect(await hook(host, 'players')).toHaveLength(4);

  // (e) Round 2 at 4×: the monkey gone past the window → called off, lobby, monkey out.
  await hook(host, 'setTimeScale', 4);
  await lee.page.locator('[data-action=ready]').click();
  await expect(host.page.locator('[data-role=start-hint]')).toHaveAttribute(
    'data-can-start',
    'true',
  );
  await (await leaderWith(phones, 'start')).page.locator('[data-action=start]').click();
  await expect.poll(() => phase(host), { timeout: 10_000 }).toBe('headStart');
  const monkey2 = (await hook(host, 'room')).round!.monkey;
  const monkeyPhone = await (async () => {
    for (const p of [sam, robin, jo, lee]) {
      if (
        (await p.page.evaluate(() => document.getElementById('app')?.dataset.playerId)) === monkey2
      )
        return p;
    }
    throw new Error('no monkey phone');
  })();
  await monkeyPhone.context.close();
  await expect.poll(() => phase(host)).toBe('paused');
  // The 4× window is running; the call-off beat that follows runs in real time for the checks.
  await hook(host, 'setTimeScale', 1);
  await expect.poll(() => phase(host), { timeout: 15_000 }).toBe('calledOff');
  const others = [sam, robin, jo, lee].filter((p) => p !== monkeyPhone);
  for (const p of others) await expect(p.page.locator('[data-screen=calledOff]')).toBeVisible();
  expect((await hook(host, 'room')).lastRecord?.outcome).toBe('caught'); // round 1's, no new one
  await expect.poll(() => phase(host), { timeout: 15_000 }).toBe('lobby');
  for (const p of others) await expect(p.page.locator('[data-screen=lobby]')).toBeVisible();
  expect((await hook(host, 'players')).map((p) => p.id)).not.toContain(monkey2);

  expect(host.errors).toEqual([]);
});
