// The songs are built again every round (BUILD_PLAN TF19-fix-1; SPEC §6.20, §12.8). With the real Tone.js:
// a whole match, Play again and another round keep every song sounding, every phone on its play screen and
// the consoles clean; ten restarts leave nothing behind. (Catch That Monkey!'s music threw from round 2 on
// and froze its phones.) `tf19-audio.spec.ts` covers the cues.
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { closeContexts, expect, joinPhone, pcg, skipRules, test, type Phone } from './helpers';
import { phaseIs } from './helpers-tf16';
import { songIs, watchAudio, watched, type AudioState } from './helpers-tf19';
import { openSpikeHost } from './helpers-tf7';

test.afterEach(closeContexts);

/** Far under the crowd's quietest moment, far over a faded-out output. */
const AUDIBLE = 1e-4;

/** What each TV phase must be playing once any fade is over (SPEC §12.8). */
const SONG: Record<string, string | null> = {
  lobby: 'forum-lobby',
  rules: 'forum-lobby',
  roundStart: 'forum-round',
  play: 'forum-round',
  handsUp: 'forum-round',
  reveal: null,
  transition: null,
  podium: 'forum-podium',
};

/** The one looped buffer Tone makes for itself and shares for good (`Context.getConstant`, the flute's LFO). */
const TONE_KEEPS = 1;
/** Longer than a bar of any song but the round's. */
const STALL_MS = 2800;

/** As Vite serves it, so this is the same module the page's music host loaded. */
const LOAD_TONE = `/@fs${fileURLToPath(new URL('../../../packages/audio-kit/src/music/loadTone.ts', import.meta.url))}`;

type Visit = { phase: string; song: string | null };

/** Notes, for every visit to a phase, the song at its end. */
const recordPhases = (tv: Page) =>
  tv.evaluate(() => {
    const w = window as unknown as {
      __pcg: { matchPhase(): string; audio(): AudioState };
      __visits: Visit[];
    };
    w.__visits = [];
    setInterval(() => {
      const phase = w.__pcg.matchPhase();
      const { song } = w.__pcg.audio();
      const last = w.__visits.at(-1);
      if (last?.phase === phase) last.song = song;
      else w.__visits.push({ phase, song });
    }, 20);
  });

/** Events still on Tone's Transport (the kit's own loader hands back the copy it uses). */
const transportEvents = (page: Page) =>
  page.evaluate(async (path) => {
    const { loadTone } = (await import(/* @vite-ignore */ path)) as {
      loadTone(): Promise<{ getTransport(): object }>;
    };
    const transport = (await loadTone()).getTransport() as { _scheduledEvents: object };
    return Object.keys(transport._scheduledEvents).length;
  }, LOAD_TONE);

