// TF5 dev mode (SPEC §6.17, §12.7): `/play?dev=1` steps through every phone screen and sheet on the fake
// client with no console errors, in landscape, and saves a screenshot of each for review (gitignored).
import { expect, PHONE_VIEWPORT, test } from './helpers';

test.use({ viewport: PHONE_VIEWPORT, hasTouch: true });

/** Dev sample id → what must be on screen. */
const STEPS: [id: string, selector: string][] = [
  ['lobby', '[data-screen=lobby]'],
  ['rules', '[data-screen=rules]'],
  ['roundStart', '[data-screen=roundStart] .outfit-card'],
  ['roundStart2', '[data-screen=roundStart][data-cards="2"]'],
  ['walkOn', '[data-screen=walkOn]'],
  ['play', '[data-screen=play] [data-role=main]'],
  ['toss', '[data-role=toss][data-cooldown]'],
  ['stall', '[data-sheet=stall] .tile'],
  ['stallWatched', '[data-sheet=stall] .watch-banner:not(:empty)'],
  ['pickpocketWatched', '[data-role=main][aria-disabled=true] >> text=PICKPOCKET'],
  ['dialog', '[data-sheet=dialog]'],
  ['pawn', '[data-sheet=pawn]'],
  ['sell', '[data-sheet=sell]'],
  ['pack', '[data-sheet=pack]'],
  ['tip', '[data-sheet=tip] .tip-hit'],
  ['caught', '.caught-banner'],
  ['toast', '.pcg-toast.toast-lucky'],
  ['stocks', '[data-screen=stocks]'],
  ['handsUp', '[data-screen=handsUp]'],
  ['matchEnd', '[data-screen=matchEnd]'],
  ['waiting', '[data-screen=waiting][data-reason=nextRound]'],
  ['full', '[data-screen=waiting][data-reason=full]'],
];

test('/play?dev=1 steps through every screen with no console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (m) => {
    // Google Fonts are aborted on purpose (helpers.ts blockFonts).
    if (m.type() === 'error' && !/fonts\.(googleapis|gstatic)\.com/.test(m.location().url))
      errors.push(m.text());
  });
  page.on('pageerror', (e) => errors.push(String(e)));

  await page.goto('/play?dev=1');
  await expect(page.locator('[data-screen=join]')).toBeVisible();
  await page.screenshot({ path: 'e2e/__screens__/tf5-join.png' });

  for (const [id, selector] of STEPS) {
    // Click the switcher row's button without opening the panel, so screenshots show the phone only.
    await page.locator(`[data-dev-screen=${id}]`).dispatchEvent('click');
    await expect(page.locator(selector).first()).toBeVisible();
    await expect(page.locator('.overlay')).toHaveCount(0);
    await page.screenshot({ path: `e2e/__screens__/tf5-${id}.png` });
  }

  // A real grab on the dev host stand-in: the tile's bar fills and completes.
  await page.locator('[data-dev-screen=stall]').dispatchEvent('click');
  const tile = page.locator('[data-sheet=stall] [data-slot="0"]');
  const box = (await tile.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await expect(tile.locator('.hold-bar')).toBeVisible();
  await page.screenshot({ path: 'e2e/__screens__/tf5-grab.png' });
  await expect(tile.locator('.hold-bar')).toHaveAttribute('data-progress', '100');
  await page.mouse.up();

  expect(errors).toEqual([]);
});

// TF5-fix-1: coin-shaped main button, higher responsive buttons, toasts on top (SPEC §6.17).
for (const [w, h] of [
  [640, 360],
  [844, 390],
  [1180, 820],
] as const) {
  test(`play layout at ${w}x${h}: round coin, buttons inside and apart, toast on top`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/play?dev=1');
    await page.locator('[data-dev-screen=play]').dispatchEvent('click');
    await expect(page.locator('[data-screen=play] [data-role=main]')).toBeVisible();

    const box = async (sel: string) => (await page.locator(sel).first().boundingBox())!;
    const main = await box('[data-role=main]');
    expect(Math.abs(main.width - main.height)).toBeLessThanOrEqual(1);
    expect(main.y + main.height / 2).toBeLessThan((h * 2) / 3);
    const rest = await Promise.all(['toss', 'tip', 'catch'].map((r) => box(`[data-role=${r}]`)));
    const btns = [main, ...rest];
    const stick = await box('.stick-zone');
    for (const b of btns) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.y).toBeGreaterThanOrEqual(0);
      expect(b.x + b.width).toBeLessThanOrEqual(w);
      expect(b.y + b.height).toBeLessThanOrEqual(h);
      expect(b.x).toBeGreaterThanOrEqual(stick.x + stick.width);
    }
    const hit = (a: (typeof btns)[0], b: (typeof btns)[0]) =>
      a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
    for (let i = 0; i < btns.length; i++)
      for (let j = i + 1; j < btns.length; j++) expect(hit(btns[i]!, btns[j]!)).toBe(false);
    await page.screenshot({ path: `e2e/__screens__/tf5-layout-${w}x${h}.png` });

    // TF5-fix-2: the coin is centered over the other buttons' column.
    const col = [Math.min(...rest.map((b) => b.x)), Math.max(...rest.map((b) => b.x + b.width))];
    expect(Math.abs(main.x + main.width / 2 - (col[0]! + col[1]!) / 2)).toBeLessThanOrEqual(2);

    // A hold shows a straight bar above the coin: wider than tall, bottom at or above the button's top.
    await page.locator('[data-dev-screen=toss]').dispatchEvent('click');
    await expect(page.locator('[data-role=main][data-main=pickpocket]')).toBeVisible();
    const pp = (await box('[data-role=main]'))!;
    await page.mouse.move(pp.x + pp.width / 2, pp.y + pp.height / 2);
    await page.mouse.down();
    const bar = page.locator('.main-bar');
    await expect(bar).toBeVisible();
    const bb = (await bar.boundingBox())!;
    expect(bb.width).toBeGreaterThan(bb.height);
    expect(bb.y + bb.height).toBeLessThanOrEqual(pp.y + 0.5);
    expect(bb.y).toBeGreaterThanOrEqual(0);
    await page.screenshot({ path: `e2e/__screens__/tf5-holdbar-${w}x${h}.png` });
    await page.mouse.up();

    await page.locator('[data-dev-screen=toast]').dispatchEvent('click');
    const toast = page.locator('.pcg-toast.toast-lucky');
    await expect(toast).toBeVisible();
    const t = (await toast.boundingBox())!;
    expect(t.y + t.height).toBeLessThan(h / 3);
    expect(hit(t, await box('[data-role=main]'))).toBe(false);
    await page.screenshot({ path: `e2e/__screens__/tf5-toast-${w}x${h}.png` });
  });
}

