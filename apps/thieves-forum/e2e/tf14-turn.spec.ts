// A shopper warns before it turns onto its pickpocket (TF14-fix-7; SPEC §6.8, §11 #51, F3): A walks along
// behind an NPC, holding PICKPOCKET; it changes its mind and is about to turn right round, so it winds up
// first, back still turned. A lets go: it looks, nobody shouts, and it carries on its new way.
import { closeContexts, expect, pcg, test, type Phone } from './helpers';
import { charOf, holding, lastSeq, pressMain, pushStick, startMatch, tvLog } from './helpers-tf14';

test.afterEach(closeContexts);

/** A clear stretch of the upper lane, walked +x. */
const SPOT = { x: 20, y: 14 };
const WALK_PX = 40;

interface NpcState {
  x: number;
  facing: number;
  glance: { stage: string; at: number } | null;
}

test('walk with a shopper, it warns before it turns, let go = no shout', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, tv, phones, ids } = await startMatch(browser, ['Aulus', 'Brutus']);
  const [A] = phones as [Phone];
  const [a, b] = ids as [string, string];
  const aId = (await charOf(tv, a)).id;
  await pcg(tv, 'place', b, 6, SPOT.y, 0); // out of the way

  const npc = (await pcg<number | null>(tv, 'standNpc', SPOT.x, SPOT.y, 0))!;
  for (let dx = -2; dx <= 8; dx += 2) await pcg(tv, 'shoo', SPOT.x + dx, SPOT.y, 3);
  await pcg(tv, 'standNpc', SPOT.x, SPOT.y, 0);
  const state = async () => (await pcg<NpcState | null>(tv, 'npcState', npc))!;
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  const mark = await lastSeq(tv);

  // Quarter speed: on a busy machine the steps below take longer than the hold and the wind-up.
  await pcg(tv, 'setTimeScale', 0.25);
  await pressMain(A, 'pickpocket');
  await holding(tv, a);
  expect(await pcg(tv, 'noNpcGlance', a)).toBe(true);
  const x0 = (await charOf(tv, a)).x;
  const releaseStick = await pushStick(A, WALK_PX);
  expect(await pcg(tv, 'walkNpc', npc, SPOT.x + 8, SPOT.y)).toBe(true);
  await expect
    .poll(async () => (await charOf(tv, a)).x - x0, { intervals: [20], timeout: 5000 })
    .toBeGreaterThan(0.3);
  expect((await charOf(tv, a)).activity).toBe('holding');

  // It is about to turn right round onto A: the wind-up first, its back still turned.
  expect(await pcg(tv, 'turnBackNpc', npc)).toBe(true);
  await expect
    .poll(async () => (await state()).glance, { intervals: [10], timeout: 5000 })
    .toMatchObject({ stage: 'windup', at: aId });
  expect(Math.cos((await state()).facing)).toBeGreaterThan(0.5);
  await tv.screenshot({ path: 'e2e/__screens__/tf14-fix-7-warning.png' });

  // A lets go in time.
  await A.page.mouse.up();
  await releaseStick();
  await expect.poll(async () => (await charOf(tv, a)).activity, { timeout: 5000 }).toBe('free');
  expect((await state()).glance).toMatchObject({ stage: 'windup' });
  await pcg(tv, 'setTimeScale', 1);
  await expect.poll(async () => (await state()).glance, { timeout: 10_000 }).toBeNull();

  const during = (await tvLog(tv)).filter((e) => e.seq > mark && e.by === npc).map((e) => e.e);
  expect(during).toEqual(['glanceWindup', 'glanceLook']);
  expect(host.errors).toEqual([]);
});