test('a match, Play again and another round: every phase has its song, every phone its play screen', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const host = await openSpikeHost(browser, '?debug=1&timeScale=2');
  const tv = host.page;
  const phones: Phone[] = [];
  const errors: string[] = [];
  for (const n of ['Aulus', 'Brutus', 'Cassia']) {
    const p = await joinPhone(browser, host.code, n);
    p.page.on('pageerror', (e) => errors.push(`${n}: ${e}`));
    p.page.on('console', (m) => {
      if (m.type() === 'error' && !/fonts\.g|ERR_FAILED/.test(m.text() + m.location().url))
        errors.push(`${n}: ${m.text()}`);
    });
    phones.push(p);
  }
  const on = (p: Phone, screen: string) => p.page.locator(`[data-screen=${screen}]`);
  const sounds = async (song: string) => {
    await songIs(tv, song);
    await expect
      .poll(() => watched(tv, 'peak'), { message: `${song} is heard`, timeout: 15_000 })
      .toBeGreaterThan(AUDIBLE);
  };

  await watchAudio(tv);
  await tv.mouse.click(5, 5);
  await sounds('forum-lobby');
  await recordPhases(tv);

  const startMatch = async () => {
    for (const p of phones) await on(p, 'lobby').locator('[data-action=ready]').click();
    const start = on(phones[0]!, 'lobby').locator('[data-action=start]');
    await expect(start).toBeEnabled();
    await start.click();
  };
  const round = (name: string) =>
    test.step(name, async () => {
      await phaseIs(tv, 'play', 60_000);
      for (const p of phones) await expect(on(p, 'play')).toBeVisible();
      await sounds('forum-round');
    });
  const endRound = async () => {
    await pcg(tv, 'endRound');
    await phaseIs(tv, 'reveal');
    await songIs(tv, null);
    await expect.poll(() => watched(tv, 'peak'), { message: 'silence' }).toBeLessThan(AUDIBLE);
  };

  await startMatch();
  await skipRules(phones[0]!.page);
  for (const n of [1, 2, 3]) {
    await round(`round ${n}`);
    await endRound();
  }
  await phaseIs(tv, 'podium', 60_000);
  await sounds('forum-podium');
  await expect.poll(async () => (await pcg<AudioState>(tv, 'audio')).intensity).toBe(1);
  await on(phones[0]!, 'matchEnd').locator('[data-action=playAgain]').click();
  await phaseIs(tv, 'lobby');
  await sounds('forum-lobby');

  await startMatch();
  await round('the next match, round 1');
  await endRound();
  await round('the next match, round 2');

  const visits = await tv.evaluate(() => (window as unknown as { __visits: Visit[] }).__visits);
  expect(visits).toEqual(visits.map(({ phase }) => ({ phase, song: SONG[phase] })));
  expect(new Set(visits.map((v) => v.phase))).toEqual(new Set(Object.keys(SONG)));
  expect(host.errors).toEqual([]);
  expect(errors).toEqual([]);
});

test('ten restarts of each song leave no nodes, sources or Transport events behind', async ({
  page,
}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  // A page without the game: the shipped sound, driven by phase alone.
  await page.goto('/?ui=lobby');
  await watchAudio(page);
  await page.evaluate(async () => {
    const load = (path: string) => import(/* @vite-ignore */ path) as Promise<never>;
    const { createSfx } = await load('/src/host/audio/index.ts');
    const w = window as unknown as { __sfx: unknown };
    w.__sfx = (createSfx as (o: object) => unknown)({ storage: null });
    document.addEventListener('click', () => (w.__sfx as { unlock(): void }).unlock());
  });
  await page.mouse.click(5, 5);
  const show = async (phase: string, song: string | null, stallMs = 0) => {
    await page.evaluate(
      ([p, ms]) => {
        for (const until = performance.now() + ms; performance.now() < until;);
        const { __sfx } = window as unknown as { __sfx: { show(v: object): void } };
        __sfx.show({ phase: p, step: 3 });
      },
      [phase, stallMs] as const,
    );
    await expect
      .poll(
        () =>
          page.evaluate(
            () => (window as unknown as { __sfx: { state(): AudioState } }).__sfx.state().song,
          ),
        { timeout: 20_000, intervals: [50] },
      )
      .toBe(song);
  };

  for (let n = 1; n <= 10; n++)
    for (const phase of ['lobby', 'play', 'podium']) {
      // Twice round, the page hangs for a bar just before the song: Tone then has a bar line of the last
      // song's still to look at, which is what used to land on the new one and throw.
      await show(phase, SONG[phase]!, n === 2 || n === 3 ? STALL_MS : 0);
      await expect
        .poll(() => watched(page, 'peak'), { message: `${phase} ${n} is heard`, timeout: 15_000 })
        .toBeGreaterThan(AUDIBLE);
      expect(await watched(page, 'nodes')).toBeGreaterThan(20);
      await show('transition', null);
      await expect
        .poll(
          async () => ({
            nodes: await watched(page, 'nodes'),
            endless: await watched(page, 'endless'),
            events: await transportEvents(page),
          }),
          { message: `after ${phase} ${n}`, timeout: 5000 },
        )
        .toEqual({ nodes: 0, endless: TONE_KEEPS, events: 0 });
      await page.waitForTimeout(200); // the director's own fade timer
    }
  expect(errors).toEqual([]);
});
