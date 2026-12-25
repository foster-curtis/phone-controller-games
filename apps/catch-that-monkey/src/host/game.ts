// The TV's game wiring (SPEC §2, §6.2–§6.9, §12.3–§12.6; BUILD_PLAN CTM10): phone messages (already
// shape-checked by net.ts) and relay peer changes go to the round machine, whose effects this file
// runs: per-phone screens, the TV view, phase timers, the sim (built on `startRound`, stepped from
// the head start, "GO!" on `startChase`, dropped on `endRound`), sound cues and kicks. Each fixed
// step turns the inputs into sim inputs (keeper sticks through `chase` steering from that keeper's
// own facing, §12.6, the monkey's world stick as is with its `seq` acked, debug bots), steps the sim, feeds
// its events back to the room, and offers a snapshot to the monkey's phone only. Lifecycle (§6.14,
// CTM11): the monkey's silence for `monkeyStallMs` is a `monkeyStall`, its next input a
// `monkeyInput`; a pause lets a slide in progress finish first; a returning monkey gets its round
// setup again; a rejoin under a new relay id moves that player's inputs (`rekey`); the host tab's
// visibility (`watchVisibility`) is the `hidden` event. No canvas or UI: main.ts owns the canvas,
// the TV UI and the loop; this file is testable with a fake relay.
import { watchVisibility, type Rng, type VisibilityDoc } from '@pcg/game-kit';
import { BALANCE, TICK_S, ticks } from '../content/balance';
import { mapById } from '../content/maps';
import {
  BTN_DIVE,
  cleanName,
  joinOutdated,
  STICK_SCALE,
  type InputTuple,
  type KeeperLook,
} from '../shared/messages';
import { createBotSet, fillBotInputs, type BotSet } from '../shared/bots';
import { createSteering, steerYaw, type Steering } from '../shared/input/steering';
import type { CueName, MusicState, Sfx } from '../shared/sfx';
import { toZooMap, type ZooMap } from '../shared/sim/map';
import { createSim, IDLE, snapshot } from '../shared/sim/sim';
import type {
  InputSourceKind,
  Inputs,
  Sim,
  SimEvent,
  SimState,
  StickInput,
} from '../shared/sim/types';
import type { PlayerColorId } from '../shared/theme';
import { snapshotOf } from '../shared/viewer/fromSim';
import { createSnapshotStream, type SnapshotStream } from '../shared/viewer/stream';
import type { RoundSetup } from '../shared/viewer/types';
import { TICK_MS } from './loop';
import type { HostNet } from './net';
import { createRoom, type RoomMachine } from './round';
import type { Effect, Player, RoundEvent, TvView } from './round/types';
import { simEventCues, viewCues } from './sfx';
import { createTimers, type TimerEnv, type Timers } from './timers';

/** The platform's stale-input rule (§12.6): a keeper silent this long counts as idle. */
export const KEEPER_STALE_MS = 250;

/** The round in play, as the presentation needs it. */
export interface LiveRound {
  /** The setup sent to the monkey (its `roundTicks` is the sim's, `?timeScale=` included). */
  setup: RoundSetup;
  sim: Sim;
  map: ZooMap;
  monkeyId: string;
  /** Sim keeper index order. */
  keeperIds: string[];
  colors: PlayerColorId[];
  looks: KeeperLook[];
}

/** What the wiring asks of the presentation (main.ts; tests pass a stub). */
export interface GameView {
  /** A new TV view from the round machine. */
  tv(view: TvView): void;
  /** `startRound`: build the round's renderer. */
  roundStarted(round: LiveRound): void;
  /** `endRound`: drop it. */
  roundEnded(): void;
  /** A keeper's camera yaw (the stick's frame in every steering mode but `chase`, §12.6). */
  cameraYaw(keeper: number): number;
}

