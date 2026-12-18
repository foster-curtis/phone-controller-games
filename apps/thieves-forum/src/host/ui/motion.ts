// Motion helpers for the TV sequences (SPEC §6.14, §6.15, §6.16): `prefers-reduced-motion` and a small
// timeline the `?ui=` fixtures use to play the reveal and podium on their own. The real match sets the
// `step` itself (TvView), so the timeline only paces fixtures; the leader can skip it.

/** True when the viewer asked for less motion; sequences then cut instead of animating. */
export function reducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

export interface TimelineStep {
  /** ms after the timeline starts. */
  at: number;
  run(): void;
}

export interface Timeline {
  /** Advance by `dtMs`; runs every step now due. */
  tick(dtMs: number): void;
  /** Run every step left at once (the leader's Skip / Next). */
  skip(): void;
  readonly done: boolean;
}

export function createTimeline(steps: readonly TimelineStep[], onDone?: () => void): Timeline {
  const queue = [...steps].sort((a, b) => a.at - b.at);
  let t = 0;
  let i = 0;
  let finished = false;
  const finish = (): void => {
    if (finished) return;
    finished = true;
    onDone?.();
  };
  if (queue.length === 0) finish();
  return {
    tick(dtMs) {
      t += dtMs;
      while (i < queue.length && queue[i]!.at <= t) queue[i++]!.run();
      if (i >= queue.length) finish();
    },
    skip() {
      while (i < queue.length) queue[i++]!.run();
      finish();
    },
    get done() {
      return finished;
    },
  };
}

/** Gap between reveal cards (ms): a card reads, then shrinks to its tag as the next opens. */
export const REVEAL_BEAT_MS = 2600;
/** Gap between podium steps (ms): 3rd, then 2nd, then 1st (SPEC §6.15). */
export const PODIUM_BEAT_MS = 2400;

/** One step per beat: `set(1)` after one beat … `set(count)` after `count` beats. */
export function beatSteps(
  count: number,
  set: (step: number) => void,
  beat: number,
): TimelineStep[] {
  return Array.from({ length: count }, (_, k) => ({ at: (k + 1) * beat, run: () => set(k + 1) }));
}
