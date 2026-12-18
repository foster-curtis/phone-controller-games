// CTM11 e2e helpers (BUILD_PLAN §2: a parallel milestone's helpers live in their own file): phones
// whose sockets the test can drop (game-kit's `installSocketControl`) and whose new sockets it can
// refuse (Playwright `routeWebSocket`: offline emulation alone does not stop a localhost socket),
// network off/on and the host tab's visibility, re-exported from `@pcg/game-kit/e2e`.
import { dropSockets, installSocketControl, setOffline, setVisibility } from '@pcg/game-kit/e2e';
import type { Browser } from '@playwright/test';
import {
  blockFonts,
  expect,
  hook,
  noFullscreen,
  PHONE_VIEWPORT,
  screen,
  watchErrors,
  type Host,
  type Phone,
} from './helpers';

export { dropSockets, setOffline, setVisibility };

/** Per phone: while true, every new socket is closed at once (the phone can't get back). */
const blocked = new WeakMap<Phone['context'], { on: boolean }>();

/** As `joinPhoneWith`, with socket control installed before the page loads. */
export async function joinControlledPhone(
  browser: Browser,
  code: string,
  name: string,
  query = 'debug=1',
): Promise<Phone> {
  const context = await browser.newContext({ viewport: PHONE_VIEWPORT, hasTouch: true });
  await blockFonts(context);
  await noFullscreen(context);
  await installSocketControl(context);
  const gate = { on: false };
  blocked.set(context, gate);
  await context.routeWebSocket(/.*/, (ws) => {
    if (gate.on) ws.close({ code: 1006 });
    else ws.connectToServer(); // forwarded as is
  });
  const page = await context.newPage();
  const errors = watchErrors(page);
  const requests: string[] = [];
  page.on('request', (r) => requests.push(r.url()));
  await page.goto(`/play?code=${code}&${query}`);
  await expect(screen(page, 'join')).toBeVisible();
  await page.locator('input[name=name]').fill(name);
  await page.locator('[data-action=join]').click();
  return { context, page, name, errors, requests };
}

/** The phone's network goes away for real: offline, and its open sockets dropped. */
export async function goOffline(phone: Phone): Promise<void> {
  blocked.get(phone.context)!.on = true;
  await setOffline(phone.context, phone.page, true);
  await dropSockets(phone.page);
}

export async function goOnline(phone: Phone): Promise<void> {
  blocked.get(phone.context)!.on = false;
  await setOffline(phone.context, phone.page, false);
}

/** The input source of sim keeper `i` (`human`, `bot` or `idle`, SPEC §12.3), from the room hook. */
export async function keeperSource(host: Host, i: number): Promise<string | undefined> {
  const room = (await hook(host, 'room')) as unknown as {
    round: { sources?: { keepers: string[] } } | null;
  };
  return room.round?.sources?.keepers[i];
}
