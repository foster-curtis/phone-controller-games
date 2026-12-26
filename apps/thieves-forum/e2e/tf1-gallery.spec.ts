// TF1 art gallery (SPEC §6.21, BUILD_PLAN TF1): `/?gallery=1&debug=1` renders every page with no
// console errors (fonts blocked) and no fallback shapes, and saves screenshots for C1/C7 review.
// The glance and confetti pages also save a second, later screenshot (motion over time).
import { expect, test } from './helpers';
import { balance } from '../src/content';
import { clipNames } from '../src/host/render/clips/index';
import { plannedNpcs } from '../src/host/sim/npc/churn';

// TF1-fix-1 adds the staged glance, the occupied stocks and the confetti pages; TF1-fix-2 makes the
// glance page a grid of glances aimed at a thief; TF1-fix-3 adds `aim` (the glance at a circling
// target, merchant and citizen) and the new merchant clips on the merchant page; TF1-fix-5 (D12)
// adds `coin` (walk to the side of a coin, look down, bend and pick it up).
const PAGES = [
  'citizen',
  'merchant',
  'guard',
  'glance',
  'aim',
  'stalls',
  'items',
  'stocks',
  'effects',
  'confetti',
  'coin',
  'stress',
] as const;

interface Probe {
  ready: boolean;
  page: string;
  fallbacks: number;
  missing: string[];
  rigs: number;
  fps?: number;
}

test.use({ viewport: { width: 1920, height: 1080 } });

for (const page of PAGES) {
  test(`gallery page ${page} renders with no errors or fallbacks`, async ({ page: tab }) => {
    const errors: string[] = [];
    tab.on('console', (m) => {
      if (m.type() === 'error') errors.push(m.text());
    });
    tab.on('pageerror', (e) => errors.push(String(e)));
    await tab.goto(`/?gallery=1&debug=1&atlas=1&page=${page}`);
    await expect
      .poll(() => tab.evaluate(() => (window as { __pcgGallery?: Probe }).__pcgGallery ?? null), {
        timeout: 30_000,
      })
      .toMatchObject({ ready: true, page });
    // Let clips, effects and the crowd run a little.
    await tab.waitForTimeout(page === 'stress' ? 2500 : 1200);
    const probe = (await tab.evaluate(
      () => (window as { __pcgGallery?: Probe }).__pcgGallery!,
    )) as Probe;
    expect(probe.missing).toEqual([]);
    expect(probe.fallbacks).toBe(0);
    // TF1-fix-2: merchant and citizen × 4 body facings × 4 targets × caught/clear.
    if (page === 'glance') expect(probe.rigs).toBe(2 * 4 * 4 * 2);
    // TF1-fix-3: every merchant clip in 4 views, the new ones included.
    if (page === 'merchant') {
      const names = clipNames('merchant');
      for (const c of ['glanceShoulder', 'nod', 'callOut', 'shelfCheck', 'carry'])
        expect(names).toContain(c);
      expect(probe.rigs).toBe(names.length * 4);
    }
    if (page === 'citizen') {
      expect(clipNames('citizen')).toContain('glanceShoulder');
      for (const c of ['coinLook', 'coinPickUp']) expect(clipNames('citizen')).toContain(c);
    }
    // TF1-fix-5 (D12): four citizens walking to a coin and picking it up, four looping the clips.
    if (page === 'coin') expect(probe.rigs).toBe(8);
    // TF1-fix-3: merchant and citizen × 4 body facings, each glancing at a circling target.
    if (page === 'aim') expect(probe.rigs).toBe(2 * 4);
    if (page === 'stress') {
      // 8 players + their planned NPCs (from balance), 4 guards, 10 merchants.
      expect(probe.rigs).toBe(8 + plannedNpcs(8, balance) + 4 + 10);
      // TF1-fix-4: under CPU load the first 500 ms FPS window can land after the fixed wait.
      await expect
        .poll(
          () => tab.evaluate(() => (window as { __pcgGallery?: Probe }).__pcgGallery?.fps ?? 0),
          { timeout: 20_000 },
        )
        .toBeGreaterThan(0);
    }
    // Fonts are blocked offline; their failed requests are not app errors.
    expect(errors.filter((e) => !/fonts\.(googleapis|gstatic)|ERR_FAILED/.test(e))).toEqual([]);
    await expect(tab.locator('#gallery-nav a')).toHaveCount(PAGES.length);
    await tab.screenshot({ path: `e2e/__screens__/tf1-gallery-${page}.png` });
    if (page === 'glance' || page === 'aim' || page === 'confetti' || page === 'coin') {
      // The glance grid and the aim page: a later shot lands on the look / ending stages.
      // The coin page: 1.8 s walk-in, so a later shot lands on the look-down / bend.
      await tab.waitForTimeout(page === 'confetti' ? 1300 : page === 'coin' ? 1500 : 1800);
      await tab.screenshot({ path: `e2e/__screens__/tf1-gallery-${page}-later.png` });
      const later = (await tab.evaluate(
        () => (window as { __pcgGallery?: Probe }).__pcgGallery!,
      )) as Probe;
      expect(later.fallbacks).toBe(0);
    }
  });
}
