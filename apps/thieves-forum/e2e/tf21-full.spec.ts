// Full match with a full table (BUILD_PLAN TF21; SPEC §6.1, §6.2, §6.11, §6.14, §6.15, §6.17, §12.9):
// eight phones join, play three rounds that run out by themselves (`timeScale`, no `endRound`) and
// reach the podium. In the first, one phone really grabs from a counter and another really pickpockets
// a player; in all three every phone walks by its joystick. While a round plays, nothing the TV shows,
// logs or writes on the page names a player; each phone ends with its own place, total and "Your match"
// panel; no page logs an error.
import type { Page } from '@playwright/test';
import { closeContexts, expect, joinPhone, pcg, skipRules, test, type Phone } from './helpers';
import { phaseIs } from './helpers-tf16';
import { collectErrors } from './helpers-tf15';
import { openSpikeHost, phoneId } from './helpers-tf7';
import { charOf, holding, lastSeq, names, pressMain, pushStick, tvLog } from './helpers-tf14';
import {
  dearestTile,
  press,
  sheet,
  stand,
  untilHolding,
  untilLetGo,
  type StallSpot,
} from './helpers-tf8';

test.afterEach(closeContexts);

const NAMES = ['Aulus', 'Brutus', 'Cassia', 'Decima', 'Ennia', 'Flavia', 'Gaius', 'Hortensia'];
/** Rounds run this much faster; 210 s of play is about 53 s. */
const FAST = 4;
const ROUNDS = 3;
const SPOT = { x: 20, y: 14 };

const screenOf = (p: Phone, kind: string) => p.page.locator(`[data-screen=${kind}]`);
type Bag = { purse: number; items: string[] };
const bagOf = (tv: Page, player: string) => pcg<Bag>(tv, 'bag', player);

