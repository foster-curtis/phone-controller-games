// Walk with the victim (TF14-fix-3; SPEC §6.8, §11 #42, D6): B walks along the upper lane; A, behind B,
// holds PICKPOCKET with one finger and pushes the stick with another, walking along with B for the
// whole hold. The button stays PICKPOCKET, the take lands ("+N" / "Lucky! +N" on A, "Your purse feels
// lighter… −N" on B) and nothing on the TV names either of them (SPEC §6.11).
import { closeContexts, expect, pcg, test, type Phone } from './helpers';
import {
  charOf,
  holding,
  lastSeq,
  names,
  pressMain,
  pushStick,
  startMatch,
  tvLog,
} from './helpers-tf14';

test.afterEach(closeContexts);

const toast = (p: Phone) => p.page.locator('.pcg-toast');
/** A clear stretch of the upper lane, walked +x. */
const SPOT = { x: 20, y: 14 };
/** Stick push in px: a walk (under the jog threshold), the same on both phones. */
const WALK_PX = 40;

test('a pickpocket walks with a moving victim and the hold still lands', async ({ browser }) => {
  test.setTimeout(120_000);
  const { host, tv, phones, ids } = await startMatch(browser, ['Aulus', 'Brutus']);
  const [A, B] = phones as [Phone, Phone];
  const [a, b] = ids as [string, string];
  const aId = (await charOf(tv, a)).id;
  const bId = (await charOf(tv, b)).id;

  for (let dx = 0; dx <= 8; dx += 2) await pcg(tv, 'shoo', SPOT.x + dx, SPOT.y, 3);
  await pcg(tv, 'place', b, SPOT.x, SPOT.y, 0);
  await pcg(tv, 'place', a, SPOT.x - 0.8, SPOT.y, 0);
  const bPurse = (await pcg<{ purse: number }>(tv, 'bag', b)).purse;
  const mark = await lastSeq(tv);

  // Quarter speed until the mid-hold checks are done: on a busy machine they take longer than the hold.
  await pcg(tv, 'setTimeScale', 0.25);
  await pressMain(A, 'pickpocket');
  await holding(tv, a);
  const x0 = (await charOf(tv, a)).x;
  // A's stick first (A closing in on B's back is harmless), then B walks off the same way.
  const releaseA = await pushStick(A, WALK_PX);
  const releaseB = await pushStick(B, WALK_PX);
  // Mid-hold, walking: still holding, and the button still reads PICKPOCKET.
  await expect
    .poll(async () => (await charOf(tv, a)).x - x0, { intervals: [50], timeout: 5_000 })
    .toBeGreaterThan(0.5);
  expect((await charOf(tv, a)).activity).toBe('holding');
  await expect(A.page.locator('[data-role=main]')).toHaveAttribute('data-main', 'pickpocket');
  await pcg(tv, 'setTimeScale', 1);

  await expect(toast(A)).toHaveText(/^(Lucky! )?\+\d+$/, { timeout: 10_000 });
  const walked = (await charOf(tv, a)).x - x0;
  await A.page.mouse.up();
  await releaseA();
  await releaseB();
  expect(walked).toBeGreaterThan(1.5); // walked a good way along with B during the 2 s hold
  const took = Number(/\+(\d+)$/.exec((await toast(A).textContent())!)![1]);
  expect((await pcg<{ purse: number }>(tv, 'bag', b)).purse).toBe(bPurse - took);
  await expect(toast(B)).toHaveText(`Your purse feels lighter… −${took}`);
  const during = (await tvLog(tv)).filter((e) => e.seq > mark);
  expect(during.filter((e) => names(e, aId) || names(e, bId))).toEqual([]);
  expect(host.errors).toEqual([]);
});
