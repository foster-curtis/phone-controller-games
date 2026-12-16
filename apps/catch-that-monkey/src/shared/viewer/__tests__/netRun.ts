// A scripted host + monkey-phone run over simulated links (SPEC §12.5, BUILD_PLAN CTM2): the host
// runs the real sim at 60 Hz, applies the newest monkey input it has and streams snapshots at
// BALANCE.snapshotHz; the phone ticks its predictor once per 60 Hz frame, sends its input like the
// controller-kit sender (≤ 30 Hz, button edges at once) and reconciles each snapshot it receives.
// The viewer modules stay game-free; this test helper brings the game's sim.
import { createMonkeyPredictor } from '../../../controller/monkey/predict';
import { BALANCE } from '../../../content/balance';
import { FIXTURE_MAP } from '../../../content/maps';
import type { MapDef } from '../../../content/maps/types';
import { toZooMap } from '../../sim/map';
import { createSim, IDLE } from '../../sim/sim';
import type { Sim, StickInput } from '../../sim/types';
import { decodeSnapshot } from '../codec';
import { createInterpBuffer } from '../interp';
import { createNetSim, type NetSimOptions } from '../netsim';
import { snapshotOf } from '../fromSim';
import { createSnapshotStream } from '../stream';
import type { MonkeySnap, RoundSetup, Snapshot, SnapshotWire } from '../types';

export const TICK_MS = 1000 / BALANCE.tickHz;
const SEND_GAP_MS = 34;

export interface Frame {
  t: number;
  shown: MonkeySnap;
  error: number;
  /** |Δshown − vel·tick| since the previous frame: how far the correction moved the monkey. */
  jump: number;
  hostTick: number;
  /** The shown monkey's slide id (the predicted sim's), or null. */
  slide: string | null;
  /** The predictor's snap count so far. */
  snaps: number;
}

export interface RunResult {
  frames: Frame[];
  host: Sim;
  received: Snapshot[];
  /** Host time (ms) and tick of the forced catch, if any. */
  catchAt: { t: number; tick: number } | null;
  phoneState: () => ReturnType<ReturnType<typeof createMonkeyPredictor>['sim']>;
  /** Per frame, after reconciling: whether the phone's predicted sim shows the catch. */
  phoneCaughtAt: number | null;
  /** Snapshots the phone received with tick ≥ the catch tick, up to and including the first caught one. */
  snapsToCatch: number | null;
  pendingAfter: number;
}

export interface RunOptions {
  durationMs: number;
  /** The monkey's world stick at time t (ms), from what the phone shows (`me`, null before the first snapshot). */
  script(t: number, me: MonkeySnap | null): StickInput;
  /** The map (default the fixture). */
  map?: MapDef;
  /** Host keepers' sticks this tick (default idle). */
  keepers?(t: number, host: Sim): StickInput[];
  /** Called once per phone frame after it reconciled and predicted (test hooks on the host). */
  afterFrame?(t: number, host: Sim, phone: Sim | null): void;
  /** Called with every snapshot the phone receives, after reconciling it. */
  onSnapshot?(s: Snapshot, phone: Sim): void;
  up: NetSimOptions;
  down: NetSimOptions;
  /** Force a catch at this host time (ms). */
  catchAtMs?: number;
  /** Phone frames start this far after host ticks (ms), so they don't line up. */
  phase?: number;
}

export function makeSetup(seed = 7, def: MapDef = FIXTURE_MAP): { setup: RoundSetup; host: Sim } {
  const map = toZooMap(def);
  const host = createSim(map, 4);
  // Straight into the chase (the round machine's "GO!", §6.2): the chase starts at once.
  host.startChase();
  const setup: RoundSetup = {
    roundId: 1,
    mapId: def.id,
    keepers: [0, 1, 2, 3].map(() => ({ name: 'k', color: 'cobalt', look: 'man' as const })),
    seed,
    roundTicks: host.state.roundTicks,
  };
  return { setup, host };
}

