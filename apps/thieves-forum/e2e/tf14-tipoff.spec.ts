// Pickpocketing and tip-offs on real phones (BUILD_PLAN TF14; SPEC §6.8, §6.11, §6.13, §6.17): A holds
// PICKPOCKET behind B (A's "+N", B's "Your purse feels lighter…", nothing on the TV names either); C
// taps Tip guard, gets the snapshot by blob transfer, taps A, SEND GUARD → a guard collects A (locked
// in), A goes to the stocks and C's phone shows the "+N" cut. And the NPC glance ([C2]): a pickpocketed
// NPC winds up toward the pickpocket (the TV event carries A's spot), turns to look, then points and
// shouts. Host debug hooks (`?debug=1`, debugHooks/slice.ts and tf14.ts) stage each beat.
import { closeContexts, expect, pcg, test, type Phone } from './helpers';
import {
  charOf,
  holding,
  lastSeq,
  logHas,
  names,
  pressMain,
  startMatch,
  tapSnapshot,
  tvLog,
} from './helpers-tf14';

test.afterEach(closeContexts);

const toast = (p: Phone) => p.page.locator('.pcg-toast');
/** A clear spot in the upper lane. */
const SPOT = { x: 20, y: 14 };

test('pickpocket a player, then a tip-off lands a locked-in guard catch', async ({ browser }) => {
  test.setTimeout(180_000);
  const { host, tv, phones, ids } = await startMatch(browser, ['Aulus', 'Brutus', 'Cassia']);
  const [A, B, C] = phones as [Phone, Phone, Phone];
  const [a, b, c] = ids as [string, string, string];
  const aId = (await charOf(tv, a)).id;
  const bId = (await charOf(tv, b)).id;

  // ---- A pickpockets B: phones only, nothing on the TV ----
  await pcg(tv, 'shoo', SPOT.x, SPOT.y, 3);
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, 0);
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  await pcg(tv, 'place', c, SPOT.x + 6, SPOT.y + 2, Math.PI);
  const bPurse = (await pcg<{ purse: number }>(tv, 'bag', b)).purse;
  const mark = await lastSeq(tv);
  await pressMain(A, 'pickpocket');
  await holding(tv, a);

  // ---- C taps Tip guard while A's hands are hot: the snapshot arrives with its hit areas ----
  const tipBtn = C.page.locator('[data-role=tip]');
  await expect(tipBtn).toBeEnabled();
  await tipBtn.click();
  const sheet = C.page.locator('[data-sheet=tip]');
  await expect(sheet).toBeVisible();
  await expect(sheet.locator('.tipoff[data-loaded]')).toHaveCount(1, { timeout: 10_000 });
  const img = sheet.locator('[data-role=snapshot]');
  expect(await img.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);

  await expect(toast(A)).toHaveText(/^\+\d+$/, { timeout: 10_000 });
  await A.page.mouse.up();
  const took = Number((await toast(A).textContent())!.slice(1));
  expect(took).toBeGreaterThanOrEqual(8);
  expect((await pcg<{ purse: number }>(tv, 'bag', b)).purse).toBe(bPurse - took);
  await expect(toast(B)).toHaveText(`Your purse feels lighter… −${took}`);
  // Nothing on the TV names A or B for the pickpocket (SPEC §6.11).
  const during = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(during.filter((e) => names(e, aId) || names(e, bId))).toEqual([]);

  // ---- C picks A in the snapshot and sends the guard ----
  const tip = await pcg<{
    hits: { x: number; y: number; w: number; h: number; character: number | null }[];
  }>(tv, 'tipSheet', c);
  const onA = tip.hits.find((h) => h.character === aId)!;
  expect(onA).toBeDefined();
  const cId = (await charOf(tv, c)).id;
  expect(tip.hits.some((h) => h.character === cId)).toBe(false);
  const { w, h } = await img.evaluate((i: HTMLImageElement) => ({
    w: i.naturalWidth,
    h: i.naturalHeight,
  }));
  await tapSnapshot(C, onA.x + onA.w / 2, onA.y + onA.h / 2, w, h);
  await expect(sheet.locator('[data-action=tipSend]')).toBeEnabled();
  // One guard on duty, a few tiles off: the landed tip sends him to A.
  await pcg(tv, 'placeGuard', 0, SPOT.x - 7, SPOT.y + 1, 0);
  await sheet.locator('[data-action=tipSend]').click();
  await expect(sheet).toHaveCount(0);

  await expect
    .poll(async () =>
      (await pcg<{ mode: string; thief: number | null }[]>(tv, 'guards')).some(
        (g) => g.mode === 'collect' && g.thief === aId,
      ),
    )
    .toBe(true);
  await pcg(tv, 'setTimeScale', 4); // the jog and the march
  await logHas(tv, (e) => e.e === 'caught' && e.thief === aId);
  await expect(toast(C)).toHaveText(/^\+\d+$/, { timeout: 10_000 });
  await expect(A.page.locator('[data-screen=stocks]')).toBeVisible({ timeout: 30_000 });
  await logHas(tv, (e) => e.e === 'stocksIn' && e.character === aId);
  await C.page.screenshot({ path: 'e2e/__screens__/tf14-tipper.png' });
  expect(host.errors).toEqual([]);
});

