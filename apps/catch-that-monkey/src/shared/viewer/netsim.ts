// A simulated one-way network link for viewer tests (SPEC §12.5, BUILD_PLAN CTM2): latency with
// uniform jitter and random loss, seeded so a run is repeatable. In order by default, like the
// relay's WebSocket (TCP): a late message holds back the ones behind it. No game imports.

export interface NetSimOptions {
  /** Mean one-way latency, ms. */
  latency: number;
  /** Uniform jitter, ± ms. */
  jitter?: number;
  /** Fraction of messages lost, 0..1. */
  loss?: number;
  seed?: number;
  /** Deliver in send order (default true, like TCP). */
  ordered?: boolean;
}

export interface NetSim<T> {
  /** Queues `msg`, sent at `now` (ms). */
  send(now: number, msg: T): void;
  /** Messages whose delivery time is ≤ `now`, in delivery order. */
  receive(now: number): T[];
  readonly inFlight: number;
  readonly lost: number;
}

/** mulberry32: a tiny seeded PRNG, [0, 1). */
function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function createNetSim<T>(opts: NetSimOptions): NetSim<T> {
  const rand = prng(opts.seed ?? 1);
  const jitter = opts.jitter ?? 0;
  const loss = opts.loss ?? 0;
  const ordered = opts.ordered ?? true;
  const queue: { at: number; msg: T }[] = [];
  let lastAt = -Infinity;
  let lost = 0;
  return {
    send(now, msg) {
      if (rand() < loss) {
        lost++;
        return;
      }
      let at = now + Math.max(0, opts.latency + (rand() * 2 - 1) * jitter);
      if (ordered) at = Math.max(at, lastAt);
      lastAt = at;
      queue.push({ at, msg });
      if (!ordered) queue.sort((a, b) => a.at - b.at);
    },
    receive(now) {
      const out: T[] = [];
      while (queue.length && queue[0]!.at <= now) out.push(queue.shift()!.msg);
      return out;
    },
    get inFlight() {
      return queue.length;
    },
    get lost() {
      return lost;
    },
  };
}
