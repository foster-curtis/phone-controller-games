// CTM10 guards (BUILD_PLAN CTM10; SPEC §2, §12.4, §12.10): during the chase a raw phone message of
// every type (and junk) from every phone never ends the round: only the host's sim decides, here
// through the debug `forceCatch` path. Keeper phones load nothing 3D or audio (no URL matching
// three, tone or zzfx); the monkey's phone does load its lazy chunk.
import { CTM_PROTOCOL } from '../src/shared/messages';
import { closeContexts, expect, hook, rawSend, startWiredRound, test } from './helpers';

test.afterEach(closeContexts);

/** Every phone → host message type (SPEC §12.4), plus host-only and malformed ones. */
const RAW: unknown[] = [
  { t: 'join', name: 'Mallory', v: CTM_PROTOCOL },
  { t: 'join', name: 'Old' },
  { t: 'in', s: [100, 100, 1, 99_999] },
  { t: 'in', s: [0, 0, 0, 0] },
  { t: 'color', color: 'rose' },
  { t: 'look', look: 'woman' },
  { t: 'look', look: 'random' },
  { t: 'monkeyToggle', on: false },
  { t: 'ready', ready: false },
  { t: 'start' },
  { t: 'howToPlay' },
  { t: 'rulesNext' },
  { t: 'rulesSkip' },
  { t: 'continue' },
  // Host-only and made-up types: the guard drops them.
  { t: 'screen', screen: { kind: 'caught', catcher: { name: 'X', color: 'cobalt' } } },
  { t: 'snap', s: [] },
  { t: 'catch' },
  { t: 'caught', keeper: 0 },
  { t: 'in', s: 'nope' },
  'caught',
  null,
];

test('no phone message ends a round; forceCatch does; keeper phones stay light', async ({
  browser,
}) => {
  test.setTimeout(150_000);
  const { host, sam, robin, jo, phones } = await startWiredRound(browser);
  await expect.poll(() => hook(host, 'phase'), { timeout: 20_000 }).toBe('chase');

  for (const p of phones) for (const m of RAW) await rawSend(p, m);
  await host.page.waitForTimeout(800);
  expect(await hook(host, 'phase')).toBe('chase');
  expect((await hook(host, 'sim'))!.outcome).toBeNull();
  expect((await hook(host, 'room')).lastRecord).toBeNull();
  expect((await hook(host, 'stats')).dropped).toBeGreaterThan(0);

  expect(await hook(host, 'forceCatch')).toBe(true);
  await expect.poll(() => hook(host, 'phase'), { timeout: 5000 }).toBe('caught');
  expect((await hook(host, 'sim'))!.outcome).toBe('caught');
  await expect(host.page.locator('[data-tv=caught]')).toContainText('Caught!');

  // Keeper phones never load three.js, Tone.js or ZzFX; the monkey's phone loads its chunk.
  for (const k of [sam, robin]) {
    expect(k.requests.filter((u) => /three|tone|zzfx/i.test(new URL(u).pathname))).toEqual([]);
  }
  expect(jo.requests.some((u) => /three/i.test(new URL(u).pathname))).toBe(true);
  expect(jo.requests.some((u) => /monkey\/(mount|scene)/.test(u))).toBe(true);

  for (const p of [host, ...phones]) expect(p.errors).toEqual([]);
});
