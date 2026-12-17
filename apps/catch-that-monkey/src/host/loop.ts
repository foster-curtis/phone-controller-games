// The host loop (SPEC §2, §5, §12.3): the sim runs at a fixed 60 Hz step (`BALANCE.tickHz`,
// game-kit `createFixedStep`), rendering runs once per animation frame and reads the latest state
// with the step's `alpha`. The step is also pumped from a slow interval, so the room keeps its pace
// when frames are slow or animation frames stall (a busy software-GL TV, e2e); a hidden tab's pause
// is CTM11's.
import { createFixedStep } from '@pcg/game-kit';
import { BALANCE } from '../content/balance';

/** One sim tick, ms. */
export const TICK_MS = 1000 / BALANCE.tickHz;
/** Steps a frame may catch up (~200 ms); beyond that the time is dropped, not owed. */
const MAX_STEPS = 12;
/** The interval pump's period, ms. */
const PUMP_MS = 50;

export interface HostLoopOptions {
  /** One fixed sim step. */
  step(): void;
  /** One animation frame: `alpha` between the last two steps, `dtS` since the last frame (s). */
  frame(now: number, alpha: number, dtS: number): void;
  now?: () => number;
}

export interface HostLoop {
  start(): void;
  stop(): void;
  /** Steps run so far. */
  readonly steps: number;
}

export function createHostLoop(opts: HostLoopOptions): HostLoop {
  const now = opts.now ?? (() => performance.now());
  const fixed = createFixedStep({ stepMs: TICK_MS, maxSteps: MAX_STEPS });
  let last = -1;
  let lastFrame = -1;
  let alpha = 0;
  let steps = 0;
  let raf = 0;
  let interval: ReturnType<typeof setInterval> | null = null;
  const step = () => {
    steps++;
    opts.step();
  };

  function pump(): void {
    const t = now();
    const r = fixed.advance(last < 0 ? 0 : t - last, step);
    last = t;
    alpha = r.alpha;
  }

  function frame(t: number): void {
    raf = requestAnimationFrame(frame);
    pump();
    const dt = lastFrame < 0 ? 0 : Math.min(0.1, Math.max(0, (t - lastFrame) / 1000));
    lastFrame = t;
    opts.frame(t, alpha, dt);
  }

  return {
    start() {
      if (interval) return;
      interval = setInterval(pump, PUMP_MS);
      raf = requestAnimationFrame(frame);
    },
    stop() {
      if (interval) clearInterval(interval);
      interval = null;
      cancelAnimationFrame(raf);
    },
    get steps() {
      return steps;
    },
  };
}
