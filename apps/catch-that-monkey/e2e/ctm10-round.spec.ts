// CTM10 (BUILD_PLAN CTM10; SPEC §2, §6.2–§6.9, §6.13, §12.5): a real round through the relay. Host
// + 3 phones join, one toggles "Let me be the monkey!", all Ready, the leader starts (How to play
// skipped). The monkey phone loads its chunk and draws; the keepers get controllers. Head start:
// keepers stay put in the sim and their quadrants are covered with no meter; "GO!". The monkey phone
// gets snapshots at ~20 Hz with its inputs acked (unacked stays bounded) and its stick moves the
// host's monkey. A real dive next to the monkey (debug placement) → caught, the full-screen shot on
// the TV, results, lobby. A second round with no catch reaches time up, then the lobby again.
// `?timeScale=4` runs every timer and the round 4× faster (§12.11; the sim still steps at 60 Hz),
// `?e2e=1` draws the TV at 640×360 for software GL (BUILD_PLAN §8).
import {
  closeContexts,
  expect,
  hook,
  keeperPhone,
  monkeyHooks,
  startWiredRound,
  test,
  type Host,
} from './helpers';

test.afterEach(closeContexts);

const phase = (host: Host) => hook(host, 'phase');

test('a round on real phones: head start, GO, a dive catches, results, lobby; then time up', async ({
  browser,
}) => {
  test.setTimeout(240_000);
  const { host, sam, robin, jo, phones } = await startWiredRound(browser);

  // Pick: Jo is the only volunteer, so the monkey. Keepers get the role reveal.
  await expect.poll(() => phase(host), { timeout: 10_000 }).toMatch(/intro|headStart/);
  const room = await hook(host, 'room');
  expect(room.round!.keepers).toHaveLength(2);
  expect(await hook(host, 'map')).toBe('zoo-r3'); // 2 keepers play zoo-r3 (C3)
  const monkeyId = room.round!.monkey;
  expect(await jo.page.evaluate(() => document.getElementById('app')?.dataset.playerId)).toBe(
    monkeyId,
  );

  // Head start: keepers frozen in the sim, quadrants covered, no meter.
  await expect.poll(() => phase(host), { timeout: 10_000 }).toBe('headStart');
  const a = (await hook(host, 'sim'))!;
  const spawn = { ...a.monkey.pos };
  for (const k of [sam, robin])
    await expect(k.page.locator('[data-screen=headStart]')).toBeVisible();
  await expect(host.page.locator('[data-tv=headStart]')).toContainText('Hats off in');
  await expect(host.page.locator('[data-role=meter]:visible')).toHaveCount(0);
  expect((await hook(host, 'tv'))!.covered).toBe(true);
  await host.page.waitForTimeout(600);
  const b = (await hook(host, 'sim'))!;
  if (b.simPhase === 'headStart') {
    b.keepers.forEach((k, i) => expect(k.pos).toEqual(a.keepers[i]!.pos));
  }
  // The monkey's phone loaded its lazy chunk and draws the zoo.
  await expect
    .poll(async () => (await monkeyHooks(jo))?.stats.frames ?? 0, { timeout: 30_000 })
    .toBeGreaterThan(5);
  expect(jo.requests.some((u) => /three/i.test(u))).toBe(true);
  expect((await monkeyHooks(jo))!.stats.mapId).toBe('zoo-r3');

  // "GO!": the views open, keeper controllers live.
  await expect.poll(() => phase(host), { timeout: 15_000 }).toMatch(/go|chase/);
  await expect.poll(async () => (await hook(host, 'tv'))!.covered).toBe(false);
  for (const k of [sam, robin]) await expect(k.page.locator('[data-screen=keeper]')).toBeVisible();
  await host.page.screenshot({ path: 'e2e/__screens__/ctm10-chase.png' });
  await jo.page.screenshot({ path: 'e2e/__screens__/ctm10-monkey-phone.png' });

  // The stream: ~20 Hz snapshots on the monkey phone, its inputs acked, unacked bounded (C3 saw
  // 0 Hz and 600 unacked on /spike).
  await expect
    .poll(
      async () => {
        const hz = (await monkeyHooks(jo))?.stats.snapHz ?? 0;
        return hz >= 12 && hz <= 26 ? 'in range' : hz;
      },
      { timeout: 15_000 },
    )
    .toBe('in range');
  const unacked = async () => {
    const t = (await monkeyHooks(jo))?.debugText ?? '';
    return Number(/unacked (\d+)/.exec(t)?.[1] ?? NaN);
  };
  await expect.poll(unacked, { timeout: 10_000 }).toBeLessThan(60);
  const st = await hook(host, 'stats');
  expect(st.ack).toBeGreaterThan(0);
  expect(st.snapshotsSent).toBeGreaterThan(20);

  // The monkey's stick moves the host's monkey.
  await jo.page.keyboard.down('ArrowUp');
  await expect
    .poll(
      async () => {
        const p = (await hook(host, 'sim'))!.monkey.pos;
        return Math.hypot(p.x - spawn.x, p.z - spawn.z);
      },
      { timeout: 3000 },
    )
    .toBeGreaterThan(0.5);
  await jo.page.keyboard.up('ArrowUp');
  expect(await unacked()).toBeLessThan(60);

  // A real dive: keeper 0 one dive-length east of the monkey, facing it, taps DIVE on the phone.
  expect(await hook(host, 'phase')).toBe('chase');
  await hook(host, 'place', -1, spawn.x, spawn.z);
  await hook(host, 'place', 0, spawn.x + 1.3, spawn.z, -Math.PI / 2);
  const diver = await keeperPhone(host, phones, 0);
  // Real-time ending timers while the checks below run (debug `setTimeScale`), then 4× again.
  await hook(host, 'setTimeScale', 1);
  await diver.page.locator('[data-action=dive]').click();
  await expect.poll(() => phase(host), { timeout: 5000 }).toBe('caught');
  await host.page.screenshot({ path: 'e2e/__screens__/ctm10-caught.png' });
  expect((await hook(host, 'room')).lastRecord!.catcherId).toBe(
    (await hook(host, 'room')).round!.keepers[0],
  );
  await expect(host.page.locator('[data-tv=caught]')).toContainText('Caught!');
  expect((await hook(host, 'tv'))!.shot).toBe(true);
  for (const k of [sam, robin]) await expect(k.page.locator('[data-screen=caught]')).toBeVisible();
  await expect(jo.page.locator('.m-banner')).toHaveText('Caught!');
  await hook(host, 'setTimeScale', 4);

  // Results, then the lobby with the same players.
  await expect.poll(() => phase(host), { timeout: 10_000 }).toBe('results');
  await expect(host.page.locator('[data-tv=results]')).toBeVisible();
  for (const p of phones) await expect(p.page.locator('[data-screen=results]')).toBeVisible();
  await expect.poll(() => phase(host), { timeout: 15_000 }).toBe('lobby');
  for (const p of phones) await expect(p.page.locator('[data-screen=lobby]')).toBeVisible();

  // Round 2: nobody catches; the scaled clock runs out.
  await sam.page.locator('[data-action=start]').click();
  await expect.poll(() => phase(host), { timeout: 10_000 }).toMatch(/intro|headStart|go|chase/);
  await expect
    .poll(async () => (await hook(host, 'room')).lastRecord?.outcome ?? null, {
      timeout: 60_000,
    })
    .toBe('timeUp');
  await expect.poll(() => phase(host), { timeout: 30_000 }).toBe('lobby');

  for (const p of [host, ...phones]) expect(p.errors).toEqual([]);
});
