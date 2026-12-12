// Test helpers for the round machine (SPEC §6.3, §12.3): a scripted RNG, a fake sim, players and
// a room driver that runs phone messages, peers, timers and sim events.
import type { Rng } from '@pcg/game-kit';
import type { MapDef, RoundLayout } from '../../../content/maps/types';
import type { PhoneMsg } from '../../../shared/messages';
import type { SimEvent } from '../../../shared/sim/types';
import { createRoom, type RoomOptions, type RoomSim, type SimTotals } from '../index';
import type { Effect, Player, TimerId } from '../types';

/**
 * A deterministic RNG. `pick` takes the first element unless `monkeys` names a player id to pick
 * next from a list of players (the monkey pick), so a test can script the SPEC §6.3 example.
 */
export function scriptRng(monkeys: string[] = []): Rng & { offered: string[][] } {
  const queue = [...monkeys];
  const offered: string[][] = [];
  return {
    offered,
    next: () => 0,
    int: (lo: number) => Math.floor(lo),
    pick<T>(xs: readonly T[]): T {
      if (xs.length === 0) throw new RangeError('pick: empty array');
      const first = xs[0] as unknown;
      if (typeof first === 'object' && first !== null && 'beenMonkey' in first) {
        const ids = (xs as unknown as Player[]).map((p) => p.id);
        offered.push(ids);
        const want = queue.shift();
        const i = want === undefined ? 0 : ids.indexOf(want);
        if (i < 0) throw new Error(`scripted monkey ${want} not offered: ${ids.join(',')}`);
        return xs[i]!;
      }
      return xs[0]!;
    },
  };
}

export function fakeSim(totals?: Partial<SimTotals>): RoomSim & { rolls: string[] } {
  const rolls: string[] = [];
  return {
    rolls,
    rollLayout(map: MapDef, seed: number): RoundLayout {
      rolls.push(map.id);
      return { seed, gates: { g1: 'open', g2: 'closed' }, vines: ['v1'], attempts: 1 };
    },
    totals: () => ({
      monkeyDistanceM: totals?.monkeyDistanceM ?? 0,
      keeperDistanceM: totals?.keeperDistanceM ?? [],
      keeperNearestMs: totals?.keeperNearestMs ?? [],
    }),
  };
}

/** A listed player with defaults, for the pure module tests. */
export function player(id: string, over: Partial<Player> = {}): Player {
  return {
    id,
    key: `k-${id}`,
    name: id,
    color: 'cobalt',
    look: 'man',
    lookRandom: true,
    monkeyToggle: false,
    beenMonkey: false,
    ready: false,
    connected: true,
    waiting: false,
    joinIndex: Number(id.replace(/\D/g, '')) || 0,
    ...over,
  };
}

export function driver(opts: Partial<Omit<RoomOptions, 'rng'>> & { monkeys?: string[] } = {}) {
  let clock = 0;
  const rng = scriptRng(opts.monkeys);
  const sim = opts.sim ?? fakeSim();
  const room = createRoom({ now: () => clock, ...opts, rng, sim });
  const d = {
    room,
    rng,
    sim,
    get state() {
      return room.state;
    },
    tick(ms: number) {
      clock += ms;
    },
    msg: (from: string, msg: PhoneMsg) => room.dispatch({ type: 'msg', from, msg }),
    peer: (event: 'joined' | 'left' | 'rejoined', id: string) =>
      room.dispatch({ type: 'peer', event, playerId: id, playerKey: `k-${id}` }),
    timer: (timer: TimerId) => room.dispatch({ type: 'timer', timer }),
    ev: (event: SimEvent) => room.dispatch({ type: 'sim', event }),
    /** Peer join + name. */
    join(id: string, name = id): Effect[] {
      return [...d.peer('joined', id), ...d.msg(id, { t: 'join', name, v: 1 })];
    },
    /** Joins p1..pn and readies them all. */
    lobby(n: number, toggles: string[] = []) {
      for (let i = 1; i <= n; i++) d.join(`p${i}`);
      for (let i = 1; i <= n; i++) d.msg(`p${i}`, { t: 'ready', ready: true });
      for (const id of toggles) d.msg(id, { t: 'monkeyToggle', on: true });
    },
    /** Leader starts; the rules overview is skipped the first time. */
    start(): Effect[] {
      const leader = room.state.leader!;
      const out = d.msg(leader, { t: 'start' });
      if (room.state.phase === 'howToPlay') return [...out, ...d.msg(leader, { t: 'rulesSkip' })];
      return out;
    },
    /** From the intro through the gate-open beat into the chase. */
    toChase() {
      d.timer('intro');
      d.timer('headStart');
      d.ev({ type: 'doorOpen', tick: 600 });
      d.timer('gateOpen');
    },
    /** A whole round ending by time up, then back to the lobby. */
    playRound() {
      d.start();
      d.toChase();
      d.ev({ type: 'timeUp', tick: 600 + 5400 });
      d.timer('ending');
      d.timer('results');
    },
  };
  return d;
}

export const ofType = <K extends Effect['type']>(effects: Effect[], type: K) =>
  effects.filter((e): e is Extract<Effect, { type: K }> => e.type === type);