export function runNet(opts: RunOptions): RunResult {
  const { setup, host } = makeSetup(7, opts.map);
  const up = createNetSim<[number, number, number, number]>(opts.up);
  const down = createNetSim<SnapshotWire>(opts.down);
  let now = 0;
  const predictor = createMonkeyPredictor(setup, undefined, () => now);
  const interp = createInterpBuffer({
    delayMs: BALANCE.interpDelayMs,
    tickMs: TICK_MS,
    now: () => now,
  });
  const stream = createSnapshotStream({ send: (w) => down.send(now, w), hz: BALANCE.snapshotHz });

  // Host state.
  let latest: [number, number, number, number] | null = null;
  let ack = 0;
  let catchAt: RunResult['catchAt'] = null;
  // Phone state.
  let seq = 0;
  let lastSent: number[] = [];
  let lastSendAt = -Infinity;
  let pendingSend = false;
  let prevShown: MonkeySnap | null = null;
  const frames: Frame[] = [];
  const received: Snapshot[] = [];
  let phoneCaughtAt: number | null = null;
  let snapsToCatch: number | null = null;
  let afterCatch = 0;

  let nextHost = 0;
  let nextPhone = opts.phase ?? 7.3;
  let curTuple: [number, number, number, number] = [0, 0, 0, 0];
  const sendNow = () => {
    up.send(now, curTuple);
    lastSent = curTuple;
    lastSendAt = now;
    pendingSend = false;
  };
  for (now = 0; now <= opts.durationMs; now += 0.25) {
    // The sender's timer: a paced change goes out SEND_GAP_MS after the last send.
    if (pendingSend && now - lastSendAt >= SEND_GAP_MS) sendNow();
    if (now >= nextHost) {
      nextHost += TICK_MS;
      for (const tuple of up.receive(now)) if (!latest || tuple[3] > latest[3]) latest = tuple;
      const monkey = latest
        ? { x: latest[0] / 100, z: latest[1] / 100, button: (latest[2] & 2) !== 0 }
        : IDLE;
      if (latest) ack = latest[3];
      if (opts.catchAtMs !== undefined && !catchAt && now >= opts.catchAtMs) {
        host.forceCatch();
        catchAt = { t: now, tick: host.state.tick };
      } else host.step({ monkey, keepers: opts.keepers?.(now, host) ?? [] });
      stream.offer(now, () =>
        snapshotOf(host.state, { roundId: setup.roundId, ack, tickMs: TICK_MS }),
      );
    }
    if (now >= nextPhone) {
      nextPhone += TICK_MS;
      for (const wire of down.receive(now)) {
        const s = decodeSnapshot(JSON.parse(JSON.stringify(wire)));
        if (!s) throw new Error('bad snapshot');
        received.push(s);
        predictor.reconcile(s);
        interp.push(s);
        opts.onSnapshot?.(s, predictor.sim()!);
        if (catchAt && s.tick >= catchAt.tick && snapsToCatch === null) {
          afterCatch++;
          if (s.outcome === 'caught') snapsToCatch = afterCatch;
        }
      }
      if (phoneCaughtAt === null && predictor.sim()?.state.outcome === 'caught')
        phoneCaughtAt = now;
      // One local tick per frame: read the stick, predict, send like the controller-kit sender.
      const me = predictor.sim() ? predictor.sample(now) : null;
      const stick = opts.script(now, me);
      seq++;
      predictor.input(stick, seq);
      curTuple = [Math.round(stick.x * 100), Math.round(stick.z * 100), stick.button ? 2 : 0, seq];
      if (curTuple[2] !== lastSent[2] || now - lastSendAt >= SEND_GAP_MS) sendNow();
      else pendingSend = true;
      if (predictor.sim()) {
        const shown = predictor.sample(now);
        let jump = 0;
        if (prevShown) {
          const dx = shown.pos.x - prevShown.pos.x - (shown.vel.x * TICK_MS) / 1000;
          const dz = shown.pos.z - prevShown.pos.z - (shown.vel.z * TICK_MS) / 1000;
          jump = Math.hypot(dx, dz);
        }
        prevShown = shown;
        frames.push({
          t: now,
          shown,
          error: predictor.error(),
          jump,
          hostTick: host.state.tick,
          slide: predictor.sim()!.state.monkey.move?.id ?? null,
          snaps: predictor.snaps,
        });
      }
      opts.afterFrame?.(now, host, predictor.sim());
    }
  }
  return {
    frames,
    host,
    received,
    catchAt,
    phoneState: () => predictor.sim(),
    phoneCaughtAt,
    snapsToCatch,
    pendingAfter: predictor.pending(),
  };
}

export function p95(xs: readonly number[]): number {
  const s = xs.slice().sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((s.length - 1) * 0.95))] ?? 0;
}
