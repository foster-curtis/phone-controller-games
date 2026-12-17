// Host phase timers (SPEC §6.2, §12.3): the round machine's `startTimer` / `clearTimer` effects as
// real timeouts. The round machine already divides each length by `?timeScale=` (§12.11); `extra` is
// the debug `setTimeScale` hook's factor on top, for timers started after it changes. One timeout per
// timer id; starting an id again replaces it.
import type { TimerId } from './round/types';

export interface TimerEnv {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface Timers {
  start(id: TimerId, ms: number): void;
  clear(id: TimerId): void;
  clearAll(): void;
  /** Extra speed factor for timers started from now on (debug `setTimeScale`, default 1). */
  extra: number;
  /** Ids with a pending timeout. */
  pending(): TimerId[];
}

const browserEnv: TimerEnv = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
};

export function createTimers(onFire: (id: TimerId) => void, env: TimerEnv = browserEnv): Timers {
  const handles = new Map<TimerId, unknown>();
  const timers: Timers = {
    extra: 1,
    start(id, ms) {
      timers.clear(id);
      const handle = env.setTimeout(
        () => {
          handles.delete(id);
          onFire(id);
        },
        Math.max(0, ms / timers.extra),
      );
      handles.set(id, handle);
    },
    clear(id) {
      const h = handles.get(id);
      if (h === undefined) return;
      env.clearTimeout(h);
      handles.delete(id);
    },
    clearAll() {
      for (const h of handles.values()) env.clearTimeout(h);
      handles.clear();
    },
    pending: () => [...handles.keys()],
  };
  return timers;
}
