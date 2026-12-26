// TV audio (BUILD_PLAN TF19; SPEC §6.20, §12.8): silent until the first gesture, then the lobby song; the
// round switches to the round song; a real catch plays its cue and ducks the music; the reveal has nothing
// but its pops; the podium plays its song, one fanfare and fireworks; Play again returns to the lobby song.
// Reads `__pcg.audio()`: nothing here can judge how it sounds.
import type { Page } from '@playwright/test';
import { closeContexts, expect, joinPhone, pcg, skipRules, test, type Phone } from './helpers';
import { phaseIs } from './helpers-tf16';
import { openSpikeHost, phoneId } from './helpers-tf7';

test.afterEach(closeContexts);

interface AudioState {
  unlocked: boolean;
  song: string | null;
  intensity: number;
  recent: { id: string; ducked: boolean }[];
}
const audio = (tv: Page) => pcg<AudioState>(tv, 'audio');
const songIs = (tv: Page, song: string | null) =>
  expect.poll(async () => (await audio(tv)).song, { timeout: 20_000, intervals: [100] }).toBe(song);
const ids = async (tv: Page) => (await audio(tv)).recent.map((r) => r.id);

/** Ends the round and checks the reveal: pops alone, and no song. */
async function quietReveal(tv: Page) {
  await pcg(tv, 'endRound');
  await phaseIs(tv, 'reveal');
  await songIs(tv, null);
  // What had played when the reveal was last seen: the transition's own guard rush has sounds again.
  const heard = await tv.evaluate(async () => {
    const api = (window as unknown as { __pcg: { matchPhase(): string; audio(): AudioState } })
      .__pcg;
    let last: string[] = [];
    while (api.matchPhase() === 'reveal') {
      last = api.audio().recent.map((r) => r.id);
      await new Promise((r) => setTimeout(r, 30));
    }
    return last;
  });
  const pops = heard.slice(heard.indexOf('reveal_pop', heard.lastIndexOf('round_bell')));
  expect(pops.length).toBeGreaterThan(0);
  expect(new Set(pops)).toEqual(new Set(['reveal_pop']));
}

test('songs follow the TV phase, a catch ducks, the reveal is quiet', async ({ browser }) => {
  test.setTimeout(240_000);
  const host = await openSpikeHost(browser, '?debug=1&timeScale=4');
  const tv = host.page;
  const phones: Phone[] = [];
  for (const n of ['Aulus', 'Brutus']) phones.push(await joinPhone(browser, host.code, n));
  const lobby = (p: Phone) => p.page.locator('[data-screen=lobby]');
  for (const p of phones) await lobby(p).locator('[data-action=ready]').click();

  // ---- Nothing before a gesture on the TV ----
  expect(await audio(tv)).toMatchObject({ unlocked: false, song: null, recent: [] });
  await tv.mouse.click(5, 5);
  await expect.poll(async () => (await audio(tv)).unlocked).toBe(true);
  await songIs(tv, 'forum-lobby');

  // ---- The round ----
  const start = lobby(phones[0]!).locator('[data-action=start]');
  await expect(start).toBeEnabled();
  await start.click();
  await skipRules(phones[0]!.page);
  await phaseIs(tv, 'play');
  await songIs(tv, 'forum-round');
  expect(await ids(tv)).toContain('round_bell');
  await pcg(tv, 'setTimeScale', 1);

  // ---- A catch: a guard collects Aulus on Brutus's tip ----
  const [a, b] = await Promise.all(phones.map(phoneId));
  await expect.poll(async () => (await pcg<unknown[]>(tv, 'guards')).length).toBeGreaterThan(0);
  expect(await pcg(tv, 'collect', a, b)).toBe(true);
  await expect
    .poll(async () => (await audio(tv)).recent, { timeout: 40_000, intervals: [100] })
    .toContainEqual({ id: 'coin_clink', ducked: true });
  await expect
    .poll(async () => (await audio(tv)).recent, { timeout: 60_000, intervals: [100] })
    .toContainEqual({ id: 'stocks_clank', ducked: true });
  // The same song at the same intensity through it all (SPEC §6.11).
  expect(await audio(tv)).toMatchObject({ song: 'forum-round', intensity: 0 });

  // ---- Reveals, two more rounds ----
  await pcg(tv, 'setTimeScale', 2);
  for (let round = 1; round <= 3; round++) {
    await quietReveal(tv);
    if (round === 3) break;
    await phaseIs(tv, 'play', 60_000);
    await songIs(tv, 'forum-round');
  }

  // ---- The podium ----
  await pcg(tv, 'setTimeScale', 1);
  await phaseIs(tv, 'podium', 60_000);
  await songIs(tv, 'forum-podium');
  expect((await audio(tv)).intensity).toBe(0);
  await expect.poll(async () => (await audio(tv)).intensity, { timeout: 20_000 }).toBe(1);
  await expect.poll(() => ids(tv), { timeout: 20_000 }).toContain('firework');
  const { recent } = await audio(tv);
  expect(recent.filter((r) => r.id === 'fanfare')).toEqual([{ id: 'fanfare', ducked: true }]);
  const after = recent.slice(recent.findIndex((r) => r.id === 'fanfare') + 1).map((r) => r.id);
  expect(new Set(after)).toEqual(new Set(['firework']));

  // ---- Back to the lobby: its song, and the fireworks stop ----
  await phones[0]!.page
    .locator('[data-screen=matchEnd]')
    .locator('[data-action=playAgain]')
    .click();
  await phaseIs(tv, 'lobby');
  await songIs(tv, 'forum-lobby');
  const before = await ids(tv);
  await tv.waitForTimeout(2000);
  expect(await ids(tv)).toEqual(before);
  expect(host.errors).toEqual([]);
});
