// TV presentation (TF18, SPEC §6.14–§6.16): every `?ui=title|reveal|podium` fixture renders with no console
// errors, a two-way tie shows two crowns and one shared banner, no match totals show before the podium,
// and each placed player's podium character is drawn in that player's final outfit (a tie stands both on
// the shared block). Screenshots go to e2e/__screens__/tf18-*.png (gitignored) for C5.
import { podiumProbe, watchErrors } from './helpers-tf18';
import { expect, TV_VIEWPORT, test } from './helpers';

test.use({ viewport: TV_VIEWPORT });

/** Fabric colors the rig is tinted with (src/shared/theme.ts, SPEC §6.0). */
const FABRIC: Record<string, number> = {
  linen: 0xd9cfb8,
  umber: 0x7a5a43,
  terracotta: 0xa85f45,
  madder: 0x9c5a63,
  olive: 0x7d7f4f,
  sage: 0x8a9a7e,
  woad: 0x5b7186,
  mulberry: 0x6e5a72,
};

const FIXTURES: { name: string; url: string; phase: string }[] = [
  { name: 'title', url: '/?ui=title', phase: 'lobby' },
  { name: 'reveal-8', url: '/?ui=reveal&players=8&step=5&debug=1', phase: 'reveal' },
  { name: 'reveal-8-tie', url: '/?ui=reveal&players=8&tie=1&step=8&debug=1', phase: 'reveal' },
  { name: 'podium-8', url: '/?ui=podium&players=8&step=3&debug=1', phase: 'podium' },
  { name: 'podium-8-tie', url: '/?ui=podium&players=8&tie=1&step=3&debug=1', phase: 'podium' },
  { name: 'podium-start', url: '/?ui=podium&players=8&step=0&debug=1', phase: 'podium' },
];

for (const f of FIXTURES) {
  test(`${f.name} renders with no console errors`, async ({ page }) => {
    const errors = watchErrors(page);
    await page.goto(f.url);
    await expect(page.locator(`[data-tv=${f.phase}]`)).toBeVisible();
    await page.waitForTimeout(f.phase === 'podium' ? 1800 : 900); // the stage loads and the motion settles
    await page.screenshot({ path: `e2e/__screens__/tf18-${f.name}.png` });
    expect(errors).toEqual([]);
  });
}

test('a two-way tie shows two crowns and one shared banner', async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto('/?ui=podium&players=8&tie=1&step=3&debug=1');
  const banner = page.locator('[data-role=winner-banner]');
  await expect(banner).toHaveText('Marcus & Livia WIN!');
  await expect(banner).toHaveCount(1);
  // both stand on the one 1st-place block
  const block = page.locator('.podium-slot[data-place="1"]');
  await expect(block.locator('[data-role=podium-char]')).toHaveCount(2);
  const stage = await podiumProbe(page, 8); // 2 on the block, 1 on 3rd, 5 in the row
  const crowned = stage.filter((c) => c.crown);
  expect(crowned.map((c) => c.key).sort()).toEqual(['Livia', 'Marcus']);
  expect(stage.filter((c) => c.place === 1)).toHaveLength(2);
  await expect(page.locator('[data-role=podium-char][data-crown]')).toHaveCount(2);
  expect(errors).toEqual([]);
});

test('no match totals appear before the podium', async ({ page }) => {
  for (const url of [
    '/?ui=play',
    '/?ui=handsUp',
    '/?ui=reveal&players=8&tie=1&step=8',
    '/?ui=transition',
  ]) {
    await page.goto(url);
    await expect(page.locator('[data-tv]')).toBeVisible();
    await expect(page.locator('[data-role=total], .podium-total')).toHaveCount(0);
    const text = (await page.locator('.tv-frame').innerText()).toLowerCase();
    expect(text).not.toMatch(/total|\bwins?\b/);
  }
  // On the podium the 4th+ row shows totals at once; the top three show them only as they are revealed.
  await page.goto('/?ui=podium&players=8&step=0');
  await expect(page.locator('[data-role=podium-rest] [data-role=total]')).toHaveCount(5);
  await expect(page.locator('.podium-slot [data-role=total]')).toHaveCount(0);
});

test('each podium character wears that player’s final outfit, on its own block', async ({
  page,
}) => {
  await page.goto('/?ui=podium&players=8&step=3&debug=1');
  const stage = await podiumProbe(page, 8);
  expect(stage.every((c) => c.clip === 'idle')).toBe(true);
  const dom = page.locator('[data-role=podium-char]');
  await expect(dom).toHaveCount(8);
  for (const c of stage) {
    const el = page.locator(`[data-role=podium-char][data-key="${c.key}"]`);
    const want = {
      tunic: await el.getAttribute('data-tunic'),
      mantle: await el.getAttribute('data-mantle'),
      hair: Number(await el.getAttribute('data-hair')),
      skin: Number(await el.getAttribute('data-skin')),
    };
    expect(c.outfit).toEqual(want);
    expect(c.tints['tunic']).toBe(FABRIC[want.tunic!]);
    expect(c.tints['mantle']).toBe(FABRIC[want.mantle!]);
  }
  // distinct outfits for distinct players
  expect(new Set(stage.map((c) => JSON.stringify(c.outfit))).size).toBe(8);
  // 1st wears the crown, nobody else does
  expect(stage.filter((c) => c.crown).map((c) => c.key)).toEqual(['Marcus']);
  // each of 1st, 2nd, 3rd stands inside its own block's slot
  for (const [place, key] of [
    [1, 'Marcus'],
    [2, 'Livia'],
    [3, 'Octavia'],
  ] as const) {
    const slot = await page.locator(`.podium-slot[data-place="${place}"]`).boundingBox();
    const frame = await page.locator('.tv-frame').boundingBox();
    const c = stage.find((s) => s.key === key)!;
    const s = frame!.width / 1920;
    const x = frame!.x + c.x * s;
    expect(x).toBeGreaterThan(slot!.x);
    expect(x).toBeLessThan(slot!.x + slot!.width);
  }
  await page.waitForTimeout(1200);
  await page.screenshot({ path: 'e2e/__screens__/tf18-podium-outfits.png' });
});

test('the podium and reveal play as skippable timelines', async ({ page }) => {
  await page.goto('/?ui=podium&players=8&play=1');
  await expect(page.locator('[data-role=winner-banner]')).toBeHidden();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-role=winner-banner]')).toHaveText('Marcus WINS!');
  await page.goto('/?ui=reveal&players=8&play=1');
  await expect(page.locator('[data-tv=reveal]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.locator('[data-role=reveal-card]:not([hidden])')).toHaveCount(8);
});

test('prefers-reduced-motion cuts the animations', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.goto('/?ui=reveal&players=8&step=3');
  const anim = await page
    .locator('[data-role=reveal-card][data-state=open]')
    .evaluate((el) => getComputedStyle(el).animationName);
  expect(anim).toBe('none');
});
