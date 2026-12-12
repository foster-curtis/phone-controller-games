// Snapshot interpolation (SPEC §2, §12.5): the keepers (and, with prediction off, the monkey) are
// drawn `delayMs` behind the newest snapshot, between the two snapshots around that time. Arrival
// times are stamped with the buffer's clock and mapped onto the host's tick timeline through a
// smoothed offset, so network jitter doesn't shake the playback rate. Never extrapolates: past the
// newest snapshot it holds the newest. Only the newest round's snapshots are kept; older or repeated
// ticks are dropped. No game imports (BUILD_PLAN §8).
import type { InterpBuffer, InterpSample, Snapshot } from './types';

export interface InterpBufferOptions {
  /** How far behind the newest snapshot to draw (BALANCE.interpDelayMs). */
  delayMs: number;
  /** One host sim tick, ms (1000 / BALANCE.tickHz). */
  tickMs: number;
  /** Clock for arrival stamps; default `performance.now`. */
  now?: () => number;
  /** Snapshots kept (default 32, over 1.5 s at 20 Hz). */
  keep?: number;
}

/** Smoothing of the arrival-time offset per snapshot (exponential). */
const OFFSET_EASE = 0.1;
/** An offset this far off (a stall, a backgrounded tab) is taken at once, not eased. */
const OFFSET_RESET_MS = 1000;

export interface InterpBufferImpl extends InterpBuffer {
  /** Newest snapshot of the current round, or null. */
  newest(): Snapshot | null;
  /** The host tick being drawn at `now` (debug, keeper timing). */
  renderTick(now: number): number;
  readonly size: number;
}

export function createInterpBuffer(opts: InterpBufferOptions): InterpBufferImpl {
  const clock = opts.now ?? (() => performance.now());
  const keep = opts.keep ?? 32;
  let buf: Snapshot[] = [];
  /** arrival time − tick × tickMs, smoothed. */
  let offset = 0;

  const renderTick = (now: number) => (now - offset - opts.delayMs) / opts.tickMs;

  return {
    push(s) {
      const newest = buf[buf.length - 1];
      if (newest) {
        if (s.roundId < newest.roundId) return;
        if (s.roundId > newest.roundId) buf = [];
        else if (s.tick <= newest.tick) return;
      }
      const o = clock() - s.tick * opts.tickMs;
      if (buf.length === 0 || Math.abs(o - offset) > OFFSET_RESET_MS) offset = o;
      else offset += (o - offset) * OFFSET_EASE;
      buf.push(s);
      if (buf.length > keep) buf.shift();
    },
    sample(now): InterpSample | null {
      const n = buf.length;
      if (n === 0) return null;
      if (n === 1) return { a: buf[0]!, b: buf[0]!, alpha: 0 };
      const t = renderTick(now);
      if (t <= buf[0]!.tick) return { a: buf[0]!, b: buf[1]!, alpha: 0 };
      for (let i = n - 1; i > 0; i--) {
        const a = buf[i - 1]!;
        if (t >= a.tick) {
          const b = buf[i]!;
          return { a, b, alpha: Math.min(1, (t - a.tick) / (b.tick - a.tick)) };
        }
      }
      return { a: buf[0]!, b: buf[1]!, alpha: 0 };
    },
    clear() {
      buf = [];
    },
    newest: () => buf[buf.length - 1] ?? null,
    renderTick,
    get size() {
      return buf.length;
    },
  };
}