// TF5-fix-3: long press on hold controls never selects text (SPEC §6.17); inputs stay selectable.
test('hold controls are unselectable, the name input is not', async ({ page }) => {
  await page.goto('/play?dev=1');
  const us = (sel: string) =>
    page
      .locator(sel)
      .first()
      .evaluate((n) => getComputedStyle(n).userSelect);
  expect(await us('input')).toBe('text');
  await page.locator('[data-dev-screen=stall]').dispatchEvent('click');
  expect(await us('[data-sheet=stall] .tile')).toBe('none');
  await page.locator('[data-dev-screen=play]').dispatchEvent('click');
  expect(await us('[data-screen=play] [data-role=main]')).toBe('none');
});

// TF5-fix-4: the watched states (SPEC §6.17, §11 #49): greyed controls, a banner, nothing moves.
for (const [w, h] of [
  [568, 320],
  [640, 360],
] as const) {
  test(`watched states at ${w}x${h}: greyed, banner clear of controls, no layout shift`, async ({
    page,
  }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.goto('/play?dev=1');
    const show = (id: string) => page.locator(`[data-dev-screen=${id}]`).dispatchEvent('click');
    type Box = { x: number; y: number; width: number; height: number };
    const boxes = (sel: string) =>
      page.locator(sel).evaluateAll((ns) =>
        ns.map((n) => {
          const r = n.getBoundingClientRect();
          return { x: r.x, y: r.y, width: r.width, height: r.height };
        }),
      );
    const apart = (a: Box, list: Box[]) => {
      for (const b of list)
        expect(
          a.x + a.width <= b.x ||
            b.x + b.width <= a.x ||
            a.y + a.height <= b.y ||
            b.y + b.height <= a.y,
        ).toBe(true);
    };
    const inside = (a: Box) => {
      expect(a.x).toBeGreaterThanOrEqual(0);
      expect(a.y).toBeGreaterThanOrEqual(0);
      expect(a.x + a.width).toBeLessThanOrEqual(w);
      expect(a.y + a.height).toBeLessThanOrEqual(h);
    };

    // Stall: same tile boxes with and without the banner; free tiles greyed and dead.
    const tiles = '[data-sheet=stall] .tile';
    await show('stall');
    await expect(page.locator(tiles).first()).toBeVisible();
    const before = await boxes(tiles);
    await show('stallWatched');
    const note = page.locator('[data-sheet=stall] .watch-banner');
    await expect(note).toHaveText('The merchant is watching');
    expect(await boxes(tiles)).toEqual(before);
    const [n] = await boxes('[data-sheet=stall] .watch-banner');
    inside(n!);
    apart(n!, before);
    apart(n!, await boxes('.stall-head > span:first-child'));
    const free = page.locator('[data-sheet=stall] [data-slot="0"]');
    await expect(free).toHaveAttribute('aria-disabled', 'true');
    await expect(free).toHaveCSS('opacity', '0.5');
    const b = (await free.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
    await page.mouse.down();
    await expect(free.locator('.hold-bar')).toBeHidden();
    await page.mouse.up();
    await page.screenshot({ path: `e2e/__screens__/tf5-watched-stall-${w}x${h}.png` });

    // Pickpocket: same button boxes; greyed, the banner above the coin.
    const btns = '[data-screen=play] .actions .btn';
    await page.goto('/play?dev=1');
    await show('play');
    await expect(page.locator('[data-role=main]')).toBeVisible();
    const plain = await boxes(btns);
    await show('pickpocketWatched');
    const main = page.locator('[data-role=main]');
    await expect(page.locator('.main-watch')).toHaveText('They\u2019re watching you');
    await expect(main).toHaveText('PICKPOCKET');
    await expect(main).toHaveCSS('opacity', '0.45');
    expect(await boxes(btns)).toEqual(plain);
    const [m] = await boxes('.main-watch');
    inside(m!);
    apart(m!, plain);
    apart(m!, await boxes('.outfit-corner'));
    const c = (await main.boundingBox())!;
    await page.mouse.move(c.x + c.width / 2, c.y + c.height / 2);
    await page.mouse.down();
    await expect(page.locator('.main-bar')).toBeHidden();
    await page.mouse.up();
    await page.screenshot({ path: `e2e/__screens__/tf5-watched-pickpocket-${w}x${h}.png` });
  });
}