export interface GameOptions {
  net: HostNet;
  view: GameView;
  sfx: Sfx;
  rng: Rng;
  /** Monotonic ms. */
  now: () => number;
  /** Debug params (§12.11); all neutral outside debug. */
  timeScale?: number;
  mapId?: string | null;
  bots?: number;
  timerEnv?: TimerEnv;
  /** The page whose visibility pauses the round (§6.14). Default `document` when there is one. */
  doc?: VisibilityDoc | null;
}

export interface GameStats {
  ticks: number;
  snapshotsSent: number;
  lastSnapshotBytes: number;
  monkeyInputs: number;
  /** The last monkey `seq` applied (acked in each snapshot). */
  ack: number;
  keeperInputs: number;
  dropped: number;
}

export interface Game {
  readonly room: RoomMachine;
  readonly timers: Timers;
  /** One fixed sim step (a no-op outside a running round). */
  tick(): void;
  round(): LiveRound | null;
  /** The state before the last step, for render interpolation. */
  prev(): SimState | null;
  /** The view the round machine last sent. */
  view(): TvView;
  /** Debug: the nearest keeper nets the monkey on the spot (only in the chase). */
  forceCatch(): boolean;
  /** Debug: moves a body (-1 the monkey, else a keeper index) and turns it to `facing`. */
  place(body: number, x: number, z: number, facing?: number): boolean;
  /** Debug: extra speed for timers started from now and the next round's length. */
  setTimeScale(k: number): void;
  stats(): GameStats;
  dispose(): void;
}

interface KeeperIn {
  s: InputTuple;
  at: number;
  /** DIVE went down since the last step read it (a quick tap must reach the sim). */
  pressed: boolean;
}

