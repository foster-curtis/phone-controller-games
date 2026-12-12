// CTM5: the offline phone (`/play?dev=1`, SPEC §6.13): the switcher steps through every screen with no
// console errors and no three.js, the lobby toggle works, and DIVE moves the tuple readout.
import { PHONE_VIEWPORT, expect, test, watchErrors } from './helpers';

test.use({ viewport: PHONE_VIEWPORT, hasTouch: true });

const SCREENS: Array<[id: string, kind: string]> = [
  ['lobby', 'lobby'],
  ['lobbyLeader', 'lobby'],
  ['rules', 'rules'],
  ['roleMonkey', 'role'],
  ['roleKeeper', 'role'],
  ['headStartKeeper', 'headStart'],
  ['keeper', 'keeper'],
  ['monkey', 'monkey'],
  ['frozen', 'frozen'],
  ['caught', 'caught'],
  ['timeUp', 'timeUp'],
  ['resultsMonkey', 'results'],
  ['resultsLeader', 'results'],
  ['waiting', 'waiting'],
  ['roomFull', 'roomFull'],
  ['paused', 'paused'],
  ['resume', 'resume'],
  ['calledOff', 'calledOff'],
  ['outdated', 'outdated'],
];

test('the dev switcher steps through every phone screen without errors or three.js', async ({
  page,
}) => {
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await page.goto('/play?dev=1');
  for (const [id, kind] of SCREENS) {
    await page.locator('.dev-toggle').click();
    await page.locator(`[data-dev-screen="${id}"]`).click();
    await page.locator('.dev-toggle').click(); // close the panel: shoot the bare screen
    await expect(page.locator(`.screen-host [data-screen=${kind}]`), id).toBeVisible();
    await page.screenshot({ path: `e2e/__screens__/ctm5-${id}.png` });
  }
  expect(requests.filter((u) => /three/.test(new URL(u).pathname))).toEqual([]);
  expect(errors).toEqual([]);
});

test('offline lobby toggle and DIVE', async ({ page }) => {
  await page.route(/^https:\/\/fonts\.(googleapis|gstatic)\.com\//, (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await page.goto('/play?dev=1&screen=lobby');
  const toggle = page.locator('[data-action=monkeyToggle]');
  await toggle.click();
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await page.locator('.dev-toggle').click();
  await page.locator('[data-dev-screen=keeper]').click();
  await page.locator('.dev-toggle').click();
  const dive = page.locator('[data-action=dive]');
  await expect(dive).toBeEnabled();
  const box = (await dive.boundingBox())!;
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('.dev-readout')).toHaveText(/^\[\d+, \d+, [01], 0\]$/);
});
