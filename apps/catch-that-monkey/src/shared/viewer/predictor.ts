// The monkey's client-side prediction (SPEC §2, decision #34, §12.5). Every local input runs one
// tick of the injected sim at once and is logged by `seq`. On each host snapshot the sim is rebuilt
// from it (`restore`: the host's monkey, keepers at their snapshot positions), every input up to
// `ack` is dropped, the rest are replayed, and the gap between what was on screen and the new
// prediction becomes a correction offset that decays exponentially (`rate` per second), or is
// dropped at once (a snap) above `snapM`, at an ending, or after a gap longer than `gapMs` (a
// backgrounded phone, SPEC BUILD_PLAN CTM2 risks), or when the shown and the new prediction disagree
// on a committed move (a slide one side took and the other didn't: easing would drag the monkey off
// the lane or through a ledge, so it snaps, SPEC §6.5, §12.5). The host still decides every catch: the
// predictor never judges one, it shows the host's. No game imports: the sim comes in as functions.
import type { MonkeySnap, PredictInput, Predictor, Snapshot, V2 } from './types';

/** No snapshot or frame for this long → resync (snap) instead of easing. Milliseconds. */
export const RESYNC_GAP_MS = 500;

export interface PredictorOptions<S> {
  /** A runnable sim from a host snapshot (the snapshot is the source of truth). */
  restore(snapshot: Snapshot): S;
  /** One sim tick with the monkey's input. */
  step(sim: S, input: PredictInput): void;
  /** The sim's monkey right now (read only; the predictor copies what it returns). */
  monkey(sim: S): MonkeySnap;
  /** The sim's tick (the phone's predicted host tick). */
  tick(sim: S): number;
  correction: {
    /** BALANCE.predictSnapM. */
    snapM: number;
    /** BALANCE.predictCorrectRate, 1/s. */
    rate: number;
    /** Default RESYNC_GAP_MS. */
    gapMs?: number;
  };
  /** Clock for the gap check in `reconcile`; default `performance.now`. */
  now?: () => number;
  /** Unacked inputs kept at most (default 600, 10 s at 60 Hz); older ones are dropped. */
  maxLog?: number;
}

export interface PredictorImpl<S> extends Predictor {
  /** The predicted sim, or null before the first snapshot. */
  sim(): S | null;
  /** Predicted tick, or -1 before the first snapshot. */
  tick(): number;
  /** Inputs not yet acked. */
  pending(): number;
  /** Snapshots reconciled; snaps (resyncs) among them. */
  readonly reconciles: number;
  readonly snaps: number;
}

interface Logged {
  seq: number;
  input: PredictInput;
}

const copyMonkey = (m: MonkeySnap, dx = 0, dz = 0): MonkeySnap => ({
  ...m,
  pos: { x: m.pos.x + dx, z: m.pos.z + dz },
  vel: { ...m.vel },
  cmd: { ...m.cmd },
  move: m.move ? { ...m.move, from: { ...m.move.from }, to: { ...m.move.to } } : null,
});

export function createPredictor<S>(opts: PredictorOptions<S>): PredictorImpl<S> {
  const clock = opts.now ?? (() => performance.now());
  const gapMs = opts.correction.gapMs ?? RESYNC_GAP_MS;
  const maxLog = opts.maxLog ?? 600;
  let sim: S | null = null;
  let roundId = -1;
  let lastTick = -1;
  let log: Logged[] = [];
  /** Shown position − predicted position. */
  const corr: V2 = { x: 0, z: 0 };
  let lastReconcileAt = -Infinity;
  let lastSampleAt = -Infinity;
  let reconciles = 0;
  let snaps = 0;

  /** The committed move the shown monkey is on (its id), or null. */
  const moveId = (): string | null => (sim ? (opts.monkey(sim).move?.id ?? null) : null);

  const shownPos = (): V2 | null => {
    if (!sim) return null;
    const p = opts.monkey(sim).pos;
    return { x: p.x + corr.x, z: p.z + corr.z };
  };

  return {
    input(stick, seq) {
      const input = { x: stick.x, z: stick.z, button: stick.button };
      log.push({ seq, input });
      if (log.length > maxLog) log.shift();
      if (sim) opts.step(sim, input);
    },

    reconcile(s) {
      if (s.roundId < roundId) return;
      const newRound = s.roundId !== roundId;
      if (!newRound && s.tick <= lastTick) return;
      const now = clock();
      const shown = newRound ? null : shownPos();
      const shownMove = moveId();
      const gap = now - lastReconcileAt > gapMs;
      roundId = s.roundId;
      lastTick = s.tick;
      lastReconcileAt = now;
      reconciles++;

      sim = opts.restore(s);
      log = log.filter((l) => l.seq > s.ack);
      // An ending is the host's call (§2): show its monkey exactly; the frozen sim ignores input.
      if (s.outcome === null) for (const l of log) opts.step(sim, l.input);

      const p = opts.monkey(sim).pos;
      corr.x = shown ? shown.x - p.x : 0;
      corr.z = shown ? shown.z - p.z : 0;
      if (
        !shown ||
        gap ||
        s.outcome !== null ||
        moveId() !== shownMove ||
        Math.hypot(corr.x, corr.z) > opts.correction.snapM
      ) {
        if (shown) snaps++;
        corr.x = 0;
        corr.z = 0;
      }
    },

    sample(now) {
      const dt = lastSampleAt === -Infinity ? 0 : now - lastSampleAt;
      lastSampleAt = now;
      if (dt > gapMs) {
        corr.x = 0;
        corr.z = 0;
      } else if (dt > 0) {
        const k = Math.exp((-opts.correction.rate * dt) / 1000);
        corr.x *= k;
        corr.z *= k;
      }
      if (!sim) throw new Error('predictor: sample() before the first snapshot');
      return copyMonkey(opts.monkey(sim), corr.x, corr.z);
    },

    error: () => Math.hypot(corr.x, corr.z),
    sim: () => sim,
    tick: () => (sim ? opts.tick(sim) : -1),
    pending: () => log.length,
    get reconciles() {
      return reconciles;
    },
    get snaps() {
      return snaps;
    },
  };
}
