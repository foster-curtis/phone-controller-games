// Host-side snapshot stream (SPEC §2, §12.5): latest-only at a fixed rate. Called every host tick
// with a builder; it builds, encodes and sends only when a send is due, and never queues: a due send
// while the socket is busy is skipped, and the next tick tries again with the newest state.
// No game imports (BUILD_PLAN §8).
import { encodeSnapshot } from './codec';
import type { EncodeSnapshot, Snapshot, SnapshotWire } from './types';

export interface SnapshotStreamOptions {
  /** Sends one encoded snapshot (the host wraps it in `{ t: 'snap', s }` to the monkey only). */
  send(wire: SnapshotWire): void;
  /** Sends per second (BALANCE.snapshotHz). */
  hz: number;
  /** True while the socket can't take more (skip this send). Optional: net-client exposes none yet. */
  busy?: () => boolean;
  encode?: EncodeSnapshot;
}

export interface SnapshotStream {
  /** Sends `build()` if a send is due at `now` (ms, any monotonic clock). Returns whether it sent. */
  offer(now: number, build: () => Snapshot): boolean;
  /** Next send goes out at the next offer (a new round, a new monkey phone). */
  reset(): void;
  readonly sent: number;
  /** Due sends skipped because the socket was busy. */
  readonly skipped: number;
  /** The last encoded snapshot sent (debug: its size). */
  readonly last: SnapshotWire | null;
}

export function createSnapshotStream(opts: SnapshotStreamOptions): SnapshotStream {
  const period = 1000 / opts.hz;
  const encode = opts.encode ?? encodeSnapshot;
  let nextAt = -Infinity;
  let sent = 0;
  let skipped = 0;
  let last: SnapshotWire | null = null;
  return {
    offer(now, build) {
      // 1 ms slack: a 60 Hz caller lands on every third tick at 20 Hz despite float drift.
      if (now + 1 < nextAt) return false;
      if (opts.busy?.()) {
        skipped++;
        return false;
      }
      last = encode(build());
      opts.send(last);
      sent++;
      // Keep the cadence; after a stall, restart it from now instead of bursting to catch up.
      nextAt = nextAt + period > now ? nextAt + period : now + period;
      return true;
    },
    reset() {
      nextAt = -Infinity;
    },
    get sent() {
      return sent;
    },
    get skipped() {
      return skipped;
    },
    get last() {
      return last;
    },
  };
}
