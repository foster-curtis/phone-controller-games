// Economy and coin toss on real phones and the TV (BUILD_PLAN TF13; SPEC §6.4, §6.6 Buy…, §6.9, §6.17):
// buy from the merchant's dialog at the counter price; sell to the pawnbroker at the rate of the moment
// (SELL on the main button opens his sheet); sell to an NPC shopper who wants the item (SELL beside it
// opens the sell sheet); toss a coin and see a merchant walk out from behind his counter ("?").
// Host debug hooks: debugHooks/slice.ts, debugHooks/merchants.ts, debugHooks/economy.ts.
import { closeContexts, expect, pcg, test } from './helpers';
import { bagOf, economyRound, mainButton, sheetOf, standAt } from './helpers-tf13';

test.afterEach(closeContexts);

const PAWNBROKER = 0;

interface Zone {
  customer: { x0: number; x1: number; y: number };
}
interface TvEv {
  e: string;
  seq: number;
  [k: string]: unknown;
}

test('buy, sell to the pawnbroker, sell to an NPC, toss a coin', async ({ browser }) => {
  test.setTimeout(180_000);
  const { host, tv, A, B, a, stalls } = await economyRound(browser);
  const start = (await bagOf(tv, a)).purse;
  // Items to sell later; the phone sees them with the buy's bag update (`give` sends nothing itself).
  expect(await pcg(tv, 'give', a, 'honey-cake')).toBe(true);
  expect(await pcg(tv, 'give', a, 'tunic')).toBe(true);

  // ---- Buy… from the merchant's dialog at the counter price (SPEC §6.6) ----
  const s = stalls[0]!;
  await standAt(tv, a, s.x, s.y);
  const dialog = sheetOf(A, 'dialog');
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  await dialog.locator('[data-pick=buy]').click();
  const rows = await dialog.locator('button[data-item]').evaluateAll((bs) =>
    bs.map((b) => ({
      item: b.getAttribute('data-item')!,
      price: Number(b.parentElement!.querySelector('.money')!.textContent!.replace(/\D/g, '')),
    })),
  );
  const cheap = rows.reduce((x, y) => (y.price < x.price ? y : x));
  expect(cheap.price).toBeLessThanOrEqual(start);
  // A stall can list the same item twice (counter and shelf): either row buys one.
  await dialog.locator(`button[data-item="${cheap.item}"]`).first().click();
  await expect.poll(async () => (await bagOf(tv, a)).items).toContain(cheap.item);
  expect((await bagOf(tv, a)).purse).toBe(start - cheap.price);
  // Buying is instant and ends the dialog; the coin pill shows the new bag on A only.
  await expect(dialog).toHaveCount(0);
  await expect(A.page.locator('[data-role=coin-pill]')).toHaveText(`${start - cheap.price} d`);

  // ---- Sell to the pawnbroker: SELL at his counter, today's offer (SPEC §6.4, §6.17) ----
  const pz = await pcg<Zone>(tv, 'stallZone', PAWNBROKER);
  await standAt(tv, a, (pz.customer.x0 + pz.customer.x1) / 2, pz.customer.y);
  await expect(mainButton(A)).toHaveAttribute('data-main', 'sell');
  await mainButton(A).click();
  const pawn = sheetOf(A, 'pawn');
  await expect(pawn).toBeVisible();
  const { rate } = await pcg<{ rate: number }>(tv, 'pawnRate');
  const offer = Math.floor(20 * rate);
  await expect(pawn.locator('.row', { hasText: 'Honey cake' })).toContainText(String(offer));
  const before = (await bagOf(tv, a)).purse;
  await pawn.locator('button[data-item="honey-cake"]').click();
  await expect.poll(async () => (await bagOf(tv, a)).purse).toBe(before + offer);
  expect((await bagOf(tv, a)).items).not.toContain('honey-cake');
  await pawn.getByRole('button', { name: 'Close' }).click();

  // ---- Sell to an NPC shopper who wants the item: SELL beside it (SPEC §6.4, §6.17) ----
  const lane = { x: s.x, y: s.y + 2.5 };
  await standAt(tv, a, lane.x, lane.y);
  let buyer: { id: number; saleRate: number } | null = null;
  await expect
    .poll(async () => (buyer = await pcg(tv, 'pinBuyer', a, 'tunic')), { timeout: 20_000 })
    .not.toBeNull();
  await expect(mainButton(A)).toHaveAttribute('data-main', 'sell');
  await mainButton(A).click();
  const sell = sheetOf(A, 'sell');
  await expect(sell).toBeVisible();
  const npcOffer = Math.floor(12 * buyer!.saleRate);
  await expect(sell.locator('.row.match', { hasText: 'Tunic' })).toContainText(String(npcOffer));
  const pre = (await bagOf(tv, a)).purse;
  await sell.locator('button[data-item="tunic"]').click();
  await expect.poll(async () => (await bagOf(tv, a)).purse).toBe(pre + npcOffer);
  expect((await bagOf(tv, a)).items).not.toContain('tunic');
  await pcg(tv, 'unpinBuyer');

  // ---- Toss a coin: 1 d, the cooldown, and a merchant walks out from behind his counter (§6.9) ----
  const tossFrom = { x: s.x, y: s.y + 2.5 };
  await standAt(tv, a, tossFrom.x, tossFrom.y, -Math.PI / 2);
  const log0 = await pcg<TvEv[]>(tv, 'tvLog');
  const seq0 = Math.max(0, ...log0.map((e) => e.seq));
  const purse0 = (await bagOf(tv, a)).purse;
  await A.page.locator('[data-role=toss]').click();
  await expect.poll(async () => (await bagOf(tv, a)).purse).toBe(purse0 - 1);
  expect(await pcg<number>(tv, 'tossReadyIn', a)).toBeGreaterThan(0);
  // The phone's Toss coin button shows the cooldown (SPEC §6.17; TF12-fix-2 sends the real one).
  const tossBtn = A.page.locator('[data-role=toss]');
  await expect(tossBtn).toBeDisabled();
  await expect(tossBtn).toHaveText(/^Toss coin \d+$/);
  const fresh = async () => (await pcg<TvEv[]>(tv, 'tvLog')).filter((e) => e.seq > seq0);
  await expect.poll(async () => (await fresh()).map((e) => e.e)).toContain('coinToss');
  await expect.poll(async () => (await fresh()).map((e) => e.e)).toContain('coinLanded');
  await expect.poll(async () => (await fresh()).map((e) => e.e)).toContain('merchantQuestion');
  const q = (await fresh()).find((e) => e.e === 'merchantQuestion')!;
  const all = [PAWNBROKER, ...stalls.map((x) => x.id)];
  const spots = await Promise.all(
    all.map((id) => pcg<{ id: number; spot: string } | null>(tv, 'merchant', id)),
  );
  const out = spots.find((m) => m?.id === q.merchant);
  expect(out?.spot).toBe('away');
  // A second tap inside the cooldown costs nothing.
  await A.page.locator('[data-role=toss]').click({ force: true });
  await A.page.waitForTimeout(300);
  expect((await bagOf(tv, a)).purse).toBe(purse0 - 1);
  // He picks it up and goes back behind his counter.
  await expect
    .poll(async () => (await fresh()).map((e) => e.e), { timeout: 20_000 })
    .toContain('coinPicked');
  await A.page.screenshot({ path: 'e2e/__screens__/tf13-economy-phone.png' });
  await tv.screenshot({ path: 'e2e/__screens__/tf13-economy-tv.png' });

  // Private: B's phone saw none of A's trades.
  await expect(sheetOf(B, 'pawn')).toHaveCount(0);
  await expect(sheetOf(B, 'sell')).toHaveCount(0);
  expect(host.errors).toEqual([]);
});
