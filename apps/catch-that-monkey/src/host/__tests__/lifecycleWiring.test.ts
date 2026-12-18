// Lifecycle wiring (SPEC §6.14; BUILD_PLAN CTM11, §8 monkeyStallMs): game.ts turns the monkey's
// silence into a stall pause and its next input into the resume, sends a returning monkey its round
// setup again, moves a rejoined keeper's inputs to its new id, and pauses on a hidden host tab.
import { rngStream, type VisibilityDoc } from '@pcg/game-kit';
import type { HostRoom, PeerChange } from '@pcg/net-client';
import { describe, expect, it } from 'vitest';
import { BALANCE } from '../../content/balance';
import { CTM_PROTOCOL, type HostMsg, type PhoneMsg } from '../../shared/messages';
import { createGame } from '../game';
import { createHostNet, type HostClientLike } from '../net';
import type { TimerEnv } from '../timers';

function fakeDoc() {
  let state: DocumentVisibilityState = 'visible';
  const cbs: (() => void)[] = [];
  const doc: VisibilityDoc = {
    get visibilityState() {
      return state;
    },
    addEventListener: (_: string, cb: () => void) => void cbs.push(cb),
    removeEventListener: () => undefined,
  } as unknown as VisibilityDoc;
  return {
    doc,
    set(v: DocumentVisibilityState) {
      state = v;
      cbs.forEach((cb) => cb());
    },
  };
}

function harness(doc: VisibilityDoc | null = null) {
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
  const game = createGame({
    net: createHostNet(client),
    view: { tv() {}, roundStarted() {}, roundEnded() {}, cameraYaw: () => 0 },
    sfx: { unlock() {}, cue() {}, music() {}, unlocked: false },
    rng: rngStream(1, 'room'),
    now: () => t,
    timeScale: 4,
    timerEnv,
    doc,
  });
  const msg = (from: string, m: PhoneMsg) => msgCbs.forEach((cb) => cb(from, m));
  const peer = (c: PeerChange) => peerCbs.forEach((cb) => cb(c));
  let seq = 0;
  /** Advances `ms`, one tick at a time; `feed` makes the monkey send input every tick. */
  const advance = (ms: number, feed = false) => {
    const end = t + ms;
    while (t < end) {
      t = Math.min(end, t + 1000 / 60);
      const r = game.round();
      if (feed && r) msg(r.monkeyId, { t: 'in', s: [0, 0, 0, ++seq] });
      game.tick();
      for (const [id, p] of [...pending]) {
        if (p.at <= t) {
          pending.delete(id);
          p.fn();
        }
      }
    }
  };
  for (const id of ['p1', 'p2', 'p3']) {
    peer({ event: 'joined', playerId: id, playerKey: `k-${id}` });
    msg(id, { t: 'join', name: id, v: CTM_PROTOCOL });
    msg(id, { t: 'ready', ready: true });
  }
  msg('p1', { t: 'start' });
  msg('p1', { t: 'rulesSkip' });
  const phase = () => game.room.state.phase;
  return { game, msg, peer, advance, sent, phase };
}

describe('lifecycle wiring (SPEC §6.14)', () => {
  it(`a monkey silent for ${BALANCE.monkeyStallMs} ms pauses the round; its next input resumes it`, () => {
    const h = harness();
    h.advance(4000, true); // into the chase, the monkey sending all along
    expect(h.phase()).toBe('chase');
    h.advance(BALANCE.monkeyStallMs - 200);
    expect(h.phase()).toBe('chase');
    h.advance(400);
    expect(h.phase()).toBe('paused');
    const ticks = h.game.round()!.sim.state.tick;
    h.advance(500);
    expect(h.game.round()!.sim.state.tick).toBe(ticks); // frozen
    h.advance(1000 / 60, true);
    expect(h.phase()).toBe('resume');
    h.advance(1000, true); // 3 s / timeScale 4
    expect(h.phase()).toBe('chase');
    expect(h.game.round()!.sim.state.tick).toBeGreaterThan(ticks);
  });

  it('a monkey that never sent input is not stalled (the relay drop covers it)', () => {
    const h = harness();
    h.advance(6000);
    expect(h.phase()).not.toBe('paused');
  });

  it('a returning monkey gets its round setup again', () => {
    const h = harness();
    h.advance(4000, true);
    const monkey = h.game.round()!.monkeyId;
    const rounds = () => h.sent.filter((s) => s.to === monkey && s.msg.t === 'round').length;
    const before = rounds();
    h.peer({ event: 'left', playerId: monkey, playerKey: `k-${monkey}` });
    expect(h.phase()).toBe('paused');
    h.peer({ event: 'rejoined', playerId: monkey, playerKey: `k-${monkey}` });
    h.msg(monkey, { t: 'join', name: monkey, v: CTM_PROTOCOL });
    expect(rounds()).toBe(before + 1);
    expect(h.phase()).toBe('resume');
  });

  it('a keeper back under a new relay id drives its body again', () => {
    const h = harness();
    h.advance(4000, true);
    const r = h.game.round()!;
    const old = r.keeperIds[0]!;
    h.peer({ event: 'left', playerId: old, playerKey: `k-${old}` });
    h.peer({ event: 'joined', playerId: 'p7', playerKey: `k-${old}` });
    expect(h.game.round()!.keeperIds[0]).toBe('p7');
    const x0 = r.sim.state.keepers[0]!.pos.x;
    for (let i = 0; i < 30; i++) {
      h.msg('p7', { t: 'in', s: [1000, 0, 0, 0] });
      h.advance(1000 / 60, true);
    }
    expect(r.sim.state.keepers[0]!.pos.x).not.toBeCloseTo(x0, 2);
  });

  it('a hidden host tab pauses the round; shown again, it resumes', async () => {
    const d = fakeDoc();
    const h = harness(d.doc);
    h.advance(4000, true);
    d.set('hidden');
    await Promise.resolve();
    expect(h.phase()).toBe('paused');
    const last = h.sent.filter((s) => s.to === 'p2' && s.msg.t === 'screen').at(-1)!.msg;
    expect(last).toEqual({ t: 'screen', screen: { kind: 'paused', endsInMs: 0, reason: 'tv' } });
    d.set('visible');
    await Promise.resolve();
    expect(h.phase()).toBe('resume');
  });
});
