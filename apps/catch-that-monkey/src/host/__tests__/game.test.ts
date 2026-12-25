// Host wiring (BUILD_PLAN CTM10; SPEC §2, §6.2, §6.9, §12.3–§12.6): a fake relay and manual clock and
// timers drive the real round machine and sim through game.ts. Screens go to each phone, the round
// setup and snapshots to the monkey alone, the head start freezes keepers, keeper sticks steer from
// the keeper's own facing, the monkey's seq is acked, no phone message ends a round, and the round runs
// lobby → results → lobby.
import { rngStream } from '@pcg/game-kit';
import type { HostRoom, PeerChange } from '@pcg/net-client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BTN_DIVE, CTM_PROTOCOL, type HostMsg, type PhoneMsg } from '../../shared/messages';
import type { CueName, Sfx } from '../../shared/sfx';
import { CHASE_TURN, wrapAngle } from '../../shared/input/steering';
import { decodeSnapshot } from '../../shared/viewer/codec';
import { createGame, type GameView, type LiveRound } from '../game';
import { createHostNet, type HostClientLike } from '../net';
import type { TimerEnv } from '../timers';

interface HarnessOptions {
  timeScale?: number;
  yaw?: number;
  sfx?: Partial<Sfx>;
}

function harness(opts: HarnessOptions = {}) {
  let t = 0;
  const msgCbs: ((from: string, d: unknown) => void)[] = [];
  const peerCbs: ((c: PeerChange) => void)[] = [];
  const sent: { to: string; msg: HostMsg }[] = [];
  const client: HostClientLike = {
    code: 'ABCD',
    status: 'open',
    start: () => Promise.resolve({ code: 'ABCD', reclaimed: false, roster: [] } as HostRoom),
    send: (data, to) => sent.push({ to: to ?? '*', msg: data as HostMsg }),
    kick: () => undefined,
    onMessage: (cb) => (msgCbs.push(cb), () => undefined),
    onPeer: (cb) => (peerCbs.push(cb), () => undefined),
    onRoom: () => () => undefined,
    getStats: () => ({ rttMs: 40 }) as ReturnType<HostClientLike['getStats']>,
  };
  const pending = new Map<number, { at: number; fn: () => void }>();
  let nextId = 1;
  const timerEnv: TimerEnv = {
    setTimeout: (fn, ms) => {
      const id = nextId++;
      pending.set(id, { at: t + ms, fn });
      return id;
    },
    clearTimeout: (h) => void pending.delete(h as number),
  };
  const cues: CueName[] = [];
  const rounds: LiveRound[] = [];
  const view: GameView = {
    tv: () => undefined,
    roundStarted: (r) => rounds.push(r),
    roundEnded: () => undefined,
    cameraYaw: () => opts.yaw ?? 0,
  };
  const game = createGame({
    net: createHostNet(client),
    view,
    sfx: { unlock() {}, cue: (c) => cues.push(c), music() {}, unlocked: false, ...opts.sfx },
    rng: rngStream(1, 'room'),
    now: () => t,
    timeScale: opts.timeScale ?? 1,
    timerEnv,
  });
  const msg = (from: string, m: PhoneMsg | unknown) => msgCbs.forEach((cb) => cb(from, m));
  /** Advances the clock `ms`, stepping the sim every tick and firing due timers. */
  const advance = (ms: number) => {
    const end = t + ms;
    while (t < end) {
      t = Math.min(end, t + 1000 / 60);
      game.tick();
      for (const [id, p] of [...pending]) {
        if (p.at <= t) {
          pending.delete(id);
          p.fn();
        }
      }
    }
  };
  const join = (id: string, name: string) => {
    peerCbs.forEach((cb) => cb({ event: 'joined', playerId: id, playerKey: `k-${id}` }));
    msg(id, { t: 'join', name, v: CTM_PROTOCOL });
  };
  const to = (id: string) => sent.filter((s) => s.to === id).map((s) => s.msg);
  const lastScreen = (id: string) => {
    const s = to(id).filter((m) => m.t === 'screen');
    return s.length ? (s[s.length - 1] as Extract<HostMsg, { t: 'screen' }>).screen : null;
  };
  return { game, msg, advance, join, sent, to, lastScreen, cues, rounds, now: () => t };
}