export function createGame(opts: GameOptions): Game {
  const { net, view, sfx, now } = opts;
  const baseScale = opts.timeScale && opts.timeScale > 0 ? opts.timeScale : 1;
  const room = createRoom({
    rng: opts.rng,
    now,
    sim: {
      totals: () => {
        const s = live?.sim.state;
        return {
          monkeyDistanceM: s?.monkey.distance ?? 0,
          keeperDistanceM: s?.keepers.map((k) => k.distance) ?? [],
          keeperNearestMs: s?.stats.nearestTicks.map((t) => t * TICK_MS) ?? [],
        };
      },
    },
    timeScale: baseScale,
    ...(opts.mapId ? { mapId: opts.mapId } : {}),
    bots: opts.bots ?? 0,
  });
  const timers = createTimers((timer) => dispatch({ type: 'timer', timer }), opts.timerEnv);

  let live: LiveRound | null = null;
  let prev: SimState | null = null;
  let running = false;
  let bots: BotSet | null = null;
  let steering: Steering[] = [];
  let lastView: TvView = room.tvView();
  let lastViewKind = '';
  let music: MusicState = 'off';
  const keeperIn = new Map<string, KeeperIn>();
  let monkeyIn: InputTuple | null = null;
  let monkeySeq = 0;
  /** When the monkey's last input arrived this round (null before its first: no stall yet). */
  let monkeyAt: number | null = null;
  /** Paused with a body still on a slide: the sim steps (idle inputs) until it lands (§6.14). */
  let draining = false;
  const stats: GameStats = {
    ticks: 0,
    snapshotsSent: 0,
    lastSnapshotBytes: 0,
    monkeyInputs: 0,
    ack: 0,
    keeperInputs: 0,
    dropped: 0,
  };
  const stream: SnapshotStream = createSnapshotStream({
    hz: BALANCE.snapshotHz,
    send: (wire) => {
      if (!live) return;
      net.snap(live.monkeyId, wire);
      stats.snapshotsSent++;
      stats.lastSnapshotBytes = JSON.stringify(wire).length;
    },
  });

  // ---- effects ----

  function dispatch(event: RoundEvent): void {
    run(room.dispatch(event));
  }

  function run(effects: readonly Effect[]): void {
    for (const e of effects) effect(e);
  }

  /** Sound is decoration: a throwing audio call is logged and never aborts the effects after it. */
  function audio(play: () => void): void {
    try {
      play();
    } catch (e) {
      console.error('Catch That Monkey!: audio failed', e);
    }
  }

  function cue(name: CueName): void {
    audio(() => sfx.cue(name));
  }

  function playMusic(state: MusicState): void {
    music = state;
    audio(() => sfx.music(state));
  }

  function effect(e: Effect): void {
    switch (e.type) {
      case 'screen':
        net.screen(e.to, e.screen);
        return;
      case 'tv':
        lastView = e.view;
        if (e.view.kind !== lastViewKind) {
          lastViewKind = e.view.kind;
          for (const c of viewCues(e.view, live?.keeperIds.length ?? 0)) cue(c);
        }
        view.tv(e.view);
        return;
      case 'startTimer':
        timers.start(e.timer, e.ms);
        return;
      case 'clearTimer':
        timers.clear(e.timer);
        return;
      case 'startRound':
        startRound(e.setup, e.monkey);
        return;
      case 'startChase':
        if (live) for (const ev of live.sim.startChase()) simEvent(ev);
        return;
      case 'simRunning':
        if (!e.running && running && live && sliding(live.sim.state)) draining = true;
        running = e.running;
        if (running) {
          draining = false;
          // Stall time counts from here: a pause or the intro is no silence of the monkey's.
          if (monkeyAt !== null) monkeyAt = now();
        }
        return;
      case 'endRound':
        endRound();
        return;
      case 'sfx':
        cue(e.cue);
        return;
      case 'music':
        playMusic(e.state);
        return;
      case 'kick':
        net.kick(e.to);
        return;
      case 'rekey':
        rekey(e.from, e.to);
        return;
    }
  }

  function sliding(s: SimState): boolean {
    return s.monkey.move !== null || s.keepers.some((k) => k.slide !== null);
  }

  /** A player back under a new relay id keeps its body and inputs (§6.14). */
  function rekey(from: string, to: string): void {
    const k = keeperIn.get(from);
    keeperIn.delete(from);
    if (k) keeperIn.set(to, k);
    if (!live) return;
    if (live.monkeyId === from) live.monkeyId = to;
    live.keeperIds = live.keeperIds.map((id) => (id === from ? to : id));
  }

  function player(id: string): Player | undefined {
    return room.state.players.find((p) => p.id === id);
  }

  function startRound(setup: RoundSetup, monkeyId: string): void {
    endRound();
    const def = mapById(setup.mapId);
    const r = room.state.round;
    if (!def || !r) return;
    const map = toZooMap(def);
    // `?timeScale=` shortens the round itself; the sim still steps at 60 Hz (§12.11).
    const scale = baseScale * timers.extra;
    const sim = createSim(map, setup.keepers.length, { roundS: BALANCE.roundS / scale });
    const sent: RoundSetup = { ...setup, roundTicks: sim.state.roundTicks };
    const keeperIds = [...r.keepers];
    const sources = r.sources ?? {
      monkey: 'human' as InputSourceKind,
      keepers: keeperIds.map(() => 'human' as InputSourceKind),
    };
    const botKeepers = sources.keepers.flatMap((k, i) => (k === 'bot' ? [i] : []));
    bots =
      sources.monkey === 'bot' || botKeepers.length > 0
        ? createBotSet(sim, {
            seed: setup.seed,
            humanMonkey: sources.monkey !== 'bot',
            humanKeepers: keeperIds.map((_, i) => i).filter((i) => !botKeepers.includes(i)),
          })
        : null;
    live = {
      setup: sent,
      sim,
      map,
      monkeyId,
      keeperIds,
      colors: keeperIds.map((id) => player(id)?.color ?? 'cobalt'),
      looks: keeperIds.map((id) => player(id)?.look ?? 'man'),
    };
    prev = snapshot(sim.state);
    running = false;
    draining = false;
    monkeyIn = null;
    monkeySeq = 0;
    monkeyAt = null;
    stats.ack = 0;
    keeperIn.clear();
    steering = sim.state.keepers.map((k) => createSteering(k.facing));
    stream.reset();
    if (sources.monkey !== 'bot') net.round(monkeyId, sent);
    view.roundStarted(live);
  }

  function endRound(): void {
    if (!live) return;
    live = null;
    prev = null;
    running = false;
    draining = false;
    bots = null;
    steering = [];
    view.roundEnded();
  }

  function simEvent(ev: SimEvent): void {
    for (const c of simEventCues(ev)) cue(c);
    dispatch({ type: 'sim', event: ev });
  }

  // ---- inputs ----

  function onMsg(from: string, msg: Parameters<Parameters<HostNet['onMsg']>[0]>[1]): void {
    if (msg.t === 'in') {
      const s = msg.s;
      if (live && from === live.monkeyId) {
        // Newest seq wins; an old packet arriving late never rewinds the monkey (§12.5).
        if (s[3] > monkeySeq) {
          monkeySeq = s[3];
          monkeyIn = s;
          stats.monkeyInputs++;
        }
        monkeyAt = now();
        if (room.state.phase === 'paused') dispatch({ type: 'monkeyInput' });
        return;
      }
      const prevIn = keeperIn.get(from);
      const down = (s[2] & BTN_DIVE) !== 0;
      keeperIn.set(from, {
        s,
        at: now(),
        pressed: (prevIn?.pressed ?? false) || (down && !((prevIn?.s[2] ?? 0) & BTN_DIVE)),
      });
      stats.keeperInputs++;
      return; // inputs never go through the round machine (§12.3)
    }
    if (msg.t === 'join' && !joinOutdated(msg)) {
      const name = cleanName(msg.name);
      if (name) net.joined(from, name);
      if (live && from === live.monkeyId) {
        // A reloaded monkey phone counts its seq from 1 again and needs the setup again (its
        // round store is new; the same round id is ignored by a phone that kept it).
        monkeySeq = 0;
        if (room.state.round?.sources?.monkey !== 'bot') net.round(live.monkeyId, live.setup);
      }
    }
    dispatch({ type: 'msg', from, msg });
  }

  function keeperInput(i: number, id: string, kind: InputSourceKind): StickInput {
    const st = steering[i];
    const k = live?.sim.state.keepers[i];
    if (kind !== 'human' || !st || !k) return IDLE;
    const yaw = steerYaw(st, k.facing, view.cameraYaw(i));
    const rec = keeperIn.get(id);
    if (!rec || now() - rec.at > KEEPER_STALE_MS) {
      st.update({ x: 0, y: 0 }, yaw, TICK_S);
      return IDLE;
    }
    const w = st.update({ x: rec.s[0] / STICK_SCALE, y: rec.s[1] / STICK_SCALE }, yaw, TICK_S);
    const button = (rec.s[2] & BTN_DIVE) !== 0 || rec.pressed;
    rec.pressed = false;
    return { x: w.x, z: w.z, button };
  }

  function readInputs(round: LiveRound): Inputs {
    const sources = room.state.round?.sources;
    const inputs: Inputs = {
      monkey:
        sources?.monkey === 'human' && monkeyIn
          ? { x: monkeyIn[0] / STICK_SCALE, z: monkeyIn[1] / STICK_SCALE, button: false }
          : IDLE,
      keepers: round.keeperIds.map((id, i) => keeperInput(i, id, sources?.keepers[i] ?? 'human')),
    };
    if (monkeyIn && sources?.monkey === 'human') stats.ack = monkeySeq;
    if (bots) fillBotInputs(bots, round.sim.state, inputs);
    return inputs;
  }

  /** The chase loop speeds up at 60 s and 30 s left (§6.16), on the round's own (scaled) clock. */
  function musicFor(s: SimState): void {
    if (s.simPhase !== 'chase' || music === 'off') return;
    const left = s.chaseStartTick + s.roundTicks - s.tick;
    const scale = s.roundTicks / ticks(BALANCE.roundS);
    const [fast, faster] = BALANCE.musicSpeedUpsS.map((sec) => ticks(sec) * scale);
    const want: MusicState =
      left <= (faster ?? 0) ? 'chaseFaster' : left <= (fast ?? 0) ? 'chaseFast' : 'chase';
    if (want !== music) playMusic(want);
  }

  /** The stall rule (§6.14, BUILD_PLAN §8): real ms of monkey silence, never time-scaled. */
  function checkStall(): void {
    const sources = room.state.round?.sources;
    if (sources?.monkey !== 'human' || monkeyAt === null) return;
    if (now() - monkeyAt > BALANCE.monkeyStallMs) dispatch({ type: 'monkeyStall' });
  }

  function tick(): void {
    const round = live;
    if (!round) return;
    if (running) {
      checkStall();
      if (!running || live !== round) return;
    } else if (draining && !sliding(round.sim.state)) {
      draining = false;
    }
    if (!running && !draining) return;
    const sim = round.sim;
    const inputs: Inputs = running
      ? readInputs(round)
      : { monkey: IDLE, keepers: round.keeperIds.map(() => IDLE) };
    prev = snapshot(sim.state);
    const events = sim.step(inputs);
    stats.ticks++;
    for (const ev of events) {
      simEvent(ev);
      if (live !== round) return; // the round ended under us
    }
    musicFor(sim.state);
    // Encoding happens here, after the step, never on the render path (BUILD_PLAN CTM10 risks).
    const sources = room.state.round?.sources;
    if (sources?.monkey !== 'human') return;
    stream.offer(now(), () => {
      const v = sim.state.simPhase === 'headStart' ? room.tvView() : null;
      return snapshotOf(sim.state, {
        roundId: round.setup.roundId,
        ack: stats.ack,
        tickMs: TICK_MS,
        headStartLeftMs: v?.kind === 'headStart' ? v.endsInMs : 0,
        connected: sources.keepers.map((k) => k !== 'idle'),
      });
    });
  }

  const doc =
    opts.doc === undefined
      ? ((globalThis as { document?: VisibilityDoc }).document ?? null)
      : opts.doc;
  const offs = [
    ...(doc
      ? [
          // A microtask: the first call comes at once, before the caller holds the game.
          watchVisibility(
            (visible) => queueMicrotask(() => dispatch({ type: 'hidden', hidden: !visible })),
            doc,
          ),
        ]
      : []),
    net.onMsg(onMsg),
    net.onPeer((c) =>
      dispatch({ type: 'peer', event: c.event, playerId: c.playerId, playerKey: c.playerKey }),
    ),
    net.onRoom((r) => dispatch({ type: 'room', code: r.code })),
  ];

  return {
    room,
    timers,
    tick,
    round: () => live,
    prev: () => prev,
    view: () => lastView,
    forceCatch() {
      const sim = live?.sim;
      if (!sim || sim.state.simPhase !== 'chase') return false;
      sim.forceCatch();
      const s = sim.state;
      if (s.outcome !== 'caught') return false;
      // forceCatch runs outside step(), so it emits nothing (BUILD_PLAN §8 [CTM1]): report it here.
      simEvent({ type: 'catch', tick: s.tick, keeper: s.caughtBy, at: s.netPos ?? s.monkey.pos });
      return true;
    },
    place(body, x, z, facing) {
      const s = live?.sim.state;
      const b = !s ? undefined : body < 0 ? s.monkey : s.keepers[body];
      if (!b) return false;
      b.pos = { x, z };
      b.vel = { x: 0, z: 0 };
      b.cmd = { x: 0, z: 0 };
      if (facing !== undefined) b.facing = facing;
      return true;
    },
    setTimeScale(k) {
      if (k > 0) timers.extra = Math.min(20, Math.max(0.05, k / baseScale));
    },
    stats: () => ({ ...stats, dropped: net.dropped }),
    dispose() {
      for (const off of offs) off();
      timers.clearAll();
    },
  };
}
