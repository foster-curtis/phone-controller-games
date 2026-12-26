// Economy and coin toss on real phones and the TV (BUILD_PLAN TF13; SPEC §6.4, §6.6 Buy…, §6.9, §6.17):
// buy from the merchant's dialog at the counter price; sell to the pawnbroker at the rate of the moment
// (SELL on the main button opens his sheet); sell to an NPC shopper who wants the item (SELL beside it
// opens the sell sheet); toss a coin and see an NPC shopper pick it up, no merchant leaving his counter
// (TF13-fix-1); a player's Pick up walks to the coin's side spot, then looks down and picks it up.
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
  const { host, tv, A, B, a, b, stalls } = await economyRound(browser);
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

  // ---- Toss a coin: 1 d, the cooldown; an NPC shopper picks it up, no merchant leaves (§6.9) ----
  const tossFrom = { x: s.x, y: s.y + 2.5 };
  await standAt(tv, a, tossFrom.x, tossFrom.y, -Math.PI / 2);
  const eager = await pcg<number | null>(tv, 'eagerNpc', a, 2);
  expect(eager).not.toBeNull();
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
  // The eager shopper (kept standing in claim range by the hook) claims it.
  await expect
    .poll(async () => (await pcg<{ claimedBy: number | null }[]>(tv, 'coinClaims'))[0]?.claimedBy)
    .not.toBeNull();
  // A second tap inside the cooldown costs nothing.
  await A.page.locator('[data-role=toss]').click({ force: true });
  await A.page.waitForTimeout(300);
  expect((await bagOf(tv, a)).purse).toBe(purse0 - 1);
  // An NPC claims it, walks to its side, looks down and picks it up (TF13-fix-1, D7/D8); no merchant
  // leaves his counter meanwhile and none shows "?".
  // (Merchants still step out for their own reasons, e.g. an NPC's call-away: only coins count.)
  const merchantsAway = () => pcg<number>(tv, 'merchantsOnCoin');
  const players = await Promise.all([a, b].map((p) => pcg<number>(tv, 'characterOf', p)));
  let away = 0;
  await expect
    .poll(
      async () => {
        away = Math.max(away, await merchantsAway());
        return (await fresh()).map((e) => e.e);
      },
      { timeout: 25_000 },
    )
    .toContain('coinPicked');
  expect(away).toBe(0);
  const picked = (await fresh()).find((e) => e.e === 'coinPicked')!;
  expect(players).not.toContain(picked.by);
  expect((await fresh()).map((e) => e.e)).not.toContain('merchantQuestion');
  await A.page.screenshot({ path: 'e2e/__screens__/tf13-economy-phone.png' });
  await tv.screenshot({ path: 'e2e/__screens__/tf13-economy-tv.png' });

  // Private: B's phone saw none of A's trades.
  await expect(sheetOf(B, 'pawn')).toHaveCount(0);
  await expect(sheetOf(B, 'sell')).toHaveCount(0);
  expect(host.errors).toEqual([]);
});

interface PickUpOf {
  id: number;
  x: number;
  y: number;
  facing: number;
  pose: string;
  activity: string;
  stage: string | null;
  spot: { x: number; y: number } | null;
}
interface CoinClaim {
  id: number;
  to: { x: number; y: number };
  picker: { id: number; stage: string } | null;
}

test('Pick up: walks to the side of the coin (no teleport), then looks down and picks it up', async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const { host, tv, A, a, stalls } = await economyRound(browser);
  const s = stalls[0]!;
  // Thrown along the lane (facing right), well clear of any stall's browse zone.
  await standAt(tv, a, s.x, s.y + 2.5, 0);
  await A.page.locator('[data-role=toss]').click();
  await expect.poll(async () => (await pcg<CoinClaim[]>(tv, 'coinClaims')).length).toBe(1);
  const coin = (await pcg<CoinClaim[]>(tv, 'coinClaims'))[0]!;
  // No NPC will race for this one: the player's Pick up runs alone.
  expect(await pcg(tv, 'freezeClaims', coin.id)).toBe(true);
  // Stand 1.2 tiles left of it (inside Pick up reach); the main button reads PICK UP.
  await A.page.waitForTimeout(1200); // the throw (600 ms) and the flight end
  await standAt(tv, a, coin.to.x - 1.2, coin.to.y + 0.3, 0);
  await expect(mainButton(A)).toHaveAttribute('data-main', 'pickUp');
  await expect(mainButton(A)).toHaveText('PICK UP');
  const before = (await bagOf(tv, a)).purse;
  const start = await pcg<PickUpOf>(tv, 'pickUpOf', a);
  await mainButton(A).click();
  // The walk: the character moves at a walk toward the side spot, never jumping there.
  const seen: PickUpOf[] = [];
  await expect
    .poll(
      async () => {
        const now = await pcg<PickUpOf>(tv, 'pickUpOf', a);
        seen.push(now);
        return now.stage;
      },
      { timeout: 10_000, intervals: [50] },
    )
    .toBe('look');
  const walk = seen.filter((x) => x.stage === 'walk');
  expect(walk.length).toBeGreaterThan(0);
  const spot = walk[0]!.spot!;
  expect(Math.abs(spot.x - (coin.to.x - 0.6))).toBeLessThan(0.05);
  expect(Math.abs(spot.y - coin.to.y)).toBeLessThan(0.05);
  for (let i = 1; i < seen.length; i++) {
    const d = Math.hypot(seen[i]!.x - seen[i - 1]!.x, seen[i]!.y - seen[i - 1]!.y);
    expect(d).toBeLessThan(0.6); // a walk between polls, not a teleport
  }
  const look = seen.at(-1)!;
  expect(Math.hypot(look.x - start.x, look.y - start.y)).toBeGreaterThan(0.3);
  expect(Math.hypot(look.x - spot.x, look.y - spot.y)).toBeLessThan(0.25);
  expect(Math.cos(look.facing)).toBeGreaterThan(0.99); // side on, facing the coin
  await expect.poll(async () => (await pcg<PickUpOf>(tv, 'pickUpOf', a)).pose).toBe('coinPickUp');
  await expect.poll(async () => (await bagOf(tv, a)).purse, { timeout: 10_000 }).toBe(before + 1);
  expect(await pcg<CoinClaim[]>(tv, 'coinClaims')).toEqual([]);
  await expect(A.page.locator('[data-role=coin-pill]')).toHaveText(`${before + 1} d`);
  await tv.screenshot({ path: 'e2e/__screens__/tf13-pickup-tv.png' });
  expect(host.errors).toEqual([]);
});