/** Three phones in, ready, started (the first Start shows How to play, skipped). */
function started(opts?: HarnessOptions) {
  const h = harness(opts);
  for (const [id, name] of [
    ['p1', 'Sam'],
    ['p2', 'Robin'],
    ['p3', 'Jo'],
  ] as const) {
    h.join(id, name);
    h.msg(id, { t: 'ready', ready: true });
  }
  h.msg('p1', { t: 'start' });
  h.msg('p1', { t: 'rulesSkip' });
  const round = h.game.round()!;
  return { ...h, round };
}

afterEach(() => void vi.restoreAllMocks());

describe('host wiring', () => {
  it('answers a join with joined and the lobby screen; an old phone gets outdated', () => {
    const h = harness();
    h.join('p1', 'Sam');
    expect(h.to('p1')[0]).toEqual({ t: 'joined', name: 'Sam' });
    expect(h.lastScreen('p1')?.kind).toBe('lobby');
    h.msg('p9', { t: 'join', name: 'Old' });
    expect(h.lastScreen('p9')?.kind).toBe('outdated');
    h.msg('p1', { t: 'nonsense' });
    expect(h.game.stats().dropped).toBe(1);
  });

  it('starts a round: the setup goes to the monkey alone, on the keeper count map', () => {
    const h = started();
    expect(h.game.room.state.phase).toBe('intro');
    const r = h.round;
    expect(r.keeperIds).toHaveLength(2);
    // 2 keepers play zoo-r3 (C3, SPEC #45).
    expect(r.setup.mapId).toBe('zoo-r3');
    const rounds = h.sent.filter((s) => s.msg.t === 'round');
    expect(rounds.map((s) => s.to)).toEqual([r.monkeyId]);
    for (const id of r.keeperIds) expect(h.lastScreen(id)?.kind).toBe('role');
  });

  it('freezes keepers in the head start, then steers them from their own facing after GO', () => {
    // The camera's yaw is no longer read: only the keeper's facing counts.
    const h = started({ yaw: -1 });
    const k = h.round.keeperIds[0]!;
    h.round.sim.state.keepers[0]!.facing = Math.PI / 2;
    h.advance(3100); // intro → head start
    expect(h.game.room.state.phase).toBe('headStart');
    const at = { ...h.round.sim.state.keepers[0]!.pos };
    h.msg(k, { t: 'in', s: [0, -100, 0, 0] }); // "up" on the phone
    for (let i = 0; i < 30; i++) {
      h.msg(k, { t: 'in', s: [0, -100, 0, 0] });
      h.advance(1000 / 30);
    }
    expect(h.round.sim.state.keepers[0]!.pos).toEqual(at);
    h.advance(10_100); // → GO
    expect(['go', 'chase']).toContain(h.game.room.state.phase);
    const before = { ...h.round.sim.state.keepers[0]!.pos };
    for (let i = 0; i < 30; i++) {
      h.msg(k, { t: 'in', s: [0, -100, 0, 0] });
      h.advance(1000 / 30);
    }
    const after = h.round.sim.state.keepers[0]!.pos;
    // Facing π/2 is east (+x): "up" runs straight on, east.
    expect(after.x - before.x).toBeGreaterThan(1.5);
    expect(Math.abs(after.z - before.z)).toBeLessThan(0.5);
  });

  it('a held right stick turns a keeper at the steady side rate, over the relay rate and ticks', () => {
    const h = started();
    const k = h.round.keeperIds[0]!;
    h.advance(3100 + 10_100);
    const keeper = () => h.round.sim.state.keepers[0]!;
    const f0 = keeper().facing;
    const t0 = h.round.sim.state.tick;
    for (let i = 0; i < 15; i++) {
      h.msg(k, { t: 'in', s: [100, 0, 0, 0] });
      h.advance(1000 / 30);
    }
    const turned = wrapAngle(keeper().facing - f0);
    const seconds = (h.round.sim.state.tick - t0) / 60;
    expect(turned).toBeCloseTo(-CHASE_TURN.sideRate * seconds, 1);
  });

  it('streams snapshots to the monkey only, acking its newest seq', () => {
    const h = started();
    const m = h.round.monkeyId;
    h.advance(3100);
    let seq = 0;
    for (let i = 0; i < 60; i++) {
      h.msg(m, { t: 'in', s: [100, 0, 0, ++seq] });
      h.advance(1000 / 60);
    }
    h.msg(m, { t: 'in', s: [100, 0, 0, 3] }); // a late old packet is ignored
    h.advance(200);
    const snaps = h.sent.filter((s) => s.msg.t === 'snap');
    expect(snaps.length).toBeGreaterThan(15);
    expect(new Set(snaps.map((s) => s.to))).toEqual(new Set([m]));
    const last = decodeSnapshot((snaps[snaps.length - 1]!.msg as { s: unknown }).s)!;
    expect(last.ack).toBe(seq);
    expect(last.phase).toBe('headStart');
    expect(last.clockMs).toBeGreaterThan(0);
    // The monkey runs in the head start (east).
    expect(h.round.sim.state.monkey.pos.x).toBeGreaterThan(
      h.round.sim.state.keepers[0]!.pos.x - 10,
    );
    expect(h.game.stats().ack).toBe(seq);
  });

  it('no phone message ends the round; forceCatch does, then results and the lobby', () => {
    const h = started({ timeScale: 4 });
    h.advance(4000); // intro 0.75 s + head start 2.5 s + GO
    expect(h.game.room.state.phase).toBe('chase');
    const all: unknown[] = [
      { t: 'join', name: 'X', v: CTM_PROTOCOL },
      { t: 'in', s: [0, 0, BTN_DIVE, 0] },
      { t: 'color', color: 'rose' },
      { t: 'look', look: 'woman' },
      { t: 'monkeyToggle', on: true },
      { t: 'ready', ready: false },
      { t: 'start' },
      { t: 'howToPlay' },
      { t: 'rulesNext' },
      { t: 'rulesSkip' },
      { t: 'continue' },
      { t: 'caught' },
      { t: 'snap', s: [] },
    ];
    for (const id of ['p1', 'p2', 'p3']) for (const m of all) h.msg(id, m);
    h.advance(100);
    expect(h.game.room.state.phase).toBe('chase');
    expect(h.round.sim.state.outcome).toBeNull();
    expect(h.game.forceCatch()).toBe(true);
    expect(h.game.room.state.phase).toBe('caught');
    expect(h.cues).toContain('thwomp');
    h.advance(1000); // catch cam 0.75 s
    expect(h.game.room.state.phase).toBe('results');
    expect(h.game.round()).toBeNull();
    h.advance(3000);
    expect(h.game.room.state.phase).toBe('lobby');
  });

  it('a round with no catch reaches time up on the scaled clock', () => {
    const h = started({ timeScale: 10 });
    h.advance(300 + 1000 + 100 + 8800); // intro, head start, GO, most of the 9 s round
    expect(h.game.room.state.phase).toBe('chase');
    h.advance(400);
    expect(h.game.room.state.lastRecord?.outcome).toBe('timeUp');
    expect(h.cues).toContain('alarmBell');
  });

  it('a real dive next to the monkey catches it', () => {
    const h = started({ timeScale: 4 });
    h.advance(4000);
    expect(h.game.room.state.phase).toBe('chase');
    const s = h.round.sim.state;
    const m = s.monkey.pos;
    // East of the monkey, facing west (toward it), stick idle: the dive goes along the facing.
    h.game.place(0, m.x + 1.3, m.z, -Math.PI / 2);
    const k = h.round.keeperIds[0]!;
    h.msg(k, { t: 'in', s: [0, 0, BTN_DIVE, 0] });
    h.msg(k, { t: 'in', s: [0, 0, 0, 0] });
    h.advance(600);
    expect(h.game.room.state.phase).toBe('caught');
    expect(h.cues).toContain('netWhoosh');
  });

  it.each(['music', 'cue'] as const)('a throwing sfx.%s() never stops the round', (method) => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const boom = new Error('audio broke');
    const h = started({
      timeScale: 4,
      sfx: {
        [method]: () => {
          throw boom;
        },
      },
    });
    h.advance(4000); // intro, head start, GO
    expect(h.game.room.state.phase).toBe('chase');
    for (const id of h.round.keeperIds) expect(h.lastScreen(id)?.kind).toBe('keeper');
    expect(log).toHaveBeenCalledWith(expect.any(String), boom);
    // Through the speed-ups and time up, back to the lobby.
    h.advance(30_000);
    expect(h.game.room.state.lastRecord?.outcome).toBe('timeUp');
    expect(h.game.room.state.phase).toBe('lobby');
  });
});