test('an NPC victim glances toward the pickpocket, then points and shouts', async ({ browser }) => {
  test.setTimeout(120_000);
  // Two phones (the minimum); B stands off across the market.
  const { host, tv, phones, ids } = await startMatch(browser, ['Aulus', 'Brutus']);
  const [A] = phones as [Phone];
  const [a, b] = ids as [string, string];
  await pcg(tv, 'place', b, 4, 30, 0);
  const aId = (await charOf(tv, a)).id;
  await expect
    .poll(async () => (await pcg<{ liveNpcs: number }>(tv, 'debug')).liveNpcs, { timeout: 20_000 })
    .toBeGreaterThan(0);
  await pcg(tv, 'shoo', SPOT.x, SPOT.y, 3);
  const npc = (await pcg<number | null>(tv, 'standNpc', SPOT.x, SPOT.y, 0))!;
  expect(npc).not.toBeNull();
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  await pcg(tv, 'npcGlanceOnHold', a);
  // Half speed for this beat, so the 700 ms wind-up is easy to read back from the view.
  await pcg(tv, 'setTimeScale', 0.5);
  const mark = await lastSeq(tv);
  await pressMain(A, 'pickpocket');

  // The wind-up: aimed at A's spot (the scene turns the head and the swoosh arc there).
  await logHas(tv, (e) => e.e === 'glanceWindup' && e.by === npc && e.seq > mark);
  const wind = (await tvLog(tv)).find((e) => e.e === 'glanceWindup' && e.by === npc)!;
  const at = await charOf(tv, a);
  const toward = wind.toward as { x: number; y: number };
  expect(Math.hypot(toward.x - at.x, toward.y - at.y)).toBeLessThan(0.05);
  // The TV plays it from the view: the over-the-shoulder wind-up (body facing kept), then the look.
  const pose = async () =>
    (
      await pcg<{ characters: { id: number; pose: string; facing: number }[] }>(tv, 'world')
    ).characters.find((x) => x.id === npc)!;
  const winding = await pose();
  expect(winding.pose).toBe('glanceWindup');
  // Only the head turns: the body keeps its facing (away from A, who stands behind it).
  expect(Math.cos(winding.facing)).toBeGreaterThan(0);
  await tv.waitForTimeout(150);
  const still = await pose();
  if (still.pose === 'glanceWindup') expect(still.facing).toBe(winding.facing);
  await logHas(tv, (e) => e.e === 'glanceLook' && e.by === npc);
  await logHas(tv, (e) => e.e === 'shout' && e.by === npc && e.at === aId);
  await A.page.mouse.up();
  const shouting = await pose();
  expect(shouting.pose).toBe('point');
  // Facing A, who stands behind it (to its left on screen).
  expect(Math.cos(shouting.facing)).toBeLessThan(-0.9);
  expect((await tvLog(tv)).some((e) => e.e === 'glanceWindup' && e.by === npc && !e.toward)).toBe(
    false,
  );
  await tv.screenshot({ path: 'e2e/__screens__/tf14-npc-shout.png' });
  expect(host.errors).toEqual([]);
});