test('eight phones play three whole rounds to the podium', async ({ browser }) => {
  test.setTimeout(600_000);
  const host = await openSpikeHost(browser, `?debug=1&timeScale=${FAST}`);
  const tv = host.page;
  const phones: Phone[] = [];
  const phoneErrors: string[][] = [];
  for (const n of NAMES) {
    const p = await joinPhone(browser, host.code, n);
    phoneErrors.push(collectErrors(p.page));
    phones.push(p);
  }
  for (const p of phones) await screenOf(p, 'lobby').locator('[data-action=ready]').click();
  const start = screenOf(phones[0]!, 'lobby').locator('[data-action=start]');
  await expect(start).toBeEnabled();
  await start.click();
  await skipRules(phones[0]!.page);
  const ids = await Promise.all(phones.map(phoneId));
  expect(new Set(ids).size).toBe(NAMES.length);

  /** Nothing the room can see names a player while the round plays (SPEC §6.11). */
  let looks = 0;
  const nobodyNamed = async () => {
    const [phase, world, view, log, text] = await tv.evaluate(() => {
      const api = (window as unknown as { __pcg: Record<string, () => unknown> }).__pcg;
      return [
        api['matchPhase']!(),
        JSON.stringify(api['world']!()),
        JSON.stringify(api['tvView']!()),
        JSON.stringify(api['tvLog']!()),
        document.body.innerText,
      ] as string[];
    });
    if (phase !== 'play') return;
    looks++;
    for (const seen of [world!, view!, log!, text!])
      for (const secret of [...ids, ...NAMES]) expect(seen).not.toContain(secret);
  };

  /** Wall ms of play left (the TV's round timer), 0 outside play. */
  const playLeft = async () => (await pcg<{ timeLeftMs?: number }>(tv, 'tvView')).timeLeftMs ?? 0;

  /**
   * Every phone walks by its joystick, turning now and then, until the round is nearly over; it then
   * runs out by itself. (The joystick goes with the play screen, so no push may span the end.)
   */
  const walkOut = async () => {
    const dirs = [
      [30, 0],
      [0, 26],
      [-30, 0],
      [0, -26],
    ] as const;
    for (let turn = 0; (await playLeft()) > 8000; turn++) {
      const from = await Promise.all(ids.map((id) => charOf(tv, id)));
      const sticks = await Promise.all(
        phones.map((p, i) => {
          const [dx, dy] = dirs[(i + turn) % dirs.length]!;
          return pushStick(p, dx, dy);
        }),
      );
      await tv.waitForTimeout(1500);
      await nobodyNamed();
      const to = await Promise.all(ids.map((id) => charOf(tv, id)));
      for (const letGo of sticks) await letGo();
      if (turn > 0) continue;
      const moved = to.filter((c, i) => Math.hypot(c.x - from[i]!.x, c.y - from[i]!.y) > 0.5);
      expect(moved.length, 'phones that moved their character').toBeGreaterThanOrEqual(6);
    }
  };

  for (let round = 1; round <= ROUNDS; round++) {
    await phaseIs(tv, 'play', 60_000);
    for (const p of phones) await expect(screenOf(p, 'play')).toBeVisible();
    expect(await pcg<{ round: number }>(tv, 'tvView')).toMatchObject({ round });
    const chars = await Promise.all(ids.map((id) => pcg<number>(tv, 'characterOf', id)));
    expect(new Set(chars).size).toBe(NAMES.length);

    if (round === 1) {
      await pcg(tv, 'setTimeScale', 1);
      await expect.poll(async () => (await pcg<unknown[]>(tv, 'guards')).length).toBeGreaterThan(0);
      await pcg(tv, 'parkGuards');
      await pcg(tv, 'calmMerchants', 600_000);
      await pcg(tv, 'brokeShoppers'); // a sale would move the tiles under the press

      // ---- Brutus grabs from a counter behind the merchant's back ----
      const [B, b] = [phones[1]!, ids[1]!];
      const s = (await pcg<StallSpot[]>(tv, 'stalls'))[0]!;
      await stand(tv, b, s.x, s.y);
      await expect(sheet(B, 'dialog')).toBeVisible({ timeout: 20_000 });
      await sheet(B, 'dialog').locator('[data-pick=browsing]').click();
      await sheet(B, 'reply').locator('[data-pick=close]').click();
      await expect
        .poll(() => pcg<boolean>(tv, 'turnBack', s.id, true), { timeout: 15_000 })
        .toBe(true);
      // His shelf check rolls a glance of its own: quiet that too, or he may catch the grab.
      await pcg(tv, 'calmMerchants', 600_000);
      let mark = await lastSeq(tv);
      await press(B, await dearestTile(B));
      await untilHolding(tv, b);
      await expect.poll(async () => (await bagOf(tv, b)).items.length, { timeout: 10_000 }).toBe(1);
      await B.page.mouse.up();
      const thief = await pcg<number>(tv, 'characterOf', b);
      const since = (await tvLog(tv)).filter((e) => e.seq > mark);
      expect(since.filter((e) => names(e, thief))).toEqual([]);
      await pcg(tv, 'turnBack', s.id, false);

      // ---- Cassia pickpockets Decima ----
      const [C, c, d] = [phones[2]!, ids[2]!, ids[3]!];
      const [cWas, dWas] = [await bagOf(tv, c), await bagOf(tv, d)];
      // A shopper who strolls up may notice the hold (15%, SPEC §6.8) and stop it: then try again.
      for (let tries = 0; tries < 5 && (await bagOf(tv, c)).purse === cWas.purse; tries++) {
        await pcg(tv, 'shoo', SPOT.x, SPOT.y, 4);
        await pcg(tv, 'place', d, SPOT.x, SPOT.y, 0);
        await pcg(tv, 'place', c, SPOT.x - 0.8, SPOT.y, 0);
        mark = await lastSeq(tv);
        await pressMain(C, 'pickpocket');
        await holding(tv, c);
        await untilLetGo(tv, c);
        await C.page.mouse.up();
      }
      const took = (await bagOf(tv, c)).purse - cWas.purse;
      expect(took).toBeGreaterThan(0);
      expect((await bagOf(tv, d)).purse).toBe(dWas.purse - took);
      const [cId, dId] = [chars[2]!, chars[3]!];
      const after = (await tvLog(tv)).filter((e) => e.seq > mark);
      expect(after.filter((e) => names(e, cId) || names(e, dId))).toEqual([]);
      await nobodyNamed();
      await pcg(tv, 'setTimeScale', FAST);
    }

    await walkOut();
    // The timer runs out, then hands up, the reveal and the transition run by themselves.
    await phaseIs(tv, 'handsUp');
    if (round < ROUNDS) await phaseIs(tv, 'transition', 60_000);
  }
  expect(looks).toBeGreaterThan(3 * ROUNDS);

  // ---- The podium, and each phone's own result ----
  await phaseIs(tv, 'podium', 60_000);
  const { rows } = await pcg<{ rows: { name: string; total: number; place: number }[] }>(
    tv,
    'tvView',
  );
  expect(rows.map((r) => r.name).sort()).toEqual([...NAMES].sort());
  for (const p of phones) {
    const end = screenOf(p, 'matchEnd');
    await expect(end.locator('[data-panel=matchStats]')).toBeVisible({ timeout: 15_000 });
    const row = rows.find((r) => r.name === p.name)!;
    await expect(end).toContainText(String(Math.abs(row.total)));
  }
  expect(host.errors).toEqual([]);
  expect(phoneErrors.flat()).toEqual([]);
});
