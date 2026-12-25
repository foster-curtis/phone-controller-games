// No pickpocket starts while seen (TF14-fix-4; SPEC §6.8, §6.17, §11 #49, E2/E3): B faces A in reach, so
// the host calls the button watched; A's press does nothing, even after B turns away with A's thumb
// still down; a new press at B's back starts. Nothing on the TV names either (SPEC §6.11).
import { closeContexts, expect, pcg, test, type Phone } from './helpers';
import { charOf, holding, lastSeq, names, pressMain, startMatch, tvLog } from './helpers-tf14';

test.afterEach(closeContexts);

/** A clear spot in the upper lane. */
const SPOT = { x: 20, y: 14 };

test('a pickpocket can’t start on someone facing you, and the press is spent', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, phones, ids } = await startMatch(browser, ['Aulus', 'Brutus']);
  const [A] = phones as [Phone];
  const [a, b] = ids as [string, string];
  const aId = (await charOf(tv, a)).id;
  const bId = (await charOf(tv, b)).id;
  await pcg(tv, 'shoo', SPOT.x, SPOT.y, 4);
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, Math.PI);
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  const mark = await lastSeq(tv);
  const context = () => pcg(tv, 'mainContext', a);
  await expect.poll(context).toEqual({ main: 'pickpocket', watched: true });

  const box = (await A.page.locator('[data-role=main]').boundingBox())!;
  await A.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await A.page.mouse.down();
  await tv.waitForTimeout(500);
  expect((await charOf(tv, a)).activity).toBe('free');
  // B turns away: the button goes live, the spent press doesn't start by itself.
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, 0);
  await expect.poll(context).toEqual({ main: 'pickpocket', watched: false });
  await tv.waitForTimeout(500);
  expect((await charOf(tv, a)).activity).toBe('free');
  await A.page.mouse.up();
  await tv.waitForTimeout(200); // the release reaches the host before the next press

  await pressMain(A, 'pickpocket');
  await holding(tv, a);
  await A.page.mouse.up();
  const during = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(during.filter((e) => names(e, aId) || names(e, bId))).toEqual([]);
  expect(host.errors).toEqual([]);
});
